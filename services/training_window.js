'use strict';

const { db } = require('../db');
const { jsonRes } = require('../middleware/response');
const { buildLeaderboardRows } = require('./leaderboard_model');

const TRAINING_WINDOW_ID = 1;
const VALID_STATES = new Set(['scheduled', 'live', 'paused', 'review', 'closed']);

function nowIso() {
  return new Date().toISOString();
}

function parseTime(value) {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function toIso(value) {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function addMinutesIso(value, minutes) {
  const ms = parseTime(value);
  if (!ms) return null;
  return new Date(ms + minutes * 60_000).toISOString();
}

function normalizeFeedbackLink(value) {
  const link = String(value || '').trim();
  if (!link) return { value: null };
  if (link.length > 600) return { error: 'Feedback link must be 600 characters or fewer' };
  try {
    const parsed = new URL(link);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { error: 'Feedback link must use http or https' };
    }
    return { value: parsed.toString() };
  } catch {
    return { error: 'Enter a valid feedback form URL' };
  }
}

function ensureTrainingWindow() {
  db.prepare(
    `INSERT OR IGNORE INTO training_windows
       (id, name, state, grace_minutes, submissions_locked, leaderboard_frozen, assessments_open, results_released, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  ).run(TRAINING_WINDOW_ID, 'Default training window', 'live', 0, 0, 0, 0, 0, nowIso(), nowIso());
}

function getRawTrainingWindow() {
  ensureTrainingWindow();
  return db.prepare(`SELECT * FROM training_windows WHERE id=?`).get(TRAINING_WINDOW_ID);
}

function graceUntilFor(row) {
  const grace = Math.max(0, Number(row?.grace_minutes || 0));
  return grace > 0 && row?.end_at ? addMinutesIso(row.end_at, grace) : null;
}

function effectiveState(row = getRawTrainingWindow(), referenceMs = Date.now()) {
  const state = VALID_STATES.has(row?.state) ? row.state : 'live';
  const startMs = parseTime(row?.start_at);
  const endMs = parseTime(row?.end_at);
  const graceUntilMs = parseTime(graceUntilFor(row));
  const reviewUntilMs = parseTime(row?.review_until);

  if (state === 'paused' || state === 'closed') return state;
  if (state === 'review') {
    return reviewUntilMs && referenceMs > reviewUntilMs ? 'closed' : 'review';
  }
  // A window explicitly saved as 'scheduled' stays scheduled until its start
  // time. Previously, 'scheduled' with no start_at fell through to 'live'.
  if (state === 'scheduled' && !startMs) return 'scheduled';
  if (startMs && referenceMs < startMs) return 'scheduled';
  if (endMs && referenceMs > endMs) {
    if (graceUntilMs && referenceMs <= graceUntilMs) return 'grace';
    if (reviewUntilMs && referenceMs <= reviewUntilMs) return 'review';
    return 'closed';
  }
  return 'live';
}

function getUserOverride(userId, referenceMs = Date.now()) {
  if (!userId) return null;
  const row = db.prepare(
    `SELECT user_id, access_until, reason, created_at
       FROM training_user_overrides
      WHERE user_id=?`
  ).get(userId);
  if (!row) return null;
  const untilMs = parseTime(row.access_until);
  if (!untilMs || untilMs <= referenceMs) {
    db.prepare(`DELETE FROM training_user_overrides WHERE user_id=?`).run(userId);
    return null;
  }
  return row;
}

function stateLabel(state) {
  return {
    scheduled: 'Scheduled',
    live: 'Live',
    grace: 'Grace period',
    paused: 'Paused',
    review: 'Review only',
    closed: 'Closed',
  }[state] || 'Live';
}

function stateMessage(state, row, override = null) {
  if (override) {
    return `Your access is temporarily reopened until ${new Date(override.access_until).toLocaleString()}.`;
  }
  if (Number(row?.submissions_locked || 0)) {
    return 'Submissions are locked. You can review available content and results.';
  }
  if (state === 'scheduled') {
    return row?.start_at
      ? `Training opens at ${new Date(row.start_at).toLocaleString()}.`
      : 'Training is scheduled and has not opened yet.';
  }
  if (state === 'paused') return 'Training is paused by the instructor. Submissions are temporarily locked.';
  if (state === 'grace') return 'Grace period is active. Submissions are still accepted.';
  if (state === 'review') return 'Training is in review-only mode. Submissions are closed.';
  if (state === 'closed') return 'Training is closed. Contact your instructor if you need access.';
  return 'Training is live. Submissions are open.';
}

function serializeWindow(row = getRawTrainingWindow(), userId = null, options = {}) {
  const referenceMs = Date.now();
  const currentState = effectiveState(row, referenceMs);
  const override = getUserOverride(userId, referenceMs);
  const submissionsLocked = Number(row?.submissions_locked || 0) === 1;
  const overrideOpen = !!override;
  const canSubmit = overrideOpen || (['live', 'grace'].includes(currentState) && !submissionsLocked);
  const feedbackLink = String(row?.feedback_link || '').trim();
  const feedbackOpen = Number(row?.feedback_open || 0) === 1 && !!feedbackLink;
  const includeFeedbackDraft = options.includeFeedbackDraft === true;

  return {
    id: row.id,
    name: row.name || 'Training window',
    configured_state: row.state,
    state: currentState,
    state_label: stateLabel(currentState),
    start_at: row.start_at || null,
    end_at: row.end_at || null,
    grace_minutes: Number(row.grace_minutes || 0),
    grace_until: graceUntilFor(row),
    review_until: row.review_until || null,
    submissions_locked: submissionsLocked,
    assessments_open: Number(row.assessments_open || 0) === 1,
    assessments_opened_at: row.assessments_opened_at || null,
    results_released: Number(row.results_released || 0) === 1,
    results_released_at: row.results_released_at || null,
    feedback_configured: !!feedbackLink,
    feedback_open: feedbackOpen,
    feedback_opened_at: feedbackOpen ? (row.feedback_opened_at || null) : null,
    feedback_link: (includeFeedbackDraft || feedbackOpen) ? (feedbackLink || null) : null,
    leaderboard_frozen: Number(row.leaderboard_frozen || 0) === 1,
    freeze_at: row.freeze_at || null,
    paused_at: row.paused_at || null,
    updated_at: row.updated_at || null,
    server_time: nowIso(),
    override: override ? {
      access_until: override.access_until,
      reason: override.reason || null,
      created_at: override.created_at || null,
    } : null,
    can_view: currentState !== 'closed' || overrideOpen,
    can_view_labs: !['scheduled', 'closed'].includes(currentState) || overrideOpen,
    can_submit: canSubmit,
    can_write: canSubmit,
    can_triage: canSubmit,
    can_reset: canSubmit,
    review_only: !canSubmit && ['review', 'closed', 'paused'].includes(currentState),
    message: stateMessage(currentState, row, override),
  };
}

function getTrainingAccess(userOrId = null) {
  const userId = typeof userOrId === 'object' ? userOrId?.id : userOrId;
  const role = typeof userOrId === 'object' ? userOrId?.role : null;
  const access = serializeWindow(getRawTrainingWindow(), userId, { includeFeedbackDraft: role === 'admin' });
  if (role === 'admin') {
    return { ...access, can_view: true, can_view_labs: true, can_submit: true, can_write: true, can_triage: true, can_reset: true };
  }
  return {
    ...access,
    feedback_link: access.feedback_open ? access.feedback_link : null,
  };
}

function requireTrainingWriteAccess(user, res) {
  const access = getTrainingAccess(user);
  if (access.can_submit) return access;
  jsonRes(res, 423, {
    ok: false,
    error: access.message,
    training_locked: true,
    training_access: access,
  });
  return null;
}

function buildLeaderboardSnapshot() {
  return buildLeaderboardRows().slice(0, 50).map(r => ({
    rank: r.rank,
    is_tied: r.is_tied,
    tie_count: r.tie_count,
    id: r.id,
    username: r.username,
    score: r.score,
    labs_done: r.labs_done,
    correct_answers: r.correct_answers,
    accuracy: r.accuracy,
    performance_score: r.performance_score,
    assignment_score: r.assignment_score,
    // Kept in sync with the live payload in routes/leaderboard.js — a frozen
    // board that drops these renders differently from the live one.
    project_quality: r.project_quality,
  }));
}

function getFrozenLeaderboard() {
  const row = getRawTrainingWindow();
  if (Number(row.leaderboard_frozen || 0) !== 1 || !row.leaderboard_snapshot) return null;
  try {
    const parsed = JSON.parse(row.leaderboard_snapshot);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function cleanWindowPayload(body = {}, adminId = null) {
  const state = body.state === undefined ? undefined : String(body.state || '').trim().toLowerCase();
  if (state !== undefined && !VALID_STATES.has(state)) {
    return { error: `state must be one of: ${Array.from(VALID_STATES).join(', ')}` };
  }
  const grace = body.grace_minutes === undefined ? undefined : Math.max(0, Math.min(1440, parseInt(body.grace_minutes, 10) || 0));
  const patch = {};
  if (body.name !== undefined) patch.name = String(body.name || 'Training window').trim().slice(0, 120) || 'Training window';
  if (state !== undefined) patch.state = state;
  if (body.start_at !== undefined) patch.start_at = toIso(body.start_at);
  if (body.end_at !== undefined) patch.end_at = toIso(body.end_at);
  if (body.review_until !== undefined) patch.review_until = toIso(body.review_until);
  if (grace !== undefined) patch.grace_minutes = grace;
  if (body.submissions_locked !== undefined) patch.submissions_locked = body.submissions_locked ? 1 : 0;
  if (body.feedback_link !== undefined) {
    const normalizedLink = normalizeFeedbackLink(body.feedback_link);
    if (normalizedLink.error) return { error: normalizedLink.error };
    patch.feedback_link = normalizedLink.value;
    if (!normalizedLink.value) {
      patch.feedback_open = 0;
      patch.feedback_opened_at = null;
    }
  }
  patch.updated_by = adminId || null;
  patch.updated_at = nowIso();
  return { patch };
}

function updateTrainingWindow(body = {}, adminId = null) {
  ensureTrainingWindow();
  const { patch, error } = cleanWindowPayload(body, adminId);
  if (error) return { error };
  const fields = Object.keys(patch);
  if (!fields.length) return { window: serializeWindow(getRawTrainingWindow(), null, { includeFeedbackDraft: true }) };
  db.prepare(
    `UPDATE training_windows SET ${fields.map(f => `${f}=?`).join(', ')} WHERE id=?`
  ).run(...fields.map(f => patch[f]), TRAINING_WINDOW_ID);
  return { window: serializeWindow(getRawTrainingWindow(), null, { includeFeedbackDraft: true }) };
}

function applyTrainingAction(action, body = {}, adminId = null) {
  ensureTrainingWindow();
  const current = getRawTrainingWindow();
  const now = nowIso();
  const normalized = String(action || '').trim().toLowerCase();

  if (normalized === 'start') {
    // Clear a start_at in the future and an end_at in the past. Otherwise
    // effectiveState() immediately re-derives 'scheduled' or 'closed' from the
    // stale schedule and "Start Now" appears to do nothing.
    db.prepare(`UPDATE training_windows
                   SET state='live',
                       start_at=?,
                       end_at=CASE WHEN end_at IS NOT NULL AND end_at <= ? THEN NULL ELSE end_at END,
                       review_until=CASE WHEN review_until IS NOT NULL AND review_until <= ? THEN NULL ELSE review_until END,
                       submissions_locked=0, paused_at=NULL, updated_by=?, updated_at=?
                 WHERE id=?`)
      .run(now, now, now, adminId || null, now, TRAINING_WINDOW_ID);
  } else if (normalized === 'pause') {
    db.prepare(`UPDATE training_windows SET state='paused', paused_at=?, updated_by=?, updated_at=? WHERE id=?`)
      .run(now, adminId || null, now, TRAINING_WINDOW_ID);
  } else if (normalized === 'resume' || normalized === 'unlock' || normalized === 'open_submissions') {
    db.prepare(`UPDATE training_windows
                   SET state='live',
                       start_at=CASE WHEN start_at IS NOT NULL AND start_at > ? THEN ? ELSE start_at END,
                       end_at=CASE WHEN end_at IS NOT NULL AND end_at <= ? THEN NULL ELSE end_at END,
                       review_until=CASE WHEN review_until IS NOT NULL AND review_until <= ? THEN NULL ELSE review_until END,
                       submissions_locked=0, paused_at=NULL, updated_by=?, updated_at=?
                 WHERE id=?`)
      .run(now, now, now, now, adminId || null, now, TRAINING_WINDOW_ID);
  } else if (normalized === 'lock') {
    db.prepare(`UPDATE training_windows SET submissions_locked=1, updated_by=?, updated_at=? WHERE id=?`)
      .run(adminId || null, now, TRAINING_WINDOW_ID);
  } else if (normalized === 'open_assessments') {
    db.prepare(`UPDATE training_windows SET assessments_open=1, assessments_opened_at=?, updated_by=?, updated_at=? WHERE id=?`)
      .run(now, adminId || null, now, TRAINING_WINDOW_ID);
  } else if (normalized === 'close_assessments') {
    db.prepare(`UPDATE training_windows SET assessments_open=0, updated_by=?, updated_at=? WHERE id=?`)
      .run(adminId || null, now, TRAINING_WINDOW_ID);
  } else if (normalized === 'release_results') {
    db.prepare(`UPDATE training_windows SET results_released=1, results_released_at=?, updated_by=?, updated_at=? WHERE id=?`)
      .run(now, adminId || null, now, TRAINING_WINDOW_ID);
  } else if (normalized === 'hide_results') {
    db.prepare(`UPDATE training_windows SET results_released=0, updated_by=?, updated_at=? WHERE id=?`)
      .run(adminId || null, now, TRAINING_WINDOW_ID);
  } else if (normalized === 'publish_feedback') {
    const normalizedLink = normalizeFeedbackLink(body.feedback_link);
    if (normalizedLink.error) return { error: normalizedLink.error };
    if (!normalizedLink.value) return { error: 'Enter a feedback form URL before publishing' };
    db.prepare(`UPDATE training_windows SET feedback_link=?, feedback_open=1, feedback_opened_at=?, updated_by=?, updated_at=? WHERE id=?`)
      .run(normalizedLink.value, now, adminId || null, now, TRAINING_WINDOW_ID);
  } else if (normalized === 'open_feedback') {
    const normalizedLink = normalizeFeedbackLink(current.feedback_link);
    if (normalizedLink.error) return { error: normalizedLink.error };
    if (!normalizedLink.value) return { error: 'Add the external feedback form link before opening feedback.' };
    db.prepare(`UPDATE training_windows SET feedback_link=?, feedback_open=1, feedback_opened_at=?, updated_by=?, updated_at=? WHERE id=?`)
      .run(normalizedLink.value, now, adminId || null, now, TRAINING_WINDOW_ID);
  } else if (normalized === 'hide_feedback' || normalized === 'close_feedback') {
    db.prepare(`UPDATE training_windows SET feedback_open=0, feedback_opened_at=NULL, updated_by=?, updated_at=? WHERE id=?`)
      .run(adminId || null, now, TRAINING_WINDOW_ID);
  } else if (normalized === 'review') {
    db.prepare(`UPDATE training_windows SET state='review', submissions_locked=1, updated_by=?, updated_at=? WHERE id=?`)
      .run(adminId || null, now, TRAINING_WINDOW_ID);
  } else if (normalized === 'close') {
    db.prepare(`UPDATE training_windows SET state='closed', submissions_locked=1, updated_by=?, updated_at=? WHERE id=?`)
      .run(adminId || null, now, TRAINING_WINDOW_ID);
  } else if (normalized === 'extend') {
    const minutes = Math.max(1, Math.min(1440, parseInt(body.minutes, 10) || 30));
    const base = current.end_at && parseTime(current.end_at) > Date.now() ? current.end_at : now;
    db.prepare(`UPDATE training_windows SET state='live', end_at=?, submissions_locked=0, paused_at=NULL, updated_by=?, updated_at=? WHERE id=?`)
      .run(addMinutesIso(base, minutes), adminId || null, now, TRAINING_WINDOW_ID);
  } else if (normalized === 'freeze') {
    db.prepare(`UPDATE training_windows SET leaderboard_frozen=1, leaderboard_snapshot=?, freeze_at=?, updated_by=?, updated_at=? WHERE id=?`)
      .run(JSON.stringify(buildLeaderboardSnapshot()), now, adminId || null, now, TRAINING_WINDOW_ID);
  } else if (normalized === 'unfreeze') {
    db.prepare(`UPDATE training_windows SET leaderboard_frozen=0, leaderboard_snapshot=NULL, freeze_at=NULL, updated_by=?, updated_at=? WHERE id=?`)
      .run(adminId || null, now, TRAINING_WINDOW_ID);
  } else {
    return { error: 'Unsupported training window action' };
  }

  return { window: serializeWindow(getRawTrainingWindow(), null, { includeFeedbackDraft: true }) };
}

function reopenUserAccess(userId, body = {}, adminId = null) {
  const uid = parseInt(userId, 10);
  if (!Number.isInteger(uid) || uid <= 0) return { error: 'Valid analyst user_id is required' };
  const target = db.prepare(`SELECT id, role FROM users WHERE id=?`).get(uid);
  if (!target || target.role !== 'analyst') return { error: 'Analyst not found' };
  const minutes = Math.max(1, Math.min(1440, parseInt(body.minutes, 10) || 60));
  const accessUntil = addMinutesIso(nowIso(), minutes);
  const reason = String(body.reason || 'Instructor override').trim().slice(0, 240) || 'Instructor override';
  db.prepare(
    `INSERT INTO training_user_overrides (user_id, access_until, reason, created_by, created_at)
     VALUES (?,?,?,?,?)
     ON CONFLICT(user_id) DO UPDATE SET
       access_until=excluded.access_until,
       reason=excluded.reason,
       created_by=excluded.created_by,
       created_at=excluded.created_at`
  ).run(uid, accessUntil, reason, adminId || null, nowIso());
  return { override: getUserOverride(uid) };
}

function clearUserReopen(userId) {
  const uid = parseInt(userId, 10);
  if (!Number.isInteger(uid) || uid <= 0) return { error: 'Valid analyst user_id is required' };
  db.prepare(`DELETE FROM training_user_overrides WHERE user_id=?`).run(uid);
  return { cleared: true };
}

module.exports = {
  getTrainingAccess,
  getRawTrainingWindow,
  serializeWindow,
  updateTrainingWindow,
  applyTrainingAction,
  reopenUserAccess,
  clearUserReopen,
  requireTrainingWriteAccess,
  getFrozenLeaderboard,
};
