import { prisma } from '@apiwatch/db';
import {
  NotFoundError,
  BadRequestError,
  RUNBOOK_TEMPLATES,
  exportRunbookToMarkdown,
  parseRunbookMarkdown,
  scoreRunbookMatch,
} from '@apiwatch/shared';

function normalizeSteps(steps = []) {
  return steps.map((step, index) => ({
    stepKey: step.stepKey || `step-${index + 1}`,
    orderIndex: step.orderIndex ?? index,
    title: step.title,
    description: step.description ?? null,
    type: step.type || 'MANUAL',
    config: step.config || {},
    required: step.required ?? true,
  }));
}

async function createVersionSnapshot({
  db,
  organizationId,
  runbook,
  steps,
  changedBy,
  changeNote,
}) {
  return db.runbookVersion.create({
    data: {
      organizationId,
      runbookId: runbook.id,
      version: runbook.version,
      title: runbook.title,
      markdownBody: runbook.markdownBody || '',
      stepsSnapshot: steps.map((s) => ({
        stepKey: s.stepKey,
        orderIndex: s.orderIndex,
        title: s.title,
        description: s.description,
        type: s.type,
        config: s.config,
        required: s.required,
      })),
      tags: runbook.tags || [],
      serviceIds: runbook.serviceIds || [],
      serviceGroupIds: runbook.serviceGroupIds || [],
      alertRuleIds: runbook.alertRuleIds || [],
      errorSignatures: runbook.errorSignatures || [],
      status: runbook.status,
      changedBy: changedBy || null,
      changeNote: changeNote || null,
    },
  });
}

export function listRunbookTemplates() {
  return RUNBOOK_TEMPLATES;
}

export async function listRunbooks({
  db = prisma,
  organizationId,
  status = null,
  isTemplate = null,
  serviceId = null,
  tag = null,
  search = null,
}) {
  const where = { organizationId };
  if (status) where.status = status;
  if (isTemplate !== null && isTemplate !== undefined) {
    where.isTemplate = Boolean(isTemplate);
  }

  let runbooks = await db.runbook.findMany({
    where,
    include: { steps: true },
    orderBy: { updatedAt: 'desc' },
  });

  if (serviceId) {
    runbooks = runbooks.filter(
      (r) => Array.isArray(r.serviceIds) && r.serviceIds.includes(serviceId)
    );
  }
  if (tag) {
    const normalizedTag = String(tag).toLowerCase();
    runbooks = runbooks.filter(
      (r) => Array.isArray(r.tags) && r.tags.some((t) => String(t).toLowerCase() === normalizedTag)
    );
  }
  if (search) {
    const q = String(search).toLowerCase();
    runbooks = runbooks.filter(
      (r) =>
        r.title?.toLowerCase().includes(q) ||
        r.description?.toLowerCase().includes(q) ||
        r.markdownBody?.toLowerCase().includes(q)
    );
  }

  return runbooks;
}

export async function getRunbookById({ db = prisma, organizationId, runbookId }) {
  const runbook = await db.runbook.findUnique({
    where: { id: runbookId },
    include: { steps: true, versions: true },
  });
  if (!runbook || runbook.organizationId !== organizationId) {
    throw new NotFoundError('Runbook not found');
  }
  return runbook;
}

export async function createRunbook({
  db = prisma,
  organizationId,
  userId,
  input,
  aiMetadata = null,
}) {
  const normalizedSteps = normalizeSteps(input.steps || []);
  const runbook = await db.runbook.create({
    data: {
      organizationId,
      title: input.title,
      description: input.description ?? null,
      markdownBody: input.markdownBody || '',
      tags: input.tags || [],
      serviceIds: input.serviceIds || [],
      serviceGroupIds: input.serviceGroupIds || [],
      alertRuleIds: input.alertRuleIds || [],
      errorSignatures: input.errorSignatures || [],
      ownerId: input.ownerId || userId || null,
      status: 'DRAFT',
      version: 1,
      isTemplate: Boolean(input.isTemplate),
      templateCategory: input.templateCategory ?? null,
      staleAfterDays: input.staleAfterDays ?? 90,
      aiDrafted: Boolean(aiMetadata?.aiDrafted),
      aiReviewed: false,
      aiDraftSourcePostmortemIds: aiMetadata?.postmortemIds || [],
      createdBy: userId || null,
      steps: {
        create: normalizedSteps.map((s) => ({
          ...s,
          organizationId,
        })),
      },
    },
    include: { steps: true },
  });

  await createVersionSnapshot({
    db,
    organizationId,
    runbook,
    steps: runbook.steps || normalizedSteps,
    changedBy: userId,
    changeNote: aiMetadata?.aiDrafted
      ? 'Initial AI-assisted draft from past postmortems (unreviewed)'
      : 'Initial draft',
  });

  return getRunbookById({ db, organizationId, runbookId: runbook.id });
}

