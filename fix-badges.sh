#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# DIAAS-SEC  —  BADGE INTEGRITY FIX
#
# Run this ONLY when badge data is inconsistent with scores
# (e.g. after a score reset that left badges behind).
#
# What this does:
#   - Removes score-milestone badges (score_100, score_500, etc.) from users
#     whose actual score is below the badge threshold
#   - All other badges (lab completion, SOC workflow, etc.) are LEFT untouched
#   - Does NOT modify any scores, answers, or progress
#
# Usage:
#   node fix-badges.js
# ─────────────────────────────────────────────────────────────────────────────
echo "Running badge integrity fix..."
node -e "
'use strict';
const path = require('path');
const DB   = require('better-sqlite3');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');

// Score milestone badges and their minimum score requirements
const scoreBadges = [
  { id: 'score_100',  min: 100  },
  { id: 'score_500',  min: 500  },
  { id: 'score_1000', min: 1000 },
  { id: 'score_2500', min: 2500 },
];

// Get every user's actual score
const users = db.prepare(\`
  SELECT u.id, u.username,
         COALESCE(lab.total,0) + COALESCE(closure.total,0) as score
  FROM users u
  LEFT JOIN (SELECT user_id, SUM(pts_awarded) as total FROM user_answers WHERE is_correct=1 GROUP BY user_id) lab ON lab.user_id = u.id
  LEFT JOIN (SELECT user_id, SUM(points_awarded) as total FROM alert_closures WHERE is_correct=1 GROUP BY user_id) closure ON closure.user_id = u.id
  WHERE u.role='analyst' AND u.is_active=1
\`).all();

const remove = db.prepare('DELETE FROM user_achievements WHERE user_id=? AND achievement_id=?');

let fixed = 0;
for (const user of users) {
  for (const badge of scoreBadges) {
    if (user.score < badge.min) {
      const had = db.prepare('SELECT 1 FROM user_achievements WHERE user_id=? AND achievement_id=?').get(user.id, badge.id);
      if (had) {
        remove.run(user.id, badge.id);
        console.log('  Removed ' + badge.id + ' from ' + user.username + ' (score: ' + user.score + ', required: ' + badge.min + ')');
        fixed++;
      }
    }
  }
}

if (fixed === 0) console.log('  ✓ All badges are consistent with scores — nothing to fix');
else console.log('  ✓ Fixed ' + fixed + ' badge inconsistencies');
db.close();
"
echo "Done."
