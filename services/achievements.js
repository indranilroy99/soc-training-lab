'use strict';

// ── Achievement system ────────────────────────────────────────────────────
// Defines all achievements and provides checkAchievements() which is
// called after every answer submission and alert closure to award badges.

const { db } = require('../db');
const { logger } = require('../middleware/logger');

// ── Achievement definitions ───────────────────────────────────────────────
const ACHIEVEMENTS = [
  // ── First steps
  { id: 'first_login',       title: 'First Steps',           desc: 'Welcome to DIAAS-SEC. Your SOC training begins now.', icon: 'terminal-star',     iconKey: 'terminal-star',     rarity: 'common',     pts: 10,  cat: 'general' },
  { id: 'first_blood',       title: 'First Correct Answer',  desc: 'Answered your first question correctly.',             icon: 'question-check',    iconKey: 'question-check',    rarity: 'common',     pts: 25,  cat: 'general' },
  { id: 'first_lab',         title: 'Lab Rat',               desc: 'Completed your first lab.',                           icon: 'lab-rat',           iconKey: 'lab-rat',           rarity: 'uncommon',   pts: 50,  cat: 'labs' },
  { id: 'first_alert',       title: 'Alert Analyst',         desc: 'Closed your first SOC alert.',                        icon: 'alert-radar',       iconKey: 'alert-radar',       rarity: 'common',     pts: 30,  cat: 'soc' },

  // ── Lab completion milestones
  { id: 'labs_5',            title: 'Stack Builder',         desc: 'Completed 5 labs. Building your expertise.',          icon: 'lab-nodes',         iconKey: 'lab-nodes',         rarity: 'uncommon',   pts: 75,  cat: 'labs' },
  { id: 'labs_10',           title: 'On a Roll',             desc: 'Completed 10 labs.',                                  icon: 'roll',              iconKey: 'roll',              rarity: 'uncommon',   pts: 100, cat: 'labs' },
  { id: 'labs_25',           title: 'Lab Veteran',           desc: 'Completed 25 labs.',                                  icon: 'veteran-flask',     iconKey: 'veteran-flask',     rarity: 'rare',       pts: 200, cat: 'labs' },
  { id: 'labs_all_stack2',   title: 'Stack 2 Complete',      desc: 'Completed all Stack 2 Technology Foundation labs.',   icon: 'stack-layers',      iconKey: 'stack-layers',      rarity: 'epic',       pts: 300, cat: 'labs' },
  { id: 'labs_all_stack3',   title: 'SOC Analyst Certified', desc: 'Completed all Stack 3 Core SOC Skills labs.',         icon: 'certified-monitor', iconKey: 'certified-monitor', rarity: 'legendary',  pts: 500, cat: 'labs' },

  // ── Score milestones
  { id: 'score_100',         title: 'Century',               desc: 'Earned 100 total points.',                            icon: 'xp-100',            iconKey: 'xp-100',            rarity: 'common',     pts: 25,  cat: 'score' },
  { id: 'score_500',         title: 'High Scorer',           desc: 'Earned 500 total points.',                            icon: 'score-500',         iconKey: 'score-500',         rarity: 'uncommon',   pts: 50,  cat: 'score' },
  { id: 'score_1000',        title: 'Point Machine',         desc: 'Earned 1,000 total points.',                          icon: 'xp-machine',        iconKey: 'xp-machine',        rarity: 'rare',       pts: 100, cat: 'score' },
  { id: 'score_2500',        title: 'Elite Analyst',         desc: 'Earned 2,500 total points.',                          icon: 'elite-scope',       iconKey: 'elite-scope',       rarity: 'epic',       pts: 200, cat: 'score' },

  // ── Quality / technique
  { id: 'no_hints_lab',      title: 'No Lifelines',          desc: 'Completed a full lab without using any hints.',       icon: 'no-hints',          iconKey: 'no-hints',          rarity: 'rare',       pts: 75,  cat: 'skill' },
  { id: 'perfect_lab',       title: 'Perfect Score',         desc: 'Completed a lab with maximum points.',                icon: 'perfect-star',      iconKey: 'perfect-star',      rarity: 'epic',       pts: 100, cat: 'skill' },
  { id: 'questions_50',      title: 'Question Crusher',      desc: 'Answered 50 questions correctly.',                    icon: 'question-crusher',  iconKey: 'question-crusher',  rarity: 'uncommon',   pts: 100, cat: 'skill' },
  { id: 'questions_100',     title: 'Centurion',             desc: 'Answered 100 questions correctly.',                   icon: 'centurion-target',  iconKey: 'centurion-target',  rarity: 'rare',       pts: 200, cat: 'skill' },

  // ── SOC workflow
  { id: 'alerts_5',          title: 'Alert Ace',             desc: 'Correctly triaged 5 SOC alerts.',                     icon: 'alert-ace',         iconKey: 'alert-ace',         rarity: 'uncommon',   pts: 100, cat: 'soc' },
  { id: 'alerts_10',         title: 'Triage Master',         desc: 'Correctly triaged 10 SOC alerts.',                    icon: 'triage-master',     iconKey: 'triage-master',     rarity: 'rare',       pts: 200, cat: 'soc' },
  { id: 'fp_finder',         title: 'False Positive Hunter', desc: 'Correctly identified 3 false positive alerts.',       icon: 'fp-hunter',         iconKey: 'fp-hunter',         rarity: 'rare',       pts: 75,  cat: 'soc' },

  // ── Category specialists
  { id: 'windows_specialist',title: 'Windows Defender',      desc: 'Completed all Windows Security labs.',                icon: 'windows-pane',      iconKey: 'windows-pane',      rarity: 'rare',       pts: 150, cat: 'specialist' },
  { id: 'linux_specialist',  title: 'Linux Guardian',        desc: 'Completed all Linux Security labs.',                  icon: 'linux-terminal',    iconKey: 'linux-terminal',    rarity: 'rare',       pts: 150, cat: 'specialist' },
  { id: 'cloud_specialist',  title: 'Cloud Protector',       desc: 'Completed all Cloud Security labs.',                  icon: 'cloud-lock',        iconKey: 'cloud-lock',        rarity: 'epic',       pts: 150, cat: 'specialist' },
  { id: 'network_specialist',title: 'Network Sentinel',      desc: 'Completed all Network Security labs.',                icon: 'network-nodes',     iconKey: 'network-nodes',     rarity: 'epic',       pts: 150, cat: 'specialist' },

  // ── Lab completion milestones (extended)
  { id: 'labs_50',           title: 'Halfway There',         desc: 'Completed 50 labs. Halfway to mastery.',              icon: 'halfway',           iconKey: 'halfway',           rarity: 'epic',       pts: 400, cat: 'labs' },
  { id: 'labs_100',          title: 'Century Run',           desc: 'Completed 100 labs. Elite-level commitment.',         icon: 'century-run',       iconKey: 'century-run',       rarity: 'legendary',  pts: 750, cat: 'labs' },

  // ── Score milestones (extended)
  { id: 'score_5000',        title: 'Score Legend',          desc: 'Earned 5,000 total points. You are in rare company.', icon: 'legend-laurel',     iconKey: 'legend-laurel',     rarity: 'legendary',  pts: 400, cat: 'score' },
  { id: 'score_10000',       title: 'Grandmaster',           desc: 'Earned 10,000 total points. Maximum achievement.',    icon: 'grandmaster-crown', iconKey: 'grandmaster-crown', rarity: 'mythic',     pts: 750, cat: 'score' },

  // ── Quality / technique (extended)
  { id: 'questions_25',      title: 'Sharp Eye',             desc: 'Answered 25 questions correctly.',                    icon: 'sharp-eye',         iconKey: 'sharp-eye',         rarity: 'uncommon',   pts: 50,  cat: 'skill' },
  { id: 'questions_200',     title: 'Answer Machine',        desc: 'Answered 200 questions correctly. Unstoppable.',      icon: 'answer-machine',    iconKey: 'answer-machine',    rarity: 'epic',       pts: 400, cat: 'skill' },
  { id: 'perfect_5',         title: 'Perfectionist',         desc: 'Achieved perfect scores on 5 different labs.',        icon: 'perfectionist',     iconKey: 'perfectionist',     rarity: 'legendary',  pts: 300, cat: 'skill' },
  { id: 'comeback',          title: 'Comeback Answer',       desc: 'Got a correct answer after 3 wrong attempts on the same question.', icon: 'comeback-check', iconKey: 'comeback-check', rarity: 'rare', pts: 40, cat: 'skill' },
  { id: 'speed_demon',       title: 'Speed Demon',           desc: 'Completed a lab in under 30 minutes.',                icon: 'speed-bolt',        iconKey: 'speed-bolt',        rarity: 'rare',       pts: 100, cat: 'skill' },

  // ── SOC workflow (extended)
  { id: 'alerts_25',         title: 'SOC Veteran',           desc: 'Correctly triaged 25 SOC alerts.',                    icon: 'soc-veteran',       iconKey: 'soc-veteran',       rarity: 'epic',       pts: 350, cat: 'soc' },
  { id: 'alerts_50',         title: 'Threat Neutraliser',    desc: 'Correctly triaged 50 SOC alerts. Elite SOC analyst.', icon: 'threat-neutralizer', iconKey: 'threat-neutralizer', rarity: 'legendary', pts: 600, cat: 'soc' },

  // ── Streaks
  { id: 'streak_3',          title: 'Consistent',            desc: '3-day learning streak. Building the habit.',          icon: 'streak-calendar',   iconKey: 'streak-calendar',   rarity: 'common',     pts: 30,  cat: 'streak' },
  { id: 'streak_5',          title: 'Iron Analyst',          desc: '5-day streak. Showing real dedication.',              icon: 'iron-clock',        iconKey: 'iron-clock',        rarity: 'uncommon',   pts: 60,  cat: 'streak' },
  { id: 'streak_7',          title: 'Dedicated',             desc: '7-day streak. One full week of training.',            icon: 'dedicated-week',    iconKey: 'dedicated-week',    rarity: 'rare',       pts: 100, cat: 'streak' },
  { id: 'streak_14',         title: 'Two Weeks Strong',      desc: '14-day streak. You are making this a habit.',         icon: 'two-weeks',         iconKey: 'two-weeks',         rarity: 'epic',       pts: 200, cat: 'streak' },
  { id: 'streak_30',         title: 'Unstoppable',           desc: '30-day streak. You are truly unstoppable.',           icon: 'unstoppable-bolt',  iconKey: 'unstoppable-bolt',  rarity: 'legendary',  pts: 500, cat: 'streak' },
];

