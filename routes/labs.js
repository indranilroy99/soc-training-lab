'use strict';

const { db }           = require('../db');
const { requireAuth }  = require('../middleware/auth');
const { parseBody }    = require('../middleware/security');
const { ok, notFound, badRequest, forbidden } = require('../middleware/response');
const { getLabsWithProgress }      = require('../services/labs');
const { getUserTotalScore, getHintPlan, getHintPenalty, getWrongAttemptPenalty } = require('../services/users');
const { requireInt }   = require('../middleware/validate');
const { getPrerequisiteStatus, GRADUATION_LAB_SLUG } = require('../services/graduation');
const { checkAchievements, checkLabAchievements } = require('../services/achievements');
const { updateStreak } = require('../services/streaks');
const { getTrainingAccess, requireTrainingWriteAccess } = require('../services/training_window');
const { getLabProgressSnapshot, syncLabProgress, syncExamProgressForUser, isAssessmentLabSlug } = require('../services/lab_progress');

function withAssessmentAccess(lab, access, userId) {
  const assessment = isAssessmentLabSlug(lab.slug);
  if (!assessment) {
    return {
      ...lab,
      is_assessment: false,
      assessment_locked: false,
    };
  }

  const base = {
    ...lab,
    is_assessment: true,
    assessment_locked: false,
  };

  const snapshot = getLabProgressSnapshot(userId, lab);
  if (snapshot.completed) {
    return {
      ...base,
      locked: true,
      assessment_locked: true,
      lock_message: 'Assessment submitted. Results will be shared later by your instructor.',
    };
  }

  if (!access?.assessments_open) {
    return {
      ...base,
      locked: true,
      assessment_locked: true,
      lock_message: 'Assessment access opens only during the scheduled exam window.',
    };
  }

  return base;
}

// GET /api/labs
function listLabs(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  syncExamProgressForUser(user.id);
  const access = getTrainingAccess(user);
  return ok(res, getLabsWithProgress(user.id).map(lab => {
    const gatedLab = withAssessmentAccess(lab, access, user.id);
    return {
    ...gatedLab,
    training_locked: !access.can_submit,
    locked: gatedLab.locked || !access.can_view_labs,
    lock_message: !access.can_view_labs ? access.message : gatedLab.lock_message,
  };
  }));
}

