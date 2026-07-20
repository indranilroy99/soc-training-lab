'use strict';
// ── Final Score Calculator ────────────────────────────────────────────────────
// Primary score: mandatory curriculum labs only (tagged S2-/S3-)
// Bonus points:  extra labs + extra alerts (shown separately, added on top)

const { db } = require('../db');

const WEIGHTS = {
  labs:       0.30,   // curriculum-tagged labs only
  alerts:     0.20,   // alerts linked to curriculum labs
  theory:     0.20,   // graduation theory Q1-40
  practical:  0.15,   // graduation practical Q41-54
  ir_report:  0.15,   // IR report — admin-scored
};

const BONUS_MAX       = 10;   // max bonus points addable on top of primary
const BONUS_LABS_MAX  = 5;    // up to +5 from extra labs
const BONUS_ALERT_MAX = 5;    // up to +5 from extra alerts

function getGrade(primaryScore) {
  if (primaryScore >= 85) return { grade: 'Distinction', color: '#10b981' };
  if (primaryScore >= 70) return { grade: 'Merit',       color: '#3B82F6' };
  if (primaryScore >= 55) return { grade: 'Pass',         color: '#F59E0B' };
  return                   { grade: 'Refer',              color: '#EF4444' };
}

function computeFinalScore(userId) {

  // ── 1. Curriculum labs (mandatory tagged labs only) ───────────────────────
  // is_visible=1 must match the denominator below. Without it, hiding a lab
  // after trainees answered it removed its points from the max but kept them in
  // the earned total, pushing the percentage above 100.
  const curriculumEarned = db.prepare(`
    SELECT COALESCE(SUM(ua.pts_awarded),0) AS s
    FROM user_answers ua
    JOIN questions q  ON q.id  = ua.question_id
    JOIN labs      l  ON l.id  = q.lab_id
    WHERE ua.user_id=? AND ua.is_correct=1
      AND l.lab_id IS NOT NULL
      AND l.is_visible=1
      AND l.slug != 'graduation-capstone'
  `).get(userId).s;

  const curriculumMax = db.prepare(`
    SELECT COALESCE(SUM(q.points),0) AS s
    FROM questions q
    JOIN labs l ON l.id = q.lab_id
    WHERE l.lab_id IS NOT NULL
      AND l.is_visible=1
      AND l.slug != 'graduation-capstone'
  `).get().s;

  const labsPct = curriculumMax > 0 ? (curriculumEarned / curriculumMax) * 100 : 0;

  // ── 2. Alert triage — curriculum-linked alerts only ───────────────────────
  // Alerts referenced by at least one curriculum-tagged lab
  const curriculumAlertIds = db.prepare(`
    SELECT DISTINCT soc_alerts.id
    FROM soc_alerts
    JOIN labs l ON (
      l.alert_refs LIKE '%"'||soc_alerts.id||'"%'
      OR l.alert_refs LIKE '%'''||soc_alerts.id||'''%'
    )
    WHERE l.lab_id IS NOT NULL
  `).all().map(r => r.id);

  let alertsPct = 0;
  if (curriculumAlertIds.length > 0) {
    // Scoped to curriculum alerts, matching this component's definition.
    // It previously measured accuracy across ALL closures, so optional practice
    // alerts moved the official grade and a wrong answer on an extra alert cost
    // marks that had nothing to do with the curriculum.
    const placeholders = curriculumAlertIds.map(() => '?').join(',');
    const alertRow = db.prepare(`
      SELECT COUNT(*) AS total,
             SUM(CASE WHEN is_correct=1 THEN 1 ELSE 0 END) AS correct
      FROM alert_closures
      WHERE user_id=? AND alert_id IN (${placeholders})
    `).get(userId, ...curriculumAlertIds);
    // Accuracy over the curriculum alerts the trainee actually triaged.
    // Scoping to curriculum alerts is the fix (optional practice alerts used to
    // move the official grade); the denominator stays "attempted" rather than
    // the full curriculum set, which would retroactively re-grade every cohort
    // against 100+ alerts they were never asked to complete.
    alertsPct = alertRow.total > 0
      ? (Number(alertRow.correct || 0) / alertRow.total) * 100
      : 0;
  }

  // ── 3. Graduation theory + practical ─────────────────────────────────────
  const gradLab = db.prepare("SELECT id FROM labs WHERE slug='graduation-capstone'").get();
  let theoryPct = 0, practicalPct = 0, irScore = null;

  if (gradLab) {
    const theoryEarned = db.prepare(`
      SELECT COALESCE(SUM(pts_awarded),0) AS s FROM user_answers
      WHERE user_id=? AND question_id IN
      (SELECT id FROM questions WHERE lab_id=? AND order_index<=40)
    `).get(userId, gradLab.id).s;

    const theoryMax = db.prepare(`
      SELECT COALESCE(SUM(points),0) AS s FROM questions
      WHERE lab_id=? AND order_index<=40
    `).get(gradLab.id).s;

    theoryPct = theoryMax > 0 ? (theoryEarned / theoryMax) * 100 : 0;

    const practEarned = db.prepare(`
      SELECT COALESCE(SUM(pts_awarded),0) AS s FROM user_answers
      WHERE user_id=? AND question_id IN
      (SELECT id FROM questions WHERE lab_id=? AND order_index>=41)
    `).get(userId, gradLab.id).s;

    const practMax = db.prepare(`
      SELECT COALESCE(SUM(points),0) AS s FROM questions
      WHERE lab_id=? AND order_index>=41
    `).get(gradLab.id).s;

    practicalPct = practMax > 0 ? (practEarned / practMax) * 100 : 0;

    const sub = db.prepare(`
      SELECT ir_score FROM capstone_submissions
      WHERE user_id=? AND lab_slug='graduation-capstone'
      ORDER BY created_at DESC LIMIT 1
    `).get(userId);
    irScore = sub?.ir_score ?? null;
  }

  // ── 4. Primary weighted score ─────────────────────────────────────────────
  // Components that cannot be earned are dropped and their weight is shared
  // across the rest, rather than scored as 0. Scoring an unavailable component
  // as 0 silently capped every trainee's grade: with no curriculum alerts
  // configured, the 20% alert weight made 80/100 the maximum achievable score
  // and Distinction (>=85) unreachable for the whole cohort.
  const irPending = irScore === null;
  const alertsAvailable = curriculumAlertIds.length > 0;

  const activeComponents = [
    { pct: labsPct,      weight: WEIGHTS.labs },
    { pct: theoryPct,    weight: WEIGHTS.theory },
    { pct: practicalPct, weight: WEIGHTS.practical },
  ];
  if (alertsAvailable)  activeComponents.push({ pct: alertsPct, weight: WEIGHTS.alerts });
  if (!irPending)       activeComponents.push({ pct: irScore,   weight: WEIGHTS.ir_report });

  const activeWeight = activeComponents.reduce((sum, c) => sum + c.weight, 0);
  let primaryScore = activeWeight > 0
    ? activeComponents.reduce((sum, c) => sum + (c.pct * c.weight / activeWeight), 0)
    : 0;
  primaryScore = Math.round(Math.min(100, Math.max(0, primaryScore)));

  // ── 5. Bonus — extra labs (untagged / Advanced Track) ────────────────────
  const extraLabsCompleted = db.prepare(`
    SELECT COUNT(DISTINCT up.lab_id) AS c
    FROM user_progress up
    JOIN labs l ON l.id = up.lab_id
    WHERE up.user_id=? AND up.status='completed'
      AND (l.lab_id IS NULL OR l.lab_id = '')
      AND l.is_visible=1
      AND l.slug != 'graduation-capstone'
  `).get(userId).c;

  const extraLabsTotal = db.prepare(`
    SELECT COUNT(*) AS c FROM labs
    WHERE (lab_id IS NULL OR lab_id = '')
      AND is_visible=1
      AND slug != 'graduation-capstone'
  `).get().c;

  const bonusLabsPts = extraLabsTotal > 0
    ? Math.round((extraLabsCompleted / extraLabsTotal) * BONUS_LABS_MAX * 10) / 10
    : 0;

  // ── 6. Bonus — extra alerts triaged ──────────────────────────────────────
  // Count correct closures on alerts OUTSIDE the curriculum set. The previous
  // arithmetic (all correct closures minus the required count) assumed the
  // required alerts had all been triaged and answered correctly, so a trainee
  // who skipped required alerts had their curriculum work counted as bonus.
  const correctExtra = curriculumAlertIds.length > 0
    ? db.prepare(`
        SELECT COUNT(*) AS c FROM alert_closures
        WHERE user_id=? AND is_correct=1
          AND alert_id NOT IN (${curriculumAlertIds.map(() => '?').join(',')})
      `).get(userId, ...curriculumAlertIds).c
    : db.prepare(`SELECT COUNT(*) AS c FROM alert_closures WHERE user_id=? AND is_correct=1`).get(userId).c;

  const bonusAlertPts = Math.min(
    BONUS_ALERT_MAX,
    Math.round(Math.max(0, correctExtra) / 10 * 10) / 10
  );

  const totalBonus = Math.min(BONUS_MAX, Math.round((bonusLabsPts + bonusAlertPts) * 10) / 10);
  const finalScore = Math.min(110, primaryScore + totalBonus);

  const { grade, color } = getGrade(primaryScore); // grade from primary only

  return {
    final_score:    finalScore,
    primary_score:  primaryScore,
    bonus_points:   totalBonus,
    grade,
    grade_color:    color,
    ir_pending:     irPending,
    components: {
      curriculum_labs: { pct: Math.round(labsPct),      weight: WEIGHTS.labs,      earned: curriculumEarned, max: curriculumMax },
      // applies=false means the component was excluded and its weight shared
      // across the others — the UI should show "not applicable", not 0%.
      alert_triage:    { pct: Math.round(alertsPct),    weight: WEIGHTS.alerts,    applies: alertsAvailable, available: curriculumAlertIds.length },
      theory:          { pct: Math.round(theoryPct),    weight: WEIGHTS.theory                                                   },
      practical:       { pct: Math.round(practicalPct), weight: WEIGHTS.practical                                                },
      ir_report:       { score: irScore,                weight: WEIGHTS.ir_report,  pending: irPending                           },
    },
    bonus: {
      extra_labs_completed: extraLabsCompleted,
      extra_labs_total:     extraLabsTotal,
      bonus_from_labs:      bonusLabsPts,
      extra_alerts_correct: Math.max(0, correctExtra),
      bonus_from_alerts:    bonusAlertPts,
      total:                totalBonus,
    },
  };
}

module.exports = { computeFinalScore, getGrade, WEIGHTS };
