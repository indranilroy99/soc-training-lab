'use strict';

const { requireAuth }            = require('../middleware/auth');
const { requireAdmin }           = require('../middleware/auth');
const { ok, notFound, badRequest } = require('../middleware/response');
const { db }                     = require('../db');
const { getPrerequisiteStatus, generateGraduationReport, GRADUATION_LAB_SLUG } = require('../services/graduation');
const { getLabProgressSnapshot, syncExamProgressForUser } = require('../services/lab_progress');
const { buildReleasedResultsPayload, getFinalAssessmentState } = require('../services/final_results');

// GET /api/graduation/status  — analyst checks if they're eligible
function getGraduationStatus(req, res) {
  const user   = requireAuth(req, res); if (!user) return;
  syncExamProgressForUser(user.id);
  const status = getPrerequisiteStatus(user.id);

  // Find the graduation lab
  const lab = db.prepare(`SELECT id, slug, title, description FROM labs WHERE slug=?`).get(GRADUATION_LAB_SLUG);

  // Check if graduation capstone is actually completed (not just unlocked)
  let completed = false;
  let verdict   = null;
  let completedAt = null;
  if (lab) {
    const progress = db.prepare(
      `SELECT status, completed_at FROM user_progress WHERE user_id=? AND lab_id=?`
    ).get(user.id, lab.id);
    const snapshot = getLabProgressSnapshot(user.id, lab);
    if (snapshot.completed) {
      completed   = true;
      completedAt = progress?.completed_at || null;
      const releasedResults = buildReleasedResultsPayload(user);
      verdict = releasedResults.available ? releasedResults.graduation_report?.verdict || null : null;
    }
  }

  const resultState = getFinalAssessmentState(user);
  return ok(res, {
    ...status,
    lab: lab || null,
    completed,
    verdict,
    completed_at: completedAt,
    results_released: !!resultState?.results_released,
    results_released_at: resultState?.results_released_at || null,
    result_available: !!resultState?.results_released && completed,
  });
}

// GET /api/graduation/report  — analyst gets their graduation scorecard
function getMyReport(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  syncExamProgressForUser(user.id);
  const status = getPrerequisiteStatus(user.id);
  if (!status.unlocked) {
    return badRequest(res, `Graduation lab not yet unlocked. Complete ${status.missing?.length || 'required'} more labs first.`);
  }
  const releasedResults = buildReleasedResultsPayload(user);
  if (!releasedResults.available) return ok(res, releasedResults);
  return ok(res, releasedResults.graduation_report || generateGraduationReport(user.id));
}

// GET /api/admin/graduation/report/:userId  — admin pulls any student's report
function getStudentReport(req, res, userId) {
  const admin = requireAdmin(req, res); if (!admin) return;
  const uid   = parseInt(userId, 10);
  const user  = db.prepare(`SELECT id FROM users WHERE id=?`).get(uid);
  if (!user) return notFound(res, 'User not found');
  return ok(res, generateGraduationReport(uid));
}

module.exports = { getGraduationStatus, getMyReport, getStudentReport };