// GET /api/labs/:slug
function getLab(req, res, slug) {
  const user = requireAuth(req, res); if (!user) return;
  try {
  // Best-effort progress sync — a failure here (e.g. a write hiccup) must not
  // block viewing the lab, or the whole page 500s with "Lab failed to load".
  try { syncExamProgressForUser(user.id); }
  catch (e) { console.error('[getLab] syncExamProgressForUser failed for', slug, '-', e && e.message); }
  const lab  = db.prepare(`SELECT * FROM labs WHERE slug=?`).get(slug);
  if (!lab) return notFound(res, 'Lab not found');
  const access = getTrainingAccess(user);
  const gatedLab = withAssessmentAccess(lab, access, user.id);
  if (!access.can_view_labs) {
    return ok(res, {
      ...gatedLab,
      locked: true,
      training_locked: true,
      training_access: access,
      questions: [],
      progress: { status: 'locked', score: 0 },
      message: access.message,
    });
  }

  // Graduation lab: check prerequisites
  if (gatedLab.slug === GRADUATION_LAB_SLUG) {
    let prereq = { unlocked: true };
    try { prereq = getPrerequisiteStatus(user.id); }
    catch (e) { console.error('[getLab] getPrerequisiteStatus failed for', slug, '-', e && e.message); }
    if (!prereq.unlocked) {
      return ok(res, {
        ...gatedLab, locked: true, prereq,
        message: `Complete ${prereq.completed_count}/${prereq.required_count} required labs to unlock this assessment.`,
      });
    }
  }

  if (gatedLab.locked) {
    return ok(res, {
      ...gatedLab,
      training_locked: !access.can_submit,
      training_access: access,
      questions: [],
      progress: { status: gatedLab.status || 'locked', score: gatedLab.score || 0 },
      message: gatedLab.lock_message || 'Assessment is locked right now.',
    });
  }

  const questions = db.prepare(
    `SELECT id, order_index, question, answer_type, options, points,
            hint, hint_levels, alert_ref
     FROM questions WHERE lab_id=? ORDER BY order_index`
  ).all(lab.id).map(q => ({ ...q, options: q.options ? (() => { try { return JSON.parse(q.options); } catch { return null; } })() : null }));

  const answeredRows = db.prepare(
    `SELECT question_id, is_correct, pts_awarded, attempt_number,
            hints_used, wrong_count, submitted_answer
     FROM user_answers WHERE user_id=? AND lab_id=? ORDER BY submitted_at DESC`
  ).all(user.id, lab.id);

  const answerMap = {};
  answeredRows.forEach(a => { if (!answerMap[a.question_id]) answerMap[a.question_id] = a; });

  const questionsWithStatus = questions.map(q => {
    const hintsUsed = answerMap[q.id]?.hints_used || 0;
    let plan = [];
    try { plan = getHintPlan(q) || []; }
    catch (e) { console.error('[getLab] getHintPlan failed q', q.id, 'in', slug, '-', e && e.message); }
    // Never ship unpurchased hints to the browser. The final hint is a masked
    // form of the correct answer, so sending the whole plan up front handed the
    // answer key to anyone opening devtools. Only hints already paid for are
    // returned; the rest arrive one at a time via POST /hint.
    const { hint, hint_levels, ...safeQuestion } = q;
    // In an exam, never reveal per-question correctness or points — only whether
    // the question was answered. Results are published later by the instructor.
    // Key off BOTH the is_exam flag and the capstone slugs, so Capstone 1
    // (lab-s2-20) is covered even if its is_exam flag was never set.
    const isExam = Number(lab.is_exam || 0) === 1 || isAssessmentLabSlug(lab.slug);
    return {
      ...safeQuestion,
      answered:         !!answerMap[q.id],
      completed:        isExam ? false : !!(answerMap[q.id]?.is_correct),
      attempts:         answerMap[q.id]?.attempt_number || 0,
      // Needed by the analyst card's live "points available" preview, which
      // applies the wrong-attempt deduction.
      wrong_count:      isExam ? 0 : (answerMap[q.id]?.wrong_count || 0),
      pts_earned:       isExam ? 0 : (answerMap[q.id]?.pts_awarded || 0),
      hints_used:       hintsUsed,
      submitted_answer: answerMap[q.id]?.submitted_answer || '',
      hint_plan:        isExam ? [] : plan.slice(0, hintsUsed),
      max_hints:        isExam ? 0 : plan.length,
      hints_allowed:    !isExam,
    };
  });

  const prog = db.prepare(
    `SELECT status, score, started_at, completed_at FROM user_progress WHERE user_id=? AND lab_id=?`
  ).get(user.id, lab.id);
  let snapshot;
  try { snapshot = getLabProgressSnapshot(user.id, lab); }
  catch (e) {
    console.error('[getLab] getLabProgressSnapshot failed for', slug, '-', e && e.message);
    snapshot = { status: prog?.status || 'not_started', score: prog?.score || 0, report_submitted: false };
  }

  // Only advertise alerts that actually exist. The analyst UI gates a lab's
  // questions until every referenced alert has been opened, so a reference to a
  // missing alert would lock the lab permanently — labs currently reference
  // ~123 ALT-### ids that are not present in soc_alerts.
  let alert_refs = [];
  try {
    const refs = lab.alert_refs ? JSON.parse(lab.alert_refs) : [];
    if (Array.isArray(refs) && refs.length) {
      const placeholders = refs.map(() => '?').join(',');
      const present = new Set(
        db.prepare(`SELECT id FROM soc_alerts WHERE id IN (${placeholders})`)
          .all(...refs).map(r => String(r.id))
      );
      alert_refs = refs.filter(id => present.has(String(id)));
    }
  } catch {}

  // Evidence may be a plain text string OR a JSON array — return as-is
  // JSON.parse would silently fail for plain text, so we preserve the original
  const evidence       = lab.evidence || null;
  const evidence_files = (() => { try { return JSON.parse(lab.evidence_files||'[]'); } catch { return []; } })();
  const tools          = (() => { try { return JSON.parse(lab.tools||'[]'); } catch { return []; } })();

  return ok(res, {
    ...gatedLab, alert_refs, evidence, evidence_files, tools,
    training_locked: !access.can_submit,
    training_access: access,
    questions: questionsWithStatus,
    progress: {
      status: snapshot.status,
      score: snapshot.score,
      started_at: prog?.started_at || null,
      completed_at: prog?.completed_at || null,
      report_submitted: snapshot.report_submitted,
    },
  });
  } catch (e) {
    // Last-resort safety net: never hard-500 a lab view. Log the FULL stack so
    // the real cause is captured (grep '[getLab:fatal]'), and return a graceful
    // shell instead of the "Lab failed to load" error screen.
    console.error('[getLab:fatal]', slug, '-', (e && e.stack) || e);
    let meta = { slug, title: slug };
    try { const r = db.prepare(`SELECT slug, title FROM labs WHERE slug=?`).get(slug); if (r) meta = r; } catch {}
    return ok(res, {
      ...meta,
      questions: [],
      locked: true,
      message: 'This lab could not load right now. Please refresh; if it keeps happening, tell your instructor.',
      progress: { status: 'locked', score: 0 },
    });
  }
}

