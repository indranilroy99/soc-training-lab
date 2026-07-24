'use strict';

const { db } = require('../db');
const { getStudentPerformance } = require('./scoring_weighted');
const { computeTrainingScore } = require('./training_score');

const REQUIRED_SUBMISSION_SLUGS = [
  'week-1-lab-report',
  'week-2-lab-report',
  'lab-s2-20',
  'graduation-capstone',
];

const LOGIC = {
  primary: 'Training Score',
  secondary: 'Performance quality',
  tertiary: 'Required submissions',
  quaternary: 'Project quality',
  quinary: 'Labs completed',
  final: 'Earlier clean completion time',
};

function timeValue(value) {
  const ms = Date.parse(value || '');
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
}

function sameRankKey(left, right) {
  return Number(left.score || 0) === Number(right.score || 0)
    && Number(left.performance_score || 0) === Number(right.performance_score || 0)
    && Number(left.required_submissions || 0) === Number(right.required_submissions || 0)
    && Number(left.project_quality || 0) === Number(right.project_quality || 0)
    && Number(left.labs_done || 0) === Number(right.labs_done || 0)
    && timeValue(left.last_completed_at) === timeValue(right.last_completed_at);
}

function rankLeaderboardRows(rows) {
  let currentRank = 0;
  let previous = null;
  return rows.map((row, index) => {
    if (!previous || !sameRankKey(previous, row)) {
      currentRank = index + 1;
    }
    previous = row;
    return {
      ...row,
      rank: Number(row.score || 0) > 0 ? currentRank : 0,
      is_tied: false,
      tie_count: 1,
    };
  }).map((row, _, ranked) => {
    if (!row.rank) return row;
    const tieCount = ranked.filter(other => sameRankKey(row, other)).length;
    return {
      ...row,
      tie_count: tieCount,
      is_tied: tieCount > 1,
    };
  });
}

function buildLeaderboardRows() {
  const placeholders = REQUIRED_SUBMISSION_SLUGS.map(() => '?').join(',');
  const rows = db.prepare(
    `SELECT u.id, u.username, u.display_name,
       COALESCE(lab.score,0) + COALESCE(closure.score,0) as score,
       COALESCE(lab.correct_answers,0) as correct_answers,
       COALESCE(progress.labs_done,0) as labs_done,
       COALESCE(lab.total_answers,0) as total_answers,
       COALESCE(subs.required_submissions,0) as required_submissions,
       COALESCE(project.project_quality,0) as project_quality,
       progress.last_completed_at as last_completed_at
     FROM users u
     LEFT JOIN (
       -- Exam answers are excluded: assessment results stay hidden until the
       -- instructor releases them, so they must not move the public
       -- leaderboard in real time (labs_done below already excludes exams).
       SELECT ua.user_id,
              SUM(CASE WHEN ua.is_correct=1 THEN ua.pts_awarded ELSE 0 END) as score,
              COUNT(DISTINCT CASE WHEN ua.is_correct=1 THEN ua.question_id END) as correct_answers,
              COUNT(DISTINCT ua.question_id) as total_answers
       FROM user_answers ua
       JOIN labs l ON l.id = ua.lab_id
       WHERE COALESCE(l.is_exam,0)=0
       GROUP BY ua.user_id
     ) lab ON lab.user_id = u.id
     LEFT JOIN (
       SELECT user_id, SUM(points_awarded) as score
       FROM alert_closures WHERE is_correct=1 GROUP BY user_id
     ) closure ON closure.user_id = u.id
     LEFT JOIN (
       SELECT up.user_id,
              COUNT(DISTINCT up.lab_id) as labs_done,
              MAX(up.completed_at) as last_completed_at
       FROM user_progress up
       JOIN labs l ON l.id = up.lab_id
       WHERE up.status='completed' AND COALESCE(l.is_exam,0)=0
       GROUP BY up.user_id
     ) progress ON progress.user_id = u.id
     LEFT JOIN (
       SELECT user_id,
              COUNT(DISTINCT lab_slug) as required_submissions
       FROM capstone_submissions
       WHERE lab_slug IN (${placeholders})
       GROUP BY user_id
     ) subs ON subs.user_id = u.id
     LEFT JOIN (
       SELECT user_id,
              ROUND(AVG(
                CASE
                  WHEN ir_score IS NOT NULL THEN ir_score
                  WHEN status='passed' THEN 100
                  WHEN status='reviewed' THEN 85
                  WHEN status='submitted' THEN 65
                  WHEN status='failed' THEN 35
                  ELSE 0
                END
              ), 0) as project_quality
       FROM capstone_submissions
       WHERE lab_slug IN ('lab-s2-20', 'graduation-capstone')
       GROUP BY user_id
     ) project ON project.user_id = u.id
     WHERE u.role='analyst' AND u.is_active=1`
  ).all(...REQUIRED_SUBMISSION_SLUGS);

  const decorated = rows.map(row => {
    const perf = getStudentPerformance(row.id);
    const ts = computeTrainingScore(row.id);
    // Rank by the official Training Score. While results are unreleased that is
    // the provisional (Stack 2 + Stack 3) total; after release it is the full
    // /100. Alert triage is XP and deliberately does not affect the ranking.
    const rankScore = ts.released ? ts.training_score : ts.provisional_score;
    return {
      ...row,
      score: rankScore,             // the number the leaderboard shows/ranks on
      training_score: ts.training_score,
      provisional_score: ts.provisional_score,
      released: ts.released,
      xp: ts.xp.total,
      performance_score: Number(perf?.dps || 0),
      accuracy: Number(row.total_answers || 0) > 0
        ? Math.round((Number(row.correct_answers || 0) / Number(row.total_answers || 0)) * 100)
        : 0,
      assignment_score: Math.round((Number(row.required_submissions || 0) / REQUIRED_SUBMISSION_SLUGS.length) * 100),
      project_quality: Number(row.project_quality || 0),
    };
  });

  const sorted = decorated.sort((left, right) => {
    const scoreDiff = Number(right.score || 0) - Number(left.score || 0);
    if (scoreDiff) return scoreDiff;
    const perfDiff = Number(right.performance_score || 0) - Number(left.performance_score || 0);
    if (perfDiff) return perfDiff;
    const submissionDiff = Number(right.required_submissions || 0) - Number(left.required_submissions || 0);
    if (submissionDiff) return submissionDiff;
    const projectDiff = Number(right.project_quality || 0) - Number(left.project_quality || 0);
    if (projectDiff) return projectDiff;
    const labDiff = Number(right.labs_done || 0) - Number(left.labs_done || 0);
    if (labDiff) return labDiff;
    const timeDiff = timeValue(left.last_completed_at) - timeValue(right.last_completed_at);
    if (timeDiff) return timeDiff;
    return String(left.username || '').localeCompare(String(right.username || ''));
  });

  return rankLeaderboardRows(sorted).map(row => ({
    ...row,
    username: row.display_name || row.username,
    leaderboard_logic: LOGIC,
  }));
}

function getLeaderboardRankInfo(userId) {
  return buildLeaderboardRows().find(row => row.id === userId) || {
    rank: 0,
    tie_count: 0,
    is_tied: false,
    leaderboard_logic: LOGIC,
  };
}

module.exports = {
  REQUIRED_SUBMISSION_SLUGS,
  buildLeaderboardRows,
  getLeaderboardRankInfo,
  leaderboardLogic: LOGIC,
};
