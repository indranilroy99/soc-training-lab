'use strict';

// ── Authentication middleware ──────────────────────────────────────────────
// requireAuth and requireAdmin used by every protected route.

const cfg    = require('../config');
const { db } = require('../db');
const { jsonRes } = require('./response');
const { isSecureRequest } = require('./security');

const SESSION_TTL_MS       = cfg.SESSION_TTL_HOURS * 3_600_000;
const TOUCH_INTERVAL_MS    = cfg.SESSION_TOUCH_INTERVAL_MS;
const SESSION_COOKIE_NAME  = cfg.SESSION_COOKIE_NAME;

function parseCookies(req) {
  const raw = String(req.headers.cookie || '');
  const out = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try { out[key] = decodeURIComponent(val); }
    catch { out[key] = val; }
  }
  return out;
}

function getRequestToken(req) {
  const auth = (req.headers['authorization'] || '').trim();
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return parseCookies(req)[SESSION_COOKIE_NAME] || '';
}

function cookieSecure(req) {
  return cfg.COOKIE_SECURE || isSecureRequest(req);
}

function setSessionCookie(req, res, token) {
  const maxAge = Math.max(1, Math.floor(SESSION_TTL_MS / 1000));
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${maxAge}`,
  ];
  if (cookieSecure(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req, res) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    'Max-Age=0',
  ];
  if (cookieSecure(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

// ── requireAuth ───────────────────────────────────────────────────────────
// Returns the authenticated user object, or sends 401 and returns null.
function requireAuth(req, res) {
  if (req._authUser) return req._authUser;
  const token = getRequestToken(req);

  if (!token) {
    jsonRes(res, 401, { ok: false, error: 'Authentication required' });
    return null;
  }

  const now = new Date().toISOString();
  const row = db.prepare(
    `SELECT u.id, u.username, u.role, u.is_active,
            s.expires_at, s.token, s.last_seen_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > ? AND u.is_active = 1`
  ).get(token, now);

  if (!row) {
    jsonRes(res, 401, { ok: false, error: 'Session expired or invalid. Please log in again.' });
    return null;
  }

  // Extend sessions at a controlled interval rather than writing on every API
  // request. This keeps classroom-wide lab traffic fast under concurrent use.
  const nowTs = new Date().toISOString();
  const nextExpiry = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  const lastSeenMs = row.last_seen_at ? Date.parse(row.last_seen_at) : 0;
  const shouldTouch = !Number.isFinite(lastSeenMs) || Date.now() - lastSeenMs >= TOUCH_INTERVAL_MS;
  if (shouldTouch) {
    try {
      db.prepare(`UPDATE sessions SET expires_at=?, last_seen_at=? WHERE token=?`).run(nextExpiry, nowTs, token);
    } catch {
      try { db.prepare(`UPDATE sessions SET expires_at=? WHERE token=?`).run(nextExpiry, token); } catch {}
    }
    try {
      db.prepare(
        `UPDATE users
            SET active_seconds = COALESCE(active_seconds,0) + CASE
                  WHEN last_activity_tick IS NOT NULL
                   AND ((julianday(?) - julianday(last_activity_tick)) * 86400) BETWEEN 1 AND 900
                  THEN CASE
                    WHEN CAST((julianday(?) - julianday(last_activity_tick)) * 86400 AS INTEGER) > 60 THEN 60
                    ELSE CAST((julianday(?) - julianday(last_activity_tick)) * 86400 AS INTEGER)
                  END
                  ELSE 0
                END,
                last_activity_tick = ?,
                last_active_at = ?
          WHERE id=?`
      ).run(nowTs, nowTs, nowTs, nowTs, nowTs, row.id);
    } catch {
      try { db.prepare(`UPDATE users SET last_active_at=? WHERE id=?`).run(nowTs, row.id); } catch {}
    }
  }

  // Attach user ID to request for logging
  req._userId = row.id;
  req._authUser = row;
  return row;
}

// ── requireAdmin ──────────────────────────────────────────────────────────
function requireAdmin(req, res) {
  const user = requireAuth(req, res);
  if (!user) return null;
  if (user.role !== 'admin') {
    jsonRes(res, 403, { ok: false, error: 'Admin access required' });
    return null;
  }
  return user;
}

module.exports = {
  requireAuth,
  requireAdmin,
  getRequestToken,
  setSessionCookie,
  clearSessionCookie,
};
