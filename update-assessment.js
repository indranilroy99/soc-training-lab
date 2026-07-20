'use strict';
// Capstone 1 — Tech Assessment (lab-s2-20)
// Replaces old alert-based questions with 20 curriculum-aligned questions
// 10 knowledge MC + 10 short evidence reading questions

const path = require('path');
const DB   = require('better-sqlite3');
const { assertSafeToRewriteLab } = require('./services/maintenance_guard');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');

const EVIDENCE = [
  '[TECH ASSESSMENT \u2014 4 SHORT EVIDENCE SNIPPETS]',
  'Knowledge questions do not require the snippets.',
  '',
  '\u2501'.repeat(49),
  'SNIPPET 1 \u2014 PACKET CAPTURE',
  '\u2501'.repeat(49),
  '',
  'No.  Source          Destination    Proto  Info',
  '1    203.0.113.50    10.0.0.12      TCP    49200 \u2192 22 [SYN]',
  '2    10.0.0.12       203.0.113.50   TCP    22 \u2192 49200 [SYN, ACK]',
  '3    203.0.113.50    10.0.0.12      TCP    49200 \u2192 22 [ACK]',
  '',
  '\u2501'.repeat(49),
  'SNIPPET 2 \u2014 WINDOWS SECURITY EVENT',
  '\u2501'.repeat(49),
  '',
  'EventID:         4625',
  'Date:            2024-03-10 09:14:33 UTC',
  'Computer:        WS-FINANCE-07',
  'TargetUserName:  j.harrison',
  'FailureReason:   Unknown user name or bad password',
  'IpAddress:       203.0.113.50',
  '',
  '\u2501'.repeat(49),
  'SNIPPET 3 \u2014 LINUX AUTH.LOG',
  '\u2501'.repeat(49),
  '',
  'Mar 10 09:15:01 web01 sshd[3812]: Failed password for root from 203.0.113.50 port 44201 ssh2',
  'Mar 10 09:15:03 web01 sshd[3812]: Failed password for admin from 203.0.113.50 port 44202 ssh2',
  'Mar 10 09:15:05 web01 sshd[3812]: Failed password for ubuntu from 203.0.113.50 port 44203 ssh2',
  '',
  '\u2501'.repeat(49),
  'SNIPPET 4 \u2014 AWS CLOUDTRAIL RECORD',
  '\u2501'.repeat(49),
  '',
  'eventName:             ListBuckets',
  'eventTime:             2024-03-10T09:18:42Z',
  'awsRegion:             ap-southeast-1',
  'sourceIPAddress:       203.0.113.50',
  'userIdentity.type:     IAMUser',
  'userIdentity.userName: dev-ci-runner',
].join('\n');

