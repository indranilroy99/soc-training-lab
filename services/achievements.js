'use strict';

// ── Achievement system ────────────────────────────────────────────────────
// Defines all 25 achievements and provides checkAchievements() which is
// called after every answer submission and alert closure to award badges.

const { db } = require('../db');
const { logger } = require('../middleware/logger');

// ── Achievement definitions ───────────────────────────────────────────────
const ACHIEVEMENTS = [
  // ── First steps
  { id: 'first_login',       title: 'Logged In',            desc: 'Welcome to DIAAS-SEC. Your SOC training begins now.', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/><circle cx="12" cy="16" r="1" fill="currentColor"/></svg>', pts: 10,  cat: 'general' },
  { id: 'first_blood',       title: 'First Blood',          desc: 'Answered your first question correctly.',              icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L8 8H4l4 4-2 7 6-3 6 3-2-7 4-4h-4L12 2z"/></svg>', pts: 25,  cat: 'general' },
  { id: 'first_lab',         title: 'Lab Rat',              desc: 'Completed your first lab.',                           icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6v7l3 9H6L9 10V3z"/><line x1="9" y1="3" x2="15" y2="3"/><path d="M9 14h6"/></svg>', pts: 50,  cat: 'general' },
  { id: 'first_alert',       title: 'Alert Analyst',        desc: 'Closed your first SOC alert.',                        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>', pts: 30,  cat: 'soc' },

  // ── Lab completion milestones
  { id: 'labs_5',            title: 'Getting Started',      desc: 'Completed 5 labs.',                                   icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>', pts: 75,  cat: 'labs' },
  { id: 'labs_10',           title: 'On a Roll',            desc: 'Completed 10 labs.',                                  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>', pts: 100, cat: 'labs' },
  { id: 'labs_25',           title: 'Lab Veteran',          desc: 'Completed 25 labs.',                                  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>', pts: 200, cat: 'labs' },
  { id: 'labs_all_stack2',   title: 'Stack 2 Complete',     desc: 'Completed all Stack 2 Technology Foundation labs.',   icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>', pts: 300, cat: 'labs' },
  { id: 'labs_all_stack3',   title: 'SOC Analyst Certified',desc: 'Completed all Stack 3 Core SOC Skills labs.',         icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>', pts: 500, cat: 'labs' },

  // ── Score milestones
  { id: 'score_100',         title: 'Century',              desc: 'Earned 100 total points.',                            icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11"/></svg>', pts: 0,   cat: 'score' },
  { id: 'score_500',         title: 'High Scorer',          desc: 'Earned 500 total points.',                            icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>', pts: 0,   cat: 'score' },
  { id: 'score_1000',        title: 'Point Machine',        desc: 'Earned 1,000 total points.',                          icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/></svg>', pts: 0,   cat: 'score' },
  { id: 'score_2500',        title: 'Elite Analyst',        desc: 'Earned 2,500 total points.',                          icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l4 6-10 13L2 9z"/><path d="M11 3L8 9l4 13 4-13-3-6"/><path d="M2 9h20"/></svg>', pts: 0,   cat: 'score' },

  // ── Quality / technique
  { id: 'no_hints_lab',      title: 'No Lifelines',         desc: 'Completed a full lab without using any hints.',       icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><circle cx="12" cy="12" r="10"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>', pts: 75,  cat: 'skill' },
  { id: 'perfect_lab',       title: 'Perfect Score',        desc: 'Completed a lab with maximum points (zero hints, zero wrong answers).', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>', pts: 100, cat: 'skill' },
  { id: 'questions_50',      title: 'Question Crusher',     desc: 'Answered 50 questions correctly.',                    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>', pts: 100, cat: 'skill' },
  { id: 'questions_100',     title: 'Centurion',            desc: 'Answered 100 questions correctly.',                   icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>', pts: 200, cat: 'skill' },

  // ── SOC workflow
  { id: 'alerts_5',          title: 'Alert Ace',            desc: 'Correctly triaged 5 SOC alerts.',                     icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>', pts: 100, cat: 'soc' },
  { id: 'alerts_10',         title: 'Triage Master',        desc: 'Correctly triaged 10 SOC alerts.',                    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>', pts: 200, cat: 'soc' },
  { id: 'fp_finder',         title: 'False Positive Hunter',desc: 'Correctly identified 3 false positive alerts.',       icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>', pts: 75,  cat: 'soc' },

  // ── Category specialists
  { id: 'windows_specialist',title: 'Windows Defender',     desc: 'Completed all Windows Security labs.',                icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>', pts: 150, cat: 'specialist' },
  { id: 'linux_specialist',  title: 'Linux Guardian',       desc: 'Completed all Linux Security labs.',                  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="8" rx="2" ry="2"/><rect x="2" y="14" width="20" height="8" rx="2" ry="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/></svg>', pts: 150, cat: 'specialist' },
  { id: 'cloud_specialist',  title: 'Cloud Protector',      desc: 'Completed all Cloud Security labs.',                  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/></svg>', pts: 150, cat: 'specialist' },
  { id: 'network_specialist',title: 'Network Sentinel',     desc: 'Completed all Network Security labs.',                icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="3"/><circle cx="5" cy="19" r="3"/><circle cx="19" cy="19" r="3"/><line x1="12" y1="8" x2="5" y2="16"/><line x1="12" y1="8" x2="19" y2="16"/></svg>', pts: 150, cat: 'specialist' },

  // ── Streaks
  { id: 'streak_3',          title: 'Consistent',           desc: '3-day learning streak.',                              icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>', pts: 30,  cat: 'streak' },
  { id: 'streak_7',          title: 'Dedicated',            desc: '7-day learning streak.',                              icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2c0 6-4 9-4 13a4 4 0 0 0 8 0c0-4-4-7-4-13z"/><path d="M12 16v-2"/></svg>', pts: 75,  cat: 'streak' },
];

// ── Seed achievements into DB ─────────────────────────────────────────────
function seedAchievements() {
  const insert = db.prepare(
    `INSERT OR IGNORE INTO achievements (id, title, description, icon, points, category)
     VALUES (?,?,?,?,?,?)`
  );
  const tx = db.transaction(() => {
    for (const a of ACHIEVEMENTS) {
      insert.run(a.id, a.title, a.desc, a.icon, a.pts, a.cat);
    }
  });
  tx();
}

// ── Award an achievement ──────────────────────────────────────────────────
function award(userId, achievementId) {
  try {
    const exists = db.prepare(
      `SELECT id FROM user_achievements WHERE user_id=? AND achievement_id=?`
    ).get(userId, achievementId);
    if (exists) return null;

    db.prepare(
      `INSERT INTO user_achievements (user_id, achievement_id, earned_at)
       VALUES (?,?,?)`
    ).run(userId, achievementId, new Date().toISOString());

    const ach = ACHIEVEMENTS.find(a => a.id === achievementId);
    logger.info('achievement_earned', { userId, achievementId, title: ach?.title });
    return ach;
  } catch (e) {
    logger.error('achievement_award_error', { userId, achievementId, error: e.message });
    return null;
  }
}

// ── Check + award all applicable achievements ─────────────────────────────
// Called after every answer submit and alert close.
// Returns array of newly-earned achievement objects (may be empty).
function checkAchievements(userId) {
  const earned = [];

  const ea = id => {
    const a = award(userId, id);
    if (a) earned.push(a);
  };

  // ── Count stats once ──────────────────────────────────────────────────
  const labsDone = db.prepare(
    `SELECT COUNT(*) as c FROM user_progress WHERE user_id=? AND status='completed'`
  ).get(userId).c;

  const totalScore = db.prepare(
    `SELECT COALESCE(SUM(pts_awarded),0)+
            (SELECT COALESCE(SUM(points_awarded),0) FROM alert_closures WHERE user_id=? AND is_correct=1)
            as total FROM user_answers WHERE user_id=? AND is_correct=1`
  ).get(userId, userId).total;

  const questionsCorrect = db.prepare(
    `SELECT COUNT(*) as c FROM user_answers WHERE user_id=? AND is_correct=1`
  ).get(userId).c;

  const alertsCorrect = db.prepare(
    `SELECT COUNT(*) as c FROM alert_closures WHERE user_id=? AND is_correct=1`
  ).get(userId).c;

  const fpCorrect = db.prepare(
    `SELECT COUNT(*) as c FROM alert_closures WHERE user_id=? AND classification='false_positive' AND is_correct=1`
  ).get(userId).c;

  // ── First actions ────────────────────────────────────────────────────
  if (questionsCorrect >= 1) ea('first_blood');
  if (labsDone >= 1)         ea('first_lab');
  if (alertsCorrect >= 1)    ea('first_alert');

  // ── Lab milestones ───────────────────────────────────────────────────
  if (labsDone >= 5)  ea('labs_5');
  if (labsDone >= 10) ea('labs_10');
  if (labsDone >= 25) ea('labs_25');

  // ── Score milestones ─────────────────────────────────────────────────
  if (totalScore >= 100)  ea('score_100');
  if (totalScore >= 500)  ea('score_500');
  if (totalScore >= 1000) ea('score_1000');
  if (totalScore >= 2500) ea('score_2500');

  // ── Question milestones ──────────────────────────────────────────────
  if (questionsCorrect >= 50)  ea('questions_50');
  if (questionsCorrect >= 100) ea('questions_100');

  // ── Alert milestones ─────────────────────────────────────────────────
  if (alertsCorrect >= 5)  ea('alerts_5');
  if (alertsCorrect >= 10) ea('alerts_10');
  if (fpCorrect >= 3)      ea('fp_finder');

  // ── Stack completion ─────────────────────────────────────────────────
  const stack2Done = checkStackComplete(userId, 'Stack 2');
  const stack3Done = checkStackComplete(userId, 'Stack 3');
  if (stack2Done) ea('labs_all_stack2');
  if (stack3Done) ea('labs_all_stack3');

  // ── Category specialists ─────────────────────────────────────────────
  if (checkCategoryComplete(userId, 'Windows Security')) ea('windows_specialist');
  if (checkCategoryComplete(userId, 'Linux Security'))   ea('linux_specialist');
  if (checkCategoryComplete(userId, 'Cloud Security'))   ea('cloud_specialist');
  if (checkCategoryComplete(userId, 'Network Security')) ea('network_specialist');

  // ── Quality achievements checked per lab in routes/labs.js ───────────
  // (no_hints_lab, perfect_lab) — those need per-lab context

  return earned;
}

// ── Helper: check if all labs in a stack are completed ───────────────────
function checkStackComplete(userId, stackPrefix) {
  const stackLabs = db.prepare(
    `SELECT id FROM labs WHERE session_tag LIKE ? AND (is_visible=1 OR is_visible IS NULL)`
  ).all(`${stackPrefix}%`);
  if (!stackLabs.length) return false;
  const done = db.prepare(
    `SELECT COUNT(*) as c FROM user_progress WHERE user_id=? AND lab_id IN (${stackLabs.map(() => '?').join(',')}) AND status='completed'`
  ).get(userId, ...stackLabs.map(l => l.id)).c;
  return done >= stackLabs.length;
}

// ── Helper: check if all labs in a category are completed ────────────────
function checkCategoryComplete(userId, category) {
  const catLabs = db.prepare(
    `SELECT id FROM labs WHERE category=? AND (is_visible=1 OR is_visible IS NULL)`
  ).all(category);
  if (!catLabs.length) return false;
  const done = db.prepare(
    `SELECT COUNT(*) as c FROM user_progress WHERE user_id=? AND lab_id IN (${catLabs.map(() => '?').join(',')}) AND status='completed'`
  ).get(userId, ...catLabs.map(l => l.id)).c;
  return done >= catLabs.length;
}

// ── Check lab-specific quality achievements ───────────────────────────────
function checkLabAchievements(userId, labId) {
  const earned = [];

  // No-hints lab: completed with 0 hints across all questions
  const labQuestions = db.prepare(
    `SELECT id FROM questions WHERE lab_id=?`
  ).all(labId);
  if (labQuestions.length) {
    const qIds = labQuestions.map(q => q.id);
    const withHints = db.prepare(
      `SELECT COUNT(*) as c FROM user_answers
       WHERE user_id=? AND question_id IN (${qIds.map(() => '?').join(',')}) AND hints_used > 0`
    ).get(userId, ...qIds).c;
    const allCorrect = db.prepare(
      `SELECT COUNT(*) as c FROM user_answers
       WHERE user_id=? AND question_id IN (${qIds.map(() => '?').join(',')}) AND is_correct=1`
    ).get(userId, ...qIds).c;
    const completed = allCorrect >= labQuestions.length;

    if (completed && withHints === 0) {
      const a = award(userId, 'no_hints_lab');
      if (a) earned.push(a);
    }

    // Perfect lab: completed with 0 hints AND 0 wrong attempts
    if (completed && withHints === 0) {
      const withWrong = db.prepare(
        `SELECT COUNT(*) as c FROM user_answers
         WHERE user_id=? AND question_id IN (${qIds.map(() => '?').join(',')}) AND wrong_count > 0`
      ).get(userId, ...qIds).c;
      if (withWrong === 0) {
        const a = award(userId, 'perfect_lab');
        if (a) earned.push(a);
      }
    }
  }
  return earned;
}

// ── Get all achievements for a user ──────────────────────────────────────
function getUserAchievements(userId) {
  const earned = db.prepare(
    `SELECT achievement_id, earned_at FROM user_achievements WHERE user_id=? ORDER BY earned_at DESC`
  ).all(userId);
  const earnedMap = Object.fromEntries(earned.map(e => [e.achievement_id, e.earned_at]));

  return ACHIEVEMENTS.map(a => ({
    id:          a.id,
    title:       a.title,
    description: a.desc,
    icon:        a.icon,
    points:      a.pts,
    category:    a.cat,
    earned:      !!earnedMap[a.id],
    earned_at:   earnedMap[a.id] || null,
  }));
}

module.exports = { ACHIEVEMENTS, seedAchievements, checkAchievements, checkLabAchievements, getUserAchievements, award };
