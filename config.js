'use strict';

// ── All application configuration in one file ─────────────────────────────
// Change environment behaviour here, not scattered through the codebase.

const path = require('path');

const isProd = process.env.NODE_ENV === 'production';

module.exports = {
  // ── Server ───────────────────────────────────────────────────────────────
  PORT:    parseInt(process.env.PORT || '3000', 10),
  HOST:    process.env.HOST || '0.0.0.0',
  IS_PROD: isProd,
  APP_BASE_URL: process.env.APP_BASE_URL || '',
  API_BASE_URL: process.env.API_BASE_URL || '',
  PUBLIC_SITE_NAME: process.env.PUBLIC_SITE_NAME || 'Diaas Sec',
  PUBLIC_SITE_TITLE: process.env.PUBLIC_SITE_TITLE || 'DIAAS-SEC Training Platform',
  ENFORCE_HTTPS: String(process.env.ENFORCE_HTTPS || '').toLowerCase() === 'true',
  TRUSTED_HOSTNAMES: (process.env.TRUSTED_HOSTNAMES || '')
    .split(',')
    .map(h => h.trim().toLowerCase())
    .filter(Boolean),

  // ── Paths ────────────────────────────────────────────────────────────────
  DB_PATH: process.env.DB_PATH || path.join(__dirname, 'database', 'diaas.db'),
  PUBLIC:  path.join(__dirname, 'public'),

  // Journal mode. WAL is fastest on local disk but its shared-memory index
  // (-shm) is UNSAFE on network/shared filesystems (NFS, SMB, VMware/HGFS
  // shared folders) and causes recurring "malformed database schema"
  // corruption there. If the DB lives on a shared folder, set
  // DB_JOURNAL_MODE=TRUNCATE (a rollback journal that is safe on any FS).
  DB_JOURNAL_MODE: (process.env.DB_JOURNAL_MODE || 'WAL').toUpperCase(),

  // ── Auth & Sessions ───────────────────────────────────────────────────────
  SESSION_TTL_HOURS:         168,   // 7 days — sessions persist across the week
  SESSION_TOUCH_INTERVAL_MS: 2 * 60 * 1000,        // touch every 2 min — keeps last_seen_at current
  SESSION_BYTES:             48,            // token entropy bytes
  SESSION_COOKIE_NAME:        process.env.SESSION_COOKIE_NAME || 'diaas_session',
  // LAN classroom deployments often run production builds over plain HTTP.
  // The auth middleware still marks cookies Secure automatically for HTTPS
  // requests; this flag is only for explicitly forcing Secure cookies.
  COOKIE_SECURE:              String(process.env.COOKIE_SECURE || '').toLowerCase() === 'true',

  // ── Login rate limiting ───────────────────────────────────────────────────
  LOGIN_WINDOW_MS:   15 * 60 * 1000,        // 15-minute window
  LOGIN_MAX_ATTEMPTS: 10,                    // max attempts before lockout

  // ── API rate limiting (requests per window per IP) ────────────────────────
  API_RATE_WINDOW_MS: 60 * 1000,            // 1-minute window
  API_RATE_MAX:       300,                  // 300 req/min per IP (fine for classroom)
  SUBMIT_RATE_MAX:    30,                   // 30 submits/min per IP

  // ── Leaderboard cache ─────────────────────────────────────────────────────
  LB_CACHE_TTL_MS:  2 * 1000,              // 2 seconds — short enough that cross-worker stale data is imperceptible

  // ── Cluster ───────────────────────────────────────────────────────────────
  CLUSTER_MIN_WORKERS: 2,
  CLUSTER_MAX_WORKERS: 6,

  // ── Input validation limits ───────────────────────────────────────────────
  MAX_USERNAME_LEN:  64,
  MIN_PASSWORD_LEN:  8,
  MAX_PASSWORD_LEN:  128,
  MAX_BODY_BYTES:    1_000_000,             // 1MB max request body

  // ── Security headers ─────────────────────────────────────────────────────
  // These are applied to EVERY response via middleware/security.js
  SECURITY_HEADERS: {
    'X-Content-Type-Options':  'nosniff',
    'X-Frame-Options':         'DENY',
    'X-XSS-Protection':        '1; mode=block',
    'Referrer-Policy':         'strict-origin-when-cross-origin',
    'Permissions-Policy':      'camera=(), microphone=(), geolocation=(), payment=()',
    // CSP: same-origin only. Inline script/style is still allowed because the
    // current app is shipped as static HTML; do not add external CDNs here.
    'Content-Security-Policy':
      "default-src 'self'; " +
      "script-src 'self' 'unsafe-inline'; " +
      "style-src 'self' 'unsafe-inline'; " +
      "font-src 'self' data:; " +
      "img-src 'self' data:; " +
      "connect-src 'self'; " +
      "object-src 'none'; " +
      "base-uri 'self'; " +
      "form-action 'self'; " +
      "frame-ancestors 'none'",
  },

  // API responses must never be cached by the browser
  API_CACHE_HEADER: 'no-store, no-cache, must-revalidate',
};
