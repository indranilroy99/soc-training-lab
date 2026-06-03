'use strict';
const DB   = require('better-sqlite3');
const path = require('path');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');

db.prepare(`UPDATE labs SET order_index = 999 WHERE slug = 'graduation-capstone'`).run();
db.prepare(`UPDATE labs SET title = 'Final Operation — Operation Nightfall · FinCorp Breach Investigation' WHERE slug = 'graduation-capstone'`).run();

const lab = db.prepare(`SELECT slug, title, order_index FROM labs WHERE slug = 'graduation-capstone'`).get();
if (lab) {
  console.log('✓ graduation-capstone fixed:');
  console.log('  title:', lab.title);
  console.log('  order_index:', lab.order_index);
} else {
  console.log('✗ graduation-capstone not found in DB');
}
db.close();

// Also rename the regular malware-analysis lab to avoid confusion with graduation capstone
db.prepare(`UPDATE labs SET title = 'FinCorp Breach — Multi-Stage Incident Investigation' WHERE slug = 'malware-analysis'`).run();
const reg = db.prepare(`SELECT slug, title FROM labs WHERE slug = 'malware-analysis'`).get();
if (reg) console.log('✓ malware-analysis lab renamed:', reg.title);
