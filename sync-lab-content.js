'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const DB = require('better-sqlite3');
const { applyCurriculumMetadataToLabs } = require('./database/curriculum-map');

const TECH_ASSESSMENT_EVIDENCE = [
  '[TECH ASSESSMENT - 4 SHORT EVIDENCE SNIPPETS]',
  'Knowledge questions do not require the snippets.',
  '',
  'SNIPPET 1 - PACKET CAPTURE',
  '',
  'No.  Source          Destination    Proto  Info',
  '1    203.0.113.50    10.0.0.12      TCP    49200 -> 22 [SYN]',
  '2    10.0.0.12       203.0.113.50   TCP    22 -> 49200 [SYN, ACK]',
  '3    203.0.113.50    10.0.0.12      TCP    49200 -> 22 [ACK]',
  '',
  'SNIPPET 2 - WINDOWS SECURITY EVENT',
  '',
  'EventID:         4625',
  'Date:            2024-03-10 09:14:33 UTC',
  'Computer:        WS-FINANCE-07',
  'TargetUserName:  j.harrison',
  'FailureReason:   Unknown user name or bad password',
  'IpAddress:       203.0.113.50',
  '',
  'SNIPPET 3 - LINUX AUTH.LOG',
  '',
  'Mar 10 09:15:01 web01 sshd[3812]: Failed password for root from 203.0.113.50 port 44201 ssh2',
  'Mar 10 09:15:03 web01 sshd[3812]: Failed password for admin from 203.0.113.50 port 44202 ssh2',
  'Mar 10 09:15:05 web01 sshd[3812]: Failed password for ubuntu from 203.0.113.50 port 44203 ssh2',
  '',
  'SNIPPET 4 - AWS CLOUDTRAIL RECORD',
  '',
  'eventName:             ListBuckets',
  'eventTime:             2024-03-10T09:18:42Z',
  'awsRegion:             ap-southeast-1',
  'sourceIPAddress:       203.0.113.50',
  'userIdentity.type:     IAMUser',
  'userIdentity.userName: dev-ci-runner',
].join('\n');

const TECH_ASSESSMENT_LAB = {
  slug: 'lab-s2-20',
  title: 'Capstone 1 — Tech Assessment',
  lab_id: 'S2-D5-L4',
  session_tag: 'S2-D5',
  description: 'A 150-minute assessment covering the four technology areas from Days 1 to 4. Ten questions test knowledge recall. Ten questions test your ability to read short log extracts. No SOC knowledge required.',
  difficulty: 'intermediate',
  category: 'SOC Operations',
  points: 100,
  alert_refs: '[]',
  evidence: TECH_ASSESSMENT_EVIDENCE,
  evidence_files: [],
  tools: [],
  is_visible: 1,
};

