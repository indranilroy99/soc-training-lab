'use strict';

const bcrypt         = require('bcryptjs');
const crypto         = require('crypto');
const path           = require('path');
const fs             = require('fs');
const { db }         = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { parseBody }    = require('../middleware/security');
const { parseUpload, EVIDENCE_ALLOWED } = require('../middleware/upload');
const { ok, created, notFound, badRequest } = require('../middleware/response');
const { validateNewPassword, sanitize } = require('../middleware/validate');
const { getAnalystProfile } = require('../services/analyst_profile');
const { parseInventoryBuffer } = require('../services/inventory_import');
const {
  serializeWindow,
  getRawTrainingWindow,
  updateTrainingWindow,
  applyTrainingAction,
  reopenUserAccess,
  clearUserReopen,
} = require('../services/training_window');
const { invalidateLeaderboardCache } = require('./leaderboard');

function readRawBody(req, maxBytes = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Inventory file is too large. Maximum size is 5 MB.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function cleanNamePart(value) {
  return sanitize(String(value || ''))
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 32);
}

function cleanText(value, max = 2000) {
  return sanitize(String(value || '')).slice(0, max);
}

function selectUserScopedRows(table, userId) {
  try {
    return db.prepare(`SELECT * FROM ${table} WHERE user_id=?`).all(userId);
  } catch {
    return [];
  }
}

function snapshotUserArchive(userId) {
  const user = db.prepare(`
    SELECT id, username, role, points, force_pw_change,
           last_lab_slug, last_question_id, last_active_at,
           created_at, institution, display_name, email
      FROM users
     WHERE id=?
  `).get(userId);
  if (!user) return null;

  const progressRows = selectUserScopedRows('user_progress', userId);
  const draftRows = selectUserScopedRows('draft_answers', userId);
  const notesRows = selectUserScopedRows('lab_notes', userId);
  const streakRows = selectUserScopedRows('streaks', userId);
  const achievementRows = selectUserScopedRows('user_achievements', userId);
  const alertStateRows = selectUserScopedRows('user_alert_state', userId);
  const answerRows = selectUserScopedRows('user_answers', userId);
  const alertClosureRows = selectUserScopedRows('alert_closures', userId);
  const incidentRows = selectUserScopedRows('incidents', userId);
  const escalationRows = selectUserScopedRows('escalations', userId);
  const feedbackRows = selectUserScopedRows('platform_feedback', userId);
  const sessionRows = selectUserScopedRows('sessions', userId);
  const bonusRows = selectUserScopedRows('bonus_lab_completions', userId);
  const capstoneRows = db.prepare(`
    SELECT id, user_id, lab_slug, report_text, status, admin_notes, ir_score,
           reviewed_by, reviewed_at, created_at, updated_at
      FROM capstone_submissions
     WHERE user_id=?
     ORDER BY created_at ASC
  `).all(userId).map(submission => ({
    ...submission,
    files: db.prepare(`
      SELECT id, submission_id, original_name, stored_name, mime_type, file_size, uploaded_at
        FROM capstone_files
       WHERE submission_id=?
       ORDER BY uploaded_at ASC
    `).all(submission.id),
  }));

  return {
    user,
    totalScore: Number(user.points || 0),
    labsCompleted: progressRows.filter(row => row.status === 'completed').length,
    progressJson: JSON.stringify({
      user,
      last_position: {
        last_lab_slug: user.last_lab_slug || null,
        last_question_id: user.last_question_id || null,
        last_active_at: user.last_active_at || null,
      },
      user_progress: progressRows,
      draft_answers: draftRows,
      lab_notes: notesRows,
      streaks: streakRows,
      user_achievements: achievementRows,
      user_alert_state: alertStateRows,
      capstone_submissions: capstoneRows,
    }),
    answersJson: JSON.stringify({
      user_answers: answerRows,
      alert_closures: alertClosureRows,
      incidents: incidentRows,
      escalations: escalationRows,
      platform_feedback: feedbackRows,
      sessions: sessionRows,
      bonus_lab_completions: bonusRows,
    }),
  };
}

function archiveUserState({ userId, deletedBy, note }) {
  const snapshot = snapshotUserArchive(userId);
  if (!snapshot) return null;
  db.prepare(`
    INSERT INTO deleted_users_archive (
      original_user_id, username, role, total_score, labs_completed,
      progress_json, answers_json, deleted_by, notes
    ) VALUES (?,?,?,?,?,?,?,?,?)
  `).run(
    snapshot.user.id,
    snapshot.user.username,
    snapshot.user.role,
    snapshot.totalScore,
    snapshot.labsCompleted,
    snapshot.progressJson,
    snapshot.answersJson,
    deletedBy || null,
    cleanText(note || '', 4000)
  );
  return snapshot;
}

// ── Training Window Controls ─────────────────────────────────────────────
function getTrainingWindow(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const overrides = db.prepare(`
    SELECT o.user_id, o.access_until, o.reason, o.created_at,
           u.username, u.display_name
      FROM training_user_overrides o
      JOIN users u ON u.id=o.user_id
     WHERE o.access_until > ?
     ORDER BY o.access_until ASC
  `).all(new Date().toISOString());
  return ok(res, {
    window: serializeWindow(getRawTrainingWindow(), null, { includeFeedbackDraft: true }),
    overrides,
  });
}

async function saveTrainingWindow(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const body = await parseBody(req);
  const result = updateTrainingWindow(body, admin.id);
  if (result.error) return badRequest(res, result.error);
  invalidateLeaderboardCache();
  return ok(res, result);
}

async function trainingWindowAction(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const body = await parseBody(req);
  const result = applyTrainingAction(body.action, body, admin.id);
  if (result.error) return badRequest(res, result.error);
  invalidateLeaderboardCache();
  return ok(res, result);
}

async function reopenTrainingAccess(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const body = await parseBody(req);
  const result = reopenUserAccess(body.user_id, body, admin.id);
  if (result.error) return badRequest(res, result.error);
  return ok(res, result);
}

function clearTrainingAccess(req, res, userId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const result = clearUserReopen(userId);
  if (result.error) return badRequest(res, result.error);
  return ok(res, result);
}

const ALERT_ID_RE = /^ALT-\d{3,6}$/;
const ALERT_SEVERITIES = new Set(['informational', 'info', 'low', 'medium', 'high', 'critical']);
const ALERT_STATUSES = new Set(['open', 'resolved', 'closed', 'false_positive']);
const EVIDENCE_TYPE_RE = /^[a-z0-9-]{1,40}$/;
const EVIDENCE_FILE_RE = /^[A-Za-z0-9._ -]{1,180}$/;
const EVIDENCE_ROOT = path.join(__dirname, '..', 'public', 'evidence');

function cleanAlertId(value) {
  const id = String(value || '').trim().toUpperCase();
  return ALERT_ID_RE.test(id) ? id : null;
}

function cleanEvidenceType(value) {
  const type = String(value || 'general').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  return EVIDENCE_TYPE_RE.test(type) ? type : null;
}

function cleanEvidenceFilename(value) {
  const name = String(value || '').trim();
  return EVIDENCE_FILE_RE.test(name) && !name.includes('..') ? name : null;
}

function jsonText(value, max = 12000) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'object') return JSON.stringify(value).slice(0, max);
  const cleaned = cleanText(value, max);
  if (!cleaned) return null;
  try {
    JSON.parse(cleaned);
    return cleaned;
  } catch {
    return JSON.stringify(cleaned).slice(0, max);
  }
}

function normalizeAlertPayload(body, { partial = false } = {}) {
  const payload = {};
  const textFields = {
    category: 120, title: 240, source: 120, host: 160, src_ip: 80, dst_ip: 80,
    username: 120, process: 240, mitre_tactic: 160, mitre_technique: 200,
    description: 5000, raw_log: 20000, recommendations: 5000,
  };

  if (!partial || body.id !== undefined) {
    const id = cleanAlertId(body.id);
    if (!id) return { error: 'Alert ID must use ALT-### format, for example ALT-240' };
    payload.id = id;
  }

  if (!partial || body.title !== undefined) {
    payload.title = cleanText(body.title, 240);
    if (!payload.title) return { error: 'title is required' };
  }

  if (body.severity !== undefined || !partial) {
    const severity = cleanText(body.severity || 'medium', 40).toLowerCase();
    payload.severity = ALERT_SEVERITIES.has(severity) ? (severity === 'informational' ? 'info' : severity) : 'medium';
  }

  if (body.status !== undefined || !partial) {
    const status = cleanText(body.status || 'open', 40).toLowerCase();
    payload.status = ALERT_STATUSES.has(status) ? status : 'open';
  }

  if (body.is_true_positive !== undefined || !partial) {
    payload.is_true_positive = body.is_true_positive === false || body.is_true_positive === 0 || body.is_true_positive === '0' ? 0 : 1;
  }

  for (const [field, max] of Object.entries(textFields)) {
    if (body[field] !== undefined) payload[field] = cleanText(body[field], max);
  }
  if (body.event_id !== undefined) {
    const eventId = parseInt(body.event_id, 10);
    payload.event_id = Number.isFinite(eventId) ? eventId : null;
  }
  if (body.timestamp !== undefined || !partial) payload.timestamp = cleanText(body.timestamp || new Date().toISOString(), 80);
  for (const field of ['iocs', 'timeline', 'network_flow']) {
    if (body[field] !== undefined) payload[field] = jsonText(body[field], 12000);
  }
  return { payload };
}

