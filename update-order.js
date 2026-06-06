'use strict';
const path = require('path');
const DB = require('better-sqlite3');
const { syncCurriculumMetadata } = require('./database/curriculum-map');

const db = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');

const result = syncCurriculumMetadata(db);
console.log(`  \u2713 Lab order updated: ${result.visible_count} visible labs synced (${result.core_count} curriculum, ${result.additional_count} additional)`);
db.close();
