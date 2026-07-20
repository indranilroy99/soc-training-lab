'use strict';

const { db } = require('../db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { ok, badRequest, notFound } = require('../middleware/response');
const { parseBody } = require('../middleware/security');
const { sanitize, requireInt } = require('../middleware/validate');

const FAQ_TOPICS = new Set([
  'Lab question', 'Assessment access', 'Alert triage',
  'Evidence file', 'Submission help', 'UI issue', 'General',
]);
const FAQ_STATUSES = new Set(['open', 'answered', 'closed']);
const MAX_OPEN_QUESTIONS = 10; // per-analyst spam guard

function serializeQuestion(row) {
  return {
    id: row.id,
    topic: row.topic,
    question: row.question,
    context_page: row.context_page || null,
    context_lab: row.context_lab || null,
    status: row.status,
    answer: row.answer || null,
    answered_at: row.answered_at || null,
    created_at: row.created_at,
  };
}

// POST /api/faq/questions
async function submitQuestion(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  const body = await parseBody(req);

  const question = sanitize(String(body.question || '')).trim().slice(0, 2000);
  if (!question) return badRequest(res, 'question is required');

  const rawTopic = sanitize(String(body.topic || 'General')).trim();
  const topic = FAQ_TOPICS.has(rawTopic) ? rawTopic : 'General';
  const contextPage = body.context_page ? sanitize(String(body.context_page)).slice(0, 64) : null;
  const contextLab  = body.context_lab  ? sanitize(String(body.context_lab)).slice(0, 128) : null;

  const openCount = db.prepare(
    `SELECT COUNT(*) AS c FROM faq_questions WHERE user_id=? AND status='open'`
  ).get(user.id).c;
  if (openCount >= MAX_OPEN_QUESTIONS) {
    return badRequest(res, 'You already have several unanswered questions. Please wait for your instructor to respond.');
  }

  const result = db.prepare(
    `INSERT INTO faq_questions (user_id, topic, question, context_page, context_lab)
     VALUES (?,?,?,?,?)`
  ).run(user.id, topic, question, contextPage, contextLab);

  const row = db.prepare(`SELECT * FROM faq_questions WHERE id=?`).get(result.lastInsertRowid);
  return ok(res, { submitted: true, question: serializeQuestion(row) });
}

// GET /api/faq/questions — the caller's own questions
function listMyQuestions(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  const rows = db.prepare(
    `SELECT * FROM faq_questions WHERE user_id=? ORDER BY created_at DESC, id DESC LIMIT 50`
  ).all(user.id);
  return ok(res, { questions: rows.map(serializeQuestion) });
}

// GET /api/admin/faq/questions
function adminListQuestions(req, res) {
  const user = requireAdmin(req, res); if (!user) return;
  const rows = db.prepare(
    `SELECT q.*, u.username, u.display_name
       FROM faq_questions q
       JOIN users u ON u.id = q.user_id
      ORDER BY CASE q.status WHEN 'open' THEN 0 WHEN 'answered' THEN 1 ELSE 2 END,
               q.created_at DESC, q.id DESC
      LIMIT 200`
  ).all();
  return ok(res, {
    questions: rows.map(row => ({
      ...serializeQuestion(row),
      username: row.username,
      display_name: row.display_name || null,
    })),
  });
}

// PUT /api/admin/faq/questions/:id — answer and/or change status
async function adminUpdateQuestion(req, res, id) {
  const user = requireAdmin(req, res); if (!user) return;
  const idErr = requireInt(id, 'id', { min: 1 });
  if (idErr) return badRequest(res, idErr);

  const row = db.prepare(`SELECT * FROM faq_questions WHERE id=?`).get(id);
  if (!row) return notFound(res, 'Question not found');

  const body = await parseBody(req);
  // Empty-after-trim answers are treated as absent — '' binds as NOT NULL in
  // SQLite and would silently wipe a stored answer.
  const answer = body.answer !== undefined
    ? (sanitize(String(body.answer || '')).trim().slice(0, 4000) || null)
    : null;
  let status = body.status !== undefined ? String(body.status) : null;
  if (status && !FAQ_STATUSES.has(status)) return badRequest(res, 'Invalid status');
  if (!status && answer) status = 'answered';
  if (!status && answer === null) return badRequest(res, 'answer or status is required');

  db.prepare(
    `UPDATE faq_questions
        SET answer      = CASE WHEN ? IS NOT NULL THEN ? ELSE answer END,
            status      = COALESCE(?, status),
            answered_by = CASE WHEN ? IS NOT NULL THEN ? ELSE answered_by END,
            answered_at = CASE WHEN ? IS NOT NULL THEN datetime('now') ELSE answered_at END
      WHERE id=?`
  ).run(answer, answer, status, answer, user.id, answer, id);

  const updated = db.prepare(`SELECT * FROM faq_questions WHERE id=?`).get(id);
  return ok(res, { updated: true, question: serializeQuestion(updated) });
}

module.exports = { submitQuestion, listMyQuestions, adminListQuestions, adminUpdateQuestion };