function alertReferenceSummary(alertId) {
  const refs = [];
  const scalarChecks = [
    ['alert_closures', 'alert decisions'],
    ['user_alert_state', 'analyst alert state'],
    ['escalations', 'escalations'],
    ['incidents', 'incidents'],
  ];
  for (const [table, label] of scalarChecks) {
    const count = db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE alert_id=?`).get(alertId).c;
    if (count) refs.push(`${count} ${label}`);
  }
  const questionCount = db.prepare(`SELECT COUNT(*) AS c FROM questions WHERE alert_ref=?`).get(alertId).c;
  if (questionCount) refs.push(`${questionCount} linked questions`);
  const labRows = db.prepare(`SELECT slug, alert_refs FROM labs`).all();
  const labCount = labRows.filter(l => {
    try { return JSON.parse(l.alert_refs || '[]').includes(alertId); }
    catch { return false; }
  }).length;
  if (labCount) refs.push(`${labCount} linked labs`);
  return refs;
}

function evidenceReferenceSummary(type, filename) {
  const refs = [];
  const labs = db.prepare(`SELECT slug, evidence_files FROM labs WHERE evidence_files IS NOT NULL AND evidence_files != ''`).all();
  for (const lab of labs) {
    let files = [];
    try { files = JSON.parse(lab.evidence_files || '[]'); } catch {}
    if (Array.isArray(files) && files.some(f => f && f.type === type && f.filename === filename)) refs.push(lab.slug);
  }
  return refs;
}

function normalizeEvidenceFiles(files) {
  if (!Array.isArray(files)) return [];
  return files.map(file => {
    const type = cleanEvidenceType(file?.type);
    const filename = cleanEvidenceFilename(file?.filename);
    if (!type || !filename) return null;
    return {
      type,
      filename,
      label: cleanText(file.label || file.original_name || filename, 180),
      hint: cleanText(file.hint || '', 500),
      original_name: cleanText(file.original_name || filename, 180),
      mime_type: cleanText(file.mime_type || '', 120),
      size: Number.isFinite(Number(file.size)) ? Number(file.size) : undefined,
      uploaded_at: cleanText(file.uploaded_at || '', 80),
    };
  }).filter(Boolean);
}

function labHasTraineeWork(labId) {
  return !!(
    db.prepare(`SELECT 1 FROM user_progress WHERE lab_id=? LIMIT 1`).get(labId) ||
    db.prepare(`SELECT 1 FROM user_answers WHERE lab_id=? LIMIT 1`).get(labId) ||
    db.prepare(`SELECT 1 FROM draft_answers WHERE lab_id=? LIMIT 1`).get(labId)
  );
}

// Returns true when the request was BLOCKED (response already sent) so callers
// can `if (guardLabContentEdit(...)) return;`. Must not return the badRequest()
// result directly — the response helpers return undefined, which made every
// caller fall through and run the destructive mutation anyway.
function guardLabContentEdit(res, labId) {
  if (!labHasTraineeWork(labId)) return false;
  badRequest(
    res,
    'This lab already has trainee progress. Create a new lab/version instead of editing published content in place.'
  );
  return true;
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

// Trainees choose their own display_name and institution, so exported cells are
// attacker-controlled. Excel/Sheets execute any cell starting with = + - @ (or
// a leading tab/CR), so prefix those with a quote to neutralise the formula.
function csvCell(value) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function generateUsername({ firstName, lastName, email, explicit }) {
  if (explicit) {
    return sanitize(String(explicit || ''))
      .toLowerCase()
      .replace(/[^a-z0-9.]+/g, '.')
      .replace(/\.+/g, '.')
      .replace(/^\.|\.$/g, '')
      .slice(0, 64);
  }
  const first = cleanNamePart(firstName);
  let last = cleanNamePart(lastName);
  if (!last && email) {
    const local = String(email).split('@')[0] || '';
    const candidate = local.split(/[._-]+/).map(cleanNamePart).filter(Boolean).find(p => p !== first);
    last = candidate || '';
  }
  if (!last) last = 'u' + crypto.randomBytes(2).toString('hex');
  return `${first}.${last}`.slice(0, 64);
}

function validateGeneratedUsername(username) {
  if (!/^[a-z0-9]+\.[a-z0-9]+$/.test(username)) {
    return 'Username must use firstname.lastname format';
  }
  return null;
}

function lockedNow(user) {
  const ts = user?.locked_until ? Date.parse(user.locked_until) : 0;
  return Number.isFinite(ts) && ts > Date.now();
}

// ── GET /api/admin/stats ─────────────────────────────────────────────────
function getStats(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const total_users    = db.prepare(`SELECT COUNT(*) as c FROM users WHERE role='analyst'`).get().c;
  const active_users   = db.prepare(`SELECT COUNT(*) as c FROM users WHERE role='analyst' AND is_active=1`).get().c;
  const labs_completed = db.prepare(`SELECT COUNT(*) as c FROM user_progress WHERE status='completed'`).get().c;
  const total_labs     = db.prepare(`SELECT COUNT(*) as c FROM labs`).get().c;
  const total_alerts   = db.prepare(`SELECT COUNT(*) as c FROM soc_alerts`).get().c;
  const locked_accounts = db.prepare(
    `SELECT COUNT(*) as c FROM users WHERE role='analyst' AND locked_until IS NOT NULL AND julianday(locked_until) > julianday('now')`
  ).get().c;
  const alerts_triaged = db.prepare(`SELECT COUNT(*) as c FROM alert_closures`).get().c;
  const avg_row = db.prepare(
    `SELECT COALESCE(AVG(s),0) as avg FROM (SELECT SUM(pts_awarded) as s FROM user_answers WHERE is_correct=1 GROUP BY user_id)`
  ).get();
  const total_answers = db.prepare(`SELECT COUNT(*) as c FROM user_answers`).get().c;
  return ok(res, { total_users, active_users, locked_accounts, labs_completed, total_labs, total_alerts, alerts_triaged, avg_score: Math.round(avg_row.avg), total_answers });
}

// ── GET /api/admin/alerts ────────────────────────────────────────────────
function listAdminAlerts(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const qs = new URLSearchParams(String(req.url || '').split('?')[1] || '');
  const search = cleanText(qs.get('q') || '', 120);
  const requestedLimit = parseInt(qs.get('limit') || '200', 10);
  const limit = Math.min(Math.max(Number.isFinite(requestedLimit) ? requestedLimit : 200, 1), 500);
  const offset = Math.max(0, parseInt(qs.get('offset') || '0', 10));
  const where = [];
  const args = [];
  if (search) {
    where.push(`(id LIKE ? OR title LIKE ? OR category LIKE ? OR severity LIKE ? OR source LIKE ?
      OR host LIKE ? OR username LIKE ? OR src_ip LIKE ? OR dst_ip LIKE ? OR process LIKE ?
      OR mitre_tactic LIKE ? OR mitre_technique LIKE ? OR raw_log LIKE ?)`);
    const q = `%${search}%`;
    args.push(q, q, q, q, q, q, q, q, q, q, q, q, q);
  }
  const whereStr = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db.prepare(
    `SELECT id, severity, category, title, source, host, src_ip, dst_ip, username, process,
            event_id, mitre_tactic, mitre_technique, status, is_true_positive, timestamp,
            description, raw_log, iocs, timeline, network_flow, recommendations
       FROM soc_alerts ${whereStr}
      ORDER BY
        CASE LOWER(COALESCE(severity,''))
          WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 WHEN 'low' THEN 4 ELSE 5
        END,
        timestamp DESC
      LIMIT ? OFFSET ?`
  ).all(...args, limit, offset);
  const total = db.prepare(`SELECT COUNT(*) AS c FROM soc_alerts ${whereStr}`).get(...args).c;
  return ok(res, { alerts: rows, total });
}

// ── POST /api/admin/alerts ───────────────────────────────────────────────
async function createAlert(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const body = await parseBody(req);
  const { payload, error } = normalizeAlertPayload(body);
  if (error) return badRequest(res, error);
  if (db.prepare(`SELECT id FROM soc_alerts WHERE id=?`).get(payload.id)) {
    return badRequest(res, 'Alert ID already exists');
  }
  db.prepare(
    `INSERT INTO soc_alerts
      (id, severity, category, title, source, host, src_ip, dst_ip, username, process, event_id,
       mitre_tactic, mitre_technique, status, is_true_positive, timestamp, description,
       raw_log, iocs, timeline, network_flow, recommendations)
     VALUES (@id, @severity, @category, @title, @source, @host, @src_ip, @dst_ip, @username, @process,
       @event_id, @mitre_tactic, @mitre_technique, @status, @is_true_positive, @timestamp, @description,
       @raw_log, @iocs, @timeline, @network_flow, @recommendations)`
  ).run({
    category: '', source: '', host: '', src_ip: '', dst_ip: '', username: '', process: '',
    event_id: null, mitre_tactic: '', mitre_technique: '', description: '', raw_log: '',
    iocs: null, timeline: null, network_flow: null, recommendations: '',
    ...payload,
  });
  return created(res, { id: payload.id });
}

// ── PUT /api/admin/alerts/:id ────────────────────────────────────────────
async function updateAlert(req, res, alertId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const id = cleanAlertId(alertId);
  if (!id) return badRequest(res, 'Invalid alert ID');
  if (!db.prepare(`SELECT id FROM soc_alerts WHERE id=?`).get(id)) return notFound(res, 'Alert not found');
  const body = await parseBody(req);
  const { payload, error } = normalizeAlertPayload({ ...body, id }, { partial: true });
  if (error) return badRequest(res, error);
  delete payload.id;
  const fields = Object.keys(payload);
  if (!fields.length) return ok(res);
  const vals = fields.map(f => payload[f]);
  vals.push(id);
  db.prepare(`UPDATE soc_alerts SET ${fields.map(f => `${f}=?`).join(', ')} WHERE id=?`).run(...vals);
  return ok(res);
}

// ── DELETE /api/admin/alerts/:id ─────────────────────────────────────────
function deleteAlert(req, res, alertId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const id = cleanAlertId(alertId);
  if (!id) return badRequest(res, 'Invalid alert ID');
  if (!db.prepare(`SELECT id FROM soc_alerts WHERE id=?`).get(id)) return notFound(res, 'Alert not found');
  const refs = alertReferenceSummary(id);
  if (refs.length) return badRequest(res, `Alert is in use: ${refs.join(', ')}`);
  db.prepare(`DELETE FROM soc_alerts WHERE id=?`).run(id);
  return ok(res);
}

// ── POST /api/admin/evidence/upload?type=network ─────────────────────────
async function uploadEvidenceFile(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const qs = new URLSearchParams(String(req.url || '').split('?')[1] || '');
  const type = cleanEvidenceType(qs.get('type') || req.headers['x-evidence-type'] || 'general');
  if (!type) return badRequest(res, 'Invalid evidence type');
  const uploadDir = path.join(EVIDENCE_ROOT, type);
  const resolvedRoot = path.resolve(EVIDENCE_ROOT);
  const resolvedDir = path.resolve(uploadDir);
  if (!resolvedDir.startsWith(resolvedRoot + path.sep)) return badRequest(res, 'Invalid evidence type');

  try {
    const parsed = await parseUpload(req, {
      uploadDir,
      allowed: EVIDENCE_ALLOWED,
      maxFiles: 5,
      maxFileBytes: 25 * 1024 * 1024,
      maxTotalBytes: 60 * 1024 * 1024,
    });
    const files = parsed.files.map(file => ({
      type,
      filename: file.storedName,
      original_name: file.originalName,
      label: cleanText(parsed.fields.label || file.originalName, 180),
      hint: cleanText(parsed.fields.hint || '', 500),
      mime_type: file.mimeType,
      size: file.size,
      uploaded_at: new Date().toISOString(),
      url: `/api/artifacts/${type}/${encodeURIComponent(file.storedName)}/download`,
    }));
    return created(res, { files, warnings: parsed.warnings || [] });
  } catch (e) {
    return badRequest(res, e.message || 'Evidence upload failed');
  }
}

// ── DELETE /api/admin/evidence/:type/:filename ───────────────────────────
function deleteEvidenceFile(req, res, typePart, filenamePart) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const type = cleanEvidenceType(typePart);
  const filename = cleanEvidenceFilename(filenamePart);
  if (!type || !filename) return badRequest(res, 'Invalid evidence file');
  const refs = evidenceReferenceSummary(type, filename);
  if (refs.length) return badRequest(res, `Evidence file is linked to labs: ${refs.join(', ')}`);
  const resolvedRoot = path.resolve(EVIDENCE_ROOT);
  const resolved = path.resolve(EVIDENCE_ROOT, type, filename);
  if (!resolved.startsWith(resolvedRoot + path.sep)) return badRequest(res, 'Invalid evidence file');
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return notFound(res, 'Evidence file not found');
  fs.unlinkSync(resolved);
  return ok(res);
}

// ── GET /api/admin/users ─────────────────────────────────────────────────
function listUsers(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;

  // Try full query with session tracking columns; fall back if columns don't exist yet
  let users;
  try {
    users = db.prepare(`
      SELECT u.id, u.username, u.role, u.is_active, u.created_at,
	        u.display_name, u.email, u.institution, u.force_pw_change,
	        u.failed_login_count, u.locked_until, u.locked_reason, u.last_failed_login_at,
	        u.last_lab_slug, u.last_active_at,
	        COALESCE(u.active_seconds,0) AS active_seconds,
	        COALESCE(lab.s,0) + COALESCE(cls.s,0) AS score,
        COALESCE(prog.labs_done,0) AS labs_done,
        COALESCE(st.current_streak,0) AS streak,
        COALESCE(cln.alerts_triaged,0) AS alerts_triaged,
        COALESCE(esc.escalations,0) AS escalations,
        COALESCE(le.failed_events,0) AS failed_events,
        sess.last_seen, sess.expires_at,
        COALESCE(sess.active_minutes,0) AS active_minutes,
        CASE
          WHEN sess.last_seen IS NOT NULL AND sess.last_seen > datetime('now','-5 minutes') THEN 1
          ELSE 0
        END AS is_online
      FROM users u
      LEFT JOIN (SELECT user_id, SUM(CASE WHEN is_correct=1 THEN pts_awarded ELSE 0 END) s FROM user_answers GROUP BY user_id) lab ON lab.user_id=u.id
      LEFT JOIN (SELECT user_id, SUM(points_awarded) s FROM alert_closures WHERE is_correct=1 GROUP BY user_id) cls ON cls.user_id=u.id
      LEFT JOIN (SELECT user_id, COUNT(*) AS alerts_triaged FROM alert_closures GROUP BY user_id) cln ON cln.user_id=u.id
      LEFT JOIN (SELECT user_id, COUNT(DISTINCT lab_id) AS labs_done FROM user_progress WHERE status='completed' GROUP BY user_id) prog ON prog.user_id=u.id
      LEFT JOIN streaks st ON st.user_id=u.id
      LEFT JOIN (SELECT user_id, COUNT(*) AS escalations FROM escalations GROUP BY user_id) esc ON esc.user_id=u.id
      LEFT JOIN (SELECT user_id, COUNT(*) AS failed_events FROM login_events WHERE event_type IN ('login_failed','locked_login_blocked') GROUP BY user_id) le ON le.user_id=u.id
      LEFT JOIN (
        SELECT user_id,
               MAX(last_seen_at) AS last_seen,
               MAX(expires_at) AS expires_at,
               ROUND(SUM(CASE
                 WHEN last_seen_at IS NOT NULL AND created_at IS NOT NULL
                 THEN MAX(0, (julianday(last_seen_at) - julianday(created_at)) * 24 * 60)
                 ELSE 0 END), 0) AS active_minutes
        FROM sessions GROUP BY user_id
      ) sess ON sess.user_id=u.id
      ORDER BY is_online DESC, u.username ASC
    `).all();
  } catch (e1) {
    // Fallback level 2: scores-included query failed — try without score JOINs
    try {
      users = db.prepare(`
        SELECT u.id, u.username, u.role, u.is_active, u.created_at,
	          NULL AS display_name, NULL AS email, NULL AS force_pw_change,
	          0 AS failed_login_count, NULL AS locked_until, NULL AS locked_reason, NULL AS last_failed_login_at,
	          NULL AS last_lab_slug, NULL AS last_active_at, 0 AS active_seconds,
	          COALESCE(lab.score,0) AS score, COALESCE(prog.labs_done,0) AS labs_done,
          0 AS streak, 0 AS alerts_triaged, 0 AS escalations, 0 AS failed_events,
          NULL AS last_seen, NULL AS expires_at, 0 AS active_minutes, 0 AS is_online
        FROM users u
        LEFT JOIN (SELECT user_id, SUM(CASE WHEN is_correct=1 THEN pts_awarded ELSE 0 END) AS score FROM user_answers GROUP BY user_id) lab ON lab.user_id=u.id
        LEFT JOIN (SELECT user_id, COUNT(DISTINCT lab_id) AS labs_done FROM user_progress WHERE status='completed' GROUP BY user_id) prog ON prog.user_id=u.id
        ORDER BY u.username ASC
      `).all();
    } catch (e2) {
      // Nuclear fallback: just return users with no score data
      try {
		        users = db.prepare(`SELECT id, username, role, is_active, created_at FROM users ORDER BY username ASC`).all()
		          .map(u => ({ ...u, display_name: null, email: null, force_pw_change: 1, score: 0, labs_done: 0, streak: 0, alerts_triaged: 0, escalations: 0, failed_events: 0, last_seen: null, expires_at: null, active_minutes: 0, active_seconds: 0, is_online: 0, failed_login_count: 0, locked_until: null, locked_reason: null, last_lab_slug: null, last_active_at: null }));
      } catch (e3) {
        users = [];
      }
    }
  }
  return ok(res, users.map(u => ({
	    ...u,
	    is_locked: lockedNow(u) ? 1 : 0,
	    active_hours: Math.round((((Number(u.active_seconds) || 0) / 3600) || ((Number(u.active_minutes) || 0) / 60)) * 10) / 10,
	  })));
}

// ── POST /api/admin/users ────────────────────────────────────────────────
async function createUser(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const body = await parseBody(req);
  const { username, password, role } = body;
  const firstName = sanitize(body.first_name || body.firstName || '').slice(0, 64);
  const lastName  = sanitize(body.last_name  || body.lastName  || '').slice(0, 64);
  const email     = sanitize(body.email || '').toLowerCase().slice(0, 160);
  const institution = sanitize(body.institution || '').slice(0, 160) || null;
  if (!firstName) return badRequest(res, 'First name is required');
  if (!email || !validEmail(email)) return badRequest(res, 'A valid email address is required');
  if (!username) return badRequest(res, 'Username is required and must use firstname.lastname format');
  const pErr = validateNewPassword(password);
  if (pErr) return badRequest(res, pErr);
  const validRole  = ['analyst','admin'].includes(role) ? role : 'analyst';
  const cleanName  = generateUsername({ firstName, lastName, email, explicit: username });
  const nErr = validateGeneratedUsername(cleanName);
  if (nErr) return badRequest(res, nErr);
  const existing   = db.prepare(`SELECT id FROM users WHERE username=?`).get(cleanName);
  if (existing) return badRequest(res, 'Username already exists');
  const existingEmail = db.prepare(`SELECT id FROM users WHERE LOWER(email)=LOWER(?)`).get(email);
  if (existingEmail) return badRequest(res, 'Email already exists');
  const hash = bcrypt.hashSync(password, 10);
  const forcePw = validRole === 'admin' ? 0 : 1;
  const displayName = sanitize(body.display_name || `${firstName} ${lastName}`.trim() || cleanName).slice(0, 120);
  let info;
  try {
    info = db.prepare(
      `INSERT INTO users (username, password_hash, role, display_name, email, institution, force_pw_change)
       VALUES (?,?,?,?,?,?,?)`
    ).run(cleanName, hash, validRole, displayName || null, email, institution, forcePw);
  } catch (e) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE' || (e.message && e.message.includes('UNIQUE'))) {
      return badRequest(res, `Username '${cleanName}' already exists.`);
    }
    throw e;
  }
  return created(res, { id: info.lastInsertRowid, username: cleanName, role: validRole, email });
}

// ── PUT /api/admin/users/:id ─────────────────────────────────────────────
async function updateUser(req, res, userId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const uid   = parseInt(userId, 10);
  const target = db.prepare(`SELECT id, role FROM users WHERE id=?`).get(uid);
  if (!target) return notFound(res, 'User not found');
  // Security: prevent admins from modifying other admin accounts (privilege abuse)
  if (target.role === 'admin' && target.id !== admin.id) {
    return require('../middleware/response').forbidden(res, 'Cannot modify another administrator account');
  }
  const body = await parseBody(req);
  if (body.active !== undefined) {
    const newActive = body.active ? 1 : 0;
    db.prepare(`UPDATE users SET is_active=? WHERE id=?`).run(newActive, uid);
    // Deactivating a user: kill all their sessions immediately so they can't keep using the platform
    if (!newActive) db.prepare(`DELETE FROM sessions WHERE user_id=?`).run(uid);
  }
  if (body.password) {
    const err = validateNewPassword(body.password);
    if (err) return badRequest(res, err);
    db.transaction(() => {
      db.prepare(
        `UPDATE users
            SET password_hash=?,
                force_pw_change=?,
                failed_login_count=0,
                locked_until=NULL,
                locked_reason=NULL,
                last_failed_login_at=NULL
          WHERE id=?`
      ).run(bcrypt.hashSync(body.password, 10), target.role === 'admin' ? 0 : 1, uid);
      db.prepare(`DELETE FROM sessions WHERE user_id=?`).run(uid);
    })();
  }
  return ok(res);
}

// ── POST /api/admin/users/:id/unlock ─────────────────────────────────────
function unlockUser(req, res, userId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const uid = parseInt(userId, 10);
  const target = db.prepare(`SELECT id, username, role FROM users WHERE id=?`).get(uid);
  if (!target) return notFound(res, 'User not found');
  if (target.role === 'admin' && target.id !== admin.id) {
    return require('../middleware/response').forbidden(res, 'Cannot unlock another administrator account');
  }
  db.prepare(
    `UPDATE users
        SET failed_login_count=0,
            locked_until=NULL,
            locked_reason=NULL,
            last_failed_login_at=NULL
      WHERE id=?`
  ).run(uid);
  try {
    db.prepare(
      `INSERT INTO login_events (user_id, username, event_type, details)
       VALUES (?,?,?,?)`
    ).run(uid, target.username, 'account_unlocked_by_admin', JSON.stringify({ admin_id: admin.id, admin_username: admin.username }));
  } catch {}
  return ok(res, { unlocked: true, user_id: uid, username: target.username });
}

// ── DELETE /api/admin/users/:id ──────────────────────────────────────────
function deleteUser(req, res, userId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const uid   = parseInt(userId, 10);
  if (uid === admin.id) return badRequest(res, 'Cannot delete your own account');
  const target = db.prepare(`SELECT id, username, role FROM users WHERE id=?`).get(uid);
  // Security: prevent admins from deleting other admin accounts
  if (target && target.role === 'admin') {
    return require('../middleware/response').forbidden(res, 'Cannot delete an administrator account');
  }
  if (!target) return notFound(res, 'User not found');

  archiveUserState({
    userId: uid,
    deletedBy: admin.id,
    note: `manual_delete:${target.username}:deleted by ${admin.username}`,
  });

  // Explicitly delete from all related tables before deleting the user.
  // This handles any FK constraint gaps and is safer than relying on CASCADE alone.
  const relatedTables = [
    'sessions', 'user_progress', 'user_answers', 'draft_answers',
    'alert_closures', 'user_alert_state', 'incidents', 'escalations',
    'user_achievements', 'lab_notes', 'streaks', 'platform_feedback',
    'bonus_lab_completions',
  ];
  db.transaction(() => {
    for (const tbl of relatedTables) {
      try {
        db.prepare(`DELETE FROM ${tbl} WHERE user_id=?`).run(uid);
      } catch { /* table may not exist in all installs — skip */ }
    }
    try {
      const submissionIds = db.prepare(`SELECT id FROM capstone_submissions WHERE user_id=?`).all(uid).map(row => row.id);
      submissionIds.forEach(rowId => db.prepare(`DELETE FROM capstone_files WHERE submission_id=?`).run(rowId));
      db.prepare(`DELETE FROM capstone_submissions WHERE user_id=?`).run(uid);
    } catch {}
    db.prepare(`DELETE FROM users WHERE id=?`).run(uid);
  })();

  // Audit log: record the deletion in batch_resets for the admin audit trail
  try {
    db.prepare(`INSERT INTO batch_resets (reset_by, note, users_affected) VALUES (?,?,?)`)
      .run(admin.id, `USER_DELETE: ${target.username} (id=${uid}) deleted by admin ${admin.username}`, 1);
  } catch { /* batch_resets may not exist on older installs */ }

  invalidateLeaderboardCache();  // user removed — refresh cache
  return ok(res, { deleted: target.username, id: uid, logged: true });
}

// ── GET /api/admin/progress ──────────────────────────────────────────────
function getProgress(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const users = db.prepare(`SELECT id, username FROM users WHERE role='analyst' ORDER BY username`).all();
  const labs  = db.prepare(`SELECT id, slug, lab_id, title, points FROM labs ORDER BY order_index`).all();
  const allProg = db.prepare(`SELECT user_id, lab_id, status, score, completed_at FROM user_progress`).all();
  const progressByUserLab = new Map(allProg.map(p => [`${p.user_id}:${p.lab_id}`, p]));
  // Batch-load scores to avoid N+1 queries (2 queries vs 2×N)
  const labScores = db.prepare(
    `SELECT user_id, COALESCE(SUM(pts_awarded),0) AS s FROM user_answers WHERE is_correct=1 GROUP BY user_id`
  ).all().reduce((m, r) => { m[r.user_id] = r.s; return m; }, {});
  const alertScores = db.prepare(
    `SELECT user_id, COALESCE(SUM(points_awarded),0) AS s FROM alert_closures WHERE is_correct=1 GROUP BY user_id`
  ).all().reduce((m, r) => { m[r.user_id] = r.s; return m; }, {});

  const matrix = users.map(u => {
    const row = { user_id: u.id, username: u.username, labs: {} };
    labs.forEach(l => {
      const p = progressByUserLab.get(`${u.id}:${l.id}`);
      row.labs[l.slug] = p ? { status: p.status, score: p.score, completed_at: p.completed_at } : { status: 'not_started', score: 0 };
    });
    row.total_score = (labScores[u.id] || 0) + (alertScores[u.id] || 0);
    return row;
  });
  return ok(res, { users: matrix, labs });
}

// ── GET /api/admin/labs ──────────────────────────────────────────────────
function listAdminLabs(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const labs = db.prepare(
    `SELECT l.*,
       (SELECT COUNT(*) FROM questions q WHERE q.lab_id = l.id) as question_count,
       (SELECT COUNT(*) FROM user_progress p WHERE p.lab_id = l.id AND p.status='completed') as completions
     FROM labs l ORDER BY l.order_index`
  ).all().map(l => ({
    ...l,
    alert_refs: (() => { try { return JSON.parse(l.alert_refs || '[]'); } catch { return []; } })(),
    evidence:   (() => { if (!l.evidence) return []; try { return JSON.parse(l.evidence); } catch { return l.evidence; } })(),
    evidence_files: (() => { if (!l.evidence_files) return []; try { return JSON.parse(l.evidence_files); } catch { return []; } })(),
  }));
  return ok(res, labs);
}

// ── POST /api/admin/labs ─────────────────────────────────────────────────
async function createLab(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const body = await parseBody(req);
  const { title, description, category, difficulty, points, is_visible, alert_refs, evidence, evidence_files, questions: qs } = body;
  if (!title) return badRequest(res, 'title is required');
  const safeTitle = cleanText(title, 200);
  const slug = safeTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!slug) return badRequest(res, 'title must contain letters or numbers');
  const existing = db.prepare(`SELECT id FROM labs WHERE slug=?`).get(slug);
  if (existing) return badRequest(res, 'A lab with this title already exists');
  const maxOrder = db.prepare(`SELECT COALESCE(MAX(order_index),0) as m FROM labs`).get().m;
  const info = db.prepare(
    `INSERT INTO labs (slug, title, description, category, difficulty, points, is_visible, alert_refs, evidence, evidence_files, order_index)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`
  ).run(slug, safeTitle, cleanText(description, 5000), cleanText(category || 'SOC Operations', 100), cleanText(difficulty || 'intermediate', 50),
    parseInt(points) || 100, is_visible !== false ? 1 : 0,
    JSON.stringify(alert_refs || []), JSON.stringify(evidence || []), JSON.stringify(normalizeEvidenceFiles(evidence_files)), maxOrder + 1);
  const labId = info.lastInsertRowid;
  // Bulk-insert questions if provided
  if (Array.isArray(qs) && qs.length > 0) {
    const qInsert = db.prepare(
      `INSERT INTO questions (lab_id, question, answer_type, correct_answer, options, points, hint, hint_levels, alert_ref, order_index)
       VALUES (?,?,?,?,?,?,?,?,?,?)`
    );
    db.transaction(() => {
      qs.forEach((q, i) => qInsert.run(labId, cleanText(q.question, 4000), cleanText(q.answer_type || 'text', 40), cleanText(q.correct_answer || '', 4000),
        q.options ? JSON.stringify(q.options) : null, parseInt(q.points) || 10, cleanText(q.hint, 2000) || null,
        q.hint_levels ? JSON.stringify(q.hint_levels) : null, q.alert_ref || null, i + 1));
    })();
  }
  return created(res, { id: labId, slug });
}

// ── PUT /api/admin/labs/:id ──────────────────────────────────────────────
async function updateLab(req, res, labId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const id = parseInt(labId, 10);
  if (!db.prepare(`SELECT id FROM labs WHERE id=?`).get(id)) return notFound(res, 'Lab not found');
  const body = await parseBody(req);
  // is_visible is a publish/show-hide flag, not content — toggling it must work
  // even on labs that already have trainee progress (e.g. hiding a capstone).
  // Only guard when the edit actually changes lab content.
  const contentKeys = ['title','description','category','difficulty','points','alert_refs','evidence','evidence_files','questions'];
  const touchesContent = contentKeys.some(k => body?.[k] !== undefined);
  if (touchesContent && guardLabContentEdit(res, id)) return;
  const fields = ['title','description','category','difficulty','points','is_visible'];
  const setClauses = []; const vals = [];
  fields.forEach(f => {
    if (body[f] !== undefined) {
      setClauses.push(`${f}=?`);
      let v = body[f];
      // is_visible arrives as a JS boolean from the toggle; SQLite can't bind
      // booleans, so normalise to 1/0.
      if (f === 'is_visible') v = (v === true || v === 1 || v === '1') ? 1 : 0;
      else if (typeof v === 'string') v = cleanText(v, f === 'description' ? 5000 : 200);
      vals.push(v);
    }
  });
  if (body.alert_refs !== undefined) { setClauses.push('alert_refs=?'); vals.push(JSON.stringify(body.alert_refs)); }
  if (body.evidence   !== undefined) { setClauses.push('evidence=?');   vals.push(JSON.stringify(body.evidence));   }
  if (body.evidence_files !== undefined) { setClauses.push('evidence_files=?'); vals.push(JSON.stringify(normalizeEvidenceFiles(body.evidence_files))); }
  if (setClauses.length > 0) { vals.push(id); db.prepare(`UPDATE labs SET ${setClauses.join(',')} WHERE id=?`).run(...vals); }
  return ok(res);
}

// ── DELETE /api/admin/labs/:id ───────────────────────────────────────────
function deleteLab(req, res, labId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const id = parseInt(labId, 10);
  if (guardLabContentEdit(res, id)) return;
  db.prepare(`DELETE FROM labs WHERE id=?`).run(id);
  return ok(res);
}

// ── GET /api/admin/labs/:id/questions ────────────────────────────────────
function getLabQuestions(req, res, labId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const qs = db.prepare(
    `SELECT id, order_index, question, answer_type, correct_answer, options, points, hint, hint_levels, alert_ref
     FROM questions WHERE lab_id=? ORDER BY order_index`
  ).all(parseInt(labId, 10)).map(q => ({
    ...q,
    options: q.options ? (() => { try { return JSON.parse(q.options); } catch { return null; } })() : null,
    hint_levels: q.hint_levels ? (() => { try { return JSON.parse(q.hint_levels); } catch { return []; } })() : [],
  }));
  return ok(res, qs);
}

// ── POST /api/admin/labs/:id/questions ───────────────────────────────────
async function addQuestion(req, res, labId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const id = parseInt(labId, 10);
  if (!db.prepare(`SELECT id FROM labs WHERE id=?`).get(id)) return notFound(res, 'Lab not found');
  if (guardLabContentEdit(res, id)) return;
  const { question, answer_type, correct_answer, options, points, hint, hint_levels, alert_ref } = await parseBody(req);
  if (!question) return badRequest(res, 'question is required');
  if (!correct_answer) return badRequest(res, 'correct_answer is required');
  const maxOrder = db.prepare(`SELECT COALESCE(MAX(order_index),0) as m FROM questions WHERE lab_id=?`).get(id).m;
  const info = db.prepare(
    `INSERT INTO questions (lab_id, question, answer_type, correct_answer, options, points, hint, hint_levels, alert_ref, order_index)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  ).run(id, cleanText(question, 4000), cleanText(answer_type || 'text', 40), cleanText(correct_answer, 4000),
    options ? JSON.stringify(options) : null, parseInt(points) || 10, cleanText(hint, 2000) || null,
    hint_levels ? JSON.stringify(hint_levels) : null, cleanText(alert_ref, 40) || null, maxOrder + 1);
  return created(res, { id: info.lastInsertRowid });
}