const QUESTIONS = [
  // SECTION 1 — NETWORKING (2 knowledge + 3 reading)
  [1, 5,'beginner','choice',
   'SECTION 1 \u2014 NETWORKING\n\nKNOWLEDGE: What port number does SSH use?',
   '22', '["21","22","23","25"]'],
  [2, 5,'beginner','choice',
   'KNOWLEDGE: A firewall that tracks whether a packet belongs to an established connection is called what?',
   'Stateful', '["Stateless","Stateful","Proxy","Packet-filter"]'],
  [3, 5,'beginner','text',
   'READING (use Snippet 1): Look at the Source column in the packet capture. What is the source IP address in row 1?',
   '203.0.113.50', null],
  [4, 5,'beginner','text',
   'READING (use Snippet 1): Look at the Info column in row 1. What destination port is being probed?',
   '22', null],
  [5, 5,'beginner','choice',
   'READING (use Snippet 1): Look at row 2. What TCP flags did 10.0.0.12 send back?',
   'SYN, ACK', '["SYN","SYN, ACK","RST, ACK","ACK"]'],

  // SECTION 2 — WINDOWS OS (3 knowledge + 2 reading)
  [6, 5,'beginner','choice',
   'SECTION 2 \u2014 WINDOWS OS\n\nKNOWLEDGE: Which Windows EventID records a successful logon?',
   '4624', '["4624","4625","4720","4732"]'],
  [7, 5,'beginner','choice',
   'KNOWLEDGE: Which Windows EventID records the creation of a new user account?',
   '4720', '["4688","4698","4720","4732"]'],
  [8, 5,'beginner','choice',
   'KNOWLEDGE: Which Registry hive stores settings specific to the currently logged-in user?',
   'HKCU', '["HKLM","HKCU","HKCR","HKU"]'],
  [9, 5,'beginner','text',
   'READING (use Snippet 2): What is the EventID shown in the Windows event?',
   '4625', null],
  [10,5,'beginner','text',
   'READING (use Snippet 2): What is the value of the TargetUserName field?',
   'j.harrison', null],

  // SECTION 3 — LINUX OS (3 knowledge + 2 reading)
  [11,5,'beginner','choice',
   'SECTION 3 \u2014 LINUX OS\n\nKNOWLEDGE: Which file on a Linux system contains the list of all user accounts?',
   '/etc/passwd', '["/etc/passwd","/etc/shadow","/var/log/auth.log","/home/users"]'],
  [12,5,'beginner','choice',
   'KNOWLEDGE: Which command shows all running processes on a Linux system?',
   'ps aux', '["ls -la","netstat -ano","ps aux","cat /proc"]'],
  [13,5,'beginner','choice',
   'KNOWLEDGE: Which directory on a Linux system contains the main log files such as auth.log?',
   '/var/log', '["/etc","/var/log","/tmp","/home"]'],
  [14,5,'beginner','text',
   'READING (use Snippet 3): What IP address appears after the word "from" in every auth.log line?',
   '203.0.113.50', null],
  [15,5,'beginner','text',
   'READING (use Snippet 3): How many lines in the auth.log snippet contain the word "Failed"?',
   '3', null],

  // SECTION 4 — CLOUD FUNDAMENTALS (2 knowledge + 3 reading)
  [16,5,'beginner','choice',
   'SECTION 4 \u2014 CLOUD FUNDAMENTALS\n\nKNOWLEDGE: Which AWS service records every API call made in your account?',
   'CloudTrail', '["CloudWatch","GuardDuty","CloudTrail","Config"]'],
  [17,5,'beginner','choice',
   'KNOWLEDGE: In AWS, what does IAM stand for?',
   'Identity and Access Management',
   '["Internet Access Manager","Identity and Access Management","Infrastructure and Automation Module","Integrated Application Monitoring"]'],
  [18,5,'beginner','text',
   'READING (use Snippet 4): What is the exact value of the eventName field?',
   'ListBuckets', null],
  [19,5,'beginner','text',
   'READING (use Snippet 4): What is the value of the awsRegion field?',
   'ap-southeast-1', null],
  [20,5,'beginner','text',
   'READING (use Snippet 4): What is the value of the sourceIPAddress field?',
   '203.0.113.50', null],
];

const labRow = db.prepare("SELECT id FROM labs WHERE slug='lab-s2-20'").get();
if (!labRow) {
  console.log('  \u26a0 lab-s2-20 not found in database — run seed.js first');
  db.close();
  process.exit(0);
}

db.transaction(() => {
  // Update lab metadata
  db.prepare(
    "UPDATE labs SET description=?, evidence=?, points=100, difficulty='intermediate', alert_refs='[]' WHERE slug='lab-s2-20'"
  ).run(
    'A 150-minute assessment covering the four technology areas from Days 1 to 4. ' +
    'Ten questions test knowledge recall. Ten questions test your ability to read ' +
    'short log extracts. No SOC knowledge required.',
    EVIDENCE
  );

  // Replace all questions. This DELETE cascades to user_answers and
  // draft_answers, so refuse to run once trainees have been graded.
  if (!assertSafeToRewriteLab(db, labRow.id, 'Tech Assessment (lab-s2-20)')) return;
  db.prepare('DELETE FROM questions WHERE lab_id=?').run(labRow.id);
  const ins = db.prepare(
    'INSERT INTO questions (lab_id,order_index,points,difficulty,answer_type,question,correct_answer,options,hint,hint_levels) VALUES (?,?,?,?,?,?,?,?,null,null)'
  );
  for (const [order,pts,diff,atype,q,ans,opts] of QUESTIONS) {
    ins.run(labRow.id, order, pts, diff, atype, q, ans, opts);
  }
})();

console.log('  \u2713 Tech Assessment updated: 20 questions (10 knowledge MC + 10 short reading)');
console.log('  \u2713 Evidence: 4 tiny snippets (PCAP / Windows event / auth.log / CloudTrail)');
db.close();
