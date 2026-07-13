'use strict';

const { db } = require('../db');

const ASSESSMENT_LAB_SLUGS = new Set(['lab-s2-20', 'graduation-capstone']);
const FINAL_SUBMISSION_REQUIRED_SLUGS = new Set(['lab-s2-20', 'graduation-capstone']);

function isAssessmentLabSlug(slug) {
  return ASSESSMENT_LAB_SLUGS.has(String(slug || ''));
}

function requiresFinalSubmission(slug) {
  return FINAL_SUBMISSION_REQUIRED_SLUGS.has(String(slug || ''));
}

function buildLabProgressSnapshot(lab, raw = {}) {
  const totalQuestions = Number(raw.totalQuestions || 0);
  const answeredQuestions = Number(raw.answeredQuestions || 0);
  const correctQuestions = Number(raw.correctQuestions || 0);
  const score = Number(raw.score || 0);
  const reportSubmitted = !!raw.reportSubmitted;
  const examMode = Number(lab?.is_exam || 0) === 1;
  const requiresSubmission = requiresFinalSubmission(lab?.slug);

  const questionsDone = examMode ? answeredQuestions : correctQuestions;
  const questionsSatisfied = totalQuestions > 0 && questionsDone >= totalQuestions;
  const started = answeredQuestions > 0 || reportSubmitted;
  const completed = questionsSatisfied && (!requiresSubmission || reportSubmitted);
  const status = completed ? 'completed' : (started ? 'in_progress' : 'not_started');

  return {
    total_questions: totalQuestions,
    answered_questions: answeredQuestions,
    correct_questions: correctQuestions,
    questions_done: questionsDone,
    score,
    report_submitted: reportSubmitted,
    requires_submission: requiresSubmission,
    questions_satisfied: questionsSatisfied,
    started,
    completed,
    status,
  };
}

function getLabProgressSnapshot(userId, lab) {
  const totalQuestions = db.prepare(
    `SELECT COUNT(*) AS c FROM questions WHERE lab_id=?`
  ).get(lab.id)?.c || 0;
  const answeredQuestions = db.prepare(
    `SELECT COUNT(*) AS c FROM user_answers WHERE user_id=? AND lab_id=?`
  ).get(userId, lab.id)?.c || 0;
  const correctQuestions = db.prepare(
    `SELECT COUNT(*) AS c FROM user_answers WHERE user_id=? AND lab_id=? AND is_correct=1`
  ).get(userId, lab.id)?.c || 0;
  const score = db.prepare(
    `SELECT COALESCE(SUM(pts_awarded),0) AS t FROM user_answers WHERE user_id=? AND lab_id=? AND is_correct=1`
  ).get(userId, lab.id)?.t || 0;
  const reportSubmitted = requiresFinalSubmission(lab.slug)
    ? !!db.prepare(
        `SELECT id FROM capstone_submissions WHERE user_id=? AND lab_slug=? LIMIT 1`
      ).get(userId, lab.slug)
    : false;

  return buildLabProgressSnapshot(lab, {
    totalQuestions,
    answeredQuestions,
    correctQuestions,
    score,
    reportSubmitted,
  });
}

function syncLabProgress(userId, lab, now = new Date().toISOString()) {
  const snapshot = getLabProgressSnapshot(userId, lab);
  const existing = db.prepare(
    `SELECT id, started_at, completed_at FROM user_progress WHERE user_id=? AND lab_id=?`
  ).get(userId, lab.id);

  if (!existing && !snapshot.started) return snapshot;

  const startedAt = existing?.started_at || (snapshot.started ? now : null);
  const completedAt = snapshot.completed
    ? (existing?.completed_at || now)
    : null;

  if (existing) {
    db.prepare(
      `UPDATE user_progress
          SET status=?, score=?, started_at=?, completed_at=?
        WHERE user_id=? AND lab_id=?`
    ).run(snapshot.status, snapshot.score, startedAt, completedAt, userId, lab.id);
  } else {
    db.prepare(
      `INSERT INTO user_progress (user_id, lab_id, status, score, started_at, completed_at)
       VALUES (?,?,?,?,?,?)`
    ).run(userId, lab.id, snapshot.status, snapshot.score, startedAt, completedAt);
  }

  return {
    ...snapshot,
    started_at: startedAt,
    completed_at: completedAt,
  };
}

function syncExamProgressForUser(userId) {
  const examLabs = db.prepare(
    `SELECT id, slug, is_exam FROM labs WHERE COALESCE(is_exam, 0)=1`
  ).all();
  for (const lab of examLabs) syncLabProgress(userId, lab);
}

module.exports = {
  ASSESSMENT_LAB_SLUGS,
  buildLabProgressSnapshot,
  getLabProgressSnapshot,
  isAssessmentLabSlug,
  syncLabProgress,
  syncExamProgressForUser,
  requiresFinalSubmission,
};
