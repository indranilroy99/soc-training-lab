'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

// ── Database layer ────────────────────────────────────────────────────────
// Single source of truth for the DB connection, all migrations, and indexes.
// Import this module everywhere you need the DB — it is a singleton.

const Database = require('better-sqlite3');
const cfg      = require('./config');

function isDuplicateIndexSchemaError(error) {
  return /malformed database schema .*index .* already exists/i.test(error?.message || '');
}

function isRecoverableCorruptionError(error) {
  return /(database disk image is malformed|malformed database schema|file is not a database|rowid .* out of order|btree|database corruption)/i.test(error?.message || '');
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function removeIfExists(filePath) {
  try {
    if (fs.existsSync(filePath)) fs.rmSync(filePath, { force: true });
  } catch {
    /* best effort cleanup */
  }
}

function archiveDatabaseFiles(dbPath, reason) {
  const backupDir = path.join(path.dirname(dbPath), 'local-backups');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  ensureDir(backupDir);

  for (const suffix of ['', '-wal', '-shm']) {
    const source = `${dbPath}${suffix}`;
    if (!fs.existsSync(source)) continue;
    const archiveName = `${path.basename(dbPath)}.${reason}.${stamp}${suffix}`;
    fs.renameSync(source, path.join(backupDir, archiveName));
  }
}

function verifyRecoveredDatabase(dbPath) {
  const result = spawnSync('sqlite3', [dbPath, 'PRAGMA quick_check;'], { encoding: 'utf8' });
  if (result.error) {
    throw new Error(`Recovered database verification failed: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`Recovered database verification failed: ${result.stderr || result.stdout}`.trim());
  }
  const output = (result.stdout || '').trim();
  if (output !== 'ok') {
    throw new Error(`Recovered database failed quick_check: ${output}`);
  }
}

function recoverCorruptDatabase(dbPath, cause) {
  const dbDir = path.dirname(dbPath);
  const recoveredPath = path.join(dbDir, `${path.basename(dbPath)}.recovered-${Date.now()}`);
  const recoverCmd = `sqlite3 ${shellQuote(dbPath)} '.recover' | sqlite3 ${shellQuote(recoveredPath)}`;

  console.warn(`[db:recover] Recovering SQLite database after startup failure: ${cause.message}`);
  ensureDir(dbDir);
  removeIfExists(recoveredPath);

  const recoverResult = spawnSync('sh', ['-lc', recoverCmd], { encoding: 'utf8' });
  if (recoverResult.error) {
    throw new Error(`Unable to recover SQLite database: ${recoverResult.error.message}`);
  }
  if (recoverResult.status !== 0 || !fs.existsSync(recoveredPath)) {
    throw new Error(`Unable to recover SQLite database: ${(recoverResult.stderr || recoverResult.stdout || 'sqlite3 .recover failed').trim()}`);
  }

  verifyRecoveredDatabase(recoveredPath);
  archiveDatabaseFiles(dbPath, 'corrupt');
  fs.renameSync(recoveredPath, dbPath);
  removeIfExists(`${dbPath}-wal`);
  removeIfExists(`${dbPath}-shm`);
  console.warn(`[db:recover] Recovery complete. Archived corrupt database files and restored ${path.basename(dbPath)}`);
}

function repairDuplicateSchemaIndexes(dbPath, cause) {
  console.warn(`[db:repair] Duplicate index entries detected (${cause.message}); repairing sqlite_master`);
  const sql = `
    PRAGMA writable_schema = ON;
    DELETE FROM sqlite_master
    WHERE type = 'index'
      AND sql IS NOT NULL
      AND tbl_name NOT IN (
        SELECT name
        FROM sqlite_master
        WHERE type IN ('table', 'view')
      );
    DELETE FROM sqlite_master
    WHERE type = 'index'
      AND sql IS NOT NULL
      AND name NOT LIKE 'sqlite_autoindex_%'
      AND name IN (
        SELECT name
        FROM sqlite_master
        WHERE type = 'index'
          AND sql IS NOT NULL
          AND name NOT LIKE 'sqlite_autoindex_%'
        GROUP BY name
        HAVING COUNT(*) > 1
      )
      AND rowid NOT IN (
        SELECT MIN(rowid)
        FROM sqlite_master
        WHERE type = 'index'
          AND sql IS NOT NULL
          AND name NOT LIKE 'sqlite_autoindex_%'
        GROUP BY name
      );
    PRAGMA writable_schema = OFF;
    REINDEX;
    PRAGMA integrity_check;
  `;
  const result = spawnSync('sqlite3', [dbPath, sql], { encoding: 'utf8' });
  if (result.error) {
    throw new Error(`Unable to repair duplicate SQLite indexes: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`Unable to repair duplicate SQLite indexes: ${result.stderr || result.stdout}`);
  }
  const output = (result.stdout || '').trim();
  if (output && output !== 'ok') {
    throw new Error(`Database integrity check failed after schema repair: ${output}`);
  }
  console.warn('[db:repair] Duplicate index definitions removed');
}

function openDatabase() {
  const handle = new Database(cfg.DB_PATH);
  try {
    handle.pragma('quick_check', { simple: true });
  } catch (error) {
    handle.close();
    if (isDuplicateIndexSchemaError(error)) {
      repairDuplicateSchemaIndexes(cfg.DB_PATH, error);
      const repairedHandle = new Database(cfg.DB_PATH);
      const check = repairedHandle.pragma('integrity_check', { simple: true });
      if (check !== 'ok') {
        repairedHandle.close();
        throw new Error(`Database integrity check failed after schema repair: ${check}`);
      }
      return repairedHandle;
    }

    if (!isRecoverableCorruptionError(error)) {
      throw error;
    }

    recoverCorruptDatabase(cfg.DB_PATH, error);
    const recoveredHandle = new Database(cfg.DB_PATH);
    const check = recoveredHandle.pragma('quick_check', { simple: true });
    if (check !== 'ok') {
      recoveredHandle.close();
      throw new Error(`Database quick_check failed after recovery: ${check}`);
    }
    return recoveredHandle;
  }
  return handle;
}

const db = openDatabase();
db.pragma('journal_mode = WAL');    // concurrent readers, fast writes
db.pragma('foreign_keys = ON');     // enforce referential integrity
db.pragma('synchronous = NORMAL');  // safe + fast (WAL makes full sync unnecessary)
db.pragma('cache_size = -32000');   // 32MB page cache — reduces disk I/O under load
db.pragma('temp_store = MEMORY');   // temp tables in RAM
db.pragma('busy_timeout = 5000');   // wait up to 5s if DB is locked (cluster safety)
db.pragma('wal_autocheckpoint = 1000'); // checkpoint every 1000 pages (WAL size control)

// ── Hourly DB backup ──────────────────────────────────────────────────────
// Runs an atomic online backup every hour. Zero impact on active queries.
const BACKUP_PATH = process.env.DB_BACKUP_PATH || path.join(__dirname, 'database', 'diaas.backup.db');
setInterval(() => {
  db.backup(BACKUP_PATH).catch(e => {
    // Non-fatal — log and continue
    console.error('[db:backup] Backup failed:', e.message);
  });
}, 60 * 60 * 1000).unref(); // .unref() so this never prevents process exit

// ── Periodic WAL checkpoint ───────────────────────────────────────────────
// Force a WAL truncate every 10 minutes to keep WAL file small.
setInterval(() => {
  try { db.pragma('wal_checkpoint(TRUNCATE)'); }
  catch { /* non-fatal */ }
}, 10 * 60 * 1000).unref();

// ── Schema migrations (idempotent — safe to run on every startup) ─────────
function runMigrations() {
  const sessionSQL = `ALTER TABLE sessions ADD COLUMN created_at TEXT DEFAULT (datetime('now'))`;
  try { db.prepare(sessionSQL).run(); } catch (e) { /* already exists */ }
  const lastSeenSQL = `ALTER TABLE sessions ADD COLUMN last_seen_at TEXT DEFAULT (datetime('now'))`;
  try { db.prepare(lastSeenSQL).run(); } catch (e) { /* already exists */ }

  // Resume support columns
  try { db.prepare('ALTER TABLE users ADD COLUMN last_lab_slug TEXT').run(); } catch {}
  try { db.prepare('ALTER TABLE users ADD COLUMN last_question_id INTEGER').run(); } catch {}
  try { db.prepare('ALTER TABLE users ADD COLUMN last_active_at TEXT').run(); } catch {}

  // Extended user profile fields
  const profileCols = [
    `ALTER TABLE users ADD COLUMN display_name    TEXT`,
    `ALTER TABLE users ADD COLUMN dob             TEXT`,
    `ALTER TABLE users ADD COLUMN institution     TEXT`,
    `ALTER TABLE users ADD COLUMN bio             TEXT`,
    `ALTER TABLE users ADD COLUMN profile_image   TEXT`,
    `ALTER TABLE users ADD COLUMN force_pw_change INTEGER DEFAULT 1`,
    `ALTER TABLE users ADD COLUMN email           TEXT`,
    `ALTER TABLE users ADD COLUMN extra_labs_bonus INTEGER DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN failed_login_count INTEGER DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN locked_until TEXT`,
    `ALTER TABLE users ADD COLUMN locked_reason TEXT`,
    `ALTER TABLE users ADD COLUMN last_failed_login_at TEXT`,
    `ALTER TABLE users ADD COLUMN active_seconds INTEGER DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN last_activity_tick TEXT`,
  ];
  for (const sql of profileCols) {
    try { db.prepare(sql).run(); } catch { /* already exists */ }
  }

  db.prepare(`CREATE TABLE IF NOT EXISTS login_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    username TEXT NOT NULL,
    event_type TEXT NOT NULL,
    ip TEXT,
    user_agent TEXT,
    details TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL
  )`).run();

  db.prepare(`CREATE TABLE IF NOT EXISTS user_guided_tours (
    user_id INTEGER NOT NULL,
    tour_key TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('completed', 'skipped')),
    completed_at TEXT,
    updated_at TEXT DEFAULT (datetime('now')),
    PRIMARY KEY(user_id, tour_key),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  )`).run();

  // Batch management
  db.prepare(`CREATE TABLE IF NOT EXISTS batch_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reset_by INTEGER NOT NULL,
    reset_at TEXT DEFAULT (datetime('now')),
    note     TEXT,
    users_affected INTEGER DEFAULT 0
  )`).run();

  // Bonus lab tracking
  db.prepare(`CREATE TABLE IF NOT EXISTS bonus_lab_completions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    lab_id  INTEGER NOT NULL,
    bonus_pts INTEGER DEFAULT 0,
    awarded_at TEXT DEFAULT (datetime('now')),
    UNIQUE(user_id, lab_id),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  )`).run();

  const cols = [
    [`ALTER TABLE labs ADD COLUMN is_visible INTEGER DEFAULT 1`,             'labs.is_visible'],
    [`ALTER TABLE labs ADD COLUMN evidence TEXT`,                             'labs.evidence'],
    [`ALTER TABLE labs ADD COLUMN reference TEXT`,                            'labs.reference'],
    [`ALTER TABLE labs ADD COLUMN lab_id TEXT`,                              'labs.lab_id'],
    [`ALTER TABLE labs ADD COLUMN session_tag TEXT`,                         'labs.session_tag'],
    [`ALTER TABLE labs ADD COLUMN evidence_files TEXT`,                       'labs.evidence_files'],
    [`ALTER TABLE labs ADD COLUMN tools TEXT`,                                'labs.tools'],
    [`ALTER TABLE labs ADD COLUMN is_exam INTEGER DEFAULT 0`,                'labs.is_exam'],
    [`ALTER TABLE capstone_submissions ADD COLUMN ir_score INTEGER DEFAULT NULL`, 'capstone_submissions.ir_score'],
    [`CREATE TABLE IF NOT EXISTS capstone_submissions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, lab_slug TEXT NOT NULL, report_text TEXT, status TEXT NOT NULL DEFAULT 'submitted', ir_score INTEGER DEFAULT NULL, admin_notes TEXT, reviewed_by INTEGER, reviewed_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(user_id, lab_slug))`, 'capstone_submissions'],
    [`CREATE TABLE IF NOT EXISTS capstone_files (id INTEGER PRIMARY KEY AUTOINCREMENT, submission_id INTEGER NOT NULL, original_name TEXT NOT NULL, stored_name TEXT NOT NULL UNIQUE, mime_type TEXT NOT NULL, file_size INTEGER NOT NULL, uploaded_at TEXT NOT NULL DEFAULT (datetime('now')))`, 'capstone_files'],
    [`ALTER TABLE questions ADD COLUMN alert_ref TEXT`,                      'questions.alert_ref'],
    [`ALTER TABLE questions ADD COLUMN hint_levels TEXT`,                    'questions.hint_levels'],
    [`ALTER TABLE user_answers ADD COLUMN hints_used INTEGER DEFAULT 0`,     'user_answers.hints_used'],
    [`ALTER TABLE user_answers ADD COLUMN wrong_count INTEGER DEFAULT 0`,    'user_answers.wrong_count'],
    [`ALTER TABLE user_answers ADD COLUMN submitted_answer TEXT`,            'user_answers.submitted_answer'],
    [`ALTER TABLE users ADD COLUMN points INTEGER DEFAULT 0`,                'users.points'],
  ];

  for (const [sql, label] of cols) {
    try { db.prepare(sql).run(); console.log(`[db:migrate] Added ${label}`); }
    catch { /* column already exists — ignore */ }
  }

  // Report ID sequence counter — one row per year, auto-increments
  db.prepare(`
    CREATE TABLE IF NOT EXISTS report_sequences (
      year    INTEGER PRIMARY KEY,
      counter INTEGER NOT NULL DEFAULT 0
    )
  `).run();

  // Tables added after initial schema
  db.prepare(`CREATE TABLE IF NOT EXISTS alert_closures (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    alert_id TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    classification TEXT NOT NULL,
    triage_reason TEXT, containment_steps TEXT, eradication_steps TEXT,
    recovery_steps TEXT, rca_notes TEXT, fp_reason TEXT,
    is_correct INTEGER DEFAULT 0, points_awarded INTEGER DEFAULT 0,
    investigation_score INTEGER DEFAULT 0,
    step_scores TEXT DEFAULT '{}',
    scoring_feedback TEXT DEFAULT '[]',
    closed_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY(user_id)  REFERENCES users(id)     ON DELETE CASCADE,
    FOREIGN KEY(alert_id) REFERENCES soc_alerts(id) ON DELETE CASCADE
  )`).run();

  // Prevent double-scoring: one closure per user per alert
  try {
    db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS uq_closure_user_alert ON alert_closures(user_id, alert_id)`).run();
  } catch { /* index already exists */ }

  const closureCols = [
    [`ALTER TABLE alert_closures ADD COLUMN investigation_score INTEGER DEFAULT 0`],
    [`ALTER TABLE alert_closures ADD COLUMN step_scores TEXT DEFAULT '{}'`],
    [`ALTER TABLE alert_closures ADD COLUMN scoring_feedback TEXT DEFAULT '[]'`],
    [`ALTER TABLE alert_rubrics ADD COLUMN created_at TEXT DEFAULT (datetime('now'))`],
  ];
  for (const [sql] of closureCols) {
    try { db.prepare(sql).run(); } catch { /* already exists */ }
  }

  db.prepare(`CREATE TABLE IF NOT EXISTS user_alert_state (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    alert_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE(user_id, alert_id),
    FOREIGN KEY(user_id)  REFERENCES users(id)     ON DELETE CASCADE,
    FOREIGN KEY(alert_id) REFERENCES soc_alerts(id) ON DELETE CASCADE
  )`).run();

  db.prepare(`CREATE TABLE IF NOT EXISTS incidents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    alert_id TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    title TEXT,
    stage TEXT NOT NULL DEFAULT 'identification',
    containment_at TEXT, eradication_at TEXT, recovery_at TEXT, rca_at TEXT, closed_at TEXT,
    notes TEXT DEFAULT '{}',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY(user_id)  REFERENCES users(id)     ON DELETE CASCADE,
    FOREIGN KEY(alert_id) REFERENCES soc_alerts(id) ON DELETE CASCADE
  )`).run();

  // ── Commercial platform tables ─────────────────────────────────────────
  db.prepare(`CREATE TABLE IF NOT EXISTS achievements (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    description TEXT NOT NULL,
    icon        TEXT NOT NULL,
    points      INTEGER DEFAULT 0,
    category    TEXT DEFAULT 'general'
  )`).run();

  db.prepare(`CREATE TABLE IF NOT EXISTS user_achievements (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id        INTEGER NOT NULL,
    achievement_id TEXT NOT NULL,
    earned_at      TEXT DEFAULT (datetime('now')),
    UNIQUE(user_id, achievement_id),
    FOREIGN KEY(user_id)        REFERENCES users(id)        ON DELETE CASCADE,
    FOREIGN KEY(achievement_id) REFERENCES achievements(id) ON DELETE CASCADE
  )`).run();

  db.prepare(`CREATE TABLE IF NOT EXISTS lab_notes (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL,
    lab_id     INTEGER NOT NULL,
    content    TEXT NOT NULL DEFAULT '',
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE(user_id, lab_id),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(lab_id)  REFERENCES labs(id)  ON DELETE CASCADE
  )`).run();

  db.prepare(`CREATE TABLE IF NOT EXISTS streaks (
    user_id          INTEGER PRIMARY KEY,
    current_streak   INTEGER DEFAULT 0,
    longest_streak   INTEGER DEFAULT 0,
    last_active_date TEXT,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  )`).run();

  db.prepare(`CREATE TABLE IF NOT EXISTS learning_paths (
    id               TEXT PRIMARY KEY,
    title            TEXT NOT NULL,
    description      TEXT NOT NULL,
    icon             TEXT DEFAULT '📚',
    difficulty       TEXT DEFAULT 'intermediate',
    estimated_hours  INTEGER DEFAULT 0,
    tags             TEXT DEFAULT '[]',
    lab_slugs        TEXT NOT NULL DEFAULT '[]',
    order_index      INTEGER DEFAULT 0
  )`).run();

  db.prepare(`CREATE TABLE IF NOT EXISTS platform_feedback (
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
  )`).run();

  db.prepare(`CREATE TABLE IF NOT EXISTS training_windows (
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
  )`).run();

  db.prepare(`CREATE TABLE IF NOT EXISTS training_user_overrides (
    user_id      INTEGER PRIMARY KEY,
    access_until TEXT NOT NULL,
    reason       TEXT,
    created_by   INTEGER,
    created_at   TEXT DEFAULT (datetime('now')),
    FOREIGN KEY(user_id)    REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(created_by) REFERENCES users(id) ON DELETE SET NULL
  )`).run();

  db.prepare(
    `INSERT OR IGNORE INTO training_windows
       (id, name, state, grace_minutes, submissions_locked, leaderboard_frozen)
     VALUES (1, 'Default training window', 'live', 0, 0, 0)`
  ).run();

  try { db.prepare(`ALTER TABLE training_windows ADD COLUMN feedback_open INTEGER NOT NULL DEFAULT 0`).run(); } catch {}
  try { db.prepare(`ALTER TABLE training_windows ADD COLUMN feedback_opened_at TEXT`).run(); } catch {}
  try { db.prepare(`ALTER TABLE training_windows ADD COLUMN feedback_link TEXT`).run(); } catch {}
  try { db.prepare(`ALTER TABLE training_windows ADD COLUMN assessments_open INTEGER NOT NULL DEFAULT 0`).run(); } catch {}
  try { db.prepare(`ALTER TABLE training_windows ADD COLUMN assessments_opened_at TEXT`).run(); } catch {}
  try { db.prepare(`ALTER TABLE training_windows ADD COLUMN results_released INTEGER NOT NULL DEFAULT 0`).run(); } catch {}
  try { db.prepare(`ALTER TABLE training_windows ADD COLUMN results_released_at TEXT`).run(); } catch {}

  db.prepare(`CREATE TABLE IF NOT EXISTS faq_questions (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER NOT NULL,
    topic        TEXT NOT NULL DEFAULT 'General',
    question     TEXT NOT NULL,
    context_page TEXT,
    context_lab  TEXT,
    status       TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','answered','closed')),
    answer       TEXT,
    answered_by  INTEGER,
    answered_at  TEXT,
    created_at   TEXT DEFAULT (datetime('now')),
    FOREIGN KEY(user_id)     REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(answered_by) REFERENCES users(id) ON DELETE SET NULL
  )`).run();
}

// ── Performance indexes (CREATE IF NOT EXISTS — idempotent) ───────────────
function ensureIndexes() {
  const indexes = [
    // sessions: looked up on every authenticated request
    `CREATE INDEX IF NOT EXISTS idx_sessions_token       ON sessions(token)`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_user        ON sessions(user_id, expires_at)`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_user_seen   ON sessions(user_id, last_seen_at)`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_seen        ON sessions(last_seen_at)`,
    `CREATE INDEX IF NOT EXISTS idx_users_active_seen    ON users(is_active, last_active_at)`,
    // user_answers: hot path for progress loading, leaderboard, scoring
    `CREATE INDEX IF NOT EXISTS idx_answers_user_correct ON user_answers(user_id, is_correct)`,
    `CREATE INDEX IF NOT EXISTS idx_answers_user_lab     ON user_answers(user_id, lab_id)`,
    `CREATE INDEX IF NOT EXISTS idx_answers_user_lab_correct ON user_answers(user_id, lab_id, is_correct)`,
    `CREATE INDEX IF NOT EXISTS idx_answers_question     ON user_answers(question_id)`,
    `CREATE INDEX IF NOT EXISTS idx_answers_user_question_submitted ON user_answers(user_id, question_id, submitted_at)`,
    `CREATE INDEX IF NOT EXISTS idx_answers_question_submitted      ON user_answers(question_id, submitted_at)`,
    // user_progress: batch-loaded in labs service
    `CREATE INDEX IF NOT EXISTS idx_progress_user        ON user_progress(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_progress_user_lab    ON user_progress(user_id, lab_id)`,
    `CREATE INDEX IF NOT EXISTS idx_progress_status_user ON user_progress(status, user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_progress_lab_status  ON user_progress(lab_id, status)`,
    // questions: batch-counted in labs service
    `CREATE INDEX IF NOT EXISTS idx_questions_lab        ON questions(lab_id, order_index)`,
    // alert_closures: leaderboard and admin activity
    `CREATE INDEX IF NOT EXISTS idx_closures_user        ON alert_closures(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_closures_correct     ON alert_closures(user_id, is_correct)`,
    `CREATE INDEX IF NOT EXISTS idx_closures_user_alert_created ON alert_closures(user_id, alert_id, closed_at)`,
    `CREATE INDEX IF NOT EXISTS idx_closures_alert_created      ON alert_closures(alert_id, closed_at)`,
    // soc_alerts: filter by severity/category
    `CREATE INDEX IF NOT EXISTS idx_alerts_severity      ON soc_alerts(severity)`,
    `CREATE INDEX IF NOT EXISTS idx_alerts_category      ON soc_alerts(category)`,
    // user_alert_state: per-user alert status lookups
    `CREATE INDEX IF NOT EXISTS idx_alert_state_user     ON user_alert_state(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_alert_state_user_alert ON user_alert_state(user_id, alert_id)`,
    // achievements
    `CREATE INDEX IF NOT EXISTS idx_user_achievements    ON user_achievements(user_id)`,
    // lab notes
    `CREATE INDEX IF NOT EXISTS idx_lab_notes_user       ON lab_notes(user_id)`,
    // streaks
    `CREATE INDEX IF NOT EXISTS idx_streaks_user         ON streaks(user_id)`,
    // login security telemetry
    `CREATE INDEX IF NOT EXISTS idx_login_events_user    ON login_events(user_id, created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_login_events_name    ON login_events(username, created_at)`,
    // platform feedback: instructor dashboard aggregation
    `CREATE INDEX IF NOT EXISTS idx_feedback_user        ON platform_feedback(user_id, created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_feedback_created     ON platform_feedback(created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_training_overrides_until ON training_user_overrides(access_until)`,
    // capstone evidence uploads and review queues
    `CREATE INDEX IF NOT EXISTS idx_capstone_user_status_created ON capstone_submissions(user_id, status, created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_capstone_status_created      ON capstone_submissions(status, created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_capstone_files_submission    ON capstone_files(submission_id, uploaded_at)`,
    `CREATE INDEX IF NOT EXISTS idx_faq_questions_user_created   ON faq_questions(user_id, created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_faq_questions_status_created ON faq_questions(status, created_at)`,
  ];
  for (const sql of indexes) db.prepare(sql).run();
  console.log(`[db:indexes] ${indexes.length} indexes ensured`);
}

