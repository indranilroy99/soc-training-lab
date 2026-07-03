'use strict';

const bcrypt   = require('bcryptjs');
const { db }   = require('../db');
const { requireAuth } = require('../middleware/auth');
const { ok, badRequest, unauthorized, notFound, forbidden } = require('../middleware/response');
const { parseBody } = require('../middleware/security');
const { validateNewPassword, sanitize, requireInt } = require('../middleware/validate');
const { getUserTotalScore, getUserRankInfo } = require('../services/users');
const { getStreak }                      = require('../services/streaks');
const { getRawTrainingWindow, getTrainingAccess, requireTrainingWriteAccess } = require('../services/training_window');
const { authActionLimiter }              = require('../middleware/rateLimit');
const { syncExamProgressForUser }        = require('../services/lab_progress');

const MAX_IMAGE_BYTES = 500_000; // 500KB base64 limit for profile pictures
const LAB_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function clampRating(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 5) return null;
  return n;
}

function cleanFeedbackText(value, max = 1200) {
  return sanitize(String(value || '')).trim().slice(0, max);
}

function isFinalFeedbackUnlocked() {
  const row = getRawTrainingWindow();
  return Number(row?.feedback_open || 0) === 1;
}

function hasSubmittedFinalFeedback(userId) {
  const row = db.prepare(`SELECT id FROM platform_feedback WHERE user_id=? LIMIT 1`).get(userId);
  return !!row;
}

// GET /api/me
function getMe(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  syncExamProgressForUser(user.id);
  const score = getUserTotalScore(user.id);
  const rankInfo = getUserRankInfo(user.id);

  const stats = db.prepare(
    `SELECT COUNT(*) AS total_answered,
            SUM(CASE WHEN is_correct=1 THEN 1 ELSE 0 END) AS correct_answered
     FROM user_answers WHERE user_id=?`
  ).get(user.id);

  const labsDone       = db.prepare(`SELECT COUNT(*) AS c FROM user_progress WHERE user_id=? AND status='completed'`).get(user.id).c;
  const labsInProgress = db.prepare(`SELECT COUNT(*) AS c FROM user_progress WHERE user_id=? AND status='in_progress'`).get(user.id).c;

  const totalAnswered   = stats?.total_answered   || 0;
  const correctAnswered = stats?.correct_answered || 0;
  const accuracy = totalAnswered > 0 ? Math.round((correctAnswered / totalAnswered) * 100) : 0;

  const streak = getStreak(user.id);

  // Wrap in try/catch: profile columns may not exist on older installs
  let profile = null;
  try {
    profile = db.prepare(
      `SELECT display_name, dob, institution, bio, profile_image, email, force_pw_change,
              last_lab_slug, last_question_id, last_active_at FROM users WHERE id=?`
    ).get(user.id);
  } catch {
    // Fallback: extended columns not yet added via migration
    profile = db.prepare(`SELECT username FROM users WHERE id=?`).get(user.id);
  }

  return ok(res, {
    id: user.id, username: user.username, role: user.role,
    display_name: profile?.display_name || null,
    email: profile?.email || null,
    dob: profile?.dob || null,
    institution: profile?.institution || null,
    bio: profile?.bio || null,
    profile_image: profile?.profile_image || null,
    force_pw_change: !!profile?.force_pw_change,
    score,
    rank: rankInfo.rank,
    is_tied: rankInfo.is_tied,
    tie_count: rankInfo.tie_count,
    labs_done: labsDone,
    labs_in_progress: labsInProgress,
    total_answered: totalAnswered, correct_answered: correctAnswered, accuracy,
    streak,
    training_access: getTrainingAccess(user),
    final_feedback_unlocked: isFinalFeedbackUnlocked(),
    final_feedback_submitted: hasSubmittedFinalFeedback(user.id),
    last_lab_slug:     profile?.last_lab_slug     || null,
    last_question_id:  profile?.last_question_id  || null,
    last_active_at:    profile?.last_active_at    || null,
  });
}

