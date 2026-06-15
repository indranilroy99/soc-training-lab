'use strict';

// ── User services ─────────────────────────────────────────────────────────
// All user-related DB queries extracted from server.js.

const { db } = require('../db');
const { findRankInfo } = require('./ranking');

// ── Score ─────────────────────────────────────────────────────────────────
function getUserTotalScore(userId) {
  const lab = db.prepare(
    `SELECT COALESCE(SUM(pts_awarded),0) as total
     FROM user_answers WHERE user_id=? AND is_correct=1`
  ).get(userId);
  const closure = db.prepare(
    `SELECT COALESCE(SUM(points_awarded),0) as total
     FROM alert_closures WHERE user_id=? AND is_correct=1`
  ).get(userId);
  return (lab?.total || 0) + (closure?.total || 0);
}

// ── Rank ──────────────────────────────────────────────────────────────────
function getUserRank(userId) {
  return getUserRankInfo(userId).rank;
}

function getUserRankInfo(userId) {
  const scores = db.prepare(
    `SELECT u.id,
            COALESCE(lab.total,0) + COALESCE(closure.total,0) as total
     FROM users u
     LEFT JOIN (
       SELECT user_id, SUM(pts_awarded) as total
       FROM user_answers WHERE is_correct=1 GROUP BY user_id
     ) lab ON lab.user_id = u.id
     LEFT JOIN (
       SELECT user_id, SUM(points_awarded) as total
       FROM alert_closures WHERE is_correct=1 GROUP BY user_id
     ) closure ON closure.user_id = u.id
     WHERE u.role='analyst' AND u.is_active=1
     ORDER BY total DESC, u.username ASC`
  ).all();
  return findRankInfo(scores, userId, 'total');
}

// ── Alert state ───────────────────────────────────────────────────────────
function getUserAlertStatus(userId, alertId, fallback = 'open') {
  const row = db.prepare(
    `SELECT status FROM user_alert_state WHERE user_id=? AND alert_id=?`
  ).get(userId, alertId);
  return row?.status || fallback;
}

function setUserAlertStatus(userId, alertId, status) {
  db.prepare(
    `INSERT INTO user_alert_state (user_id, alert_id, status, updated_at)
     VALUES (?,?,?,?)
     ON CONFLICT(user_id, alert_id) DO UPDATE SET
       status=excluded.status, updated_at=excluded.updated_at`
  ).run(userId, alertId, status, new Date().toISOString());
}

// ── Hint helpers ──────────────────────────────────────────────────────────
function buildMaskedAnswer(answer) {
  return String(answer || '').trim().split(/(\s+)/).map(token => {
    if (/^\s+$/.test(token)) return token;
    if (token.length <= 1) return token;
    if (token.length === 2) return token[0] + '_';
    return token[0] + ' ' + Array.from({ length: token.length - 1 }, () => '_').join(' ');
  }).join('');
}

function normalizeHintText(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function parseQuestionOptions(raw) {
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(parsed) ? parsed.map(opt => String(opt)) : [];
  } catch {
    return [];
  }
}

function stripChoiceLabel(value) {
  return String(value || '').trim().replace(/^[a-z](?:\)|\.|:\s+|\s+-\s+|\s+--?\s+)/i, '').trim();
}

function explicitChoiceLetter(value) {
  const text = String(value || '').trim();
  if (/^[a-z]$/i.test(text)) return text.toLowerCase();
  const labelled = text.match(/^([a-z])(?:\)|\.|:\s+|\s+-\s+|\s+--?\s+)/i);
  return labelled ? labelled[1].toLowerCase() : null;
}

function resolveAnswerForHint(question) {
  const answer = String(question?.correct_answer || '').trim();
  if (question?.answer_type !== 'choice') return answer;

  const options = parseQuestionOptions(question.options);
  if (!options.length) return answer;

  const letter = explicitChoiceLetter(answer);
  if (letter) {
    const direct = options.find(opt => explicitChoiceLetter(opt) === letter);
    if (direct) return stripChoiceLabel(direct);
    const idx = letter.charCodeAt(0) - 97;
    if (options[idx]) return stripChoiceLabel(options[idx]);
  }

  const normalizedAnswer = normalizeHintText(stripChoiceLabel(answer));
  const matched = options.find(opt => normalizeHintText(stripChoiceLabel(opt)) === normalizedAnswer);
  return stripChoiceLabel(matched || answer);
}

