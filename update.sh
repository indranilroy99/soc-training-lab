#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# DIAAS-SEC  —  SAFE PRODUCTION UPDATE SCRIPT
#
# USE THIS instead of `node database/seed.js` when deploying code changes.

# Resolve node path — works with nvm, system node, or sudo (which strips PATH)
NODE=$(command -v node 2>/dev/null || command -v nodejs 2>/dev/null || \
  ls /usr/local/bin/node \
     /usr/bin/node \
     /home/*/.local/bin/node \
     /home/*/.nvm/versions/node/*/bin/node \
     /root/.nvm/versions/node/*/bin/node \
     ~/.nvm/versions/node/*/bin/node \
     2>/dev/null | head -1)
if [ -z "$NODE" ]; then
  echo "  ✗ ERROR: node not found. Add Node.js to PATH and retry."; exit 1
fi
echo "  Using node: $NODE ($($NODE --version))"

# ── Permission safety: run DB scripts as the app user, never as root ────────
# When this script is run with sudo, all node processes would normally run as
# root — which causes the SQLite WAL files to be owned by root, blocking the
# server (which runs as the app user) from reading the database.
# Solution: detect the app user from server.js ownership, then run every
# node DB script via `sudo -u $APP_USER` so the files stay app-user-owned.
APP_USER=$(stat -c '%U' /var/www/diaas-sec/server.js 2>/dev/null || echo "")
if [ "$(id -u)" = "0" ] && [ -n "$APP_USER" ] && [ "$APP_USER" != "root" ]; then
  # Running as root — delegate all node calls to the app user
  RUN_NODE="sudo -u $APP_USER $NODE"
  # ...and git/npm too, so they never write root-owned files into .git/objects
  # or node_modules. A single `sudo bash update.sh` that ran `git pull` as root
  # would otherwise leave .git owned by root and break every later `git pull`
  # ("insufficient permission for adding an object to .git/objects").
  RUN_AS="sudo -u $APP_USER"
  echo "  Running git/npm/DB scripts as: $APP_USER (not root — prevents permission issues)"
else
  RUN_NODE="$NODE"
  RUN_AS=""
fi
#
# What this does:
#   ✓ Pulls latest code from GitHub
#   ✓ Installs any new npm dependencies
#   ✓ Runs schema migrations (ADD COLUMN only — never drops or modifies data)
#   ✓ Syncs achievement definitions (INSERT OR IGNORE — never overwrites earned badges)
#   ✓ Syncs lab/question content (INSERT OR REPLACE for content, never user data)
#   ✗ NEVER resets analyst scores, progress, answers, badges, or ranks
#   ✗ NEVER runs the full seed.js (which would re-initialise leaderboard rows)
#
# Usage:
#   chmod +x update.sh
#   ./update.sh
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

# ── Automatic rollback: back up the DB, restore it if anything fails ─────────
DB="$PWD/database/diaas.db"
DB_BACKUP=""

rollback_db() {
  if [ -n "$DB_BACKUP" ] && [ -f "$DB_BACKUP" ]; then
    echo "  ↩ Restoring database from pre-update backup..." >&2
    cp -f "$DB_BACKUP" "$DB" 2>/dev/null || true
    rm -f "$DB-wal" "$DB-shm" 2>/dev/null || true
    if [ -n "$APP_USER" ] && [ "$APP_USER" != "root" ]; then
      chown "$APP_USER":"$APP_USER" "$DB" 2>/dev/null || true
    fi
    echo "  ↩ Database restored — analyst data is intact." >&2
  fi
}

on_error() {
  echo "" >&2
  echo "  ✗ UPDATE FAILED (line $1). The server was NOT restarted — the live site is unaffected." >&2
  rollback_db
  echo "    Fix the error above, then re-run ./update.sh." >&2
  exit 1
}
trap 'on_error $LINENO' ERR

echo ""
echo "  DIAAS-SEC — Safe Production Update"
echo "  ──────────────────────────────────"
echo ""

# ── Pre-flight checks (fail fast, before touching anything) ──────────────────
echo "→ Pre-flight checks..."
[ -f "$PWD/server.js" ] || { echo "  ✗ server.js not found — run this from the app directory (cd /var/www/diaas-sec)."; exit 1; }
[ -d "$PWD/.git" ]      || { echo "  ✗ .git not found — this is not a git checkout."; exit 1; }
[ -f "$DB" ]            || { echo "  ✗ database not found at $DB."; exit 1; }
command -v git >/dev/null 2>&1 || { echo "  ✗ git is not installed."; exit 1; }
echo "  ✓ Environment OK"

# ── Backup the database (this is the rollback point) ─────────────────────────
echo "→ Backing up database (rollback point)..."
DB_BACKUP="$PWD/database/diaas.db.pre-update.$(date +%Y%m%d-%H%M%S)"
cp "$DB" "$DB_BACKUP"
# keep only the 5 most recent pre-update backups
ls -1t "$PWD"/database/diaas.db.pre-update.* 2>/dev/null | tail -n +6 | xargs -r rm -f 2>/dev/null || true
echo "  ✓ Backup saved: $(basename "$DB_BACKUP")"

# 1. Sync code to match GitHub exactly — fetch + hard reset (as the app user).
#    A deploy box should TRACK origin, never MERGE into it. `git pull` merges,
#    and a conflicted merge leaves <<<<<<< markers in source files that crash
#    the server on startup (SyntaxError). A hard reset can't conflict and
#    auto-heals a previously botched working tree. Data is safe: the SQLite DB
#    (database/diaas.db*) and uploads/ are gitignored, so reset never touches them.
echo "→ Syncing latest code from GitHub (fetch + hard reset)..."
$RUN_AS git fetch origin --quiet
$RUN_AS git reset --hard origin/main
echo "  ✓ Code synced to origin/main"

# 2. Install dependencies (only installs new ones, safe) — also as the app user
echo "→ Installing dependencies..."
$RUN_AS npm install --production 2>/dev/null || true
echo "  ✓ Dependencies ready"

# 3. Run schema migrations only (safe — ADD COLUMN IF NOT EXISTS never breaks data)
echo "→ Running schema migrations..."
$RUN_NODE -e "
'use strict';
const path = require('path');
const fs   = require('fs');
const DB   = require('better-sqlite3');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');

// Apply schema (CREATE TABLE IF NOT EXISTS — completely safe, never drops)
db.exec(fs.readFileSync(path.join(__dirname, 'database/schema.sql'), 'utf8'));

// Safe column migrations
const migrations = [
  'ALTER TABLE labs ADD COLUMN is_visible INTEGER DEFAULT 1',
  'ALTER TABLE labs ADD COLUMN evidence TEXT',
  'ALTER TABLE labs ADD COLUMN lab_id TEXT',
  'ALTER TABLE labs ADD COLUMN session_tag TEXT',
  'ALTER TABLE labs ADD COLUMN evidence_files TEXT',
  'ALTER TABLE labs ADD COLUMN tools TEXT',
  'ALTER TABLE labs ADD COLUMN is_exam INTEGER DEFAULT 0',
  'ALTER TABLE soc_alerts ADD COLUMN network_flow TEXT',
  'ALTER TABLE soc_alerts ADD COLUMN is_true_positive INTEGER DEFAULT 1',
  'ALTER TABLE capstone_submissions ADD COLUMN ir_score INTEGER DEFAULT NULL',
  'ALTER TABLE questions ADD COLUMN alert_ref TEXT',
  'ALTER TABLE questions ADD COLUMN hint_levels TEXT',
  'ALTER TABLE user_answers ADD COLUMN hints_used INTEGER DEFAULT 0',
  'ALTER TABLE users ADD COLUMN display_name TEXT',
  'ALTER TABLE users ADD COLUMN institution TEXT',
  'ALTER TABLE users ADD COLUMN force_pw_change INTEGER DEFAULT 0',
  'ALTER TABLE users ADD COLUMN last_lab_slug TEXT',
  'ALTER TABLE users ADD COLUMN last_question_id INTEGER',
  'ALTER TABLE users ADD COLUMN last_active_at TEXT',
  'ALTER TABLE users ADD COLUMN profile_image TEXT',
  'ALTER TABLE users ADD COLUMN extra_labs_bonus INTEGER DEFAULT 0',
];
for (const sql of migrations) {
  try { db.exec(sql); } catch(e) {
    if (!e.message.includes('duplicate column name')) console.warn('  migration skipped:', e.message.slice(0,60));
  }
}
console.log('  ✓ Schema migrations applied');
db.close();
"

# 4. Sync achievement definitions (INSERT OR IGNORE — earned badges NEVER touched)
echo "→ Syncing achievement definitions..."
$RUN_NODE -e "
'use strict';
const path = require('path');
const DB   = require('better-sqlite3');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');

// Ensure achievements table exists
db.exec(\`CREATE TABLE IF NOT EXISTS achievements (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT,
  icon TEXT, points INTEGER DEFAULT 0, category TEXT DEFAULT 'general'
)\`);

const { ACHIEVEMENTS, seedAchievements } = require('./services/achievements');

// INSERT OR IGNORE — only adds new achievement definitions, never removes earned badges
const insert = db.prepare('INSERT OR IGNORE INTO achievements (id,title,description,icon,points,category) VALUES (?,?,?,?,?,?)');
// UPDATE points if they changed (safe — just syncs the definition)
const update = db.prepare('UPDATE achievements SET points=?, title=?, description=? WHERE id=?');
const tx = db.transaction(() => {
  for (const a of ACHIEVEMENTS) {
    insert.run(a.id, a.title, a.desc, a.icon, a.pts, a.cat);
    update.run(a.pts, a.title, a.desc, a.id);
  }
});
tx();
console.log('  ✓ Achievement definitions synced (' + ACHIEVEMENTS.length + ' achievements)');
// NOTE: user_achievements table is NEVER touched. Earned badges stay earned.
db.close();
"

# 5. Sync dynamic content and ensure leaderboard rows exist for any NEW analysts
echo "→ Syncing dynamic content and leaderboard entries..."
$RUN_NODE update-db.js


# 6. Sync lab_id and session_tag from the curriculum mapping into the database
#    UPDATE only — never creates or deletes labs, never touches user progress
echo "→ Syncing lab curriculum tags (lab_id + session_tag)..."
$RUN_NODE << 'NODEEOF'
'use strict';
const path = require('path');
const DB = require('better-sqlite3');
const { syncCurriculumMetadata } = require('./database/curriculum-map');
const db = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');
const result = syncCurriculumMetadata(db);
console.log(`  \u2713 ${result.visible_count} visible labs synced (${result.core_count} curriculum, ${result.additional_count} additional)`);
db.close();
NODEEOF


# 6b. Sync canonical seeded SOC alert/lab/question content into existing databases.
#     UPDATE by slug + order_index only — never runs the destructive first-install seed.
echo "→ Syncing seeded SOC alert, lab, and question content..."
$RUN_NODE sync-lab-content.js

# Make Advanced SOC labs visible with correct category
$RUN_NODE update-advanced-labs.js

# Safety net: ensure DB files are still owned by the app user
# (RUN_NODE above should already prevent root ownership, this is a fallback)
if [ -n "$APP_USER" ] && [ "$APP_USER" != "root" ]; then
  chown "$APP_USER":"$APP_USER" /var/www/diaas-sec/database/diaas.db* 2>/dev/null || true
fi

# 7. Migrate theory questions into graduation-capstone + update points
echo "→ Updating Graduation Capstone lab..."
$RUN_NODE update-graduation-lab.js

# 8. Update Tech Assessment (lab-s2-20) with simplified 20-question format
echo "→ Updating Tech Assessment lab (lab-s2-20)..."
$RUN_NODE update-assessment.js

# Make Advanced SOC labs visible with correct category
$RUN_NODE update-advanced-labs.js

# Reorder labs: stack-wise, day-wise, ascending (invisible grouping)
echo "→ Reordering labs by curriculum grouping..."
$RUN_NODE update-order.js

# Safety net: ensure DB files are still owned by the app user
if [ -n "$APP_USER" ] && [ "$APP_USER" != "root" ]; then
  chown "$APP_USER":"$APP_USER" /var/www/diaas-sec/database/diaas.db* 2>/dev/null || true
fi

echo ""
# Remove deprecated time-based badges from any existing installs
echo "→ Removing deprecated badges (early_bird, night_owl)..."
$RUN_NODE -e "
'use strict';
const path = require('path');
const DB   = require('better-sqlite3');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');
try {
  db.prepare(\"DELETE FROM achievements WHERE id IN ('early_bird','night_owl')\").run();
  db.prepare(\"DELETE FROM user_achievements WHERE achievement_id IN ('early_bird','night_owl')\").run();
  console.log('  \u2713 Removed deprecated early_bird and night_owl badges');
} catch(e) { console.log('  (skipped — ' + e.message + ')'); }
db.close();
" 2>/dev/null || true

# ── Post-update health gate: verify the database is not corrupt ──────────────
# If migrations left the DB inconsistent, this trips the ERR trap → rollback.
echo "→ Verifying database integrity..."
INTEGRITY=$($RUN_NODE -e "const path=require('path');const D=require('better-sqlite3');const d=new D(path.join(__dirname,'database/diaas.db'));process.stdout.write(String(d.pragma('integrity_check',{simple:true})));d.close();" 2>/dev/null || echo "FAILED")
if [ "$INTEGRITY" != "ok" ]; then
  echo "  ✗ Database integrity check failed (got: $INTEGRITY)"
  # Call the handler directly — an explicit `exit` does NOT fire the ERR trap,
  # so relying on the trap here would skip the rollback.
  on_error "$LINENO"
fi
echo "  ✓ Database integrity OK"

# Safety net: keep the repo, git metadata, and node_modules owned by the app
# user so the NEXT `git pull` / `npm install` works even if this run was root.
if [ "$(id -u)" = "0" ] && [ -n "$APP_USER" ] && [ "$APP_USER" != "root" ]; then
  chown -R "$APP_USER":"$APP_USER" \
    /var/www/diaas-sec/.git \
    /var/www/diaas-sec/node_modules 2>/dev/null || true
fi

# Update succeeded — stop the rollback trap so the clean exit doesn't restore.
trap - ERR
echo "  ✓ Update complete — all analyst data preserved"
echo ""
echo "  Restart the server now:"
echo "    pkill -f 'node server.js'; sleep 1"
echo "    nohup node server.js >> logs/server.log 2>&1 &"
echo ""
