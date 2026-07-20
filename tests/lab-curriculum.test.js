'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const bcrypt = require('bcryptjs');
const { syncLabContent } = require('../sync-lab-content');
const { CORE_CURRICULUM, ADDITIONAL_ORDER, ADDITIONAL_SESSION_TAG } = require('../database/curriculum-map');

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

function normalizedOption(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function stripChoiceLabel(value) {
  return String(value || '').trim().replace(/^[a-d](?:\)|\.|:\s+|\s+-\s+|\s+--?\s+)/i, '').trim();
}

function explicitChoiceLetter(value) {
  const text = String(value || '').trim();
  if (/^[a-d]$/i.test(text)) return text.toLowerCase();
  const labelled = text.match(/^([a-d])(?:\)|\.|:\s+|\s+-\s+|\s+--?\s+)/i);
  return labelled ? labelled[1].toLowerCase() : null;
}

function frontendAnswerFor(row) {
  if (row.answer_type !== 'choice' || !row.options) return row.correct_answer;
  let options = [];
  try { options = JSON.parse(row.options); } catch {}
  if (!Array.isArray(options) || options.length === 0) return row.correct_answer;

  const correctLetter = explicitChoiceLetter(row.correct_answer);
  if (correctLetter) {
    const labelled = options.find(opt => explicitChoiceLetter(opt) === correctLetter);
    if (labelled) return labelled;
    const idx = correctLetter.charCodeAt(0) - 97;
    if (options[idx]) return options[idx];
  }

  return options.find(opt => normalizedOption(opt) === normalizedOption(row.correct_answer)) || row.correct_answer;
}

