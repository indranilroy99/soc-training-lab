'use strict';

const bcrypt   = require('bcryptjs');
const { db }   = require('../db');
const { requireAuth } = require('../middleware/auth');
const { ok, badRequest, unauthorized, notFound, forbidden } = require('../middleware/response');
const { parseBody } = require('../middleware/security');
const { validateNewPassword, sanitize, requireInt } = require('../middleware/validate');
const { getUserTotalScore, getUserRankInfo } = require('../services/users');
const { getStreak }                      = require('../services/streaks');
const { getTrainingAccess, requireTrainingWriteAccess } = require('../services/training_window');
const { authActionLimiter }              = require('../middleware/rateLimit');
const { syncExamProgressForUser }        = require('../services/lab_progress');
const { buildReleasedResultsPayload }    = require('../services/final_results');

const MAX_IMAGE_BYTES = 500_000; // 500KB decoded-image limit for profile pictures
const LAB_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const GUIDED_TOUR_KEYS = Object.freeze({
  admin: 'admin-onboarding-v1',
  analyst: 'analyst-onboarding-v1',
});

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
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

  const labsDone = db.prepare(
    `SELECT COUNT(*) AS c
       FROM user_progress up
       JOIN labs l ON l.id = up.lab_id
      WHERE up.user_id=? AND up.status='completed' AND COALESCE(l.is_exam,0)=0`
  ).get(user.id).c;
  const labsInProgress = db.prepare(
    `SELECT COUNT(*) AS c
       FROM user_progress up
       JOIN labs l ON l.id = up.lab_id
      WHERE up.user_id=? AND up.status='in_progress' AND COALESCE(l.is_exam,0)=0`
  ).get(user.id).c;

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

  // Training Score + XP so the whole UI shows the same numbers as the gradebook
  // and Results page. The /100 total is withheld until the instructor releases.
  const ts = require('../services/training_score').computeTrainingScore(user.id);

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
    training_score: ts.released ? ts.training_score : null,
    provisional_score: ts.provisional_score,
    results_released: ts.released,
    xp: ts.xp.total,
    xp_level: ts.xp.level,
    rank: rankInfo.rank,
    is_tied: rankInfo.is_tied,
    tie_count: rankInfo.tie_count,
    labs_done: labsDone,
    labs_in_progress: labsInProgress,
    total_answered: totalAnswered, correct_answered: correctAnswered, accuracy,
    streak,
    training_access: getTrainingAccess(user),
    last_lab_slug:     profile?.last_lab_slug     || null,
    last_question_id:  profile?.last_question_id  || null,
    last_active_at:    profile?.last_active_at    || null,
  });
}

function guidedTourKeyFor(user) {
  return GUIDED_TOUR_KEYS[user.role] || GUIDED_TOUR_KEYS.analyst;
}

// GET /api/me/tour
function getGuidedTour(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  const tourKey = guidedTourKeyFor(user);
  const record = db.prepare(
    `SELECT status, completed_at, updated_at
       FROM user_guided_tours
      WHERE user_id=? AND tour_key=?`
  ).get(user.id, tourKey);

  return ok(res, {
    tour_key: tourKey,
    status: record?.status || null,
    completed: !!record,
    completed_at: record?.completed_at || null,
    updated_at: record?.updated_at || null,
  });
}

// PUT /api/me/tour
async function updateGuidedTour(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  const { status } = await parseBody(req);
  if (!['completed', 'skipped'].includes(status)) {
    return badRequest(res, 'status must be completed or skipped');
  }

  const tourKey = guidedTourKeyFor(user);
  db.prepare(`
    INSERT INTO user_guided_tours (user_id, tour_key, status, completed_at, updated_at)
    VALUES (?, ?, ?, datetime('now'), datetime('now'))
    ON CONFLICT(user_id, tour_key) DO UPDATE SET
      status=excluded.status,
      completed_at=excluded.completed_at,
      updated_at=excluded.updated_at
  `).run(user.id, tourKey, status);

  return ok(res, {
    tour_key: tourKey,
    status,
    completed: true,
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

function getMyResults(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  return ok(res, buildReleasedResultsPayload(user));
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
    if (body.profile_image) {
      // Client checks the raw file size, so compare decoded bytes here —
      // base64 is ~33% larger and a string-length check rejects valid files.
      const b64 = String(body.profile_image).slice(String(body.profile_image).indexOf(',') + 1);
      const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
      const decodedBytes = Math.floor(b64.length * 3 / 4) - padding;
      if (decodedBytes > MAX_IMAGE_BYTES) {
        return badRequest(res, `Profile image too large. Maximum ${Math.round(MAX_IMAGE_BYTES / 1024)}KB.`);
      }
    }
    // Validate the WHOLE data URL, not just its prefix. The stored value is
    // interpolated into a CSS url(...) on the client, so a prefix-only check
    // let anything after the comma through — including ")" and further CSS.
    const DATA_URL_RE = /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
    if (body.profile_image && !DATA_URL_RE.test(body.profile_image)) {
      return badRequest(res, 'Profile image must be a base64-encoded JPEG, PNG, WebP, or GIF. SVG is not allowed.');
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
  return forbidden(res, 'In-app feedback collection is disabled. Use the instructor-provided feedback link instead.');
}

module.exports = {
  getMe,
  getGuidedTour,
  updateGuidedTour,
  getMyClosures,
  getMyResults,
  updateProfile,
  changePassword,
  saveDraft,
  savePosition,
  submitFeedback,
};
