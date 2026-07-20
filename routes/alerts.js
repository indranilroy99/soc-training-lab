'use strict';

const { db }                 = require('../db');
const { requireAuth }        = require('../middleware/auth');
const { parseBody }          = require('../middleware/security');
const { ok, notFound, badRequest } = require('../middleware/response');
const { sanitize }                 = require('../middleware/validate');
const { getUserAlertStatus, setUserAlertStatus } = require('../services/users');
const { scoreIRAnswers, pointsFromScore }         = require('../services/scoring');
const { checkAchievements } = require('../services/achievements');
const { updateStreak }       = require('../services/streaks');
const { requireTrainingWriteAccess } = require('../services/training_window');

function isTruePositive(alert) {
  if (alert && alert.is_true_positive !== undefined && alert.is_true_positive !== null) {
    return Number(alert.is_true_positive) !== 0;
  }

  const title = String(alert.title || '').toLowerCase();
  const cat   = String(alert.category || '').toLowerCase();
  return !title.includes('[benign]') && !title.includes('false positive') && !cat.includes('test');
}

function cleanTriageText(value, max = 3000) {
  return sanitize(String(value || '')).trim().slice(0, max);
}

// GET /api/alerts
function listAlerts(req, res) {
  const user   = requireAuth(req, res); if (!user) return;
  const url    = req.url;
  const qs     = url.includes('?') ? new URLSearchParams(url.split('?')[1]) : new URLSearchParams();

  const severity = qs.get('severity');
  const category = qs.get('category');
  const search   = (qs.get('q') || '').trim();
  const status   = qs.get('status');
  const requestedLimit = parseInt(qs.get('limit') || '100', 10);
  const limit    = Math.min(Math.max(Number.isFinite(requestedLimit) ? requestedLimit : 100, 1), 500);
  // Guard NaN like `limit` above — Math.max(0, NaN) is NaN, which binds into
  // "LIMIT ? OFFSET ?" and makes better-sqlite3 throw a datatype mismatch (500).
  const requestedOffset = parseInt(qs.get('offset') || '0', 10);
  const offset   = Math.max(0, Number.isFinite(requestedOffset) ? requestedOffset : 0);

  const where = []; const args = [];
  if (severity) { where.push(`LOWER(COALESCE(severity,''))=?`); args.push(String(severity).toLowerCase()); }
  if (category) { where.push('category=?'); args.push(category); }
  if (search) {
    where.push(`(id LIKE ? OR title LIKE ? OR description LIKE ? OR category LIKE ? OR severity LIKE ?
                 OR source LIKE ? OR host LIKE ? OR username LIKE ? OR src_ip LIKE ? OR dst_ip LIKE ?
                 OR process LIKE ? OR event_id LIKE ? OR mitre_tactic LIKE ? OR mitre_technique LIKE ?
                 OR raw_log LIKE ?)`);
    const q = `%${search}%`;
    args.push(q, q, q, q, q, q, q, q, q, q, q, q, q, q, q);
  }

  // Status filter: analysts get an independent training queue; seeded/global status
  // must not make an alert look closed before that analyst has triaged it.
  if (status && user.role !== 'admin') {
    where.push(`COALESCE(
      (SELECT uas.status FROM user_alert_state uas WHERE uas.user_id=? AND uas.alert_id=soc_alerts.id),
      'open'
    ) = ?`);
    args.push(user.id, status);
  } else if (status && user.role === 'admin') {
    where.push('status=?'); args.push(status);
  }

  const whereStr = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const orderArgs = [];
  const searchOrder = search
    ? `CASE
         WHEN LOWER(id)=LOWER(?) THEN 0
         WHEN LOWER(id) LIKE LOWER(?) THEN 1
         ELSE 2
       END,`
    : '';
  if (search) orderArgs.push(search, `${search}%`);

  const alerts = db.prepare(
    `SELECT id, severity, category, title, description, source, host, src_ip, dst_ip, username,
            raw_log,
            process, event_id, mitre_tactic, mitre_technique, status, timestamp
     FROM soc_alerts ${whereStr}
     ORDER BY ${searchOrder}
              CASE LOWER(COALESCE(severity,''))
                WHEN 'critical' THEN 1
                WHEN 'high' THEN 2
                WHEN 'medium' THEN 3
                WHEN 'low' THEN 4
                ELSE 5
              END,
              timestamp DESC
     LIMIT ? OFFSET ?`
  ).all(...args, ...orderArgs, limit, offset).map(a => ({
    ...a,
    severity: String(a.severity || 'low').toLowerCase(),
    status: user.role === 'admin' ? a.status : getUserAlertStatus(user.id, a.id, 'open'),
  }));

  const total = db.prepare(`SELECT COUNT(*) as c FROM soc_alerts ${whereStr}`).get(...args).c;

  const counts = db.prepare(`SELECT LOWER(COALESCE(severity,'low')) AS severity, COUNT(*) as n FROM soc_alerts GROUP BY LOWER(COALESCE(severity,'low'))`)
    .all().reduce((acc, r) => { acc[r.severity] = r.n; return acc; }, {});

  return ok(res, { alerts, total, counts });
}

