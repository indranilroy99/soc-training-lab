'use strict';

const path   = require('path');
const fs     = require('fs');
const cfg    = require('../config');
const { healthCheck, db } = require('../db');
const { jsonRes }     = require('../middleware/response');
const { apiLimiter, submitLimiter } = require('../middleware/rateLimit');
const { getRequestToken } = require('../middleware/auth');

const authRoutes   = require('./auth');
const userRoutes   = require('./user');
const labRoutes    = require('./labs');
const alertRoutes  = require('./alerts');
const lbRoutes     = require('./leaderboard');
const adminRoutes  = require('./admin');
const achRoutes    = require('./achievements');
const perfRoutes   = require('./performance');
const gradRoutes   = require('./graduation');
const pathRoutes   = require('./paths');
const noteRoutes   = require('./notes');
const capstoneRoutes = require('./capstone');
const faqRoutes    = require('./faq');
const gradebookRoutes = require('./gradebook');

const LAB_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ALERT_ID_RE = /^ALT-\d{3,6}$/;
const NUMERIC_ID_RE = /^[1-9]\d{0,8}$/;

function decodePathPart(part) {
  try { return decodeURIComponent(part); }
  catch { return null; }
}

function validSlug(part) {
  const decoded = decodePathPart(part);
  return decoded && LAB_SLUG_RE.test(decoded) ? decoded : null;
}

function validAlertId(part) {
  const decoded = decodePathPart(part);
  return decoded && ALERT_ID_RE.test(decoded) ? decoded : null;
}

function validNumericId(part) {
  const decoded = decodePathPart(part);
  if (!decoded || !NUMERIC_ID_RE.test(decoded)) return null;
  return Number(decoded);
}

function invalidParam(res) {
  return jsonRes(res, 400, { ok: false, error: 'Invalid route parameter' });
}

// ── MIME types ────────────────────────────────────────────────────────────
const MIME = {
  '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.js':'application/javascript; charset=utf-8', '.json':'application/json',
  '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg',
  '.svg':'image/svg+xml', '.ico':'image/x-icon',
  '.woff2':'font/woff2', '.woff':'font/woff', '.webp':'image/webp',
  '.eml':'message/rfc822', '.pcap':'application/vnd.tcpdump.pcap',
  '.log':'text/plain', '.txt':'text/plain',
  '.csv':'text/csv; charset=utf-8',
  '.pdf':'application/pdf',
  '.exe':'application/octet-stream', '.xlsm':'application/vnd.ms-excel.sheet.macroenabled.12',
  '.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const EVIDENCE_TYPE_RE = /^[a-z0-9-]{1,40}$/;
const EVIDENCE_FILE_RE = /^[A-Za-z0-9._ -]{1,180}$/;
const EVIDENCE_DOWNLOAD_MIME = {
  '.json':'application/json; charset=utf-8',
  '.pdf':'application/pdf',
  '.txt':'text/plain; charset=utf-8',
  '.log':'text/plain; charset=utf-8',
  '.csv':'text/csv; charset=utf-8',
  '.pcap':'application/vnd.tcpdump.pcap',
  '.pcapng':'application/vnd.tcpdump.pcap',
  '.eml':'application/octet-stream',
  '.exe':'application/octet-stream',
  '.xlsm':'application/vnd.ms-excel.sheet.macroenabled.12',
  '.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const BLOCKED_STATIC_EXT = new Set([
  '.db', '.sqlite', '.sqlite3', '.env', '.map', '.bak', '.backup', '.tmp', '.old',
]);

function isBlockedStaticPath(resolved) {
  const parts = resolved.split(path.sep);
  const name = path.basename(resolved);
  const ext = path.extname(name).toLowerCase();
  if (parts.some(p => p.startsWith('.') && p !== '.well-known')) return true;
  if (BLOCKED_STATIC_EXT.has(ext) || name.endsWith('~')) return true;
  if (/^(package-lock|package|server|config|db)\./i.test(name)) return true;
  return false;
}

