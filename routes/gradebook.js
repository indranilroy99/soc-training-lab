'use strict';

const { db } = require('../db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { ok, badRequest, notFound } = require('../middleware/response');
const { parseBody } = require('../middleware/security');
const { requireInt } = require('../middleware/validate');
const { computeTrainingScore, REPORT_SLUGS, REPORT_MAX_EACH } = require('../services/training_score');
const { applyTrainingAction } = require('../services/training_window');

const REPORT_SLUG_SET = new Set(REPORT_SLUGS.map(r => r.slug));

// GET /api/me/training-score — the signed-in analyst's own score.
// Reports and the capstone are withheld until the instructor releases results.
function getMyScore(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  const score = computeTrainingScore(user.id);
  if (!score.released) {
    return ok(res, {
      ...score,
      training_score: null, // official total hidden until release
      components: {
        ...score.components,
        reports:  { ...score.components.reports,  held: true, marks: null, breakdown: undefined },
        capstone: { ...score.components.capstone, marks: null },
      },
    });
  }
  return ok(res, score);
}

// GET /api/admin/gradebook — every analyst as one row, the single source of
// truth for the admin. Auto components are read-only; only the reports are
// graded here.
function getGradebook(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const analysts = db.prepare(
    `SELECT id, username, display_name FROM users WHERE role='analyst' AND is_active=1 ORDER BY username`
  ).all();

  const released = db.prepare(`SELECT results_released FROM training_windows WHERE id=1`).get();
  const rows = analysts.map(a => {
    const s = computeTrainingScore(a.id);
    return {
      user_id: a.id,
      username: a.username,
      display_name: a.display_name || null,
      stack2: s.components.stack2.marks,
      stack3: s.components.stack3.marks,
      reports: s.components.reports.marks,
      reports_graded: s.components.reports.graded_count,
      reports_submitted: s.components.reports.submitted_count,
      capstone: s.components.capstone.marks,
      training_score: s.training_score,
      provisional_score: s.provisional_score,
      grade: s.grade.grade,
      grade_tier: s.grade.tier,
      xp: s.xp.total,
    };
  });

  return ok(res, {
    results_released: Number(released?.results_released || 0) === 1,
    report_slugs: REPORT_SLUGS,
    report_max_each: REPORT_MAX_EACH,
    analysts: rows,
  });
}

// GET /api/admin/gradebook/:userId — one analyst's full breakdown + the report
// files, for the grading drawer.
function getAnalystGradebook(req, res, userId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const idErr = requireInt(userId, 'userId', { min: 1 });
  if (idErr) return badRequest(res, idErr);
  const user = db.prepare(`SELECT id, username, display_name FROM users WHERE id=? AND role='analyst'`).get(userId);
  if (!user) return notFound(res, 'Analyst not found');

  const score = computeTrainingScore(user.id);

  // Attach each report's submission id + files so the drawer can preview them.
  const reports = score.components.reports.breakdown.map(r => {
    const sub = db.prepare(
      `SELECT id, report_text, report_marks, admin_notes, updated_at
         FROM capstone_submissions WHERE user_id=? AND lab_slug=?`
    ).get(user.id, r.slug);
    const files = sub
      ? db.prepare(`SELECT id, original_name, file_size FROM capstone_files WHERE submission_id=?`).all(sub.id)
      : [];
    return {
      ...r,
      submission_id: sub?.id || null,
      report_text: sub?.report_text || null,
      admin_notes: sub?.admin_notes || null,
      updated_at: sub?.updated_at || null,
      files,
    };
  });

  return ok(res, {
    user: { id: user.id, username: user.username, display_name: user.display_name || null },
    score,
    reports,
  });
}

// PUT /api/admin/gradebook/:userId/report — grade one report 0-5.
async function gradeReport(req, res, userId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const idErr = requireInt(userId, 'userId', { min: 1 });
  if (idErr) return badRequest(res, idErr);

  const body = await parseBody(req);
  const slug = String(body.slug || '');
  if (!REPORT_SLUG_SET.has(slug)) return badRequest(res, 'Unknown report');

  // marks null clears the grade; otherwise 0..5
  let marks = null;
  if (body.marks !== null && body.marks !== undefined && body.marks !== '') {
    marks = parseInt(body.marks, 10);
    if (Number.isNaN(marks) || marks < 0 || marks > REPORT_MAX_EACH) {
      return badRequest(res, `Marks must be between 0 and ${REPORT_MAX_EACH}`);
    }
  }
  const notes = body.admin_notes !== undefined
    ? String(body.admin_notes || '').slice(0, 2000)
    : undefined;

  const user = db.prepare(`SELECT id FROM users WHERE id=? AND role='analyst'`).get(userId);
  if (!user) return notFound(res, 'Analyst not found');

  const existing = db.prepare(`SELECT id FROM capstone_submissions WHERE user_id=? AND lab_slug=?`).get(userId, slug);
  if (existing) {
    db.prepare(
      `UPDATE capstone_submissions
          SET report_marks=?,
              admin_notes = CASE WHEN ? IS NOT NULL THEN ? ELSE admin_notes END,
              status = CASE WHEN ? IS NOT NULL THEN 'reviewed' ELSE status END,
              reviewed_by=?, reviewed_at=datetime('now'), updated_at=datetime('now')
        WHERE id=?`
    ).run(marks, notes ?? null, notes ?? null, marks, admin.id, existing.id);
  } else {
    // Allow grading even if the file was handed in offline — records the mark.
    db.prepare(
      `INSERT INTO capstone_submissions (user_id, lab_slug, report_marks, admin_notes, status, reviewed_by, reviewed_at)
       VALUES (?,?,?,?, 'reviewed', ?, datetime('now'))`
    ).run(userId, slug, marks, notes ?? null, admin.id);
  }

  const score = computeTrainingScore(userId);
  return ok(res, { updated: true, reports: score.components.reports, training_score: score.training_score });
}

// POST /api/admin/gradebook/release  { released: true|false }
async function setRelease(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const body = await parseBody(req);
  const action = body.released ? 'release_results' : 'hide_results';
  applyTrainingAction(action, {}, admin.id);
  const row = db.prepare(`SELECT results_released FROM training_windows WHERE id=1`).get();
  return ok(res, { results_released: Number(row?.results_released || 0) === 1 });
}

module.exports = { getMyScore, getGradebook, getAnalystGradebook, gradeReport, setRelease };
