'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const bcrypt = require('bcryptjs');

const DB_FILE = path.join(__dirname, '..', 'database', 'diaas.db');
const BACKUP_FILE = path.join(__dirname, '..', 'database', 'diaas.db.test-backup');

let serverModule;
let server;
let baseUrl;

function resetSeededDb() {
  for (const file of [DB_FILE, `${DB_FILE}-wal`, `${DB_FILE}-shm`]) {
    if (fs.existsSync(file)) fs.rmSync(file, { force: true });
  }
  execFileSync('node', ['database/seed.js'], {
    cwd: path.join(__dirname, '..'),
    stdio: 'ignore'
  });
}

async function api(url, { method = 'GET', token, body, headers = {} } = {}) {
  const finalHeaders = { ...headers };
  if (token) finalHeaders.Authorization = `Bearer ${token}`;
  if (body !== undefined) finalHeaders['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${url}`, {
    method,
    headers: finalHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = text; }
  }
  if (data && data.ok === true && Array.isArray(data.data)) data = data.data;
  return { status: res.status, data };
}

function ensureAnalyst(username) {
  const { db } = require('../db');
  db.prepare(`INSERT INTO users (username, password_hash, role, is_active, force_pw_change)
              VALUES (?,?,?,?,0)
              ON CONFLICT(username) DO UPDATE SET
                password_hash=excluded.password_hash,
                role='analyst',
                is_active=1,
                force_pw_change=0`)
    .run(username, bcrypt.hashSync('Analyst@2024', 10), 'analyst', 1);
  const user = db.prepare('SELECT id FROM users WHERE username=?').get(username);
  db.prepare(`INSERT OR IGNORE INTO leaderboard (user_id, total_score, rank, labs_completed, accuracy)
              VALUES (?,0,0,0,0)`).run(user.id);
}

async function login(username, password) {
  const res = await api('/api/auth/login', {
    method: 'POST',
    body: { username, password }
  });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.ok(res.data.token);
  return res.data.token;
}

