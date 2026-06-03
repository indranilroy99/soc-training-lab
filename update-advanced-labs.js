'use strict';
// Sets the three Advanced SOC labs visible with correct category
const path = require('path');
const DB   = require('better-sqlite3');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');

const slugs = ['lab-s3c-14', 'lab-s3c-15', 'lab-sp-22'];
let count = 0;
for (const slug of slugs) {
  const r = db.prepare(
    "UPDATE labs SET is_visible=1, category='Advanced Track' WHERE slug=?"
  ).run(slug);
  if (r.changes) count++;
}
if (count) console.log(`  \u2713 ${count} Advanced SOC labs: visible, category=Advanced Track`);
db.close();
