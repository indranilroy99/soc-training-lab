-- DIAAS-SEC Platform Schema v2.1

CREATE TABLE IF NOT EXISTS users (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  username     TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role         TEXT NOT NULL DEFAULT 'analyst',
  is_active    INTEGER NOT NULL DEFAULT 1,
  is_deleted   INTEGER NOT NULL DEFAULT 0,  -- Soft delete flag
  deleted_at   TEXT,                        -- When soft-deleted
  deleted_by   INTEGER,                     -- Admin who deleted
  points       INTEGER DEFAULT 0,
  last_lab_slug TEXT,                       -- Last lab user was viewing
  last_question_id INTEGER,                 -- Last question user was on
  last_active_at TEXT,                      -- Last activity timestamp
  created_at       TEXT DEFAULT (datetime('now')),
  display_name     TEXT,
  dob              TEXT,
  institution      TEXT,
  bio              TEXT,
  profile_image    TEXT,
  email            TEXT,
  force_pw_change  INTEGER DEFAULT 1,
  extra_labs_bonus INTEGER DEFAULT 0,
  failed_login_count INTEGER DEFAULT 0,
  locked_until TEXT,
  locked_reason TEXT,
  last_failed_login_at TEXT,
  active_seconds INTEGER DEFAULT 0,
  last_activity_tick TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL,
  token         TEXT UNIQUE NOT NULL,
  expires_at    TEXT NOT NULL,
  created_at    TEXT DEFAULT (datetime('now')),
  last_seen_at  TEXT DEFAULT (datetime('now')),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS login_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER,
  username   TEXT NOT NULL,
  event_type TEXT NOT NULL,
  ip         TEXT,
  user_agent TEXT,
  details    TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS user_guided_tours (
  user_id      INTEGER NOT NULL,
  tour_key     TEXT NOT NULL,
  status       TEXT NOT NULL CHECK(status IN ('completed', 'skipped')),
  completed_at TEXT,
  updated_at   TEXT DEFAULT (datetime('now')),
  PRIMARY KEY(user_id, tour_key),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS labs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  slug        TEXT UNIQUE NOT NULL,
  title       TEXT NOT NULL,
  lab_id      TEXT,
  session_tag TEXT,
  description TEXT,
  difficulty  TEXT,
  category    TEXT,
  points      INTEGER DEFAULT 100,
  alert_refs  TEXT DEFAULT '[]',
  evidence    TEXT,
  reference   TEXT,
  evidence_files TEXT,
  tools       TEXT,
  order_index INTEGER DEFAULT 0,
  is_visible  INTEGER DEFAULT 1,
  is_exam     INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS questions (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  lab_id         INTEGER NOT NULL,
  order_index    INTEGER DEFAULT 0,
  points         INTEGER DEFAULT 20,
  difficulty     TEXT DEFAULT 'medium',
  answer_type    TEXT DEFAULT 'choice',
  question       TEXT NOT NULL,
  options        TEXT,
  correct_answer TEXT NOT NULL,
  hint           TEXT,
  hint_levels    TEXT,
  explanation    TEXT,
  alert_ref      TEXT,
  FOREIGN KEY(lab_id) REFERENCES labs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_progress (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL,
  lab_id       INTEGER NOT NULL,
  status       TEXT DEFAULT 'not_started',
  score        INTEGER DEFAULT 0,
  started_at   TEXT,
  completed_at TEXT,
  UNIQUE(user_id, lab_id),
  FOREIGN KEY(user_id)  REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(lab_id)   REFERENCES labs(id)  ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_answers (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL,
  lab_id           INTEGER NOT NULL,
  question_id      INTEGER NOT NULL,
  submitted_answer TEXT NOT NULL,
  is_correct       INTEGER DEFAULT 0,
  pts_awarded      INTEGER DEFAULT 0,
  hints_used       INTEGER DEFAULT 0,
  attempt_number   INTEGER DEFAULT 1,
  wrong_count      INTEGER DEFAULT 0,
  submitted_at     TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, question_id),
  FOREIGN KEY(user_id)     REFERENCES users(id)     ON DELETE CASCADE,
  FOREIGN KEY(question_id) REFERENCES questions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS training_windows (
  id                   INTEGER PRIMARY KEY CHECK(id = 1),
  name                 TEXT NOT NULL DEFAULT 'Default training window',
  state                TEXT NOT NULL DEFAULT 'live',
  start_at             TEXT,
  end_at               TEXT,
  grace_minutes        INTEGER NOT NULL DEFAULT 0,
  review_until         TEXT,
  submissions_locked   INTEGER NOT NULL DEFAULT 0,
  assessments_open     INTEGER NOT NULL DEFAULT 0,
  assessments_opened_at TEXT,
  results_released     INTEGER NOT NULL DEFAULT 0,
  results_released_at  TEXT,
  feedback_open        INTEGER NOT NULL DEFAULT 0,
  feedback_opened_at   TEXT,
  feedback_link        TEXT,
  leaderboard_frozen   INTEGER NOT NULL DEFAULT 0,
  leaderboard_snapshot TEXT,
  freeze_at            TEXT,
  paused_at            TEXT,
  updated_by           INTEGER,
  created_at           TEXT DEFAULT (datetime('now')),
  updated_at           TEXT DEFAULT (datetime('now')),
  FOREIGN KEY(updated_by) REFERENCES users(id) ON DELETE SET NULL
);

-- Draft answers for autosave (not yet submitted)
CREATE TABLE IF NOT EXISTS draft_answers (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL,
  lab_id       INTEGER NOT NULL,
  question_id  INTEGER NOT NULL,
  draft_answer TEXT NOT NULL,
  saved_at     TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, lab_id, question_id),
  FOREIGN KEY(user_id)     REFERENCES users(id)     ON DELETE CASCADE,
  FOREIGN KEY(lab_id)     REFERENCES labs(id)       ON DELETE CASCADE,
  FOREIGN KEY(question_id) REFERENCES questions(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_drafts_user ON draft_answers(user_id);
CREATE INDEX IF NOT EXISTS idx_drafts_lab ON draft_answers(lab_id);

CREATE TABLE IF NOT EXISTS leaderboard (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id        INTEGER UNIQUE NOT NULL,
  total_score    INTEGER DEFAULT 0,
  rank           INTEGER DEFAULT 0,
  labs_completed INTEGER DEFAULT 0,
  accuracy       REAL DEFAULT 0.0,
  last_updated   TEXT DEFAULT (datetime('now')),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS soc_alerts (
  id              TEXT PRIMARY KEY,
  severity        TEXT,
  category        TEXT,
  title           TEXT,
  source          TEXT,
  host            TEXT,
  src_ip          TEXT,
  dst_ip          TEXT,
  username        TEXT,
  process         TEXT,
  event_id        INTEGER,
  mitre_tactic    TEXT,
  mitre_technique TEXT,
  status          TEXT DEFAULT 'open',
  is_true_positive INTEGER DEFAULT 1,
  timestamp       TEXT,
  description     TEXT,
  raw_log         TEXT,
  iocs            TEXT,
  timeline        TEXT,
  network_flow    TEXT,
  recommendations TEXT
);

CREATE TABLE IF NOT EXISTS user_alert_state (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  alert_id   TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'open',
  updated_at TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, alert_id),
  FOREIGN KEY(user_id)  REFERENCES users(id)      ON DELETE CASCADE,
  FOREIGN KEY(alert_id) REFERENCES soc_alerts(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_token   ON sessions(token);
CREATE INDEX IF NOT EXISTS idx_sessions_user    ON sessions(user_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_sessions_user_seen ON sessions(user_id, last_seen_at);
CREATE INDEX IF NOT EXISTS idx_sessions_seen    ON sessions(last_seen_at);
CREATE INDEX IF NOT EXISTS idx_users_active_seen ON users(is_active, last_active_at);
CREATE INDEX IF NOT EXISTS idx_questions_lab ON questions(lab_id, order_index);
CREATE INDEX IF NOT EXISTS idx_progress_user    ON user_progress(user_id);
CREATE INDEX IF NOT EXISTS idx_progress_user_lab ON user_progress(user_id, lab_id);
CREATE INDEX IF NOT EXISTS idx_progress_status_user ON user_progress(status, user_id);
CREATE INDEX IF NOT EXISTS idx_progress_lab_status ON user_progress(lab_id, status);
CREATE INDEX IF NOT EXISTS idx_answers_user_lab ON user_answers(user_id, lab_id);
CREATE INDEX IF NOT EXISTS idx_answers_user_lab_correct ON user_answers(user_id, lab_id, is_correct);
CREATE INDEX IF NOT EXISTS idx_answers_user_correct ON user_answers(user_id, is_correct);
CREATE INDEX IF NOT EXISTS idx_answers_question ON user_answers(question_id);
CREATE INDEX IF NOT EXISTS idx_answers_user_question_submitted ON user_answers(user_id, question_id, submitted_at);
CREATE INDEX IF NOT EXISTS idx_answers_question_submitted ON user_answers(question_id, submitted_at);
CREATE INDEX IF NOT EXISTS idx_alerts_severity  ON soc_alerts(severity);
CREATE INDEX IF NOT EXISTS idx_alerts_category  ON soc_alerts(category);
CREATE INDEX IF NOT EXISTS idx_alerts_status    ON soc_alerts(status);
CREATE INDEX IF NOT EXISTS idx_alert_state_user_alert ON user_alert_state(user_id, alert_id);
CREATE INDEX IF NOT EXISTS idx_login_events_user ON login_events(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_login_events_name ON login_events(username, created_at);

CREATE TABLE IF NOT EXISTS escalations (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  alert_id     TEXT NOT NULL,
  user_id      INTEGER NOT NULL,
  level        TEXT NOT NULL DEFAULT 'L2',
  justification TEXT,
  status       TEXT DEFAULT 'pending',
  created_at   TEXT DEFAULT (datetime('now')),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(alert_id) REFERENCES soc_alerts(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_escalations_alert ON escalations(alert_id);
CREATE INDEX IF NOT EXISTS idx_escalations_user  ON escalations(user_id);

-- ── Incident Response Workflow ────────────────────────────────────
CREATE TABLE IF NOT EXISTS incidents (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  alert_id        TEXT NOT NULL,
  user_id         INTEGER NOT NULL,
  title           TEXT,
  stage           TEXT NOT NULL DEFAULT 'identification',
  containment_at  TEXT,
  eradication_at  TEXT,
  recovery_at     TEXT,
  rca_at          TEXT,
  closed_at       TEXT,
  notes           TEXT DEFAULT '{}',
  created_at      TEXT DEFAULT (datetime('now')),
  updated_at      TEXT DEFAULT (datetime('now')),
  FOREIGN KEY(user_id)  REFERENCES users(id)      ON DELETE CASCADE,
  FOREIGN KEY(alert_id) REFERENCES soc_alerts(id) ON DELETE CASCADE
);
-- Incidents are per-analyst: uniqueness on alert_id alone made the second
-- trainee to save an IR incident for a given alert hit a UNIQUE constraint.
CREATE UNIQUE INDEX IF NOT EXISTS idx_incidents_alert_user ON incidents(alert_id, user_id);
CREATE INDEX IF NOT EXISTS idx_incidents_stage ON incidents(stage);

-- ── Alert Closures (per-analyst triage decisions with IR steps) ──────────────
CREATE TABLE IF NOT EXISTS alert_closures (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  alert_id          TEXT NOT NULL,
  user_id           INTEGER NOT NULL,
  classification    TEXT NOT NULL,           -- 'resolved' | 'false_positive' | legacy 'closed'
  triage_reason     TEXT,                    -- why analyst thinks it's TP
  containment_steps TEXT,                    -- what containment was done
  eradication_steps TEXT,                    -- what eradication was done
  recovery_steps    TEXT,                    -- what recovery was done
  rca_notes         TEXT,                    -- root cause analysis
  fp_reason         TEXT,                    -- justification if FP
  is_correct        INTEGER DEFAULT 0,       -- 1 if classification matches ground truth
  points_awarded    INTEGER DEFAULT 0,
  closed_at         TEXT DEFAULT (datetime('now')),
  FOREIGN KEY(user_id)  REFERENCES users(id)      ON DELETE CASCADE,
  FOREIGN KEY(alert_id) REFERENCES soc_alerts(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_closures_user  ON alert_closures(user_id);
CREATE INDEX IF NOT EXISTS idx_closures_alert ON alert_closures(alert_id);
CREATE INDEX IF NOT EXISTS idx_closures_user_alert_created ON alert_closures(user_id, alert_id, closed_at);
CREATE INDEX IF NOT EXISTS idx_closures_alert_created ON alert_closures(alert_id, closed_at);

-- ── Alert Rubrics (per-alert, per-step scoring rubrics) ──────────
CREATE TABLE IF NOT EXISTS alert_rubrics (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  alert_id    TEXT NOT NULL UNIQUE,
  rubric_json TEXT NOT NULL,           -- full rubric as JSON
  created_at  TEXT DEFAULT (datetime('now')),
  FOREIGN KEY(alert_id) REFERENCES soc_alerts(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_rubrics_alert ON alert_rubrics(alert_id);

-- ── Platform Feedback (trainee product feedback and UX scoring) ─────────────
CREATE TABLE IF NOT EXISTS platform_feedback (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id             INTEGER NOT NULL,
  rating_overall      INTEGER NOT NULL CHECK(rating_overall BETWEEN 1 AND 5),
  rating_labs         INTEGER NOT NULL CHECK(rating_labs BETWEEN 1 AND 5),
  rating_alerts       INTEGER NOT NULL CHECK(rating_alerts BETWEEN 1 AND 5),
  rating_usability    INTEGER NOT NULL CHECK(rating_usability BETWEEN 1 AND 5),
  sentiment           TEXT NOT NULL DEFAULT 'neutral',
  comments            TEXT,
  blockers            TEXT,
  requested_features  TEXT,
  created_at          TEXT DEFAULT (datetime('now')),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_feedback_user    ON platform_feedback(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_feedback_created ON platform_feedback(created_at);

-- ── Deleted Users Archive (for restoring progress if needed) ──────────────────────
CREATE TABLE IF NOT EXISTS deleted_users_archive (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  original_user_id  INTEGER NOT NULL,
  username          TEXT NOT NULL,
  role              TEXT NOT NULL,
  total_score       INTEGER DEFAULT 0,
  labs_completed    INTEGER DEFAULT 0,
  progress_json     TEXT,                    -- Full user_progress snapshot
  answers_json      TEXT,                    -- Full user_answers snapshot
  deleted_at        TEXT DEFAULT (datetime('now')),
  deleted_by        INTEGER,
  restored_at       TEXT,                    -- If restored, when
  restored_to_user_id INTEGER,               -- New user ID if restored
  notes             TEXT                     -- Admin notes on deletion
);

CREATE INDEX IF NOT EXISTS idx_deleted_archive_user ON deleted_users_archive(original_user_id);
CREATE INDEX IF NOT EXISTS idx_deleted_archive_username ON deleted_users_archive(username);

-- Capstone report submissions
CREATE TABLE IF NOT EXISTS capstone_submissions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lab_slug    TEXT    NOT NULL,
  report_text TEXT,
  status      TEXT    NOT NULL DEFAULT 'submitted',  -- submitted | reviewed | passed | failed
  ir_score    INTEGER DEFAULT NULL,
  admin_notes TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, lab_slug)
);

-- Files attached to capstone submissions
CREATE TABLE IF NOT EXISTS capstone_files (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id   INTEGER NOT NULL REFERENCES capstone_submissions(id) ON DELETE CASCADE,
  original_name   TEXT    NOT NULL,
  stored_name     TEXT    NOT NULL UNIQUE,
  mime_type       TEXT    NOT NULL,
  file_size       INTEGER NOT NULL,
  uploaded_at     TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_capstone_user_status_created ON capstone_submissions(user_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_capstone_status_created ON capstone_submissions(status, created_at);
CREATE INDEX IF NOT EXISTS idx_capstone_files_submission ON capstone_files(submission_id, uploaded_at);