// ── PUT /api/admin/questions/:id ─────────────────────────────────────────
async function updateQuestion(req, res, qId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const id = parseInt(qId, 10);
  const questionRow = db.prepare(`SELECT id, lab_id FROM questions WHERE id=?`).get(id);
  if (!questionRow) return notFound(res, 'Question not found');
  if (guardLabContentEdit(res, questionRow.lab_id)) return;
  const body = await parseBody(req);
  const fields = ['question','answer_type','correct_answer','points','hint','alert_ref'];
  const setClauses = []; const vals = [];
  fields.forEach(f => {
    if (body[f] !== undefined) {
      setClauses.push(`${f}=?`);
      vals.push(typeof body[f] === 'string' ? cleanText(body[f], f === 'question' || f === 'correct_answer' ? 4000 : 2000) : body[f]);
    }
  });
  if (body.options !== undefined) { setClauses.push('options=?'); vals.push(JSON.stringify(body.options)); }
  if (body.hint_levels !== undefined) { setClauses.push('hint_levels=?'); vals.push(JSON.stringify(body.hint_levels)); }
  if (setClauses.length > 0) { vals.push(id); db.prepare(`UPDATE questions SET ${setClauses.join(',')} WHERE id=?`).run(...vals); }
  return ok(res);
}

// ── DELETE /api/admin/questions/:id ─────────────────────────────────────
function deleteQuestion(req, res, qId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const id = parseInt(qId, 10);
  const questionRow = db.prepare(`SELECT id, lab_id FROM questions WHERE id=?`).get(id);
  if (!questionRow) return notFound(res, 'Question not found');
  if (guardLabContentEdit(res, questionRow.lab_id)) return;
  db.prepare(`DELETE FROM questions WHERE id=?`).run(id);
  return ok(res);
}