// GET /api/me/closures
function getMyClosures(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  const closures = db.prepare(
    `SELECT ac.alert_id, sa.title AS alert_title, sa.severity,
            ac.classification, ac.is_correct, ac.points_awarded,
            ac.investigation_score, ac.step_scores, ac.scoring_feedback,
            ac.triage_reason, ac.fp_reason, ac.closed_at
     FROM alert_closures ac
     LEFT JOIN soc_alerts sa ON sa.id = ac.alert_id
     WHERE ac.user_id=?
     ORDER BY ac.closed_at DESC LIMIT 50`
  ).all(user.id);

  return ok(res, {
    records: closures.map(c => ({
      alert_id: c.alert_id, alert_title: c.alert_title, severity: c.severity,
      classification: c.classification, is_correct: !!c.is_correct,
      points: c.points_awarded, investigation_score: c.investigation_score || 0,
      step_scores:      c.step_scores      ? JSON.parse(c.step_scores)      : {},
      scoring_feedback: c.scoring_feedback ? JSON.parse(c.scoring_feedback) : [],
      triage_reason: c.triage_reason, fp_reason: c.fp_reason, closed_at: c.closed_at,
    })),
  });
}

// PUT /api/me/profile  — update optional profile fields
async function updateProfile(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  const body = await parseBody(req);

  const allowed = ['display_name', 'dob', 'institution', 'bio', 'email'];
  const setClauses = []; const vals = [];

  for (const field of allowed) {
    if (body[field] !== undefined) {
      const v = body[field] ? sanitize(String(body[field])).slice(0, 256) : null;
      if (field === 'email' && v && !validEmail(v)) {
        return badRequest(res, 'A valid email address is required');
      }
      setClauses.push(`${field}=?`);
      vals.push(v);
    }
  }

  // Profile image: allowlist safe types only — SVG excluded (can embed <script> tags)
  if (body.profile_image !== undefined) {
    if (body.profile_image && body.profile_image.length > MAX_IMAGE_BYTES) {
      return badRequest(res, `Profile image too large. Maximum ${Math.round(MAX_IMAGE_BYTES / 1024)}KB.`);
    }
    const ALLOWED_IMG = ['data:image/jpeg;base64,','data:image/jpg;base64,','data:image/png;base64,','data:image/webp;base64,','data:image/gif;base64,'];
    if (body.profile_image && !ALLOWED_IMG.some(t => body.profile_image.startsWith(t))) {
      return badRequest(res, 'Profile image must be JPEG, PNG, WebP, or GIF. SVG is not allowed.');
    }
    setClauses.push('profile_image=?');
    vals.push(body.profile_image || null);
  }

  if (setClauses.length > 0) {
    vals.push(user.id);
    db.prepare(`UPDATE users SET ${setClauses.join(', ')} WHERE id=?`).run(...vals);
  }

  return ok(res, { updated: setClauses.length });
}

// POST /api/user/password
async function changePassword(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  // Rate limit: prevent brute-forcing current_password on the network
  let rlDone = false;
  authActionLimiter(req, res, () => { rlDone = true; });
  if (!rlDone) return;
  const { current_password, new_password } = await parseBody(req);

  // force_pw_change users: skip current password check on FIRST change
  const profile = db.prepare(`SELECT password_hash, force_pw_change FROM users WHERE id=?`).get(user.id);
  const isForced = !!profile?.force_pw_change;

  if (!isForced) {
    if (!current_password) return badRequest(res, 'current_password is required');
    if (!bcrypt.compareSync(current_password, profile.password_hash)) {
      return unauthorized(res, 'Current password is incorrect');
    }
  }

  const err = validateNewPassword(new_password);
  if (err) return badRequest(res, err);
  if (bcrypt.compareSync(new_password, profile.password_hash)) {
    return badRequest(res, 'New password cannot match the temporary or current password.');
  }

  const hash = bcrypt.hashSync(new_password, 10);
  db.transaction(() => {
    db.prepare(`UPDATE users SET password_hash=?, force_pw_change=0 WHERE id=?`).run(hash, user.id);
    if (!isForced) {
      db.prepare(`DELETE FROM sessions WHERE user_id=?`).run(user.id);
    }
  })();

  return ok(res, {
    message: isForced
      ? 'Password updated successfully. Your session is active.'
      : 'Password updated successfully. Please log in again.',
    session_active: isForced,
  });
}

