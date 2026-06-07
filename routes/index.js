'use strict';

const path   = require('path');
const fs     = require('fs');
const cfg    = require('../config');
const { healthCheck } = require('../db');
const { jsonRes }     = require('../middleware/response');
const { apiLimiter, submitLimiter } = require('../middleware/rateLimit');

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

// ── MIME types ────────────────────────────────────────────────────────────
const MIME = {
  '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.js':'application/javascript; charset=utf-8', '.json':'application/json',
  '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg',
  '.svg':'image/svg+xml', '.ico':'image/x-icon',
  '.woff2':'font/woff2', '.woff':'font/woff', '.webp':'image/webp',
  '.eml':'message/rfc822', '.pcap':'application/vnd.tcpdump.pcap',
  '.log':'text/plain', '.txt':'text/plain',
  '.exe':'application/octet-stream', '.xlsm':'application/vnd.ms-excel.sheet.macroenabled.12',
  '.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

function serveFile(res, filePath) {
  const resolved  = path.resolve(filePath);
  const publicDir = path.resolve(cfg.PUBLIC);
  if (!resolved.startsWith(publicDir + path.sep) && resolved !== publicDir) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  const ext  = path.extname(resolved).toLowerCase();
  const mime = MIME[ext] || 'application/octet-stream';
  fs.readFile(resolved, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    const isEvidence = resolved.includes(path.sep + 'evidence' + path.sep);
    const disposition = isEvidence ? `attachment; filename="${path.basename(resolved)}"` : undefined;
    const headers = { 'Content-Type': mime, 'Cache-Control': ext==='.html' ? 'no-store' : 'public, max-age=3600' };
    if (disposition) headers['Content-Disposition'] = disposition;
    res.writeHead(200, headers);
    res.end(data);
  });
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

  // Capstone submission routes
  const csMatch = url.match(/^\/api\/labs\/([^/]+)\/capstone\/(.+)$/);
  if (csMatch) {
    const [,cSlug, cAction] = csMatch;
    if (method === 'POST' && cAction === 'submit')     return capstoneRoutes.submitCapstone(req, res, cSlug);
    if (method === 'GET'  && cAction === 'submission') return capstoneRoutes.getMySubmission(req, res, cSlug);
  }
  const adminSubMatch = url.match(/^\/api\/admin\/analysts\/(\d+)\/capstone-submissions$/);
  if (method === 'GET'  && adminSubMatch) return capstoneRoutes.adminGetSubmissions(req, res, parseInt(adminSubMatch[1]));
  const adminFileMatch = url.match(/^\/api\/admin\/capstone-files\/(\d+)\/download$/);
  if (method === 'GET'  && adminFileMatch) return capstoneRoutes.adminDownloadFile(req, res, parseInt(adminFileMatch[1]));
  const adminReviewMatch = url.match(/^\/api\/admin\/capstone-submissions\/(\d+)\/review$/);
  if (method === 'PUT'  && adminReviewMatch) return capstoneRoutes.adminReviewSubmission(req, res, parseInt(adminReviewMatch[1]));
  if (method === 'GET'  && url === '/api/me/closures')   return userRoutes.getMyClosures(req, res);
  if (method === 'POST' && url === '/api/user/password') return userRoutes.changePassword(req, res);
  if (method === 'PUT'  && url === '/api/me/profile')       return userRoutes.updateProfile(req, res);
  if (method === 'POST' && url === '/api/me/draft')         return userRoutes.saveDraft(req, res);
  if (method === 'POST' && url === '/api/me/position')      return userRoutes.savePosition(req, res);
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

  // Per-analyst reset
  const analystResetMatch = url.match(/^\/api\/admin\/analysts\/(\d+)\/reset$/);
  if (method === 'POST' && analystResetMatch) return adminRoutes.resetAnalyst(req, res, analystResetMatch[1]);

  const gradReportMatch = url.match(/^\/api\/admin\/graduation\/report\/(\d+)$/);
  if (method === 'GET' && gradReportMatch) return gradRoutes.getStudentReport(req, res, gradReportMatch[1]);
  // Drafts — return per-question drafts for a lab slug
  if (method === 'GET' && url.startsWith('/api/me/drafts/')) {
    const user = require('../middleware/auth').requireAuth(req, res);
    if (!user) return;
    const slug = url.replace('/api/me/drafts/', '');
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

  // ── Leaderboard ───────────────────────────────────────────────────────
  if (method === 'GET'  && url === '/api/leaderboard')  return lbRoutes.getLeaderboard(req, res);

  // ── Achievements & Paths & Notes ──────────────────────────────────────
  if (method === 'GET'  && url === '/api/achievements') return achRoutes.listAchievements(req, res);
  if (method === 'GET'  && url === '/api/paths')        return pathRoutes.listPaths(req, res);

  const notesMatch = url.match(/^\/api\/labs\/([^/]+)\/notes$/);
  if (method === 'GET' && notesMatch)  return noteRoutes.getNotes(req, res, notesMatch[1]);
  if (method === 'PUT' && notesMatch)  return noteRoutes.saveNotes(req, res, notesMatch[1]);

  // ── Labs ──────────────────────────────────────────────────────────────
  if (method === 'GET'  && url === '/api/labs') return labRoutes.listLabs(req, res);

  const labSlugMatch = url.match(/^\/api\/labs\/([^/]+)$/);
  if (method === 'GET'  && labSlugMatch) return labRoutes.getLab(req, res, labSlugMatch[1]);

  const submitMatch = url.match(/^\/api\/labs\/([^/]+)\/submit$/);
  if (method === 'POST' && submitMatch) {
    let done = false;
    submitLimiter(req, res, () => { done = true; });
    if (!done) return;
    return labRoutes.submitAnswer(req, res, submitMatch[1]);
  }

  const hintMatch  = url.match(/^\/api\/labs\/([^/]+)\/hint$/);
  if (method === 'POST' && hintMatch)  return labRoutes.requestHint(req, res, hintMatch[1]);

  const resetMatch = url.match(/^\/api\/labs\/([^/]+)\/reset$/);
  if (method === 'POST' && resetMatch) return labRoutes.resetLab(req, res, resetMatch[1]);

  // ── Alerts ────────────────────────────────────────────────────────────
  if (method === 'GET' && url.startsWith('/api/alerts') && url === '/api/alerts') return alertRoutes.listAlerts(req, res);

  const alertIdMatch     = url.match(/^\/api\/alerts\/([A-Z0-9-]+)$/);
  if (method === 'GET'  && alertIdMatch)  return alertRoutes.getAlert(req, res, alertIdMatch[1]);

  const alertStatusMatch = url.match(/^\/api\/alerts\/([A-Z0-9-]+)\/status$/);
  if (method === 'POST' && alertStatusMatch) return alertRoutes.updateAlertStatus(req, res, alertStatusMatch[1]);

  const incidentMatch    = url.match(/^\/api\/alerts\/([A-Z0-9-]+)\/incident$/);
  if (method === 'GET'  && incidentMatch) return alertRoutes.getIncident(req, res, incidentMatch[1]);
  if (method === 'POST' && incidentMatch) return alertRoutes.upsertIncident(req, res, incidentMatch[1]);

  const escalateMatch    = url.match(/^\/api\/alerts\/([A-Z0-9-]+)\/escalate$/);
  if (method === 'POST' && escalateMatch) return alertRoutes.escalateAlert(req, res, escalateMatch[1]);

  const escalationsMatch = url.match(/^\/api\/alerts\/([A-Z0-9-]+)\/escalations$/);
  if (method === 'GET'  && escalationsMatch) return alertRoutes.getEscalations(req, res, escalationsMatch[1]);

  // ── Admin ─────────────────────────────────────────────────────────────
  if (method === 'GET'  && url === '/api/admin/stats')    return adminRoutes.getStats(req, res);
  if (method === 'GET'  && url === '/api/admin/users')    return adminRoutes.listUsers(req, res);
  if (method === 'POST' && url === '/api/admin/users')    return adminRoutes.createUser(req, res);
  if (method === 'GET'  && url === '/api/admin/alerts/activity') return adminRoutes.getAlertActivity(req, res);
  if (method === 'GET'  && url === '/api/admin/progress') return adminRoutes.getProgress(req, res);
  if (method === 'GET'  && url === '/api/admin/labs')     return adminRoutes.listAdminLabs(req, res);
  if (method === 'POST' && url === '/api/admin/labs')     return adminRoutes.createLab(req, res);

  const userUnlockMatch = url.match(/^\/api\/admin\/users\/(\d+)\/unlock$/);
  if (method === 'POST' && userUnlockMatch) return adminRoutes.unlockUser(req, res, userUnlockMatch[1]);

  const userAdminMatch = url.match(/^\/api\/admin\/users\/(\d+)$/);
  if (method === 'PUT'    && userAdminMatch) return adminRoutes.updateUser(req, res, userAdminMatch[1]);
  if (method === 'DELETE' && userAdminMatch) return adminRoutes.deleteUser(req, res, userAdminMatch[1]);

  const adminLabIdMatch = url.match(/^\/api\/admin\/labs\/(\d+)$/);
  if (method === 'PUT'    && adminLabIdMatch) return adminRoutes.updateLab(req, res, adminLabIdMatch[1]);
  if (method === 'DELETE' && adminLabIdMatch) return adminRoutes.deleteLab(req, res, adminLabIdMatch[1]);

  const adminLabQsMatch = url.match(/^\/api\/admin\/labs\/(\d+)\/questions$/);
  if (method === 'GET'  && adminLabQsMatch) return adminRoutes.getLabQuestions(req, res, adminLabQsMatch[1]);
  if (method === 'POST' && adminLabQsMatch) return adminRoutes.addQuestion(req, res, adminLabQsMatch[1]);

  const adminQMatch = url.match(/^\/api\/admin\/questions\/(\d+)$/);
  if (method === 'PUT'    && adminQMatch) return adminRoutes.updateQuestion(req, res, adminQMatch[1]);
  if (method === 'DELETE' && adminQMatch) return adminRoutes.deleteQuestion(req, res, adminQMatch[1]);

  const analystActMatch = url.match(/^\/api\/admin\/analysts\/(\d+)\/activity$/);
  if (method === 'GET' && analystActMatch) return adminRoutes.getAnalystActivity(req, res, analystActMatch[1]);

  if (method === 'GET' && url === '/api/admin/graduation-exam') return adminRoutes.getGraduationExamResults(req, res);
  if (method === 'GET' && url === '/api/admin/analyst-scores') return adminRoutes.getAnalystScores(req, res);
  if (method === 'GET' && url === '/api/admin/final-scores') return adminRoutes.getFinalScores(req, res);

  const analystProfileMatch = url.match(/^\/api\/admin\/analysts\/(\d+)\/profile$/);
  if (method === 'GET' && analystProfileMatch) return adminRoutes.getProfile(req, res, analystProfileMatch[1]);

  // ── Static files ──────────────────────────────────────────────────────
  if (method === 'GET') {
    if (url === '/' || url === '/login' || url === '/login.html')
      return serveFile(res, path.join(cfg.PUBLIC, 'login.html'));
    if (url === '/analyst' || url === '/analyst/')
      return serveFile(res, path.join(cfg.PUBLIC, 'analyst', 'index.html'));
    if (url === '/admin' || url === '/admin/')
      return serveFile(res, path.join(cfg.PUBLIC, 'admin', 'index.html'));

    // Logo proxy — fetch from diaas.in once and cache locally
    if (url === '/assets/diaas-logo.png') {
      const logoPath = path.join(cfg.PUBLIC, 'assets', 'diaas-logo.png');
      if (fs.existsSync(logoPath) && fs.statSync(logoPath).size > 1000) {
        return serveFile(res, logoPath);
      }
      // Fetch and cache
      const https = require('https');
      const http  = require('http');
      const logoUrl = 'https://diaas.in/assets/images/Diaas_Logo.png';
      const proto = logoUrl.startsWith('https') ? https : http;
      proto.get(logoUrl, (r) => {
        if (r.statusCode === 200) {
          const chunks = [];
          r.on('data', c => chunks.push(c));
          r.on('end', () => {
            const buf = Buffer.concat(chunks);
            fs.mkdirSync(path.dirname(logoPath), { recursive: true });
            fs.writeFileSync(logoPath, buf);
            res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public,max-age=86400' });
            res.end(buf);
          });
        } else { jsonRes(res, 404, { ok:false, error:'Logo not found' }); }
      }).on('error', () => jsonRes(res, 502, { ok:false, error:'Logo fetch failed' }));
      return;
    }

    let normalised;
    try { normalised = path.posix.normalize(decodeURIComponent(url)).replace(/^\/+/, ''); }
    catch { return jsonRes(res, 400, { ok: false, error: 'Invalid path' }); }

    const filePath = path.join(cfg.PUBLIC, normalised);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return serveFile(res, filePath);
    }
  }

  jsonRes(res, 404, { ok: false, error: 'Not found' });
}

module.exports = { router };