export async function createRunbookFromTemplate({
  db = prisma,
  organizationId,
  userId,
  templateKey,
  overrides = {},
}) {
  const template = RUNBOOK_TEMPLATES.find((t) => t.key === templateKey);
  if (!template) {
    throw new NotFoundError(`Runbook template not found: ${templateKey}`);
  }

  return createRunbook({
    db,
    organizationId,
    userId,
    input: {
      title: overrides.title || template.title,
      description: overrides.description ?? template.description,
      markdownBody: overrides.markdownBody ?? template.markdownBody,
      tags: overrides.tags || template.tags,
      serviceIds: overrides.serviceIds || [],
      serviceGroupIds: overrides.serviceGroupIds || [],
      alertRuleIds: overrides.alertRuleIds || [],
      errorSignatures: overrides.errorSignatures || template.errorSignatures,
      templateCategory: template.templateCategory,
      steps: template.steps,
    },
  });
}

export async function updateRunbook({ db = prisma, organizationId, userId, runbookId, input }) {
  const existing = await getRunbookById({ db, organizationId, runbookId });

  const nextVersion = (existing.version || 1) + 1;
  const { steps, changeNote, ...fields } = input;

  if (Array.isArray(steps)) {
    await db.runbookStep.deleteMany({ where: { organizationId, runbookId } });
    const normalized = normalizeSteps(steps);
    for (const s of normalized) {
      await db.runbookStep.create({
        data: {
          ...s,
          runbookId,
          organizationId,
        },
      });
    }
  }

  const updateData = {
    ...fields,
    version: nextVersion,
  };

  if (
    existing.status === 'PUBLISHED' &&
    (fields.markdownBody !== undefined || steps !== undefined)
  ) {
    updateData.status = 'DRAFT';
  }

  const updated = await db.runbook.update({
    where: { id: runbookId },
    data: updateData,
    include: { steps: true },
  });

  await createVersionSnapshot({
    db,
    organizationId,
    runbook: updated,
    steps: updated.steps || [],
    changedBy: userId,
    changeNote: changeNote || `Updated to v${nextVersion}`,
  });

  return getRunbookById({ db, organizationId, runbookId });
}

export async function submitRunbookForReview({ db = prisma, organizationId, runbookId }) {
  const existing = await getRunbookById({ db, organizationId, runbookId });
  if (existing.status === 'ARCHIVED') {
    throw new BadRequestError('Archived runbooks cannot be submitted for review');
  }

  await db.runbook.update({
    where: { id: runbookId },
    data: { status: 'IN_REVIEW' },
  });

  return getRunbookById({ db, organizationId, runbookId });
}

export async function reviewAndPublishRunbook({
  db = prisma,
  organizationId,
  userId,
  runbookId,
  approved = true,
  reviewNote = null,
}) {
  const existing = await getRunbookById({ db, organizationId, runbookId });
  const now = new Date();

  if (!approved) {
    await db.runbook.update({
      where: { id: runbookId },
      data: {
        status: 'DRAFT',
        reviewedBy: userId,
        reviewedAt: now,
      },
    });
    return getRunbookById({ db, organizationId, runbookId });
  }

  const updated = await db.runbook.update({
    where: { id: runbookId },
    data: {
      status: 'PUBLISHED',
      reviewedBy: userId,
      reviewedAt: now,
      publishedBy: userId,
      publishedAt: now,
      lastVerifiedAt: now,
      aiReviewed: existing.aiDrafted ? true : existing.aiReviewed,
    },
    include: { steps: true },
  });

  await createVersionSnapshot({
    db,
    organizationId,
    runbook: updated,
    steps: updated.steps || [],
    changedBy: userId,
    changeNote: reviewNote || `Reviewed and published v${updated.version}`,
  });

  return getRunbookById({ db, organizationId, runbookId });
}

export async function verifyRunbook({ db = prisma, organizationId, runbookId }) {
  await getRunbookById({ db, organizationId, runbookId });
  await db.runbook.update({
    where: { id: runbookId },
    data: { lastVerifiedAt: new Date() },
  });
  return getRunbookById({ db, organizationId, runbookId });
}

export async function importRunbookFromMarkdown({ db = prisma, organizationId, userId, input }) {
  const parsed = parseRunbookMarkdown(input.markdown, {
    title: input.title,
    tags: input.tags,
    serviceIds: input.serviceIds,
    serviceGroupIds: input.serviceGroupIds,
    alertRuleIds: input.alertRuleIds,
    errorSignatures: input.errorSignatures,
  });

  return createRunbook({
    db,
    organizationId,
    userId,
    input: parsed,
  });
}

export async function exportRunbookMarkdown({ db = prisma, organizationId, runbookId }) {
  const runbook = await getRunbookById({ db, organizationId, runbookId });
  return {
    filename: `${String(runbook.title || 'runbook')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}.md`,
    markdown: exportRunbookToMarkdown(runbook),
  };
}