// ── GET /api/admin/analysts/:id/activity ─────────────────────────────────
function getAnalystActivity(req, res, userId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const uid   = parseInt(userId, 10);
  const closures = db.prepare(
    `SELECT ac.*, sa.title as alert_title, sa.severity, sa.category
     FROM alert_closures ac LEFT JOIN soc_alerts sa ON sa.id = ac.alert_id
     WHERE ac.user_id=? ORDER BY ac.closed_at DESC LIMIT 50`
  ).all(uid);
  const total = closures.length;
  const correct = closures.filter(c => c.is_correct).length;
  const fps = closures.filter(c => c.classification === 'false_positive');
  return ok(res, {
    alerts_triaged: total, correct_closes: correct,
    fp_accuracy: fps.length > 0 ? Math.round((fps.filter(c=>c.is_correct).length / fps.length) * 100) + '%' : 'N/A',
    triage_score: total > 0 ? Math.round((correct / total) * 100) : 0,
    total_points: closures.reduce((s,c) => s + (c.points_awarded||0), 0),
    records: closures.map(c => ({
      alert_id: c.alert_id, alert_title: c.alert_title, severity: c.severity,
      classification: c.classification, is_correct: !!c.is_correct,
      points: c.points_awarded, investigation_score: c.investigation_score || 0,
      step_scores: c.step_scores ? JSON.parse(c.step_scores) : {},
      scoring_feedback: c.scoring_feedback ? JSON.parse(c.scoring_feedback) : [],
      fp_reason: c.fp_reason, triage_reason: c.triage_reason,
      closed_at: c.closed_at,
    })),
  });
}

