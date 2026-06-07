# Architecture

## Tech Stack

| Layer | Technology |
|-------|------------|
| Runtime | Node.js 20.x–26.x, built-in `http` module (no Express) |
| Database | SQLite via `better-sqlite3` (WAL mode, 32 MB cache) |
| Auth | bcryptjs password hashing, `crypto.randomBytes` session tokens |
| Frontend | Vanilla HTML/CSS/JS — no frameworks, no build step |
| Concurrency | Node.js `cluster` — (CPUs − 2) workers, min 2, max 6 |
| Process manager | systemd (Linux) / launchd (macOS) |

## Project Structure

```
diaas-sec/
├── server.js                   ← Cluster entry point — forks workers
├── app.js                      ← HTTP server, middleware chain, graceful shutdown
├── config.js                   ← Ports, TTLs, rate limits, security headers
├── db.js                       ← DB connection, all migrations, indexes
│
├── middleware/
│   ├── auth.js                 ← requireAuth(), requireAdmin()
│   ├── logger.js               ← Structured JSON request + error logging
│   ├── rateLimit.js            ← Per-IP sliding window rate limiter
│   ├── response.js             ← ok(), created(), notFound(), badRequest()
│   ├── security.js             ← 8 security headers, CORS, body size limit, request ID
│   └── validate.js             ← Input validation and sanitisation
│
├── routes/
│   ├── index.js                ← Central URL dispatcher — all routes registered here
│   ├── auth.js                 ← Login / logout
│   ├── user.js                 ← Analyst-facing: me, performance, password
│   ├── labs.js                 ← Labs, submit, hint, reset, notes
│   ├── alerts.js               ← SOC alerts, IR workflow, escalation
│   ├── leaderboard.js          ← Leaderboard with short cache
│   ├── achievements.js         ← Achievement definitions + award engine
│   ├── performance.js          ← Weighted DPS score, all-student view
│   └── admin.js                ← All /api/admin/* routes
│
├── services/
│   ├── scoring.js              ← Rubric IR scoring engine
│   ├── scoring_weighted.js     ← Weighted Performance Score (DPS 0–100)
│   ├── analyst_profile.js      ← Per-student profiling (all activity, weak areas)
│   ├── labs.js                 ← getLabsWithProgress() — 4 batch queries
│   ├── users.js                ← Scores, ranks, hint helpers, alert state
│   ├── achievements.js         ← 40 achievement definitions
│   ├── graduation.js           ← Graduation scoring and certificate helpers
│   └── streaks.js              ← Daily streak tracking + attendance bonus
│
├── database/
│   ├── schema.sql              ← All table definitions
│   ├── seed.js                 ← Populates: labs, questions, alerts, rubrics, admin
│   └── diaas.db                ← SQLite file (gitignored, created by seed.js)
│
├── public/
│   ├── login.html              ← Login page
│   ├── analyst/index.html      ← Analyst single-page app
│   ├── admin/index.html        ← Admin single-page app
│   └── evidence/               ← Evidence files served for download
│       ├── phishing/           ← 25 .eml files (real phishing samples)
│       ├── network/            ← 3 PCAP files
│       ├── malware/            ← 5 malware-analysis samples
│       └── capstone/           ← 4 synthetic incident files (Operation Nightfall)
│
└── docs/                       ← All documentation
```

## Request Flow

```
Client
  │
  ▼
server.js  (cluster master — forks N workers)
  │
  ▼
app.js  (HTTP server per worker)
  │
  ├── middleware/security.js   — request ID, security headers, body size limit
  ├── middleware/logger.js     — structured JSON request log
  ├── middleware/rateLimit.js  — per-IP sliding window check
  │
  ▼
routes/index.js  (URL dispatcher)
  │
  ├── /api/auth/*       → routes/auth.js
  ├── /api/me/*         → routes/user.js
  ├── /api/labs/*       → routes/labs.js
  ├── /api/alerts/*     → routes/alerts.js
  ├── /api/admin/*      → routes/admin.js  (requireAdmin guard at router level)
  ├── /api/leaderboard  → routes/leaderboard.js
  └── /evidence/*       → static file serve with Content-Disposition: attachment
```

## Database Tables

| Table | Purpose |
|-------|---------|
| `users` | All accounts (analysts + admins). `points`, `is_active`, `display_name` |
| `sessions` | Auth tokens, 7-day TTL with last-seen tracking |
| `labs` | Lab metadata — slug, category, difficulty, evidence_files, tools |
| `questions` | Questions per lab — answer_type, options, correct_answer, hint, points |
| `user_progress` | One row per user per lab — status, score, timestamps |
| `user_answers` | Every submitted answer — correct, pts_awarded, hints_used, wrong_count |
| `draft_answers` | Autosaved in-progress answers |
| `soc_alerts` | 229 training alerts — raw_log, iocs, timeline, MITRE fields |
| `alert_closures` | IR close submissions — all 5 step answers, scores, feedback |
| `alert_rubrics` | Per-alert scoring rubrics (JSON) |
| `user_alert_state` | Per-user alert status (open / investigating / resolved / false_positive / escalated_l2 / escalated_l3) |
| `achievements` | 40 achievement definitions |
| `user_achievements` | Which analysts have earned which badges |
| `lab_notes` | Per-user per-lab investigation notes |
| `streaks` | Daily streak tracking per user |
| `batch_resets` | Audit log of admin batch operations |
| `report_sequences` | Sequential report ID generation (DRPT{YEAR}{NNNN}) |

## Security

| Measure | Detail |
|---------|--------|
| Security headers | `X-Content-Type-Options`, `X-Frame-Options`, `X-XSS-Protection`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy` |
| CORS | Restricted to localhost and RFC1918 private IPs |
| Rate limiting | 300 req/min on all API routes, 30/min on answer submission |
| Input validation | Null-byte sanitisation, length limits, type checks on all routes |
| Password hashing | bcrypt with cost factor 10 |
| Session tokens | `crypto.randomBytes(48)` — 384-bit entropy |
| Login timing | Missing-user login uses a dummy bcrypt comparison to reduce username timing leaks |
| Error handling | Stack traces never sent to clients in production |
| Crash recovery | Workers auto-restart via cluster; graceful shutdown on SIGTERM/SIGINT |
| Admin routes | Triple-layer guard — router level + function level + frontend redirect |
| Uploads | Capstone uploads use extension allowlists, magic-byte checks, randomized storage names, path resolution, and size limits |