// POST /api/me/draft — save an answer draft for a question
async function saveDraft(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  if (!requireTrainingWriteAccess(user, res)) return;
  const { lab_slug, question_id, answer } = await parseBody(req);
  if (!lab_slug || !question_id) return badRequest(res, 'lab_slug and question_id required');

  const safeSlug = sanitize(String(lab_slug)).toLowerCase();
  if (!LAB_SLUG_RE.test(safeSlug)) return badRequest(res, 'Invalid lab slug');

  const qid = Number(question_id);
  const qErr = requireInt(qid, 'question_id', { min: 1, max: 1_000_000_000 });
  if (qErr) return badRequest(res, qErr);

  const lab = db.prepare(`SELECT id FROM labs WHERE slug=?`).get(safeSlug);
  if (!lab) return notFound(res, 'Lab not found');
  const question = db.prepare(`SELECT id FROM questions WHERE id=? AND lab_id=?`).get(qid, lab.id);
  if (!question) return notFound(res, 'Question not found');

  db.prepare(`
    INSERT INTO draft_answers (user_id, lab_id, question_id, draft_answer)
    VALUES (?,?,?,?)
    ON CONFLICT(user_id, lab_id, question_id) DO UPDATE SET draft_answer=excluded.draft_answer, saved_at=datetime('now')
  `).run(user.id, lab.id, qid, String(answer || '').slice(0, 2000));

  return ok(res, { saved: true });
}

// POST /api/me/position — track which question the user is on (for resume)
async function savePosition(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  const { lab_slug, question_id } = await parseBody(req);
  if (!lab_slug) return ok(res, { ok: true }); // silent no-op if missing
  const safeSlug = sanitize(String(lab_slug)).toLowerCase();
  if (!LAB_SLUG_RE.test(safeSlug)) return badRequest(res, 'Invalid lab slug');

  let savedQuestionId = null;
  if (question_id !== undefined && question_id !== null && question_id !== '') {
    const rawQuestionId = Number(question_id);
    const qErr = requireInt(rawQuestionId, 'question_id', { min: 0, max: 1_000_000_000 });
    if (qErr) return badRequest(res, qErr);
    if (rawQuestionId > 0) {
      const lab = db.prepare(`SELECT id FROM labs WHERE slug=?`).get(safeSlug);
      if (!lab) return notFound(res, 'Lab not found');
      const question = db.prepare(`SELECT id FROM questions WHERE id=? AND lab_id=?`).get(rawQuestionId, lab.id);
      if (!question) return notFound(res, 'Question not found');
      savedQuestionId = rawQuestionId;
    }
  }

  try {
    db.prepare(`UPDATE users SET last_lab_slug=?, last_question_id=?, last_active_at=datetime('now') WHERE id=?`)
      .run(safeSlug, savedQuestionId, user.id);
  } catch {
    db.prepare(`UPDATE users SET last_lab_slug=?, last_active_at=datetime('now') WHERE id=?`)
      .run(safeSlug, user.id);
  }
  return ok(res, { saved: true, last_lab_slug: safeSlug, last_question_id: savedQuestionId });
}

async function submitFeedback(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  if (!isFinalFeedbackUnlocked()) {
    return forbidden(res, 'Feedback collection is not open yet. Your instructor will let you know when it is available.');
  }
  const body = await parseBody(req);

  const overall = clampRating(body.overall ?? body.rating_overall);
  const labs = clampRating(body.labs ?? body.rating_labs);
  const alerts = clampRating(body.alerts ?? body.rating_alerts);
  const usability = clampRating(body.usability ?? body.rating_usability);
  if (!overall || !labs || !alerts || !usability) {
    return badRequest(res, 'Ratings must be whole numbers from 1 to 5');
  }

  const allowedSentiments = new Set(['positive', 'neutral', 'frustrated']);
  const sentiment = allowedSentiments.has(String(body.sentiment || '').toLowerCase())
    ? String(body.sentiment).toLowerCase()
    : 'neutral';

  const comments = cleanFeedbackText(body.comments);
  const blockers = cleanFeedbackText(body.blockers);
  const requested = cleanFeedbackText(body.requested_features ?? body.features);
  if (!comments && !blockers && !requested) {
    return badRequest(res, 'Please add at least one feedback note');
  }

  const row = db.prepare(`
    INSERT INTO platform_feedback
      (user_id, rating_overall, rating_labs, rating_alerts, rating_usability, sentiment, comments, blockers, requested_features)
    VALUES (?,?,?,?,?,?,?,?,?)
  `).run(user.id, overall, labs, alerts, usability, sentiment, comments, blockers, requested);

  return ok(res, { submitted: true, id: row.lastInsertRowid });
}

module.exports = { getMe, getMyClosures, updateProfile, changePassword, saveDraft, savePosition, submitFeedback };