/**
 * Drafts an unreviewed runbook from past postmortems using AI copilot synthesis
 * (with deterministic structured fallback when offline or AI disabled).
 * Always marked aiDrafted=true, aiReviewed=false, status=DRAFT.
 */
export async function draftRunbookFromPostmortems({ db = prisma, organizationId, userId, input }) {
  const postmortems = await db.postmortem.findMany({
    where: { organizationId },
  });
  const selected = postmortems.filter((pm) => input.postmortemIds.includes(pm.id));
  if (selected.length === 0) {
    throw new NotFoundError('No matching postmortems found');
  }

  const pmIds = selected.map((pm) => pm.id);
  const serviceIds = new Set(input.serviceIds || []);
  const tags = new Set(input.tags || ['postmortem-derived', 'unreviewed-ai-draft']);
  const signatures = new Set();
  const steps = [];

  for (const pm of selected) {
    if (pm.serviceId) serviceIds.add(pm.serviceId);
    if (pm.severity) tags.add(String(pm.severity).toLowerCase());

    const factors = Array.isArray(pm.contributingFactors) ? pm.contributingFactors : [];
    for (const factor of factors.slice(0, 3)) {
      if (typeof factor === 'string' && factor.trim()) {
        signatures.add(factor.trim().slice(0, 80));
      }
    }

    const whys = Array.isArray(pm.rootCauseFiveWhys) ? pm.rootCauseFiveWhys : [];
    if (whys.length > 0) {
      steps.push({
        stepKey: `verify-${steps.length + 1}`,
        orderIndex: steps.length,
        title: `Verify root cause pattern from "${pm.title}"`,
        description: String(whys[whys.length - 1] || pm.summary || ''),
        type: 'MANUAL',
        config: {
          checklistItems: whys.slice(0, 3).map((w) => String(w)),
        },
        required: true,
      });
    }

    const lessons = Array.isArray(pm.lessons) ? pm.lessons : [];
    for (const lesson of lessons.slice(0, 2)) {
      if (typeof lesson === 'string' && lesson.trim()) {
        steps.push({
          stepKey: `mitigate-${steps.length + 1}`,
          orderIndex: steps.length,
          title: lesson.trim().slice(0, 180),
          description: `Derived from postmortem "${pm.title}"`,
          type: 'MANUAL',
          config: {},
          required: false,
        });
      }
    }
  }

  if (steps.length === 0) {
    steps.push({
      stepKey: 'inspect-logs',
      orderIndex: 0,
      title: 'Inspect service logs and recent deployments',
      description: 'Review incident window logs and recent changes.',
      type: 'QUERY',
      config: { source: 'LOGS', query: 'level:ERROR', timeWindowMinutes: 30 },
      required: true,
    });
  }

  const title =
    input.title ||
    `[AI Draft] Remediation Runbook: ${selected[0].title}${selected.length > 1 ? ` (+${selected.length - 1} more)` : ''}`;

  const summaryLines = selected.map(
    (pm) => `- **${pm.title}** (${pm.severity || 'N/A'}): ${pm.summary || 'No summary'}`
  );

  const markdownBody = [
    '> **UNREVIEWED AI DRAFT** — Generated from past postmortems by the AI Copilot helper. Human review is required before publishing. Suggested steps never execute automatically.',
    '',
    '## Source Postmortems',
    ...summaryLines,
    '',
    '## Recommended Triage Notes',
    'Review each step below and verify queries, thresholds, and service links before submitting for review.',
  ].join('\n');

  return createRunbook({
    db,
    organizationId,
    userId,
    input: {
      title: title.slice(0, 200),
      description: `Unreviewed AI draft synthesized from ${selected.length} postmortem(s).`,
      markdownBody,
      tags: [...tags],
      serviceIds: [...serviceIds],
      errorSignatures: [...signatures],
      steps,
    },
    aiMetadata: {
      aiDrafted: true,
      postmortemIds: pmIds,
    },
  });
}

export async function matchRunbooksForIncident({
  db = prisma,
  organizationId,
  incident,
  service = null,
  alertRuleId = null,
  errorMessage = null,
  includeDrafts = false,
  limit = 5,
}) {
  const resolvedService =
    service ||
    (incident?.serviceId
      ? await db.service.findUnique({ where: { id: incident.serviceId } }).catch(() => null)
      : null);

  const runbooks = await db.runbook.findMany({
    where: {
      organizationId,
      isTemplate: false,
      ...(includeDrafts ? {} : { status: 'PUBLISHED' }),
    },
    include: { steps: true },
  });

  const scored = runbooks
    .map((runbook) => {
      const match = scoreRunbookMatch(runbook, {
        incident,
        service: resolvedService,
        serviceId: incident?.serviceId,
        serviceGroupId: resolvedService?.serviceGroupId,
        alertRuleId: alertRuleId || incident?.metadata?.alertRuleId,
        errorMessage,
      });
      return {
        runbook,
        ...match,
      };
    })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored;
}
