'use strict';

const path   = require('path');
const fs     = require('fs');
const { db } = require('../db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { ok, badRequest, notFound } = require('../middleware/response');
const { parseUpload, UPLOAD_DIR } = require('../middleware/upload');
const { requireTrainingWriteAccess } = require('../services/training_window');

const SUBMISSION_SLOTS = [
  {
    slug: 'week-1-lab-report',
    label: 'Week 1 Lab Report',
    type: 'lab_report',
    cadence: 'Week 1',
    description: 'Upload the first weekly lab report or exercise evidence pack.',
  },
  {
    slug: 'week-2-lab-report',
    label: 'Week 2 Lab Report',
    type: 'lab_report',
    cadence: 'Week 2',
    description: 'Upload the second weekly lab report or exercise evidence pack.',
  },
  {
    slug: 'capstone-1',
    label: 'Capstone 1',
    type: 'capstone',
    cadence: 'Capstone',
    description: 'Upload the first capstone deliverable for instructor review.',
  },
  {
    slug: 'capstone-2',
    label: 'Capstone 2',
    type: 'capstone',
    cadence: 'Capstone',
    description: 'Upload the second capstone deliverable for instructor review.',
  },
];

const SLOT_BY_SLUG = new Map(SUBMISSION_SLOTS.map(slot => [slot.slug, slot]));

// Slugs that accept trainee report/evidence submissions.
const CAPSTONE_SLUGS = new Set([
  'lab-s2-20',
  'lab-s3c-14',
  'lab-s3c-15',
  'lab-sp-22',
  'graduation-capstone',
  ...SUBMISSION_SLOTS.map(slot => slot.slug),
]);

function deleteSubmissionFiles(submissionId) {
  const oldFiles = db.prepare(`SELECT stored_name FROM capstone_files WHERE submission_id=?`).all(submissionId);
  oldFiles.forEach(f => {
    const fp = path.join(UPLOAD_DIR, f.stored_name);
    try { fs.unlinkSync(fp); } catch {}
  });
  db.prepare(`DELETE FROM capstone_files WHERE submission_id=?`).run(submissionId);
}

function hydrateSubmission(submission) {
  if (!submission) return null;
  const slot = SLOT_BY_SLUG.get(submission.lab_slug);
  return {
    ...submission,
    lab_title: submission.lab_title || slot?.label || submission.lab_slug,
    slot_label: slot?.label || null,
    files: db.prepare(
      `SELECT id, original_name, mime_type, file_size, uploaded_at FROM capstone_files WHERE submission_id=?`
    ).all(submission.id),
  };
}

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
  if (!reportText && files.length === 0) {
    return badRequest(res, 'Attach a file or add a short submission note');
  }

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
    // Remove old files from disk + DB before replacing them.
    deleteSubmissionFiles(existing.id);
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

  return ok(res, { submission: hydrateSubmission({ ...sub, lab_slug: slug }) });
}