// Assessment answers/hints are writable only while the admin-controlled exam
// window is open — GET withholds questions while locked, but IDs captured
// during an open window must not stay submittable after it closes.
function assessmentWindowClosed(lab, access, user) {
  return isAssessmentLabSlug(lab.slug) && user.role !== 'admin' && !access?.assessments_open;
}

// POST /api/labs/:slug/submit
async function submitAnswer(req, res, slug) {
  const user = requireAuth(req, res); if (!user) return;
  const access = requireTrainingWriteAccess(user, res); if (!access) return;
  const lab  = db.prepare(`SELECT * FROM labs WHERE slug=?`).get(slug);
  if (!lab) return notFound(res, 'Lab not found');
  if (assessmentWindowClosed(lab, access, user)) {
    return forbidden(res, 'Assessment access opens only during the scheduled exam window.');
  }

  const body        = await parseBody(req);
  const { question_id, answer } = body;
  const questionId  = parseInt(question_id, 10);

  const idErr = requireInt(questionId, 'question_id', { min: 1 });
  if (idErr) return badRequest(res, idErr);
  if (!answer || !String(answer).trim()) return badRequest(res, 'answer is required');

  const question = db.prepare(
    `SELECT id, answer_type, options, correct_answer, points, order_index FROM questions WHERE id=? AND lab_id=?`
  ).get(questionId, lab.id);
  if (!question) return notFound(res, 'Question not found');

  const prior = db.prepare(
    `SELECT attempt_number, hints_used, is_correct, wrong_count, pts_awarded
     FROM user_answers WHERE user_id=? AND question_id=?`
  ).get(user.id, question.id);

  if (prior?.is_correct) {
    return ok(res, {
      correct: true, already_completed: true,
      // Use the stored award as-is. The old `|| getHintPenalty(...)` fallback
      // fired whenever pts_awarded was legitimately 0 and recomputed a
      // hint-only figure that ignored wrong-attempt penalties, so a 0-point
      // completion was redisplayed as positive.
      pts: prior.pts_awarded ?? 0,
      hints_used: prior.hints_used || 0,
      total_score: getUserTotalScore(user.id),
      message: 'Question already completed.',
    });
  }

  // ── Exam mode: block re-attempts on wrong answers ────────────────────────
  if (lab.is_exam && prior) {
    return ok(res, {
      correct: false, exam_locked: true,
      pts: 0,
      submitted_answer: prior.submitted_answer,
      // correct_answer intentionally omitted — admin-only via performance tab
      message: 'Exam mode — this question can only be answered once.',
    });
  }

  if (prior && !prior.is_correct && (prior.wrong_count || 0) >= 3 && (prior.hints_used || 0) === 0) {
    return ok(res, {
      correct: false,
      locked: true,
      pts: 0,
      attempts: prior.attempt_number || 3,
      wrong_count: prior.wrong_count || 3,
      potential_points: getWrongAttemptPenalty(question.points, prior.wrong_count || 3),
      total_score: getUserTotalScore(user.id),
      message: 'Maximum attempts reached. Request a hint to continue.',
    });
  }

  // ── Sequential lock: practical questions (Q41+) need theory (Q1-40) answered ─
  if (lab.slug === 'graduation-capstone' && question.order_index >= 41) {
    const theoryTotal = db.prepare(
      `SELECT COUNT(*) AS c FROM questions WHERE lab_id=? AND order_index<=40`
    ).get(lab.id).c;
    const theoryDone = db.prepare(
      `SELECT COUNT(*) AS c FROM user_answers
       WHERE user_id=?
       AND question_id IN (SELECT id FROM questions WHERE lab_id=? AND order_index<=40)`
    ).get(user.id, lab.id).c;
    if (theoryDone < theoryTotal) {
      return ok(res, {
        correct: false, theory_locked: true, pts: 0,
        theory_done: theoryDone, theory_total: theoryTotal,
        message: `Answer all ${theoryTotal} theory questions first. Progress: ${theoryDone}/${theoryTotal}`,
      });
    }
  }

  const submitted    = String(answer || '').trim().slice(0, 2000);  // max 2000 chars — prevents DB bloat
  const subLower     = submitted.toLowerCase();
  const correctLower = String(question.correct_answer || '').trim().toLowerCase();

  function normalizedText(value) {
    return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function parseOptions(raw) {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(opt => String(opt)) : [];
    } catch {
      return [];
    }
  }

  function explicitChoiceLetter(value) {
    const text = String(value || '').trim();
    if (/^[a-d]$/i.test(text)) return text.toLowerCase();
    const labelled = text.match(/^([a-d])(?:\)|\.|:\s+|\s+-\s+|\s+--?\s+)/i);
    return labelled ? labelled[1].toLowerCase() : null;
  }

  function matchingOptionLetter(value, options) {
    const normalized = normalizedText(value);
    const idx = options.findIndex(opt => normalizedText(opt) === normalized);
    return idx >= 0 && idx < 26 ? String.fromCharCode(97 + idx) : null;
  }

  function choiceIdentity(value, options) {
    return explicitChoiceLetter(value) || matchingOptionLetter(value, options);
  }

  const isCorrect = question.answer_type === 'choice'
    ? (() => {
        const options = parseOptions(question.options);
        const submittedChoice = choiceIdentity(submitted, options);
        const correctChoice = choiceIdentity(question.correct_answer, options);
        if (submittedChoice && correctChoice) return submittedChoice === correctChoice;
        return normalizedText(submitted) === normalizedText(question.correct_answer);
      })()
    : (() => {
        // Text matching: extract significant keywords (>3 chars) from correct answer
        const keywords = correctLower.split(/\s+/).filter(w => w.length > 3);
        if (!keywords.length) {
          // Short exact answers (numbers, hex like "200", "47", "4d 5a", "8.4 MB"):
          // exact match OR the answer appears as a whole token in the submission.
          // "the count is 200" → matches "200". "about 2000" → does NOT match "200".
          if (subLower === correctLower) return true;
          const idx = subLower.indexOf(correctLower);
          if (idx === -1) return false;
          const before = idx === 0 ? '' : subLower[idx - 1];
          const after  = idx + correctLower.length >= subLower.length
                           ? '' : subLower[idx + correctLower.length];
          const notAlphaNum = c => !c || !/[0-9a-z]/.test(c);
          return notAlphaNum(before) && notAlphaNum(after);
        }

        // Require at least 60% of keywords AND the answer must not be trivially short
        const matched  = keywords.filter(k => subLower.includes(k)).length;
        const threshold = Math.ceil(keywords.length * 0.60);  // raised from 0.35 to 0.60
        const hasMinWords = subLower.trim().split(/\s+/).length >= 1;

        // Single-keyword answers (T1027, Kerberoasting etc): require exact keyword match
        if (keywords.length === 1) return subLower.includes(keywords[0]);

        return matched >= threshold && hasMinWords;
      })();

  const nextAttempt  = (prior?.attempt_number || 0) + 1;
  const hintsUsed    = prior?.hints_used || 0;
  const wrongCount   = !isCorrect ? (prior?.wrong_count || 0) + 1 : (prior?.wrong_count || 0);
  const locked       = wrongCount >= 3 && hintsUsed === 0;
  // Score after hint deductions (-5 first hint, -15 second hint)
  const afterHints   = getHintPenalty(question.points, hintsUsed);
  // Score after wrong attempt deductions (-3 per wrong attempt, max 3 attempts)
  const potentialPts = getWrongAttemptPenalty(afterHints, wrongCount);
  // Only award points on correct answer — apply both hint AND wrong attempt penalties
  const ptsAwarded   = isCorrect ? potentialPts : 0;
  const now         = new Date().toISOString();

  let labSnapshot;

  // Wrap the save + progress update in one transaction
  db.transaction(() => {
    db.prepare(
      `INSERT INTO user_answers
         (user_id, lab_id, question_id, submitted_answer, is_correct, pts_awarded,
          hints_used, attempt_number, wrong_count, submitted_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(user_id, question_id) DO UPDATE SET
         submitted_answer=excluded.submitted_answer,
         -- Never downgrade a correct answer to wrong (race condition safety)
         is_correct  = CASE WHEN user_answers.is_correct=1 THEN 1 ELSE excluded.is_correct END,
         pts_awarded = CASE WHEN user_answers.is_correct=1 THEN user_answers.pts_awarded ELSE excluded.pts_awarded END,
         hints_used=excluded.hints_used, attempt_number=excluded.attempt_number,
         wrong_count=excluded.wrong_count, submitted_at=excluded.submitted_at`
    ).run(user.id, lab.id, question.id, submitted, isCorrect ? 1 : 0,
          ptsAwarded, hintsUsed, nextAttempt, wrongCount, now);
    labSnapshot = syncLabProgress(user.id, lab, now);
  })();

  const totalQ = labSnapshot.total_questions;
  const doneQ  = labSnapshot.questions_done;

  // ── Update streak on any attempt (attendance = any activity) ──────────
  const streakResult = updateStreak(user.id);

  // ── Award achievements on correct answer ─────────────────────────────
  let newAchievements = [];
  if (isCorrect) {
    newAchievements = checkAchievements(user.id);
    // Lab-level quality achievements when lab completes
    if (labSnapshot.completed) {
      const labAchs = checkLabAchievements(user.id, lab.id);
      newAchievements = newAchievements.concat(labAchs);
    }
  }

  const assessmentNeedsSubmission = isAssessmentLabSlug(lab.slug)
    && labSnapshot.questions_satisfied
    && !labSnapshot.report_submitted;

  // Exam mode: the answer is saved and scored server-side, but the student is
  // NOT told whether it was right or how many points it earned. Capstone results
  // stay hidden until the instructor publishes them. (Admins still see feedback.)
  if (isAssessmentLabSlug(lab.slug) && user.role !== 'admin') {
    return ok(res, {
      recorded: true,
      assessment: true,
      correct: null,           // withheld during the exam
      pts: null,               // withheld during the exam
      lab_status: labSnapshot.status,
      completed_questions: doneQ, total_questions: totalQ,
      report_submitted: labSnapshot.report_submitted,
      requires_submission: labSnapshot.requires_submission,
      total_score: getUserTotalScore(user.id),
      new_achievements: [],    // don't pop achievement toasts mid-exam
      message: assessmentNeedsSubmission
        ? 'Answer recorded. Submit the required report to complete this capstone.'
        : 'Answer recorded. Your instructor will publish results later.',
    });
  }

  return ok(res, {
    correct: isCorrect, pts: ptsAwarded, hints_used: hintsUsed,
    streak: streakResult.current, streak_bonus: streakResult.bonus,
    attempts: nextAttempt, wrong_count: wrongCount,
    potential_points: potentialPts, locked,
    lab_status: labSnapshot.status,
    completed_questions: doneQ, total_questions: totalQ,
    report_submitted: labSnapshot.report_submitted,
    requires_submission: labSnapshot.requires_submission,
    total_score: getUserTotalScore(user.id),
    new_achievements: newAchievements,
    message: isCorrect
      ? (labSnapshot.completed
          ? 'Lab completed!'
          : (assessmentNeedsSubmission
              ? 'Question saved. Submit the required assessment attachment to complete this assessment.'
              : 'Correct. Move to the next question.'))
      : (locked ? 'Maximum attempts reached. Request a hint to continue.' : 'Incorrect. Review the evidence and try again.'),
  });
}

