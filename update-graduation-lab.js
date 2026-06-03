'use strict';
// Graduation Capstone migration:
//   Theory questions (was Q15-54) → Q1-40
//   Practical questions (was Q1-14) → Q41-54
//   Lab: 525 pts, is_exam=1
//   soc-theory-exam: hidden

const path = require('path');
const DB   = require('better-sqlite3');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');

const gradLab   = db.prepare("SELECT id FROM labs WHERE slug='graduation-capstone'").get();
const theoryLab = db.prepare("SELECT id FROM labs WHERE slug='soc-theory-exam'").get();

if (!gradLab) {
  console.log('  \u26a0 graduation-capstone not found — run seed.js first');
  db.close(); process.exit(0);
}

db.transaction(() => {
  // ── Step 1: Move any remaining soc-theory-exam questions into graduation-capstone ──
  if (theoryLab) {
    const remaining = db.prepare(
      'SELECT COUNT(*) AS c FROM questions WHERE lab_id=?'
    ).get(theoryLab.id).c;
    if (remaining > 0) {
      // Re-assign to graduation-capstone with temp order_index to avoid conflicts
      db.prepare('UPDATE questions SET lab_id=?, order_index=order_index+1000 WHERE lab_id=?')
        .run(gradLab.id, theoryLab.id);
      console.log(`  \u2713 Moved ${remaining} remaining theory questions to graduation-capstone`);
    }
    db.prepare("UPDATE labs SET is_visible=0 WHERE slug='soc-theory-exam'").run();
  }

  // ── Step 2: Get all graduation-capstone questions ─────────────────────────
  const allQs = db.prepare(
    'SELECT id, order_index FROM questions WHERE lab_id=? ORDER BY order_index'
  ).all(gradLab.id);

  if (allQs.length === 0) {
    console.log('  \u26a0 No questions found for graduation-capstone');
    return;
  }

  // Determine current state based on order_index range
  // After seed.js: theory is 1-40, practical is 41-54
  // After old migration: theory was 15-54, practical was 1-14, or temp 1000+
  const maxIdx = Math.max(...allQs.map(q => q.order_index));
  const minIdx = Math.min(...allQs.map(q => q.order_index));

  const needsRenumber = maxIdx > 100 || (maxIdx <= 54 && minIdx >= 1);
  // If questions are already in 1-54 range with correct distribution, check if theory/practical split is right

  const theoryCount    = allQs.filter(q => q.order_index >= 1  && q.order_index <= 40).length;
  const practicalCount = allQs.filter(q => q.order_index >= 41 && q.order_index <= 54).length;
  const oldTheoryCount = allQs.filter(q => q.order_index >= 15 && q.order_index <= 54).length;
  const oldPractCount  = allQs.filter(q => q.order_index >= 1  && q.order_index <= 14).length;
  const tempCount      = allQs.filter(q => q.order_index >= 1000).length;

  if (theoryCount === 40 && practicalCount === 14) {
    console.log(`  \u2713 Questions already correctly numbered: Q1-40 theory, Q41-54 practical`);
  } else {
    // Need to renumber — use temp values to avoid conflicts
    const move = db.prepare('UPDATE questions SET order_index=? WHERE id=?');

    // Sort: questions with order_index 1000+ are the migrated theory ones
    // Questions 1-14 are old practical, 15-54 are old theory, 1000+ are just-moved theory
    const practical = allQs.filter(q => (q.order_index >= 1 && q.order_index <= 14));
    const theory    = allQs.filter(q => (q.order_index >= 15 && q.order_index <= 54) ||
                                         q.order_index >= 1000);

    // Renumber theory → temp 500+ first to avoid conflicts
    theory.sort((a,b) => {
      const ai = a.order_index >= 1000 ? a.order_index - 1000 + 14 : a.order_index - 14;
      const bi = b.order_index >= 1000 ? b.order_index - 1000 + 14 : b.order_index - 14;
      return ai - bi;
    });
    theory.forEach((q, i) => move.run(500 + i + 1, q.id));

    // Renumber practical → temp 600+
    practical.sort((a,b) => a.order_index - b.order_index);
    practical.forEach((q, i) => move.run(600 + i + 1, q.id));

    // Final numbering: theory 1-40, practical 41-54
    const nowTheory    = db.prepare('SELECT id, order_index FROM questions WHERE lab_id=? AND order_index>=500 AND order_index<=599 ORDER BY order_index').all(gradLab.id);
    const nowPractical = db.prepare('SELECT id, order_index FROM questions WHERE lab_id=? AND order_index>=600 AND order_index<=699 ORDER BY order_index').all(gradLab.id);

    nowTheory.forEach((q, i)    => move.run(i + 1,  q.id));
    nowPractical.forEach((q, i) => move.run(i + 41, q.id));

    console.log(`  \u2713 Renumbered: ${nowTheory.length} theory (Q1-Q${nowTheory.length}), ${nowPractical.length} practical (Q41-Q${40 + nowPractical.length})`);
  }

  // ── Step 3: Update lab metadata ───────────────────────────────────────────
  db.prepare(
    "UPDATE labs SET points=525, is_exam=1, description=? WHERE slug='graduation-capstone'"
  ).run(
    'OPERATION NIGHTFALL \u2014 Final Capstone Assessment\n\n' +
    'A full-spectrum APT investigation across five real evidence files. ' +
    'You are the lead SOC analyst on a confirmed breach at FinCorp. ' +
    'A threat actor used a spearphishing email to gain initial access, ' +
    'established a Havoc C2 channel, compromised an endpoint via a macro-enabled ' +
    'Word document, moved laterally to the Linux file server, ' +
    'and exfiltrated sensitive data from AWS S3 before attempting to destroy the audit trail.\n\n' +
    'PART 1 \u2014 Theory Assessment (Q1\u2013Q40): ' +
    '40 scenario-based MCQ covering all ten curriculum areas. Single attempt. No hints. No feedback.\n\n' +
    'PART 2 \u2014 Operation Nightfall Investigation (Q41\u2013Q54): ' +
    'Download the five evidence files from the Artefacts tab. Work through each stage \u2014 ' +
    'phishing email, PCAP, Windows events, auth log, CloudTrail \u2014 to extract specific ' +
    'indicators, timestamps, account names, and API calls that form the complete attack chain. ' +
    'After Q54, write and submit your full IR report covering: Executive Summary, ' +
    'Timeline of Events, Indicators of Compromise, MITRE ATT&CK Mapping, ' +
    'Containment Actions, and Lessons Learned. No hints. Single attempt per question.'
  );
  console.log('  \u2713 graduation-capstone: 525 pts, exam mode on (single attempt, answers hidden)');
  console.log('  \u2713 soc-theory-exam: hidden');

})();

db.close();
