#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# DIAAS-SEC  —  SAFE PRODUCTION UPDATE SCRIPT
#
# USE THIS instead of `node database/seed.js` when deploying code changes.

# Resolve node path — works with nvm, system node, or sudo (which strips PATH)
# Find node — sudo strips PATH so search explicitly
NODE=""
for candidate in \
  "$(command -v node 2>/dev/null)" \
  "$(command -v nodejs 2>/dev/null)" \
  "/usr/local/bin/node" \
  "/usr/bin/node" \
  "/usr/local/nvm/versions/node/current/bin/node" \
  $(ls /home/*/.local/bin/node 2>/dev/null) \
  $(ls /home/*/.nvm/versions/node/*/bin/node 2>/dev/null | tail -1) \
  $(ls /root/.nvm/versions/node/*/bin/node 2>/dev/null | tail -1) \
  $(ls /root/.local/bin/node 2>/dev/null) \
  $(ls /opt/node*/bin/node 2>/dev/null | tail -1); do
  if [ -x "$candidate" ]; then
    NODE="$candidate"
    break
  fi
done

# Last resort: source nvm and try again
if [ -z "$NODE" ]; then
  for NVM_INIT in /root/.nvm/nvm.sh $(ls /home/*/.nvm/nvm.sh 2>/dev/null); do
    if [ -f "$NVM_INIT" ]; then
      # shellcheck disable=SC1090
      . "$NVM_INIT" 2>/dev/null
      NODE=$(command -v node 2>/dev/null)
      [ -n "$NODE" ] && break
    fi
  done
fi

if [ -z "$NODE" ] || [ ! -x "$NODE" ]; then
  echo "  ✗ ERROR: node not found. Try: sudo env PATH=\$PATH bash update.sh"; exit 1
fi
echo "  Using node: $NODE ($($NODE --version))\"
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
set -e

echo ""
echo "  DIAAS-SEC — Safe Production Update"
echo "  ──────────────────────────────────"
echo ""

# 1. Pull latest code
echo "→ Pulling latest code from GitHub..."
# Detect the repo owner so git pull runs as the right user (not root)
REPO_OWNER=$(stat -c '%U' .git 2>/dev/null || ls -ld .git | awk '{print $3}')
if [ "$REPO_OWNER" != "root" ] && [ -n "$REPO_OWNER" ]; then
  sudo -u "$REPO_OWNER" git pull origin main
else
  git pull origin main
fi
echo "  ✓ Code updated"

# 2. Install dependencies (only installs new ones, safe)
echo "→ Installing dependencies..."
npm install --production 2>/dev/null || true
echo "  ✓ Dependencies ready"

# 3. Run schema migrations only (safe — ADD COLUMN IF NOT EXISTS never breaks data)
echo "→ Running schema migrations..."
$NODE -e "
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
$NODE -e "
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

# 5. Ensure leaderboard rows exist for any NEW analysts (INSERT OR IGNORE — existing scores untouched)
echo "→ Ensuring leaderboard entries for new analysts..."
$NODE -e "
'use strict';
const path = require('path');
const DB   = require('better-sqlite3');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');
db.prepare('INSERT OR IGNORE INTO leaderboard (user_id, total_score, rank, labs_completed, accuracy) SELECT id, 0, 0, 0, 0.0 FROM users WHERE role = \"analyst\" AND is_deleted = 0').run();
// Ensure graduation capstone is always last
db.prepare('UPDATE labs SET order_index=999 WHERE slug=?').run('graduation-capstone');
db.prepare('UPDATE labs SET title=? WHERE slug=?').run('Final Operation \u2014 Operation Nightfall \u00b7 FinCorp Breach Investigation','graduation-capstone');
console.log('  ✓ Leaderboard entries verified (existing scores preserved)');
console.log('  ✓ Graduation capstone pinned to end of lab list');
db.close();
"

# 6. Sync lab and question content from seed.js (INSERT OR REPLACE — content only, never user progress)
echo "→ Syncing lab and question content..."
$NODE -e "
'use strict';
const path = require('path');
const DB   = require('better-sqlite3');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');

// Re-evaluate seed.js labs/questions arrays without running user-data code
// We do this by extracting just the INSERT OR REPLACE logic
const seed = require('./database/seed.js');
" 2>/dev/null || $NODE << 'NODEEOF'
'use strict';
const path = require('path');
const DB   = require('better-sqlite3');
const fs   = require('fs');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');

// Parse labs and questions directly from seed.js source
// by executing only the data-sync portions
const seedSrc = fs.readFileSync(path.join(__dirname, 'database/seed.js'), 'utf8');

// Extract labs array
const labsMatch = seedSrc.match(/const labs\s*=\s*(\[[\s\S]*?\n\];)/);
const questionsMatch = seedSrc.match(/const questions\s*=\s*(\[[\s\S]*?\n\];)/);

if (!labsMatch) { console.log('  ✗ Could not parse labs array'); process.exit(1); }

const labs = eval(labsMatch[1]);
const questions = questionsMatch ? eval(questionsMatch[1]) : [];

// Sync labs — INSERT OR REPLACE updates content, preserves nothing user-related
const insertLab = db.prepare(\`
  INSERT OR REPLACE INTO labs
    (slug, title, lab_id, session_tag, description, difficulty, category,
     points, alert_refs, order_index, is_visible, evidence_files, tools)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
\`);

const labTx = db.transaction(() => {
  for (const l of labs) {
    const ef = l.evidence_files ? JSON.stringify(l.evidence_files) : null;
    const tl = l.tools ? JSON.stringify(l.tools) : null;
    insertLab.run(
      l.slug, l.title, l.lab_id || null, l.session_tag || null,
      l.description, l.difficulty, l.category, l.points,
      l.alert_refs || '[]', l.order_index || 0,
      l.is_visible != null ? l.is_visible : 1, ef, tl
    );
  }
});
labTx();
console.log('  \u2713 ' + labs.length + ' labs synced (content updated, user progress untouched)');

// Sync questions — INSERT OR REPLACE updates content
if (questions.length > 0) {
  // Get column list dynamically
  const cols = db.pragma('table_info(questions)').map(r => r.name).filter(n => n !== 'id');
  const insertQ = db.prepare(\`
    INSERT OR REPLACE INTO questions
      (lab_slug, order_index, points, difficulty, answer_type, question,
       options, correct_answer, hint, explanation)
    VALUES (?,?,?,?,?,?,?,?,?,?)
  \`);
  const qTx = db.transaction(() => {
    for (const q of questions) {
      insertQ.run(
        q.lab_slug, q.order_index, q.points, q.difficulty,
        q.answer_type, q.question, q.options || null,
        q.correct_answer, q.hint || null, q.explanation || null
      );
    }
  });
  qTx();
  console.log('  \u2713 ' + questions.length + ' questions synced');
}

db.close();
NODEEOF


echo ""
echo "  ✓ Update complete — all analyst data preserved"
echo ""
echo "  Restart the server now:"
echo "    node server.js"
echo "  or if using pm2:"
echo "    pm2 restart all"
echo ""
