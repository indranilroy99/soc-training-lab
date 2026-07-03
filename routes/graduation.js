'use strict';

const { requireAuth }            = require('../middleware/auth');
const { requireAdmin }           = require('../middleware/auth');
const { ok, notFound, badRequest } = require('../middleware/response');
const { db }                     = require('../db');
const { getPrerequisiteStatus, generateGraduationReport, GRADUATION_LAB_SLUG } = require('../services/graduation');
const { getLabProgressSnapshot, syncExamProgressForUser } = require('../services/lab_progress');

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
      // Get verdict from graduation report if available
      const report = generateGraduationReport(user.id);
      verdict = report?.verdict || null;
    }
  }

  return ok(res, { ...status, lab: lab || null, completed, verdict, completed_at: completedAt });
}

// GET /api/graduation/report  — analyst gets their graduation scorecard
function getMyReport(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  syncExamProgressForUser(user.id);
  const status = getPrerequisiteStatus(user.id);
  if (!status.unlocked) {
    return badRequest(res, `Graduation lab not yet unlocked. Complete ${status.missing?.length || 'required'} more labs first.`);
  }
  return ok(res, generateGraduationReport(user.id));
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