// GET /api/alerts/:id
function getAlert(req, res, alertId) {
  const user  = requireAuth(req, res); if (!user) return;
  const alert = db.prepare(`SELECT * FROM soc_alerts WHERE id=?`).get(alertId);
  if (!alert) return notFound(res, 'Alert not found');

  ['iocs','timeline','network_flow'].forEach(f => {
    try { alert[f] = JSON.parse(alert[f] || 'null'); } catch { alert[f] = null; }
  });

  if (user.role !== 'admin') {
    alert.status = getUserAlertStatus(user.id, alert.id, 'open');
    // is_true_positive is the grading key for triage classification, and
    // recommendations is the instructor's answer guidance — SELECT * shipped
    // both to trainees, letting them read the answer before classifying.
    delete alert.is_true_positive;
    delete alert.recommendations;
  }
  return ok(res, alert);
}

// POST /api/alerts/:id/status
async function updateAlertStatus(req, res, alertId) {
  const user = requireAuth(req, res); if (!user) return;
  if (!requireTrainingWriteAccess(user, res)) return;
  const body = await parseBody(req);
  const status = String(body.status || '').trim();
  const triage_reason = cleanTriageText(body.triage_reason);
  const containment_steps = cleanTriageText(body.containment_steps);
  const eradication_steps = cleanTriageText(body.eradication_steps);
  const recovery_steps = cleanTriageText(body.recovery_steps);
  const rca_notes = cleanTriageText(body.rca_notes);
  const fp_reason = cleanTriageText(body.fp_reason);

  const ALLOWED = ['open', 'investigating', 'false_positive', 'resolved', 'closed', 'escalated_l2', 'escalated_l3'];
  if (!ALLOWED.includes(status)) return badRequest(res, `status must be one of: ${ALLOWED.join(', ')}`);
  const normalizedStatus = status === 'closed' ? 'resolved' : status;

  const alert = db.prepare('SELECT id, category, title, severity, is_true_positive FROM soc_alerts WHERE id=?').get(alertId);
  if (!alert) return notFound(res, 'Alert not found');

  if (normalizedStatus === 'false_positive' && !fp_reason) {
    return badRequest(res, 'Justification required to close as false positive');
  }
  if (normalizedStatus === 'resolved') {
    const required = { triage_reason, containment_steps, eradication_steps, recovery_steps, rca_notes };
    const missing  = Object.entries(required).filter(([, v]) => !v?.trim()).map(([k]) => k);
    if (missing.length) return badRequest(res, `All IR steps are required. Missing: ${missing.join(', ')}`);
  }

  let points_awarded = 0, is_correct = 0, investigation_score = 0;
  let step_scores = {}, scoring_feedback = [];

  if (normalizedStatus === 'resolved' || normalizedStatus === 'false_positive') {
    // Prevent double-scoring once an analyst has submitted a final decision.
    const existingClosure = db.prepare(
      `SELECT id, is_correct, points_awarded FROM alert_closures WHERE user_id=? AND alert_id=?`
    ).get(user.id, alertId);
    if (existingClosure) {
      return ok(res, {
        alertId, status: 'already_decided',
        is_correct: !!existingClosure.is_correct,
        points_awarded: 0,  // no additional points
        investigation_score: 0,
        streak: 0, streak_bonus: 0,
        message: 'You have already submitted a final decision for this alert.',
      });
    }

    const isTP = isTruePositive(alert);

    if (normalizedStatus === 'resolved' && isTP) {
      is_correct = 1;
      const result = scoreIRAnswers(alertId, { triage_reason, containment_steps, eradication_steps, recovery_steps, rca_notes });
      investigation_score = result.investigation_score;
      step_scores         = result.step_scores;
      scoring_feedback    = result.feedback;
      points_awarded      = pointsFromScore(investigation_score);
    } else if (normalizedStatus === 'false_positive' && !isTP) {
      is_correct = 1; points_awarded = 3;
    }

    db.prepare(
      `INSERT INTO alert_closures
         (alert_id, user_id, classification, triage_reason, containment_steps,
          eradication_steps, recovery_steps, rca_notes, fp_reason,
          is_correct, points_awarded, investigation_score, step_scores, scoring_feedback)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(alertId, user.id, normalizedStatus,
          triage_reason || null, containment_steps || null,
          eradication_steps || null, recovery_steps || null,
          rca_notes || null, fp_reason || null,
          is_correct, points_awarded, investigation_score || 0,
          JSON.stringify(step_scores || {}), JSON.stringify(scoring_feedback || []));

    if (points_awarded > 0) {
      db.prepare('UPDATE users SET points=COALESCE(points,0)+? WHERE id=?').run(points_awarded, user.id);
    }
  }

  setUserAlertStatus(user.id, alertId, normalizedStatus);

  // Update streak on ANY alert submission (attendance = any activity)
  const alertStreak = updateStreak(user.id);

  // Award achievements only on correct classification
  let newAchievements = [];
  if (is_correct) {
    newAchievements = checkAchievements(user.id);
  }

  return ok(res, {
    alertId, status: normalizedStatus, is_correct, points_awarded,
    investigation_score: investigation_score || 0,
    streak: alertStreak.current || 0, streak_bonus: alertStreak.bonus || 0,
    step_scores:         step_scores || {},
    scoring_feedback:    scoring_feedback || [],
    new_achievements:    newAchievements,
  });
}

// GET/POST /api/alerts/:id/incident
function getIncident(req, res, alertId) {
  const user = requireAuth(req, res); if (!user) return;
  const inc  = db.prepare('SELECT * FROM incidents WHERE alert_id=? AND user_id=?').get(alertId, user.id);
  return ok(res, inc || null);
}

async function upsertIncident(req, res, alertId) {
  const user = requireAuth(req, res); if (!user) return;
  if (!requireTrainingWriteAccess(user, res)) return;
  const body = await parseBody(req);
  const stage = String(body.stage || '').trim();
  const notes = cleanTriageText(body.notes);
  const title = cleanTriageText(body.title, 200);
  const VALID_STAGES = ['identification','containment','eradication','recovery','rca','closed'];
  if (!VALID_STAGES.includes(stage)) return badRequest(res, 'Invalid stage');

  // foreign_keys is ON, so inserting against a missing alert throws a FK error
  // that surfaces as an opaque 500. escalateAlert already checks this.
  const alertExists = db.prepare('SELECT 1 FROM soc_alerts WHERE id=?').get(alertId);
  if (!alertExists) return notFound(res, 'Alert not found');

  const existing = db.prepare('SELECT * FROM incidents WHERE alert_id=? AND user_id=?').get(alertId, user.id);
  const now      = new Date().toISOString();
  const stageCol = { containment:'containment_at', eradication:'eradication_at', recovery:'recovery_at', rca:'rca_at', closed:'closed_at' }[stage];

  if (!existing) {
    // File the notes under the stage actually submitted, and stamp that
    // stage's timestamp. Hardcoding 'identification' misfiled the first save
    // whenever the trainee started at a later stage.
    const initialNotes = notes ? { [stage]: notes } : {};
    const cols = ['alert_id', 'user_id', 'title', 'stage', 'notes', 'created_at', 'updated_at'];
    const vals = [alertId, user.id, title || null, stage, JSON.stringify(initialNotes), now, now];
    if (stageCol) { cols.push(stageCol); vals.push(now); }
    db.prepare(
      `INSERT INTO incidents (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(',')})`
    ).run(...vals);
  } else {
    let parsedNotes = {};
    try { parsedNotes = JSON.parse(existing.notes || '{}'); } catch {}
    if (notes) parsedNotes[stage] = notes;
    const updates = ['stage=?', 'notes=?', 'updated_at=?'];
    const vals    = [stage, JSON.stringify(parsedNotes), now];
    if (stageCol && !existing[stageCol]) { updates.push(`${stageCol}=?`); vals.push(now); }
    vals.push(alertId, user.id);
    db.prepare(`UPDATE incidents SET ${updates.join(', ')} WHERE alert_id=? AND user_id=?`).run(...vals);
  }

  setUserAlertStatus(user.id, alertId, stage === 'closed' ? 'resolved' : 'investigating');
  const result = db.prepare('SELECT * FROM incidents WHERE alert_id=? AND user_id=?').get(alertId, user.id);
  return ok(res, { incident: result });
}

// POST /api/alerts/:id/escalate
async function escalateAlert(req, res, alertId) {
  const user  = requireAuth(req, res); if (!user) return;
  if (!requireTrainingWriteAccess(user, res)) return;
  const alert = db.prepare(`SELECT id FROM soc_alerts WHERE id=?`).get(alertId);
  if (!alert) return notFound(res, 'Alert not found');
  const body = await parseBody(req);
  const level = String(body.level || '').trim().toUpperCase();
  const justification = cleanTriageText(body.justification, 2000);
  const validLevel = ['L2','L3'].includes(level) ? level : 'L2';
  const info = db.prepare(`INSERT INTO escalations (alert_id, user_id, level, justification) VALUES (?,?,?,?)`)
    .run(alertId, user.id, validLevel, justification || null);
  const status = validLevel === 'L3' ? 'escalated_l3' : 'escalated_l2';
  setUserAlertStatus(user.id, alertId, status);
  return ok(res, { escalation_id: info.lastInsertRowid, status });
}

// GET /api/alerts/:id/escalations
function getEscalations(req, res, alertId) {
  const user = requireAuth(req, res); if (!user) return;
  // Analysts see only their own escalations; filtering by alert_id alone let
  // every trainee read each other's justifications and identities.
  const rows = user.role === 'admin'
    ? db.prepare(
        `SELECT e.id, e.alert_id, e.level, e.justification, e.status, e.created_at, u.username
         FROM escalations e JOIN users u ON u.id = e.user_id
         WHERE e.alert_id=? ORDER BY e.created_at ASC`
      ).all(alertId)
    : db.prepare(
        `SELECT e.id, e.alert_id, e.level, e.justification, e.status, e.created_at, u.username
         FROM escalations e JOIN users u ON u.id = e.user_id
         WHERE e.alert_id=? AND e.user_id=? ORDER BY e.created_at ASC`
      ).all(alertId, user.id);
  return ok(res, rows);
}

module.exports = { listAlerts, getAlert, updateAlertStatus, getIncident, upsertIncident, escalateAlert, getEscalations };
