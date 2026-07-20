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
      // user_answers and draft_answers denormalise lab_id. Leaving them pointed
      // at the old lab orphans every prior submission: per-lab progress and
      // scoring filter on lab_id, so the answers would stop counting.
      const movedAnswers = db.prepare('UPDATE user_answers SET lab_id=? WHERE lab_id=?')
        .run(gradLab.id, theoryLab.id).changes;
      const movedDrafts = db.prepare('UPDATE draft_answers SET lab_id=? WHERE lab_id=?')
        .run(gradLab.id, theoryLab.id).changes;
      console.log(`  \u2713 Moved ${remaining} remaining theory questions to graduation-capstone`);
      if (movedAnswers || movedDrafts) {
        console.log(`  \u2713 Re-pointed ${movedAnswers} answer(s) and ${movedDrafts} draft(s) to graduation-capstone`);
      }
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

  // Determine current state based on order_index distribution
  // Possible states:
  //   A) seed.js ran correctly:  theory Q1-40, practical Q41-54  → already correct, skip
  //   B) old migration layout:   practical Q1-14, theory Q15-54  → renumber
  //   C) temp values present:    any order_index >= 100           → renumber
  //   D) partial/corrupt state:  anything else                   → renumber
  const theoryCount    = allQs.filter(q => q.order_index >= 1  && q.order_index <= 40).length;
  const practicalCount = allQs.filter(q => q.order_index >= 41 && q.order_index <= 54).length;

  if (theoryCount === 40 && practicalCount === 14) {
    console.log(`  \u2713 Questions already correctly numbered: Q1-40 theory, Q41-54 practical`);
  } else {
    // Need to renumber — use temp values (500+/600+) to avoid unique-index conflicts during moves
    const move = db.prepare('UPDATE questions SET order_index=? WHERE id=?');

    // Classify questions by current layout.
    // We handle all known states:
    //   old-layout practical: Q1-14 (before the theory-first reorder)
    //   old-layout theory:    Q15-54
    //   already-correct prac: Q41-54 (seed.js placed them here)
    //   temp (moved from soc-theory-exam): order_index >= 1000
    //   anything else (>54, <1000): treat as theory to avoid losing questions
    const isPractical = q => (q.order_index >= 1  && q.order_index <= 14) ||
                              (q.order_index >= 41 && q.order_index <= 54);
    const isTheory    = q => (q.order_index >= 15 && q.order_index <= 40) ||
                              (q.order_index >= 55 && q.order_index <= 999) ||
                               q.order_index >= 1000;

    const practical = allQs.filter(isPractical);
    const theory    = allQs.filter(isTheory);

    // Move theory → temp 500+ (preserving original relative order)
    theory.sort((a, b) => {
      const ai = a.order_index >= 1000 ? a.order_index - 1000 : a.order_index;
      const bi = b.order_index >= 1000 ? b.order_index - 1000 : b.order_index;
      return ai - bi;
    });
    theory.forEach((q, i) => move.run(500 + i + 1, q.id));

    // Move practical → temp 600+ (preserving original relative order)
    practical.sort((a, b) => a.order_index - b.order_index);
    practical.forEach((q, i) => move.run(600 + i + 1, q.id));

    // Final assignment: theory → Q1-40, practical → Q41-54
    const nowTheory    = db.prepare('SELECT id FROM questions WHERE lab_id=? AND order_index>=501 AND order_index<=599 ORDER BY order_index').all(gradLab.id);
    const nowPractical = db.prepare('SELECT id FROM questions WHERE lab_id=? AND order_index>=601 AND order_index<=699 ORDER BY order_index').all(gradLab.id);

    nowTheory.forEach((q, i)    => move.run(i + 1,  q.id));
    nowPractical.forEach((q, i) => move.run(i + 41, q.id));

    console.log(`  \u2713 Renumbered: ${nowTheory.length} theory (Q1-Q${nowTheory.length}), ${nowPractical.length} practical (Q41-Q${40 + nowPractical.length})`);

    // Sanity check — warn if anything fell through the cracks
    const orphaned = db.prepare('SELECT COUNT(*) AS c FROM questions WHERE lab_id=? AND order_index > 54').get(gradLab.id).c;
    if (orphaned > 0) console.warn(`  \u26a0 ${orphaned} questions have order_index > 54 — check DB manually`);
    else console.log(`  \u2713 Sanity check passed: all questions in Q1-54 range`);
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
