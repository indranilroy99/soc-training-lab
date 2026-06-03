'use strict';
// Migrates the 40 SOC theory questions from soc-theory-exam into graduation-capstone
// Re-numbers them as Q15-Q54 (after the 14 existing practical questions)

const path = require('path');
const DB   = require('better-sqlite3');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');

const gradLab   = db.prepare("SELECT id FROM labs WHERE slug='graduation-capstone'").get();
const theoryLab = db.prepare("SELECT id FROM labs WHERE slug='soc-theory-exam'").get();

if (!gradLab)   { console.log('  \u26a0 graduation-capstone not found'); db.close(); process.exit(0); }
if (!theoryLab) { console.log('  \u26a0 soc-theory-exam not found');     db.close(); process.exit(0); }

// Check how many theory questions exist to move
const theoryQs = db.prepare(
  'SELECT id, order_index FROM questions WHERE lab_id=? ORDER BY order_index'
).all(theoryLab.id);

if (theoryQs.length === 0) {
  console.log('  \u2713 No theory questions to migrate (already moved or never seeded)');
} else {
  db.transaction(() => {
    // Re-assign each theory question to graduation-capstone with new order_index
    const move = db.prepare(
      'UPDATE questions SET lab_id=?, order_index=? WHERE id=?'
    );
    theoryQs.forEach((q, i) => {
      move.run(gradLab.id, 15 + i, q.id);  // Q15 through Q54
    });
  })();
  console.log(`  \u2713 ${theoryQs.length} theory questions moved to graduation-capstone (Q15\u2013Q${14 + theoryQs.length})`);
}

// Update graduation-capstone: 525 pts, is_exam=1
db.prepare(
  "UPDATE labs SET points=525, is_exam=1 WHERE slug='graduation-capstone'"
).run();
console.log('  \u2713 graduation-capstone: 525 pts, exam mode on');

// Hide soc-theory-exam (questions moved out)
db.prepare("UPDATE labs SET is_visible=0 WHERE slug='soc-theory-exam'").run();
console.log('  \u2713 soc-theory-exam hidden (questions moved to graduation-capstone)');

db.close();
