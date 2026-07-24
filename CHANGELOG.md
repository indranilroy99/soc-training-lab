# Changelog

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
