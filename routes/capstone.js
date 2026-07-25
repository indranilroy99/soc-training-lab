'use strict';

const path   = require('path');
const fs     = require('fs');
const { db } = require('../db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { ok, badRequest, notFound, forbidden } = require('../middleware/response');
const { parseUpload, UPLOAD_DIR, REPORT_ALLOWED } = require('../middleware/upload');
const { requireTrainingWriteAccess } = require('../services/training_window');
const { syncLabProgress, isAssessmentLabSlug } = require('../services/lab_progress');

const SUBMISSION_GROUPS = [
  {
    key: 'weekly-reports',
    label: 'Weekly Reports',
    order: 1,
    description: 'Cohort report folders for scheduled weekly evidence packs and written exercises.',
  },
  {
    key: 'assessment-deliverables',
    label: 'Assessment Deliverables',
    order: 2,
    description: 'Required instructor-reviewed submissions for the two controlled assessment windows.',
  },
  {
    key: 'legacy-uploads',
    label: 'Legacy Uploads',
    order: 3,
    description: 'Older uploads retained for continuity after the assignment library upgrade.',
  },
];

const GROUP_BY_KEY = new Map(SUBMISSION_GROUPS.map(group => [group.key, group]));

const TRACKED_SUBMISSION_ASSIGNMENTS = [
  {
    slug: 'week-1-lab-report',
    label: 'Week 1 Lab Report',
    type: 'lab_report',
    cadence: 'Week 1',
    group: 'weekly-reports',
    required: true,
    description: 'Upload the first weekly evidence pack, write-up, or classroom report assigned by the instructor.',
  },
  {
    slug: 'week-2-lab-report',
    label: 'Week 2 Lab Report',
    type: 'lab_report',
    cadence: 'Week 2',
    group: 'weekly-reports',
    required: true,
    description: 'Upload the second weekly evidence pack, write-up, or classroom report assigned by the instructor.',
  },
  {
    slug: 'lab-s2-20',
    label: 'Capstone 1 — Tech Assessment',
    type: 'assessment',
    cadence: 'Capstone 1',
    group: 'assessment-deliverables',
    required: true,
    linked_lab_slug: 'lab-s2-20',
    description: 'Submit the required capstone 1 assessment attachment or investigation write-up from the controlled exam window.',
  },
  {
    slug: 'graduation-capstone',
    label: 'Graduation Capstone — Operation Nightfall',
    type: 'assessment',
    cadence: 'Capstone 2',
    group: 'assessment-deliverables',
    required: true,
    linked_lab_slug: 'graduation-capstone',
    description: 'Submit the final Operation Nightfall incident report once the evidence review and written analysis are complete.',
  },
];

const PROFILE_SUBMISSION_ASSIGNMENTS = TRACKED_SUBMISSION_ASSIGNMENTS.filter(assignment =>
  assignment.group === 'weekly-reports'
);

const LEGACY_SUBMISSION_ASSIGNMENTS = [
  {
    slug: 'capstone-1',
    label: 'Legacy Capstone 1 Upload',
    type: 'legacy_capstone',
    cadence: 'Legacy',
    group: 'legacy-uploads',
    required: false,
    deprecated: true,
    description: 'Older upload retained from the pre-library profile workflow.',
  },
  {
    slug: 'capstone-2',
    label: 'Legacy Capstone 2 Upload',
    type: 'legacy_capstone',
    cadence: 'Legacy',
    group: 'legacy-uploads',
    required: false,
    deprecated: true,
    description: 'Older upload retained from the pre-library profile workflow.',
  },
];

const SUBMISSION_ASSIGNMENTS = [
  ...TRACKED_SUBMISSION_ASSIGNMENTS,
  ...LEGACY_SUBMISSION_ASSIGNMENTS,
];

const ASSIGNMENT_BY_SLUG = new Map(SUBMISSION_ASSIGNMENTS.map(assignment => [assignment.slug, assignment]));
const TRACKED_ASSIGNMENT_BY_SLUG = new Map(TRACKED_SUBMISSION_ASSIGNMENTS.map(assignment => [assignment.slug, assignment]));

// Slugs that accept trainee report/evidence submissions.
const CAPSTONE_SLUGS = new Set(SUBMISSION_ASSIGNMENTS.map(assignment => assignment.slug));

function deleteSubmissionFiles(submissionId) {
  const oldFiles = db.prepare(`SELECT stored_name FROM capstone_files WHERE submission_id=?`).all(submissionId);
  oldFiles.forEach(file => {
    const filePath = path.join(UPLOAD_DIR, file.stored_name);
    try { fs.unlinkSync(filePath); } catch {}
  });
  db.prepare(`DELETE FROM capstone_files WHERE submission_id=?`).run(submissionId);
}

function hydrateSubmission(submission) {
  if (!submission) return null;
  const assignment = ASSIGNMENT_BY_SLUG.get(submission.lab_slug);
  return {
    ...submission,
    lab_title: submission.lab_title || assignment?.label || submission.lab_slug,
    slot_label: assignment?.label || null,
    assignment_group: assignment?.group || null,
    required_assignment: !!assignment?.required,
    deprecated_assignment: !!assignment?.deprecated,
    files: db.prepare(
      `SELECT id, original_name, mime_type, file_size, uploaded_at FROM capstone_files WHERE submission_id=?`
    ).all(submission.id),
  };
}

function decorateAssignment(assignment, submission, order) {
  const groupMeta = GROUP_BY_KEY.get(assignment.group) || null;
  return {
    ...assignment,
    order,
    group_label: groupMeta?.label || assignment.group,
    group_description: groupMeta?.description || '',
    submitted: !!submission,
    submission: submission || null,
  };
}

function buildAssignmentGroups(assignments) {
  const groups = [];
  const byGroup = new Map();
  for (const assignment of assignments) {
    const groupMeta = GROUP_BY_KEY.get(assignment.group) || {
      key: assignment.group,
      label: assignment.group,
      order: 999,
      description: '',
    };
    if (!byGroup.has(groupMeta.key)) {
      const group = {
        key: groupMeta.key,
        label: groupMeta.label,
        order: groupMeta.order,
        description: groupMeta.description,
        items: [],
      };
      byGroup.set(groupMeta.key, group);
      groups.push(group);
    }
    byGroup.get(groupMeta.key).items.push(assignment);
  }
  return groups
    .sort((left, right) => left.order - right.order)
    .map(group => {
      const visibleItems = group.items.filter(item => !item.deprecated);
      const requiredItems = visibleItems.filter(item => item.required);
      return {
        ...group,
        total: visibleItems.length,
        submitted: visibleItems.filter(item => item.submitted).length,
        required_total: requiredItems.length,
        required_submitted: requiredItems.filter(item => item.submitted).length,
      };
    });
}

function buildSubmissionCatalog(bySlug, { includeLegacy = false, assignments: trackedAssignments = TRACKED_SUBMISSION_ASSIGNMENTS } = {}) {
  let order = 0;
  const assignments = trackedAssignments.map(assignment => {
    order += 1;
    return decorateAssignment(assignment, bySlug.get(assignment.slug) || null, order);
  });
  if (includeLegacy) {
    for (const assignment of LEGACY_SUBMISSION_ASSIGNMENTS) {
      const submission = bySlug.get(assignment.slug) || null;
      if (!submission) continue;
      order += 1;
      assignments.push(decorateAssignment(assignment, submission, order));
    }
  }
  const groups = buildAssignmentGroups(assignments);
  const visibleAssignments = assignments.filter(assignment => !assignment.deprecated);
  const requiredAssignments = visibleAssignments.filter(assignment => assignment.required);
  const optionalAssignments = visibleAssignments.filter(assignment => !assignment.required);
  return {
    slots: assignments,
    assignments,
    groups,
    summary: {
      total: visibleAssignments.length,
      submitted: visibleAssignments.filter(assignment => assignment.submitted).length,
      required_total: requiredAssignments.length,
      required_submitted: requiredAssignments.filter(assignment => assignment.submitted).length,
      optional_total: optionalAssignments.length,
      optional_submitted: optionalAssignments.filter(assignment => assignment.submitted).length,
      required_complete: requiredAssignments.every(assignment => assignment.submitted),
    },
  };
}

// ── POST /api/labs/:slug/capstone/submit ──────────────────────────────────────
async function submitCapstone(req, res, slug) {
  const user = requireAuth(req, res); if (!user) return;
  const access = requireTrainingWriteAccess(user, res); if (!access) return;

  if (!CAPSTONE_SLUGS.has(slug)) return notFound(res, 'Not a submission-enabled assignment');
  // Capstone deliverables accept uploads only while the exam window is open;
  // weekly reports are not window-gated.
  if (isAssessmentLabSlug(slug) && user.role !== 'admin' && !access.assessments_open) {
    return forbidden(res, 'Assessment submissions open only during the scheduled exam window.');
  }

  let fields, files, warnings;
  try {
    // Reports and capstone deliverables accept PDF/Word documents only.
    ({ fields, files, warnings } = await parseUpload(req, { allowed: REPORT_ALLOWED }));
  } catch (error) {
    return badRequest(res, error.message || 'Upload failed');
  }

  const reportText = (fields.report_text || '').trim().substring(0, 50000);
  if (!reportText && files.length === 0) {
    return badRequest(res, 'Attach a file or add a short submission note');
  }

  const existing = db.prepare(
    `SELECT id, ir_score, reviewed_at, status FROM capstone_submissions WHERE user_id=? AND lab_slug=?`
  ).get(user.id, slug);

  // Same protection as deleteMySubmission: a reviewed submission is the
  // instructor's record. Without this, a trainee could erase a failing grade
  // simply by re-uploading, since the update clears ir_score and status.
  if (existing && user.role !== 'admin') {
    const reviewed = existing.ir_score !== null || existing.reviewed_at
      || ['passed', 'failed', 'reviewed'].includes(String(existing.status || ''));
    if (reviewed) {
      return forbidden(res, 'This submission has already been reviewed by your instructor. Ask them to reopen it before resubmitting.');
    }
  }

  let submissionId;
  if (existing) {
    // Clear the previous review. Keeping ir_score/reviewed_at meant a brand-new,
    // unreviewed report was scored with the OLD report's grade, and the admin
    // queue showed it as already graded.
    db.prepare(
      `UPDATE capstone_submissions
          SET report_text=?, status='submitted', updated_at=datetime('now'),
              ir_score=NULL, reviewed_at=NULL, reviewed_by=NULL, admin_notes=NULL
        WHERE id=?`
    ).run(reportText, existing.id);
    submissionId = existing.id;
    deleteSubmissionFiles(existing.id);
  } else {
    const result = db.prepare(
      `INSERT INTO capstone_submissions (user_id, lab_slug, report_text) VALUES (?,?,?)`
    ).run(user.id, slug, reportText);
    submissionId = result.lastInsertRowid;
  }

  const insertFile = db.prepare(
    `INSERT INTO capstone_files (submission_id, original_name, stored_name, mime_type, file_size) VALUES (?,?,?,?,?)`
  );
  files.forEach(file => {
    insertFile.run(submissionId, file.originalName, file.storedName, file.mimeType, file.size);
  });

  const lab = db.prepare(`SELECT id, slug, is_exam FROM labs WHERE slug=?`).get(slug);
  const progress = lab ? syncLabProgress(user.id, lab) : null;

  return ok(res, {
    submission_id: submissionId,
    files_saved: files.length,
    warnings: warnings || [],
    lab_status: progress?.status || 'in_progress',
    completed: !!progress?.completed,
    completed_questions: progress?.questions_done || 0,
    total_questions: progress?.total_questions || 0,
  });
}

// ── GET /api/labs/:slug/capstone/submission ───────────────────────────────────
async function getMySubmission(req, res, slug) {
  const user = requireAuth(req, res); if (!user) return;
  if (!CAPSTONE_SLUGS.has(slug)) return notFound(res, 'Not a submission-enabled assignment');

  const submission = db.prepare(
    `SELECT id, report_text, status, admin_notes, created_at, updated_at FROM capstone_submissions WHERE user_id=? AND lab_slug=?`
  ).get(user.id, slug);

  if (!submission) return ok(res, { submission: null });

  return ok(res, { submission: hydrateSubmission({ ...submission, lab_slug: slug }) });
}

// ── GET /api/me/submissions ──────────────────────────────────────────────────
async function listMySubmissionSlots(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  const placeholders = PROFILE_SUBMISSION_ASSIGNMENTS.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT id, lab_slug, report_text, status, admin_notes, ir_score, reviewed_at, created_at, updated_at
    FROM capstone_submissions
    WHERE user_id=? AND lab_slug IN (${placeholders})
  `).all(user.id, ...PROFILE_SUBMISSION_ASSIGNMENTS.map(assignment => assignment.slug));
  const bySlug = new Map(rows.map(row => [row.lab_slug, hydrateSubmission(row)]));
  return ok(res, buildSubmissionCatalog(bySlug, {
    includeLegacy: false,
    assignments: PROFILE_SUBMISSION_ASSIGNMENTS,
  }));
}

// ── DELETE /api/labs/:slug/capstone/submission ───────────────────────────────
async function deleteMySubmission(req, res, slug) {
  const user = requireAuth(req, res); if (!user) return;
  const access = requireTrainingWriteAccess(user, res); if (!access) return;

  if (!CAPSTONE_SLUGS.has(slug)) return notFound(res, 'Not a submission-enabled assignment');
  // Same gate as submitCapstone — a closed exam window must freeze the
  // destructive write too, or a graded deliverable can be deleted with no
  // resubmission path.
  if (isAssessmentLabSlug(slug) && user.role !== 'admin' && !access.assessments_open) {
    return forbidden(res, 'Assessment submissions can only be changed during the scheduled exam window.');
  }
  const existing = db.prepare(
    `SELECT id, ir_score, reviewed_at, status FROM capstone_submissions WHERE user_id=? AND lab_slug=?`
  ).get(user.id, slug);
  if (!existing) return ok(res, { removed: false });
  // A graded submission is the instructor's record, not the trainee's to
  // destroy — deleting it also wiped the review (ir_score, notes, reviewer).
  const reviewed = existing.ir_score !== null || existing.reviewed_at
    || ['passed', 'failed', 'reviewed'].includes(String(existing.status || ''));
  if (reviewed && user.role !== 'admin') {
    return forbidden(res, 'This submission has already been reviewed by your instructor and can no longer be removed.');
  }

  db.transaction(() => {
    deleteSubmissionFiles(existing.id);
    db.prepare(`DELETE FROM capstone_submissions WHERE id=?`).run(existing.id);
  })();

  const lab = db.prepare(`SELECT id, slug, is_exam FROM labs WHERE slug=?`).get(slug);
  const progress = lab ? syncLabProgress(user.id, lab) : null;

  return ok(res, {
    removed: true,
    lab_status: progress?.status || 'not_started',
    completed: !!progress?.completed,
  });
}

// ── GET /api/admin/analysts/:id/capstone-submissions ─────────────────────────
async function adminGetSubmissions(req, res, userId) {
  const admin = requireAdmin(req, res); if (!admin) return;

  const submissions = db.prepare(`
    SELECT cs.id, cs.lab_slug, cs.report_text, cs.status, cs.admin_notes,
           cs.reviewed_at, cs.created_at, cs.updated_at,
           l.title AS lab_title
    FROM capstone_submissions cs
    LEFT JOIN labs l ON l.slug = cs.lab_slug
    WHERE cs.user_id = ?
    ORDER BY cs.created_at DESC
  `).all(userId);

  const hydrated = submissions.map(submission => hydrateSubmission(submission));
  const slotSubmissions = new Map(
    hydrated
      .filter(submission => ASSIGNMENT_BY_SLUG.has(submission.lab_slug))
      .map(submission => [submission.lab_slug, submission])
  );

  return ok(res, {
    submissions: hydrated,
    ...buildSubmissionCatalog(slotSubmissions, { includeLegacy: true }),
  });
}

// ── GET /api/admin/capstone-submissions ──────────────────────────────────────
async function adminListSubmissionMatrix(req, res) {
  const admin = requireAdmin(req, res); if (!admin) return;

  const analysts = db.prepare(`
    SELECT id, username, display_name, email, institution, last_active_at, is_active
      FROM users
     WHERE role='analyst' AND is_active=1
     ORDER BY COALESCE(NULLIF(display_name,''), username) COLLATE NOCASE
  `).all();

  const trackedSlugs = TRACKED_SUBMISSION_ASSIGNMENTS.map(assignment => assignment.slug);
  const placeholders = trackedSlugs.map(() => '?').join(',');
  const submissions = db.prepare(`
    SELECT cs.id, cs.user_id, cs.lab_slug, cs.report_text, cs.status, cs.admin_notes,
           cs.ir_score, cs.reviewed_at, cs.created_at, cs.updated_at,
           l.title AS lab_title
      FROM capstone_submissions cs
      LEFT JOIN labs l ON l.slug = cs.lab_slug
     WHERE cs.lab_slug IN (${placeholders})
     ORDER BY cs.updated_at DESC, cs.created_at DESC
  `).all(...trackedSlugs).map(submission => hydrateSubmission(submission));

  const byUserAssignment = new Map(submissions.map(submission => [`${submission.user_id}:${submission.lab_slug}`, submission]));
  const requiredAssignments = TRACKED_SUBMISSION_ASSIGNMENTS.filter(assignment => assignment.required);
  const rows = analysts.map(user => {
    const assignments = TRACKED_SUBMISSION_ASSIGNMENTS.map((assignment, index) => {
      const submission = byUserAssignment.get(`${user.id}:${assignment.slug}`) || null;
      return decorateAssignment(assignment, submission, index + 1);
    });
    const submittedCount = assignments.filter(assignment => assignment.submitted).length;
    const requiredSubmittedCount = assignments.filter(assignment => assignment.required && assignment.submitted).length;
    const missingRequiredCount = requiredAssignments.length - requiredSubmittedCount;
    const pendingReviewCount = assignments.filter(assignment => assignment.submission?.status === 'submitted').length;
    const reviewedCount = assignments.filter(assignment => assignment.submission && assignment.submission.status !== 'submitted').length;
    const lastSubmission = assignments
      .map(assignment => assignment.submission?.updated_at || assignment.submission?.created_at || null)
      .filter(Boolean)
      .sort()
      .pop() || null;
    return {
      user,
      slots: assignments,
      assignments,
      groups: buildAssignmentGroups(assignments),
      submitted_count: submittedCount,
      submitted_required_count: requiredSubmittedCount,
      missing_count: missingRequiredCount,
      pending_review_count: pendingReviewCount,
      reviewed_count: reviewedCount,
      complete: requiredSubmittedCount === requiredAssignments.length,
      last_submission_at: lastSubmission,
    };
  });

  const totalExpected = analysts.length * requiredAssignments.length;
  const submittedRequiredTotal = rows.reduce((sum, row) => sum + row.submitted_required_count, 0);
  const pendingReviewTotal = rows.reduce((sum, row) => sum + row.pending_review_count, 0);
  return ok(res, {
    slots: TRACKED_SUBMISSION_ASSIGNMENTS.map((assignment, index) => ({
      ...assignment,
      order: index + 1,
      group_label: GROUP_BY_KEY.get(assignment.group)?.label || assignment.group,
    })),
    assignments: TRACKED_SUBMISSION_ASSIGNMENTS.map((assignment, index) => ({
      ...assignment,
      order: index + 1,
      group_label: GROUP_BY_KEY.get(assignment.group)?.label || assignment.group,
    })),
    groups: buildAssignmentGroups(
      TRACKED_SUBMISSION_ASSIGNMENTS.map((assignment, index) => decorateAssignment(assignment, null, index + 1))
    ),
    rows,
    summary: {
      analysts: analysts.length,
      total: TRACKED_SUBMISSION_ASSIGNMENTS.length,
      required_assignments: requiredAssignments.length,
      optional_assignments: TRACKED_SUBMISSION_ASSIGNMENTS.length - requiredAssignments.length,
      total_expected: totalExpected,
      submitted: submittedRequiredTotal,
      missing: totalExpected - submittedRequiredTotal,
      complete_analysts: rows.filter(row => row.complete).length,
      pending_review: pendingReviewTotal,
    },
  });
}

// ── GET /api/admin/capstone-files/:id/download ───────────────────────────────
async function adminDownloadFile(req, res, fileId) {
  const admin = requireAdmin(req, res); if (!admin) return;

  const file = db.prepare(`SELECT * FROM capstone_files WHERE id=?`).get(fileId);
  if (!file) return notFound(res, 'File not found');

  const uploadRoot = path.resolve(UPLOAD_DIR);
  const filePath = path.resolve(UPLOAD_DIR, file.stored_name);
  if (!filePath.startsWith(uploadRoot + path.sep)) return badRequest(res, 'Invalid path');
  if (!fs.existsSync(filePath)) return notFound(res, 'File missing from disk');

  const safeName = file.original_name.replace(/[^a-zA-Z0-9._\-() ]/g, '_');
  res.writeHead(200, {
    'Content-Type': file.mime_type,
    'Content-Disposition': `attachment; filename="${safeName}"`,
    'Content-Length': file.file_size,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(filePath).pipe(res);
}

// ── PUT /api/admin/capstone-submissions/:id/review ───────────────────────────
async function adminReviewSubmission(req, res, subId) {
  const admin = requireAdmin(req, res); if (!admin) return;

  let body;
  try {
    const { parseBody } = require('../middleware/security');
    body = await parseBody(req);
  } catch { body = {}; }

  const { status, admin_notes, ir_score } = body;
  const validStatuses = ['submitted', 'reviewed', 'passed', 'failed'];
  if (!validStatuses.includes(status)) return badRequest(res, 'Invalid status');

  const irScoreVal = ir_score !== undefined && ir_score !== null && ir_score !== ''
    ? Math.min(100, Math.max(0, parseInt(ir_score, 10) || 0))
    : null;

  const result = db.prepare(`
    UPDATE capstone_submissions
    SET status=?, admin_notes=?, ir_score=?, reviewed_by=?, reviewed_at=datetime('now'), updated_at=datetime('now')
    WHERE id=?
  `).run(status, (admin_notes || '').substring(0, 2000), irScoreVal, admin.id, subId);

  if (!result.changes) return notFound(res, 'Submission not found');
  return ok(res, { updated: true });
}

module.exports = {
  submitCapstone,
  getMySubmission,
  listMySubmissionSlots,
  deleteMySubmission,
  adminGetSubmissions,
  adminListSubmissionMatrix,
  adminDownloadFile,
  adminReviewSubmission,
  CAPSTONE_SLUGS,
  SUBMISSION_SLOTS: TRACKED_SUBMISSION_ASSIGNMENTS,
  SUBMISSION_ASSIGNMENTS,
};