function correctChoiceLetterFor(row) {
  if (row.answer_type !== 'choice' || !row.options) return null;
  let options = [];
  try { options = JSON.parse(row.options); } catch {}
  if (!Array.isArray(options) || options.length === 0) return null;
  const direct = explicitChoiceLetter(row.correct_answer);
  if (direct) return direct.toUpperCase();
  const idx = options.findIndex(opt => normalizedOption(stripChoiceLabel(opt)) === normalizedOption(stripChoiceLabel(row.correct_answer)));
  return idx >= 0 ? String.fromCharCode(65 + idx) : null;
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

test('labs API exposes canonical short curriculum IDs and supplemental lab tags', async () => {
  const token = await login('analyst_01', 'Analyst@2024');
  const res = await api('/api/labs', { token });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.ok(Array.isArray(res.data));
  assert.equal(res.data.length, CORE_CURRICULUM.length + ADDITIONAL_ORDER.length, `expected 141 visible labs in the current curriculum, got ${res.data.length}`);

  const ids = res.data.map(l => l.lab_id);
  assert.equal(new Set(ids).size, ids.length, 'visible lab IDs must be unique');
  for (const lab of res.data) {
    assert.match(lab.lab_id, /^(?:S[23]-D\d+-L\d+|ADD-LAB-\d{3})$/, `${lab.slug} should use a canonical short lab ID`);
    assert.doesNotMatch(String(lab.session_tag || ''), /Stack\s+\d+\s*[·-]\s*Day/i, `${lab.slug} should not expose verbose Stack/Day session titles`);
  }

  const mappedExpectations = [
    ['network-traffic-analysis', 'Network Traffic Analysis', 'S2-D1-L10', 'S2-D1'],
    ['soc-fundamentals', 'SOC Fundamentals & Alert Workflow', 'S3-D1-L1', 'S3-D1'],
    ['alert-triage-basics', 'Alert Triage Fundamentals', 'S3-D1-L5', 'S3-D1'],
    ['supply-chain-attacks', 'Supply Chain Attacks — SolarWinds, 3CX, XZ Utils', 'ADD-LAB-030', ADDITIONAL_SESSION_TAG],
    ['cve-exploitation', 'CVE Exploitation in the Wild — MOVEit, Citrix Bleed, PaperCut', 'ADD-LAB-031', ADDITIONAL_SESSION_TAG],
    ['graduation-capstone', 'Graduation Capstone — Operation Nightfall', 'S3-D5-L15', 'S3-D5']
  ];

  for (const [slug, title, labId, sessionTag] of mappedExpectations) {
    const lab = res.data.find(l => l.slug === slug);
    assert.ok(lab, `${slug} lab missing`);
    assert.equal(lab.title, title, `${slug} title mismatch`);
    assert.equal(lab.lab_id, labId, `${title} lab_id mismatch`);
    assert.equal(lab.session_tag, sessionTag, `${title} session_tag mismatch`);
  }

  for (const [slug, labId, sessionTag] of CORE_CURRICULUM) {
    const lab = res.data.find(l => l.slug === slug);
    assert.ok(lab, `${slug} missing from core curriculum`);
    assert.equal(lab.lab_id, labId, `${slug} lab_id mismatch`);
    assert.equal(lab.session_tag, sessionTag, `${slug} session_tag mismatch`);
  }

  for (const [index, slug] of ADDITIONAL_ORDER.entries()) {
    const lab = res.data.find(l => l.slug === slug);
    assert.ok(lab, `${slug} missing from additional labs`);
    assert.equal(lab.lab_id, `ADD-LAB-${String(index + 1).padStart(3, '0')}`, `${slug} additional lab_id mismatch`);
    assert.equal(lab.session_tag, ADDITIONAL_SESSION_TAG, `${slug} additional session_tag mismatch`);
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

test('assessment labs stay out of My Labs and graduation still unlocks only after all visible Stack 2 and Stack 3 labs are completed', () => {
  const { db } = require('../db');
  const { getPrerequisiteStatus, GRADUATION_LAB_SLUG } = require('../services/graduation');

  const visibleRegularSlugs = db.prepare(`
    SELECT slug
    FROM labs
    WHERE (is_visible=1 OR is_visible IS NULL)
      AND COALESCE(is_exam, 0)=0
    ORDER BY order_index
  `).all().map(row => row.slug);
  assert.equal(
    visibleRegularSlugs.includes(GRADUATION_LAB_SLUG),
    false,
    'graduation capstone should stay out of the regular My Labs grid'
  );

  const assessmentSlugs = db.prepare(`
    SELECT slug
    FROM labs
    WHERE COALESCE(is_exam, 0)=1
    ORDER BY order_index
  `).all().map(row => row.slug);
  assert.deepEqual(assessmentSlugs, ['lab-s2-20', GRADUATION_LAB_SLUG], 'the controlled assessment section should contain the two capstones in schedule order');

  ensureAnalyst('grad_gate_01');
  const learner = db.prepare(`SELECT id FROM users WHERE username=?`).get('grad_gate_01');
  assert.ok(learner?.id, 'expected fresh graduation gating analyst to exist');

  const requiredLabs = db.prepare(`
    SELECT id, slug
    FROM labs
    WHERE (lab_id LIKE 'S2-D%' OR lab_id LIKE 'S3-D%')
      AND COALESCE(is_exam, 0)=0
      AND slug NOT IN ('lab-s2-20', 'graduation-capstone')
      AND (is_visible=1 OR is_visible IS NULL)
      AND slug != ?
    ORDER BY order_index
  `).all(GRADUATION_LAB_SLUG);
  assert.ok(requiredLabs.length > 0, 'expected visible Stack 2 / Stack 3 labs to seed graduation prerequisites');

  const locked = getPrerequisiteStatus(learner.id);
  assert.equal(locked.criteria, 'stack2_stack3_complete');
  assert.equal(locked.unlocked, false, 'fresh analyst should not have graduation access');
  assert.equal(locked.required_count, requiredLabs.length, 'required count should match visible Stack 2 / Stack 3 labs only');
  assert.equal(locked.completed_count, 0, 'fresh analyst should start with zero graduation prerequisites complete');
  assert.equal(locked.missing.length, requiredLabs.length, 'fresh analyst should be missing every required Stack 2 / Stack 3 lab');

  const upsertProgress = db.prepare(`
    INSERT INTO user_progress (user_id, lab_id, status, score, started_at, completed_at)
    VALUES (?, ?, 'completed', 100, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id, lab_id) DO UPDATE SET
      status='completed',
      score=excluded.score,
      completed_at=excluded.completed_at
  `);
  for (const lab of requiredLabs) upsertProgress.run(learner.id, lab.id);

  const unlocked = getPrerequisiteStatus(learner.id);
  assert.equal(unlocked.unlocked, true, 'graduation capstone should unlock after every visible Stack 2 / Stack 3 lab is completed');
  assert.equal(unlocked.completed_count, requiredLabs.length);
  assert.equal(unlocked.missing.length, 0);
});

test('all lab questions expose three unique progressive hints', () => {
  const { db } = require('../db');
  const { getHintPlan } = require('../services/users');
  syncLabContent({ quiet: true });

  const rows = db.prepare(`SELECT l.slug, q.order_index, q.question, q.answer_type, q.options,
      q.correct_answer, q.hint, q.hint_levels, q.alert_ref
    FROM questions q
    JOIN labs l ON l.id=q.lab_id
    WHERE l.is_visible=1 OR l.is_visible IS NULL
    ORDER BY l.order_index, q.order_index`).all();
  assert.ok(rows.length > 700, 'expected the full visible curriculum question set');

  const failures = [];
  for (const row of rows) {
    const label = `${row.slug}#${row.order_index}`;
    const plan = getHintPlan(row);
    if (!Array.isArray(plan) || plan.length !== 3) {
      failures.push(`${label}: expected 3 hints, got ${Array.isArray(plan) ? plan.length : typeof plan}`);
      continue;
    }

    const normalized = plan.map(normalizedOption);
    if (normalized.some(hint => !hint)) failures.push(`${label}: blank hint in ${JSON.stringify(plan)}`);
    if (new Set(normalized).size !== normalized.length) failures.push(`${label}: duplicate hints ${JSON.stringify(plan)}`);

    for (const [idx, hint] of plan.entries()) {
      if (String(hint).trim().length < 30) failures.push(`${label}: hint ${idx + 1} is too short: ${hint}`);
      const answer = normalizedOption(row.correct_answer);
      if (answer.length > 3 && normalizedOption(hint) === answer) {
        failures.push(`${label}: hint ${idx + 1} reveals the exact answer`);
      }
    }
  }

  assert.deepEqual(failures, [], 'every question should have useful, non-duplicated hints');
});

test('all choice questions resolve to one seeded option', () => {
  const { db } = require('../db');
  syncLabContent({ quiet: true });

  const rows = db.prepare(`SELECT l.slug, q.order_index, q.answer_type, q.options, q.correct_answer
    FROM questions q
    JOIN labs l ON l.id=q.lab_id
    WHERE (l.is_visible=1 OR l.is_visible IS NULL) AND q.answer_type='choice'
    ORDER BY l.order_index, q.order_index`).all();
  const unresolved = rows
    .filter(row => !correctChoiceLetterFor(row))
    .map(row => `${row.slug}#${row.order_index}: ${row.correct_answer}`);

  assert.deepEqual(unresolved, [], 'every MCQ correct_answer should match a visible option');
});

test('path-based MCQs do not mistake Windows drive letters for option labels', () => {
  const { db } = require('../db');
  syncLabContent({ quiet: true });

  const row = db.prepare(`SELECT l.slug, q.order_index, q.answer_type, q.options, q.correct_answer
    FROM questions q
    JOIN labs l ON l.id=q.lab_id
    WHERE l.lab_id='ADD-LAB-003' AND q.order_index=2`).get();

  assert.ok(row, 'expected ADD-LAB-003 question 2');
  assert.match(row.correct_answer, /C:\\\\Users\\\\Public\\\\Documents\\\\svch0st\.exe/, 'ransomware parent path should remain the correct answer');
  assert.doesNotMatch(row.correct_answer, /services\.exe/, 'Windows C: drive prefix must not be treated as option C');
  assert.equal(correctChoiceLetterFor(row), 'A', 'rebalanced path answer should resolve to its displayed option');
  assert.equal(frontendAnswerFor(row), row.correct_answer, 'frontend answer should submit the full path option');
});

test('underfilled visible labs are expanded to at least five questions', () => {
  const { db } = require('../db');
  syncLabContent({ quiet: true });

  const reportedSlugs = [
    'soc-kerberoasting',
    'soc-lolbin-certutil',
    'soc-active-ransomware',
    'soc-fp-nessus-scan',
    'soc-proxylogon',
    'soc-fp-cicd-bruteforce',
    'soc-printspoofer',
    'soc-insider-exfil',
    'soc-sunburst',
    'soc-fp-devops-ssh',
  ];
  const rows = db.prepare(`SELECT l.slug, l.lab_id, l.points AS lab_points,
      COUNT(q.id) AS question_count, COALESCE(SUM(q.points), 0) AS question_points
    FROM labs l
    LEFT JOIN questions q ON q.lab_id=l.id
    WHERE l.slug IN (${reportedSlugs.map(() => '?').join(',')})
    GROUP BY l.id
    ORDER BY l.slug`).all(...reportedSlugs);

  assert.equal(rows.length, reportedSlugs.length, 'expected all reported underfilled labs to exist');
  const failures = rows
    .filter(row => row.question_count !== 5 || row.lab_points !== row.question_points)
    .map(row => `${row.slug}: ${row.question_count} questions, lab=${row.lab_points}, questions=${row.question_points}`);
  assert.deepEqual(failures, [], 'reported underfilled labs should have 5 questions and matching lab/question points');

  const underfilledVisibleLabs = db.prepare(`SELECT l.lab_id, l.slug, l.points AS lab_points,
      COUNT(q.id) AS question_count, COALESCE(SUM(q.points), 0) AS question_points
    FROM labs l
    LEFT JOIN questions q ON q.lab_id=l.id
    WHERE l.is_visible=1 OR l.is_visible IS NULL
    GROUP BY l.id
    HAVING question_count BETWEEN 1 AND 4
    ORDER BY l.order_index`).all()
    .map(row => `${row.lab_id || 'NO-ID'} ${row.slug}: ${row.question_count} questions, ${row.question_points}/${row.lab_points} pts`);
  assert.deepEqual(underfilledVisibleLabs, [], 'visible labs should not stop below 5 questions when they carry a lab score');
});

test('visible question-scored labs align displayed points with question totals', () => {
  const { db } = require('../db');
  syncLabContent({ quiet: true });

  const mismatchedLabs = db.prepare(`SELECT l.lab_id, l.slug, l.points AS lab_points,
      COUNT(q.id) AS question_count, COALESCE(SUM(q.points), 0) AS question_points
    FROM labs l
    LEFT JOIN questions q ON q.lab_id=l.id
    WHERE (l.is_visible=1 OR l.is_visible IS NULL)
      AND COALESCE(l.is_exam, 0)=0
    GROUP BY l.id
    HAVING question_count > 0 AND lab_points != question_points
    ORDER BY l.order_index`).all()
    .map(row => `${row.lab_id || 'NO-ID'} ${row.slug}: ${row.question_points}/${row.lab_points} pts`);

  assert.deepEqual(mismatchedLabs, [], 'visible question-scored labs should display the same total as their scored questions');
});

test('production content sync repairs stale question rows for reported labs', () => {
  const { db } = require('../db');
  const lab = db.prepare(`SELECT id FROM labs WHERE slug='lab-s2-05'`).get();
  assert.ok(lab, 'expected lab-s2-05 to exist');

  db.prepare(`DELETE FROM user_alert_state WHERE alert_id='ALT-002'`).run();
  db.prepare(`DELETE FROM alert_closures WHERE alert_id='ALT-002'`).run();
  db.prepare(`DELETE FROM soc_alerts WHERE id='ALT-002'`).run();
  db.prepare(`UPDATE labs SET alert_refs='["ALT-001"]' WHERE slug='soc-fundamentals'`).run();
  db.prepare(`UPDATE questions SET question='BROKEN STALE QUESTION', correct_answer='BROKEN', options=NULL
    WHERE lab_id=? AND order_index=1`).run(lab.id);

  const summary = syncLabContent({ quiet: true });
  assert.ok(summary.alertsInserted >= 1, 'sync should recreate missing seeded SOC alerts');

  const alt002 = db.prepare(`SELECT src_ip, dst_ip, raw_log, network_flow FROM soc_alerts WHERE id='ALT-002'`).get();
  assert.equal(alt002?.src_ip, '203.0.113.101');
  assert.equal(alt002?.dst_ip, '8.8.8.8');
  assert.match(alt002.raw_log, /FinCorp SOC Alert Bundle/);
  assert.match(alt002.raw_log, /DestinationPort: 53/);
  assert.match(alt002.raw_log, /query_type=A/);
  assert.match(alt002.raw_log, /rcode=NOERROR/);
  assert.match(alt002.raw_log, /agX7mK9pLqRsTuVwXyZ2aB3cD4eF5gH6iJ7kL8mN9oP0qR1sT2uV\.cdn-delivery-assets\.net/);
  assert.match(alt002.network_flow, /"parent_domain":"cdn-delivery-assets\.net"/);

  const refs = JSON.parse(db.prepare(`SELECT alert_refs FROM labs WHERE slug='soc-fundamentals'`).get().alert_refs);
  assert.deepEqual(refs, ['ALT-001', 'ALT-002', 'ALT-007']);

  const expectations = [
    ['lab-s2-01', 1, /185\.220\.101\.47/],
    ['soc-fundamentals', 2, /root/],
    ['s2-d1-l6-http-request-analysis', 1, /path traversal .*\/etc\/passwd/i],
    ['lab-s2-05', 1, /SecurityUpdate/],
    ['lab-s2-06', 1, /helpdesk_svc2/],
    ['lab-s2-12', 1, /1102/],
    ['lab-s2-19', 1, /Masscan: 20000 ports\/sec vs Nmap: approximately 320 ports\/sec/],
    ['lab-s3c-08', 1, /\.enc1/],
    ['ransomware-ir', 2, /svch0st\.exe/],
  ];

  for (const [slug, orderIndex, answerPattern] of expectations) {
    const row = db.prepare(`SELECT q.correct_answer
      FROM labs l JOIN questions q ON q.lab_id=l.id
      WHERE l.slug=? AND q.order_index=?`).get(slug, orderIndex);
    assert.match(row?.correct_answer || '', answerPattern, `${slug} q${orderIndex} should be synced from seed content`);
  }
});

test('reported MCQ labs have balanced correct-answer positions after content sync', () => {
  const { db } = require('../db');
  syncLabContent({ quiet: true });
  const reportedSlugs = [
    's2-d1-l7-firewall-rule-analysis',
    's2-d1-l6-http-request-analysis',
    's2-d1-l10-network-attack-types',
    'lab-s2-19',
    's2-d2-l1-windows-architecture',
    's2-d3-l9-linux-vs-windows-artefacts',
    's2-d3-l1-linux-filesystem-forensics',
  ];

  for (const slug of reportedSlugs) {
    const rows = db.prepare(`SELECT q.answer_type, q.options, q.correct_answer
      FROM labs l JOIN questions q ON q.lab_id=l.id
      WHERE l.slug=? AND q.answer_type='choice'
      ORDER BY q.order_index`).all(slug);
    assert.ok(rows.length >= 4, `${slug} should have multiple MCQs to audit`);
    const letters = rows.map(correctChoiceLetterFor).filter(Boolean);
    assert.equal(letters.length, rows.length, `${slug} should expose a resolvable correct option for every MCQ`);
    const counts = letters.reduce((acc, letter) => ({ ...acc, [letter]: (acc[letter] || 0) + 1 }), {});
    const max = Math.max(...Object.values(counts));
    assert.ok(max <= Math.ceil(rows.length / 2), `${slug} correct answers are still too concentrated: ${JSON.stringify(counts)}`);
  }
});

test('S2-D3-L4 exposes reverse shell process context for its first questions', () => {
  const { db } = require('../db');
  syncLabContent({ quiet: true });
  const lab = db.prepare(`SELECT id, reference FROM labs WHERE lab_id='S2-D3-L4'`).get();
  assert.ok(lab, 'expected S2-D3-L4 to exist');
  assert.match(lab.reference || '', /S2-D3-L4-A01/);
  assert.match(lab.reference || '', /python3 -c/);
  assert.match(lab.reference || '', /185\.220\.101\.47/);
  assert.match(lab.reference || '', /4444/);
  assert.match(lab.reference || '', /www-data/);
});

test('evidence-driven labs expose visible reference alert or artifact context', () => {
  const { db } = require('../db');
  syncLabContent({ quiet: true });
  const labs = db.prepare(`SELECT id, slug, lab_id, title, category, description, alert_refs, evidence, reference, evidence_files
    FROM labs
    WHERE is_visible=1 OR is_visible IS NULL
    ORDER BY order_index`).all();
  const questions = db.prepare(`SELECT lab_id, question, hint, explanation, alert_ref FROM questions ORDER BY order_index`).all();
  const questionsByLab = new Map();
  for (const row of questions) {
    if (!questionsByLab.has(row.lab_id)) questionsByLab.set(row.lab_id, []);
    questionsByLab.get(row.lab_id).push(row);
  }
  const hasVisibleContext = value => {
    if (!value || String(value).trim() === '' || String(value).trim() === '[]') return false;
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.length > 0 : !!parsed;
    } catch {
      return true;
    }
  };
  const evidenceCue = /log|alert|event|sysmon|auth\.log|nginx|apache|process|command|header|email|eml|artifact|artefact|pcap|json|cloudtrail|windows|linux|host|ip address|source ip|destination|file|registry|powershell|bash|ssh|cron|sudo|auditd|netstat|packet|uri|user-agent|ioc|hash|mitre|severity/i;
  const exemptPureKnowledge = /what is yara|port and protocol speed round|ip addressing/i;
  const missingContext = labs.filter(lab => {
    const qs = questionsByLab.get(lab.id) || [];
    const text = [lab.title, lab.category, lab.description, ...qs.flatMap(q => [q.question, q.hint, q.explanation, q.alert_ref])].filter(Boolean).join('\n');
    const needsContext = evidenceCue.test(text) && !exemptPureKnowledge.test(`${lab.title} ${lab.description}`);
    const hasContext = hasVisibleContext(lab.alert_refs) || hasVisibleContext(lab.evidence) || hasVisibleContext(lab.reference) || hasVisibleContext(lab.evidence_files);
    return qs.length > 0 && needsContext && !hasContext;
  }).map(lab => `${lab.lab_id || 'NO-ID'} ${lab.slug}`);

  assert.deepEqual(missingContext, [], 'evidence-driven labs should expose visible alert, artifact, evidence, or reference material');

  const fixedReferenceSlugs = [
    's2-d1-l6-http-request-analysis',
    's2-d1-l7-firewall-rule-analysis',
    's2-d3-l9-linux-vs-windows-artefacts',
    's2-d3-l1-linux-filesystem-forensics',
    's2-d3-l4-b-linux-log-anatomy',
    's2-d3-l5-linux-command-challenge',
    's2-d4-l1-aws-service-identification',
    's2-d5-l1-python-script-reading',
    's2-d5-l3-log-format-recognition',
  ];
  for (const slug of fixedReferenceSlugs) {
    const row = db.prepare('SELECT reference FROM labs WHERE slug=?').get(slug);
    assert.ok(String(row?.reference || '').length > 120, `${slug} should have visible reference material`);
  }
});

test('Capstone 1 tech assessment exposes inline snippets for reading questions', () => {
  const { db } = require('../db');
  syncLabContent({ quiet: true });

  const lab = db.prepare(`SELECT id, slug, title, alert_refs, evidence, points
    FROM labs
    WHERE slug='lab-s2-20'`).get();

  assert.ok(lab, 'Capstone 1 tech assessment should exist');
  assert.equal(lab.alert_refs, '[]', 'tech assessment should use inline snippets, not hidden alert references');
  assert.equal(lab.points, 100, 'tech assessment should total 100 points');
  for (const snippet of ['SNIPPET 1', 'SNIPPET 2', 'SNIPPET 3', 'SNIPPET 4']) {
    assert.match(lab.evidence || '', new RegExp(snippet), `${snippet} should be present in lab evidence`);
  }
  assert.match(lab.evidence || '', /PACKET CAPTURE/);
  assert.match(lab.evidence || '', /WINDOWS SECURITY EVENT/);
  assert.match(lab.evidence || '', /LINUX AUTH\.LOG/);
  assert.match(lab.evidence || '', /AWS CLOUDTRAIL RECORD/);

  const questions = db.prepare(`SELECT order_index, points, question, answer_type, options, correct_answer
    FROM questions
    WHERE lab_id=?
    ORDER BY order_index`).all(lab.id);
  assert.equal(questions.length, 20, 'tech assessment should expose the full 20-question structure');
  assert.equal(questions.reduce((sum, row) => sum + row.points, 0), 100, 'question score division should match the 100-point assessment');
  for (const index of [3, 4, 5]) assert.match(questions[index - 1].question, /Snippet 1/);
  for (const index of [9, 10]) assert.match(questions[index - 1].question, /Snippet 2/);
  for (const index of [14, 15]) assert.match(questions[index - 1].question, /Snippet 3/);
  for (const index of [18, 19, 20]) assert.match(questions[index - 1].question, /Snippet 4/);
  assert.equal(frontendAnswerFor(questions[4]), questions[4].correct_answer, 'Snippet 1 MCQ should submit a visible option');
});

test('reported labs accept their seeded correct answers through the scoring API', async () => {
  const { db } = require('../db');
  const { submitLimiter } = require('../middleware/rateLimit');
  syncLabContent({ quiet: true });
  ensureAnalyst('analyst_reported');
  const token = await login('analyst_reported', 'Analyst@2024');
  const userId = db.prepare(`SELECT id FROM users WHERE username='analyst_reported'`).get().id;
  const targets = new Map([
    ['lab-s2-01', [2, 3, 4, 5]],
    ['soc-fundamentals', [4, 5, 8]],
    ['s2-d1-l6-http-request-analysis', [1, 2, 3, 4, 5]],
    ['lab-s2-05', [2, 3, 4, 5]],
    ['lab-s2-06', [2, 3, 4, 5]],
    ['lab-s2-12', [3, 4, 5]],
    ['lab-s2-19', [1]],
    ['lab-s3c-08', [1, 2, 3, 4, 5]],
    ['ransomware-ir', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  ]);

  db.prepare(`DELETE FROM user_answers WHERE user_id=?`).run(userId);
  db.prepare(`DELETE FROM user_progress WHERE user_id=?`).run(userId);

  for (const [slug, orderIndexes] of targets) {
    const rows = db.prepare(`SELECT l.slug, q.id AS question_id, q.order_index, q.answer_type, q.options, q.correct_answer
      FROM labs l
      JOIN questions q ON q.lab_id=l.id
      WHERE l.slug=?
      ORDER BY q.order_index`).all(slug);
    const targetedRows = rows.filter(row => orderIndexes.includes(row.order_index));
    assert.equal(targetedRows.length, orderIndexes.length, `${slug} should have the reported question orders`);

    for (const row of targetedRows) {
      const answer = frontendAnswerFor(row);
      submitLimiter.clear();
      const res = await api(`/api/labs/${slug}/submit`, {
        method: 'POST',
        token,
        body: { question_id: row.question_id, answer }
      });
      assert.equal(res.status, 200, JSON.stringify(res.data));
      assert.equal(res.data.correct, true, `${slug} q${row.order_index} should score with frontend answer ${answer}`);
    }
  }
});

test('analyst labs page renders compact lab IDs without verbose session labels', async () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  const seedSource = fs.readFileSync(path.join(__dirname, '..', 'database', 'seed.js'), 'utf8');
  assert.match(html, /class="lab-card-labid"/, 'expected lab id block in lab card');
  assert.doesNotMatch(html, /class="lab-card-session-tag"/, 'lab cards should not display verbose session tags');
  assert.match(html, /\$\{l\.lab_id \? `<span class="lab-card-labid">\$\{escapeHtml\(l\.lab_id\)\}<\/span>` : ''\}/, 'expected lab id renderer inside badges');
  assert.doesNotMatch(html, /\$\{l\.session_tag \? `<div class="lab-card-session-tag">/, 'expected session tag renderer to be removed');
  assert.doesNotMatch(seedSource, /Stack\s+\d+\s*[·-]\s*Day/i, 'seed source should not carry stale verbose Stack/Day session labels');
});

test('analyst lab search preserves input and searches rich metadata', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  assert.match(html, /_searchDebounce\(val\)\s*\{[\s\S]*Pages\.filterLabSearch\(val\)/, 'expected debounced lab search');
  assert.match(html, /type="search" placeholder="Search labs, tags, evidence, alerts…"/, 'expected advanced search input');
  assert.match(html, /recordMatchesSearch\(q, \[[\s\S]*l\.session_tag[\s\S]*l\.tools[\s\S]*evidence[\s\S]*alertRefs/, 'expected search to include tags, tools, evidence files, and alert references');
  assert.match(html, /Pages\.renderLabsGrid\('all', true\)/, 'expected filtered render to preserve search input');
  assert.match(html, /renderLabsGrid\(cat, keepSearch = false\)/, 'expected keepSearch argument on grid renderer');
  assert.match(html, /if \(!keepSearch\)\s*\{[\s\S]*searchEl\.value = ''/, 'expected search clear only on category switches');
});

test('analyst dashboard uses live learning panels instead of static or SOC-first copy', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  assert.match(html, /id="ds-alerts-triaged"/, 'expected live triage training stat');
  assert.match(html, /id="dash-recommended"/, 'expected live recommended-labs panel');
  assert.match(html, /id="dash-completed"/, 'expected completed-labs panel on the training dashboard');
  assert.match(html, /id="dash-triage-list"/, 'expected recent triage history to appear on the dashboard');
  assert.match(html, /renderDashboardTriageHistory\(\)/, 'expected dashboard triage history renderer');
  assert.doesNotMatch(html, /id="prof-triage-list"/, 'triage history should not remain buried on the profile page');
  assert.match(html, /<span class="dash-panel-title">In Progress<\/span>/, 'expected dashboard work panel to be named In Progress');
  assert.match(html, /loadDashboardAlerts\(\)/, 'expected dashboard alert API loader');
  assert.match(html, /renderDashboardAlerts\(\)/, 'expected dashboard alert renderer');
  assert.match(html, /\/api\/me\/closures/, 'dashboard triage stat should use authenticated closure records');
  assert.match(html, /dashboardClosures/, 'dashboard should track analyst-specific triage completions');
  assert.match(html, /renderDashboardRecommendations\s*\(/, 'expected recommendation renderer');
  assert.doesNotMatch(html, /Priority Alert Queue/, 'home dashboard should not be a SOC queue');
  assert.doesNotMatch(html, /id="dash-alerts"/, 'home dashboard should not render the alert queue panel');
  assert.doesNotMatch(html, /Learning Matrix/, 'home dashboard should not render the old learning matrix panel');
  assert.doesNotMatch(html, /id="dash-skill-radar"/, 'home dashboard should not render the old radar matrix');
  assert.doesNotMatch(html, /Active Work/, 'home dashboard should use In Progress language');
  assert.doesNotMatch(html, /How Training Works/, 'dashboard should not render static instructional copy');
  assert.doesNotMatch(html, /125 labs/, 'dashboard should not contain stale hardcoded lab counts');
  assert.doesNotMatch(html, /SOC Dashboard/, 'visible navigation should use Alerts naming');
  assert.match(html, /<span class="nav-label">Alerts<\/span>/, 'alert workspace should be named Alerts');
  assert.match(html, /id="bc-cur">Learning Console<\/span>/, 'topbar should use stable app context instead of duplicating page titles');
});

test('analyst dashboard KPI cards expose drill-down panels backed by live data', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  assert.match(html, /const KpiDetails = \{/, 'expected KPI detail controller');
  for (const type of ['score', 'completed', 'in-progress', 'alerts', 'accuracy']) {
    assert.match(html, new RegExp(`KpiDetails\\.open\\('${type}'\\)`), `expected ${type} KPI card to open detail panel`);
  }
  assert.match(html, /aria-label="Open score activity details"/, 'score KPI should be keyboard/screen-reader addressable');
  assert.match(html, /role="dialog" aria-modal="true"/, 'KPI details should render as a modal dialog');
  assert.match(html, /document\.addEventListener\('keydown', this\._escHandler\)/, 'KPI dialog should support Escape close');
  assert.match(html, /App\.loadMe\(\)/, 'KPI panel should refetch authenticated profile data');
  assert.match(html, /App\.loadLabs\(\)/, 'KPI panel should refetch lab progress data');
  assert.match(html, /App\.loadDashboardAlerts\(\)/, 'KPI panel should refetch triage data');
  assert.match(html, /API\.get\('\/api\/achievements'\)/, 'KPI panel should include achievement bonus context');
  assert.match(html, /Score Activity/, 'score drill-down should be present');
  assert.match(html, /Completed Labs/, 'completed labs drill-down should be present');
  assert.match(html, /In-Progress Labs/, 'in-progress labs drill-down should be present');
  assert.match(html, /Triaged Alerts/, 'triaged alerts drill-down should be present');
  assert.match(html, /Accuracy Breakdown/, 'accuracy drill-down should be present');
  assert.match(html, /Detailed incorrect-answer review is limited to review-safe submissions/, 'accuracy panel should avoid exposing answer keys');
  assert.match(html, /\.kpi-detail-overlay \{[\s\S]*overflow-y: auto/, 'KPI overlay should scroll safely on short viewports');
  assert.match(html, /\.kpi-detail-panel \{[\s\S]*max-height: calc\(100svh - 36px\)[\s\S]*min-height: 0[\s\S]*overflow: hidden/, 'KPI panel should stay within the viewport');
  assert.match(html, /\.kpi-detail-body \{[\s\S]*flex: 1 1 auto[\s\S]*min-height: 0[\s\S]*overflow-y: auto[\s\S]*overflow-x: hidden/, 'KPI detail body should be the scrollable region for large result sets');
  assert.match(html, /\.kpi-row-points \{[\s\S]*max-width: 14ch[\s\S]*white-space: normal[\s\S]*overflow-wrap: anywhere/, 'large KPI point values should wrap inside their row');
  assert.match(html, /class="kpi-detail-actions"/, 'KPI dialog header actions should wrap independently from the title');
  assert.match(html, /class="kpi-row-main"/, 'KPI rows should keep text content in a shrinkable column');
});

test('achievement collection and unlock modal stay responsive', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  assert.match(html, /\.ach-grid \{[\s\S]*repeat\(auto-fit, minmax\(min\(100%, 250px\), 1fr\)\)/, 'achievement grid should use fluid tracks that fill available width');
  assert.match(html, /\.ach-grid \{[\s\S]*justify-content: stretch/, 'achievement grid should stretch tracks instead of pinning cards left');
  assert.match(html, /\.ach-card \{[\s\S]*max-width: none/, 'achievement cards should not retain a narrow fixed max-width');
  assert.match(html, /#ach-unlock-overlay \{[\s\S]*padding: clamp\(16px, 4vw, 40px\)/, 'unlock overlay should preserve viewport padding');
  assert.match(html, /#ach-unlock-modal \{[\s\S]*max-height: calc\(100svh - 32px\)/, 'unlock modal should fit small viewport heights');
  assert.match(html, /#ach-unlock-badge-wrap svg,[\s\S]*#ach-unlock-badge-wrap img \{[\s\S]*object-fit: contain/, 'unlock badge art should scale inside its frame');
  assert.match(html, /@media \(max-height: 560px\)/, 'unlock modal should have a compact height mode');
});

test('analyst evidence downloads use the authenticated artifact route', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  const routes = fs.readFileSync(path.join(__dirname, '..', 'routes', 'index.js'), 'utf8');
  assert.match(html, /function evidenceDownloadUrl\(type, filename\)/, 'analyst shell should centralize evidence download URLs');
  assert.match(html, /\/api\/artifacts\/\$\{encodeURIComponent\(type \|\| ''\)\}\/\$\{encodeURIComponent\(filename \|\| ''\)\}\/download/, 'download helper should use the API artifact route');
  assert.doesNotMatch(html, /href="\/evidence\/|`\/evidence\/\$\{|href='\/evidence\//, 'analyst shell should not link evidence files directly');
  assert.match(routes, /serveEvidenceDownload/, 'router should expose a controlled evidence download handler');
  assert.match(routes, /X-Content-Type-Options': 'nosniff'/, 'artifact downloads should prevent MIME sniffing');
  assert.match(routes, /Content-Security-Policy': 'sandbox'/, 'artifact downloads should use a sandbox CSP');
});

test('analyst lab view renders inline evidence snippets before questions', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  assert.match(html, /renderEvidenceText\(lab\)/, 'lab view should render inline lab.evidence text');
  assert.match(html, /parseEvidenceSnippets\(evidenceText\)/, 'frontend should parse named snippet blocks');
  assert.match(html, /Assessment Evidence/, 'inline evidence panel should have a visible heading');
  assert.match(html, /Snippet \$\{escapeHtml\(block\.number\)\}/, 'snippet labels should render as searchable text');
  assert.match(html, /Use these snippets for the reading questions/, 'panel should explain how reading questions map to snippets');
});

test('admin overview resolves every loading panel independently', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin', 'index.html'), 'utf8');
  assert.match(html, /const safeGet = endpoint => API\.get\(endpoint\)[\s\S]*catch\(error => \(\{ ok: false, error \}\)\)/, 'overview should wrap each API call');
  assert.match(html, /renderOverviewAttention\(usersRes\.ok/, 'overview should render needs-attention panel even on partial data');
  assert.match(html, /renderOverviewActivity\(usersRes\.ok/, 'overview should render activity panel even on partial data');
  assert.match(html, /renderOverviewContentHealth\(labRes\.ok/, 'overview should render content health panel');
  assert.match(html, /_overviewError\('overview-labs'/, 'overview lab progress should resolve to an error state instead of spinning');
  assert.match(html, /_overviewError\('overview-alert-ops'/, 'overview grading queue should resolve to an error state instead of spinning');
  assert.match(html, /id="st-in-labs"/, 'overview active-in-labs metric should be populated by loadOverview');
  assert.match(html, /id="st-idle"/, 'overview idle metric should be populated by loadOverview');
  assert.match(html, /id="st-risk"/, 'overview at-risk metric should be populated by loadOverview');
  assert.match(html, /id="st-pending"/, 'overview pending metric should be populated by loadOverview');
});

test('frontend shell enforces the DIAAS brand palette and collapsible navigation', () => {
  const files = [
    path.join(__dirname, '..', 'public', 'analyst', 'index.html'),
    path.join(__dirname, '..', 'public', 'admin', 'index.html'),
    path.join(__dirname, '..', 'public', 'login.html'),
    path.join(__dirname, '..', 'public', 'css', 'components.css')
  ];
  const allowedHex = new Set([
    '#FF8C00', '#254482', '#FFFFFF', '#000000', '#F2F2F2', '#808080',
    '#38BDF8', '#14B8A6', '#22C55E', '#FBBF24', '#F43F5E', '#A855F7', '#475569',
    '#030507', '#05080D', '#06101F', '#E5EDF7', '#F59E0B', '#010307', '#0F3F75', '#1F5FA8'
  ]);
  const allowedRgb = new Set([
    '255,140,0', '37,68,130', '255,255,255', '0,0,0', '242,242,242', '128,128,128',
    '56,189,248', '20,184,166', '34,197,94', '251,191,36', '244,63,94', '168,85,247', '71,85,105',
    '1,3,7', '3,5,7', '5,8,13', '6,16,31', '15,63,117', '31,95,168', '47,125,246',
    '148,163,184', '229,237,247', '245,158,11'
  ]);

  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '..'), file);
    for (const match of source.matchAll(/#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\b/g)) {
      assert.ok(allowedHex.has(match[0].toUpperCase()), `${rel} uses non-brand color ${match[0]}`);
    }
    for (const match of source.matchAll(/rgba?\(([^)]*)\)/gi)) {
      const rgb = match[1].split(',').slice(0, 3).map(v => String(Number.parseInt(v.trim(), 10))).join(',');
      assert.ok(allowedRgb.has(rgb), `${rel} uses non-brand rgb value ${match[0]}`);
    }
    assert.doesNotMatch(source, /\b(?:color|background|fill|stroke):\s*(?:white|black|red|green|blue|yellow|orange|purple)\b/i, `${rel} should use palette tokens instead of named colors`);
    assert.doesNotMatch(source, /\b(?:fill|stroke)="(?:white|black|red|green|blue|yellow|orange|purple)"/i, `${rel} SVGs should use explicit palette values`);
    assert.doesNotMatch(source, /letter-spacing:\s*-/i, `${rel} should not use negative letter spacing`);
  }

  const analystHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  const adminHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin', 'index.html'), 'utf8');
  const loginHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'login.html'), 'utf8');
  const officialLogoPng = fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'diaas-logo-official.png'));
  const darkLogoPng = fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'diaas-logo-dark-transparent.png'));
  assert.match(analystHtml, /class="brand-wordmark"/, 'analyst sidebar should use the Diaas Sec wordmark');
  assert.match(adminHtml, /class="brand-wordmark"/, 'admin sidebar should use the Diaas Sec wordmark');
  assert.match(loginHtml, /class="official-logo-chip"/, 'login should use the official Diaas logo treatment');
  assert.match(analystHtml + adminHtml + loginHtml, /\/assets\/diaas-logo-official\.png/, 'light frontends should render the exact supplied Diaas logo PNG asset');
  assert.match(analystHtml + adminHtml + loginHtml, /\/assets\/diaas-logo-dark-transparent\.png/, 'dark frontends should render the transparent dark-compatible Diaas logo asset');
  assert.equal(officialLogoPng.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'official Diaas logo should be a PNG');
  assert.equal(darkLogoPng.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'dark Diaas logo should be a PNG');
  assert.equal(officialLogoPng.readUInt32BE(16), 200, 'official Diaas logo should keep the supplied 200px width');
  assert.equal(officialLogoPng.readUInt32BE(20), 109, 'official Diaas logo should keep the supplied 109px height');
  assert.equal(darkLogoPng.readUInt32BE(16), 297, 'dark Diaas logo should be cropped to the supplied visible width');
  assert.equal(darkLogoPng.readUInt32BE(20), 121, 'dark Diaas logo should be cropped to the supplied visible height');
  assert.match(loginHtml, /\.official-logo-chip \{[\s\S]*background: transparent[\s\S]*border: 0[\s\S]*box-shadow: none/, 'login logo should render transparent, not as a white sticker');
  assert.match(analystHtml + adminHtml, /\.brand-wordmark \{[\s\S]*background: transparent[\s\S]*border: 0[\s\S]*box-shadow: none/, 'dashboard logos should render transparent, not inside a plate');
  assert.match(loginHtml, /Need help signing in\? Contact your administrator\./, 'login support copy should be short and professional');
  assert.doesNotMatch(loginHtml, /Platform Online|Secure Training Environment/, 'login should not render the old platform status line');
  assert.match(analystHtml + adminHtml + loginHtml, /IBM\+Plex\+Sans/, 'frontends should load the professional IBM Plex Sans font');
  assert.match(analystHtml + adminHtml + loginHtml, /IBM\+Plex\+Mono/, 'frontends should load the professional IBM Plex Mono font');
  assert.doesNotMatch(analystHtml + adminHtml + loginHtml, /\/assets\/diaas-logo\.png/, 'frontends should not render the old white logo sticker asset');
  assert.doesNotMatch(analystHtml + adminHtml + loginHtml, /\/assets\/diaas-logo-(?:dark|light)\.svg/, 'frontends should not render recreated SVG logo approximations');
  assert.doesNotMatch(analystHtml + adminHtml + loginHtml, /class="(?:diaas-word|brand-sec|sec-word)"/, 'frontends should not rebuild the logo from text spans');
  assert.match(analystHtml + adminHtml + loginHtml, /\/favicon\.png/, 'frontends should use the official favicon asset');
  assert.doesNotMatch(analystHtml + adminHtml + loginHtml, /brand-ascii-mark|login-brand-ascii-mark/, 'ASCII marks should not render');
  assert.doesNotMatch(analystHtml + adminHtml + loginHtml, /class="(?:login-)?brand-mark"/, 'old boxed logo mark should not render');
  assert.doesNotMatch(analystHtml + adminHtml, /Training Report|ReportCard|api\/admin\/report/, 'training report UI should be removed');
  assert.match(analystHtml, /id="sidebar-toggle"/, 'analyst shell should expose sidebar toggle');
  assert.match(analystHtml, /diaas_sidebar_collapsed/, 'analyst sidebar collapsed state should persist');
  assert.match(analystHtml, /id="theme-toggle"/, 'analyst shell should expose a light/dark theme toggle');
  assert.match(analystHtml, /diaas_theme/, 'analyst theme preference should persist');
  assert.match(analystHtml, /data-theme/, 'analyst shell should theme via document data attribute');
  assert.match(analystHtml, /toggleTheme/, 'analyst shell should wire the theme toggle action');
  assert.match(analystHtml, /id="profile-earned-badges"/, 'profile should render earned badge artwork in the main profile column');
  assert.doesNotMatch(analystHtml, /id="profile-badge-strip"/, 'profile should not render the old cramped left-column badge strip');
  assert.match(analystHtml, /id="profile-submissions-list"/, 'profile should expose required submission tracking');
  assert.match(analystHtml, /Weekly Uploads/, 'profile should keep weekly uploads in the analyst profile');
  assert.match(analystHtml, /renderProfileSubmissions/, 'profile should load submission slots dynamically');
  assert.match(analystHtml, /\/api\/me\/submissions/, 'profile should use the authenticated submission slot API');
  assert.match(analystHtml, /Instructor-controlled exam access for the two capstones\./, 'capstones should move to the dedicated assessments section');
  assert.match(analystHtml, /Capstone 1 and the final assessment appear here only when your instructor opens the scheduled exam window\./, 'assessment empty state should explain the controlled capstone window');
  assert.match(analystHtml, /Questions complete — submission still needed/, 'assessment flow should explain that the required submission still controls completion');
  assert.match(analystHtml, /Submit Final Assessment/, 'graduation capstone should expose the final assessment submission action');
  assert.match(analystHtml, /Results will be shared later by your instructor\./, 'assessment completion should suppress immediate result disclosure');
  assert.match(analystHtml, /data-page="results"/, 'analyst sidebar should expose the dedicated Results destination');
  assert.match(analystHtml, /Pages\.renderResultsPage\(\)/, 'analyst shell should render a dedicated released-results page');
  assert.match(analystHtml, /\/api\/me\/results/, 'analyst results page should load gated released result data');
  assert.match(adminHtml, /Required Submissions/, 'admin analyst profile should track required submissions');
  assert.match(adminHtml, /Not Submitted/, 'admin analyst profile should show missing submission slots');
  assert.match(adminHtml, /id="reports-submissions-wrap"/, 'admin reports should expose cohort-wide submission tracking');
  assert.match(adminHtml, /\/api\/admin\/capstone-submissions/, 'admin reports should load the aggregate submission matrix');
  assert.match(adminHtml, /openAnalystSubmissions/, 'admin reports should jump directly to analyst submission review');
  assert.doesNotMatch(adminHtml, /<span class="nav-label">My Profile<\/span>/, 'admin sidebar should not duplicate the Settings destination');
  assert.match(adminHtml, /\.settings-card-wrap \{[\s\S]*grid-template-columns: minmax\(0, 1fr\) minmax\(300px, 380px\)/, 'admin settings should use a desktop grid instead of a narrow left column');
  assert.doesNotMatch(adminHtml, /\.settings-card-wrap \{[^}]*max-width: min\(520px, 100%\)/, 'admin settings should not be capped to a cramped 520px column');
  assert.match(analystHtml, /<h1 class="page-title">FAQ<\/h1>/, 'help and feedback should be renamed to FAQ');
  assert.match(analystHtml, /Send To Instructor/, 'FAQ should let analysts send a question to the instructor');
  assert.match(analystHtml, /\/api\/faq\/questions/, 'FAQ question form should submit to the backend');
  assert.match(analystHtml, /Copy Draft Instead/, 'FAQ should keep the offline copy-draft fallback');
  assert.match(analystHtml, /My Profile → Weekly Uploads/, 'FAQ should explain where weekly uploads live');
  assert.match(adminHtml, /<h1 class="page-title">FAQ<\/h1>/, 'admin help should also be renamed to FAQ');
  assert.match(adminHtml, /external feedback link/, 'admin FAQ should explain that trainee feedback is collected outside the app');
  assert.match(adminHtml, /Capstone evidence is submitted inside each capstone exam page itself/, 'admin FAQ should explain that capstone submissions stay inside the assessment flow');
  assert.match(adminHtml, /Pages\.trainingWindowAction\('release_results'\)/, 'admin training controls should let instructors release final results later');
  assert.match(adminHtml, /Pages\.trainingWindowAction\('hide_results'\)/, 'admin training controls should let instructors hide released results again if needed');
  assert.match(adminHtml, /id="tw-results-state"/, 'admin settings should show a dedicated released-results status tile');
  assert.doesNotMatch(analystHtml, /<div class="feedback-panel"/, 'help should not show the old always-available feedback form');
  assert.match(analystHtml, /\.lab-evidence-pre \{[\s\S]*background: rgba\(5, 8, 13, 0\.92\)[\s\S]*color: var\(--text\)[\s\S]*text-shadow: none/, 'assessment evidence snippets should render with explicit high-contrast text on a dedicated dark surface');
  assert.match(loginHtml, /id="smoke-canvas"/, 'login should render the live smoke canvas');
  assert.match(loginHtml, /initSmokeBackground/, 'login should initialize the live smoke background');
  assert.match(loginHtml, /fragmentSmokeySource/, 'login smoke background should use a shader-style smoke renderer');
  assert.match(loginHtml, /vec3 cloudNavy = vec3\(0\.035, 0\.145, 0\.294\)/, 'login smoke should use a deep DIAAS navy cloud base');
  assert.match(loginHtml, /vec3 brandNavy = vec3\(0\.090, 0\.180, 0\.340\)/, 'login smoke should use a darker DIAAS navy brand color');
  assert.match(loginHtml, /emberBand \* 0\.025/, 'login smoke should keep orange as a tiny brand accent only');
  assert.match(loginHtml, /startCanvasSmokeFallback/, 'login smoke background should provide a Firefox-safe canvas fallback');
  assert.match(loginHtml, /canvas\.getContext\('2d'/, 'login smoke fallback should use 2D canvas when WebGL is unavailable');
  assert.match(loginHtml, /rgba\(37,68,130,0\.32\)/, 'login fallback smoke should use restrained brand navy clouds');
  assert.match(loginHtml, /rgba\(255,140,0,0\.024\)/, 'login fallback smoke should keep orange subtle');
  assert.match(loginHtml, /experimental-webgl/, 'login smoke should try the legacy WebGL context for Firefox compatibility');
  assert.match(loginHtml, /Welcome back/, 'login hero copy should use premium sentence-case heading');
  assert.match(loginHtml, /Sign in to continue/, 'login hero copy should match the glass reference subheading');
  assert.match(loginHtml, /\.tagline \{[\s\S]*font-size: clamp\(19px, 1\.3vw, 21px\)[\s\S]*font-weight: 500[\s\S]*color: rgba\(229,237,247,0\.86\)/, 'login heading should stay quiet and not compete with the Diaas logo');
  assert.match(loginHtml, /\.login-card \{[\s\S]*background: rgba\(5,8,13,0\.42\)[\s\S]*backdrop-filter: blur\(12px\) saturate\(1\.28\)/, 'login card should use a darker uniform translucent glass surface');
  assert.match(loginHtml, /\.login-card::before \{[\s\S]*content: none[\s\S]*display: none/, 'login card should not render uneven internal highlight overlays');
  assert.match(loginHtml, /\.login-card \{[\s\S]*max-height: calc\(100svh - 76px\)[\s\S]*overflow-y: auto/, 'login card should stay scroll-safe on smaller laptop screens');
  assert.match(loginHtml, /\.login-wrap \{[\s\S]*max-width: clamp\(420px, 31vw, 460px\)/, 'login card should auto-size between laptop and large desktop widths');
  assert.match(loginHtml, /\.form-input \{[\s\S]*height: 48px[\s\S]*background: rgba\(0,0,0,0\.64\)[\s\S]*border: 1px solid rgba\(242,242,242,0\.18\)[\s\S]*border-radius: 12px/, 'login inputs should use proper dark rounded field boxes');
  assert.match(loginHtml, /class="field-icon"/, 'login fields should include compact line icons like the glass reference');
  assert.match(loginHtml, /class="btn-arrow"[\s\S]*&rarr;/, 'login button should include the reference-style arrow cue');
  assert.match(loginHtml, /@media \(max-height: 820px\)[\s\S]*\.form-input \{[\s\S]*height: 46px/, 'login form controls should compact on short laptop viewports without shrinking the card too far');
  assert.doesNotMatch(loginHtml, /Google|Sign Up|Forgot Password|OR CONTINUE WITH/i, 'login should not render alternate auth or signup options');
  assert.doesNotMatch(analystHtml, /confirmResetLab|_examReset|↺ Reset|Reset all your answers for this lab/, 'analyst shell should not expose self-reset controls in the scored environment');
  assert.match(analystHtml, /badgePalettes/, 'achievement badges should use the approved badge-art palette');
  assert.match(analystHtml, /categoryThemeMap/, 'achievement badges should use category theme data');
  assert.match(analystHtml, /rarityThemeMap/, 'achievement badges should use rarity theme data');
  assert.match(analystHtml, /function BadgeGlyph/, 'achievement badges should render named glyph art');
  assert.match(analystHtml, /function BadgeMedal/, 'achievement badges should render reusable medal art');
  assert.match(analystHtml, /function AchievementCard/, 'achievement badges should render reusable achievement cards');
  assert.match(analystHtml, /badgeMotif/, 'achievement badges should render unique deterministic motifs');
  assert.match(analystHtml, /achievementBadgeSvg/, 'achievement page should render collectible SVG badge art');
  assert.match(analystHtml, /\.ach-card\.locked/, 'locked badges should have a designed locked state');
  assert.match(analystHtml, /ach-progress/, 'locked badges should show progress toward unlocks');
  assert.match(analystHtml, /badge-float/, 'earned achievement badges should have a subtle motion treatment');
  assert.doesNotMatch(analystHtml + adminHtml, /rankIcons/, 'leaderboards should render scalable numeric ranks');
  assert.doesNotMatch(analystHtml + adminHtml, /🥇|🥈|🥉/, 'leaderboards should not use medal emoji ranks');
  assert.match(analystHtml, /function formatRankLabel\(row\)[\s\S]*is_tied \? ' tied'/, 'analyst shell should render tied ranks explicitly');
  assert.match(adminHtml, /function formatRankLabel\(row\)[\s\S]*is_tied \? ' tied'/, 'admin shell should render tied ranks explicitly');
  assert.doesNotMatch(analystHtml + adminHtml, /rank > 0 \? '#' \+ .*? : '–'/, 'rank labels should use the tie-aware formatter');
  assert.doesNotMatch(analystHtml, /repeating-linear-gradient\(90deg/, 'dashboard background should not use grid lines');
  assert.match(analystHtml, /dashboard-stat\[data-tone="alert"\] \{ --dash-accent: var\(--blue\); \}/, 'dashboard alert stat should use the blue dashboard accent');
  assert.match(analystHtml, /dashboard-stat\[data-tone="accuracy"\] \{ --dash-accent: var\(--blue\); \}/, 'dashboard accuracy stat should use the blue dashboard accent');
  assert.match(adminHtml, /id="sidebar-toggle"/, 'admin shell should expose sidebar toggle');
  assert.match(adminHtml, /diaas_admin_sidebar_collapsed/, 'admin sidebar collapsed state should persist');
  assert.doesNotMatch(adminHtml, /admin-cyan|var\(--cyan\)|#38BDF8|56,189,248/, 'admin console should not use bright cyan/turquoise accents');
  assert.match(adminHtml, /\.page-kicker \{\s*color: var\(--admin-accent\);/, 'admin page eyebrow labels should use the shared brand accent');
  assert.match(adminHtml, /\.mini-card-link \{ color: var\(--admin-accent\);/, 'admin action links should use the shared brand accent');
  assert.match(analystHtml, /\.alerts-table td \{[\s\S]*color: var\(--muted\)/, 'alert rows should remain readable on dark backgrounds');

  const indexRoutes = fs.readFileSync(path.join(__dirname, '..', 'routes', 'index.js'), 'utf8');
  const adminRoutes = fs.readFileSync(path.join(__dirname, '..', 'routes', 'admin.js'), 'utf8');
  assert.doesNotMatch(indexRoutes + adminRoutes, /api\/admin\/report|getReportCard/, 'admin report API should not be exposed');
});

test('v3.0.3 follow-up UI fixes are encoded in admin analyst and login shells', () => {
  const adminHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin', 'index.html'), 'utf8');
  const analystHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  const loginHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'login.html'), 'utf8');
  const profileActionGridCardCss = analystHtml.match(/\.profile-action-grid \.card \{(?<css>[\s\S]*?)\n\}/)?.groups?.css || '';

  assert.match(adminHtml, /renderManualReviewSignals/, 'grading page should have a dedicated manual review renderer');
  assert.match(adminHtml, /No manual review signals yet\./, 'manual review panel should expose an empty state');
  assert.match(adminHtml, /Unable to load manual review signals\./, 'manual review panel should expose an error state');
  assert.match(adminHtml, /Loading review signals/, 'manual review panel should reset loading before refresh');
  assert.match(adminHtml, /safeGet\('\/api\/admin\/alerts\/activity'\)/, 'grading alert activity fetch should be partial-safe');
  assert.match(adminHtml, /password-settings-card/, 'admin password card should use the unclipped password layout');
  assert.match(analystHtml, /password-settings-card/, 'analyst password card should use the unclipped password layout');
  assert.match(analystHtml, /\.profile-layout \{[\s\S]*align-items: start;[\s\S]*min-height: 0;/, 'analyst profile should not stretch account cards into large empty panels');
  assert.match(analystHtml, /class="profile-side-column"[\s\S]*class="card profile-password-card password-settings-card"[\s\S]*id="profile-progress-card"/, 'analyst password card should live in the profile side rail before progress details');
  assert.doesNotMatch(profileActionGridCardCss, /height:\s*100%/, 'profile cards should not force large blank card height');
  assert.match(analystHtml, /max-height:calc\(100svh - 32px\)/, 'forced password modal should be viewport constrained and scrollable');

  for (const label of ['Artifacts', 'Troubleshooting', 'Best Practices']) {
    assert.match(analystHtml, new RegExp(`<span class="card-title">${label}</span>`), `help page should include ${label}`);
  }
  assert.match(analystHtml, /What file types might I see in artefacts\?/, 'help page should explain artifact file types');
  assert.match(analystHtml, /How do I avoid guessing answers\?/, 'help page should include evidence-first answering guidance');
  assert.match(analystHtml, /How do bonus XP and rank work\?/, 'help page should explain achievements and rank');

  assert.match(loginHtml, /linear-gradient\(135deg, #000000 0%, #010307 48%, #000000 100%\)/, 'login background should keep the darker DIAAS black-navy base gradient');
  assert.match(loginHtml, /\.btn-login \{[\s\S]*background: #254482[\s\S]*border: 1px solid rgba\(255,140,0,0\.24\)/, 'login sign-in button should use a solid DIAAS navy surface with a controlled orange accent');
  assert.doesNotMatch(loginHtml, /\.btn-login \{[\s\S]*linear-gradient\(100deg/, 'login sign-in button should not use a multi-color gradient');
  assert.doesNotMatch(loginHtml, /linear-gradient\(135deg,#000000 0%,#254482 42%,#000000 100%\)/, 'login should not use the old bright blue page background');
});

test('admin CSV import and gradebook export controls cover QA reporting formats', () => {
  const adminHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin', 'index.html'), 'utf8');

  assert.match(adminHtml, /id="scores-export-format"/, 'gradebook should expose export format selection');
  for (const format of ['Excel report', 'PDF / Print report', 'Word report', 'CSV data', 'JSON data']) {
    assert.match(adminHtml, new RegExp(format.replace(/[/.]/g, '\\$&')), `gradebook should offer ${format}`);
  }
  for (const fn of ['exportSelected', 'exportExcel', 'exportPDF', 'exportWord', 'exportCSV', 'exportJSON']) {
    assert.match(adminHtml, new RegExp(`${fn}\\(`), `gradebook should implement ${fn}`);
  }
  for (const field of ['Evaluation Notes', 'Recommended Action', 'IR Report Status', 'Curriculum Labs %', 'Alert Triage %']) {
    assert.match(adminHtml, new RegExp(field.replace('%', '\\%')), `gradebook exports should include ${field}`);
  }

  assert.match(adminHtml, /_parseCSVText\(text\)/, 'analyst import should parse full CSV text, not single lines only');
  assert.match(adminHtml, /CSV has an unterminated quoted field/, 'analyst import should report malformed quoted CSV');
  assert.doesNotMatch(adminHtml, /text\.trim\(\)\.split\(\/\\r\?\\n\//, 'analyst import should not split CSV rows before parsing quoted fields');
});

test('guided tours start once per account and remain replayable', () => {
  const analystHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  const adminHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin', 'index.html'), 'utf8');
  const loginHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'login.html'), 'utf8');

  assert.match(analystHtml, /completionFlag:\s*'analystTourCompleted'/, 'analyst tour should store the analyst completion flag');
  assert.match(adminHtml, /completionFlag:\s*'adminTourCompleted'/, 'admin tour should store the admin completion flag');
  assert.match(analystHtml, /tourKey:\s*'analyst-onboarding-v1'/, 'analyst shell should declare its account-level tour key');
  assert.match(adminHtml, /tourKey:\s*'admin-onboarding-v1'/, 'admin shell should declare its account-level tour key');
  assert.match(analystHtml + adminHtml, /diaassec_tour_completed_\$\{role\}_\$\{userId\}/, 'tour storage key should be user-specific and role-specific');
  assert.match(analystHtml, /App\.meData\?\.id \|\| user\.id \|\| user\.username/, 'analyst tour should prefer a stable user id when available');
  assert.match(adminHtml, /user\.id \|\| user\.username \|\| user\.email/, 'admin tour should scope fallback storage to the current admin');
  assert.match(analystHtml + adminHtml, /API\.get\('\/api\/me\/tour'\)/, 'tour startup should check account-level completion');
  assert.match(analystHtml + adminHtml, /API\.put\('\/api\/me\/tour', \{ status \}\)/, 'tour completion should be stored server-side');
  assert.match(analystHtml + adminHtml, /this\.active \|\| this\._checked \|\| this\._checking \|\| this\._timer/, 'tour startup should guard against duplicate calls');
  assert.match(analystHtml, /GuidedTour\.maybeStart\(\)/, 'analyst shell should evaluate the first-login tour');
  assert.match(adminHtml, /GuidedTour\.maybeStart\(\)/, 'admin shell should evaluate the first-login tour');
  assert.match(analystHtml + adminHtml, /markCompleted\('skipped'\)/, 'Skip should persist a skipped state before closing the tour');
  assert.match(analystHtml + adminHtml, /markCompleted\('completed'\)/, 'Finish should persist completion before closing the tour');
  assert.match(analystHtml + adminHtml, /e\.key === 'Escape'[\s\S]*this\.skip\(\)/, 'Escape should close the tour through the same persisted skip path');
  assert.match(analystHtml + adminHtml, /e\.key === 'ArrowRight'/, 'tour should support forward keyboard navigation');
  assert.match(analystHtml, /Welcome to Your Learning Console/, 'analyst tour should include a clear welcome step');
  assert.match(analystHtml, /Profile, Uploads, and Account/, 'analyst tour should explain profile and submissions');
  assert.match(adminHtml, /Welcome to the Admin Console/, 'admin tour should include a clear command-center welcome');
  assert.match(adminHtml, /Assessment Review/, 'admin tour should include assessment guidance');
  assert.match(analystHtml + adminHtml, /Replay guided tour/, 'FAQ or Profile should expose a manual replay control');
  assert.match(analystHtml + adminHtml, /starts automatically only for a new/, 'the opening step should explain first-login behavior');
  assert.match(analystHtml + adminHtml, /guided-tour-progress/, 'tour should expose visual progress');
  assert.match(analystHtml + adminHtml, /guided-tour-popover/, 'tour should render a styled popover');
  assert.doesNotMatch(loginHtml, /GuidedTour|guided-tour/, 'guided tour should not touch the login page');
});

test('Alerts workspace filters canonical states and searches analyst evidence fields', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  assert.match(html, /<option value="resolved">Resolved<\/option>/, 'expected resolved status filter');
  assert.match(html, /<option value="false_positive">False Positive<\/option>/, 'expected false positive status filter');
  assert.match(html, /<option value="escalated_l2">Escalated to L2<\/option>/, 'expected L2 escalation status filter');
  assert.match(html, /<option value="escalated_l3">Escalated to L3<\/option>/, 'expected L3 escalation status filter');
  assert.doesNotMatch(html, /<option value="closed">Closed<\/option>/, 'closed should only be accepted as a legacy API alias');
  assert.match(html, /\/api\/alerts\?limit=500/, 'expected Alerts workspace to preload the full seeded alert catalogue');
  assert.match(html, /id="soc-search"[\s\S]*autocomplete="off"[\s\S]*spellcheck="false"/, 'expected Alerts search to avoid browser autofill overlays');
  assert.match(html, /a\.dst_ip/, 'expected Alerts search to include destination IP');
  assert.match(html, /a\.username/, 'expected Alerts search to include username');
  assert.match(html, /a\.process/, 'expected Alerts search to include process');
  assert.match(html, /a\.mitre_tactic/, 'expected Alerts search to include MITRE tactic');
  assert.match(html, /a\.raw_log/, 'expected Alerts search to include raw log content');
  assert.match(html, /encodeURIComponent\(alertId\)/, 'expected alert action routes to encode alert IDs');
});

test('alert action modals use opaque focus layers over alert details', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  const alertOverlay = html.match(/\.alert-detail-overlay \{(?<css>[\s\S]*?)\n\}/)?.groups?.css || '';
  const irOverlay = html.match(/\.ir-modal-overlay \{(?<css>[\s\S]*?)\n\}/)?.groups?.css || '';
  const genericOverlay = html.match(/\.modal-overlay \{(?<css>[\s\S]*?)\n\}/)?.groups?.css || '';
  const irModal = html.match(/\.ir-modal \{(?<css>[\s\S]*?)\n\}/)?.groups?.css || '';
  const genericModal = html.match(/\.modal \{(?<css>[\s\S]*?)\n\}/)?.groups?.css || '';

  assert.match(html, /--overlay-detail: rgba\(0,0,0,0\.66\)/, 'dark theme should softly dim alert detail background');
  assert.match(html, /--overlay-action: rgba\(0,0,0,0\.72\)/, 'dark theme should softly dim action modal background');
  assert.match(html, /--modal-surface: #000000/, 'dark theme action dialogs should be opaque');
  assert.match(html, /--modal-surface: var\(--brand-white\)/, 'light theme action dialogs should be opaque');
  assert.match(alertOverlay, /z-index: 4000/, 'alert detail should sit above the page');
  assert.match(alertOverlay, /background: var\(--overlay-detail\)/, 'alert detail should use the themed opaque focus layer');
  assert.match(alertOverlay, /backdrop-filter: blur\(16px\)/, 'alert detail should blur the page behind it');
  assert.match(irOverlay, /z-index: 8000/, 'IR action overlays should sit above alert detail');
  assert.match(irOverlay, /background: var\(--overlay-action\)/, 'IR action overlays should use the themed opaque focus layer');
  assert.match(irOverlay, /backdrop-filter: blur\(18px\)/, 'IR action overlays should blur alert detail behind them');
  assert.match(genericOverlay, /z-index: 8000/, 'generic action overlays should sit above alert detail');
  assert.match(genericOverlay, /background: var\(--overlay-action\)/, 'generic action overlays should use the themed opaque focus layer');
  assert.match(genericOverlay, /backdrop-filter: blur\(18px\)/, 'generic action overlays should blur alert detail behind them');
  assert.match(irModal, /background: var\(--modal-surface\)/, 'IR action dialogs should be fully opaque');
  assert.match(irModal, /border: 1px solid var\(--border-strong\)/, 'IR action dialogs should use a strong visible border');
  assert.match(genericModal, /background: var\(--modal-surface\)/, 'generic action dialogs should be fully opaque');
  assert.match(genericModal, /border: 1px solid var\(--border-strong\)/, 'generic action dialogs should use a strong visible border');
  assert.match(html, /id="ir-fp-modal"[\s\S]*Close as False Positive/, 'false positive close workflow should still be present');
  assert.match(html, /id="ir-resolve-modal"[\s\S]*Resolve Incident/, 'resolved workflow should still be present');
  assert.match(html, /id="modal-escalate"[\s\S]*Escalate Alert/, 'escalation workflow should still be present');
});

test('training window controls are surfaced in admin and analyst shells', () => {
  const analystHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'analyst', 'index.html'), 'utf8');
  const adminHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin', 'index.html'), 'utf8');

  assert.match(analystHtml, /id="training-access-chip"/, 'analyst shell should show compact training access status');
  assert.match(analystHtml, /id="training-access-countdown"/, 'analyst shell should show a synced session countdown');
  assert.match(analystHtml, /topbar-right[\s\S]*training-access-chip[\s\S]*topbar-score-pill/, 'training access status should live in the top bar instead of the dashboard body');
  assert.doesNotMatch(analystHtml, /training-access-banner/, 'analyst dashboard should not reserve a large access banner row');
  assert.match(analystHtml, /status\.className = 'training-access-chip '/, 'training access renderer should keep the compact chip styling');
  assert.match(analystHtml, /const showState = !!stateText[\s\S]*normalizedState !== normalizedTitle/, 'training access renderer should suppress duplicate state labels');
  assert.match(analystHtml, /state\.style\.display = showState \? '' : 'none'/, 'training access state pill should hide when it repeats the title');
  assert.match(analystHtml, /startTrainingAccessPolling\(\)/, 'analyst shell should poll for admin session timing changes');
  assert.match(analystHtml, /setInterval\(\(\) => App\.refreshTrainingAccess\(\), 5000\)/, 'analyst shell should refresh instructor changes quickly');
  assert.match(analystHtml, /window\.addEventListener\('focus', \(\) => App\.refreshTrainingAccess\(\)\)/, 'analyst shell should refresh training state when the tab regains focus');
  assert.match(analystHtml, /\.topbar-right \{[\s\S]*flex-wrap: nowrap/, 'topbar status, score, and rank should stay on one row');
  assert.match(analystHtml, /class="topbar-score-group"/, 'score and rank should stay grouped as one non-wrapping control cluster');
  assert.match(analystHtml, /max-width: clamp\(132px, 24vw, 292px\)/, 'training access pill should shrink before pushing score and rank down');
  assert.match(analystHtml, /\/api\/training\/window/, 'analyst shell should refresh training access from the session API');
  assert.match(analystHtml, /renderTrainingAccess\(me\.training_access\)/, 'analyst profile load should render training access state');
  assert.match(analystHtml, /r\.status === 423 && d\.training_access/, 'analyst API should refresh banner on lock responses');
  assert.match(adminHtml, /id="overview-session-control"/, 'admin command center should expose session controls');
  assert.match(adminHtml, /id="overview-session-clock"/, 'admin command center should show the session clock');
  assert.match(adminHtml, /session-action-group[\s\S]*Run session[\s\S]*Submissions[\s\S]*Leaderboard[\s\S]*Assessments/, 'admin command center should group session actions by purpose');
  assert.match(adminHtml, /Training Window Controls/, 'admin settings should expose training window controls');
  assert.match(adminHtml, /\/api\/admin\/training\/window/, 'admin shell should call training window API');
  assert.match(adminHtml, /setTrainingTile\('tw-submit-tile', submitTone\)/, 'admin settings should tone status tiles based on active state');
  assert.match(adminHtml, /Pages\.trainingWindowAction\('unlock'\)/, 'admin shell should expose explicit submission unlock controls');
  assert.doesNotMatch(adminHtml, /btn-(?:warn|red) btn-sm" onclick="Pages\.trainingWindowAction\('(review|close)'\)"/, 'review and close actions should stay neutral unless their state is active');
  assert.match(adminHtml, /Pages\.trainingWindowAction\('freeze'\)/, 'admin shell should expose leaderboard freeze');
  assert.match(adminHtml, /Pages\.trainingWindowAction\('open_assessments'\)/, 'admin shell should expose instructor exam release');
  assert.match(adminHtml, /Pages\.reopenTrainingAccess\(\)/, 'admin shell should expose per-analyst reopen controls');
});

test('LAN HTTP production deployments do not force Secure auth cookies', () => {
  const defaultScript = `
    process.env.NODE_ENV = 'production';
    delete process.env.COOKIE_SECURE;
    const cfg = require('./config');
    process.stdout.write(String(cfg.COOKIE_SECURE));
  `;
  const defaultSecure = execFileSync(process.execPath, ['-e', defaultScript], { cwd: path.join(__dirname, '..'), encoding: 'utf8' });
  assert.equal(defaultSecure, 'false', 'plain LAN HTTP deployments must be able to store the session cookie after login');

  const forcedScript = `
    process.env.NODE_ENV = 'production';
    process.env.COOKIE_SECURE = 'true';
    const cfg = require('./config');
    process.stdout.write(String(cfg.COOKIE_SECURE));
  `;
  const forcedSecure = execFileSync(process.execPath, ['-e', forcedScript], { cwd: path.join(__dirname, '..'), encoding: 'utf8' });
  assert.equal(forcedSecure, 'true', 'HTTPS deployments can still explicitly force Secure cookies');

  const authSrc = fs.readFileSync(path.join(__dirname, '..', 'middleware', 'auth.js'), 'utf8');
  assert.match(authSrc, /return cfg\.COOKIE_SECURE \|\| isSecureRequest\(req\)/, 'auth middleware should still mark cookies Secure when the request is actually HTTPS');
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

  assert.ok(analystHtml.includes("color:var(--red)\">Labs load error: ' + escapeHtml(e.message || 'network error')"), 'analyst lab load error should escape dynamic text');
  assert.ok(adminHtml.includes("${escapeHtml(e.message || 'network error')}"), 'admin performance error should escape dynamic text');
  assert.ok(analystHtml.includes('const safeName = escapeHtml(name ||'), 'certificate name should be escaped');
  assert.ok(analystHtml.includes('<title>DIAAS-SEC Certificate — ${safeName}</title>'), 'certificate title should use escaped name');
  assert.ok(analystHtml.includes('${safeVerdict}</span>'), 'certificate verdict should be escaped');
  assert.ok(analystHtml.includes('${safeDate}</div>'), 'certificate date should be escaped');
  assert.ok(analystHtml.includes('<strong>${safeCredId}</strong>'), 'certificate credential id should be escaped');
});