function collectConfiguredHints(question) {
  let levels = [];
  try { levels = question?.hint_levels ? JSON.parse(question.hint_levels) : []; } catch { levels = []; }
  const rawHints = [
    question?.hint,
    ...(Array.isArray(levels) ? levels : []),
  ];

  const unique = [];
  const seen = new Set();
  for (const hint of rawHints) {
    const text = String(hint || '').trim();
    const key = normalizeHintText(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(text);
  }
  return unique;
}

function addUniqueHint(plan, hint) {
  const text = String(hint || '').trim();
  if (!text) return false;
  const key = normalizeHintText(text);
  if (!key || plan.some(existing => normalizeHintText(existing) === key)) return false;
  plan.push(text);
  return true;
}

function targetReference(question) {
  const prompt = String(question?.question || '');
  const alertFromPrompt = prompt.match(/\bALT-\d+\b/i)?.[0];
  if (question?.alert_ref) return question.alert_ref;
  if (alertFromPrompt) return alertFromPrompt.toUpperCase();
  const fileFromPrompt = prompt.match(/\b[\w.-]+\.(?:log|json|pcap|eml|txt|csv|xlsx?|docx?|pdf|exe|xlsm)\b/i)?.[0];
  return fileFromPrompt || '';
}

function buildOrientationHint(question) {
  const target = targetReference(question);
  if (target) {
    return `Start with ${target}. Identify the specific field, file, or behavior the question asks about before choosing an answer.`;
  }
  if (question?.answer_type === 'choice') {
    return 'Read every option against all facts in the prompt, then discard answers that only match one clue or add assumptions not shown.';
  }
  return 'Use the referenced evidence or command output and copy the exact value requested, preserving spelling, punctuation, and casing.';
}

function buildInvestigationHint(question) {
  const prompt = String(question?.question || '').toLowerCase();
  if (/source ip|src_ip|destination ip|dst_ip|\bip address\b|port|north-south|east-west|rfc1918|nat/.test(prompt)) {
    return 'Focus on source, destination, port, and traffic direction. Decide whether each address is internal, public, or translated before answering.';
  }
  if (/process|parent|commandline|command line|powershell|cmd\.exe|sysmon|eventid|event id|lsass|winword|bash|cron|service/.test(prompt)) {
    return 'Trace the process chain and command line fields carefully; parent process, child process, path, and timing usually identify the technique.';
  }
  if (/hash|md5|sha1|sha256|yara|strings|file extension|filename|embedded|macro|vba|pdf|pe/.test(prompt)) {
    return 'For file-analysis questions, verify the exact hash, filename, string, or format marker from the artefact instead of relying on memory.';
  }
  if (/dns|domain|url|sni|certificate|spf|dkim|dmarc|email|phish|header|reply-to/.test(prompt)) {
    return 'Parse names and headers carefully: domains read right-to-left, authentication results have separate meanings, and lookalike values matter.';
  }
  if (/cloudtrail|aws|s3|iam|eventname|api|bucket|role|access key/.test(prompt)) {
    return 'In cloud evidence, anchor on eventName, userIdentity, sourceIPAddress, bucket or role names, then map the sequence of API actions.';
  }
  if (/mitre|att&ck|technique|tactic|kill chain|nist|diamond model|picerl/.test(prompt)) {
    return 'Map the observed behavior to the framework definition, not just the label; the right answer must explain why that phase or technique fits.';
  }
  if (question?.answer_type === 'choice') {
    return 'The strongest option should explain both the observed evidence and the security concept; eliminate choices that are generic or only partly true.';
  }
  return 'Look for the most precise indicator in the evidence: exact field names, timestamps, commands, usernames, paths, or IDs usually decide the answer.';
}

function buildFinalHint(question) {
  const answer = resolveAnswerForHint(question);
  if (!answer) {
    return 'Re-check the question wording and evidence side by side; the expected answer is the most specific value or conclusion requested.';
  }
  if (question?.answer_type === 'choice' && answer.length <= 2) {
    return 'The correct option is the one that fully explains the evidence in the prompt; use the option text, not only the letter.';
  }
  return `The correct answer matches this pattern: ${buildMaskedAnswer(answer)}`;
}

function isGeneratedPatternHint(hint) {
  return /^the correct answer matches this pattern:/i.test(String(hint || '').trim());
}

function getHintPlan(question) {
  const configured = collectConfiguredHints(question);
  const patternHints = configured.filter(isGeneratedPatternHint);
  const contentHints = configured.filter(hint => !isGeneratedPatternHint(hint));
  const plan = [];

  addUniqueHint(plan, contentHints[0] || buildOrientationHint(question));
  addUniqueHint(plan, contentHints[1] || buildInvestigationHint(question));
  addUniqueHint(plan, contentHints[2] || patternHints[0] || buildFinalHint(question));

  const fallbacks = [
    buildOrientationHint(question),
    buildInvestigationHint(question),
    buildFinalHint(question),
    'Cross-check the prompt against the evidence and focus on the exact indicator, field, or behavior being requested.',
  ];
  for (const fallback of fallbacks) {
    if (plan.length >= 3) break;
    addUniqueHint(plan, fallback);
  }

  return plan.slice(0, 3);
}

function getHintPenalty(basePoints, hintCount) {
  const pts = Math.max(0, parseInt(basePoints) || 0);
  if (hintCount <= 0) return pts;
  if (hintCount === 1) return Math.max(0, pts - 5);
  if (hintCount === 2) return Math.max(0, pts - 15);
  return 0;
}

function getWrongAttemptPenalty(basePoints, wrongCount) {
  const pts = Math.max(0, parseInt(basePoints) || 0);
  return Math.max(0, pts - Math.min(wrongCount, 3) * 3);
}

module.exports = {
  getUserTotalScore,
  getUserRank,
  getUserRankInfo,
  getUserAlertStatus,
  setUserAlertStatus,
  buildMaskedAnswer,
  getHintPlan,
  getHintPenalty,
  getWrongAttemptPenalty,
};