// ── GET /api/admin/analysts/:id/profile ──────────────────────────────────
function getProfile(req, res, userId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const uid   = parseInt(userId, 10);
  try {
    const data = getAnalystProfile(uid);
    if (!data) return notFound(res, 'Analyst not found');
    return ok(res, data);
  } catch (err) {
    console.error('[getProfile] Error for user', uid, ':', err.message);
    return require('../middleware/response').serverError(res, 'Unable to load profile. Please try again.');
  }
}

// ── POST /api/admin/batch/reset — wipe analyst progress + delete accounts ─
async function batchReset(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const { note, confirm, delete_users } = await parseBody(req);
  if (confirm !== 'RESET') return badRequest(res, 'Send { confirm: "RESET" } to confirm.');

  const analysts = db.prepare(`SELECT id FROM users WHERE role='analyst'`).all();
  const analystCount = analysts.length;
  const relatedTables = ['user_progress','user_answers','draft_answers','alert_closures',
                         'user_alert_state','incidents','escalations','user_achievements','streaks',
                         'lab_notes','bonus_lab_completions','platform_feedback','sessions'];

  db.transaction(() => {
    const analystIds = db.prepare(`SELECT id FROM users WHERE role='analyst'`).all().map(row => row.id);

    if (delete_users) {
      analystIds.forEach(userId => archiveUserState({
        userId,
        deletedBy: admin.id,
        note: `batch_delete:${note || 'batch reset'}:deleted by ${admin.username}`,
      }));
    } else {
      analystIds.forEach(userId => archiveUserState({
        userId,
        deletedBy: admin.id,
        note: `batch_reset:${note || 'batch reset'}:reset by ${admin.username}`,
      }));
    }

    // Clear all progress and session data for every analyst
    for (const tbl of relatedTables) {
      try {
        db.prepare(`DELETE FROM ${tbl} WHERE user_id IN (SELECT id FROM users WHERE role='analyst')`).run();
      } catch { /* table may not exist in all installs */ }
    }
    if (analystIds.length) {
      const submissionIds = db.prepare(`
        SELECT id FROM capstone_submissions
         WHERE user_id IN (${analystIds.map(() => '?').join(',')})
      `).all(...analystIds).map(row => row.id);
      submissionIds.forEach(rowId => db.prepare(`DELETE FROM capstone_files WHERE submission_id=?`).run(rowId));
      db.prepare(`DELETE FROM capstone_submissions WHERE user_id IN (SELECT id FROM users WHERE role='analyst')`).run();
    }
    if (!delete_users) {
      // Soft reset: keep accounts, reset scores and force password change
      // Wrap in try/catch — extra_labs_bonus column may not exist on older installs
      try {
        db.prepare(`UPDATE users SET points=0, extra_labs_bonus=0, force_pw_change=1, last_lab_slug=NULL, last_question_id=NULL, last_active_at=NULL WHERE role='analyst'`).run();
      } catch {
        db.prepare(`UPDATE users SET points=0, force_pw_change=1, last_lab_slug=NULL, last_question_id=NULL, last_active_at=NULL WHERE role='analyst'`).run();
      }
    } else {
      // Hard delete: remove all analyst accounts entirely after the archive snapshot is captured.
      db.prepare(`DELETE FROM users WHERE role='analyst'`).run();
    }
    // Also clear the leaderboard snapshot table if it exists
    try { db.prepare(`DELETE FROM leaderboard WHERE user_id IN (SELECT id FROM users WHERE role='analyst')`).run(); } catch {}

    // Audit log
    db.prepare(`INSERT INTO batch_resets (reset_by, note, users_affected) VALUES (?,?,?)`)
      .run(admin.id, sanitize(note || ''), analystCount);
  })();

  invalidateLeaderboardCache();  // clear cached scores after full reset
  return ok(res, {
    reset: true,
    analysts_affected: analystCount,
    users_deleted: !!delete_users,
    note: note || '',
  });
}