// POST /api/labs/:slug/hint
async function requestHint(req, res, slug) {
  const user = requireAuth(req, res); if (!user) return;
  const access = requireTrainingWriteAccess(user, res); if (!access) return;
  const lab  = db.prepare(`SELECT * FROM labs WHERE slug=?`).get(slug);
  if (!lab) return notFound(res, 'Lab not found');
  if (assessmentWindowClosed(lab, access, user)) {
    return forbidden(res, 'Assessment access opens only during the scheduled exam window.');
  }
  // Exam labs are single-attempt with no hints. Without this guard the hint
  // insert below created a user_answers row, which submitAnswer's one-attempt
  // check then treated as a used attempt — permanently scoring the question 0
  // even when the student went on to answer it correctly.
  if (lab.is_exam) {
    return forbidden(res, 'Hints are disabled in exam mode.');
  }

  const { question_id } = await parseBody(req);
  const questionId = parseInt(question_id, 10);
  const err = requireInt(questionId, 'question_id', { min: 1 });
  if (err) return badRequest(res, err);

  const question = db.prepare(
    `SELECT id, points, question, answer_type, options, correct_answer, hint, hint_levels, alert_ref
     FROM questions WHERE id=? AND lab_id=?`
  ).get(questionId, lab.id);
  if (!question) return notFound(res, 'Question not found');

  const current = db.prepare(
    `SELECT submitted_answer, is_correct, attempt_number, hints_used
     FROM user_answers WHERE user_id=? AND question_id=?`
  ).get(user.id, question.id);

  if (current?.is_correct) {
    return ok(res, { already_completed: true, hints_used: current.hints_used || 0, message: 'Already completed.' });
  }

  const plan          = getHintPlan(question);
  const currentHints  = current?.hints_used || 0;
  const nextIndex     = Math.min(currentHints, plan.length - 1);
  const nextHintsUsed = Math.min(currentHints + 1, plan.length);
  const now           = new Date().toISOString();

  db.prepare(
    `INSERT INTO user_answers
       (user_id, lab_id, question_id, submitted_answer, is_correct, pts_awarded,
        hints_used, attempt_number, submitted_at)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT(user_id, question_id) DO UPDATE SET
       hints_used=excluded.hints_used,
       attempt_number=user_answers.attempt_number,
       submitted_at=excluded.submitted_at`
  ).run(user.id, lab.id, question.id, current?.submitted_answer || '',
        0, 0, nextHintsUsed, current?.attempt_number || 0, now);

  const existing = db.prepare(`SELECT started_at FROM user_progress WHERE user_id=? AND lab_id=?`).get(user.id, lab.id);
  if (existing) {
    db.prepare(`UPDATE user_progress SET status='in_progress', started_at=? WHERE user_id=? AND lab_id=?`)
      .run(existing.started_at || now, user.id, lab.id);
  } else {
    db.prepare(`INSERT INTO user_progress (user_id, lab_id, status, score, started_at) VALUES (?,?,?,?,?)`)
      .run(user.id, lab.id, 'in_progress', 0, now);
  }

  const pointsAfterHint = getHintPenalty(question.points, nextHintsUsed);
  return ok(res, {
    hint_level:     nextHintsUsed,
    max_hints:      plan.length,
    hint:           plan[nextIndex],
    points_possible: pointsAfterHint,
    remaining_points: pointsAfterHint,
    message:        nextHintsUsed >= plan.length ? 'Maximum hints reached.' : 'Hint unlocked.',
  });
}

