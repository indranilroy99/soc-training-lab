'use strict';

const { db } = require('../db');
const { getTrainingAccess } = require('./training_window');
const { getLabProgressSnapshot, syncExamProgressForUser } = require('./lab_progress');
const { generateGraduationReport, GRADUATION_LAB_SLUG } = require('./graduation');
const { computeFinalScore } = require('./final_score');

function getGraduationLab() {
  return db.prepare(
    `SELECT id, slug, title, description
       FROM labs
      WHERE slug=?`
  ).get(GRADUATION_LAB_SLUG);
}

function getFinalAssessmentState(userOrId) {
  const userId = typeof userOrId === 'object' ? userOrId?.id : userOrId;
  if (!userId) return null;
  syncExamProgressForUser(userId);

  const trainingAccess = typeof userOrId === 'object'
    ? getTrainingAccess(userOrId)
    : getTrainingAccess(userId);
  const lab = getGraduationLab();
  const progress = lab
    ? db.prepare(
        `SELECT status, started_at, completed_at
           FROM user_progress
          WHERE user_id=? AND lab_id=?`
      ).get(userId, lab.id)
    : null;
  const snapshot = lab ? getLabProgressSnapshot(userId, lab) : null;
  const submission = db.prepare(
    `SELECT status, report_text, admin_notes, ir_score, created_at, updated_at, reviewed_at
       FROM capstone_submissions
      WHERE user_id=? AND lab_slug=?
      ORDER BY updated_at DESC, created_at DESC
      LIMIT 1`
  ).get(userId, GRADUATION_LAB_SLUG);

  const answeredQuestions = Number(snapshot?.questions_done || 0);
  // "Submitted" must mean the deliverable was actually handed in — starting the
  // lab or answering a question is progress, not a submission.
  const assessmentSubmitted = !!(submission || snapshot?.report_submitted);
  const assessmentStarted = !!(progress?.started_at || answeredQuestions > 0 || assessmentSubmitted);
  const assessmentCompleted = !!snapshot?.completed;

  return {
    training_access: trainingAccess,
    lab: lab || null,
    progress: {
      status: snapshot?.status || progress?.status || 'not_started',
      questions_done: answeredQuestions,
      total_questions: Number(snapshot?.total_questions || 0),
      score: Number(snapshot?.score || progress?.score || 0),
      report_submitted: !!snapshot?.report_submitted,
      started_at: progress?.started_at || null,
      completed_at: progress?.completed_at || null,
    },
    submission: submission ? {
      status: submission.status || 'submitted',
      created_at: submission.created_at || null,
      updated_at: submission.updated_at || null,
      reviewed_at: submission.reviewed_at || null,
      ir_score: submission.ir_score ?? null,
      admin_notes: submission.admin_notes || null,
    } : null,
    assessment_submitted: assessmentSubmitted,
    assessment_started: assessmentStarted,
    assessment_completed: assessmentCompleted,
    results_released: !!trainingAccess?.results_released,
    results_released_at: trainingAccess?.results_released_at || null,
  };
}

// Strips everything a trainee must not see before the instructor releases
// results: the grade verdict, the rubric score, and the instructor's notes.
// Spreading the raw state into the "not released yet" branches leaked all three.
function withheldState(state) {
  if (!state) return state;
  const { submission, progress, ...rest } = state;
  return {
    ...rest,
    progress: progress ? { ...progress, score: null } : progress,
    submission: submission ? {
      created_at: submission.created_at,
      updated_at: submission.updated_at,
      submitted: true,
    } : null,
  };
}

function buildReleasedResultsPayload(userOrId) {
  const userId = typeof userOrId === 'object' ? userOrId?.id : userOrId;
  const state = getFinalAssessmentState(userOrId);
  if (!state) {
    return {
      available: false,
      released: false,
      message: 'Final assessment status is unavailable right now.',
    };
  }

  if (!state.assessment_submitted) {
    return {
      ...withheldState(state),
      available: false,
      released: false,
      message: 'Complete and submit the final assessment. Your released results will appear here afterward.',
    };
  }

  if (!state.results_released) {
    return {
      ...withheldState(state),
      available: false,
      released: false,
      message: 'Your final assessment is submitted. Results will appear here after your instructor releases them.',
    };
  }

  const finalScore = computeFinalScore(userId);
  const graduationReport = generateGraduationReport(userId);

  return {
    ...state,
    available: true,
    released: true,
    message: 'Results are now available.',
    final_score: finalScore,
    graduation_report: graduationReport,
  };
}

module.exports = {
  getFinalAssessmentState,
  buildReleasedResultsPayload,
};