function cacheHeaderFor(resolved, ext) {
  const normalised = resolved.split(path.sep).join('/');
  if (ext === '.html') return 'no-store';
  if (normalised.includes('/badges/') || normalised.includes('/assets/')) {
    return 'public, max-age=604800, stale-while-revalidate=86400';
  }
  if (normalised.includes('/evidence/')) return 'public, max-age=86400';
  return 'public, max-age=3600';
}

function serveFile(res, filePath, opts = {}) {
  const resolved  = path.resolve(filePath);
  const publicDir = path.resolve(cfg.PUBLIC);
  if (!resolved.startsWith(publicDir + path.sep) && resolved !== publicDir) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  if (isBlockedStaticPath(resolved)) {
    res.writeHead(404); res.end('Not found'); return;
  }
  const ext  = path.extname(resolved).toLowerCase();
  const mime = MIME[ext] || 'application/octet-stream';
  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) { res.writeHead(404); res.end('Not found'); return; }
    const isEvidence = resolved.includes(path.sep + 'evidence' + path.sep);
    const disposition = isEvidence ? `attachment; filename="${path.basename(resolved)}"` : undefined;
    const headers = {
      'Content-Type': mime,
      'Cache-Control': cacheHeaderFor(resolved, ext),
      'Content-Length': stat.size,
      'Last-Modified': stat.mtime.toUTCString(),
    };
    if (disposition) headers['Content-Disposition'] = disposition;
    res.writeHead(200, headers);
    if (opts.headOnly) {
      res.end();
      return;
    }
    fs.createReadStream(resolved).pipe(res);
  });
}

function evidenceSegment(part, re) {
  const decoded = decodePathPart(part);
  if (!decoded || decoded.includes('/') || decoded.includes('\\') || decoded.includes('..')) return null;
  return re.test(decoded) ? decoded : null;
}

function attachmentName(name) {
  return String(name || 'download').replace(/["\r\n]/g, '_');
}

function serveEvidenceDownload(req, res, rawType, rawFilename) {
  const { requireAuth } = require('../middleware/auth');
  const user = requireAuth(req, res);
  if (!user) return;

  const type = evidenceSegment(rawType, EVIDENCE_TYPE_RE);
  const filename = evidenceSegment(rawFilename, EVIDENCE_FILE_RE);
  if (!type || !filename) return invalidParam(res);

  const evidenceRoot = path.resolve(cfg.PUBLIC, 'evidence');
  const resolved = path.resolve(evidenceRoot, type, filename);
  if (!resolved.startsWith(evidenceRoot + path.sep)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }

  const ext = path.extname(resolved).toLowerCase();
  const mime = EVIDENCE_DOWNLOAD_MIME[ext] || 'application/octet-stream';
  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) { res.writeHead(404); res.end('Not found'); return; }
    const headers = {
      'Content-Type': mime,
      'Content-Disposition': `attachment; filename="${attachmentName(path.basename(resolved))}"`,
      'Content-Length': stat.size,
      'Last-Modified': stat.mtime.toUTCString(),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': 'sandbox',
      'Cross-Origin-Resource-Policy': 'same-origin',
    };
    res.writeHead(200, headers);
    if (req.method.toUpperCase() === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(resolved).pipe(res);
  });
}

function serveAnalystApp(res, opts = {}) {
  return serveFile(res, path.join(cfg.PUBLIC, 'analyst', 'index.html'), opts);
}

function serveAdminApp(res, opts = {}) {
  return serveFile(res, path.join(cfg.PUBLIC, 'admin', 'index.html'), opts);
}

function getStaticSessionUser(req) {
  const token = getRequestToken(req);
  if (!token) return null;

  const now = new Date().toISOString();
  try {
    return db.prepare(
      `SELECT u.id, u.username, u.role, u.is_active
         FROM sessions s
         JOIN users u ON u.id = s.user_id
        WHERE s.token = ? AND s.expires_at > ? AND u.is_active = 1`
    ).get(token, now) || null;
  } catch {
    return null;
  }
}

function redirectStatic(res, location) {
  res.writeHead(302, {
    Location: location,
    'Cache-Control': 'no-store',
  });
  res.end();
}

function serveProtectedAnalystApp(req, res, opts = {}) {
  const user = getStaticSessionUser(req);
  if (!user) return redirectStatic(res, '/');
  return serveAnalystApp(res, opts);
}

