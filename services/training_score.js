'use strict';

// ── Training Score ─────────────────────────────────────────────────────────
// The single official score. One rule, applied to four buckets:
//
//     marks = (points earned ÷ points available) × bucket marks
//
//   Stack 2 labs        25   auto
//   Stack 3 labs        25   auto
//   Required reports    20   admin grades each upload 0-5
//   Capstone assessment 30   auto (Capstone 1 + Final questions), released by admin
//   ─────────────────────────
//   Training Score     100
//
// Everything not in the 100 (alert triage, Advanced-track labs, achievements,
// streaks) is XP: a separate engagement number that never affects the grade.
//
// Every displayed score — student dashboard, admin gradebook, leaderboard,
// certificate — comes from here, so a trainee can never be shown two different
// scores.

const { db } = require('../db');

const CAPSTONE_SLUGS = ['lab-s2-20', 'graduation-capstone'];

// The four required report uploads, worth 5 marks each (20 total). Order is the
// order shown in the gradebook.
const REPORT_SLUGS = [
  { slug: 'week-1-lab-report',   label: 'Week 1 Report' },
  { slug: 'week-2-lab-report',   label: 'Week 2 Report' },
  { slug: 'lab-s2-20',           label: 'Capstone 1 Report' },
  { slug: 'graduation-capstone', label: 'Capstone 2 Report' },
];
const REPORT_MAX_EACH = 5;

// SOC readiness level off the /100 Training Score, mapped to the industry
// SOC-analyst tier ladder — the grade tells you where the trainee would sit on
// a real SOC team.
const BANDS = [
  { min: 90, grade: 'Threat Hunter',      tier: 'Tier 3', color: '#22C55E' },
  { min: 80, grade: 'Incident Responder', tier: 'Tier 2', color: '#38BDF8' },
  { min: 70, grade: 'SOC Analyst',        tier: 'Tier 1', color: '#254482' },
  { min: 60, grade: 'SOC Trainee',        tier: 'Trainee', color: '#FBBF24' },
  { min: 0,  grade: 'Not SOC-Ready',      tier: '',       color: '#F43F5E' },
];