// ── Seed achievements into DB ─────────────────────────────────────────────
function seedAchievements() {
  const insert = db.prepare(
    `INSERT OR IGNORE INTO achievements (id, title, description, icon, points, category)
     VALUES (?,?,?,?,?,?)`
  );
  const update = db.prepare(
    `UPDATE achievements
        SET title=?, description=?, icon=?, points=?, category=?
      WHERE id=?`
  );
  const tx = db.transaction(() => {
    for (const a of ACHIEVEMENTS) {
      insert.run(a.id, a.title, a.desc, a.icon, a.pts, a.cat);
      update.run(a.title, a.desc, a.icon, a.pts, a.cat, a.id);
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
  if (labsDone >= 5)   ea('labs_5');
  if (labsDone >= 10)  ea('labs_10');
  if (labsDone >= 25)  ea('labs_25');
  if (labsDone >= 50)  ea('labs_50');
  if (labsDone >= 100) ea('labs_100');

  // ── Score milestones ─────────────────────────────────────────────────
  if (totalScore >= 100)   ea('score_100');
  if (totalScore >= 500)   ea('score_500');
  if (totalScore >= 1000)  ea('score_1000');
  if (totalScore >= 2500)  ea('score_2500');
  if (totalScore >= 5000)  ea('score_5000');
  if (totalScore >= 10000) ea('score_10000');

  // ── Question milestones ──────────────────────────────────────────────
  if (questionsCorrect >= 25)  ea('questions_25');
  if (questionsCorrect >= 50)  ea('questions_50');
  if (questionsCorrect >= 100) ea('questions_100');
  if (questionsCorrect >= 200) ea('questions_200');

  // ── Comeback Kid: got correct after 3+ wrong on same question ────────
  try {
    const comeback = db.prepare(
      `SELECT COUNT(*) as c FROM user_answers WHERE user_id=? AND is_correct=1 AND wrong_count>=3`
    ).get(userId).c;
    if (comeback >= 1) ea('comeback');
  } catch {}

  // ── Alert milestones ─────────────────────────────────────────────────
  if (alertsCorrect >= 5)  ea('alerts_5');
  if (alertsCorrect >= 10) ea('alerts_10');
  if (alertsCorrect >= 25) ea('alerts_25');
  if (alertsCorrect >= 50) ea('alerts_50');
  if (fpCorrect >= 3)      ea('fp_finder');

  // ── Stack completion ─────────────────────────────────────────────────
  const stack2Done = checkStackComplete(userId, 'S2');
  const stack3Done = checkStackComplete(userId, 'S3');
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
    `SELECT id FROM labs WHERE lab_id LIKE ? AND (is_visible=1 OR is_visible IS NULL)`
  ).all(`${stackPrefix}-D%`);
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

    // Perfect lab: 0 hints AND 0 wrong attempts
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

    // Perfectionist: 5 perfect labs
    try {
      // Count labs where user got all questions right with 0 hints and 0 wrong
      const allLabs = db.prepare(`SELECT DISTINCT lab_id FROM questions`).all().map(r => r.lab_id);
      let perfectCount = 0;
      for (const lid of allLabs) {
        const qs = db.prepare(`SELECT id FROM questions WHERE lab_id=?`).all(lid);
        if (!qs.length) continue;
        const qids2 = qs.map(q => q.id);
        const ph = db.prepare(`SELECT COUNT(*) as c FROM user_answers WHERE user_id=? AND question_id IN (${qids2.map(()=>'?').join(',')}) AND hints_used>0`).get(userId,...qids2).c;
        const pw = db.prepare(`SELECT COUNT(*) as c FROM user_answers WHERE user_id=? AND question_id IN (${qids2.map(()=>'?').join(',')}) AND wrong_count>0`).get(userId,...qids2).c;
        const pc = db.prepare(`SELECT COUNT(*) as c FROM user_answers WHERE user_id=? AND question_id IN (${qids2.map(()=>'?').join(',')}) AND is_correct=1`).get(userId,...qids2).c;
        if (ph===0 && pw===0 && pc>=qs.length) perfectCount++;
      }
      if (perfectCount >= 5) { const a = award(userId, 'perfect_5'); if (a) earned.push(a); }
    } catch {}

    // Speed Demon: lab completed in under 30 minutes
    try {
      const prog = db.prepare(`SELECT started_at, completed_at FROM user_progress WHERE user_id=? AND lab_id=? AND status='completed'`).get(userId, labId);
      if (prog?.started_at && prog?.completed_at) {
        const mins = (new Date(prog.completed_at) - new Date(prog.started_at)) / 60000;
        if (mins <= 30 && mins > 0) { const a = award(userId, 'speed_demon'); if (a) earned.push(a); }
      }
    } catch {}


  }

  // ── Streak badges ─────────────────────────────────────────────────────
  try {
    const { getStreak } = require('./streaks');
    const streak = getStreak(userId);
    const cur = streak?.current || 0;
    const awardStreak = id => { const a = award(userId, id); if (a) earned.push(a); };
    if (cur >= 3)  awardStreak('streak_3');
    if (cur >= 5)  awardStreak('streak_5');
    if (cur >= 7)  awardStreak('streak_7');
    if (cur >= 14) awardStreak('streak_14');
    if (cur >= 30) awardStreak('streak_30');
  } catch {}

  return earned;
}

// ── Get all achievements for a user ──────────────────────────────────────
function getUserAchievements(userId) {
  const earned = db.prepare(
    `SELECT achievement_id, earned_at FROM user_achievements WHERE user_id=? ORDER BY earned_at DESC`
  ).all(userId);
  const earnedMap = Object.fromEntries(earned.map(e => [e.achievement_id, e.earned_at]));

  const stats = getAchievementStats(userId);
  return ACHIEVEMENTS.map(a => ({
    id:          a.id,
    title:       a.title,
    description: a.desc,
    icon:        a.icon,
    icon_key:    a.iconKey || a.icon,
    iconKey:     a.iconKey || a.icon,
    rarity:      a.rarity || 'common',
    points:      a.pts,
    category:    a.cat,
    category_label: categoryLabel(a.cat),
    earned:      !!earnedMap[a.id],
    unlocked:    !!earnedMap[a.id],
    earned_at:   earnedMap[a.id] || null,
    unlockedAt:  earnedMap[a.id] || null,
    progress:    achievementProgress(a, stats),
  }));
}

function categoryLabel(cat) {
  return {
    general: 'First Steps',
    labs: 'Lab Mastery',
    score: 'Score Milestones',
    skill: 'Skill & Precision',
    soc: 'SOC Workflow',
    specialist: 'Specialist',
    streak: 'Consistency',
  }[cat] || 'First Steps';
}

function getAchievementStats(userId) {
  const safe = (fn, fallback = 0) => {
    try { return fn(); } catch { return fallback; }
  };

  const labsDone = safe(() =>
    db.prepare(`SELECT COUNT(*) AS c FROM user_progress WHERE user_id=? AND status='completed'`).get(userId).c);

  const totalScore = safe(() =>
    db.prepare(
      `SELECT COALESCE(SUM(pts_awarded),0)+
              (SELECT COALESCE(SUM(points_awarded),0) FROM alert_closures WHERE user_id=? AND is_correct=1)
          AS total
         FROM user_answers WHERE user_id=? AND is_correct=1`
    ).get(userId, userId).total);

  const questionsCorrect = safe(() =>
    db.prepare(`SELECT COUNT(*) AS c FROM user_answers WHERE user_id=? AND is_correct=1`).get(userId).c);

  const alertsCorrect = safe(() =>
    db.prepare(`SELECT COUNT(*) AS c FROM alert_closures WHERE user_id=? AND is_correct=1`).get(userId).c);

  const fpCorrect = safe(() =>
    db.prepare(`SELECT COUNT(*) AS c FROM alert_closures WHERE user_id=? AND classification='false_positive' AND is_correct=1`).get(userId).c);

  const comeback = safe(() =>
    db.prepare(`SELECT COUNT(*) AS c FROM user_answers WHERE user_id=? AND is_correct=1 AND wrong_count>=3`).get(userId).c);

  const perfectLabs = safe(() => countPerfectLabs(userId));

  let streakCurrent = 0;
  try {
    const { getStreak } = require('./streaks');
    streakCurrent = getStreak(userId)?.current || 0;
  } catch {}

  return {
    labsDone,
    totalScore,
    questionsCorrect,
    alertsCorrect,
    fpCorrect,
    comeback,
    perfectLabs,
    streakCurrent,
    stack2Done: checkStackComplete(userId, 'S2') ? 1 : 0,
    stack3Done: checkStackComplete(userId, 'S3') ? 1 : 0,
    windowsDone: checkCategoryComplete(userId, 'Windows Security') ? 1 : 0,
    linuxDone: checkCategoryComplete(userId, 'Linux Security') ? 1 : 0,
    cloudDone: checkCategoryComplete(userId, 'Cloud Security') ? 1 : 0,
    networkDone: checkCategoryComplete(userId, 'Network Security') ? 1 : 0,
    noHintsDone: safe(() => countNoHintLabs(userId)),
  };
}

function countNoHintLabs(userId) {
  const rows = db.prepare(`
    SELECT q.lab_id,
           COUNT(q.id) AS total,
           SUM(CASE WHEN ua.is_correct=1 THEN 1 ELSE 0 END) AS correct,
           SUM(CASE WHEN COALESCE(ua.hints_used,0)>0 THEN 1 ELSE 0 END) AS hints
      FROM questions q
      LEFT JOIN user_answers ua ON ua.question_id=q.id AND ua.user_id=?
     GROUP BY q.lab_id
  `).all(userId);
  return rows.filter(r => r.total > 0 && r.correct >= r.total && r.hints === 0).length;
}

function countPerfectLabs(userId) {
  const rows = db.prepare(`
    SELECT q.lab_id,
           COUNT(q.id) AS total,
           SUM(CASE WHEN ua.is_correct=1 THEN 1 ELSE 0 END) AS correct,
           SUM(CASE WHEN COALESCE(ua.hints_used,0)>0 THEN 1 ELSE 0 END) AS hints,
           SUM(CASE WHEN COALESCE(ua.wrong_count,0)>0 THEN 1 ELSE 0 END) AS wrongs
      FROM questions q
      LEFT JOIN user_answers ua ON ua.question_id=q.id AND ua.user_id=?
     GROUP BY q.lab_id
  `).all(userId);
  return rows.filter(r => r.total > 0 && r.correct >= r.total && r.hints === 0 && r.wrongs === 0).length;
}

function achievementProgress(a, stats) {
  const make = (current, target, label) => ({
    current: Math.max(0, Number(current) || 0),
    target: Math.max(1, Number(target) || 1),
    label,
    percent: Math.max(0, Math.min(100, Math.round(((Number(current) || 0) / Math.max(1, Number(target) || 1)) * 100))),
  });

  const targets = {
    first_login:       () => make(1, 1, 'Platform access'),
    first_blood:       () => make(stats.questionsCorrect, 1, 'Correct answers'),
    first_lab:         () => make(stats.labsDone, 1, 'Labs completed'),
    first_alert:       () => make(stats.alertsCorrect, 1, 'Alerts triaged'),
    labs_5:            () => make(stats.labsDone, 5, 'Labs completed'),
    labs_10:           () => make(stats.labsDone, 10, 'Labs completed'),
    labs_25:           () => make(stats.labsDone, 25, 'Labs completed'),
    labs_all_stack2:   () => make(stats.stack2Done, 1, 'Stack complete'),
    labs_all_stack3:   () => make(stats.stack3Done, 1, 'Stack complete'),
    score_100:         () => make(stats.totalScore, 100, 'Points earned'),
    score_500:         () => make(stats.totalScore, 500, 'Points earned'),
    score_1000:        () => make(stats.totalScore, 1000, 'Points earned'),
    score_2500:        () => make(stats.totalScore, 2500, 'Points earned'),
    no_hints_lab:      () => make(stats.noHintsDone, 1, 'No-hint labs'),
    perfect_lab:       () => make(stats.perfectLabs, 1, 'Perfect labs'),
    questions_50:      () => make(stats.questionsCorrect, 50, 'Correct answers'),
    questions_100:     () => make(stats.questionsCorrect, 100, 'Correct answers'),
    alerts_5:          () => make(stats.alertsCorrect, 5, 'Correct triage'),
    alerts_10:         () => make(stats.alertsCorrect, 10, 'Correct triage'),
    fp_finder:         () => make(stats.fpCorrect, 3, 'False positives found'),
    windows_specialist:() => make(stats.windowsDone, 1, 'Track complete'),
    linux_specialist:  () => make(stats.linuxDone, 1, 'Track complete'),
    cloud_specialist:  () => make(stats.cloudDone, 1, 'Track complete'),
    network_specialist:() => make(stats.networkDone, 1, 'Track complete'),
    labs_50:           () => make(stats.labsDone, 50, 'Labs completed'),
    labs_100:          () => make(stats.labsDone, 100, 'Labs completed'),
    score_5000:        () => make(stats.totalScore, 5000, 'Points earned'),
    score_10000:       () => make(stats.totalScore, 10000, 'Points earned'),
    questions_25:      () => make(stats.questionsCorrect, 25, 'Correct answers'),
    questions_200:     () => make(stats.questionsCorrect, 200, 'Correct answers'),
    perfect_5:         () => make(stats.perfectLabs, 5, 'Perfect labs'),
    comeback:          () => make(stats.comeback, 1, 'Comeback answers'),
    speed_demon:       () => make(stats.labsDone, 1, 'Eligible labs'),
    alerts_25:         () => make(stats.alertsCorrect, 25, 'Correct triage'),
    alerts_50:         () => make(stats.alertsCorrect, 50, 'Correct triage'),
    streak_3:          () => make(stats.streakCurrent, 3, 'Day streak'),
    streak_5:          () => make(stats.streakCurrent, 5, 'Day streak'),
    streak_7:          () => make(stats.streakCurrent, 7, 'Day streak'),
    streak_14:         () => make(stats.streakCurrent, 14, 'Day streak'),
    streak_30:         () => make(stats.streakCurrent, 30, 'Day streak'),
  };
  return (targets[a.id] || (() => make(0, 1, 'Progress')))();
}

module.exports = { ACHIEVEMENTS, seedAchievements, checkAchievements, checkLabAchievements, getUserAchievements, award };
