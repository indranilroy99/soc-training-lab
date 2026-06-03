'use strict';
// ── Final Score Calculator ────────────────────────────────────────────────────
// Combines all assessment components into one weighted final score (0–100)
// and assigns a grade: Distinction / Merit / Pass / Refer

const { db } = require('../db');

const WEIGHTS = {
  labs:        0.30,   // all curriculum labs (auto-scored)
  alerts:      0.20,   // SOC alert triage (auto-scored)
  theory:      0.20,   // graduation theory 40 MCQ (auto-scored)
  practical:   0.15,   // graduation practical 14 Qs (auto-scored)
  ir_report:   0.15,   // IR report (admin-scored 0–100)
};

function getGrade(score) {
  if (score >= 85) return { grade: 'Distinction', color: '#10b981' };
  if (score >= 70) return { grade: 'Merit',       color: '#3B82F6' };
  if (score >= 55) return { grade: 'Pass',         color: '#F59E0B' };
  return               { grade: 'Refer',           color: '#EF4444' };
}

function computeFinalScore(userId) {
  // ── Labs component ──────────────────────────────────────────────────────
  const labsEarned = db.prepare(
    `SELECT COALESCE(SUM(pts_awarded),0) AS s FROM user_answers
     WHERE user_id=? AND is_correct=1
     AND question_id IN (
       SELECT q.id FROM questions q JOIN labs l ON l.id=q.lab_id
       WHERE l.slug != 'graduation-capstone'
     )`
  ).get(userId).s;

  const labsMax = db.prepare(
    `SELECT COALESCE(SUM(q.points),0) AS s FROM questions q
     JOIN labs l ON l.id=q.lab_id
     WHERE l.slug != 'graduation-capstone' AND l.is_visible=1`
  ).get().s;

  const labsPct = labsMax > 0 ? (labsEarned / labsMax) * 100 : 0;

  // ── Alerts component ────────────────────────────────────────────────────
  const alertsRow = db.prepare(
    `SELECT COUNT(*) AS total, SUM(CASE WHEN is_correct=1 THEN 1 ELSE 0 END) AS correct
     FROM alert_closures WHERE user_id=?`
  ).get(userId);
  const alertsPct = alertsRow.total > 0
    ? (alertsRow.correct / alertsRow.total) * 100 : 0;

  // ── Graduation theory (Q1-40) ───────────────────────────────────────────
  const gradLab = db.prepare("SELECT id FROM labs WHERE slug='graduation-capstone'").get();
  let theoryPct = 0, practicalPct = 0, irScore = null;

  if (gradLab) {
    const theoryEarned = db.prepare(
      `SELECT COALESCE(SUM(pts_awarded),0) AS s FROM user_answers
       WHERE user_id=? AND question_id IN
       (SELECT id FROM questions WHERE lab_id=? AND order_index<=40)`
    ).get(userId, gradLab.id).s;

    const theoryMax = db.prepare(
      `SELECT COALESCE(SUM(points),0) AS s FROM questions
       WHERE lab_id=? AND order_index<=40`
    ).get(gradLab.id).s;

    theoryPct = theoryMax > 0 ? (theoryEarned / theoryMax) * 100 : 0;

    // ── Graduation practical (Q41-54) ─────────────────────────────────────
    const practEarned = db.prepare(
      `SELECT COALESCE(SUM(pts_awarded),0) AS s FROM user_answers
       WHERE user_id=? AND question_id IN
       (SELECT id FROM questions WHERE lab_id=? AND order_index>=41)`
    ).get(userId, gradLab.id).s;

    const practMax = db.prepare(
      `SELECT COALESCE(SUM(points),0) AS s FROM questions
       WHERE lab_id=? AND order_index>=41`
    ).get(gradLab.id).s;

    practicalPct = practMax > 0 ? (practEarned / practMax) * 100 : 0;

    // ── IR report (admin-scored) ───────────────────────────────────────────
    const sub = db.prepare(
      `SELECT ir_score FROM capstone_submissions
       WHERE user_id=? AND lab_slug='graduation-capstone'
       ORDER BY created_at DESC LIMIT 1`
    ).get(userId);
    irScore = sub?.ir_score ?? null;
  }

  // ── Weighted final score ────────────────────────────────────────────────
  // If IR report not yet scored, distribute its weight across other components
  let components, finalScore;
  if (irScore === null) {
    const adjWeight = 1 - WEIGHTS.ir_report;
    finalScore = (
      (labsPct     * WEIGHTS.labs      / adjWeight) +
      (alertsPct   * WEIGHTS.alerts    / adjWeight) +
      (theoryPct   * WEIGHTS.theory    / adjWeight) +
      (practicalPct * WEIGHTS.practical / adjWeight)
    );
    components = { ir_pending: true };
  } else {
    finalScore = (
      (labsPct      * WEIGHTS.labs)     +
      (alertsPct    * WEIGHTS.alerts)   +
      (theoryPct    * WEIGHTS.theory)   +
      (practicalPct * WEIGHTS.practical) +
      (irScore      * WEIGHTS.ir_report)
    );
    components = { ir_pending: false };
  }

  finalScore = Math.round(Math.min(100, Math.max(0, finalScore)));
  const { grade, color } = getGrade(finalScore);

  return {
    final_score:   finalScore,
    grade,
    grade_color:   color,
    ir_pending:    irScore === null,
    components: {
      labs:       { pct: Math.round(labsPct),      weight: WEIGHTS.labs      },
      alerts:     { pct: Math.round(alertsPct),    weight: WEIGHTS.alerts    },
      theory:     { pct: Math.round(theoryPct),    weight: WEIGHTS.theory    },
      practical:  { pct: Math.round(practicalPct), weight: WEIGHTS.practical },
      ir_report:  { score: irScore,                weight: WEIGHTS.ir_report },
      ...components,
    },
  };
}

module.exports = { computeFinalScore, getGrade, WEIGHTS };