// POST /api/labs/:slug/reset
async function resetLab(req, res, slug) {
  const user = requireAuth(req, res); if (!user) return;
  if (user.role !== 'admin') {
    return forbidden(res, 'Lab resets are disabled in the scored training environment. Contact your instructor if you need help.');
  }
  if (!requireTrainingWriteAccess(user, res)) return;
  const lab  = db.prepare(`SELECT * FROM labs WHERE slug=?`).get(slug);
  if (!lab) return notFound(res, 'Lab not found');

  db.transaction(() => {
    // Delete all answers for questions in this lab
    const qIds = db.prepare(`SELECT id FROM questions WHERE lab_id=?`).all(lab.id).map(q => q.id);
    if (qIds.length) {
      db.prepare(`DELETE FROM user_answers WHERE user_id=? AND question_id IN (${qIds.map(() => '?').join(',')})`)
        .run(user.id, ...qIds);
    }
    // Delete draft answers
    db.prepare(`DELETE FROM draft_answers WHERE user_id=? AND lab_id=?`).run(user.id, lab.id);
    // Delete progress
    db.prepare(`DELETE FROM user_progress WHERE user_id=? AND lab_id=?`).run(user.id, lab.id);
    // Delete notes (keep — user may want to keep them)
  })();

  return ok(res, { reset: true, message: 'Lab progress reset. You can start fresh.' });
}

module.exports = { listLabs, getLab, submitAnswer, requestHint, resetLab };