// ── GET /api/me/submissions ──────────────────────────────────────────────────
async function listMySubmissionSlots(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  const placeholders = SUBMISSION_SLOTS.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT id, lab_slug, report_text, status, admin_notes, ir_score, reviewed_at, created_at, updated_at
    FROM capstone_submissions
    WHERE user_id=? AND lab_slug IN (${placeholders})
  `).all(user.id, ...SUBMISSION_SLOTS.map(slot => slot.slug));
  const bySlug = new Map(rows.map(row => [row.lab_slug, hydrateSubmission(row)]));
  return ok(res, {
    slots: SUBMISSION_SLOTS.map((slot, index) => ({
      ...slot,
      order: index + 1,
      submitted: bySlug.has(slot.slug),
      submission: bySlug.get(slot.slug) || null,
    })),
  });
}

// ── DELETE /api/labs/:slug/capstone/submission ───────────────────────────────
async function deleteMySubmission(req, res, slug) {
  const user = requireAuth(req, res); if (!user) return;
  if (!requireTrainingWriteAccess(user, res)) return;

  if (!CAPSTONE_SLUGS.has(slug)) return notFound(res, 'Not a submission-enabled lab');
  const existing = db.prepare(
    `SELECT id FROM capstone_submissions WHERE user_id=? AND lab_slug=?`
  ).get(user.id, slug);
  if (!existing) return ok(res, { removed: false });

  db.transaction(() => {
    deleteSubmissionFiles(existing.id);
    db.prepare(`DELETE FROM capstone_submissions WHERE id=?`).run(existing.id);
  })();

  return ok(res, { removed: true });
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

  const result = subs.map(s => hydrateSubmission(s));
  const slotSubmissions = new Map(
    result
      .filter(s => SLOT_BY_SLUG.has(s.lab_slug))
      .map(s => [s.lab_slug, s])
  );

  return ok(res, {
    submissions: result,
    slots: SUBMISSION_SLOTS.map((slot, index) => ({
      ...slot,
      order: index + 1,
      submitted: slotSubmissions.has(slot.slug),
      submission: slotSubmissions.get(slot.slug) || null,
    })),
  });
}

// ── GET /api/admin/capstone-submissions ──────────────────────────────────────
async function adminListSubmissionMatrix(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;

  const analysts = db.prepare(`
    SELECT id, username, display_name, email, institution, last_active_at, is_active
      FROM users
     WHERE role='analyst' AND is_active=1
     ORDER BY COALESCE(NULLIF(display_name,''), username) COLLATE NOCASE
  `).all();

  const slugs = SUBMISSION_SLOTS.map(slot => slot.slug);
  const placeholders = slugs.map(() => '?').join(',');
  const submissions = db.prepare(`
    SELECT cs.id, cs.user_id, cs.lab_slug, cs.report_text, cs.status, cs.admin_notes,
           cs.ir_score, cs.reviewed_at, cs.created_at, cs.updated_at,
           l.title AS lab_title
      FROM capstone_submissions cs
      LEFT JOIN labs l ON l.slug = cs.lab_slug
     WHERE cs.lab_slug IN (${placeholders})
     ORDER BY cs.updated_at DESC, cs.created_at DESC
  `).all(...slugs).map(s => hydrateSubmission(s));

  const byUserSlot = new Map(submissions.map(s => [`${s.user_id}:${s.lab_slug}`, s]));
  const rows = analysts.map(user => {
    const slots = SUBMISSION_SLOTS.map((slot, index) => {
      const submission = byUserSlot.get(`${user.id}:${slot.slug}`) || null;
      return {
        ...slot,
        order: index + 1,
        submitted: !!submission,
        submission,
      };
    });
    const submittedCount = slots.filter(slot => slot.submitted).length;
    const pendingReviewCount = slots.filter(slot => slot.submission?.status === 'submitted').length;
    const reviewedCount = slots.filter(slot => slot.submission && slot.submission.status !== 'submitted').length;
    const lastSubmission = slots
      .map(slot => slot.submission?.updated_at || slot.submission?.created_at || null)
      .filter(Boolean)
      .sort()
      .pop() || null;
    return {
      user,
      slots,
      submitted_count: submittedCount,
      missing_count: SUBMISSION_SLOTS.length - submittedCount,
      pending_review_count: pendingReviewCount,
      reviewed_count: reviewedCount,
      complete: submittedCount === SUBMISSION_SLOTS.length,
      last_submission_at: lastSubmission,
    };
  });

  const totalExpected = analysts.length * SUBMISSION_SLOTS.length;
  const submittedTotal = rows.reduce((sum, row) => sum + row.submitted_count, 0);
  const pendingReviewTotal = rows.reduce((sum, row) => sum + row.pending_review_count, 0);
  return ok(res, {
    slots: SUBMISSION_SLOTS.map((slot, index) => ({ ...slot, order: index + 1 })),
    rows,
    summary: {
      analysts: analysts.length,
      slots: SUBMISSION_SLOTS.length,
      total_expected: totalExpected,
      submitted: submittedTotal,
      missing: totalExpected - submittedTotal,
      complete_analysts: rows.filter(row => row.complete).length,
      pending_review: pendingReviewTotal,
    },
  });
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

module.exports = {
  submitCapstone,
  getMySubmission,
  listMySubmissionSlots,
  deleteMySubmission,
  adminGetSubmissions,
  adminListSubmissionMatrix,
  adminDownloadFile,
  adminReviewSubmission,
  CAPSTONE_SLUGS,
  SUBMISSION_SLOTS,
};
