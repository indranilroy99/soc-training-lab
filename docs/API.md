# API Reference

All API routes except `/health` and `/api/version` require:

```
Authorization: Bearer <token>
```

Token is returned by `POST /api/auth/login`.

---

## Public

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/health` | Process and database health |
| GET | `/api/version` | Runtime version from `VERSION` |

## Auth

| Method | Route | Description |
|--------|-------|-------------|
| POST | `/api/auth/login` | Login. Returns `{ token, user }` |
| POST | `/api/auth/logout` | Invalidates session token |

---

## Analyst

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/me` | Current user stats, score, rank, streak |
| GET | `/api/me/performance` | Weighted DPS score + 4-pillar breakdown |
| GET | `/api/me/drafts/:slug` | Autosaved draft answers for a lab |
| POST | `/api/me/position` | Save current lab + question position |
| POST | `/api/user/password` | Change own password |

## Labs

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/labs` | All visible labs with user progress |
| GET | `/api/labs/:slug` | Lab detail — questions, evidence_files, progress |
| POST | `/api/labs/:slug/submit` | Submit answer. Returns correct/wrong + earned pts |
| POST | `/api/labs/:slug/hint` | Request a hint. Deducts from potential points |
| POST | `/api/labs/:slug/reset` | Reset progress on a lab |
| GET | `/api/labs/:slug/notes` | Get lab notes |
| PUT | `/api/labs/:slug/notes` | Save lab notes (max 10,000 chars) |
| POST | `/api/labs/:slug/capstone/submit` | Submit a capstone report and files as multipart/form-data |
| GET | `/api/labs/:slug/capstone/submission` | Fetch the current analyst's capstone submission |

## Alerts

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/alerts` | All alerts — filter by severity, category, status, and search. Analyst status uses per-user state so every analyst starts with an open queue. Status values: `open`, `investigating`, `resolved`, `false_positive`, `escalated_l2`, `escalated_l3`; `closed` is accepted only as a legacy alias for `resolved`. Search covers IDs, titles, entities, IPs, process, MITRE, and raw log fields |
| GET | `/api/alerts/:id` | Single alert with raw log, IOCs, timeline, MITRE |
| POST | `/api/alerts/:id/status` | Submit a final triage decision (`resolved` or `false_positive`). Triggers rubric scoring |
| GET | `/api/alerts/:id/incident` | Fetch incident record |
| POST | `/api/alerts/:id/incident` | Create or update incident record |
| POST | `/api/alerts/:id/escalate` | Escalate to L2/L3 |
| GET | `/api/alerts/:id/escalations` | Escalation history |

## Achievements & Leaderboard

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/achievements` | All 40 achievements with earned status + streak info |
| GET | `/api/paths` | Learning paths with per-user completion |
| GET | `/api/leaderboard` | All analysts ranked by score (short cache) |

---

## Admin

All routes below require `role = admin`.

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/admin/stats` | Platform-wide stats, including locked accounts and triaged alerts |
| GET | `/api/admin/users` | All analysts with score, labs, sessions, active hours, streak, failed logins, lockout state, and triage counts |
| POST | `/api/admin/users` | Create analyst account. Requires first name, email, `firstname.lastname` username, and temporary password |
| PUT | `/api/admin/users/:id` | Update account (active status, password reset) |
| POST | `/api/admin/users/:id/unlock` | Clear lockout and failed login count for one analyst |
| DELETE | `/api/admin/users/:id` | Delete account + all progress |
| POST | `/api/admin/users/import` | Bulk import analysts from CSV (`first_name,last_name,email,password,role,institution,username`) |
| POST | `/api/admin/inventory/parse?filename=<file>` | Parse and normalize classroom asset inventory from `.xlsx` or `.csv` |
| GET | `/api/admin/alerts/activity` | Instructor view of alert triage totals, recent closures, false positives, and escalations |
| GET | `/api/admin/progress` | Lab completion matrix — all users × all labs |
| GET | `/api/admin/performance/all` | DPS scores for all students |
| GET | `/api/admin/labs` | All labs with question count + completion stats |
| POST | `/api/admin/labs` | Create a lab |
| PUT | `/api/admin/labs/:id` | Update lab metadata |
| DELETE | `/api/admin/labs/:id` | Delete lab |
| GET | `/api/admin/labs/:id/questions` | All questions for a lab |
| POST | `/api/admin/labs/:id/questions` | Add a question |
| PUT | `/api/admin/questions/:id` | Edit a question |
| DELETE | `/api/admin/questions/:id` | Delete a question |
| GET | `/api/admin/analysts/:id/profile` | Full profile — labs, questions, weak areas, activity |
| GET | `/api/admin/analysts/:id/activity` | Alert triage history |
| GET | `/api/admin/capstone-submissions` | Cohort-wide matrix for required weekly report and capstone uploads |
| GET | `/api/admin/analysts/:id/capstone-submissions` | Capstone submissions for one analyst |
| GET | `/api/admin/capstone-files/:id/download` | Download a submitted capstone file |
| PUT | `/api/admin/capstone-submissions/:id/review` | Review and grade a capstone submission |

---

## Health

```
GET /health
→ { "ok": true, "pid": 1234 }
```

No auth required.