const TECH_ASSESSMENT_QUESTIONS = [
  ['SECTION 1 - NETWORKING\n\nKNOWLEDGE: What port number does SSH use?', '22', ['21', '22', '23', '25'], 'choice'],
  ['KNOWLEDGE: A firewall that tracks whether a packet belongs to an established connection is called what?', 'Stateful', ['Stateless', 'Stateful', 'Proxy', 'Packet-filter'], 'choice'],
  ['READING (use Snippet 1): Look at the Source column in the packet capture. What is the source IP address in row 1?', '203.0.113.50', null, 'text'],
  ['READING (use Snippet 1): Look at the Info column in row 1. What destination port is being probed?', '22', null, 'text'],
  ['READING (use Snippet 1): Look at row 2. What TCP flags did 10.0.0.12 send back?', 'SYN, ACK', ['SYN', 'SYN, ACK', 'RST, ACK', 'ACK'], 'choice'],
  ['SECTION 2 - WINDOWS OS\n\nKNOWLEDGE: Which Windows EventID records a successful logon?', '4624', ['4624', '4625', '4720', '4732'], 'choice'],
  ['KNOWLEDGE: Which Windows EventID records the creation of a new user account?', '4720', ['4688', '4698', '4720', '4732'], 'choice'],
  ['KNOWLEDGE: Which Registry hive stores settings specific to the currently logged-in user?', 'HKCU', ['HKLM', 'HKCU', 'HKCR', 'HKU'], 'choice'],
  ['READING (use Snippet 2): What is the EventID shown in the Windows event?', '4625', null, 'text'],
  ['READING (use Snippet 2): What is the value of the TargetUserName field?', 'j.harrison', null, 'text'],
  ['SECTION 3 - LINUX OS\n\nKNOWLEDGE: Which file on a Linux system contains the list of all user accounts?', '/etc/passwd', ['/etc/passwd', '/etc/shadow', '/var/log/auth.log', '/home/users'], 'choice'],
  ['KNOWLEDGE: Which command shows all running processes on a Linux system?', 'ps aux', ['ls -la', 'netstat -ano', 'ps aux', 'cat /proc'], 'choice'],
  ['KNOWLEDGE: Which directory on a Linux system contains the main log files such as auth.log?', '/var/log', ['/etc', '/var/log', '/tmp', '/home'], 'choice'],
  ['READING (use Snippet 3): What IP address appears after the word "from" in every auth.log line?', '203.0.113.50', null, 'text'],
  ['READING (use Snippet 3): How many lines in the auth.log snippet contain the word "Failed"?', '3', null, 'text'],
  ['SECTION 4 - CLOUD FUNDAMENTALS\n\nKNOWLEDGE: Which AWS service records every API call made in your account?', 'CloudTrail', ['CloudWatch', 'GuardDuty', 'CloudTrail', 'Config'], 'choice'],
  ['KNOWLEDGE: In AWS, what does IAM stand for?', 'Identity and Access Management', ['Internet Access Manager', 'Identity and Access Management', 'Infrastructure and Automation Module', 'Integrated Application Monitoring'], 'choice'],
  ['READING (use Snippet 4): What is the exact value of the eventName field?', 'ListBuckets', null, 'text'],
  ['READING (use Snippet 4): What is the value of the awsRegion field?', 'ap-southeast-1', null, 'text'],
  ['READING (use Snippet 4): What is the value of the sourceIPAddress field?', '203.0.113.50', null, 'text'],
].map(([question, correctAnswer, options, answerType], index) => ({
  lab_slug: 'lab-s2-20',
  order_index: index + 1,
  points: 5,
  difficulty: index < 5 ? 'beginner' : 'intermediate',
  answer_type: answerType,
  question,
  options,
  correct_answer: correctAnswer,
  hint: null,
  hint_levels: [],
  explanation: null,
}));

function applyCanonicalOverrides(labs, questions) {
  const canonicalLabs = labs.map(lab => (
    lab.slug === TECH_ASSESSMENT_LAB.slug
      ? { ...lab, ...TECH_ASSESSMENT_LAB, order_index: lab.order_index }
      : lab
  ));
  if (!canonicalLabs.some(lab => lab.slug === TECH_ASSESSMENT_LAB.slug)) {
    canonicalLabs.push(TECH_ASSESSMENT_LAB);
  }

  const canonicalQuestions = questions
    .filter(question => question.lab_slug !== TECH_ASSESSMENT_LAB.slug)
    .concat(TECH_ASSESSMENT_QUESTIONS);

  return { labs: canonicalLabs, questions: canonicalQuestions };
}

function extractArraySource(source, marker, { required = true } = {}) {
  const markerIndex = source.indexOf(marker);
  if (markerIndex === -1) {
    if (required) throw new Error(`Could not find ${marker}`);
    return null;
  }

  const start = source.indexOf('[', markerIndex);
  if (start === -1) throw new Error(`Could not find array start for ${marker}`);

  let depth = 0;
  let quote = null;
  let escaped = false;
  let lineComment = false;
  let blockComment = false;

  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1];

    if (lineComment) {
      if (ch === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (ch === '*' && next === '/') {
        blockComment = false;
        i++;
      }
      continue;
    }
    if (quote) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }

    if (ch === '/' && next === '/') {
      lineComment = true;
      i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      blockComment = true;
      i++;
      continue;
    }
    if (ch === '\'' || ch === '"' || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '[') depth++;
    if (ch === ']') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }

  throw new Error(`Could not find array end for ${marker}`);
}

function evalSeedArray(source, marker, options) {
  const arraySource = extractArraySource(source, marker, options);
  if (!arraySource) return [];
  return vm.runInNewContext(`(${arraySource})`, { JSON }, { timeout: 1000 });
}