// ── GET /api/admin/users/export — export all analysts as CSV ─────────────
function exportUsers(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  let users;
  try {
    // Only export analyst accounts — admin accounts excluded for security
    users = db.prepare(
      `SELECT username, role, is_active, display_name, email, institution, created_at FROM users WHERE role='analyst' ORDER BY username`
    ).all();
  } catch {
    users = db.prepare(`SELECT username, role, is_active, created_at FROM users WHERE role='analyst' ORDER BY username`).all();
  }

  const header = 'first_name,last_name,email,password,role,institution,username';
  const rows = users.map(u =>
    [
      String(u.display_name || '').trim().split(/\s+/)[0] || '',
      String(u.display_name || '').trim().split(/\s+/).slice(1).join(' ') || '',
      u.email || '',
      '',
      u.role,
      u.institution || '',
      u.username,
    ]
      .map(csvCell)
      .join(',')
  );
  const csv = [header, ...rows].join('\n');

  // Write raw CSV directly (not JSON-encoded)
  res.writeHead(200, {
    'Content-Type':        'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="diaas-users.csv"',
    'Cache-Control':       'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(csv);
}

// ── POST /api/admin/users/import — import analysts from CSV ──────────────
async function importUsers(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const body  = await parseBody(req);
  const { rows } = body; // [{ first_name, last_name?, email, password, role?, institution?, username? }]

  if (!Array.isArray(rows) || !rows.length) return badRequest(res, 'rows array required');
  if (rows.length > 200) return badRequest(res, 'Maximum 200 users per import');

  const createdUsers = []; const errors = [];

  // Pre-validate all rows first (fast — no hashing yet)
  const toHash = [];
  const seenUsernames = new Set();
  const seenEmails = new Set();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const firstName = sanitize(r.first_name || r.firstName || '').slice(0, 64);
    const lastName  = sanitize(r.last_name  || r.lastName  || '').slice(0, 64);
    const email     = sanitize(r.email || '').toLowerCase().slice(0, 160);
    if (!firstName && !r.username) { errors.push({ row: i+1, error: 'first_name is required' }); continue; }
    if (!email || !validEmail(email)) { errors.push({ row: i+1, error: 'valid email is required' }); continue; }
    const uname = generateUsername({ firstName, lastName, email, explicit: r.username });
    const uErr = validateGeneratedUsername(uname);
    if (uErr) { errors.push({ row: i+1, error: uErr }); continue; }
    if (seenUsernames.has(uname)) { errors.push({ row: i+1, error: `duplicate username '${uname}' in CSV` }); continue; }
    if (seenEmails.has(email)) { errors.push({ row: i+1, error: `duplicate email '${email}' in CSV` }); continue; }
    seenUsernames.add(uname);
    seenEmails.add(email);
    const pErr = validateNewPassword(r.password);
    if (pErr) { errors.push({ row: i+1, error: pErr }); continue; }
    const role = r.role === 'admin' ? 'admin' : 'analyst';
    const displayName = sanitize(r.display_name || `${firstName} ${lastName}`.trim() || uname).slice(0, 120);
    const institution = sanitize(r.institution || '').slice(0, 160);
    toHash.push({ row: i+1, uname, role, email, displayName, institution, r });
  }

  // Hash passwords async (non-blocking) — allows other requests to be served during this
  const validated = await Promise.all(toHash.map(async ({ row, uname, role, email, displayName, institution, r }) => {
    const hash = await new Promise((res, rej) =>
      require('bcryptjs').hash(r.password, 10, (err, h) => err ? rej(err) : res(h))
    );
    return { row, uname, hash, role, email, displayName, institution };
  }));

  // Now insert all valid rows inside a single fast transaction (no hashing inside)
  db.transaction(() => {
    for (const { row, uname, hash, role, email, displayName, institution } of validated) {
      if (db.prepare(`SELECT id FROM users WHERE username=?`).get(uname)) {
        errors.push({ row, error: `username '${uname}' already exists` }); continue;
      }
      if (db.prepare(`SELECT id FROM users WHERE LOWER(email)=LOWER(?)`).get(email)) {
        errors.push({ row, error: `email '${email}' already exists` }); continue;
      }
      const info = db.prepare(
        `INSERT INTO users (username, password_hash, role, display_name, email, institution, force_pw_change) VALUES (?,?,?,?,?,?,?)`
      ).run(uname, hash, role, displayName || null, email, institution || null, role === 'admin' ? 0 : 1);
      createdUsers.push({ id: info.lastInsertRowid, username: uname, role, email });
    }
  })();

  return ok(res, { created: createdUsers.length, errors, users: createdUsers });
}

// ── POST /api/admin/inventory/parse — parse CSV/XLSX asset inventory ────────
async function parseInventory(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  try {
    const params = new URLSearchParams(String(req.url || '').split('?')[1] || '');
    const filename = sanitize(params.get('filename') || req.headers['x-filename'] || 'inventory.csv').slice(0, 180);
    const buffer = await readRawBody(req);
    if (!buffer.length) return badRequest(res, 'Inventory file is empty');
    const parsed = parseInventoryBuffer(buffer, {
      filename,
      mime: req.headers['content-type'] || '',
    });
    return ok(res, parsed);
  } catch (e) {
    return badRequest(res, e.message || 'Inventory import failed');
  }
}

// ── GET /api/admin/batch/history ─────────────────────────────────────────
function batchHistory(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const rows = db.prepare(
    `SELECT br.*, u.username AS reset_by_name FROM batch_resets br
     LEFT JOIN users u ON u.id=br.reset_by ORDER BY br.reset_at DESC LIMIT 20`
  ).all();
  return ok(res, rows);
}


// ── POST /api/admin/analysts/:id/reset — wipe ONE analyst's progress ────────
function resetAnalyst(req, res, userId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const uid = parseInt(userId, 10);
  const user = db.prepare(`SELECT id, username, role FROM users WHERE id=?`).get(uid);
  if (!user) return notFound(res, 'User not found');
  if (user.role === 'admin') return badRequest(res, 'Cannot reset an admin account');

  archiveUserState({
    userId: uid,
    deletedBy: admin.id,
    note: `single_reset:${user.username}:reset by ${admin.username}`,
  });

  const tables = [
    'user_progress','user_answers','draft_answers','alert_closures',
    'user_alert_state','incidents','escalations','user_achievements',
    'streaks','lab_notes','bonus_lab_completions','platform_feedback',
  ];
  db.transaction(() => {
    for (const tbl of tables) {
      try { db.prepare(`DELETE FROM ${tbl} WHERE user_id=?`).run(uid); } catch {}
    }
    try {
      const submissionIds = db.prepare(`SELECT id FROM capstone_submissions WHERE user_id=?`).all(uid).map(row => row.id);
      submissionIds.forEach(rowId => db.prepare(`DELETE FROM capstone_files WHERE submission_id=?`).run(rowId));
      db.prepare(`DELETE FROM capstone_submissions WHERE user_id=?`).run(uid);
    } catch {}
    try {
      db.prepare(`UPDATE users SET points=0, extra_labs_bonus=0, last_lab_slug=NULL, last_question_id=NULL, last_active_at=NULL WHERE id=?`).run(uid);
    } catch {
      db.prepare(`UPDATE users SET points=0, last_lab_slug=NULL, last_question_id=NULL, last_active_at=NULL WHERE id=?`).run(uid);
    }
    try { db.prepare(`UPDATE leaderboard SET total_score=0, rank=0, labs_completed=0, accuracy=0 WHERE user_id=?`).run(uid); } catch {}
  })();
  invalidateLeaderboardCache();
  return ok(res, { reset: true, user_id: uid, username: user.username });
}


// ── GET /api/admin/graduation-exam ───────────────────────────────────────────
// Returns every analyst's theory answers for graduation-capstone (Q1-40)
function getGraduationExamResults(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;

  const lab = db.prepare("SELECT id FROM labs WHERE slug='graduation-capstone'").get();
  if (!lab) return ok(res, []);

  const analysts = db.prepare(
    "SELECT id, username FROM users WHERE role='analyst' ORDER BY username"
  ).all();

  const questions = db.prepare(
    `SELECT id, order_index, question, correct_answer
     FROM questions WHERE lab_id=? AND order_index<=40 ORDER BY order_index`
  ).all(lab.id);

  const results = analysts.map(u => {
    const answers = db.prepare(
      `SELECT question_id, submitted_answer, is_correct, pts_awarded
       FROM user_answers WHERE user_id=? AND question_id IN
       (SELECT id FROM questions WHERE lab_id=? AND order_index<=40)`
    ).all(u.id, lab.id);

    const answerMap = {};
    answers.forEach(a => { answerMap[a.question_id] = a; });

    const rows = questions.map(q => ({
      order_index:      q.order_index,
      question_preview: q.question.replace(/\n/g, ' ').slice(0, 80),
      correct_answer:   q.correct_answer,
      submitted_answer: answerMap[q.id]?.submitted_answer || null,
      is_correct:       answerMap[q.id]?.is_correct ? true : false,
      pts_awarded:      answerMap[q.id]?.pts_awarded || 0,
      answered:         !!answerMap[q.id],
    }));

    const done    = rows.filter(r => r.answered).length;
    const correct = rows.filter(r => r.is_correct).length;
    const score   = rows.reduce((s, r) => s + r.pts_awarded, 0);

    return { user_id: u.id, username: u.username,
             theory_done: done, theory_correct: correct,
             theory_total: questions.length, theory_score: score,
             answers: rows };
  });

  return ok(res, results);
}


// ── GET /api/admin/analyst-scores ────────────────────────────────────────────
// Consolidated graduation-capstone scorecard for all analysts
function getAnalystScores(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;

  const lab = db.prepare("SELECT id FROM labs WHERE slug='graduation-capstone'").get();
  if (!lab) return ok(res, []);

  const analysts = db.prepare(
    "SELECT id, username, created_at FROM users WHERE role='analyst' AND is_active=1 ORDER BY username"
  ).all();

  // Theory questions (Q1-40) and practical questions (Q41-54)
  const theoryQIds = db.prepare(
    'SELECT id FROM questions WHERE lab_id=? AND order_index<=40'
  ).all(lab.id).map(r => r.id);

  const practicalQIds = db.prepare(
    'SELECT id FROM questions WHERE lab_id=? AND order_index>=41'
  ).all(lab.id).map(r => r.id);

  const theoryMax    = db.prepare(
    'SELECT COALESCE(SUM(points),0) AS s FROM questions WHERE lab_id=? AND order_index<=40'
  ).get(lab.id).s;

  const practicalMax = db.prepare(
    'SELECT COALESCE(SUM(points),0) AS s FROM questions WHERE lab_id=? AND order_index>=41'
  ).get(lab.id).s;

  const results = analysts.map(u => {
    const answers = db.prepare(
      `SELECT question_id, is_correct, pts_awarded
       FROM user_answers WHERE user_id=? AND question_id IN
       (SELECT id FROM questions WHERE lab_id=?)`
    ).all(u.id, lab.id);

    const answerMap = {};
    answers.forEach(a => { answerMap[a.question_id] = a; });

    // Theory stats
    const theoryCorrect = theoryQIds.filter(id => answerMap[id]?.is_correct).length;
    const theoryScore   = theoryQIds.reduce((s, id) => s + (answerMap[id]?.pts_awarded || 0), 0);
    const theoryAnswered = theoryQIds.filter(id => answerMap[id]).length;

    // Practical stats
    const practicalAnswered = practicalQIds.filter(id => answerMap[id]).length;
    const practicalCorrect  = practicalQIds.filter(id => answerMap[id]?.is_correct).length;
    const practicalScore    = practicalQIds.reduce((s, id) => s + (answerMap[id]?.pts_awarded || 0), 0);
    const part2Started      = practicalAnswered > 0;
    const part2Complete     = practicalAnswered === practicalQIds.length;

    const totalScore = theoryScore + practicalScore;
    const totalMax   = theoryMax + practicalMax;
    const pct        = totalMax > 0 ? Math.round((totalScore / totalMax) * 100) : 0;

    return {
      user_id:           u.id,
      username:          u.username,
      joined:            u.created_at,
      // Theory
      theory_answered:   theoryAnswered,
      theory_total:      theoryQIds.length,
      theory_correct:    theoryCorrect,
      theory_score:      theoryScore,
      theory_max:        theoryMax,
      // Practical
      part2_started:     part2Started,
      part2_complete:    part2Complete,
      practical_answered: practicalAnswered,
      practical_total:   practicalQIds.length,
      practical_correct: practicalCorrect,
      practical_score:   practicalScore,
      practical_max:     practicalMax,
      // Totals
      total_score:  totalScore,
      total_max:    totalMax,
      pct,
    };
  });

  return ok(res, results);
}


// ── GET /api/admin/final-scores ───────────────────────────────────────────────
// Final weighted score for every analyst
function getFinalScores(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const { computeFinalScore } = require('../services/final_score');
  const analysts = db.prepare(
    "SELECT id, username FROM users WHERE role='analyst' AND is_active=1 ORDER BY username"
  ).all();
  const results = analysts.map(u => ({
    user_id: u.id, username: u.username,
    ...computeFinalScore(u.id),
  }));
  return ok(res, results);
}

// ── GET /api/admin/alerts/activity ─────────────────────────────────────────
function getAlertActivity(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const totals = {
    closures: db.prepare(`SELECT COUNT(*) AS c FROM alert_closures`).get().c,
    resolved: db.prepare(`SELECT COUNT(*) AS c FROM alert_closures WHERE classification IN ('resolved','closed')`).get().c,
    escalations: db.prepare(`SELECT COUNT(*) AS c FROM escalations`).get().c,
    false_positives: db.prepare(`SELECT COUNT(*) AS c FROM alert_closures WHERE classification='false_positive'`).get().c,
    correct: db.prepare(`SELECT COUNT(*) AS c FROM alert_closures WHERE is_correct=1`).get().c,
  };
  const recentClosures = db.prepare(
    `SELECT ac.id AS closure_id, ac.alert_id, ac.classification, ac.is_correct, ac.points_awarded, ac.closed_at,
            ac.triage_reason, ac.containment_steps, ac.eradication_steps, ac.recovery_steps, ac.rca_notes, ac.fp_reason,
            ac.investigation_score, ac.step_scores, ac.scoring_feedback,
            u.id AS user_id, u.username, u.display_name,
            sa.title AS alert_title, sa.severity, sa.category, sa.source, sa.host, sa.timestamp
       FROM alert_closures ac
       JOIN users u ON u.id=ac.user_id
       LEFT JOIN soc_alerts sa ON sa.id=ac.alert_id
      ORDER BY ac.closed_at DESC LIMIT 30`
  ).all();
  const recentEscalations = db.prepare(
    `SELECT e.id, e.alert_id, e.level, e.status, e.justification, e.created_at,
            u.id AS user_id, u.username, u.display_name,
            sa.title AS alert_title, sa.severity, sa.category, sa.source, sa.host, sa.timestamp
       FROM escalations e
       JOIN users u ON u.id=e.user_id
       LEFT JOIN soc_alerts sa ON sa.id=e.alert_id
      ORDER BY e.created_at DESC LIMIT 30`
  ).all();
  return ok(res, {
    totals,
    recent_closures: recentClosures.map(r => ({
      ...r,
      classification: r.classification === 'closed' ? 'resolved' : r.classification,
      is_correct: !!r.is_correct,
      analyst: r.display_name || r.username,
      note: r.classification === 'false_positive' ? r.fp_reason : r.triage_reason,
    })),
    recent_escalations: recentEscalations.map(r => ({
      ...r,
      analyst: r.display_name || r.username,
    })),
  });
}

function ratingDistribution(rows, field) {
  const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  rows.forEach(r => {
    const n = Number(r[field]);
    if (n >= 1 && n <= 5) dist[n] += 1;
  });
  return dist;
}

function getFeedback(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const rows = db.prepare(`
    SELECT pf.*, u.username, u.display_name, u.email, u.institution
      FROM platform_feedback pf
      JOIN users u ON u.id=pf.user_id
     ORDER BY pf.created_at DESC
     LIMIT 250
  `).all();

  const count = rows.length || 0;
  const avg = (field) => count
    ? Number((rows.reduce((sum, r) => sum + Number(r[field] || 0), 0) / count).toFixed(2))
    : 0;
  const sentiments = rows.reduce((acc, r) => {
    const key = r.sentiment || 'neutral';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, { positive: 0, neutral: 0, frustrated: 0 });

  return ok(res, {
    summary: {
      count,
      averages: {
        overall: avg('rating_overall'),
        labs: avg('rating_labs'),
        alerts: avg('rating_alerts'),
        usability: avg('rating_usability'),
      },
      distributions: {
        overall: ratingDistribution(rows, 'rating_overall'),
        labs: ratingDistribution(rows, 'rating_labs'),
        alerts: ratingDistribution(rows, 'rating_alerts'),
        usability: ratingDistribution(rows, 'rating_usability'),
      },
      sentiments,
    },
    recent: rows.slice(0, 60).map(r => ({
      id: r.id,
      user_id: r.user_id,
      analyst: r.display_name || r.username,
      username: r.username,
      email: r.email,
      institution: r.institution,
      rating_overall: r.rating_overall,
      rating_labs: r.rating_labs,
      rating_alerts: r.rating_alerts,
      rating_usability: r.rating_usability,
      sentiment: r.sentiment,
      comments: r.comments,
      blockers: r.blockers,
      requested_features: r.requested_features,
      created_at: r.created_at,
    })),
  });
}

module.exports = {
  getTrainingWindow, saveTrainingWindow, trainingWindowAction, reopenTrainingAccess, clearTrainingAccess,
  getStats, listUsers, createUser, updateUser, unlockUser, deleteUser, getProfile,
  batchReset, resetAnalyst, exportUsers, importUsers, parseInventory, batchHistory,
  listAdminAlerts, createAlert, updateAlert, deleteAlert, uploadEvidenceFile, deleteEvidenceFile,
  getProgress, listAdminLabs, createLab, updateLab, deleteLab,
  getLabQuestions, addQuestion, updateQuestion, deleteQuestion,
  getAnalystActivity, getGraduationExamResults, getAnalystScores, getFinalScores, getAlertActivity, getFeedback,
};
