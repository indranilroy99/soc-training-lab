'use strict';

// ── Security middleware ────────────────────────────────────────────────────
// Applied to EVERY request before routing.
// Current state was zero security headers — this adds comprehensive coverage.

const cfg = require('../config');

// Normalise IPv4-mapped IPv6 form ("::ffff:10.0.0.5") so a TRUSTED_PROXY of
// "10.0.0.5" matches what Node reports on a dual-stack listener.
function normaliseIp(ip) {
  const text = String(ip || '').trim().toLowerCase();
  return text.startsWith('::ffff:') ? text.slice(7) : text;
}

function isTrustedProxy(req) {
  const configured = String(process.env.TRUSTED_PROXY || '').trim();
  if (!configured) return null; // not configured — caller decides
  const allowed = configured.split(',').map(v => normaliseIp(v)).filter(Boolean);
  return allowed.includes(normaliseIp(req.socket?.remoteAddress));
}

function isSecureRequest(req) {
  if (req.socket?.encrypted) return true;
  const forwardedHttps =
    String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase() === 'https';
  if (!forwardedHttps) return false;
  // X-Forwarded-Proto is client-supplied. When TRUSTED_PROXY is configured we
  // only honour it from that peer. When it is NOT configured we still honour
  // it: the documented deployment terminates TLS at Apache/nginx without
  // setting TRUSTED_PROXY, and rejecting the header there sends every request
  // into an enforceHttps redirect loop.
  const trusted = isTrustedProxy(req);
  return trusted === null ? true : trusted;
}

function enforceHttps(req, res, next) {
  if (!cfg.ENFORCE_HTTPS || isSecureRequest(req)) return next();
  const host = req.headers.host;
  const base = cfg.APP_BASE_URL || (host ? `https://${host}` : '');
  if (!base) {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'HTTPS is required' }));
    return;
  }
  res.writeHead(308, { Location: base.replace(/\/+$/, '') + (req.url || '/') });
  res.end();
}

function validateHostHeader(req, res, next) {
  if (!cfg.TRUSTED_HOSTNAMES.length) return next();
  const host = String(req.headers.host || '').split(':')[0].toLowerCase();
  if (cfg.TRUSTED_HOSTNAMES.includes(host)) return next();
  res.writeHead(421, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: false, error: 'Host not allowed' }));
}

// ── Security headers ──────────────────────────────────────────────────────
// Applied to all responses regardless of route.
function securityHeaders(req, res, next) {
  for (const [k, v] of Object.entries(cfg.SECURITY_HEADERS)) {
    res.setHeader(k, v);
  }
  if (cfg.ENFORCE_HTTPS && isSecureRequest(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  // API routes: never cache responses
  if (req.url.startsWith('/api/')) {
    res.setHeader('Cache-Control', cfg.API_CACHE_HEADER);
    res.setHeader('Pragma', 'no-cache');
  }
  next();
}

// ── CORS ──────────────────────────────────────────────────────────────────
// Local network deployment: only allow same-origin and localhost.
// If you deploy behind a domain, add it to ALLOWED_ORIGINS in config.
const ALLOWED_ORIGINS = new Set([
  '',                      // same-origin (no Origin header)
  'null',                  // file:// or opaque origins
]);
const LOCALHOST_RE = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i;
// Also allow any private network IP (RFC1918) for LAN classroom use
const PRIVATE_IP_RE = /^https?:\/\/(10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?$/i;

function cors(req, res, next) {
  const origin = req.headers.origin || '';
  const allowed =
    ALLOWED_ORIGINS.has(origin) ||
    LOCALHOST_RE.test(origin) ||
    PRIVATE_IP_RE.test(origin);

  if (req.method === 'OPTIONS') {
    if (!allowed) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Origin not allowed' }));
      return;
    }
    res.writeHead(204, {
      'Access-Control-Allow-Origin':  origin || '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Request-ID',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Max-Age':       '86400',
      'Vary': 'Origin',
    });
    res.end();
    return;
  }

  if (allowed && origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  next();
}

// ── Request body size limit ───────────────────────────────────────────────
function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    let bytes = 0;
    let settled = false;
    const done = (fn, val) => { if (!settled) { settled = true; fn(val); } };

    // Timeout: abandon body parsing after 30s (prevents hanging connections)
    const timer = setTimeout(() => {
      done(reject, Object.assign(new Error('Request body timeout'), { code: 'BODY_TIMEOUT', status: 408 }));
    }, 30_000);

    req.on('data', chunk => {
      bytes += chunk.length;
      if (bytes > cfg.MAX_BODY_BYTES) {
        clearTimeout(timer);
        req.destroy(Object.assign(new Error('Request body too large'), { code: 'BODY_TOO_LARGE', status: 413 }));
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      clearTimeout(timer);
      if (!body) return done(resolve, {});
      try { done(resolve, JSON.parse(body)); }
      catch { resolve({}); }
    });
    req.on('error', reject);
  });
}

// ── Request ID ────────────────────────────────────────────────────────────
// Attach a unique ID to each request for log correlation.
const { randomBytes } = require('crypto');
function requestId(req, res, next) {
  req.id = req.headers['x-request-id'] || randomBytes(8).toString('hex');
  res.setHeader('X-Request-ID', req.id);
  next();
}

module.exports = { securityHeaders, cors, parseBody, requestId, enforceHttps, validateHostHeader, isSecureRequest };