function loadSeedContent() {
  const seedPath = path.join(__dirname, 'database', 'seed.js');
  const source = fs.readFileSync(seedPath, 'utf8');
  const alerts = evalSeedArray(source, 'const alerts =');
  const referenceMaterials = evalSeedArray(source, 'const labReferenceMaterials =', { required: false });
  const referenceBySlug = new Map(referenceMaterials.map(item => [item.slug, item.reference]));
  const labs = applyCurriculumMetadataToLabs(evalSeedArray(source, 'const labs =')).map(lab => ({
    ...lab,
    reference: lab.reference || referenceBySlug.get(lab.slug) || lab.reference,
  }));
  const questions = evalSeedArray(source, 'const questions =');
  const newLabQuestions = evalSeedArray(source, 'const newLabQuestions =', { required: false });
  const canonical = applyCanonicalOverrides(labs, questions.concat(newLabQuestions));
  return { alerts, labs: canonical.labs, questions: canonical.questions.map(rebalanceChoiceQuestion) };
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function jsonish(value) {
  if (value === undefined || value === null) return null;
  if (Array.isArray(value) || (typeof value === 'object' && value !== null)) {
    return JSON.stringify(value);
  }
  return value;
}

function optionsValue(value) {
  if (value === undefined || value === null || value === 'null') return null;
  return jsonish(value);
}

function parseChoiceOptions(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.map(opt => String(opt));
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(opt => String(opt)) : [];
  } catch {
    return [];
  }
}

function stripChoiceLabel(value) {
  return String(value || '').trim().replace(/^[A-Z](?:\)|\.|:\s+|\s+-\s+|\s+--?\s+)/i, '').trim();
}

function explicitChoiceLetter(value) {
  const text = String(value || '').trim();
  if (/^[a-d]$/i.test(text)) return text.toUpperCase();
  const labelled = text.match(/^([a-d])(?:\)|\.|:\s+|\s+-\s+|\s+--?\s+)/i);
  return labelled ? labelled[1].toUpperCase() : null;
}

function normalizedChoiceText(value) {
  return stripChoiceLabel(value).toLowerCase().replace(/\s+/g, ' ');
}

function answerTextForHint(question) {
  if (question.answer_type !== 'choice') return question.correct_answer;
  const options = parseChoiceOptions(question.options);
  const letter = explicitChoiceLetter(question.correct_answer);
  if (letter) {
    const direct = options.find(opt => explicitChoiceLetter(opt) === letter);
    if (direct) return stripChoiceLabel(direct);
    const idx = letter.charCodeAt(0) - 65;
    if (options[idx]) return stripChoiceLabel(options[idx]);
  }

  const wanted = normalizedChoiceText(question.correct_answer);
  const matched = options.find(opt => normalizedChoiceText(opt) === wanted);
  return stripChoiceLabel(matched || question.correct_answer);
}

function deterministicChoiceOffset(slug) {
  return String(slug || '').split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
}

function rebalanceChoiceQuestion(question) {
  const q = { ...question };
  if (q.answer_type !== 'choice') return q;
  const options = parseChoiceOptions(q.options);
  if (options.length < 2 || options.length > 4) return q;

  const letter = explicitChoiceLetter(q.correct_answer);
  let correctIdx = letter ? letter.charCodeAt(0) - 65 : -1;
  if (correctIdx < 0 || correctIdx >= options.length) {
    const wanted = normalizedChoiceText(q.correct_answer);
    correctIdx = options.findIndex(opt => normalizedChoiceText(opt) === wanted);
  }
  if (correctIdx < 0 || correctIdx >= options.length) return q;

  const targetIdx = (deterministicChoiceOffset(q.lab_slug) + Number(q.order_index || 0) - 1) % options.length;
  const plainOptions = options.map(stripChoiceLabel);
  const correctText = plainOptions[correctIdx];
  const remaining = plainOptions.filter((_, idx) => idx !== correctIdx);
  const arranged = [];
  for (let idx = 0; idx < options.length; idx++) {
    arranged[idx] = idx === targetIdx ? correctText : remaining.shift();
  }
  const labelled = arranged.map((text, idx) => `${String.fromCharCode(65 + idx)}) ${text}`);
  q.options = JSON.stringify(labelled);
  q.correct_answer = labelled[targetIdx];
  return q;
}