test.before(async () => {
  if (fs.existsSync(BACKUP_FILE)) fs.rmSync(BACKUP_FILE, { force: true });
  if (fs.existsSync(DB_FILE)) fs.copyFileSync(DB_FILE, BACKUP_FILE);
  resetSeededDb();
  serverModule = require('../app');
  ensureAnalyst('analyst_01');
  server = await serverModule.startServer(0, '127.0.0.1');
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

test.after(async () => {
  if (serverModule?.stopServer) await serverModule.stopServer();
  if (fs.existsSync(BACKUP_FILE)) {
    fs.copyFileSync(BACKUP_FILE, DB_FILE);
    fs.rmSync(BACKUP_FILE, { force: true });
  }
});

test('labs API exposes mapped lab IDs, session tags, and all 19 curriculum additions', async () => {
  const token = await login('analyst_01', 'Analyst@2024');
  const res = await api('/api/labs', { token });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.ok(Array.isArray(res.data));
  assert.equal(res.data.length, 135, `expected 135 visible labs in the current curriculum, got ${res.data.length}`);

  const mappedExpectations = [
    ['Network Traffic Analysis', 'S2-D1-L7', 'Stack 2 · Day 1 · Networking Fundamentals'],
    ['SOC Fundamentals & Alert Workflow', 'S3-D1-L1', 'Stack 3 · Day 6 · SOC Foundations'],
    ['Alert Triage Fundamentals', 'S3-D1-L4', 'Stack 3 · Day 6 · SOC Foundations'],
    ['Supply Chain Attacks — SolarWinds, 3CX, XZ Utils', 'ADV-33', 'Additional Labs · Real-World CVEs'],
    ['CVE Exploitation in the Wild — MOVEit, Citrix Bleed, PaperCut', 'ADV-34', 'Additional Labs · Real-World CVEs'],
    ['Graduation Capstone — Operation Nightfall', 'S3-D5-L15', 'Stack 3 · Day 10 · Capstone']
  ];

  for (const [title, labId, sessionTag] of mappedExpectations) {
    const lab = res.data.find(l => l.title === title);
    assert.ok(lab, `${title} lab missing`);
    assert.equal(lab.lab_id, labId, `${title} lab_id mismatch`);
    assert.equal(lab.session_tag, sessionTag, `${title} session_tag mismatch`);
  }

  const expectedNewLabs = [
    ['S2-D1-L1', 'Network Concepts — OSI and TCP/IP Layer Classification', 'Network Security'],
    ['S2-D1-L2', 'IP Addressing — Subnet Calculation and NAT Analysis', 'Network Security'],
    ['S2-D1-L3', 'Port and Protocol Speed Round — 20 Ports Every Analyst Must Know', 'Network Security'],
    ['S2-D1-L5', 'HTTP Request Analysis — Methods, Status Codes, Anomaly Detection', 'Network Security'],
    ['S2-D1-L6', 'Firewall Rule Analysis — Permitted vs Blocked Traffic', 'Network Security'],
    ['S2-D2-L1', 'Windows Architecture — Kernel vs Userland Process Classification', 'Windows Security'],
    ['S2-D2-L8', 'Autoruns Persistence — Before and After Snapshot Diff', 'Windows Security'],
    ['S2-D2-L9', 'Netstat Analysis — Identifying the Attacker C2 Session', 'Windows Security'],
    ['S2-D2-L10', 'PowerShell Analyst Challenge — Suspicious Process Identification', 'Windows Security'],
    ['S2-D3-L1', 'Linux Filesystem Forensics — Suspicious /tmp Artefacts', 'Linux Security'],
    ['S2-D3-L3', 'Linux Process Tree — Reverse Shell Detection', 'Linux Security'],
    ['S2-D3-L4', 'Linux Log Anatomy — Multi-Source Field Extraction', 'Linux Security'],
    ['S2-D3-L7', 'Linux Command Challenge — grep, awk, sort, uniq Pipelines', 'Linux Security'],
    ['S2-D4-L1', 'AWS Service Identification — CloudTrail EventSource Mapping', 'Cloud Security'],
    ['S2-D4-L2', 'IAM Policy Review — Over-Privileged Permission Detection', 'Cloud Security'],
    ['S2-D4-L3', 'CloudTrail JSON Anatomy — Field Extraction and Event Analysis', 'Cloud Security'],
    ['S2-D5-L1', 'Python Script Reading — IOC Extraction Script Comprehension', 'Log Analysis'],
    ['S2-D5-L2', 'Bash Pipeline Builder — Analyst Command Construction', 'Log Analysis'],
    ['S2-D5-L3', 'Log Format Recognition — Syslog, JSON, CEF, XML, CSV', 'Log Analysis']
  ];

  for (const [labId, title, category] of expectedNewLabs) {
    const lab = res.data.find(l => l.lab_id === labId);
    assert.ok(lab, `${labId} missing`);
    assert.equal(lab.title, title, `${labId} title mismatch`);
    assert.equal(lab.category, category, `${labId} category mismatch`);
    assert.equal(lab.difficulty, 'beginner', `${labId} difficulty mismatch`);
    assert.equal(lab.points, 100, `${labId} points mismatch`);
  }
});

test('visible labs have complete metadata, questions, alert refs, and evidence files', () => {
  const { db } = require('../db');
  const labs = db.prepare(`SELECT id, slug, title, lab_id, session_tag, alert_refs, evidence_files
    FROM labs
    WHERE is_visible=1 OR is_visible IS NULL
    ORDER BY order_index`).all();

  const missingMetadata = labs
    .filter(l => !String(l.lab_id || '').trim() || !String(l.session_tag || '').trim())
    .map(l => l.slug);
  assert.deepEqual(missingMetadata, [], 'every visible lab should have lab_id and session_tag');

  const labIds = new Map();
  for (const lab of labs) {
    if (!labIds.has(lab.lab_id)) labIds.set(lab.lab_id, []);
    labIds.get(lab.lab_id).push(lab.slug);
  }
  const duplicateIds = [...labIds.entries()].filter(([, slugs]) => slugs.length > 1);
  assert.deepEqual(duplicateIds, [], 'visible lab_id values should be unique');

  const noQuestions = db.prepare(`SELECT l.slug
    FROM labs l
    LEFT JOIN questions q ON q.lab_id = l.id
    WHERE l.is_visible=1 OR l.is_visible IS NULL
    GROUP BY l.id
    HAVING COUNT(q.id)=0
    ORDER BY l.order_index`).all().map(r => r.slug);
  assert.deepEqual(noQuestions, [], 'every visible lab should have at least one scored question');

  const alertIds = new Set(db.prepare('SELECT id FROM soc_alerts').all().map(r => r.id));
  const invalidAlertRefs = [];
  for (const lab of labs) {
    let refs = [];
    try { refs = lab.alert_refs ? JSON.parse(lab.alert_refs) : []; } catch { invalidAlertRefs.push(`${lab.slug}:invalid-json`); }
    for (const ref of refs) {
      if (!alertIds.has(ref)) invalidAlertRefs.push(`${lab.slug}:${ref}`);
    }
  }
  assert.deepEqual(invalidAlertRefs, [], 'all lab alert_refs should point to seeded SOC alerts');

  const evidenceRoot = path.join(__dirname, '..', 'public', 'evidence');
  const missingEvidence = [];
  for (const lab of labs) {
    let files = [];
    try { files = lab.evidence_files ? JSON.parse(lab.evidence_files) : []; } catch { missingEvidence.push(`${lab.slug}:invalid-json`); }
    for (const file of files) {
      if (!file?.filename) continue;
      const candidates = [
        file.type ? path.join(evidenceRoot, file.type, file.filename) : null,
        path.join(evidenceRoot, file.filename),
      ].filter(Boolean);
      if (!candidates.some(candidate => fs.existsSync(candidate))) {
        missingEvidence.push(`${lab.slug}:${file.type || 'unknown'}/${file.filename}`);
      }
    }
  }
  assert.deepEqual(missingEvidence, [], 'all lab evidence_files should exist under public/evidence');
});

test('analyst labs page renders lab ID above title and session tag below badges', async () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  assert.match(html, /class="lab-card-labid"/, 'expected lab id block in lab card');
  assert.match(html, /class="lab-card-session-tag"/, 'expected session tag block in lab card');
  assert.match(html, /\$\{l\.lab_id \? `<span class="lab-card-labid">\$\{escapeHtml\(l\.lab_id\)\}<\/span>` : ''\}/, 'expected lab id renderer inside badges');
  assert.match(html, /\$\{l\.session_tag \? `<div class="lab-card-session-tag">\$\{escapeHtml\(l\.session_tag\)\}<\/div>` : ''\}/, 'expected session tag renderer');
});

test('analyst lab search preserves input and searches session metadata', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  assert.match(html, /_searchDebounce\(val\)\s*\{[\s\S]*Pages\.filterLabSearch\(val\)/, 'expected debounced lab search');
  assert.match(html, /filterLabSearch\(query\)\s*\{[\s\S]*l\.session_tag/, 'expected search to include session tags');
  assert.match(html, /Pages\.renderLabsGrid\('all', true\)/, 'expected filtered render to preserve search input');
  assert.match(html, /renderLabsGrid\(cat, keepSearch = false\)/, 'expected keepSearch argument on grid renderer');
  assert.match(html, /if \(!keepSearch\)\s*\{[\s\S]*searchEl\.value = ''/, 'expected search clear only on category switches');
});

test('analyst dashboard uses live operational panels instead of static training copy', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  assert.match(html, /id="ds-alerts"/, 'expected live alert queue stat');
  assert.match(html, /id="dash-alerts"/, 'expected dashboard alert queue panel');
  assert.match(html, /id="dash-skill-coverage"/, 'expected live skill coverage panel');
  assert.match(html, /loadDashboardAlerts\(\)/, 'expected dashboard alert API loader');
  assert.match(html, /renderDashboardAlerts\(\)/, 'expected dashboard alert renderer');
  assert.doesNotMatch(html, /How Training Works/, 'dashboard should not render static instructional copy');
  assert.doesNotMatch(html, /125 labs/, 'dashboard should not contain stale hardcoded lab counts');
});

test('SOC console filters canonical states and searches analyst evidence fields', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  assert.match(html, /<option value="closed">Closed<\/option>/, 'expected closed status filter');
  assert.match(html, /<option value="false_positive">False Positive<\/option>/, 'expected false positive status filter');
  assert.doesNotMatch(html, /value="resolved"/, 'resolved is not a backend alert status');
  assert.match(html, /a\.dst_ip/, 'expected SOC search to include destination IP');
  assert.match(html, /a\.username/, 'expected SOC search to include username');
  assert.match(html, /a\.process/, 'expected SOC search to include process');
  assert.match(html, /a\.mitre_tactic/, 'expected SOC search to include MITRE tactic');
  assert.match(html, /a\.raw_log/, 'expected SOC search to include raw log content');
  assert.match(html, /encodeURIComponent\(alertId\)/, 'expected alert action routes to encode alert IDs');
});

test('cluster entrypoint seeds reference data before forking workers', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /seedAchievements\(\)/, 'expected clustered startup to seed achievements');
  assert.match(source, /seedLearningPaths\(\)/, 'expected clustered startup to seed learning paths');
  assert.match(source, /if \(cluster\.isPrimary\) \{[\s\S]*seedAchievements\(\)[\s\S]*seedLearningPaths\(\)[\s\S]*for \(let i = 0; i < numWorkers; i\+\+\) cluster\.fork\(\)/, 'expected reference data to seed before worker fork');
});

test('frontend dynamic error and certificate fields are html-escaped', () => {
  const analystHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  const adminHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin', 'index.html'), 'utf8');

  assert.ok(analystHtml.includes("Labs load error: ' + escapeHtml(e.message || 'network error')"), 'analyst lab load error should escape dynamic text');
  assert.ok(adminHtml.includes("${escapeHtml(e.message || 'network error')}"), 'admin performance error should escape dynamic text');
  assert.ok(analystHtml.includes('const safeName = escapeHtml(name ||'), 'certificate name should be escaped');
  assert.ok(analystHtml.includes('<title>DIAAS-SEC Certificate — ${safeName}</title>'), 'certificate title should use escaped name');
  assert.ok(analystHtml.includes('${safeVerdict}</span>'), 'certificate verdict should be escaped');
  assert.ok(analystHtml.includes('${safeDate}</div>'), 'certificate date should be escaped');
  assert.ok(analystHtml.includes('<strong>${safeCredId}</strong>'), 'certificate credential id should be escaped');
});
