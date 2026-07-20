'use strict';

const crypto   = require('crypto');
const bcrypt   = require('bcryptjs');
const cfg      = require('../config');
const { db }   = require('../db');
const { ok, badRequest, unauthorized, jsonRes } = require('../middleware/response');
const { parseBody }  = require('../middleware/security');
const { setSessionCookie, clearSessionCookie, getRequestToken } = require('../middleware/auth');
const { isLoginThrottled, recordLoginFailure, clearLoginFailures, getClientIp } = require('../middleware/rateLimit');
const { validateCredentials } = require('../middleware/validate');
const { logger }     = require('../middleware/logger');
const { award }      = require('../services/achievements');

// Must exceed the per-IP login throttle (cfg.LOGIN_MAX_ATTEMPTS), otherwise a
// single machine reaches the account lock before its own throttle engages and
// can lock any classmate out of the platform with a handful of bad guesses.
// With this ordering a lone attacker is throttled first and the account lock
// only trips when failures keep arriving from sources still allowed to try.
const ACCOUNT_LOCK_ATTEMPTS = cfg.LOGIN_MAX_ATTEMPTS + 5;
const ACCOUNT_LOCK_MS = 15 * 60 * 1000;

function isLocked(user) {
  const until = user?.locked_until ? Date.parse(user.locked_until) : 0;
  return Number.isFinite(until) && until > Date.now();
}

function recordLoginEvent(user, username, eventType, ip, req, details = {}) {
  try {
    db.prepare(
      `INSERT INTO login_events (user_id, username, event_type, ip, user_agent, details)
       VALUES (?,?,?,?,?,?)`
    ).run(
      user?.id || null,
      String(username || '').slice(0, 96),
      eventType,
      String(ip || '').slice(0, 64),
      String(req.headers['user-agent'] || '').slice(0, 240),
      JSON.stringify(details || {})
    );
  } catch { /* audit table is best-effort during migration windows */ }
}

// distinctSource is false when this failure came from an IP that the per-IP
// login throttle has already shut down. Counting those toward the account lock
// let anyone lock any account out of the platform with a handful of bad
// guesses from a single machine — a trivial denial of service against a
// classmate. A throttled attacker is already blocked; only failures from
// sources that are still allowed to try can escalate to an account lock.
function bumpAccountFailure(user, distinctSource = true) {
  if (!user?.id) return { count: 0, lockedUntil: null };
  const now = new Date();
  const lastTs = user.last_failed_login_at ? Date.parse(user.last_failed_login_at) : 0;
  const withinWindow = Number.isFinite(lastTs) && (Date.now() - lastTs) <= ACCOUNT_LOCK_MS;
  const nextCount = withinWindow ? (Number(user.failed_login_count) || 0) + 1 : 1;
  const shouldLock = distinctSource && nextCount >= ACCOUNT_LOCK_ATTEMPTS;
  const lockedUntil = shouldLock ? new Date(Date.now() + ACCOUNT_LOCK_MS).toISOString() : null;
  const lockedReason = shouldLock
    ? `${nextCount} failed login attempts in ${Math.round(ACCOUNT_LOCK_MS / 60000)} minutes`
    : null;

  db.prepare(
    `UPDATE users
        SET failed_login_count=?,
            last_failed_login_at=?,
            locked_until=?,
            locked_reason=?
      WHERE id=?`
  ).run(nextCount, now.toISOString(), lockedUntil, lockedReason, user.id);

  return { count: nextCount, lockedUntil };
}

