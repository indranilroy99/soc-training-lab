'use strict';

function assignCompetitionRanks(rows, scoreKey = 'score') {
  let lastScore = null;
  let lastRank = 0;

  const tieCounts = new Map();
  for (const row of rows) {
    const score = Number(row[scoreKey] || 0);
    if (score > 0) tieCounts.set(score, (tieCounts.get(score) || 0) + 1);
  }

  return rows.map((row, index) => {
    const score = Number(row[scoreKey] || 0);
    if (score <= 0) {
      return { ...row, rank: 0, tie_count: 0, is_tied: false };
    }

    if (score !== lastScore) {
      lastScore = score;
      lastRank = index + 1;
    }

    const tieCount = tieCounts.get(score) || 1;
    return {
      ...row,
      rank: lastRank,
      tie_count: tieCount,
      is_tied: tieCount > 1,
    };
  });
}

function findRankInfo(rows, userId, scoreKey = 'score') {
  const ranked = assignCompetitionRanks(rows, scoreKey);
  return ranked.find(row => row.id === userId) || { rank: 0, tie_count: 0, is_tied: false };
}

module.exports = {
  assignCompetitionRanks,
  findRankInfo,
};
