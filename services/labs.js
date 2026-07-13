'use strict';

// ── Lab services ─────────────────────────────────────────────────────────
// Batch queries: 4 queries to load all labs with progress instead of N*3+1.

const { db } = require('../db');
const { buildLabProgressSnapshot, isAssessmentLabSlug } = require('./lab_progress');

function getLabsWithProgress(userId) {
  // 1. All visible labs
  const labs = db.prepare(
    `SELECT * FROM labs
     WHERE is_visible=1 OR is_visible IS NULL
     ORDER BY CASE WHEN slug IN ('lab-s2-20', 'graduation-capstone') THEN 1 ELSE 0 END, order_index`
  ).all();

  // 2. This user's progress across all labs (one query)
  const progressRows = db.prepare(
    `SELECT lab_id, status, score, started_at, completed_at
     FROM user_progress WHERE user_id=?`
  ).all(userId);
  const progressMap = Object.fromEntries(progressRows.map(r => [r.lab_id, r]));

  // 3. Total question count per lab (one query)
  const totalQRows = db.prepare(
    `SELECT lab_id, COUNT(*) as c FROM questions GROUP BY lab_id`
  ).all();
  const totalQMap = Object.fromEntries(totalQRows.map(r => [r.lab_id, r.c]));

  // 4. Questions this user attempted per lab (one query)
  const answeredQRows = db.prepare(
    `SELECT lab_id, COUNT(DISTINCT question_id) as c
     FROM user_answers WHERE user_id=? GROUP BY lab_id`
  ).all(userId);
  const answeredQMap = Object.fromEntries(answeredQRows.map(r => [r.lab_id, r.c]));

  // 5. Questions this user answered correctly per lab (one query)
  const correctQRows = db.prepare(
    `SELECT lab_id, COUNT(DISTINCT question_id) as c
     FROM user_answers WHERE user_id=? AND is_correct=1 GROUP BY lab_id`
  ).all(userId);
  const correctQMap = Object.fromEntries(correctQRows.map(r => [r.lab_id, r.c]));

  // 6. Score earned per lab (one query)
  const scoreRows = db.prepare(
    `SELECT lab_id, COALESCE(SUM(pts_awarded),0) as t
     FROM user_answers WHERE user_id=? AND is_correct=1 GROUP BY lab_id`
  ).all(userId);
  const scoreMap = Object.fromEntries(scoreRows.map(r => [r.lab_id, r.t]));

  // 7. Final-submission state per tracked lab slug (one query)
  const submissionRows = db.prepare(
    `SELECT lab_slug FROM capstone_submissions WHERE user_id=? GROUP BY lab_slug`
  ).all(userId);
  const submittedSlugs = new Set(submissionRows.map(r => r.lab_slug));

  return labs.map(lab => {
    const prog = progressMap[lab.id];
    const snapshot = buildLabProgressSnapshot(lab, {
      totalQuestions: totalQMap[lab.id] || 0,
      answeredQuestions: answeredQMap[lab.id] || 0,
      correctQuestions: correctQMap[lab.id] || 0,
      score: scoreMap[lab.id] || 0,
      reportSubmitted: submittedSlugs.has(lab.slug),
    });
    let alert_refs = [];
    let evidence   = [];
    try { alert_refs = lab.alert_refs ? JSON.parse(lab.alert_refs) : []; } catch {}
    try { evidence   = lab.evidence   ? JSON.parse(lab.evidence)   : []; } catch {}
    const useDerivedProgress = Number(lab.is_exam || 0) === 1 || snapshot.requires_submission;
    const status = useDerivedProgress
      ? snapshot.status
      : (prog?.status || (snapshot.started ? 'in_progress' : 'not_started'));
    const score = useDerivedProgress
      ? snapshot.score
      : (prog?.score || snapshot.score || 0);
    return {
      ...lab,
      alert_refs,
      evidence,
      is_assessment: isAssessmentLabSlug(lab.slug),
      status,
      score,
      started_at:      prog?.started_at    || null,
      completed_at:    prog?.completed_at  || null,
      questions_total: snapshot.total_questions,
      questions_done:  snapshot.questions_done,
      questions_answered: snapshot.answered_questions,
      report_submitted: snapshot.report_submitted,
    };
  });
}

module.exports = { getLabsWithProgress };