// POST /api/auth/login
async function login(req, res) {
  const body = await parseBody(req);
  const { username, password } = body;

  const validationError = validateCredentials({ username, password });
  if (validationError) return badRequest(res, validationError);

  const cleanUsername = String(username || '').trim().toLowerCase();
  const ip = getClientIp(req);
  if (isLoginThrottled(cleanUsername, ip)) {
    return jsonRes(res, 429, { ok: false, error: 'Too many failed attempts. Try again in 15 minutes.' });
  }

  const user = db.prepare(
    `SELECT id, username, role, password_hash, is_active, force_pw_change, last_lab_slug,
            failed_login_count, locked_until, locked_reason, last_failed_login_at
       FROM users WHERE LOWER(username)=LOWER(?)`
  ).get(cleanUsername);

  // Use constant-time comparison to prevent timing attacks even on missing user
  // Valid bcrypt hash ensures compareSync takes the same time whether user exists or not
  // (prevents username enumeration via timing attack)
  const dummyHash = '$2a$10$fCExdckQx2QWNtaE96Cs5.sNQXiDMfkemEFahDcAQCA0vLXpKO2Ry';
  if (user && isLocked(user)) {
    bcrypt.compareSync(password, dummyHash);
    recordLoginFailure(cleanUsername, ip);
    recordLoginEvent(user, cleanUsername, 'locked_login_blocked', ip, req, { locked_until: user.locked_until });
    return jsonRes(res, 423, {
      ok: false,
      error: 'This account is temporarily locked after repeated failed sign-in attempts. Contact the administrator to unlock it.',
    });
  }

  const hashToCheck = user?.password_hash || dummyHash;
  const passwordMatch = bcrypt.compareSync(password, hashToCheck);

  if (!user || !passwordMatch || !user.is_active) {
    recordLoginFailure(cleanUsername, ip);
    // If this IP has now exhausted its own throttle, it is already blocked —
    // don't let it also drive the account into a platform-wide lock.
    const sourceStillAllowed = !isLoginThrottled(cleanUsername, ip);
    const lock = user ? bumpAccountFailure(user, sourceStillAllowed) : { count: 0, lockedUntil: null };
    recordLoginEvent(user, cleanUsername, user && !user.is_active ? 'disabled_login_failed' : 'login_failed', ip, req, { failed_count: lock.count });
    logger.warn('login_failed', { username: cleanUsername, ip, reqId: req.id, locked: !!lock.lockedUntil });
    if (user && !user.is_active) {
      return unauthorized(res, 'This account is disabled. Contact the administrator for access.');
    }
    if (lock.lockedUntil) {
      return jsonRes(res, 423, {
        ok: false,
        error: 'This account is temporarily locked after repeated failed sign-in attempts. Contact the administrator to unlock it.',
      });
    }
    return unauthorized(res, 'Invalid username or password. If you need access, contact your administrator.');
  }

  clearLoginFailures(cleanUsername, ip);

  const token   = crypto.randomBytes(cfg.SESSION_BYTES).toString('hex');
  const expires = new Date(Date.now() + cfg.SESSION_TTL_HOURS * 3_600_000).toISOString();
  const nowIso  = new Date().toISOString();
  // Single-session enforcement: invalidate all previous sessions for this user
  db.prepare(`DELETE FROM sessions WHERE user_id=?`).run(user.id);
  try {
    db.prepare(
      `UPDATE users
          SET failed_login_count=0,
              locked_until=NULL,
              locked_reason=NULL,
              last_failed_login_at=NULL,
              last_active_at=?
        WHERE id=?`
    ).run(nowIso, user.id);
  } catch { /* older DBs may not have tracking columns until migration completes */ }
  // Attempt INSERT with optional tracking columns, fall back to base schema if needed
  try {
    db.prepare(`INSERT INTO sessions (user_id, token, expires_at, created_at, last_seen_at) VALUES (?,?,?,?,?)`)
      .run(user.id, token, expires, nowIso, nowIso);
  } catch {
    db.prepare(`INSERT INTO sessions (user_id, token, expires_at) VALUES (?,?,?)`)
      .run(user.id, token, expires);
  }

  logger.info('login_success', { userId: user.id, username: user.username, ip, reqId: req.id });
  recordLoginEvent(user, user.username, 'login_success', ip, req);
  // Award first-login achievement (ignored if already earned)
  let newAchievements = [];
  try {
    const ach = award(user.id, 'first_login');
  if (ach) newAchievements.push(ach);
  } catch {}
  setSessionCookie(req, res, token);
  return ok(res, {
    token,
    new_achievements: newAchievements,
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
      force_pw_change: !!user.force_pw_change,
      last_lab_slug: user.last_lab_slug || null,
    },
  });
}

// POST /api/auth/logout
async function logout(req, res) {
  const token = getRequestToken(req);
  if (token) db.prepare(`DELETE FROM sessions WHERE token=?`).run(token);
  clearSessionCookie(req, res);
  return ok(res, { message: 'Logged out successfully' });
}

module.exports = { login, logout };