function gradeBand(score) {
  const b = BANDS.find(x => score >= x.min) || BANDS[BANDS.length - 1];
  return { grade: b.grade, tier: b.tier, color: b.color };
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

// One rule: earned ÷ available × marks. Available 0 → 0 (nothing to earn yet).
function bucketScore(userId, availableSql, earnedSql, params, marks) {
  const available = db.prepare(availableSql).get(...(params.available || [])).s || 0;
  const earned    = db.prepare(earnedSql).get(...(params.earned || [userId])).s || 0;
  const pct   = available > 0 ? (earned / available) * 100 : 0;
  const value = available > 0 ? (earned / available) * marks : 0;
  return {
    earned,
    available,
    pct: Math.round(pct),
    marks: round1(value),
    max: marks,
  };
}

// ── Stack buckets (S2 / S3), 25 each ────────────────────────────────────────
// Points earned already encodes completion (skip a lab → earn 0 of its points)
// and accuracy (wrong answer → 0 for that question), so no separate weighting.
function stackBucket(userId, stackPrefix, marks) {
  const labFilter = `
    JOIN labs l ON l.id = q.lab_id
    WHERE substr(l.session_tag, 1, 2) = ?
      AND COALESCE(l.is_exam, 0) = 0
      AND l.is_visible = 1
      AND l.slug NOT IN ('lab-s2-20', 'graduation-capstone')`;
  return bucketScore(
    userId,
    `SELECT COALESCE(SUM(q.points),0) AS s FROM questions q ${labFilter}`,
    `SELECT COALESCE(SUM(ua.pts_awarded),0) AS s
       FROM user_answers ua
       JOIN questions q ON q.id = ua.question_id
       JOIN labs l ON l.id = q.lab_id
      WHERE ua.user_id = ? AND ua.is_correct = 1
        AND substr(l.session_tag, 1, 2) = ?
        AND COALESCE(l.is_exam, 0) = 0
        AND l.is_visible = 1
        AND l.slug NOT IN ('lab-s2-20', 'graduation-capstone')`,
    { available: [stackPrefix], earned: [userId, stackPrefix] },
    marks
  );
}

// ── Capstone bucket (30) ─────────────────────────────────────────────────────
// Auto-scored questions from Capstone 1 (lab-s2-20) and the Final capstone
// (graduation-capstone) as one pool. The report FILES are graded in the reports
// bucket, so nothing is counted twice.
function capstoneBucket(userId, marks) {
  const placeholders = CAPSTONE_SLUGS.map(() => '?').join(',');
  return bucketScore(
    userId,
    `SELECT COALESCE(SUM(q.points),0) AS s
       FROM questions q JOIN labs l ON l.id = q.lab_id
      WHERE l.slug IN (${placeholders})`,
    `SELECT COALESCE(SUM(ua.pts_awarded),0) AS s
       FROM user_answers ua
       JOIN questions q ON q.id = ua.question_id
       JOIN labs l ON l.id = q.lab_id
      WHERE ua.user_id = ? AND ua.is_correct = 1 AND l.slug IN (${placeholders})`,
    { available: CAPSTONE_SLUGS, earned: [userId, ...CAPSTONE_SLUGS] },
    marks
  );
}

// ── Reports bucket (20) ─────────────────────────────────────────────────────
// Admin grades each of the 4 required uploads 0-5. Ungraded / unsubmitted = 0.
function reportsBucket(userId) {
  const rows = db.prepare(
    `SELECT lab_slug, report_marks,
            (report_marks IS NOT NULL) AS graded,
            1 AS submitted
       FROM capstone_submissions
      WHERE user_id = ? AND lab_slug IN (${REPORT_SLUGS.map(() => '?').join(',')})`
  ).all(userId, ...REPORT_SLUGS.map(r => r.slug));
  const bySlug = new Map(rows.map(r => [r.lab_slug, r]));

  const breakdown = REPORT_SLUGS.map(r => {
    const row = bySlug.get(r.slug);
    const marks = row && row.report_marks != null ? Number(row.report_marks) : 0;
    return {
      slug: r.slug,
      label: r.label,
      submitted: !!row,
      graded: !!(row && row.report_marks != null),
      marks,
      max: REPORT_MAX_EACH,
    };
  });

  return {
    marks: round1(breakdown.reduce((sum, r) => sum + r.marks, 0)),
    max: REPORT_SLUGS.length * REPORT_MAX_EACH,
    graded_count: breakdown.filter(r => r.graded).length,
    submitted_count: breakdown.filter(r => r.submitted).length,
    total_count: REPORT_SLUGS.length,
    breakdown,
  };
}

// ── XP (engagement, never in the 100) ───────────────────────────────────────
function computeXp(userId) {
  const alertPts = db.prepare(
    `SELECT COALESCE(SUM(points_awarded),0) AS s FROM alert_closures WHERE user_id=? AND is_correct=1`
  ).get(userId).s || 0;

  // Advanced-track labs are the untagged / Ad-tagged visible labs that are not
  // part of the S2/S3 curriculum or the capstones.
  const advancedPts = db.prepare(
    `SELECT COALESCE(SUM(ua.pts_awarded),0) AS s
       FROM user_answers ua
       JOIN questions q ON q.id = ua.question_id
       JOIN labs l ON l.id = q.lab_id
      WHERE ua.user_id = ? AND ua.is_correct = 1
        AND l.is_visible = 1
        AND COALESCE(l.is_exam,0) = 0
        AND substr(COALESCE(l.session_tag,''),1,2) NOT IN ('S2','S3')
        AND l.slug NOT IN ('lab-s2-20','graduation-capstone')`
  ).get(userId).s || 0;

  let achievementPts = 0;
  try {
    achievementPts = db.prepare(
      `SELECT COALESCE(SUM(a.points),0) AS s
         FROM user_achievements ua JOIN achievements a ON a.id = ua.achievement_id
        WHERE ua.user_id = ?`
    ).get(userId).s || 0;
  } catch { /* achievements schema may differ on older installs */ }

  const total = alertPts + advancedPts + achievementPts;
  return {
    total,
    breakdown: { alerts: alertPts, advanced_labs: advancedPts, achievements: achievementPts },
    level: 1 + Math.floor(total / 500), // 500 XP per level
  };
}

function resultsReleased() {
  try {
    const row = db.prepare(`SELECT results_released FROM training_windows WHERE id=1`).get();
    return Number(row?.results_released || 0) === 1;
  } catch {
    return false;
  }
}

// ── Public API ───────────────────────────────────────────────────────────────
function computeTrainingScore(userId) {
  const stack2   = stackBucket(userId, 'S2', 25);
  const stack3   = stackBucket(userId, 'S3', 25);
  const reports  = reportsBucket(userId);
  const capstone = capstoneBucket(userId, 30);

  const total = Math.round(stack2.marks + stack3.marks + reports.marks + capstone.marks);
  // The Stacks are auto and always visible; reports + capstone are held back
  // until the instructor releases results.
  const provisional = Math.round(stack2.marks + stack3.marks);
  const released = resultsReleased();

  return {
    training_score: total,
    provisional_score: provisional,
    released,
    grade: gradeBand(total),
    components: {
      stack2:   { ...stack2,   label: 'Stack 2 Labs',        auto: true },
      stack3:   { ...stack3,   label: 'Stack 3 Labs',        auto: true },
      reports:  { ...reports,  label: 'Required Reports',    auto: false },
      capstone: { ...capstone, label: 'Capstone Assessment', auto: true, held: !released },
    },
    xp: computeXp(userId),
  };
}

module.exports = {
  computeTrainingScore,
  gradeBand,
  REPORT_SLUGS,
  REPORT_MAX_EACH,
  CAPSTONE_SLUGS,
};
