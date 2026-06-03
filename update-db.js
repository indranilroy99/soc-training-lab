'use strict';
const DB   = require('better-sqlite3');
const path = require('path');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');

// Safe column migrations
try { db.prepare(`ALTER TABLE labs ADD COLUMN reference TEXT`).run(); console.log('  ✓ Added labs.reference column'); } catch {}

// Leaderboard — ensure rows exist for all analysts (INSERT OR IGNORE = safe)
db.prepare(`INSERT OR IGNORE INTO leaderboard (user_id, total_score, rank, labs_completed, accuracy)
  SELECT id, 0, 0, 0, 0.0 FROM users WHERE role = 'analyst' AND is_active = 1`).run();

// Pin graduation capstone to end of lab list
db.prepare(`UPDATE labs SET order_index = 999 WHERE slug = 'graduation-capstone'`).run();

// Correct title for graduation capstone
db.prepare(`UPDATE labs SET title = 'Final Operation — Operation Nightfall · FinCorp Breach Investigation' WHERE slug = 'graduation-capstone'`).run();

// Rename regular malware lab to avoid confusion
db.prepare(`UPDATE labs SET title = 'FinCorp Breach — Multi-Stage Incident Investigation' WHERE slug = 'malware-analysis'`).run();

// Add reference column if missing, then populate for knowledge-only labs
try { db.prepare(`ALTER TABLE labs ADD COLUMN reference TEXT`).run(); } catch {}
db.prepare(`UPDATE labs SET reference = ? WHERE slug = 'soc-metrics'`).run(
  'MTTD (Mean Time to Detect): Time from when the attack starts to when the SOC first detects it.\n\nMTTA (Mean Time to Acknowledge): Time from alert firing to an analyst acknowledging it.\n\nMTTR (Mean Time to Respond): Time from detection to full containment.\n\nDwell Time = MTTD in most contexts.\n\nFalse Positive Rate = (False Positives / Total Alerts) x 100\n\nExample: Attack 01:00, Detected 05:00, Contained 09:00\n  MTTD = 4h  |  MTTR = 8h  |  Time to contain after detection = 4h\n\nAlert Fatigue: Too many alerts (especially false positives) cause analysts to miss real threats.'
);
db.prepare(`UPDATE labs SET reference = ? WHERE slug = 'ir-frameworks'`).run(
  'NIST SP 800-61 IR Lifecycle (6 Phases):\n1. Preparation\n2. Detection & Analysis — triage here\n3. Containment (short + long term)\n4. Eradication\n5. Recovery\n6. Post-Incident Activity (lessons learned)\n\nCyber Kill Chain (7 Stages):\nReconnaissance > Weaponisation > Delivery > Exploitation > Installation > C2 > Actions on Objectives\n\nDiamond Model (4 nodes):\nAdversary <-> Capability <-> Infrastructure <-> Victim\nMaps relationships between who attacked, how, from where, and who was targeted.'
);

const lab = db.prepare(`SELECT slug, title, order_index FROM labs WHERE slug = 'graduation-capstone'`).get();
console.log('  ✓ Leaderboard entries verified (existing scores preserved)');
console.log('  ✓ Graduation capstone pinned last:', lab ? lab.order_index : 'not found');
db.close();