function serveProtectedAdminApp(req, res, opts = {}) {
  const user = getStaticSessionUser(req);
  if (!user) return redirectStatic(res, '/');
  if (user.role !== 'admin') return redirectStatic(res, '/analyst');
  return serveAdminApp(res, opts);
}

async function router(req, res) {
  const rawUrl = req.url || '/';
  const url    = rawUrl.split('?')[0];
  const method = req.method.toUpperCase();

  // Health check
  if (method === 'GET' && url === '/health') {
    const h = healthCheck();
    return jsonRes(res, h.ok ? 200 : 503, { ok: h.ok, pid: process.pid, ts: new Date().toISOString(), db_size_mb: h.db_size_mb, tables: h.tables });
  }

  // Version endpoint — public, no auth required
  if (method === 'GET' && url === '/api/version') {
    const versionFile = path.join(__dirname, '..', 'VERSION');
    const version = fs.existsSync(versionFile)
      ? fs.readFileSync(versionFile, 'utf8').trim()
      : require('../package.json').version;
    return jsonRes(res, 200, { version });
  }

  // Apply rate limiter to all API routes
  if (url.startsWith('/api/')) {
    let done = false;
    apiLimiter(req, res, () => { done = true; });
    if (!done) return;
  }

  // ── Auth ──────────────────────────────────────────────────────────────
  if (method === 'POST' && url === '/api/auth/login')  return authRoutes.login(req, res);
  if (method === 'POST' && url === '/api/auth/logout') return authRoutes.logout(req, res);

  // ── Force-password-change gate ───────────────────────────────────────
  // A user flagged force_pw_change=1 (the fresh admin on the default password,
  // or a CSV-imported analyst on a temp password) can do nothing but read
  // their profile and set a new password until they do. Enforced here so it
  // cannot be bypassed by calling the API directly — not just hidden in the UI.
  if (url.startsWith('/api/') && !(
    (method === 'GET'  && url === '/api/me') ||
    (method === 'POST' && url === '/api/user/password') ||
    (method === 'PUT'  && url === '/api/me/profile')
  )) {
    const token = getRequestToken(req);
    if (token) {
      let flagged = null;
      try {
        flagged = db.prepare(
          `SELECT u.force_pw_change
             FROM sessions s JOIN users u ON u.id = s.user_id
            WHERE s.token = ? AND s.expires_at > ? AND u.is_active = 1`
        ).get(token, new Date().toISOString());
      } catch { /* fall through to normal auth */ }
      if (flagged && Number(flagged.force_pw_change) === 1) {
        return jsonRes(res, 403, {
          ok: false,
          error: 'You must set a new password before continuing.',
          must_change_password: true,
        });
      }
    }
  }

  // ── Router-level admin guard (defense in depth) ──────────────────────
  // All /api/admin/* routes require admin role — checked here BEFORE dispatching
  // to individual handlers (each handler also calls requireAdmin internally).
  if (url.startsWith('/api/admin/')) {
    const { requireAdmin } = require('../middleware/auth');
    const _adminCheck = requireAdmin(req, res);
    if (!_adminCheck) return; // 403 already sent — analyst or unauthenticated request
    // fall through — individual handlers do their own requireAdmin call
  }

  // ── User ──────────────────────────────────────────────────────────────
  if (method === 'GET'  && url === '/api/me')            return userRoutes.getMe(req, res);
  if (method === 'GET'  && url === '/api/me/tour')       return userRoutes.getGuidedTour(req, res);
  if (method === 'PUT'  && url === '/api/me/tour')       return userRoutes.updateGuidedTour(req, res);
  if (method === 'GET'  && url === '/api/training/window') {
    const { requireAuth } = require('../middleware/auth');
    const { getTrainingAccess } = require('../services/training_window');
    const user = requireAuth(req, res);
    if (!user) return;
    return jsonRes(res, 200, { ok: true, training_access: getTrainingAccess(user) });
  }

  const artifactDownloadMatch = url.match(/^\/api\/artifacts\/([^/]+)\/([^/]+)\/download$/);
  if ((method === 'GET' || method === 'HEAD') && artifactDownloadMatch) {
    return serveEvidenceDownload(req, res, artifactDownloadMatch[1], artifactDownloadMatch[2]);
  }

  // Capstone submission routes
  if (method === 'GET' && url === '/api/me/submissions') {
    return capstoneRoutes.listMySubmissionSlots(req, res);
  }
  if (method === 'GET' && url === '/api/me/results') {
    return userRoutes.getMyResults(req, res);
  }
  if (method === 'GET' && url === '/api/admin/capstone-submissions') {
    return capstoneRoutes.adminListSubmissionMatrix(req, res);
  }

  const csMatch = url.match(/^\/api\/labs\/([^/]+)\/capstone\/(.+)$/);
  if (csMatch) {
    const [,rawSlug, cAction] = csMatch;
    const cSlug = validSlug(rawSlug);
    if (!cSlug) return invalidParam(res);
    if (method === 'POST' && cAction === 'submit')     return capstoneRoutes.submitCapstone(req, res, cSlug);
    if (method === 'GET'  && cAction === 'submission') return capstoneRoutes.getMySubmission(req, res, cSlug);
    if (method === 'DELETE' && cAction === 'submission') return capstoneRoutes.deleteMySubmission(req, res, cSlug);
  }
  const adminSubMatch = url.match(/^\/api\/admin\/analysts\/(\d+)\/capstone-submissions$/);
  if (method === 'GET'  && adminSubMatch) {
    const id = validNumericId(adminSubMatch[1]);
    if (!id) return invalidParam(res);
    return capstoneRoutes.adminGetSubmissions(req, res, id);
  }
  const adminFileMatch = url.match(/^\/api\/admin\/capstone-files\/(\d+)\/download$/);
  if (method === 'GET'  && adminFileMatch) {
    const id = validNumericId(adminFileMatch[1]);
    if (!id) return invalidParam(res);
    return capstoneRoutes.adminDownloadFile(req, res, id);
  }
  const adminReviewMatch = url.match(/^\/api\/admin\/capstone-submissions\/(\d+)\/review$/);
  if (method === 'PUT'  && adminReviewMatch) {
    const id = validNumericId(adminReviewMatch[1]);
    if (!id) return invalidParam(res);
    return capstoneRoutes.adminReviewSubmission(req, res, id);
  }
  if (method === 'GET'  && url === '/api/me/closures')   return userRoutes.getMyClosures(req, res);
  if (method === 'POST' && url === '/api/user/password') return userRoutes.changePassword(req, res);
  if (method === 'PUT'  && url === '/api/me/profile')       return userRoutes.updateProfile(req, res);
  if (method === 'POST' && url === '/api/me/draft')         return userRoutes.saveDraft(req, res);
  if (method === 'POST' && url === '/api/me/position')      return userRoutes.savePosition(req, res);
  if (method === 'GET'  && url === '/api/me/training-score') return gradebookRoutes.getMyScore(req, res);
  if (method === 'GET'  && url === '/api/me/performance') return perfRoutes.myPerformance(req, res);
  if (method === 'GET'  && url === '/api/admin/performance/all') return perfRoutes.allPerformance(req, res);

  // ── Graduation ──────────────────────────────────────────────────────
  if (method === 'GET'  && url === '/api/graduation/status') return gradRoutes.getGraduationStatus(req, res);
  if (method === 'GET'  && url === '/api/graduation/report') return gradRoutes.getMyReport(req, res);

  // ── Admin batch + CSV ──────────────────────────────────────────────────
  if (method === 'POST' && url === '/api/admin/batch/reset')   return adminRoutes.batchReset(req, res);
  if (method === 'GET'  && url === '/api/admin/batch/history') return adminRoutes.batchHistory(req, res);
  if (method === 'GET'  && url === '/api/admin/users/export')  return adminRoutes.exportUsers(req, res);
  if (method === 'POST' && url === '/api/admin/users/import')  return adminRoutes.importUsers(req, res);
  if (method === 'POST' && url === '/api/admin/inventory/parse') return adminRoutes.parseInventory(req, res);
  if (method === 'GET'  && url === '/api/admin/training/window') return adminRoutes.getTrainingWindow(req, res);
  if (method === 'PUT'  && url === '/api/admin/training/window') return adminRoutes.saveTrainingWindow(req, res);
  if (method === 'POST' && url === '/api/admin/training/window/action') return adminRoutes.trainingWindowAction(req, res);
  if (method === 'POST' && url === '/api/admin/training/reopen') return adminRoutes.reopenTrainingAccess(req, res);

  // Per-analyst reset
  const analystResetMatch = url.match(/^\/api\/admin\/analysts\/(\d+)\/reset$/);
  if (method === 'POST' && analystResetMatch) {
    const id = validNumericId(analystResetMatch[1]);
    if (!id) return invalidParam(res);
    return adminRoutes.resetAnalyst(req, res, id);
  }

  const gradReportMatch = url.match(/^\/api\/admin\/graduation\/report\/(\d+)$/);
  if (method === 'GET' && gradReportMatch) {
    const id = validNumericId(gradReportMatch[1]);
    if (!id) return invalidParam(res);
    return gradRoutes.getStudentReport(req, res, id);
  }
  // Drafts — return per-question drafts for a lab slug
  if (method === 'GET' && url.startsWith('/api/me/drafts/')) {
    const user = require('../middleware/auth').requireAuth(req, res);
    if (!user) return;
    const slug = validSlug(url.replace('/api/me/drafts/', ''));
    if (!slug) return invalidParam(res);
    const { db } = require('../db');
    const lab = db.prepare(`SELECT id FROM labs WHERE slug=?`).get(slug);
    if (!lab) return jsonRes(res, 200, { ok: true, drafts: {} });
    const rows = db.prepare(
      `SELECT question_id, draft_answer FROM draft_answers WHERE user_id=? AND lab_id=?`
    ).all(user.id, lab.id);
    const drafts = {};
    rows.forEach(r => { drafts[r.question_id] = r.draft_answer; });
    return jsonRes(res, 200, { ok: true, drafts });
  }

  // ── FAQ questions ─────────────────────────────────────────────────────
  if (method === 'POST' && url === '/api/faq/questions') return faqRoutes.submitQuestion(req, res);
  if (method === 'GET'  && url === '/api/faq/questions') return faqRoutes.listMyQuestions(req, res);
  if (method === 'GET'  && url === '/api/admin/faq/questions') return faqRoutes.adminListQuestions(req, res);
  const faqUpdateMatch = url.match(/^\/api\/admin\/faq\/questions\/(\d+)$/);
  if (method === 'PUT' && faqUpdateMatch) {
    const id = validNumericId(faqUpdateMatch[1]);
    if (!id) return invalidParam(res);
    return faqRoutes.adminUpdateQuestion(req, res, id);
  }

  // ── Leaderboard ───────────────────────────────────────────────────────
  if (method === 'GET'  && url === '/api/leaderboard')  return lbRoutes.getLeaderboard(req, res);

  // ── Achievements & Paths & Notes ──────────────────────────────────────
  if (method === 'GET'  && url === '/api/achievements') return achRoutes.listAchievements(req, res);
  if (method === 'GET'  && url === '/api/paths')        return pathRoutes.listPaths(req, res);

  const notesMatch = url.match(/^\/api\/labs\/([^/]+)\/notes$/);
  if (method === 'GET' && notesMatch) {
    const slug = validSlug(notesMatch[1]);
    if (!slug) return invalidParam(res);
    return noteRoutes.getNotes(req, res, slug);
  }
  if (method === 'PUT' && notesMatch) {
    const slug = validSlug(notesMatch[1]);
    if (!slug) return invalidParam(res);
    return noteRoutes.saveNotes(req, res, slug);
  }

  // ── Labs ──────────────────────────────────────────────────────────────
  if (method === 'GET'  && url === '/api/labs') return labRoutes.listLabs(req, res);

  const labSlugMatch = url.match(/^\/api\/labs\/([^/]+)$/);
  if (method === 'GET'  && labSlugMatch) {
    const slug = validSlug(labSlugMatch[1]);
    if (!slug) return invalidParam(res);
    return labRoutes.getLab(req, res, slug);
  }

  const submitMatch = url.match(/^\/api\/labs\/([^/]+)\/submit$/);
  if (method === 'POST' && submitMatch) {
    const slug = validSlug(submitMatch[1]);
    if (!slug) return invalidParam(res);
    let done = false;
    submitLimiter(req, res, () => { done = true; });
    if (!done) return;
    return labRoutes.submitAnswer(req, res, slug);
  }

  const hintMatch  = url.match(/^\/api\/labs\/([^/]+)\/hint$/);
  if (method === 'POST' && hintMatch) {
    const slug = validSlug(hintMatch[1]);
    if (!slug) return invalidParam(res);
    return labRoutes.requestHint(req, res, slug);
  }

  const resetMatch = url.match(/^\/api\/labs\/([^/]+)\/reset$/);
  if (method === 'POST' && resetMatch) {
    const slug = validSlug(resetMatch[1]);
    if (!slug) return invalidParam(res);
    return labRoutes.resetLab(req, res, slug);
  }

  // ── Alerts ────────────────────────────────────────────────────────────
  if (method === 'GET' && url.startsWith('/api/alerts') && url === '/api/alerts') return alertRoutes.listAlerts(req, res);

  const alertIdMatch     = url.match(/^\/api\/alerts\/([^/]+)$/);
  if (method === 'GET'  && alertIdMatch) {
    const id = validAlertId(alertIdMatch[1]);
    if (!id) return invalidParam(res);
    return alertRoutes.getAlert(req, res, id);
  }

  const alertStatusMatch = url.match(/^\/api\/alerts\/([^/]+)\/status$/);
  if (method === 'POST' && alertStatusMatch) {
    const id = validAlertId(alertStatusMatch[1]);
    if (!id) return invalidParam(res);
    return alertRoutes.updateAlertStatus(req, res, id);
  }

  const incidentMatch    = url.match(/^\/api\/alerts\/([^/]+)\/incident$/);
  if (method === 'GET'  && incidentMatch) {
    const id = validAlertId(incidentMatch[1]);
    if (!id) return invalidParam(res);
    return alertRoutes.getIncident(req, res, id);
  }
  if (method === 'POST' && incidentMatch) {
    const id = validAlertId(incidentMatch[1]);
    if (!id) return invalidParam(res);
    return alertRoutes.upsertIncident(req, res, id);
  }

  const escalateMatch    = url.match(/^\/api\/alerts\/([^/]+)\/escalate$/);
  if (method === 'POST' && escalateMatch) {
    const id = validAlertId(escalateMatch[1]);
    if (!id) return invalidParam(res);
    return alertRoutes.escalateAlert(req, res, id);
  }

  const escalationsMatch = url.match(/^\/api\/alerts\/([^/]+)\/escalations$/);
  if (method === 'GET'  && escalationsMatch) {
    const id = validAlertId(escalationsMatch[1]);
    if (!id) return invalidParam(res);
    return alertRoutes.getEscalations(req, res, id);
  }

  // ── Admin ─────────────────────────────────────────────────────────────
  if (method === 'GET'  && url === '/api/admin/stats')    return adminRoutes.getStats(req, res);
  if (method === 'GET'  && url === '/api/admin/users')    return adminRoutes.listUsers(req, res);
  if (method === 'POST' && url === '/api/admin/users')    return adminRoutes.createUser(req, res);
  if (method === 'GET'  && url === '/api/admin/alerts')   return adminRoutes.listAdminAlerts(req, res);
  if (method === 'POST' && url === '/api/admin/alerts')   return adminRoutes.createAlert(req, res);
  if (method === 'GET'  && url === '/api/admin/alerts/activity') return adminRoutes.getAlertActivity(req, res);
  if (method === 'POST' && url === '/api/admin/evidence/upload') return adminRoutes.uploadEvidenceFile(req, res);
  if (method === 'GET'  && url === '/api/admin/progress') return adminRoutes.getProgress(req, res);
  if (method === 'GET'  && url === '/api/admin/labs')     return adminRoutes.listAdminLabs(req, res);
  if (method === 'POST' && url === '/api/admin/labs')     return adminRoutes.createLab(req, res);

  const adminAlertMatch = url.match(/^\/api\/admin\/alerts\/([^/]+)$/);
  if (method === 'PUT' && adminAlertMatch) {
    const id = validAlertId(adminAlertMatch[1]);
    if (!id) return invalidParam(res);
    return adminRoutes.updateAlert(req, res, id);
  }
  if (method === 'DELETE' && adminAlertMatch) {
    const id = validAlertId(adminAlertMatch[1]);
    if (!id) return invalidParam(res);
    return adminRoutes.deleteAlert(req, res, id);
  }

  const adminEvidenceMatch = url.match(/^\/api\/admin\/evidence\/([^/]+)\/([^/]+)$/);
  if (method === 'DELETE' && adminEvidenceMatch) {
    const type = decodePathPart(adminEvidenceMatch[1]);
    const filename = decodePathPart(adminEvidenceMatch[2]);
    if (!type || !filename) return invalidParam(res);
    return adminRoutes.deleteEvidenceFile(req, res, type, filename);
  }

  const userUnlockMatch = url.match(/^\/api\/admin\/users\/(\d+)\/unlock$/);
  if (method === 'POST' && userUnlockMatch) {
    const id = validNumericId(userUnlockMatch[1]);
    if (!id) return invalidParam(res);
    return adminRoutes.unlockUser(req, res, id);
  }

  const trainingReopenClearMatch = url.match(/^\/api\/admin\/training\/reopen\/(\d+)$/);
  if (method === 'DELETE' && trainingReopenClearMatch) {
    const id = validNumericId(trainingReopenClearMatch[1]);
    if (!id) return invalidParam(res);
    return adminRoutes.clearTrainingAccess(req, res, id);
  }

  const userAdminMatch = url.match(/^\/api\/admin\/users\/(\d+)$/);
  if (method === 'PUT'    && userAdminMatch) {
    const id = validNumericId(userAdminMatch[1]);
    if (!id) return invalidParam(res);
    return adminRoutes.updateUser(req, res, id);
  }
  if (method === 'DELETE' && userAdminMatch) {
    const id = validNumericId(userAdminMatch[1]);
    if (!id) return invalidParam(res);
    return adminRoutes.deleteUser(req, res, id);
  }

  const adminLabIdMatch = url.match(/^\/api\/admin\/labs\/(\d+)$/);
  if (method === 'PUT'    && adminLabIdMatch) {
    const id = validNumericId(adminLabIdMatch[1]);
    if (!id) return invalidParam(res);
    return adminRoutes.updateLab(req, res, id);
  }
  if (method === 'DELETE' && adminLabIdMatch) {
    const id = validNumericId(adminLabIdMatch[1]);
    if (!id) return invalidParam(res);
    return adminRoutes.deleteLab(req, res, id);
  }

  const adminLabQsMatch = url.match(/^\/api\/admin\/labs\/(\d+)\/questions$/);
  if (method === 'GET'  && adminLabQsMatch) {
    const id = validNumericId(adminLabQsMatch[1]);
    if (!id) return invalidParam(res);
    return adminRoutes.getLabQuestions(req, res, id);
  }
  if (method === 'POST' && adminLabQsMatch) {
    const id = validNumericId(adminLabQsMatch[1]);
    if (!id) return invalidParam(res);
    return adminRoutes.addQuestion(req, res, id);
  }

  const adminQMatch = url.match(/^\/api\/admin\/questions\/(\d+)$/);
  if (method === 'PUT'    && adminQMatch) {
    const id = validNumericId(adminQMatch[1]);
    if (!id) return invalidParam(res);
    return adminRoutes.updateQuestion(req, res, id);
  }
  if (method === 'DELETE' && adminQMatch) {
    const id = validNumericId(adminQMatch[1]);
    if (!id) return invalidParam(res);
    return adminRoutes.deleteQuestion(req, res, id);
  }

  const analystActMatch = url.match(/^\/api\/admin\/analysts\/(\d+)\/activity$/);
  if (method === 'GET' && analystActMatch) {
    const id = validNumericId(analystActMatch[1]);
    if (!id) return invalidParam(res);
    return adminRoutes.getAnalystActivity(req, res, id);
  }

  if (method === 'GET' && url === '/api/admin/graduation-exam') return adminRoutes.getGraduationExamResults(req, res);
  if (method === 'GET' && url === '/api/admin/analyst-scores') return adminRoutes.getAnalystScores(req, res);
  if (method === 'GET' && url === '/api/admin/final-scores') return adminRoutes.getFinalScores(req, res);

  // ── Gradebook (centralised Training Score) ──────────────────────────────
  if (method === 'GET'  && url === '/api/admin/gradebook') return gradebookRoutes.getGradebook(req, res);
  if (method === 'POST' && url === '/api/admin/gradebook/release') return gradebookRoutes.setRelease(req, res);
  const gbUserMatch = url.match(/^\/api\/admin\/gradebook\/(\d+)$/);
  if (method === 'GET' && gbUserMatch) {
    const id = validNumericId(gbUserMatch[1]);
    if (!id) return invalidParam(res);
    return gradebookRoutes.getAnalystGradebook(req, res, id);
  }
  const gbGradeMatch = url.match(/^\/api\/admin\/gradebook\/(\d+)\/report$/);
  if (method === 'PUT' && gbGradeMatch) {
    const id = validNumericId(gbGradeMatch[1]);
    if (!id) return invalidParam(res);
    return gradebookRoutes.gradeReport(req, res, id);
  }

  const analystProfileMatch = url.match(/^\/api\/admin\/analysts\/(\d+)\/profile$/);
  if (method === 'GET' && analystProfileMatch) {
    const id = validNumericId(analystProfileMatch[1]);
    if (!id) return invalidParam(res);
    return adminRoutes.getProfile(req, res, id);
  }

  // ── Static files ──────────────────────────────────────────────────────
  if (method === 'GET' || method === 'HEAD') {
    const headOnly = method === 'HEAD';
    if (url === '/' || url === '/login' || url === '/login.html')
      return serveFile(res, path.join(cfg.PUBLIC, 'login.html'), { headOnly });
    if (url === '/analyst' || url === '/analyst/')
      return serveProtectedAnalystApp(req, res, { headOnly });
    if (url === '/admin' || url === '/admin/')
      return serveProtectedAdminApp(req, res, { headOnly });

    const analystPathMatch = url.match(/^\/analyst\/(.+)$/);
    if (analystPathMatch) {
      const subPath = analystPathMatch[1].replace(/\/+$/, '');
      if (/^(dashboard|alerts|soc|labs|assessments|results|artefacts|achievements|leaderboard|profile|help)$/.test(subPath)) {
        return serveProtectedAnalystApp(req, res, { headOnly });
      }
      const labPathMatch = subPath.match(/^labs\/([^/]+)$/);
      if (labPathMatch) {
        const slug = validSlug(labPathMatch[1]);
        if (!slug) return invalidParam(res);
        return serveProtectedAnalystApp(req, res, { headOnly });
      }
    }

    const adminPathMatch = url.match(/^\/admin\/(.+)$/);
    if (adminPathMatch) {
      const subPath = adminPathMatch[1].replace(/\/+$/, '');
      if (/^(overview|live|live-classroom|students|users|analysts|progress|alerts|grading|content|reports|settings|help|performance|leaderboard|exam-results|analyst-scores|labs|inventory)$/.test(subPath)) {
        return serveProtectedAdminApp(req, res, { headOnly });
      }
      const analystProfilePath = subPath.match(/^analyst-profile\/(\d+)$/);
      if (analystProfilePath) {
        const id = validNumericId(analystProfilePath[1]);
        if (!id) return invalidParam(res);
        return serveProtectedAdminApp(req, res, { headOnly });
      }
    }

    let normalised;
    try { normalised = path.posix.normalize(decodeURIComponent(url)).replace(/^\/+/, ''); }
    catch { return jsonRes(res, 400, { ok: false, error: 'Invalid path' }); }

    if (normalised === 'evidence' || normalised.startsWith('evidence/')) {
      res.writeHead(404); res.end('Not found'); return;
    }

    const filePath = path.join(cfg.PUBLIC, normalised);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return serveFile(res, filePath, { headOnly });
    }
  }

  jsonRes(res, 404, { ok: false, error: 'Not found' });
}

module.exports = { router };