function maskAnswer(answer) {
  return String(answer).trim().split(/(\s+)/).map(token => {
    if (/^\s+$/.test(token)) return token;
    if (token.length <= 1) return token;
    if (token.length === 2) return `${token[0]}_`;
    return token[0] + ' ' + Array.from({ length: token.length - 1 }, () => '_').join(' ');
  }).join('');
}

function normalizedHintText(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

// isExamLab: exam labs are single-attempt with no hints, so no hint content is
// generated for them. The auto-generated fallback below is a masked form of the
// correct answer, which must never be attached to an exam question.
function hintLevelsValue(question, isExamLab = false) {
  const primaryHint = normalizedHintText(question.hint);
  const levels = [];
  const seen = new Set(primaryHint ? [primaryHint] : []);

  if (isExamLab) return JSON.stringify([]);

  if (Array.isArray(question.hint_levels) && question.hint_levels.length) {
    for (const hint of question.hint_levels) {
      const text = String(hint || '').trim();
      const key = normalizedHintText(text);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      levels.push(text);
    }
    return JSON.stringify(levels);
  }

  const answerForHint = answerTextForHint(question);
  if (answerForHint) {
    levels.push(`The correct answer matches this pattern: ${maskAnswer(answerForHint)}`);
  }
  return JSON.stringify(levels);
}

function syncLabContent({ quiet = false, dbPath = path.join(__dirname, 'database', 'diaas.db') } = {}) {
  const { alerts, labs, questions } = loadSeedContent();
  const db = new DB(dbPath);
  db.pragma('journal_mode = WAL');
  try { db.prepare('ALTER TABLE labs ADD COLUMN reference TEXT').run(); } catch {}

  const upsertAlert = db.prepare(`INSERT INTO soc_alerts
    (id,severity,category,title,source,host,src_ip,dst_ip,username,process,event_id,
     mitre_tactic,mitre_technique,status,timestamp,description,raw_log,iocs,timeline,network_flow,recommendations)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      severity=excluded.severity,
      category=excluded.category,
      title=excluded.title,
      source=excluded.source,
      host=excluded.host,
      src_ip=excluded.src_ip,
      dst_ip=excluded.dst_ip,
      username=excluded.username,
      process=excluded.process,
      event_id=excluded.event_id,
      mitre_tactic=excluded.mitre_tactic,
      mitre_technique=excluded.mitre_technique,
      status=COALESCE(soc_alerts.status, excluded.status),
      timestamp=excluded.timestamp,
      description=excluded.description,
      raw_log=excluded.raw_log,
      iocs=excluded.iocs,
      timeline=excluded.timeline,
      network_flow=excluded.network_flow,
      recommendations=excluded.recommendations`);

  const insertLab = db.prepare(`INSERT INTO labs
    (slug,title,lab_id,session_tag,description,difficulty,category,points,alert_refs,order_index,is_visible,evidence,reference,evidence_files,tools,is_exam)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);

  const updateQuestion = db.prepare(`UPDATE questions SET
      points=?, difficulty=?, answer_type=?, question=?, options=?, correct_answer=?,
      hint=?, hint_levels=?, explanation=?
    WHERE lab_id=? AND order_index=?`);
  const insertQuestion = db.prepare(`INSERT INTO questions
      (lab_id,order_index,points,difficulty,answer_type,question,options,correct_answer,hint,hint_levels,explanation)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`);

  const summary = db.transaction(() => {
    let alertsUpdated = 0;
    let alertsInserted = 0;
    let labsUpdated = 0;
    let labsInserted = 0;
    let questionsUpdated = 0;
    let questionsInserted = 0;

    const alertExists = db.prepare('SELECT 1 FROM soc_alerts WHERE id=?');
    for (const alert of alerts) {
      if (!alert.id) continue;
      const existed = !!alertExists.get(alert.id);
      upsertAlert.run(
        alert.id,
        alert.severity || 'low',
        alert.category || 'General',
        alert.title || alert.id,
        alert.source || null,
        alert.host || null,
        alert.src_ip || null,
        alert.dst_ip || null,
        alert.username || alert.user || null,
        alert.process || null,
        alert.event_id || null,
        alert.mitre_tactic || null,
        alert.mitre_technique || null,
        alert.status || 'open',
        alert.timestamp || null,
        alert.description || null,
        alert.raw_log || null,
        alert.iocs || null,
        alert.timeline || null,
        alert.network_flow || null,
        alert.recommendations || null
      );
      if (existed) alertsUpdated++;
      else alertsInserted++;
    }

    for (const lab of labs) {
      if (!lab.slug) continue;

      const fields = [];
      const values = [];
      for (const field of ['title', 'lab_id', 'session_tag', 'description', 'difficulty', 'category', 'points', 'alert_refs', 'order_index', 'is_visible']) {
        if (hasOwn(lab, field)) {
          fields.push(`${field}=?`);
          values.push(field === 'alert_refs' ? jsonish(lab[field]) : lab[field]);
        }
      }
      for (const field of ['evidence', 'reference', 'evidence_files', 'tools', 'is_exam']) {
        if (hasOwn(lab, field)) {
          fields.push(`${field}=?`);
          values.push(['evidence_files', 'tools'].includes(field) ? jsonish(lab[field]) : lab[field]);
        }
      }

      const existing = db.prepare('SELECT id FROM labs WHERE slug=?').get(lab.slug);
      if (existing) {
        if (fields.length) {
          const result = db.prepare(`UPDATE labs SET ${fields.join(', ')} WHERE slug=?`).run(...values, lab.slug);
          labsUpdated += result.changes;
        }
      } else {
        insertLab.run(
          lab.slug,
          lab.title || lab.slug,
          lab.lab_id || null,
          lab.session_tag || null,
          lab.description || '',
          lab.difficulty || 'beginner',
          lab.category || 'General',
          lab.points || 100,
          hasOwn(lab, 'alert_refs') ? jsonish(lab.alert_refs) : '[]',
          lab.order_index || 0,
          hasOwn(lab, 'is_visible') ? lab.is_visible : 1,
          hasOwn(lab, 'evidence') ? lab.evidence : null,
          hasOwn(lab, 'reference') ? lab.reference : null,
          hasOwn(lab, 'evidence_files') ? jsonish(lab.evidence_files) : null,
          hasOwn(lab, 'tools') ? jsonish(lab.tools) : null,
          hasOwn(lab, 'is_exam') ? lab.is_exam : 0
        );
        labsInserted++;
      }
    }

    const labRows = db.prepare('SELECT id, slug, is_exam FROM labs').all();
    const labMap = new Map(labRows.map(row => [row.slug, row.id]));
    const examLabIds = new Set(labRows.filter(row => Number(row.is_exam) === 1).map(row => row.id));

    for (const q of questions) {
      const labId = labMap.get(q.lab_slug);
      if (!labId) continue;
      const isExamLab = examLabIds.has(labId);

      const row = [
        q.points || 20,
        q.difficulty || 'medium',
        q.answer_type || 'choice',
        q.question,
        optionsValue(q.options),
        String(q.correct_answer),
        isExamLab ? null : (q.hint || null),
        hintLevelsValue(q, isExamLab),
        q.explanation || null,
      ];
      const result = updateQuestion.run(...row, labId, q.order_index);
      if (result.changes > 0) {
        questionsUpdated += result.changes;
      } else {
        insertQuestion.run(labId, q.order_index, ...row);
        questionsInserted++;
      }
    }

    db.prepare(`
      UPDATE labs
      SET points = (
        SELECT COALESCE(SUM(points), labs.points)
        FROM questions
        WHERE questions.lab_id = labs.id
      )
      WHERE COALESCE(is_exam, 0) = 0
        AND (is_visible = 1 OR is_visible IS NULL)
        AND EXISTS (SELECT 1 FROM questions WHERE questions.lab_id = labs.id)
    `).run();

    return { alertsUpdated, alertsInserted, labsUpdated, labsInserted, questionsUpdated, questionsInserted };
  })();

  db.close();
  if (!quiet) {
    console.log(`  ✓ Seeded SOC alerts synced (${summary.alertsUpdated} alerts updated, ${summary.alertsInserted} inserted)`);
    console.log(`  ✓ Seeded lab content synced (${summary.labsUpdated} labs updated, ${summary.labsInserted} inserted)`);
    console.log(`  ✓ Seeded question content synced (${summary.questionsUpdated} rows updated, ${summary.questionsInserted} inserted)`);
  }
  return summary;
}

if (require.main === module) {
  syncLabContent();
}

module.exports = { syncLabContent, loadSeedContent };