// ── Session cleanup (call from server startup) ────────────────────────────
function startSessionCleanup() {
  const cleanup = () => {
    const r = db.prepare(`DELETE FROM sessions WHERE expires_at < datetime('now')`).run();
    if (r.changes > 0) console.log(`[db:cleanup] Removed ${r.changes} expired sessions`);
  };
  cleanup();                        // run once immediately
  return setInterval(cleanup, 3600_000); // then every hour
}

// ── Health check ──────────────────────────────────────────────────────────
// ── Report ID generator ───────────────────────────────────────────────────
// Returns a sequential ID like DRPT20260001. Thread-safe via SQLite serialised writes.
function getNextReportId() {
  const year = new Date().getFullYear();
  // Atomic upsert + increment
  db.prepare(`
    INSERT INTO report_sequences (year, counter) VALUES (?, 1)
    ON CONFLICT(year) DO UPDATE SET counter = counter + 1
  `).run(year);
  const row = db.prepare(`SELECT counter FROM report_sequences WHERE year = ?`).get(year);
  const seq = String(row.counter).padStart(4, '0');
  return `DRPT${year}${seq}`;
}

function healthCheck() {
  try {
    db.prepare(`SELECT 1`).get();
    // DB size and WAL stats for monitoring
    const pageCount = db.pragma('page_count', { simple: true });
    const pageSize  = db.pragma('page_size',  { simple: true });
    const walPages  = db.pragma('wal_checkpoint', { simple: true });
    const dbSizeMB  = ((pageCount * pageSize) / (1024 * 1024)).toFixed(1);
    const tables    = {};
    for (const t of ['users','sessions','user_answers','alert_closures','user_progress','streaks']) {
      try { tables[t] = db.prepare(`SELECT COUNT(*) as c FROM ${t}`).get().c; } catch { tables[t] = -1; }
    }
    return { ok: true, db_size_mb: parseFloat(dbSizeMB), page_count: pageCount, tables };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// Run migrations and index creation only in the primary process.
// Workers must NOT call runMigrations or ensureIndexes — tables are created by the
// primary before workers are forked. Workers calling ensureIndexes causes a race
// where the index is created before the table exists, crashing all workers.
const cluster = require('cluster');
if (!cluster.isWorker) {
  runMigrations();
  try { ensureIndexes(); } catch (e) { console.error('[db:indexes] warning:', e.message); }
  // ── Data integrity fixes (safe, idempotent) ─────────────────────────────
  try {
    db.prepare(`UPDATE labs SET order_index=999 WHERE slug='graduation-capstone' AND order_index != 999`).run();
    db.prepare(`UPDATE labs SET title='Graduation Capstone — Operation Nightfall' WHERE slug='graduation-capstone'`).run();
    db.prepare(`UPDATE labs SET is_exam=1 WHERE slug='lab-s2-20'`).run();
    db.prepare(`UPDATE labs SET is_exam=0, is_visible=0 WHERE slug='soc-theory-exam'`).run();
  } catch {}
}
// Workers share the same SQLite file — all tables and indexes already exist

module.exports = { db, startSessionCleanup, healthCheck, getNextReportId };
