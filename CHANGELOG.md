# Changelog

## v3.3.0

Strict dark mode, capstone exam integrity, admin scoring consolidation, and a self-healing deploy.

### Assessments / Capstones
- Results are hidden during Capstone 1 and the Final Capstone — answers show 'Answer recorded'; the instructor publishes results later.
- Removed the 'complete all Stack 2/3 labs to unlock' prerequisite gate on the graduation capstone. Capstones are controlled solely by the admin exam window.
- Lab load never hard-500s: getLab wraps its risky calls and logs the real cause ([getLab:fatal]) instead of showing a raw error.

### Scoring & UI
- Grade scale legend + Training Score shown as a percentage; top grade renamed 'Elite Operator' -> 'Expert' (no clash with XP handles).
- Leaderboard shows XP and Level (accuracy column removed); every analyst gets a unique rank.
- Strict dark mode — light mode removed entirely (toggle gone).
- Results moved above My Profile; XP card shows XP + Level.
- My Labs search no longer loses focus during the live refresh.

### Admin
- Reports are scored in one place (Gradebook, 0-5); removed the dead IR-score control; corrected the leaderboard weighting panel.
- Content visibility toggle works on labs that already have trainee progress (including capstones).
- Capstone Reports tab shows a clear 'no file uploaded' note.

### Uploads
- Report and capstone uploads restricted to PDF and Word (.pdf, .docx, .doc).

### Deploy / ops
- update.sh runs git/npm as the app user, syncs with fetch + hard reset (no merge conflicts), adds pre-flight checks, a DB backup rollback point, and a post-migration integrity gate.
- Student-facing lab-load error is generic (removed a hardcoded server user/path).


## v3.2.0

Security audit remediation, database durability, scoring correctness, and light-mode UI fixes.

### Security & data integrity
- Fixed a full-codebase audit's worth of confirmed defects: stored XSS in the
  admin leaderboard / exam viewer, an alert answer-key leak to analysts,
  cross-analyst escalation exposure, pre-release capstone-grade leakage, and
  CSV formula injection in the user export.
- Removed the hardcoded default admin password; a random one is generated and
  shown once on first seed (or set `DIAAS_ADMIN_PASSWORD`).
- Exam integrity: hints can no longer permanently zero a correct capstone
  answer, and unpurchased hints (which reveal a masked correct answer) are no
  longer shipped to the browser.

### Database durability
- Stopped the recurring "malformed database schema" corruption. The cluster
  primary and workers now checkpoint the WAL and close the connection cleanly
  on shutdown; a safety net covers scripts and tests.
- `DB_JOURNAL_MODE` is configurable. WAL is unsafe on network/shared
  filesystems (NFS, SMB, VMware shared folders) — set `DB_JOURNAL_MODE=TRUNCATE`
  there. If WAL is refused by the filesystem, it now falls back safely.
- Recovery refuses to promote a lossy rebuild and points operators at the
  hourly backup instead of overwriting good data.

### Scoring correctness
- Grades no longer cap at 80/100. Components that cannot be earned (e.g. alert
  triage when no alerts are configured) are dropped and their weight shared,
  instead of being scored as zero.
- Correctly triaging a false-positive alert no longer lowers the score.
- One grade per trainee: the Results page and graduation report derive from a
  single computation instead of two disagreeing formulas.
- Exam answers stay out of the live leaderboard and the visible score until the
  instructor releases results.

### UI
- Fixed light-mode contrast across the analyst app (KPI drawer, achievement
  modal, results cards, locked-lab overlay, profile panels) — no more
  black-on-black.
- Implemented the previously-dead admin "Update Password" form.
- Larger, more readable typography in both themes.

### FAQ
- Analysts can send questions to instructors; admins answer from an inbox.
