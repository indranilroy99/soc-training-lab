'use strict';

const { db }  = require('../db');
const cfg     = require('../config');
const { requireAuth } = require('../middleware/auth');
const { ok }          = require('../middleware/response');
const { buildLeaderboardRows, leaderboardLogic } = require('../services/leaderboard_model');
const { getFrozenLeaderboard } = require('../services/training_window');

// ── Short leaderboard cache ───────────────────────────────────────────────
// 60 students refreshing simultaneously = 1 DB query, not 60.
let _lbCache   = null;
let _lbCacheTs = 0;

function invalidateLeaderboardCache() {
  _lbCache   = null;
  _lbCacheTs = 0;
}

// GET /api/leaderboard
function getLeaderboard(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  const frozen = getFrozenLeaderboard();
  if (frozen) {
    // Snapshots are stored without leaderboard_logic; attach it here so the
    // frozen board renders identically to the live one.
    return ok(res, frozen.map(r => ({
      ...r,
      leaderboard_logic: r.leaderboard_logic || leaderboardLogic,
      is_me: r.id === user.id,
      frozen: true,
    })));
  }

  const now  = Date.now();

  if (!_lbCache || (now - _lbCacheTs) > cfg.LB_CACHE_TTL_MS) {
    _lbCache = buildLeaderboardRows().slice(0, 50);
    _lbCacheTs = now;
  }

  const board = _lbCache.map(r => ({
    rank:            r.rank,
    is_tied:         r.is_tied,
    tie_count:       r.tie_count,
    id:              r.id,
    username:        r.username,
    score:           r.score,
    labs_done:       r.labs_done,
    correct_answers: r.correct_answers,
    accuracy:        r.accuracy,
    performance_score: r.performance_score,
    assignment_score: r.assignment_score,
    project_quality: r.project_quality,
    training_score:  r.training_score,
    provisional_score: r.provisional_score,
    released:        r.released,
    xp:              r.xp,
    leaderboard_logic: leaderboardLogic,
    is_me:           r.id === user.id,
  }));
  return ok(res, board);
}

module.exports = { getLeaderboard, invalidateLeaderboardCache };
