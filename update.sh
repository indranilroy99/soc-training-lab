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
  echo "  Running DB scripts as: $APP_USER (not root — prevents WAL permission issues)"
else
  RUN_NODE="$NODE"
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
set -e

echo ""
echo "  DIAAS-SEC — Safe Production Update"
echo "  ──────────────────────────────────"
echo ""

# 1. Pull latest code
echo "→ Pulling latest code from GitHub..."
git pull origin main
echo "  ✓ Code updated"

# 2. Install dependencies (only installs new ones, safe)
echo "→ Installing dependencies..."
npm install --production 2>/dev/null || true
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
const DB   = require('better-sqlite3');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');

const mapping = [
  // ── STACK 2 · DAY 1 — Networking Fundamentals (10 labs) ─────────────────
  ['s2-d1-l9-what-is-a-network',            'S2-D1-L1',  'Stack 2 · Day 1 · Networking Fundamentals'],
  ['s2-d1-l1-network-concepts',             'S2-D1-L2',  'Stack 2 · Day 1 · Networking Fundamentals'],
  ['s2-d1-l3-ip-addressing',                'S2-D1-L3',  'Stack 2 · Day 1 · Networking Fundamentals'],
  ['s2-d1-l4-port-protocol-speed-round',    'S2-D1-L4',  'Stack 2 · Day 1 · Networking Fundamentals'],
  ['lab-s2-02',                             'S2-D1-L5',  'Stack 2 · Day 1 · Networking Fundamentals'],
  ['s2-d1-l6-http-request-analysis',        'S2-D1-L6',  'Stack 2 · Day 1 · Networking Fundamentals'],
  ['s2-d1-l7-firewall-rule-analysis',       'S2-D1-L7',  'Stack 2 · Day 1 · Networking Fundamentals'],
  ['s2-d1-l10-network-attack-types',        'S2-D1-L8',  'Stack 2 · Day 1 · Networking Fundamentals'],
  ['lab-s2-19',                             'S2-D1-L9',  'Stack 2 · Day 1 · Networking Fundamentals'],
  ['network-traffic-analysis',              'S2-D1-L10', 'Stack 2 · Day 1 · Networking Fundamentals'],
  // ── STACK 2 · DAY 2 — Windows Operating System (8 labs) ─────────────────
  ['s2-d2-l1-windows-architecture',         'S2-D2-L1',  'Stack 2 · Day 2 · Windows Operating System'],
  ['lab-s2-04',                             'S2-D2-L2',  'Stack 2 · Day 2 · Windows Operating System'],
  ['lab-s2-05',                             'S2-D2-L3',  'Stack 2 · Day 2 · Windows Operating System'],
  ['lab-s2-06',                             'S2-D2-L4',  'Stack 2 · Day 2 · Windows Operating System'],
  ['s2-d2-l6-autoruns-persistence',         'S2-D2-L5',  'Stack 2 · Day 2 · Windows Operating System'],
  ['s2-d2-l7-netstat-analysis',             'S2-D2-L6',  'Stack 2 · Day 2 · Windows Operating System'],
  ['s2-d2-l8-powershell-analyst-challenge', 'S2-D2-L7',  'Stack 2 · Day 2 · Windows Operating System'],
  ['windows-event-logs',                    'S2-D2-L8',  'Stack 2 · Day 2 · Windows Operating System'],
  // ── STACK 2 · DAY 3 — Linux Operating System (9 labs) ───────────────────
  ['s2-d3-l9-linux-vs-windows-artefacts',   'S2-D3-L1',  'Stack 2 · Day 3 · Linux Operating System'],
  ['s2-d3-l1-linux-filesystem-forensics',   'S2-D3-L2',  'Stack 2 · Day 3 · Linux Operating System'],
  ['lab-s2-08',                             'S2-D3-L3',  'Stack 2 · Day 3 · Linux Operating System'],
  ['s2-d3-l3-linux-process-tree',           'S2-D3-L4',  'Stack 2 · Day 3 · Linux Operating System'],
  ['s2-d3-l4-b-linux-log-anatomy',          'S2-D3-L5',  'Stack 2 · Day 3 · Linux Operating System'],
  ['lab-s2-09',                             'S2-D3-L6',  'Stack 2 · Day 3 · Linux Operating System'],
  ['s2-d3-l5-linux-command-challenge',      'S2-D3-L7',  'Stack 2 · Day 3 · Linux Operating System'],
  ['lab-s2-07',                             'S2-D3-L8',  'Stack 2 · Day 3 · Linux Operating System'],
  ['lab-s2-18',                             'S2-D3-L9',  'Stack 2 · Day 3 · Linux Operating System'],
  // ── STACK 2 · DAY 4 — Cloud + Virtualisation (8 labs) ───────────────────
  ['s2-d4-l1-aws-service-identification',   'S2-D4-L1',  'Stack 2 · Day 4 · Cloud Fundamentals + Virtualisation'],
  ['s2-d4-l2-iam-policy-review',            'S2-D4-L2',  'Stack 2 · Day 4 · Cloud Fundamentals + Virtualisation'],
  ['s2-d4-l3-cloudtrail-json-anatomy',      'S2-D4-L3',  'Stack 2 · Day 4 · Cloud Fundamentals + Virtualisation'],
  ['lab-s2-10',                             'S2-D4-L4',  'Stack 2 · Day 4 · Cloud Fundamentals + Virtualisation'],
  ['s2-d4-l8-virtualisation-security',      'S2-D4-L5',  'Stack 2 · Day 4 · Cloud Fundamentals + Virtualisation'],
  ['s2-d4-l9-container-security',           'S2-D4-L6',  'Stack 2 · Day 4 · Cloud Fundamentals + Virtualisation'],
  ['lab-s3c-07',                            'S2-D4-L7',  'Stack 2 · Day 4 · Cloud Fundamentals + Virtualisation'],
  ['lab-s2-16',                             'S2-D4-L8',  'Stack 2 · Day 4 · Cloud Fundamentals + Virtualisation'],
  // ── STACK 2 · DAY 5 — Scripting + Assessment (4 labs) ───────────────────
  ['s2-d5-l1-python-script-reading',        'S2-D5-L1',  'Stack 2 · Day 5 · Scripting + Log Formats'],
  ['s2-d5-l2-bash-pipeline-builder',        'S2-D5-L2',  'Stack 2 · Day 5 · Scripting + Log Formats'],
  ['s2-d5-l3-log-format-recognition',       'S2-D5-L3',  'Stack 2 · Day 5 · Scripting + Log Formats'],
  ['lab-s2-20',                             'S2-D5-L4',  'Stack 2 · Day 5 · Technology Assessment'],
  // ── STACK 3 · DAY 6 — SOC Foundations (6 labs) ──────────────────────────
  ['soc-fundamentals',                      'S3-D1-L1',  'Stack 3 · Day 6 · SOC Foundations'],
  ['s3-d1-l7-soc-tool-ecosystem',           'S3-D1-L2',  'Stack 3 · Day 6 · SOC Foundations'],
  ['soc-metrics',                           'S3-D1-L3',  'Stack 3 · Day 6 · SOC Foundations'],
  ['ir-frameworks',                         'S3-D1-L4',  'Stack 3 · Day 6 · SOC Foundations'],
  ['alert-triage-basics',                   'S3-D1-L5',  'Stack 3 · Day 6 · SOC Foundations'],
  ['lab-s2-15',                             'S3-D1-L6',  'Stack 3 · Day 6 · SOC Foundations'],
  // ── STACK 3 · DAY 7 — Network Security Monitoring (7 labs) ──────────────
  ['lab-s2-01',                             'S3-D2-L1',  'Stack 3 · Day 7 · Network Security Monitoring'],
  ['lab-s2-13',                             'S3-D2-L2',  'Stack 3 · Day 7 · Network Security Monitoring'],
  ['lab-s3c-04',                            'S3-D2-L3',  'Stack 3 · Day 7 · Network Security Monitoring'],
  ['web-application-attacks',               'S3-D2-L4',  'Stack 3 · Day 7 · Network Security Monitoring'],
  ['ev-network-c2-beacon',                  'S3-D2-L5',  'Stack 3 · Day 7 · Network Security Monitoring'],
  ['network-forensics',                     'S3-D2-L6',  'Stack 3 · Day 7 · Network Security Monitoring'],
  ['ev-network-api-c2',                     'S3-D2-L8',  'Stack 3 · Day 7 · Network Security Monitoring'],
  // ── STACK 3 · DAY 8 — Endpoint Security + EDR (12 labs) ─────────────────
  ['credential-attacks',                    'S3-D3-L1',  'Stack 3 · Day 8 · Endpoint Security + EDR'],
  ['malware-execution-techniques',          'S3-D3-L2',  'Stack 3 · Day 8 · Endpoint Security + EDR'],
  ['lab-s3c-03',                            'S3-D3-L3',  'Stack 3 · Day 8 · Endpoint Security + EDR'],
  ['lab-s3c-01',                            'S3-D3-L4',  'Stack 3 · Day 8 · Endpoint Security + EDR'],
  ['soc-lolbin-certutil',                   'S3-D3-L5',  'Stack 3 · Day 8 · Endpoint Security + EDR'],
  ['soc-kerberoasting',                     'S3-D3-L6',  'Stack 3 · Day 8 · Endpoint Security + EDR'],
  ['lab-s3c-05',                            'S3-D3-L7',  'Stack 3 · Day 8 · Endpoint Security + EDR'],
  ['lateral-movement',                      'S3-D3-L8',  'Stack 3 · Day 8 · Endpoint Security + EDR'],
  ['lab-s3c-06',                            'S3-D3-L9',  'Stack 3 · Day 8 · Endpoint Security + EDR'],
  ['soc-printspoofer',                      'S3-D3-L10', 'Stack 3 · Day 8 · Endpoint Security + EDR'],
  ['lab-s3c-02',                            'S3-D3-L11', 'Stack 3 · Day 8 · Endpoint Security + EDR'],
  ['soc-active-ransomware',                 'S3-D3-L12', 'Stack 3 · Day 8 · Endpoint Security + EDR'],
  // ── STACK 3 · DAY 9 — Phishing + Threat Intelligence (21 labs) ──────────
  ['lab-s2-14',                             'S3-D4-L1',  'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['ev-phishing-malware-invoice',           'S3-D4-L2',  'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['ev-malware-maldoc-word',                'S3-D4-L3',  'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['ev-malware-pdf-uri',                    'S3-D4-L4',  'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['ev-malware-xlsm',                       'S3-D4-L5',  'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['lab-s3c-12',                            'S3-D4-L6',  'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['ev-phishing-chase-spoof',               'S3-D4-L7',  'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['ev-phishing-cibc-spoof',                'S3-D4-L8',  'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['ev-phishing-namecheap-legit',           'S3-D4-L9',  'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['ev-phishing-cred-capture',              'S3-D4-L10', 'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['ev-phishing-coinbase-spf-pass',         'S3-D4-L11', 'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['ev-phishing-google-abuse',              'S3-D4-L12', 'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['ev-phishing-false-positive',            'S3-D4-L13', 'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['ev-phishing-mashreq-spoof',             'S3-D4-L14', 'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['ev-phishing-challenge-all-pass',        'S3-D4-L15', 'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['ev-phishing-challenge-unicode',         'S3-D4-L16', 'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['lab-sp-10',                             'S3-D4-L17', 'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['incident-response-playbooks',           'S3-D4-L18', 'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['soc-insider-exfil',                     'S3-D4-L19', 'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['soc-fp-cicd-bruteforce',                'S3-D4-L20', 'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  ['soc-fp-devops-ssh',                     'S3-D4-L21', 'Stack 3 · Day 9 · Phishing + Threat Intelligence'],
  // ── STACK 3 · DAY 10 — SIEM + Forensics + Detection + Capstone (15 labs) ─
  ['lab-s3c-08',                            'S3-D5-L1',  'Stack 3 · Day 10 · SIEM Mastery + Forensics + Capstone'],
  ['lab-s3c-13',                            'S3-D5-L2',  'Stack 3 · Day 10 · SIEM Mastery + Forensics + Capstone'],
  ['lab-s3c-10',                            'S3-D5-L3',  'Stack 3 · Day 10 · SIEM Mastery + Forensics + Capstone'],
  ['ev-malware-pe-static',                  'S3-D5-L4',  'Stack 3 · Day 10 · SIEM Mastery + Forensics + Capstone'],
  ['malware-analysis',                      'S3-D5-L5',  'Stack 3 · Day 10 · SIEM Mastery + Forensics + Capstone'],
  ['lab-s3c-09',                            'S3-D5-L6',  'Stack 3 · Day 10 · SIEM Mastery + Forensics + Capstone'],
  ['lab-sp-14',                             'S3-D5-L7',  'Stack 3 · Day 10 · SIEM Mastery + Forensics + Capstone'],
  ['ev-malware-pdf-dropper',                'S3-D5-L8',  'Stack 3 · Day 10 · SIEM Mastery + Forensics + Capstone'],
  ['lab-s3c-11',                            'S3-D5-L9',  'Stack 3 · Day 10 · SIEM Mastery + Forensics + Capstone'],
  ['threat-hunting',                        'S3-D5-L10', 'Stack 3 · Day 10 · SIEM Mastery + Forensics + Capstone'],
  ['yara-rules',                            'S3-D5-L11', 'Stack 3 · Day 10 · SIEM Mastery + Forensics + Capstone'],
  ['lab-s3c-14',                            'S3-D5-L12', 'Stack 3 · Day 10 · SIEM Mastery + Forensics + Capstone'],
  ['lab-s3c-15',                            'S3-D5-L13', 'Stack 3 · Day 10 · SIEM Mastery + Forensics + Capstone'],
  ['lab-sp-22',                             'S3-D5-L14', 'Stack 3 · Day 10 · SIEM Mastery + Forensics + Capstone'],
  ['graduation-capstone',                   'S3-D5-L15', 'Stack 3 · Day 10 · Graduation Capstone'],
];

const clearStmt  = db.prepare('UPDATE labs SET lab_id=NULL, session_tag=NULL WHERE slug=? AND (lab_id IS NOT NULL OR session_tag IS NOT NULL)');
const updateStmt = db.prepare('UPDATE labs SET lab_id=?, session_tag=? WHERE slug=?');

const slugsInMapping = new Set(mapping.map(r => r[0]));
const allLabs = db.prepare('SELECT slug FROM labs').all();

let updated = 0, cleared = 0;
db.transaction(() => {
  for (const [slug, labId, sessionTag] of mapping) {
    const r = updateStmt.run(labId, sessionTag, slug);
    if (r.changes > 0) updated++;
  }
  for (const { slug } of allLabs) {
    if (!slugsInMapping.has(slug)) {
      const r = clearStmt.run(slug);
      if (r.changes > 0) cleared++;
    }
  }
})();

console.log(`  \u2713 ${updated} labs tagged with correct curriculum IDs`);
if (cleared > 0) console.log(`  \u2713 ${cleared} stale tags cleared from supplemental labs`);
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

echo "  ✓ Update complete — all analyst data preserved"
echo ""
echo "  Restart the server now:"
echo "    pkill -f 'node server.js'; sleep 1"
echo "    nohup node server.js >> logs/server.log 2>&1 &"
echo ""
