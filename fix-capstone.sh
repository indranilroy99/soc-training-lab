#!/usr/bin/env bash
NODE=$(command -v node 2>/dev/null || ls /usr/local/bin/node /usr/bin/node 2>/dev/null | head -1)
# Fix graduation-capstone order and title directly in the live DB
$NODE -e "
const DB   = require('better-sqlite3');
const path = require('path');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');
const r1 = db.prepare('UPDATE labs SET order_index=999 WHERE slug=\"graduation-capstone\"').run();
const r2 = db.prepare('UPDATE labs SET title=\"Final Operation — Operation Nightfall · FinCorp Breach Investigation\" WHERE slug=\"graduation-capstone\"').run();
const lab = db.prepare('SELECT slug, title, order_index FROM labs WHERE slug=\"graduation-capstone\"').get();
console.log('✓ Done:', lab);
db.close();
"
