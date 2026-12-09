import {
  InvestigationOutputSchema,
  WhatChangedOutputSchema,
  PostmortemDraftSchema,
} from './schemas.js';

export const SUGGESTION_DISCLAIMER =
  'AI-generated suggestions based on cited evidence. Not confirmed root cause.';

function filterValidRefs(refs, byId, rejectedRefs) {
  if (!Array.isArray(refs)) return [];
  const valid = [];
  const seen = new Set();
  for (const ref of refs) {
    if (typeof ref === 'string' && Object.prototype.hasOwnProperty.call(byId, ref)) {
      if (!seen.has(ref)) {
        seen.add(ref);
        valid.push(ref);
      }
    } else if (ref !== undefined && ref !== null) {
      rejectedRefs.push(String(ref));
    }
  }
  return valid;
}

/**
 * Applies post-model guardrails to an investigation response:
 * 1. Validates JSON structure against InvestigationOutputSchema
 * 2. Rejects invalid evidenceRefs (not in evidencePack.byId)
 * 3. Removes uncited hypotheses and uncited timeline entries
 * 4. Caps hypothesis confidence at MEDIUM unless supported by >= 2 distinct evidence types
 * 5. Marks all output as suggestion-only
 */
export function applyInvestigationGuardrails(rawOutput, evidencePack) {
  const parsed = InvestigationOutputSchema.parse(rawOutput);
  const byId = evidencePack?.byId || {};

  const rejectedRefs = [];
  const removedHypotheses = [];
  const removedTimelineEntries = [];
  const downgradedHypotheses = [];

  const guardedTimeline = [];
  for (const entry of parsed.timeline) {
    const validRefs = filterValidRefs(entry.evidenceRefs, byId, rejectedRefs);
    if (validRefs.length === 0) {
      removedTimelineEntries.push({ ...entry, reason: 'uncited_claim' });
      continue;
    }
    guardedTimeline.push({
      ...entry,
      evidenceRefs: validRefs,
    });
  }

  const guardedHypotheses = [];
  for (const hyp of parsed.hypotheses) {
    const validRefs = filterValidRefs(hyp.evidenceRefs, byId, rejectedRefs);
    if (validRefs.length === 0) {
      removedHypotheses.push({ title: hyp.title, reason: 'no_valid_evidence_refs' });
      continue;
    }

    const distinctTypes = new Set(validRefs.map((ref) => byId[ref]?.type).filter(Boolean));
    let confidence = hyp.confidence;
    if (confidence === 'HIGH' && distinctTypes.size < 2) {
      confidence = 'MEDIUM';
      downgradedHypotheses.push({
        title: hyp.title,
        from: 'HIGH',
        to: 'MEDIUM',
        reason: 'requires_two_independent_evidence_types',
      });
    }

    guardedHypotheses.push({
      ...hyp,
      confidence,
      evidenceRefs: validRefs,
      evidenceTypes: Array.from(distinctTypes),
    });
  }

  const guardedNextSteps = parsed.nextSteps.map((step) => ({
    ...step,
    requiresApproval: true,
    executed: false,
  }));

  return {
    isSuggestionOnly: true,
    disclaimer: SUGGESTION_DISCLAIMER,
    summary: parsed.summary,
    impact: parsed.impact,
    timeline: guardedTimeline,
    hypotheses: guardedHypotheses,
    nextSteps: guardedNextSteps,
    customerUpdateDraft: parsed.customerUpdateDraft,
    openQuestions: parsed.openQuestions,
    guardrails: {
      rejectedRefs,
      removedHypotheses,
      removedTimelineEntries,
      downgradedHypotheses,
    },
  };
}

/**
 * Applies guardrails to "What Changed?" output.
 */
export function applyWhatChangedGuardrails(rawOutput, evidencePack) {
  const parsed = WhatChangedOutputSchema.parse(rawOutput);
  const byId = evidencePack?.byId || {};
  const rejectedRefs = [];
  const removedChanges = [];

  const changes = [];
  for (const ch of parsed.changes) {
    const validRefs = filterValidRefs(ch.evidenceRefs, byId, rejectedRefs);
    if (validRefs.length === 0) {
      removedChanges.push({ title: ch.title, reason: 'no_valid_evidence_refs' });
      continue;
    }
    changes.push({ ...ch, evidenceRefs: validRefs });
  }

  return {
    isSuggestionOnly: true,
    disclaimer: SUGGESTION_DISCLAIMER,
    summary: parsed.summary,
    changes,
    openQuestions: parsed.openQuestions,
    guardrails: { rejectedRefs, removedChanges },
  };
}

/**
 * Applies guardrails to Postmortem Draft output.
 */
export function applyPostmortemGuardrails(rawOutput, evidencePack) {
  const parsed = PostmortemDraftSchema.parse(rawOutput);
  const byId = evidencePack?.byId || {};
  const rejectedRefs = [];

  const timeline = [];
  for (const entry of parsed.timeline) {
    const validRefs = filterValidRefs(entry.evidenceRefs, byId, rejectedRefs);
    if (validRefs.length > 0) {
      timeline.push({ ...entry, evidenceRefs: validRefs });
    }
  }

  const contributingFactors = [];
  for (const cf of parsed.contributingFactors) {
    const validRefs = filterValidRefs(cf.evidenceRefs, byId, rejectedRefs);
    if (validRefs.length > 0) {
      contributingFactors.push({ ...cf, evidenceRefs: validRefs });
    }
  }

  return {
    isSuggestionOnly: true,
    disclaimer: 'Draft generated from incident timeline for human review and editing.',
    title: parsed.title,
    executiveSummary: parsed.executiveSummary,
    impactSummary: parsed.impactSummary,
    timeline,
    contributingFactors,
    actionItems: parsed.actionItems,
    lessonsLearned: parsed.lessonsLearned,
    guardrails: { rejectedRefs },
  };
}
