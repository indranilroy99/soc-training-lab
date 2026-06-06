'use strict';

// ── Authentication middleware ──────────────────────────────────────────────
// requireAuth and requireAdmin used by every protected route.

const cfg    = require('../config');
const { db } = require('../db');
const { jsonRes } = require('./response');

const SESSION_TTL_MS       = cfg.SESSION_TTL_HOURS * 3_600_000;
const TOUCH_INTERVAL_MS    = cfg.SESSION_TOUCH_INTERVAL_MS;

// ── requireAuth ───────────────────────────────────────────────────────────
// Returns the authenticated user object, or sends 401 and returns null.
function requireAuth(req, res) {
  const auth  = (req.headers['authorization'] || '').trim();
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';

  if (!token) {
    jsonRes(res, 401, { ok: false, error: 'Authentication required' });
    return null;
  }

  const now = new Date().toISOString();
  const row = db.prepare(
    `SELECT u.id, u.username, u.role, u.is_active,
            s.expires_at, s.token
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > ? AND u.is_active = 1`
  ).get(token, now);

  if (!row) {
    jsonRes(res, 401, { ok: false, error: 'Session expired or invalid. Please log in again.' });
    return null;
  }

  // Always extend session + update last_seen_at for online/offline tracking
  const nowTs = new Date().toISOString();
  const nextExpiry = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  try {
    db.prepare(`UPDATE sessions SET expires_at=?, last_seen_at=? WHERE token=?`).run(nextExpiry, nowTs, token);
  } catch {
    // Fallback: last_seen_at column may not exist in older installs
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

  // Attach user ID to request for logging
  req._userId = row.id;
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

module.exports = { requireAuth, requireAdmin };
