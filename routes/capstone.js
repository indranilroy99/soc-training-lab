'use strict';

const path   = require('path');
const fs     = require('fs');
const { db } = require('../db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { ok, badRequest, notFound, unauthorized } = require('../middleware/response');
const { parseUpload, UPLOAD_DIR } = require('../middleware/upload');
const { requireTrainingWriteAccess } = require('../services/training_window');

// Slugs that are capstone labs (submission-enabled)
const CAPSTONE_SLUGS = new Set([
  'lab-s2-20', 'lab-s3c-14', 'lab-s3c-15', 'lab-sp-22', 'graduation-capstone'
]);

// ── POST /api/labs/:slug/capstone/submit ──────────────────────────────────────
async function submitCapstone(req, res, slug) {
  const user = requireAuth(req, res); if (!user) return;
  if (!requireTrainingWriteAccess(user, res)) return;

  if (!CAPSTONE_SLUGS.has(slug)) return notFound(res, 'Not a capstone lab');

  let fields, files, warnings;
  try {
    ({ fields, files, warnings } = await parseUpload(req));
  } catch (e) {
    return badRequest(res, e.message || 'Upload failed');
  }

  const reportText = (fields.report_text || '').trim().substring(0, 50000);

  // Upsert submission row
  const existing = db.prepare(
    `SELECT id FROM capstone_submissions WHERE user_id=? AND lab_slug=?`
  ).get(user.id, slug);

  let submissionId;
  if (existing) {
    db.prepare(
      `UPDATE capstone_submissions SET report_text=?, status='submitted', updated_at=datetime('now') WHERE id=?`
    ).run(reportText, existing.id);
    submissionId = existing.id;
    // Remove old files from disk + DB
    const oldFiles = db.prepare(`SELECT stored_name FROM capstone_files WHERE submission_id=?`).all(existing.id);
    oldFiles.forEach(f => {
      const fp = path.join(UPLOAD_DIR, f.stored_name);
      try { fs.unlinkSync(fp); } catch {}
    });
    db.prepare(`DELETE FROM capstone_files WHERE submission_id=?`).run(existing.id);
  } else {
    const result = db.prepare(
      `INSERT INTO capstone_submissions (user_id, lab_slug, report_text) VALUES (?,?,?)`
    ).run(user.id, slug, reportText);
    submissionId = result.lastInsertRowid;
  }

  // Insert file records
  const insertFile = db.prepare(
    `INSERT INTO capstone_files (submission_id, original_name, stored_name, mime_type, file_size) VALUES (?,?,?,?,?)`
  );
  files.forEach(f => {
    insertFile.run(submissionId, f.originalName, f.storedName, f.mimeType, f.size);
  });

  return ok(res, {
    submission_id: submissionId,
    files_saved: files.length,
    warnings: warnings || [],
  });
}

// ── GET /api/labs/:slug/capstone/submission ───────────────────────────────────
async function getMySubmission(req, res, slug) {
  const user = requireAuth(req, res); if (!user) return;
  if (!CAPSTONE_SLUGS.has(slug)) return notFound(res, 'Not a capstone lab');

  const sub = db.prepare(
    `SELECT id, report_text, status, admin_notes, created_at, updated_at FROM capstone_submissions WHERE user_id=? AND lab_slug=?`
  ).get(user.id, slug);

  if (!sub) return ok(res, { submission: null });

  const files = db.prepare(
    `SELECT id, original_name, mime_type, file_size, uploaded_at FROM capstone_files WHERE submission_id=?`
  ).all(sub.id);

  return ok(res, { submission: { ...sub, files } });
}

// ── GET /api/admin/analysts/:id/capstone-submissions ─────────────────────────
async function adminGetSubmissions(req, res, userId) {
  const admin = requireAdmin(req, res); if (!admin) return;

  const subs = db.prepare(`
    SELECT cs.id, cs.lab_slug, cs.report_text, cs.status, cs.admin_notes,
           cs.reviewed_at, cs.created_at, cs.updated_at,
           l.title AS lab_title
    FROM capstone_submissions cs
    LEFT JOIN labs l ON l.slug = cs.lab_slug
    WHERE cs.user_id = ?
    ORDER BY cs.created_at DESC
  `).all(userId);

  const result = subs.map(s => ({
    ...s,
    files: db.prepare(
      `SELECT id, original_name, mime_type, file_size, uploaded_at FROM capstone_files WHERE submission_id=?`
    ).all(s.id)
  }));

  return ok(res, { submissions: result });
}

// ── GET /api/admin/capstone-files/:id/download ───────────────────────────────
async function adminDownloadFile(req, res, fileId) {
  const admin = requireAdmin(req, res); if (!admin) return;

  const file = db.prepare(`SELECT * FROM capstone_files WHERE id=?`).get(fileId);
  if (!file) return notFound(res, 'File not found');

  const uploadRoot = path.resolve(UPLOAD_DIR);
  const filePath = path.resolve(UPLOAD_DIR, file.stored_name);
  if (!filePath.startsWith(uploadRoot + path.sep)) return badRequest(res, 'Invalid path');
  if (!fs.existsSync(filePath)) return notFound(res, 'File missing from disk');

  const safeName = file.original_name.replace(/[^a-zA-Z0-9._\-() ]/g, '_');
  res.writeHead(200, {
    'Content-Type': file.mime_type,
    'Content-Disposition': `attachment; filename="${safeName}"`,
    'Content-Length': file.file_size,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(filePath).pipe(res);
}

// ── PUT /api/admin/capstone-submissions/:id/review ───────────────────────────
async function adminReviewSubmission(req, res, subId) {
  const admin = requireAdmin(req, res); if (!admin) return;

  let body;
  try {
    const { parseBody } = require('../middleware/security');
    body = await parseBody(req);
  } catch { body = {}; }

  const { status, admin_notes, ir_score } = body;
  const validStatuses = ['submitted','reviewed','passed','failed'];
  if (!validStatuses.includes(status)) return badRequest(res, 'Invalid status');

  // ir_score is optional — null means not yet graded, 0-100 is valid
  const irScoreVal = ir_score !== undefined && ir_score !== null && ir_score !== ''
    ? Math.min(100, Math.max(0, parseInt(ir_score, 10) || 0))
    : null;

  const result = db.prepare(`
    UPDATE capstone_submissions
    SET status=?, admin_notes=?, ir_score=?, reviewed_by=?, reviewed_at=datetime('now'), updated_at=datetime('now')
    WHERE id=?
  `).run(status, (admin_notes||'').substring(0,2000), irScoreVal, admin.id, subId);

  if (!result.changes) return notFound(res, 'Submission not found');
  return ok(res, { updated: true });
}

module.exports = { submitCapstone, getMySubmission, adminGetSubmissions, adminDownloadFile, adminReviewSubmission, CAPSTONE_SLUGS };
