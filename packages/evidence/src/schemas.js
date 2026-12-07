import { z } from 'zod';

export const ConfidenceLevelSchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export const RiskLevelSchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);

export const TimelineEntrySchema = z.object({
  timestamp: z.string(),
  event: z.string(),
  evidenceRefs: z.array(z.string()).default([]),
});

export const HypothesisSchema = z.object({
  title: z.string(),
  confidence: ConfidenceLevelSchema,
  evidenceRefs: z.array(z.string()).default([]),
  reasoning: z.string(),
  whatWouldConfirm: z.string(),
});

export const NextStepSchema = z.object({
  action: z.string(),
  rationale: z.string(),
  risk: RiskLevelSchema,
  requiresApproval: z.boolean().default(true),
});

export const InvestigationOutputSchema = z.object({
  summary: z.string(),
  impact: z.string(),
  timeline: z.array(TimelineEntrySchema).default([]),
  hypotheses: z.array(HypothesisSchema).default([]),
  nextSteps: z.array(NextStepSchema).default([]),
  customerUpdateDraft: z.string().default(''),
  openQuestions: z.array(z.string()).default([]),
});

export const WhatChangedOutputSchema = z.object({
  summary: z.string(),
  changes: z
    .array(
      z.object({
        category: z.enum(['deployment', 'anomaly', 'dependency', 'metric', 'configuration']),
        title: z.string(),
        timestamp: z.string().optional(),
        evidenceRefs: z.array(z.string()).default([]),
        relevance: RiskLevelSchema,
      })
    )
    .default([]),
  openQuestions: z.array(z.string()).default([]),
});

export const PostmortemDraftSchema = z.object({
  title: z.string(),
  executiveSummary: z.string(),
  impactSummary: z.string(),
  timeline: z.array(TimelineEntrySchema).default([]),
  contributingFactors: z
    .array(
      z.object({
        factor: z.string(),
        evidenceRefs: z.array(z.string()).default([]),
      })
    )
    .default([]),
  actionItems: z
    .array(
      z.object({
        action: z.string(),
        ownerRole: z.string().default('On-Call Engineer'),
        priority: RiskLevelSchema,
      })
    )
    .default([]),
  lessonsLearned: z.array(z.string()).default([]),
});
