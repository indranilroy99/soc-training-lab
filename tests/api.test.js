'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const bcrypt = require('bcryptjs');

const repoRoot = path.join(__dirname, '..');
const dbPath = path.join(repoRoot, 'database', 'diaas.db');
const dbBackupPath = path.join(repoRoot, 'database', 'diaas.db.pre-test-backup');

let server;
let baseUrl;
let db;

async function api(pathname, { method = 'GET', token, body, headers = {} } = {}) {
  const res = await fetch(baseUrl + pathname, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (data && data.ok === true && Array.isArray(data.data)) data = data.data;
  return { status: res.status, data, headers: res.headers };
}

function ensureAnalyst(username) {
  const passwordHash = bcrypt.hashSync('Analyst@2024', 10);
  db.prepare(`INSERT INTO users (username, password_hash, role, is_active, force_pw_change)
              VALUES (?,?,?,?,0)
              ON CONFLICT(username) DO UPDATE SET
                password_hash=excluded.password_hash,
                role='analyst',
                is_active=1,
                force_pw_change=0`)
    .run(username, passwordHash, 'analyst', 1);
  const user = db.prepare('SELECT id FROM users WHERE username=?').get(username);
  db.prepare(`INSERT OR IGNORE INTO leaderboard (user_id, total_score, rank, labs_completed, accuracy)
              VALUES (?,0,0,0,0)`).run(user.id);
}

function ensureTestAnalysts(count = 10) {
  for (let i = 1; i <= count; i++) {
    ensureAnalyst(`analyst_${String(i).padStart(2, '0')}`);
  }
}

async function login(username, password) {
  const res = await api('/api/auth/login', { method: 'POST', body: { username, password } });
  assert.equal(res.status, 200, `login failed for ${username}: ${JSON.stringify(res.data)}`);
  assert.ok(res.data.token, 'missing token');
  return res.data.token;
}

function resetTrainingWindow() {
  db.prepare(
    `UPDATE training_windows
        SET state='live',
            start_at=NULL,
            end_at=NULL,
            grace_minutes=0,
            review_until=NULL,
            submissions_locked=0,
            assessments_open=0,
            assessments_opened_at=NULL,
            results_released=0,
            results_released_at=NULL,
            feedback_open=0,
            feedback_opened_at=NULL,
            feedback_link=NULL,
            leaderboard_frozen=0,
            leaderboard_snapshot=NULL,
            freeze_at=NULL,
            paused_at=NULL,
            updated_at=datetime('now')
      WHERE id=1`
  ).run();
  db.prepare(`DELETE FROM training_user_overrides`).run();
}

function storedZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const data = Buffer.from(content, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(0, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBuf, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(0, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, centralDir, eocd]);
}

function testWorkbookBuffer() {
  const rows = [
    ['asset_name', 'hostname', 'ip_address', 'asset_type', 'owner', 'criticality', 'agent_status'],
    ['Database Cluster', 'DB-01.corp.local', '10.10.40.8', 'Server', 'Platform Team', 'Critical', 'Installed'],
  ];
  const cells = rows.map((row, rowIndex) => `<row r="${rowIndex + 1}">` + row.map((value, colIndex) => {
    const col = String.fromCharCode(65 + colIndex);
    return `<c r="${col}${rowIndex + 1}" t="inlineStr"><is><t>${value}</t></is></c>`;
  }).join('') + '</row>').join('');
  return storedZip([
    ['xl/workbook.xml', '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Inventory" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml', `<worksheet><sheetData>${cells}</sheetData></worksheet>`],
  ]);
}

test.before(async () => {
  if (fs.existsSync(dbBackupPath)) fs.unlinkSync(dbBackupPath);
  if (fs.existsSync(dbPath)) fs.copyFileSync(dbPath, dbBackupPath);
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);

  // seed.js no longer ships a hardcoded admin password — it generates a random
  // one unless DIAAS_ADMIN_PASSWORD is set. Pin it here so the suite has a
  // known credential.
  execFileSync(process.execPath, ['database/seed.js'], {
    cwd: repoRoot,
    stdio: 'inherit',
    env: { ...process.env, DIAAS_ADMIN_PASSWORD: 'Admin@2024' },
  });

  ({ db } = require('../db'));
  // The seeded admin has force_pw_change=1; clear it so tests can exercise
  // admin endpoints directly.
  db.prepare(`UPDATE users SET force_pw_change=0 WHERE username='admin'`).run();
  ({ startServer: global.startServer, stopServer: global.stopServer } = require('../app'));
  require('../middleware/rateLimit').clearAllLoginFailures();
  ensureTestAnalysts(10);
  server = await global.startServer(0, '127.0.0.1');
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

test.after(async () => {
  if (global.stopServer) await global.stopServer();
  if (db && db.open) db.close();
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
  if (fs.existsSync(dbBackupPath)) {
    fs.copyFileSync(dbBackupPath, dbPath);
    fs.unlinkSync(dbBackupPath);
  }
});

test('login returns token and api/me returns analyst profile', async () => {
  const token = await login('analyst_01', 'Analyst@2024');
  const me = await api('/api/me', { token });
  assert.equal(me.status, 200);
  assert.equal(me.data.username, 'analyst_01');
  assert.equal(me.data.role, 'analyst');
  assert.equal(typeof me.data.score, 'number');
});

test('guided tour completion is persisted per account and role', async () => {
  const analystRow = db.prepare(`SELECT id FROM users WHERE username='analyst_02'`).get();
  const adminRow = db.prepare(`SELECT id FROM users WHERE username='admin'`).get();
  db.prepare(`DELETE FROM user_guided_tours WHERE user_id IN (?, ?)`).run(analystRow.id, adminRow.id);

  const analystToken = await login('analyst_02', 'Analyst@2024');
  const initial = await api('/api/me/tour', { token: analystToken });
  assert.equal(initial.status, 200, JSON.stringify(initial.data));
  assert.equal(initial.data.tour_key, 'analyst-onboarding-v1');
  assert.equal(initial.data.completed, false);
  assert.equal(initial.data.status, null);

  const invalid = await api('/api/me/tour', {
    method: 'PUT',
    token: analystToken,
    body: { status: 'started' },
  });
  assert.equal(invalid.status, 400, JSON.stringify(invalid.data));

  const saved = await api('/api/me/tour', {
    method: 'PUT',
    token: analystToken,
    body: { status: 'completed' },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.equal(saved.data.completed, true);

  const persisted = await api('/api/me/tour', { token: analystToken });
  assert.equal(persisted.data.completed, true);
  assert.equal(persisted.data.status, 'completed');
  assert.ok(persisted.data.completed_at);

  const adminToken = await login('admin', 'Admin@2024');
  const adminState = await api('/api/me/tour', { token: adminToken });
  assert.equal(adminState.status, 200, JSON.stringify(adminState.data));
  assert.equal(adminState.data.tour_key, 'admin-onboarding-v1');
  assert.equal(adminState.data.completed, false);
});

test('resume position saves and returns the exact active lab question', async () => {
  const token = await login('analyst_01', 'Analyst@2024');
  const row = db.prepare(`SELECT l.slug, q.id AS question_id
    FROM labs l
    JOIN questions q ON q.lab_id=l.id
    WHERE l.slug='soc-fundamentals'
    ORDER BY q.order_index
    LIMIT 1`).get();
  assert.ok(row, 'expected a seeded lab question for resume-position coverage');

  const saved = await api('/api/me/position', {
    method: 'POST',
    token,
    body: { lab_slug: row.slug, question_id: row.question_id },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.equal(saved.data.last_lab_slug, row.slug);
  assert.equal(saved.data.last_question_id, row.question_id);

  const me = await api('/api/me', { token });
  assert.equal(me.status, 200, JSON.stringify(me.data));
  assert.equal(me.data.last_lab_slug, row.slug);
  assert.equal(me.data.last_question_id, row.question_id);

  const cleared = await api('/api/me/position', {
    method: 'POST',
    token,
    body: { lab_slug: row.slug, question_id: 0 },
  });
  assert.equal(cleared.status, 200, JSON.stringify(cleared.data));
  assert.equal(cleared.data.last_question_id, null);
});

test('resume position still saves while the training window is closed', async () => {
  resetTrainingWindow();
  const adminToken = await login('admin', 'Admin@2024');
  const analystToken = await login('analyst_01', 'Analyst@2024');
  const row = db.prepare(`SELECT l.slug, q.id AS question_id
    FROM labs l
    JOIN questions q ON q.lab_id=l.id
    WHERE l.slug='soc-fundamentals'
    ORDER BY q.order_index
    LIMIT 1`).get();
  assert.ok(row, 'expected a seeded lab question for locked resume-position coverage');

  try {
    const closed = await api('/api/admin/training/window/action', {
      method: 'POST',
      token: adminToken,
      body: { action: 'close' },
    });
    assert.equal(closed.status, 200, JSON.stringify(closed.data));

    const saved = await api('/api/me/position', {
      method: 'POST',
      token: analystToken,
      body: { lab_slug: row.slug, question_id: row.question_id },
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.data));
    assert.equal(saved.data.last_lab_slug, row.slug);
    assert.equal(saved.data.last_question_id, row.question_id);

    const me = await api('/api/me', { token: analystToken });
    assert.equal(me.status, 200, JSON.stringify(me.data));
    assert.equal(me.data.last_lab_slug, row.slug);
    assert.equal(me.data.last_question_id, row.question_id);
  } finally {
    resetTrainingWindow();
  }
});

test('protected app shells require an authenticated role-specific session', async () => {
  const unauthAnalyst = await fetch(baseUrl + '/analyst', { redirect: 'manual' });
  assert.equal(unauthAnalyst.status, 302);
  assert.equal(unauthAnalyst.headers.get('location'), '/');

  const unauthAdmin = await fetch(baseUrl + '/admin/grading', { redirect: 'manual' });
  assert.equal(unauthAdmin.status, 302);
  assert.equal(unauthAdmin.headers.get('location'), '/');

  const analystToken = await login('analyst_10', 'Analyst@2024');
  const analystShell = await fetch(baseUrl + '/analyst/labs/soc-fundamentals', {
    headers: { Authorization: `Bearer ${analystToken}` },
  });
  assert.equal(analystShell.status, 200);
  assert.match(await analystShell.text(), /id="app"/);

  const analystAdmin = await fetch(baseUrl + '/admin', {
    redirect: 'manual',
    headers: { Authorization: `Bearer ${analystToken}` },
  });
  assert.equal(analystAdmin.status, 302);
  assert.equal(analystAdmin.headers.get('location'), '/analyst');

  const loginRes = await fetch(baseUrl + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'Admin@2024' }),
  });
  assert.equal(loginRes.status, 200);
  const cookie = loginRes.headers.get('set-cookie');
  assert.ok(cookie, 'login should set the browser session cookie');

  const adminShell = await fetch(baseUrl + '/admin/analyst-scores', {
    headers: { Cookie: cookie },
  });
  assert.equal(adminShell.status, 200);
  assert.match(await adminShell.text(), /id="app"/);

  const adminAnalystsShell = await fetch(baseUrl + '/admin/analysts', {
    headers: { Cookie: cookie },
  });
  assert.equal(adminAnalystsShell.status, 200);
  assert.match(await adminAnalystsShell.text(), /id="app"/);

  const adminLiveAliasShell = await fetch(baseUrl + '/admin/live', {
    headers: { Cookie: cookie },
  });
  assert.equal(adminLiveAliasShell.status, 200);
  assert.match(await adminLiveAliasShell.text(), /id="app"/);
});

test('reference data is available after server startup', async () => {
  const token = await login('analyst_01', 'Analyst@2024');

  const achievements = await api('/api/achievements', { token });
  assert.equal(achievements.status, 200, JSON.stringify(achievements.data));
  assert.equal(achievements.data.total, 40, 'expected all achievement definitions to be seeded');

  const paths = await api('/api/paths', { token });
  assert.equal(paths.status, 200, JSON.stringify(paths.data));
  assert.ok(Array.isArray(paths.data), 'expected learning paths array');
  assert.equal(paths.data.length, 6, 'expected all learning paths to be seeded');
});

test('training window controls block learner writes and support instructor reopen', async () => {
  resetTrainingWindow();
  const adminToken = await login('admin', 'Admin@2024');
  const analystToken = await login('analyst_03', 'Analyst@2024');
  const analyst = db.prepare(`SELECT id FROM users WHERE username='analyst_03'`).get();
  const lab = db.prepare(`
    SELECT l.id AS lab_id, l.slug, q.id AS question_id, q.correct_answer
      FROM labs l
      JOIN questions q ON q.lab_id=l.id
     WHERE l.is_visible=1
     ORDER BY l.order_index, q.order_index
     LIMIT 1
  `).get();
  assert.ok(lab, 'expected seeded lab question');
  db.prepare(`DELETE FROM user_answers WHERE user_id=? AND lab_id=?`).run(analyst.id, lab.lab_id);
  db.prepare(`DELETE FROM user_progress WHERE user_id=? AND lab_id=?`).run(analyst.id, lab.lab_id);

  try {
    const initial = await api('/api/training/window', { token: analystToken });
    assert.equal(initial.status, 200);
    assert.equal(initial.data.training_access.can_submit, true);

    const closed = await api('/api/admin/training/window/action', {
      method: 'POST',
      token: adminToken,
      body: { action: 'close' },
    });
    assert.equal(closed.status, 200, JSON.stringify(closed.data));
    assert.equal(closed.data.window.state, 'closed');

    const blockedSubmit = await api(`/api/labs/${lab.slug}/submit`, {
      method: 'POST',
      token: analystToken,
      body: { question_id: lab.question_id, answer: lab.correct_answer },
    });
    assert.equal(blockedSubmit.status, 423);
    assert.equal(blockedSubmit.data.training_locked, true);
    assert.equal(blockedSubmit.data.training_access.can_submit, false);

    const blockedHint = await api(`/api/labs/${lab.slug}/hint`, {
      method: 'POST',
      token: analystToken,
      body: { question_id: lab.question_id },
    });
    assert.equal(blockedHint.status, 423);

    const blockedNotes = await api(`/api/labs/${lab.slug}/notes`, {
      method: 'PUT',
      token: analystToken,
      body: { content: 'review note' },
    });
    assert.equal(blockedNotes.status, 423);

    const unlock = await api('/api/admin/training/window/action', {
      method: 'POST',
      token: adminToken,
      body: { action: 'unlock' },
    });
    assert.equal(unlock.status, 200, JSON.stringify(unlock.data));
    assert.equal(unlock.data.window.state, 'live');
    assert.equal(unlock.data.window.can_submit, true);

    const unlockedAccess = await api('/api/training/window', { token: analystToken });
    assert.equal(unlockedAccess.status, 200);
    assert.equal(unlockedAccess.data.training_access.can_submit, true);

    const reclosed = await api('/api/admin/training/window/action', {
      method: 'POST',
      token: adminToken,
      body: { action: 'close' },
    });
    assert.equal(reclosed.status, 200, JSON.stringify(reclosed.data));

    const reopen = await api('/api/admin/training/reopen', {
      method: 'POST',
      token: adminToken,
      body: { user_id: analyst.id, minutes: 30, reason: 'QA extension' },
    });
    assert.equal(reopen.status, 200, JSON.stringify(reopen.data));
    assert.ok(reopen.data.override.access_until);

    const allowedSubmit = await api(`/api/labs/${lab.slug}/submit`, {
      method: 'POST',
      token: analystToken,
      body: { question_id: lab.question_id, answer: lab.correct_answer },
    });
    assert.equal(allowedSubmit.status, 200, JSON.stringify(allowedSubmit.data));
    assert.equal(allowedSubmit.data.correct, true);
  } finally {
    db.prepare(`DELETE FROM user_answers WHERE user_id=? AND lab_id=?`).run(analyst.id, lab.lab_id);
    db.prepare(`DELETE FROM user_progress WHERE user_id=? AND lab_id=?`).run(analyst.id, lab.lab_id);
    resetTrainingWindow();
  }
});

test('admin can publish and hide a verified external feedback link for analysts', async () => {
  resetTrainingWindow();
  const adminToken = await login('admin', 'Admin@2024');
  const analystToken = await login('analyst_01', 'Analyst@2024');
  const feedbackLink = 'https://forms.example.com/cohort-feedback';

  try {
    const invalid = await api('/api/admin/training/window/action', {
      method: 'POST',
      token: adminToken,
      body: { action: 'publish_feedback', feedback_link: 'javascript:alert(1)' },
    });
    assert.equal(invalid.status, 400);

    const published = await api('/api/admin/training/window/action', {
      method: 'POST',
      token: adminToken,
      body: { action: 'publish_feedback', feedback_link: feedbackLink },
    });
    assert.equal(published.status, 200, JSON.stringify(published.data));
    assert.equal(published.data.window.feedback_open, true);
    assert.equal(published.data.window.feedback_configured, true);
    assert.equal(published.data.window.feedback_link, feedbackLink);

    const analystAccess = await api('/api/training/window', { token: analystToken });
    assert.equal(analystAccess.status, 200);
    assert.equal(analystAccess.data.training_access.feedback_open, true);
    assert.equal(analystAccess.data.training_access.feedback_link, feedbackLink);

    const hidden = await api('/api/admin/training/window/action', {
      method: 'POST',
      token: adminToken,
      body: { action: 'hide_feedback' },
    });
    assert.equal(hidden.status, 200, JSON.stringify(hidden.data));
    assert.equal(hidden.data.window.feedback_open, false);
    assert.equal(hidden.data.window.feedback_configured, true);
    assert.equal(hidden.data.window.feedback_link, feedbackLink, 'admin should retain the saved draft');

    const hiddenAnalystAccess = await api('/api/training/window', { token: analystToken });
    assert.equal(hiddenAnalystAccess.status, 200);
    assert.equal(hiddenAnalystAccess.data.training_access.feedback_open, false);
    assert.equal(hiddenAnalystAccess.data.training_access.feedback_link, null);
  } finally {
    resetTrainingWindow();
  }
});

test('training window can freeze and unfreeze leaderboard snapshots', async () => {
  resetTrainingWindow();
  const adminToken = await login('admin', 'Admin@2024');
  const analystToken = await login('analyst_04', 'Analyst@2024');
  try {
    const freeze = await api('/api/admin/training/window/action', {
      method: 'POST',
      token: adminToken,
      body: { action: 'freeze' },
    });
    assert.equal(freeze.status, 200, JSON.stringify(freeze.data));
    assert.equal(freeze.data.window.leaderboard_frozen, true);

    const frozenBoard = await api('/api/leaderboard', { token: analystToken });
    assert.equal(frozenBoard.status, 200);
    assert.ok(Array.isArray(frozenBoard.data));
    assert.ok(frozenBoard.data.every(row => row.frozen === true), 'expected frozen snapshot rows');

    const unfreeze = await api('/api/admin/training/window/action', {
      method: 'POST',
      token: adminToken,
      body: { action: 'unfreeze' },
    });
    assert.equal(unfreeze.status, 200, JSON.stringify(unfreeze.data));
    assert.equal(unfreeze.data.window.leaderboard_frozen, false);
  } finally {
    resetTrainingWindow();
  }
});

test('graduation capstone practical questions unlock after theory questions are answered, even when answers are incorrect', async () => {
  const token = await login('analyst_05', 'Analyst@2024');
  const analyst = db.prepare(`SELECT id FROM users WHERE username=?`).get('analyst_05');
  const gradLab = db.prepare(`SELECT id, slug FROM labs WHERE slug='graduation-capstone'`).get();
  const requiredLabs = db.prepare(`
    SELECT id
      FROM labs
     WHERE (lab_id LIKE 'S2-D%' OR lab_id LIKE 'S3-D%')
       AND COALESCE(is_exam, 0)=0
       AND slug NOT IN ('lab-s2-20', 'graduation-capstone')
       AND (is_visible=1 OR is_visible IS NULL)
  `).all();
  assert.ok(analyst, 'expected analyst fixture');
  assert.ok(gradLab, 'expected graduation capstone lab');
  assert.ok(requiredLabs.length > 0, 'expected graduation prerequisites to exist');

  const theoryQuestions = db.prepare(`
    SELECT id
      FROM questions
     WHERE lab_id=? AND order_index BETWEEN 1 AND 40
     ORDER BY order_index
  `).all(gradLab.id);
  const practicalQuestion = db.prepare(`
    SELECT id, correct_answer
      FROM questions
     WHERE lab_id=? AND order_index=41
  `).get(gradLab.id);
  assert.equal(theoryQuestions.length, 40, 'expected 40 theory questions before the practical section');
  assert.ok(practicalQuestion?.id, 'expected first practical question in the graduation capstone');

  db.prepare(`DELETE FROM user_answers WHERE user_id=? AND lab_id=?`).run(analyst.id, gradLab.id);
  db.prepare(`DELETE FROM user_progress WHERE user_id=? AND lab_id=?`).run(analyst.id, gradLab.id);
  const upsertProgress = db.prepare(`
    INSERT INTO user_progress (user_id, lab_id, status, score, started_at, completed_at)
    VALUES (?, ?, 'completed', 100, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id, lab_id) DO UPDATE SET
      status='completed',
      score=excluded.score,
      completed_at=excluded.completed_at
  `);
  for (const lab of requiredLabs) upsertProgress.run(analyst.id, lab.id);

  const insertAnswer = db.prepare(`
    INSERT INTO user_answers (
      user_id, lab_id, question_id, submitted_answer,
      is_correct, pts_awarded, hints_used, attempt_number, wrong_count
    ) VALUES (?, ?, ?, ?, 0, 0, 0, 1, 1)
  `);
  for (const question of theoryQuestions) {
    insertAnswer.run(analyst.id, gradLab.id, question.id, 'wrong-answer');
  }

  try {
    db.prepare(`UPDATE training_windows SET assessments_open=1, assessments_opened_at=datetime('now') WHERE id=1`).run();

    const labView = await api('/api/labs/graduation-capstone', { token });
    assert.equal(labView.status, 200, JSON.stringify(labView.data));
    const firstTheory = labView.data.questions.find(q => q.order_index === 1);
    assert.equal(firstTheory.answered, true, 'theory questions should remain marked answered after a wrong exam attempt');
    assert.equal(firstTheory.completed, false, 'wrong theory answers should not be marked completed');

    const submitPractical = await api('/api/labs/graduation-capstone/submit', {
      method: 'POST',
      token,
      body: {
        question_id: practicalQuestion.id,
        answer: practicalQuestion.correct_answer,
      },
    });
    assert.equal(submitPractical.status, 200, JSON.stringify(submitPractical.data));
    assert.equal(submitPractical.data.theory_locked, undefined, 'practical section should not remain theory-locked once theory questions were answered');
    // Exam mode: correctness is withheld from the student during the exam, but
    // the answer is still saved and scored server-side for the instructor.
    assert.equal(submitPractical.data.assessment, true, 'exam submit should be flagged as an assessment');
    assert.equal(submitPractical.data.correct, null, 'exam must not reveal correctness to the student during the exam');
    const savedPractical = db.prepare('SELECT is_correct FROM user_answers WHERE user_id=? AND question_id=?')
      .get(analyst.id, practicalQuestion.id);
    assert.equal(savedPractical.is_correct, 1, 'a correct exam answer is still scored server-side, just hidden from the student');
  } finally {
    db.prepare(`DELETE FROM user_answers WHERE user_id=? AND lab_id=?`).run(analyst.id, gradLab.id);
    db.prepare(`DELETE FROM user_progress WHERE user_id=? AND lab_id=?`).run(analyst.id, gradLab.id);
  }
});

test('graduation capstone marks complete after all exam questions are answered and the final submission is uploaded', async () => {
  const token = await login('analyst_06', 'Analyst@2024');
  const analyst = db.prepare(`SELECT id FROM users WHERE username=?`).get('analyst_06');
  const gradLab = db.prepare(`SELECT id, slug, is_exam FROM labs WHERE slug='graduation-capstone'`).get();
  const requiredLabs = db.prepare(`
    SELECT id
      FROM labs
     WHERE (lab_id LIKE 'S2-D%' OR lab_id LIKE 'S3-D%')
       AND COALESCE(is_exam, 0)=0
       AND slug NOT IN ('lab-s2-20', 'graduation-capstone')
       AND (is_visible=1 OR is_visible IS NULL)
  `).all();
  assert.ok(analyst, 'expected analyst fixture');
  assert.ok(gradLab, 'expected graduation capstone lab');

  db.prepare(`DELETE FROM capstone_files WHERE submission_id IN (SELECT id FROM capstone_submissions WHERE user_id=? AND lab_slug=?)`)
    .run(analyst.id, gradLab.slug);
  db.prepare(`DELETE FROM capstone_submissions WHERE user_id=? AND lab_slug=?`).run(analyst.id, gradLab.slug);
  db.prepare(`DELETE FROM user_answers WHERE user_id=? AND lab_id=?`).run(analyst.id, gradLab.id);
  db.prepare(`DELETE FROM user_progress WHERE user_id=? AND lab_id=?`).run(analyst.id, gradLab.id);

  const upsertProgress = db.prepare(`
    INSERT INTO user_progress (user_id, lab_id, status, score, started_at, completed_at)
    VALUES (?, ?, 'completed', 100, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id, lab_id) DO UPDATE SET
      status='completed',
      score=excluded.score,
      completed_at=excluded.completed_at
  `);
  for (const lab of requiredLabs) upsertProgress.run(analyst.id, lab.id);

  const questions = db.prepare(`
    SELECT id, points, correct_answer
      FROM questions
     WHERE lab_id=?
     ORDER BY order_index
  `).all(gradLab.id);
  assert.equal(questions.length, 54, 'expected 54 graduation capstone questions');

  const insertAnswer = db.prepare(`
    INSERT INTO user_answers (
      user_id, lab_id, question_id, submitted_answer,
      is_correct, pts_awarded, hints_used, attempt_number, wrong_count, submitted_at
    ) VALUES (?, ?, ?, ?, 1, ?, 0, 1, 0, CURRENT_TIMESTAMP)
  `);
  for (const question of questions) {
    insertAnswer.run(analyst.id, gradLab.id, question.id, question.correct_answer, question.points);
  }

  try {
    db.prepare(`UPDATE training_windows SET assessments_open=1, assessments_opened_at=datetime('now') WHERE id=1`).run();

    const beforeUpload = await api('/api/labs/graduation-capstone', { token });
    assert.equal(beforeUpload.status, 200, JSON.stringify(beforeUpload.data));
    assert.equal(beforeUpload.data.progress.status, 'in_progress');
    assert.equal(beforeUpload.data.progress.report_submitted, false);
    assert.equal(beforeUpload.data.questions.filter(question => question.answered).length, 54);

    const form = new FormData();
    form.append('report_text', 'Operation Nightfall final report.');
    form.append('files', new Blob(['%PDF-1.4\nfinal report evidence\n'], { type: 'application/pdf' }), 'nightfall-report.pdf');

    const upload = await fetch(baseUrl + '/api/labs/graduation-capstone/capstone/submit', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    const uploadData = await upload.json();
    assert.equal(upload.status, 200, JSON.stringify(uploadData));
    assert.equal(uploadData.completed, true);
    assert.equal(uploadData.lab_status, 'completed');
    assert.equal(uploadData.completed_questions, 54);
    assert.equal(uploadData.total_questions, 54);

    const labs = await api('/api/labs', { token });
    assert.equal(labs.status, 200, JSON.stringify(labs.data));
    const gradCard = labs.data.find(lab => lab.slug === 'graduation-capstone');
    assert.ok(gradCard, 'graduation capstone should be listed');
    assert.equal(gradCard.status, 'completed');
    assert.equal(gradCard.questions_done, 54);
    assert.equal(gradCard.report_submitted, true);

    const me = await api('/api/me', { token });
    assert.equal(me.status, 200, JSON.stringify(me.data));
    assert.equal(
      me.data.labs_done,
      labs.data.filter(lab => lab.status === 'completed' && !lab.is_assessment).length
    );

    const gradStatus = await api('/api/graduation/status', { token });
    assert.equal(gradStatus.status, 200, JSON.stringify(gradStatus.data));
    assert.equal(gradStatus.data.completed, true);
  } finally {
    db.prepare(`DELETE FROM capstone_files WHERE submission_id IN (SELECT id FROM capstone_submissions WHERE user_id=? AND lab_slug=?)`)
      .run(analyst.id, gradLab.slug);
    db.prepare(`DELETE FROM capstone_submissions WHERE user_id=? AND lab_slug=?`).run(analyst.id, gradLab.slug);
    db.prepare(`DELETE FROM user_answers WHERE user_id=? AND lab_id=?`).run(analyst.id, gradLab.id);
    db.prepare(`DELETE FROM user_progress WHERE user_id=? AND lab_id=?`).run(analyst.id, gradLab.id);
  }
});

test('final assessment results stay hidden until an admin releases them', async () => {
  resetTrainingWindow();
  const adminToken = await login('admin', 'Admin@2024');
  const analystToken = await login('analyst_07', 'Analyst@2024');
  const analyst = db.prepare(`SELECT id FROM users WHERE username=?`).get('analyst_07');
  const gradLab = db.prepare(`SELECT id, slug FROM labs WHERE slug='graduation-capstone'`).get();
  const requiredLabs = db.prepare(`
    SELECT id
      FROM labs
     WHERE (lab_id LIKE 'S2-D%' OR lab_id LIKE 'S3-D%')
       AND COALESCE(is_exam, 0)=0
       AND slug NOT IN ('lab-s2-20', 'graduation-capstone')
       AND (is_visible=1 OR is_visible IS NULL)
  `).all();
  assert.ok(analyst, 'expected analyst fixture');
  assert.ok(gradLab, 'expected graduation capstone lab');

  db.prepare(`DELETE FROM capstone_files WHERE submission_id IN (SELECT id FROM capstone_submissions WHERE user_id=? AND lab_slug=?)`)
    .run(analyst.id, gradLab.slug);
  db.prepare(`DELETE FROM capstone_submissions WHERE user_id=? AND lab_slug=?`).run(analyst.id, gradLab.slug);
  db.prepare(`DELETE FROM user_answers WHERE user_id=? AND lab_id=?`).run(analyst.id, gradLab.id);
  db.prepare(`DELETE FROM user_progress WHERE user_id=? AND lab_id=?`).run(analyst.id, gradLab.id);

  const upsertProgress = db.prepare(`
    INSERT INTO user_progress (user_id, lab_id, status, score, started_at, completed_at)
    VALUES (?, ?, 'completed', 100, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id, lab_id) DO UPDATE SET
      status='completed',
      score=excluded.score,
      completed_at=excluded.completed_at
  `);
  for (const lab of requiredLabs) upsertProgress.run(analyst.id, lab.id);

  const questions = db.prepare(`
    SELECT id, points, correct_answer
      FROM questions
     WHERE lab_id=?
     ORDER BY order_index
  `).all(gradLab.id);
  assert.equal(questions.length, 54, 'expected 54 graduation capstone questions');

  const insertAnswer = db.prepare(`
    INSERT INTO user_answers (
      user_id, lab_id, question_id, submitted_answer,
      is_correct, pts_awarded, hints_used, attempt_number, wrong_count, submitted_at
    ) VALUES (?, ?, ?, ?, 1, ?, 0, 1, 0, CURRENT_TIMESTAMP)
  `);
  for (const question of questions) {
    insertAnswer.run(analyst.id, gradLab.id, question.id, question.correct_answer, question.points);
  }

  try {
    db.prepare(`UPDATE training_windows SET assessments_open=1, assessments_opened_at=datetime('now') WHERE id=1`).run();

    const form = new FormData();
    form.append('report_text', 'Operation Nightfall release-gating report.');
    form.append('files', new Blob(['%PDF-1.4\nreleased later\n'], { type: 'application/pdf' }), 'nightfall-release.pdf');

    const upload = await fetch(baseUrl + '/api/labs/graduation-capstone/capstone/submit', {
      method: 'POST',
      headers: { Authorization: `Bearer ${analystToken}` },
      body: form,
    });
    const uploadData = await upload.json();
    assert.equal(upload.status, 200, JSON.stringify(uploadData));
    assert.equal(uploadData.completed, true);

    const beforeRelease = await api('/api/me/results', { token: analystToken });
    assert.equal(beforeRelease.status, 200, JSON.stringify(beforeRelease.data));
    assert.equal(beforeRelease.data.available, false);
    assert.equal(beforeRelease.data.released, false);
    assert.match(String(beforeRelease.data.message || ''), /results will appear here after your instructor releases them/i);

    const hiddenReport = await api('/api/graduation/report', { token: analystToken });
    assert.equal(hiddenReport.status, 200, JSON.stringify(hiddenReport.data));
    assert.equal(hiddenReport.data.available, false);
    assert.match(String(hiddenReport.data.message || ''), /results will appear here after your instructor releases them/i);

    const release = await api('/api/admin/training/window/action', {
      method: 'POST',
      token: adminToken,
      body: { action: 'release_results' },
    });
    assert.equal(release.status, 200, JSON.stringify(release.data));

    const afterRelease = await api('/api/me/results', { token: analystToken });
    assert.equal(afterRelease.status, 200, JSON.stringify(afterRelease.data));
    assert.equal(afterRelease.data.available, true);
    assert.equal(afterRelease.data.released, true);
    assert.equal(typeof afterRelease.data.final_score?.final_score, 'number');
    assert.ok(afterRelease.data.graduation_report?.verdict, 'released results should expose the graduation verdict');

    const releasedReport = await api('/api/graduation/report', { token: analystToken });
    assert.equal(releasedReport.status, 200, JSON.stringify(releasedReport.data));
    assert.ok(releasedReport.data.verdict, 'released graduation report should return the report body');
  } finally {
    resetTrainingWindow();
    db.prepare(`DELETE FROM capstone_files WHERE submission_id IN (SELECT id FROM capstone_submissions WHERE user_id=? AND lab_slug=?)`)
      .run(analyst.id, gradLab.slug);
    db.prepare(`DELETE FROM capstone_submissions WHERE user_id=? AND lab_slug=?`).run(analyst.id, gradLab.slug);
    db.prepare(`DELETE FROM user_answers WHERE user_id=? AND lab_id=?`).run(analyst.id, gradLab.id);
    db.prepare(`DELETE FROM user_progress WHERE user_id=? AND lab_id=?`).run(analyst.id, gradLab.id);
  }
});

test('artifact downloads serve EML JSON and PDF evidence with safe attachment headers', async () => {
  const token = await login('analyst_01', 'Analyst@2024');
  const targets = [
    ['/api/artifacts/phishing/microsoft-cred-capture.eml/download', 'application/octet-stream', 'microsoft-cred-capture.eml'],
    ['/api/artifacts/capstone/nightfall-cloudtrail.json/download', 'application/json', 'nightfall-cloudtrail.json'],
    ['/api/artifacts/malware/suspicious-pdf-link.pdf/download', 'application/pdf', 'suspicious-pdf-link.pdf'],
  ];

  for (const [pathname, contentType, filename] of targets) {
    const res = await fetch(baseUrl + pathname, {
      method: 'HEAD',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 200, `${pathname} should be downloadable`);
    assert.ok(res.headers.get('content-type')?.startsWith(contentType), `${pathname} content type should be ${contentType}`);
    assert.match(res.headers.get('content-disposition') || '', new RegExp(`attachment; filename="${filename}"`));
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('content-security-policy'), 'sandbox');
    assert.equal(res.headers.get('cross-origin-resource-policy'), 'same-origin');
  }

  const unauthenticated = await fetch(baseUrl + targets[0][0], { method: 'HEAD' });
  assert.equal(unauthenticated.status, 401, 'artifact API downloads should require authentication');

  const traversal = await fetch(baseUrl + '/api/artifacts/phishing/..%2F..%2Fconfig.js/download', {
    method: 'HEAD',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(traversal.status, 400, 'artifact filenames should reject encoded path traversal');

  const directStatic = await fetch(baseUrl + '/evidence/phishing/microsoft-cred-capture.eml', {
    method: 'HEAD',
  });
  assert.equal(directStatic.status, 404, 'evidence files should not be served through the public static path');
});

test('analysts cannot reset scored labs once the training environment is live', async () => {
  const token = await login('analyst_01', 'Analyst@2024');
  const resetAttempt = await api('/api/labs/lab-s1-01/reset', {
    method: 'POST',
    token,
    body: {},
  });
  assert.equal(resetAttempt.status, 403, JSON.stringify(resetAttempt.data));
  assert.match(
    String(resetAttempt.data?.error || ''),
    /resets are disabled in the scored training environment/i,
    'analysts should be routed to instructor support instead of self-resetting scored work'
  );
});

test('seeded alerts start clean and keep false-positive metadata separate from labels', async () => {
  const bad = db.prepare(`
    SELECT id, title, category, status
      FROM soc_alerts
     WHERE LOWER(title) LIKE 'false positive%'
        OR LOWER(category) = 'false positive'
        OR LOWER(status) IN ('closed','false_positive','resolved','escalated_l2','escalated_l3')
  `).all();
  assert.deepEqual(bad, [], 'seeded alerts should keep clean names/categories and start open');
  const falsePositiveSamples = db.prepare(`SELECT COUNT(*) AS c FROM soc_alerts WHERE COALESCE(is_true_positive,1)=0`).get().c;
  assert.ok(falsePositiveSamples > 0, 'false-positive exercises should be tracked with metadata');
});

test('admin inventory parser imports CSV and XLSX assets', async () => {
  const adminToken = await login('admin', 'Admin@2024');
  const csv = [
    'asset_name,hostname,ip_address,asset_type,owner,criticality,agent_status',
    'Finance File Server,FILE-SERVER-02.corp.local,10.10.30.5,Server,Finance Ops,Critical,Installed',
  ].join('\n');
  const csvRes = await fetch(baseUrl + '/api/admin/inventory/parse?filename=inventory.csv', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'text/csv' },
    body: csv,
  });
  const csvData = await csvRes.json();
  assert.equal(csvRes.status, 200, JSON.stringify(csvData));
  assert.equal(csvData.rows[0].asset_name, 'Finance File Server');
  assert.equal(csvData.rows[0].criticality, 'Critical');

  const xlsxRes = await fetch(baseUrl + '/api/admin/inventory/parse?filename=inventory.xlsx', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    },
    body: testWorkbookBuffer(),
  });
  const xlsxData = await xlsxRes.json();
  assert.equal(xlsxRes.status, 200, JSON.stringify(xlsxData));
  assert.equal(xlsxData.rows[0].hostname, 'DB-01.corp.local');
  assert.equal(xlsxData.rows[0].owner, 'Platform Team');
});

test('admin analyst CSV import and export create usable analyst roster data', async () => {
  const adminToken = await login('admin', 'Admin@2024');
  const rows = [
    {
      first_name: 'Csv',
      last_name: 'Importone',
      email: 'csv.importone@example.com',
      password: 'CsvImport@2026',
      role: 'analyst',
      institution: 'DIAAS QA',
      username: 'csv.importone',
    },
    {
      first_name: 'Csv',
      last_name: 'Importtwo',
      email: 'csv.importtwo@example.com',
      password: 'CsvImport@2026',
      role: 'analyst',
      institution: 'DIAAS QA',
      username: 'csv.importtwo',
    },
  ];

  const imported = await api('/api/admin/users/import', {
    method: 'POST',
    token: adminToken,
    body: { rows },
  });
  assert.equal(imported.status, 200, JSON.stringify(imported.data));
  assert.equal(imported.data.created, 2);
  assert.deepEqual(imported.data.errors, []);

  const created = db.prepare(`
    SELECT username, email, role, institution, force_pw_change
      FROM users
     WHERE username IN ('csv.importone','csv.importtwo')
     ORDER BY username
  `).all();
  assert.equal(created.length, 2);
  assert.ok(created.every(u => u.role === 'analyst'));
  assert.ok(created.every(u => u.institution === 'DIAAS QA'));
  assert.ok(created.every(u => u.force_pw_change === 1), 'imported analysts should change temporary passwords at first login');

  const duplicate = await api('/api/admin/users/import', {
    method: 'POST',
    token: adminToken,
    body: { rows: [rows[0]] },
  });
  assert.equal(duplicate.status, 200, JSON.stringify(duplicate.data));
  assert.equal(duplicate.data.created, 0);
  assert.match(duplicate.data.errors[0].error, /already exists/i);

  const exported = await fetch(baseUrl + '/api/admin/users/export', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const csv = await exported.text();
  assert.equal(exported.status, 200);
  assert.match(exported.headers.get('content-type') || '', /^text\/csv/);
  assert.match(exported.headers.get('content-disposition') || '', /filename="diaas-users\.csv"/);
  assert.match(csv.split('\n')[0], /^first_name,last_name,email,password,role,institution,username$/);
  assert.match(csv, /"Csv","Importone","csv\.importone@example\.com","","analyst","DIAAS QA","csv\.importone"/);
  assert.doesNotMatch(csv, /,"admin",/, 'admin accounts should not be exported in the analyst roster CSV');
});

test('capstone submit route is wired and validates upload content type', async () => {
  const token = await login('analyst_08', 'Analyst@2024');

  // Capstone deliverables are gated on the exam window (closed by default)
  const gated = await api('/api/labs/lab-s2-20/capstone/submit', {
    method: 'POST',
    token,
    body: { report_text: 'not multipart' }
  });
  assert.equal(gated.status, 403, JSON.stringify(gated.data));
  assert.match(gated.data.error, /exam window/i);

  // Weekly reports are not window-gated — content-type validation applies
  const res = await api('/api/labs/week-1-lab-report/capstone/submit', {
    method: 'POST',
    token,
    body: { report_text: 'not multipart' }
  });
  assert.equal(res.status, 400, JSON.stringify(res.data));
  assert.match(res.data.error, /multipart/i);
});

test('profile submission slots support upload, replacement tracking, and removal', async () => {
  const token = await login('analyst_08', 'Analyst@2024');
  const adminToken = await login('admin', 'Admin@2024');
  const analyst = db.prepare(`SELECT id FROM users WHERE username=?`).get('analyst_08');
  const start = await api('/api/me/submissions', { token });
  assert.equal(start.status, 200, JSON.stringify(start.data));
  assert.equal(start.data.summary.required_total, 2);
  assert.equal(start.data.groups.length, 1);
  assert.deepEqual(start.data.slots.map(slot => slot.slug), [
    'week-1-lab-report',
    'week-2-lab-report',
  ]);

  const form = new FormData();
  form.append('report_text', 'Week 1 report notes for instructor review.');
  form.append('files', new Blob(['%PDF-1.4\nweek 1 report evidence\n'], { type: 'application/pdf' }), 'week-1-report.pdf');
  const upload = await fetch(baseUrl + '/api/labs/week-1-lab-report/capstone/submit', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const uploadData = await upload.json();
  assert.equal(upload.status, 200, JSON.stringify(uploadData));
  assert.equal(uploadData.files_saved, 1);

  const listed = await api('/api/me/submissions', { token });
  assert.equal(listed.status, 200, JSON.stringify(listed.data));
  const weekOne = listed.data.slots.find(slot => slot.slug === 'week-1-lab-report');
  assert.equal(weekOne.submitted, true);
  assert.equal(weekOne.submission.files.length, 1);
  assert.equal(weekOne.submission.files[0].original_name, 'week-1-report.pdf');

  // Report/capstone uploads accept PDF and Word only — a plain-text file (or any
  // non-document) must be rejected, even though the analyst has weekly access.
  const badForm = new FormData();
  badForm.append('report_text', 'trying a disallowed type');
  badForm.append('files', new Blob(['not a document\n'], { type: 'text/plain' }), 'notes.txt');
  const badUpload = await fetch(baseUrl + '/api/labs/week-2-lab-report/capstone/submit', {
    method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: badForm,
  });
  assert.equal(badUpload.status, 400, 'non-document upload should be rejected');
  const badData = await badUpload.json();
  assert.match(badData.error || '', /not allowed|type/i, JSON.stringify(badData));

  const adminView = await api(`/api/admin/analysts/${analyst.id}/capstone-submissions`, { token: adminToken });
  assert.equal(adminView.status, 200, JSON.stringify(adminView.data));
  assert.equal(adminView.data.summary.required_total, 4);
  assert.equal(adminView.data.slots.length, 4);
  const adminWeekOne = adminView.data.slots.find(slot => slot.slug === 'week-1-lab-report');
  assert.equal(adminWeekOne.submitted, true);
  assert.equal(adminWeekOne.submission.lab_title, 'Week 1 Lab Report');
  assert.equal(adminView.data.slots.find(slot => slot.slug === 'graduation-capstone').submitted, false);

  const adminMatrix = await api('/api/admin/capstone-submissions', { token: adminToken });
  assert.equal(adminMatrix.status, 200, JSON.stringify(adminMatrix.data));
  assert.equal(adminMatrix.data.summary.required_assignments, 4);
  assert.equal(adminMatrix.data.slots.length, 4);
  assert.ok(adminMatrix.data.summary.total_expected >= adminMatrix.data.summary.required_assignments);
  const analystRow = adminMatrix.data.rows.find(row => row.user.id === analyst.id);
  assert.ok(analystRow, 'aggregate submission matrix should include the analyst');
  assert.equal(analystRow.submitted_count, 1);
  assert.equal(analystRow.submitted_required_count, 1);
  assert.equal(analystRow.slots.find(slot => slot.slug === 'week-1-lab-report').submitted, true);
  assert.equal(analystRow.slots.find(slot => slot.slug === 'graduation-capstone').submitted, false);

  const remove = await api('/api/labs/week-1-lab-report/capstone/submission', { method: 'DELETE', token });
  assert.equal(remove.status, 200, JSON.stringify(remove.data));
  assert.equal(remove.data.removed, true);

  const afterRemove = await api('/api/me/submissions', { token });
  const cleared = afterRemove.data.slots.find(slot => slot.slug === 'week-1-lab-report');
  assert.equal(cleared.submitted, false);
  assert.equal(cleared.submission, null);
});

test('admin reset archives analyst progress and upload history before wiping active state', async () => {
  ensureAnalyst('analyst_archive');
  const analyst = db.prepare(`SELECT id FROM users WHERE username=?`).get('analyst_archive');
  assert.ok(analyst, 'expected archive analyst fixture');
  db.prepare(`UPDATE users SET points=125, last_lab_slug='graduation-capstone', last_question_id=44 WHERE id=?`).run(analyst.id);
  db.prepare(`INSERT INTO user_progress (user_id, lab_id, status, score, completed_at) VALUES (?,?,?,?,datetime('now'))`)
    .run(analyst.id, db.prepare(`SELECT id FROM labs WHERE slug='lab-s2-20'`).get().id, 'completed', 100);
  const sub = db.prepare(`INSERT INTO capstone_submissions (user_id, lab_slug, report_text) VALUES (?,?,?)`)
    .run(analyst.id, 'week-1-lab-report', 'archive this submission');
  db.prepare(`INSERT INTO capstone_files (submission_id, original_name, stored_name, mime_type, file_size) VALUES (?,?,?,?,?)`)
    .run(sub.lastInsertRowid, 'archive.txt', 'archive.txt', 'text/plain', 12);

  const adminToken = await login('admin', 'Admin@2024');
  const reset = await api(`/api/admin/analysts/${analyst.id}/reset`, { method: 'POST', token: adminToken, body: {} });
  assert.equal(reset.status, 200, JSON.stringify(reset.data));

  const archiveRow = db.prepare(`
    SELECT * FROM deleted_users_archive
     WHERE original_user_id=?
     ORDER BY id DESC
     LIMIT 1
  `).get(analyst.id);
  assert.ok(archiveRow, 'reset should archive analyst state before wiping it');
  const archivedProgress = JSON.parse(archiveRow.progress_json);
  assert.equal(archiveRow.total_score, 125);
  assert.equal(archivedProgress.last_position.last_lab_slug, 'graduation-capstone');
  assert.equal(archivedProgress.last_position.last_question_id, 44);
  assert.equal(Array.isArray(archivedProgress.capstone_submissions), true);
  assert.equal(archivedProgress.capstone_submissions[0].files[0].original_name, 'archive.txt');

  const liveUser = db.prepare(`SELECT points, last_lab_slug, last_question_id FROM users WHERE id=?`).get(analyst.id);
  assert.equal(liveUser.points, 0);
  assert.equal(liveUser.last_lab_slug, null);
  assert.equal(liveUser.last_question_id, null);
  assert.equal(db.prepare(`SELECT COUNT(*) AS c FROM capstone_submissions WHERE user_id=?`).get(analyst.id).c, 0);
});

test('in-app feedback stays disabled and /api/me omits feedback flags', async () => {
  const token = await login('analyst_09', 'Analyst@2024');
  const me = await api('/api/me', { token });
  assert.equal(me.status, 200, JSON.stringify(me.data));
  assert.equal(Object.prototype.hasOwnProperty.call(me.data, 'final_feedback_unlocked'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(me.data, 'final_feedback_submitted'), false);

  const payload = {
    overall: 5,
    labs: 5,
    alerts: 5,
    usability: 5,
    sentiment: 'positive',
    comments: 'The final exercise was useful.',
  };
  const disabled = await api('/api/feedback', { method: 'POST', token, body: payload });
  assert.equal(disabled.status, 404, JSON.stringify(disabled.data));
});

test('unavailable scoring components are dropped, not scored as zero', async () => {
  const { computeFinalScore } = require('../services/final_score');
  const analyst = db.prepare(`SELECT id FROM users WHERE username=?`).get('analyst_05');

  const curriculumAlerts = db.prepare(`
    SELECT COUNT(DISTINCT soc_alerts.id) AS c
    FROM soc_alerts
    JOIN labs l ON (l.alert_refs LIKE '%"'||soc_alerts.id||'"%')
    WHERE l.lab_id IS NOT NULL
  `).get().c;

  const result = computeFinalScore(analyst.id);
  assert.equal(result.components.alert_triage.applies, curriculumAlerts > 0);

  // With no curriculum alerts configured, the alert weight must be shared
  // across the remaining components. Scoring it as 0 capped every trainee at
  // 80/100 and made Distinction unreachable for the whole cohort.
  if (curriculumAlerts === 0) {
    assert.ok(result.primary_score <= 100);
    const weights = result.components;
    assert.equal(weights.alert_triage.applies, false);
  }
});

test('labs only expose alert references that actually exist', async () => {
  const token = await login('analyst_05', 'Analyst@2024');
  const lab = db.prepare(
    `SELECT slug, alert_refs FROM labs WHERE alert_refs NOT IN ('[]','') AND alert_refs IS NOT NULL LIMIT 1`
  ).get();
  if (!lab) return;

  const detail = await api(`/api/labs/${lab.slug}`, { token });
  assert.equal(detail.status, 200, JSON.stringify(detail.data));
  assert.ok(Array.isArray(detail.data.alert_refs));

  // The analyst UI blocks a lab's questions until every referenced alert has
  // been opened, so referencing a missing alert would lock the lab forever.
  for (const id of detail.data.alert_refs) {
    const exists = db.prepare(`SELECT 1 FROM soc_alerts WHERE id=?`).get(id);
    assert.ok(exists, `lab ${lab.slug} exposes alert ${id} which does not exist`);
  }
});

test('alert detail withholds the grading key from analysts', async () => {
  const token = await login('analyst_07', 'Analyst@2024');
  const adminToken = await login('admin', 'Admin@2024');
  const alert = db.prepare(`SELECT id FROM soc_alerts LIMIT 1`).get();
  if (!alert) return;

  const asAnalyst = await api(`/api/alerts/${alert.id}`, { token });
  assert.equal(asAnalyst.status, 200, JSON.stringify(asAnalyst.data));
  assert.equal(asAnalyst.data.is_true_positive, undefined, 'answer key must not reach analysts');
  assert.equal(asAnalyst.data.recommendations, undefined, 'instructor guidance must not reach analysts');

  const asAdmin = await api(`/api/alerts/${alert.id}`, { token: adminToken });
  assert.notEqual(asAdmin.data.is_true_positive, undefined, 'admins still need the grading key');
});

test('escalations are scoped to the requesting analyst', async () => {
  const tokenA = await login('analyst_07', 'Analyst@2024');
  const tokenB = await login('analyst_08', 'Analyst@2024');
  const adminToken = await login('admin', 'Admin@2024');
  const alert = db.prepare(`SELECT id FROM soc_alerts LIMIT 1`).get();
  if (!alert) return;

  const userA = db.prepare(`SELECT id FROM users WHERE username=?`).get('analyst_07');
  const userB = db.prepare(`SELECT id FROM users WHERE username=?`).get('analyst_08');
  db.prepare(`DELETE FROM escalations WHERE alert_id=?`).run(alert.id);
  const ins = db.prepare(
    `INSERT INTO escalations (alert_id, user_id, level, justification, status) VALUES (?,?,?,?,?)`
  );
  ins.run(alert.id, userA.id, 'tier2', 'analyst A private justification', 'open');
  ins.run(alert.id, userB.id, 'tier2', 'analyst B private justification', 'open');

  const seenByA = await api(`/api/alerts/${alert.id}/escalations`, { token: tokenA });
  assert.equal(seenByA.status, 200);
  assert.equal(seenByA.data.length, 1, 'analyst should only see their own escalation');
  assert.match(seenByA.data[0].justification, /analyst A/);

  const seenByB = await api(`/api/alerts/${alert.id}/escalations`, { token: tokenB });
  assert.equal(seenByB.data.length, 1);
  assert.match(seenByB.data[0].justification, /analyst B/);

  const seenByAdmin = await api(`/api/alerts/${alert.id}/escalations`, { token: adminToken });
  assert.equal(seenByAdmin.data.length, 2, 'admin sees the full escalation history');

  db.prepare(`DELETE FROM escalations WHERE alert_id=?`).run(alert.id);
});

test('user CSV export neutralises spreadsheet formula injection', async () => {
  const adminToken = await login('admin', 'Admin@2024');
  const analyst = db.prepare(`SELECT id FROM users WHERE username=?`).get('analyst_08');
  const original = db.prepare(`SELECT display_name, institution FROM users WHERE id=?`).get(analyst.id);
  db.prepare(`UPDATE users SET display_name=?, institution=? WHERE id=?`)
    .run('=cmd|calc!A1', '+HYPERLINK("http://evil","click")', analyst.id);

  try {
    const res = await fetch(baseUrl + '/api/admin/users/export', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const csv = await res.text();
    assert.equal(res.status, 200);
    assert.ok(!/,"=cmd/.test(csv), 'formula cell must not start with =');
    assert.ok(!/,"\+HYPERLINK/.test(csv), 'formula cell must not start with +');
    assert.match(csv, /"'=cmd\|calc!A1"/, 'dangerous cell should be quote-prefixed');
  } finally {
    db.prepare(`UPDATE users SET display_name=?, institution=? WHERE id=?`)
      .run(original.display_name, original.institution, analyst.id);
  }
});

test('force_pw_change is enforced server-side until the password is changed', async () => {
  const analyst = db.prepare(`SELECT id FROM users WHERE username=?`).get('analyst_04');
  db.prepare(`UPDATE users SET force_pw_change=1 WHERE id=?`).run(analyst.id);
  db.prepare(`DELETE FROM sessions WHERE user_id=?`).run(analyst.id);
  const token = await login('analyst_04', 'Analyst@2024');

  // /api/me is allowed and reports the flag
  const me = await api('/api/me', { token });
  assert.equal(me.status, 200);
  assert.equal(me.data.force_pw_change, true);

  // any other endpoint is blocked until the password is changed
  const blocked = await api('/api/labs', { token });
  assert.equal(blocked.status, 403, JSON.stringify(blocked.data));
  assert.equal(blocked.data.must_change_password, true);

  // changing the password is allowed and clears the flag
  const changed = await api('/api/user/password', { method: 'POST', token, body: { new_password: 'NewPass@2026' } });
  assert.equal(changed.status, 200, JSON.stringify(changed.data));

  // now the rest of the API is reachable on the same session
  const after = await api('/api/labs', { token });
  assert.equal(after.status, 200, JSON.stringify(after.data));

  db.prepare(`UPDATE users SET force_pw_change=0 WHERE id=?`).run(analyst.id);
  ensureAnalyst('analyst_04'); // restore password for other tests
});

test('exam labs refuse hints so a hint cannot burn the single attempt', async () => {
  const token = await login('analyst_07', 'Analyst@2024');
  db.prepare(`UPDATE training_windows SET assessments_open=1 WHERE id=1`).run();

  try {
    const examLab = db.prepare(`SELECT id, slug FROM labs WHERE COALESCE(is_exam,0)=1 LIMIT 1`).get();
    assert.ok(examLab, 'expected a seeded exam lab');
    const question = db.prepare(
      `SELECT id FROM questions WHERE lab_id=? ORDER BY order_index LIMIT 1`
    ).get(examLab.id);
    assert.ok(question, 'expected a question on the exam lab');

    const analyst = db.prepare(`SELECT id FROM users WHERE username=?`).get('analyst_07');
    db.prepare(`DELETE FROM user_answers WHERE user_id=? AND question_id=?`).run(analyst.id, question.id);

    // Hints must be rejected outright — the old code inserted a user_answers
    // row here, which the one-attempt exam gate then counted as a used attempt.
    const hint = await api(`/api/labs/${examLab.slug}/hint`, {
      method: 'POST', token, body: { question_id: question.id },
    });
    assert.equal(hint.status, 403, JSON.stringify(hint.data));
    const burned = db.prepare(`SELECT COUNT(*) AS c FROM user_answers WHERE user_id=? AND question_id=?`)
      .get(analyst.id, question.id).c;
    assert.equal(burned, 0, 'a rejected hint must not create an answer row');

    // Exam questions advertise no hints and ship no hint text.
    const detail = await api(`/api/labs/${examLab.slug}`, { token });
    assert.equal(detail.status, 200, JSON.stringify(detail.data));
    const examQuestion = detail.data.questions.find(q => q.id === question.id);
    assert.equal(examQuestion.hints_allowed, false);
    assert.equal(examQuestion.max_hints, 0);
    assert.deepEqual(examQuestion.hint_plan, []);
  } finally {
    resetTrainingWindow();
  }
});

test('correct false-positive closures do not drag down the alert quality score', async () => {
  const analyst = db.prepare(`SELECT id FROM users WHERE username=?`).get('analyst_07');
  const { getStudentPerformance } = require('../services/scoring_weighted');
  const alerts = db.prepare(`SELECT id FROM soc_alerts LIMIT 2`).all();
  if (alerts.length < 2) return;

  db.prepare(`DELETE FROM alert_closures WHERE user_id=?`).run(analyst.id);
  const insert = db.prepare(
    `INSERT INTO alert_closures (alert_id, user_id, classification, is_correct, points_awarded, investigation_score)
     VALUES (?,?,?,?,?,?)`
  );
  insert.run(alerts[0].id, analyst.id, 'resolved', 1, 8, 80);
  const tpOnly = getStudentPerformance(analyst.id).breakdown.alert_quality.score;

  // A correct false-positive close stores investigation_score 0 because there
  // is no investigation to grade; it must not be averaged into IR quality.
  insert.run(alerts[1].id, analyst.id, 'false_positive', 1, 3, 0);
  const withFp = getStudentPerformance(analyst.id).breakdown.alert_quality.score;

  assert.equal(withFp, tpOnly, 'correctly triaging a false positive must not lower the score');
  db.prepare(`DELETE FROM alert_closures WHERE user_id=?`).run(analyst.id);
});

test('FAQ questions: analyst submits, admin answers, analyst sees the answer', async () => {
  const token = await login('analyst_09', 'Analyst@2024');
  const adminToken = await login('admin', 'Admin@2024');

  const empty = await api('/api/faq/questions', { method: 'POST', token, body: { topic: 'Lab question', question: '   ' } });
  assert.equal(empty.status, 400, JSON.stringify(empty.data));

  const sent = await api('/api/faq/questions', {
    method: 'POST', token,
    body: { topic: 'Lab question', question: 'Lab S2-D1-L2 Q3: cannot confirm the initiating host.', context_lab: 'lab-s2-01' },
  });
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  assert.equal(sent.data.question.status, 'open');
  const questionId = sent.data.question.id;

  const mine = await api('/api/faq/questions', { token });
  assert.equal(mine.status, 200);
  assert.ok(mine.data.questions.some(q => q.id === questionId), 'analyst should see own question');

  const inboxForbidden = await api('/api/admin/faq/questions', { token });
  assert.equal(inboxForbidden.status, 403, JSON.stringify(inboxForbidden.data));

  const inbox = await api('/api/admin/faq/questions', { token: adminToken });
  assert.equal(inbox.status, 200);
  const inboxRow = inbox.data.questions.find(q => q.id === questionId);
  assert.ok(inboxRow, 'admin inbox should list the question');
  assert.equal(inboxRow.username, 'analyst_09');

  const emptyAnswer = await api(`/api/admin/faq/questions/${questionId}`, {
    method: 'PUT', token: adminToken, body: { answer: '   ' },
  });
  assert.equal(emptyAnswer.status, 400, JSON.stringify(emptyAnswer.data));

  const answered = await api(`/api/admin/faq/questions/${questionId}`, {
    method: 'PUT', token: adminToken, body: { answer: 'Check the SYN direction in the pcap first.' },
  });
  assert.equal(answered.status, 200, JSON.stringify(answered.data));
  assert.equal(answered.data.question.status, 'answered');

  const mineAfter = await api('/api/faq/questions', { token });
  const answeredRow = mineAfter.data.questions.find(q => q.id === questionId);
  assert.equal(answeredRow.status, 'answered');
  assert.match(answeredRow.answer, /SYN direction/);

  const closed = await api(`/api/admin/faq/questions/${questionId}`, {
    method: 'PUT', token: adminToken, body: { status: 'closed' },
  });
  assert.equal(closed.status, 200);
  assert.equal(closed.data.question.status, 'closed');

  db.prepare(`DELETE FROM faq_questions WHERE id=?`).run(questionId);
});

test('assessment answer submissions are rejected while the exam window is closed', async () => {
  const token = await login('analyst_09', 'Analyst@2024');
  resetTrainingWindow(); // assessments_open = 0

  const lab = db.prepare(`SELECT id FROM labs WHERE slug='lab-s2-20'`).get();
  if (lab) {
    const question = db.prepare(`SELECT id FROM questions WHERE lab_id=? ORDER BY order_index LIMIT 1`).get(lab.id);
    if (question) {
      const submit = await api('/api/labs/lab-s2-20/submit', {
        method: 'POST', token, body: { question_id: question.id, answer: 'window-closed probe' },
      });
      assert.equal(submit.status, 403, JSON.stringify(submit.data));
      const hint = await api('/api/labs/lab-s2-20/hint', {
        method: 'POST', token, body: { question_id: question.id },
      });
      assert.equal(hint.status, 403, JSON.stringify(hint.data));
    }
  }

  // Destructive sibling must be frozen too — deleting a graded capstone
  // submission outside the window would be unrecoverable.
  const del = await api('/api/labs/lab-s2-20/capstone/submission', { method: 'DELETE', token });
  assert.equal(del.status, 403, JSON.stringify(del.data));
});

test('password change invalidates old session and allows login with new password', async () => {
  const token = await login('analyst_02', 'Analyst@2024');
  const change = await api('/api/user/password', {
    method: 'POST',
    token,
    body: { current_password: 'Analyst@2024', new_password: 'Analyst@2024#New' }
  });
  assert.equal(change.status, 200);

  const oldSession = await api('/api/me', { token });
  assert.equal(oldSession.status, 401);

  const oldLogin = await api('/api/auth/login', { method: 'POST', body: { username: 'analyst_02', password: 'Analyst@2024' } });
  assert.equal(oldLogin.status, 401);

  const newToken = await login('analyst_02', 'Analyst@2024#New');
  const me = await api('/api/me', { token: newToken });
  assert.equal(me.status, 200);

  db.prepare('UPDATE users SET password_hash = ? WHERE username = ?').run(bcrypt.hashSync('Analyst@2024', 10), 'analyst_02');
  db.prepare('DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE username = ?)').run('analyst_02');
});

test('leaderboard ranks by Training Score, not alert (XP) points', async () => {
  const { invalidateLeaderboardCache } = require('../routes/leaderboard');
  const token = await login('analyst_03', 'Analyst@2024');
  const user = db.prepare('SELECT id FROM users WHERE username = ?').get('analyst_03');
  assert.ok(user);
  db.prepare('DELETE FROM user_answers WHERE user_id = ?').run(user.id);
  db.prepare('DELETE FROM alert_closures WHERE user_id = ? AND alert_id = ?').run(user.id, 'ALT-001');

  // Alert closures are XP, so they must NOT change the leaderboard score.
  db.prepare('INSERT INTO alert_closures (alert_id, user_id, classification, fp_reason, is_correct, points_awarded, investigation_score, closed_at) VALUES (?,?,?,?,?,?,?,?)')
    .run('ALT-001', user.id, 'false_positive', 'Test justification', 1, 15, 100, new Date().toISOString());
  invalidateLeaderboardCache?.();
  let board = await api('/api/leaderboard', { token });
  let row = board.data.find(r => r.username === 'analyst_03');
  assert.ok(row, 'leaderboard row missing');
  assert.equal(row.score, 0, `alert XP must not enter the leaderboard score, got ${row.score}`);
  assert.ok(row.xp >= 15, 'alert points count as XP');

  // Curriculum answers DO raise the leaderboard (Training Score) number.
  const s2 = db.prepare(`SELECT q.id, q.lab_id, q.points FROM questions q JOIN labs l ON l.id=q.lab_id
     WHERE substr(l.session_tag,1,2)='S2' AND COALESCE(l.is_exam,0)=0 AND l.is_visible=1 AND q.points>0
     ORDER BY q.id LIMIT 40`).all();
  const insCurr = db.prepare(`INSERT INTO user_answers (user_id, lab_id, question_id, submitted_answer, is_correct, pts_awarded, attempt_number, submitted_at)
              VALUES (?,?,?,?,1,?,1,datetime('now'))`);
  for (const q of s2) insCurr.run(user.id, q.lab_id, q.id, 'x', q.points);
  invalidateLeaderboardCache?.();
  board = await api('/api/leaderboard', { token });
  row = board.data.find(r => r.username === 'analyst_03');
  assert.ok(row.score > 0, 'a correct curriculum answer should raise the Training Score');

  db.prepare('DELETE FROM alert_closures WHERE user_id = ? AND alert_id = ?').run(user.id, 'ALT-001');
  db.prepare('DELETE FROM user_answers WHERE user_id = ?').run(user.id);
});

test('leaderboard gives every analyst a unique position (no ties)', async () => {
  const { invalidateLeaderboardCache } = require('../routes/leaderboard');
  const analystToken = await login('analyst_01', 'Analyst@2024');
  const users = db.prepare(`
    SELECT id, username FROM users
    WHERE username IN ('analyst_01', 'analyst_02', 'analyst_03')
    ORDER BY username
  `).all();
  assert.equal(users.length, 3);

  const s2Questions = db.prepare(`
    SELECT q.id, q.lab_id, q.points FROM questions q JOIN labs l ON l.id=q.lab_id
     WHERE substr(l.session_tag,1,2)='S2' AND COALESCE(l.is_exam,0)=0 AND l.is_visible=1 AND q.points>0
     ORDER BY q.id LIMIT 40`).all();
  assert.ok(s2Questions.length > 10, 'expected seeded S2 questions');

  db.prepare(`DELETE FROM user_answers WHERE user_id IN (${users.map(() => '?').join(',')})`).run(...users.map(u => u.id));
  db.prepare(`DELETE FROM user_progress WHERE user_id IN (${users.map(() => '?').join(',')})`).run(...users.map(u => u.id));
  db.prepare(`DELETE FROM alert_closures WHERE user_id IN (${users.map(() => '?').join(',')})`).run(...users.map(u => u.id));

  const insertScore = db.prepare(`
    INSERT INTO user_answers (user_id, lab_id, question_id, submitted_answer, is_correct, pts_awarded)
    VALUES (?,?,?,?,1,?)
  `);
  // analyst_01 and analyst_02 get an IDENTICAL Training Score; the deterministic
  // cascade (XP, then name) must still separate them into distinct positions.
  for (const q of s2Questions) {
    insertScore.run(users[0].id, q.lab_id, q.id, 'test answer', q.points);
    insertScore.run(users[1].id, q.lab_id, q.id, 'test answer', q.points);
  }
  // Give analyst_02 XP (an alert closure) so it outranks the equal-scored
  // analyst_01 by the XP tiebreak.
  db.prepare(`INSERT INTO alert_closures (alert_id, user_id, classification, fp_reason, is_correct, points_awarded, investigation_score, closed_at) VALUES ('ALT-001',?,'false_positive','x',1,50,100,datetime('now'))`).run(users[1].id);
  invalidateLeaderboardCache();

  const board = await api('/api/leaderboard', { token: analystToken });
  assert.equal(board.status, 200, JSON.stringify(board.data));
  const byId = new Map(board.data.map(row => [row.id, row]));
  const a01 = byId.get(users[0].id);
  const a02 = byId.get(users[1].id);

  // No ties anywhere on the board.
  const ranks = board.data.map(r => r.rank);
  assert.equal(new Set(ranks).size, ranks.length, 'every rank must be unique');
  assert.ok(board.data.every(r => r.is_tied === false), 'no row should be flagged tied');

  // Equal Training Score, but analyst_02 has XP → strictly ahead of analyst_01.
  assert.equal(a01.score, a02.score, 'same Training Score for the tie test');
  assert.ok(a02.rank < a01.rank, 'XP breaks the tie deterministically');

  db.prepare(`DELETE FROM user_answers WHERE user_id IN (${users.map(() => '?').join(',')})`).run(...users.map(u => u.id));
  db.prepare(`DELETE FROM alert_closures WHERE user_id IN (${users.map(() => '?').join(',')})`).run(...users.map(u => u.id));
  invalidateLeaderboardCache();
});

test('alert state is isolated per analyst', async () => {
  const tokenA = await login('analyst_04', 'Analyst@2024');
  const tokenB = await login('analyst_05', 'Analyst@2024');

  db.prepare('DELETE FROM user_alert_state WHERE alert_id = ? AND user_id IN ((SELECT id FROM users WHERE username = ?), (SELECT id FROM users WHERE username = ?))')
    .run('ALT-002', 'analyst_04', 'analyst_05');

  const resA = await api('/api/alerts/ALT-002/status', {
    method: 'POST',
    token: tokenA,
    body: { status: 'false_positive', fp_reason: 'Benign lab test traffic' }
  });
  assert.equal(resA.status, 200, JSON.stringify(resA.data));

  const alertA = await api('/api/alerts/ALT-002', { token: tokenA });
  const alertB = await api('/api/alerts/ALT-002', { token: tokenB });
  assert.equal(alertA.status, 200);
  assert.equal(alertB.status, 200);
  assert.equal(alertA.data.status, 'false_positive');
  assert.equal(alertB.data.status, 'open');

  db.prepare('DELETE FROM user_alert_state WHERE alert_id = ? AND user_id IN ((SELECT id FROM users WHERE username = ?), (SELECT id FROM users WHERE username = ?))')
    .run('ALT-002', 'analyst_04', 'analyst_05');
});

test('alert list status and search filters include default-open and evidence fields', async () => {
  const token = await login('analyst_09', 'Analyst@2024');
  const user = db.prepare('SELECT id FROM users WHERE username = ?').get('analyst_09');
  const openAlert = db.prepare(`SELECT id, dst_ip FROM soc_alerts WHERE status = 'open' AND dst_ip IS NOT NULL LIMIT 1`).get();
  assert.ok(openAlert, 'expected a seeded open alert with destination IP');

  db.prepare('DELETE FROM user_alert_state WHERE user_id = ? AND alert_id = ?').run(user.id, openAlert.id);

  const openRes = await api('/api/alerts?status=open&limit=200', { token });
  assert.equal(openRes.status, 200, JSON.stringify(openRes.data));
  assert.ok(openRes.data.alerts.some(a => a.id === openAlert.id), 'default-open alerts should match status=open for analysts');

  const searchRes = await api(`/api/alerts?q=${encodeURIComponent(openAlert.dst_ip)}&limit=200`, { token });
  assert.equal(searchRes.status, 200, JSON.stringify(searchRes.data));
  assert.ok(searchRes.data.alerts.some(a => a.id === openAlert.id), 'alert search should match destination IP');

  const allRes = await api('/api/alerts?limit=500', { token });
  assert.equal(allRes.status, 200, JSON.stringify(allRes.data));
  assert.equal(allRes.data.alerts.length, allRes.data.total, 'Alerts preload should be able to fetch all seeded alerts');
  assert.ok(allRes.data.alerts.some(a => a.id === 'ALT-002'), 'ALT-002 should be present in the Alerts preload');

  const expectedLow = db.prepare(`SELECT COUNT(*) AS c FROM soc_alerts WHERE LOWER(severity)='low'`).get().c;
  assert.equal(allRes.data.counts.low, expectedLow, 'severity counts should normalize mixed-case seeded severities');

  const altSearch = await api('/api/alerts?q=ALT-002&limit=500', { token });
  assert.equal(altSearch.status, 200, JSON.stringify(altSearch.data));
  assert.equal(altSearch.data.alerts[0]?.id, 'ALT-002', 'exact alert ID search should prioritize ALT-002');
});

test('admin can create, update, list, and delete SOC alerts', async () => {
  const adminToken = await login('admin', 'Admin@2024');
  const alertId = `ALT-${String(900000 + (Date.now() % 99999)).slice(0, 6)}`;
  db.prepare('DELETE FROM soc_alerts WHERE id=?').run(alertId);

  const create = await api('/api/admin/alerts', {
    method: 'POST',
    token: adminToken,
    body: {
      id: alertId,
      severity: 'high',
      category: 'Windows Security',
      title: 'Regression suspicious PowerShell execution',
      source: 'Sysmon',
      host: 'WS-REG-01',
      src_ip: '10.20.30.40',
      process: 'powershell.exe',
      event_id: 4688,
      mitre_tactic: 'Execution',
      mitre_technique: 'T1059.001 PowerShell',
      description: 'Regression alert created from admin console API.',
      raw_log: 'EventID=4688 Image=powershell.exe CommandLine=-enc AAAA',
      iocs: { host: 'WS-REG-01', process: 'powershell.exe' },
      network_flow: { src_ip: '10.20.30.40' },
      recommendations: 'Validate parent process and script block context.',
      is_true_positive: true
    }
  });
  assert.equal(create.status, 201, JSON.stringify(create.data));
  assert.equal(create.data.id, alertId);

  const listed = await api(`/api/admin/alerts?q=${encodeURIComponent(alertId)}`, { token: adminToken });
  assert.equal(listed.status, 200, JSON.stringify(listed.data));
  assert.ok(listed.data.alerts.some(a => a.id === alertId), 'created alert missing from admin catalog');

  const update = await api(`/api/admin/alerts/${alertId}`, {
    method: 'PUT',
    token: adminToken,
    body: { severity: 'critical', title: 'Regression updated PowerShell execution' }
  });
  assert.equal(update.status, 200, JSON.stringify(update.data));
  const updated = db.prepare('SELECT severity, title FROM soc_alerts WHERE id=?').get(alertId);
  assert.equal(updated.severity, 'critical');
  assert.match(updated.title, /updated/);

  const remove = await api(`/api/admin/alerts/${alertId}`, { method: 'DELETE', token: adminToken });
  assert.equal(remove.status, 200, JSON.stringify(remove.data));
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM soc_alerts WHERE id=?').get(alertId).c, 0);
});

test('admin can create a lab with evidence and progressive hint questions in one request', async () => {
  const adminToken = await login('admin', 'Admin@2024');
  const uniqueTitle = `Regression Lab ${Date.now()}`;
  const form = new FormData();
  form.append('label', 'Regression Proxy Evidence');
  form.append('hint', 'Review the outbound request line.');
  form.append('file', new Blob(['timestamp,src_ip,dst_ip,path\n2026-06-11T10:00:00Z,10.0.0.5,45.33.32.156,/update/check\n'], { type: 'text/plain' }), 'regression-proxy-log.txt');
  const uploadRes = await fetch(baseUrl + '/api/admin/evidence/upload?type=logs', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: form,
  });
  const uploadData = await uploadRes.json();
  assert.equal(uploadRes.status, 201, JSON.stringify(uploadData));
  assert.equal(uploadData.files.length, 1);
  const evidenceFile = uploadData.files[0];

  const create = await api('/api/admin/labs', {
    method: 'POST',
    token: adminToken,
    body: {
      title: uniqueTitle,
      description: 'Integrated admin lab builder regression test',
      difficulty: 'medium',
      category: 'Additional Labs',
      points: 120,
      alert_refs: ['ALT-003'],
      evidence: [
        { type: 'log', title: 'Proxy Log', content: 'GET /update/check from 203.0.113.101' },
        { type: 'note', title: 'Analyst Note', content: 'Investigate python-requests beaconing.' }
      ],
      evidence_files: [evidenceFile],
      questions: [
        {
          question: 'Which external IP is beaconing?',
          answer_type: 'text',
          correct_answer: '45.33.32.156',
          hint: 'Start with the linked alert evidence.',
          hint_levels: ['Review the outbound HTTP destination IP in the log.', 'The answer starts with 45.'],
          explanation: 'Beacon destination identified from HTTP log.',
          points: 30,
          difficulty: 'medium',
          alert_ref: 'ALT-003'
        }
      ],
      is_visible: true
    }
  });

  assert.equal(create.status, 201, JSON.stringify(create.data));
  assert.ok(create.data.id);
  assert.ok(create.data.slug);

  const adminLabs = await api('/api/admin/labs', { token: adminToken });
  assert.equal(adminLabs.status, 200);
  const createdLab = adminLabs.data.find(l => l.id === create.data.id);
  assert.ok(createdLab, 'created lab missing from admin list');
  assert.equal(createdLab.category, 'Additional Labs');
  assert.deepEqual(createdLab.alert_refs, ['ALT-003']);
  assert.equal(createdLab.evidence.length, 2);
  assert.equal(createdLab.evidence_files.length, 1);
  assert.equal(createdLab.evidence_files[0].filename, evidenceFile.filename);
  assert.ok(fs.existsSync(path.join(repoRoot, 'public', 'evidence', evidenceFile.type, evidenceFile.filename)));

  const createdQuestions = await api(`/api/admin/labs/${create.data.id}/questions`, { token: adminToken });
  assert.equal(createdQuestions.status, 200);
  assert.equal(createdQuestions.data.length, 1);
  assert.deepEqual(createdQuestions.data[0].hint_levels, ['Review the outbound HTTP destination IP in the log.', 'The answer starts with 45.']);
  assert.equal(createdQuestions.data[0].alert_ref, 'ALT-003');

  const cleanupCreatedLab = db.transaction((labId) => {
    db.prepare('DELETE FROM user_answers WHERE lab_id = ?').run(labId);
    db.prepare('DELETE FROM user_progress WHERE lab_id = ?').run(labId);
    db.prepare('DELETE FROM questions WHERE lab_id = ?').run(labId);
    db.prepare('DELETE FROM labs WHERE id = ?').run(labId);
  });
  cleanupCreatedLab(create.data.id);
  try { fs.unlinkSync(path.join(repoRoot, 'public', 'evidence', evidenceFile.type, evidenceFile.filename)); } catch {}
});

test('gradebook: admin grades a report, analyst sees it only after release', async () => {
  const adminToken = await login('admin', 'Admin@2024');
  const analyst = db.prepare(`SELECT id, username FROM users WHERE username=?`).get('analyst_05');
  db.prepare(`DELETE FROM capstone_submissions WHERE user_id=?`).run(analyst.id);
  db.prepare(`UPDATE training_windows SET results_released=0 WHERE id=1`).run();

  // cohort view
  const gb = await api('/api/admin/gradebook', { token: adminToken });
  assert.equal(gb.status, 200, JSON.stringify(gb.data));
  assert.ok(Array.isArray(gb.data.analysts));
  assert.ok(gb.data.analysts.some(r => r.user_id === analyst.id));

  // grade one report 0-5
  const graded = await api(`/api/admin/gradebook/${analyst.id}/report`, {
    method: 'PUT', token: adminToken, body: { slug: 'week-2-lab-report', marks: 4 },
  });
  assert.equal(graded.status, 200, JSON.stringify(graded.data));
  assert.equal(graded.data.reports.marks, 4);

  // out-of-range and unknown slug rejected
  const bad = await api(`/api/admin/gradebook/${analyst.id}/report`, {
    method: 'PUT', token: adminToken, body: { slug: 'week-2-lab-report', marks: 9 },
  });
  assert.equal(bad.status, 400);
  const badSlug = await api(`/api/admin/gradebook/${analyst.id}/report`, {
    method: 'PUT', token: adminToken, body: { slug: 'not-a-report', marks: 3 },
  });
  assert.equal(badSlug.status, 400);

  // analyst view: reports + total held until release
  const analystToken = await login('analyst_05', 'Analyst@2024');
  let mine = await api('/api/me/training-score', { token: analystToken });
  assert.equal(mine.status, 200, JSON.stringify(mine.data));
  assert.equal(mine.data.released, false);
  assert.equal(mine.data.training_score, null, 'total hidden before release');
  assert.equal(mine.data.components.reports.marks, null, 'report marks hidden before release');
  assert.ok(typeof mine.data.provisional_score === 'number', 'provisional (stacks) always visible');

  // release → analyst now sees the full score
  const rel = await api('/api/admin/gradebook/release', { method: 'POST', token: adminToken, body: { released: true } });
  assert.equal(rel.status, 200);
  assert.equal(rel.data.results_released, true);
  mine = await api('/api/me/training-score', { token: analystToken });
  assert.equal(mine.data.released, true);
  assert.equal(typeof mine.data.training_score, 'number');
  assert.equal(mine.data.components.reports.marks, 4);

  // cleanup
  db.prepare(`UPDATE training_windows SET results_released=0 WHERE id=1`).run();
  db.prepare(`DELETE FROM capstone_submissions WHERE user_id=?`).run(analyst.id);
});

test('training score applies earned/available x marks to each bucket', async () => {
  const { computeTrainingScore } = require('../services/training_score');
  const analyst = db.prepare(`SELECT id FROM users WHERE username=?`).get('analyst_02');

  db.prepare(`DELETE FROM user_answers WHERE user_id=?`).run(analyst.id);
  db.prepare(`DELETE FROM capstone_submissions WHERE user_id=?`).run(analyst.id);

  const s2Available = db.prepare(`
    SELECT COALESCE(SUM(q.points),0) AS s FROM questions q JOIN labs l ON l.id=q.lab_id
     WHERE substr(l.session_tag,1,2)='S2' AND COALESCE(l.is_exam,0)=0 AND l.is_visible=1
       AND l.slug NOT IN ('lab-s2-20','graduation-capstone')`).get().s;
  assert.ok(s2Available > 0, 'expected S2 questions in the seed');

  const q = db.prepare(`
    SELECT q.id, q.points, q.lab_id FROM questions q JOIN labs l ON l.id=q.lab_id
     WHERE substr(l.session_tag,1,2)='S2' AND COALESCE(l.is_exam,0)=0 AND l.is_visible=1
       AND l.slug NOT IN ('lab-s2-20','graduation-capstone') AND q.points > 0
     ORDER BY q.id LIMIT 1`).get();
  db.prepare(`INSERT INTO user_answers (user_id, lab_id, question_id, submitted_answer, is_correct, pts_awarded, attempt_number, submitted_at)
              VALUES (?,?,?,?,?,?,?,datetime('now'))`)
    .run(analyst.id, q.lab_id, q.id, 'x', 1, q.points, 1);

  let score = computeTrainingScore(analyst.id);
  assert.equal(score.components.stack2.earned, q.points);
  assert.equal(score.components.stack2.available, s2Available);
  const expectedStack2 = Math.round((q.points / s2Available) * 25 * 10) / 10;
  assert.equal(score.components.stack2.marks, expectedStack2, 'stack2 = earned/available x 25');
  assert.equal(score.components.stack2.max, 25);

  db.prepare(`INSERT INTO capstone_submissions (user_id, lab_slug, report_marks) VALUES (?,?,?)`)
    .run(analyst.id, 'week-1-lab-report', 4);
  score = computeTrainingScore(analyst.id);
  assert.equal(score.components.reports.marks, 4, 'one report graded 4/5');
  assert.equal(score.components.reports.graded_count, 1);
  assert.equal(score.components.reports.max, 20);

  assert.equal(score.provisional_score,
    Math.round(score.components.stack2.marks + score.components.stack3.marks));
  assert.equal(score.training_score,
    Math.round(score.components.stack2.marks + score.components.stack3.marks
             + score.components.reports.marks + score.components.capstone.marks));
  assert.ok(['Expert', 'Advanced', 'Skilled', 'Apprentice', 'Novice'].includes(score.grade.grade), 'grade is a SOC mastery level');

  db.prepare(`UPDATE training_windows SET results_released=0 WHERE id=1`).run();
  assert.equal(computeTrainingScore(analyst.id).components.capstone.held, true);
  db.prepare(`UPDATE training_windows SET results_released=1 WHERE id=1`).run();
  assert.equal(computeTrainingScore(analyst.id).components.capstone.held, false);
  db.prepare(`UPDATE training_windows SET results_released=0 WHERE id=1`).run();

  assert.equal(typeof score.xp.total, 'number');
  assert.ok(score.xp.level >= 1);

  db.prepare(`DELETE FROM user_answers WHERE user_id=?`).run(analyst.id);
  db.prepare(`DELETE FROM capstone_submissions WHERE user_id=?`).run(analyst.id);
});

test('guided hints reduce points progressively without revealing the full answer', async () => {
  const token = await login('analyst_06', 'Analyst@2024');
  const labRow = db.prepare(`SELECT l.slug, q.id AS question_id, q.points, q.correct_answer
    FROM labs l
    JOIN questions q ON q.lab_id = l.id
    WHERE q.hint_levels IS NOT NULL AND q.hint_levels != '[]' AND q.correct_answer IS NOT NULL
    ORDER BY l.id ASC, q.order_index ASC
    LIMIT 1`).get();
  assert.ok(labRow, 'expected seeded question with hint levels');

  db.prepare('DELETE FROM user_answers WHERE user_id = (SELECT id FROM users WHERE username = ?) AND question_id = ?').run('analyst_06', labRow.question_id);
  db.prepare('DELETE FROM user_progress WHERE user_id = (SELECT id FROM users WHERE username = ?) AND lab_id = (SELECT id FROM labs WHERE slug = ?)').run('analyst_06', labRow.slug);

  const detail = await api(`/api/labs/${labRow.slug}`, { token });
  assert.equal(detail.status, 200);
  const question = detail.data.questions.find(q => q.id === labRow.question_id);
  assert.ok(question, 'question missing from lab detail');
  assert.ok(Array.isArray(question.hint_plan));
  // Unpurchased hints must never be shipped to the browser — the final hint is
  // a masked form of the correct answer. Availability is advertised via
  // max_hints; the text itself arrives one level at a time from POST /hint.
  assert.equal(question.hint_plan.length, 0, 'unused hints must not be sent to the client');
  assert.ok(question.max_hints >= 2, 'need progressive hints available');
  assert.equal(question.hints_allowed, true);
  assert.equal(question.hint, undefined, 'raw hint column must not be exposed');
  assert.equal(question.hint_levels, undefined, 'raw hint_levels column must not be exposed');

  const hint1 = await api(`/api/labs/${labRow.slug}/hint`, {
    method: 'POST',
    token,
    body: { question_id: labRow.question_id }
  });
  assert.equal(hint1.status, 200, JSON.stringify(hint1.data));
  assert.equal(hint1.data.hint_level, 1);
  assert.ok(hint1.data.remaining_points < labRow.points);
  assert.notEqual(hint1.data.hint, labRow.correct_answer);

  const hint2 = await api(`/api/labs/${labRow.slug}/hint`, {
    method: 'POST',
    token,
    body: { question_id: labRow.question_id }
  });
  assert.equal(hint2.status, 200, JSON.stringify(hint2.data));
  assert.equal(hint2.data.hint_level, 2);
  assert.ok(hint2.data.remaining_points <= hint1.data.remaining_points);
  assert.notEqual(hint2.data.hint, labRow.correct_answer);

  const correct = await api(`/api/labs/${labRow.slug}/submit`, {
    method: 'POST',
    token,
    body: { question_id: labRow.question_id, answer: labRow.correct_answer }
  });
  assert.equal(correct.status, 200, JSON.stringify(correct.data));
  assert.equal(correct.data.correct, true);
  assert.equal(correct.data.hints_used, 2);
  assert.equal(correct.data.pts, hint2.data.remaining_points);

  // Purchased hints come back on reload so the UI can redisplay them.
  const afterHints = await api(`/api/labs/${labRow.slug}`, { token });
  const reloaded = afterHints.data.questions.find(q => q.id === labRow.question_id);
  assert.equal(reloaded.hint_plan.length, 2, 'purchased hints should be returned');

  const repeatHint = await api(`/api/labs/${labRow.slug}/hint`, {
    method: 'POST',
    token,
    body: { question_id: labRow.question_id }
  });
  assert.equal(repeatHint.status, 200);
  assert.equal(repeatHint.data.already_completed, true);

  db.prepare('DELETE FROM user_answers WHERE user_id = (SELECT id FROM users WHERE username = ?) AND question_id = ?').run('analyst_06', labRow.question_id);
  db.prepare('DELETE FROM user_progress WHERE user_id = (SELECT id FROM users WHERE username = ?) AND lab_id = (SELECT id FROM labs WHERE slug = ?)').run('analyst_06', labRow.slug);
});

test('wrong-attempt lock requires a hint before another answer can score', async () => {
  const token = await login('analyst_07', 'Analyst@2024');
  const row = db.prepare(`SELECT l.slug, q.id AS question_id, q.points, q.correct_answer, q.options
    FROM labs l
    JOIN questions q ON q.lab_id = l.id
    WHERE q.answer_type='choice' AND q.options IS NOT NULL
    ORDER BY l.id ASC, q.order_index ASC
    LIMIT 1`).get();
  assert.ok(row, 'expected a choice question');

  const options = JSON.parse(row.options);
  const normalize = value => String(value).trim().match(/^([a-d])/i)?.[1].toLowerCase() || String(value).trim().toLowerCase();
  const wrong = options.find(opt => normalize(opt) !== normalize(row.correct_answer));
  assert.ok(wrong, 'expected at least one wrong option');

  db.prepare('DELETE FROM user_answers WHERE user_id = (SELECT id FROM users WHERE username = ?) AND question_id = ?').run('analyst_07', row.question_id);
  db.prepare('DELETE FROM user_progress WHERE user_id = (SELECT id FROM users WHERE username = ?) AND lab_id = (SELECT id FROM labs WHERE slug = ?)').run('analyst_07', row.slug);

  for (let i = 1; i <= 3; i++) {
    const wrongSubmit = await api(`/api/labs/${row.slug}/submit`, {
      method: 'POST',
      token,
      body: { question_id: row.question_id, answer: wrong }
    });
    assert.equal(wrongSubmit.status, 200, JSON.stringify(wrongSubmit.data));
    assert.equal(wrongSubmit.data.correct, false);
    assert.equal(wrongSubmit.data.wrong_count, i);
  }

  const blockedCorrect = await api(`/api/labs/${row.slug}/submit`, {
    method: 'POST',
    token,
    body: { question_id: row.question_id, answer: row.correct_answer }
  });
  assert.equal(blockedCorrect.status, 200, JSON.stringify(blockedCorrect.data));
  assert.equal(blockedCorrect.data.correct, false);
  assert.equal(blockedCorrect.data.locked, true);

  const hint = await api(`/api/labs/${row.slug}/hint`, {
    method: 'POST',
    token,
    body: { question_id: row.question_id }
  });
  assert.equal(hint.status, 200, JSON.stringify(hint.data));
  assert.equal(hint.data.hint_level, 1);

  const acceptedCorrect = await api(`/api/labs/${row.slug}/submit`, {
    method: 'POST',
    token,
    body: { question_id: row.question_id, answer: row.correct_answer }
  });
  assert.equal(acceptedCorrect.status, 200, JSON.stringify(acceptedCorrect.data));
  assert.equal(acceptedCorrect.data.correct, true);
  assert.equal(acceptedCorrect.data.wrong_count, 3);
  assert.equal(acceptedCorrect.data.pts, Math.max(0, row.points - 5 - 9));

  db.prepare('DELETE FROM user_answers WHERE user_id = (SELECT id FROM users WHERE username = ?) AND question_id = ?').run('analyst_07', row.question_id);
  db.prepare('DELETE FROM user_progress WHERE user_id = (SELECT id FROM users WHERE username = ?) AND lab_id = (SELECT id FROM labs WHERE slug = ?)').run('analyst_07', row.slug);
});

test('choice scoring does not collapse unlabeled options to their first letter', async () => {
  const token = await login('analyst_09', 'Analyst@2024');
  const slug = `choice-edge-${Date.now()}`;
  const insertLab = db.prepare(`INSERT INTO labs
    (slug,title,description,difficulty,category,points,alert_refs,order_index,is_visible,lab_id,session_tag)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  const insertQuestion = db.prepare(`INSERT INTO questions
    (lab_id,order_index,points,difficulty,answer_type,question,options,correct_answer,hint,hint_levels,explanation)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`);

  const cleanup = db.transaction((labId) => {
    db.prepare('DELETE FROM user_answers WHERE lab_id=?').run(labId);
    db.prepare('DELETE FROM user_progress WHERE lab_id=?').run(labId);
    db.prepare('DELETE FROM questions WHERE lab_id=?').run(labId);
    db.prepare('DELETE FROM labs WHERE id=?').run(labId);
  });

  const labInfo = insertLab.run(
    slug,
    'Choice Edge Regression',
    'Regression lab for unlabeled choice values.',
    'beginner',
    'Regression',
    20,
    '[]',
    9999,
    1,
    'REG-CHOICE-01',
    'Regression'
  );
  const labId = labInfo.lastInsertRowid;
  const qInfo = insertQuestion.run(
    labId,
    1,
    20,
    'beginner',
    'choice',
    'Which account is the target?',
    JSON.stringify(['admin', 'administrator', 'root', 'svc-backup']),
    'administrator',
    null,
    '[]',
    'Only administrator is correct.'
  );

  try {
    const wrong = await api(`/api/labs/${slug}/submit`, {
      method: 'POST',
      token,
      body: { question_id: qInfo.lastInsertRowid, answer: 'admin' }
    });
    assert.equal(wrong.status, 200, JSON.stringify(wrong.data));
    assert.equal(wrong.data.correct, false);

    const correct = await api(`/api/labs/${slug}/submit`, {
      method: 'POST',
      token,
      body: { question_id: qInfo.lastInsertRowid, answer: 'administrator' }
    });
    assert.equal(correct.status, 200, JSON.stringify(correct.data));
    assert.equal(correct.data.correct, true);
  } finally {
    cleanup(labId);
  }
});

test('concurrent analyst login and read flows succeed under classroom-sized burst', async () => {
  const users = Array.from({ length: 10 }, (_, i) => `analyst_${String(i + 1).padStart(2, '0')}`);
  const sessions = await Promise.all(users.map(async username => {
    const token = await login(username, 'Analyst@2024');
    const [me, alerts, labs] = await Promise.all([
      api('/api/me', { token }),
      api('/api/alerts?limit=20', { token }),
      api('/api/labs', { token }),
    ]);
    return { username, me, alerts, labs };
  }));

  for (const session of sessions) {
    assert.equal(session.me.status, 200, `${session.username} /api/me failed`);
    assert.equal(session.alerts.status, 200, `${session.username} /api/alerts failed`);
    assert.equal(session.labs.status, 200, `${session.username} /api/labs failed`);
    assert.ok(Array.isArray(session.alerts.data.alerts), `${session.username} alerts payload invalid`);
    assert.ok(Array.isArray(session.labs.data), `${session.username} labs payload invalid`);
  }
});

test('reseeding upgrades older questions tables missing hint_levels', async () => {
  const BetterSqlite = require('better-sqlite3');
  const tempDbPath = path.join(repoRoot, 'database', `diaas.reseed-test.${Date.now()}.db`);
  fs.copyFileSync(dbPath, tempDbPath);
  const tempDb = new BetterSqlite(tempDbPath);
  tempDb.exec(`
    DELETE FROM users WHERE role='analyst';
    DELETE FROM user_answers;
    DELETE FROM user_progress;
  `);
  tempDb.exec('DROP TABLE IF EXISTS questions');
  tempDb.exec(`CREATE TABLE questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lab_id INTEGER NOT NULL,
    order_index INTEGER DEFAULT 0,
    points INTEGER DEFAULT 20,
    difficulty TEXT DEFAULT \'medium\',
    answer_type TEXT DEFAULT \'choice\',
    question TEXT NOT NULL,
    options TEXT,
    correct_answer TEXT NOT NULL,
    hint TEXT,
    explanation TEXT
  )`);
  tempDb.close();

  execFileSync(process.execPath, ['database/seed.js'], {
    cwd: repoRoot,
    stdio: 'pipe',
    env: { ...process.env, DB_PATH: tempDbPath },
  });

  const seededDb = new BetterSqlite(tempDbPath, { readonly: true });
  const columns = seededDb.prepare('PRAGMA table_info(questions)').all();
  assert.ok(columns.some(col => col.name === 'hint_levels'), 'expected hint_levels column after reseed');

  const seededHintRow = seededDb.prepare(`SELECT q.hint_levels
    FROM questions q
    JOIN labs l ON l.id = q.lab_id
    WHERE l.slug = ?
    ORDER BY q.order_index ASC
    LIMIT 1`).get('soc-fundamentals');
  assert.ok(seededHintRow, 'expected reseeded questions');
  assert.equal(typeof seededHintRow.hint_levels, 'string');
  seededDb.close();
  fs.rmSync(tempDbPath, { force: true });
});
