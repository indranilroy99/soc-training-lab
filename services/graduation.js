'use strict';

// ── Graduation Lab System ─────────────────────────────────────────────────
// The Graduation Lab (slug: 'graduation-capstone') is locked behind
// Stack 2 / Stack 3 completion prerequisites.

const { db } = require('../db');
const { getLabsWithProgress } = require('./labs');
const { syncExamProgressForUser, isAssessmentLabSlug } = require('./lab_progress');

// ── Graduation prerequisites ──────────────────────────────────────────────
// Any visible lab with a Stack 2 / Stack 3 curriculum ID must be completed.
// A lab is "completed" when status = 'completed' in user_progress.
const GRADUATION_LAB_SLUG = 'graduation-capstone';

function getPrerequisiteStatus(userId) {
  syncExamProgressForUser(userId);

  // Graduation lab unlocks only when all Stack 2 and Stack 3 labs are completed.
  const requiredLabs = getLabsWithProgress(userId).filter(lab =>
    lab.slug !== GRADUATION_LAB_SLUG
    && !isAssessmentLabSlug(lab.slug)
    && Number(lab.is_exam || 0) !== 1
    && (String(lab.lab_id || '').startsWith('S2-D') || String(lab.lab_id || '').startsWith('S3-D'))
  );

  const missing = requiredLabs.filter(l => l.status !== 'completed');
  const unlocked = missing.length === 0 && requiredLabs.length > 0;

  return {
    unlocked,
    required_count:  requiredLabs.length,
    completed_count: requiredLabs.length - missing.length,
    missing:         missing.map(l => ({ id: l.id, slug: l.slug, title: l.title })),
    criteria:        'stack2_stack3_complete',
  };
}


// ── Graduation scorecard ──────────────────────────────────────────────────
// Called when the graduation lab is completed.
// Returns a comprehensive final report combining all platform activity.
function generateGraduationReport(userId) {
  syncExamProgressForUser(userId);
  const user = db.prepare(`SELECT id, username, created_at FROM users WHERE id=?`).get(userId);
  if (!user) return null;

  // ── Lab performance ───────────────────────────────────────────────────
  const labSummary = db.prepare(`
    SELECT
      COUNT(*) AS total_labs,
      SUM(CASE WHEN up.status='completed' THEN 1 ELSE 0 END)   AS completed_labs,
      SUM(CASE WHEN up.status='in_progress' THEN 1 ELSE 0 END) AS in_progress_labs,
      COALESCE(SUM(up.score), 0) AS total_lab_score
    FROM user_progress up WHERE up.user_id=?
  `).get(userId);

  const questionSummary = db.prepare(`
    SELECT
      COUNT(DISTINCT question_id) AS attempted,
      SUM(CASE WHEN is_correct=1 THEN 1 ELSE 0 END) AS correct,
      SUM(CASE WHEN is_correct=1 THEN pts_awarded ELSE 0 END) AS pts_earned,
      SUM(CASE WHEN hints_used > 0 THEN 1 ELSE 0 END) AS questions_with_hints,
      SUM(CASE WHEN wrong_count > 0 THEN 1 ELSE 0 END) AS questions_with_retries
    FROM user_answers WHERE user_id=?
  `).get(userId);

  const accuracy = questionSummary.attempted > 0
    ? Math.round((questionSummary.correct / questionSummary.attempted) * 100)
    : 0;
  // questions_with_hints counts hints across ALL answered questions, including
  // ones never solved, so subtracting it from `correct` alone could go negative.
  // Measure unaided answers as a share of everything attempted, and clamp.
  const efficiency = questionSummary.attempted > 0
    ? Math.max(0, Math.min(100, Math.round(
        ((questionSummary.attempted - questionSummary.questions_with_hints) / questionSummary.attempted) * 100
      )))
    : 0;

  // ── Alert triage performance ──────────────────────────────────────────
  const alertSummary = db.prepare(`
    SELECT
      COUNT(*)                                        AS total,
      SUM(CASE WHEN is_correct=1 THEN 1 ELSE 0 END)  AS correct,
      SUM(points_awarded)                             AS total_pts,
      -- False-positive closures carry no IR score; including their zeros here
      -- understated the average for analysts who triaged them correctly.
      COALESCE(AVG(CASE WHEN is_correct=1 AND classification='resolved' THEN investigation_score END), 0) AS avg_ir_score
    FROM alert_closures WHERE user_id=?
  `).get(userId);

  // ── Category breakdown ────────────────────────────────────────────────
  const categoryBreakdown = db.prepare(`
    SELECT l.category,
      COUNT(DISTINCT up.lab_id) AS labs_done,
      COALESCE(SUM(up.score), 0) AS score
    FROM user_progress up
    JOIN labs l ON l.id = up.lab_id
    WHERE up.user_id=? AND up.status='completed'
    GROUP BY l.category
    ORDER BY score DESC
  `).all(userId);

  // ── Streak / attendance ───────────────────────────────────────────────
  const streakRow = db.prepare(`SELECT current_streak, longest_streak FROM streaks WHERE user_id=?`).get(userId);

  // ── Final composite score ─────────────────────────────────────────────
  const { getStudentPerformance } = require('./scoring_weighted');
  const perf        = getStudentPerformance(userId);
  const totalScore  = (questionSummary.pts_earned || 0) + (alertSummary.total_pts || 0);

  // Single source of truth for the grade. This report used to derive its own
  // verdict from the DPS performance score while the Results page Grade card
  // used getGrade(primary_score) from final_score.js, so one trainee could be
  // shown two different grades on the same screen.
  const { computeFinalScore } = require('./final_score');
  const finalScore = computeFinalScore(userId);
  const gradGrade = finalScore.grade;

  return {
    user: { id: user.id, username: user.username, joined: user.created_at },
    generated_at: new Date().toISOString(),
    verdict: gradGrade,
    dps: perf.dps,
    // `grade` mirrors verdict; getStudentPerformance() returns no grade field,
    // so the old `perf.grade` was always undefined and dropped from the JSON.
    grade: gradGrade,
    grade_color: finalScore.grade_color,
    primary_score: finalScore.primary_score,
    overall_score: finalScore.primary_score,

    score_summary: {
      total_score:  totalScore,
      lab_score:    questionSummary.pts_earned || 0,
      alert_score:  alertSummary.total_pts     || 0,
    },

    labs: {
      total:        labSummary.total_labs       || 0,
      completed:    labSummary.completed_labs   || 0,
      in_progress:  labSummary.in_progress_labs || 0,
      completion_pct: labSummary.total_labs > 0
        ? Math.round((labSummary.completed_labs / labSummary.total_labs) * 100)
        : 0,
    },

    questions: {
      attempted: questionSummary.attempted    || 0,
      correct:   questionSummary.correct      || 0,
      accuracy,
      efficiency,
    },

    alerts: {
      total:        alertSummary.total         || 0,
      correct:      alertSummary.correct       || 0,
      triage_accuracy: alertSummary.total > 0
        ? Math.round((alertSummary.correct / alertSummary.total) * 100)
        : 0,
      avg_ir_score: Math.round(alertSummary.avg_ir_score || 0),
    },

    performance_pillars: perf.breakdown,
    category_breakdown:  categoryBreakdown,
    streak: {
      current: streakRow?.current_streak || 0,
      longest: streakRow?.longest_streak || 0,
    },
  };
}

module.exports = { getPrerequisiteStatus, generateGraduationReport, GRADUATION_LAB_SLUG };
