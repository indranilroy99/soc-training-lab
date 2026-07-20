'use strict';

// ── Destructive maintenance guard ─────────────────────────────────────────
// Content-update scripts (update-*.js, sync-lab-content.js) are re-run on every
// deploy. Several of them delete and re-insert questions or alerts, which
// cascades away trainee answers, progress, and alert closures. These helpers
// let a script detect that it is about to destroy graded work and stop.
//
// Set DIAAS_ALLOW_DESTRUCTIVE=1 to override — intended for a fresh install or
// a deliberate, backed-up content reset.

// Each maintenance script opens its own better-sqlite3 handle, so the handle is
// passed in rather than pulling in the db.js singleton (which would open a
// second connection and run migrations as a side effect).

function destructiveAllowed() {
  return process.env.DIAAS_ALLOW_DESTRUCTIVE === '1';
}

function countTraineeWorkForLab(db, labId) {
  const answers = db.prepare(`SELECT COUNT(*) AS c FROM user_answers WHERE lab_id=?`).get(labId).c;
  const drafts  = db.prepare(`SELECT COUNT(*) AS c FROM draft_answers WHERE lab_id=?`).get(labId).c;
  const progress = db.prepare(`SELECT COUNT(*) AS c FROM user_progress WHERE lab_id=?`).get(labId).c;
  return { answers, drafts, progress, total: answers + drafts + progress };
}

// Returns true when the caller may proceed with a destructive rewrite.
// Logs and returns false when trainee work would be lost.
function assertSafeToRewriteLab(db, labId, label) {
  const work = countTraineeWorkForLab(db, labId);
  if (work.total === 0) return true;
  if (destructiveAllowed()) {
    console.warn(
      `  ! ${label}: rewriting despite ${work.answers} answer(s), ${work.drafts} draft(s), ` +
      `${work.progress} progress row(s) — DIAAS_ALLOW_DESTRUCTIVE=1 was set`
    );
    return true;
  }
  console.warn(
    `  ! ${label}: SKIPPED — ${work.answers} trainee answer(s), ${work.drafts} draft(s) and ` +
    `${work.progress} progress row(s) exist and would be deleted by a question rewrite.\n` +
    `    Re-run with DIAAS_ALLOW_DESTRUCTIVE=1 after taking a backup if this is intended.`
  );
  return false;
}

function countAlertClosures(db) {
  return db.prepare(`SELECT COUNT(*) AS c FROM alert_closures`).get().c;
}

module.exports = {
  destructiveAllowed,
  countTraineeWorkForLab,
  assertSafeToRewriteLab,
  countAlertClosures,
};
