import { z } from 'zod';

export const POSTMORTEM_STATUSES = ['DRAFT', 'IN_REVIEW', 'PUBLISHED'];
export const ACTION_ITEM_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
export const ACTION_ITEM_STATUSES = ['OPEN', 'IN_PROGRESS', 'DONE', 'WONT_DO'];
export const REVIEWER_STATUSES = ['PENDING', 'APPROVED', 'CHANGES_REQUESTED'];

export const timelineEntrySchema = z.object({
  id: z.string().min(1),
  timestamp: z.string().min(1),
  source: z
    .enum(['INCIDENT_EVENT', 'NOTIFICATION', 'DEPLOYMENT', 'ANOMALY', 'MANUAL'])
    .default('MANUAL'),
  eventType: z.string().default('NOTE'),
  title: z.string().min(1).max(300),
  description: z.string().max(4000).default(''),
  refId: z.string().optional().nullable(),
  metadata: z.record(z.any()).optional(),
  edited: z.boolean().default(false),
});

export const createPostmortemSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  incidentIds: z.array(z.string().min(1)).min(1),
  serviceId: z.string().optional().nullable(),
  autoAssembleTimeline: z.boolean().default(true),
  generateAiDraft: z.boolean().default(false),
});

export const updatePostmortemSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  serviceId: z.string().optional().nullable(),
  summary: z.string().max(20000).optional(),
  impact: z.string().max(20000).optional(),
  timeline: z.array(timelineEntrySchema).optional(),
  rootCauseFiveWhys: z.array(z.string().max(2000)).max(10).optional(),
  contributingFactors: z.array(z.string().max(2000)).max(50).optional(),
  detectionAnalysis: z.string().max(20000).optional(),
  whatWentWell: z.array(z.string().max(2000)).max(50).optional(),
  whatWentPoorly: z.array(z.string().max(2000)).max(50).optional(),
  lessons: z.array(z.string().max(2000)).max(50).optional(),
  incidentIds: z.array(z.string().min(1)).optional(),
});

export const requestReviewSchema = z.object({
  reviewerIds: z
    .array(
      z.object({
        userId: z.string().min(1),
        userName: z.string().optional().nullable(),
        userEmail: z.string().email().optional().nullable(),
      })
    )
    .min(1),
});

export const reviewDecisionSchema = z.object({
  status: z.enum(['APPROVED', 'CHANGES_REQUESTED']),
  decisionNote: z.string().max(2000).optional().nullable(),
});

export const publicPostmortemUpdateSchema = z.object({
  statusPageId: z.string().min(1),
  publicEnabled: z.boolean().default(true),
  publicApproved: z.boolean().default(false),
  publicTitle: z.string().min(1).max(200),
  publicSummary: z.string().min(1).max(20000),
  publicImpact: z.string().max(20000).default(''),
  publicTimeline: z
    .array(
      z.object({
        timestamp: z.string(),
        title: z.string(),
        description: z.string().optional().default(''),
      })
    )
    .default([]),
  publicLessons: z.array(z.string().max(2000)).default([]),
});

export const createActionItemSchema = z.object({
  postmortemId: z.string().optional().nullable(),
  serviceId: z.string().optional().nullable(),
  title: z.string().min(1).max(240),
  description: z.string().max(4000).default(''),
  ownerId: z.string().optional().nullable(),
  ownerName: z.string().max(120).optional().nullable(),
  ownerEmail: z.string().email().optional().nullable(),
  team: z.string().min(1).max(80).default('platform'),
  dueDate: z.string().optional().nullable(),
  priority: z.enum(ACTION_ITEM_PRIORITIES).default('MEDIUM'),
  status: z.enum(ACTION_ITEM_STATUSES).default('OPEN'),
  externalTicketLink: z.string().url().optional().nullable().or(z.literal('')),
});

export const updateActionItemSchema = createActionItemSchema.partial();

export const createPostmortemCommentSchema = z.object({
  section: z.string().min(1).max(60).default('general'),
  body: z.string().min(1).max(4000),
});

// ==========================================
// BLAMELESS LANGUAGE GUIDANCE
// ==========================================

export const BLAMELESS_PATTERNS = [
  {
    pattern: /\bhuman error\b/gi,
    suggestion: 'missing automated guardrail or unclear procedure',
    reason: 'Focus on systemic defenses rather than attributing failure to an individual.',
  },
  {
    pattern: /\b(careless|negligent|reckless|sloppy|lazy|stupid)\b/gi,
    suggestion: 'unexpected system behavior under time pressure',
    reason: 'Avoid judgmental adjectives; describe observable system states and constraints.',
  },
  {
    pattern: /\b(his|her|their) fault\b/gi,
    suggestion: 'a gap in our tooling or review process',
    reason: 'Incidents emerge from complex systems, not single-person fault.',
  },
  {
    pattern: /\bfailed to (check|verify|test|notice|read)\b/gi,
    suggestion: 'automated checks did not catch / runbook step was not surfaced',
    reason: 'Frame missed steps as opportunities for automation or clearer checklists.',
  },
  {
    pattern: /\bshould have (known|checked|tested|seen)\b/gi,
    suggestion: 'context was not visible at decision time',
    reason: 'Avoid hindsight bias; examine what information was available during the incident.',
  },
  {
    pattern: /\bblamed?\b/gi,
    suggestion: 'attributed to systemic factors',
    reason: 'Keep language objective and focused on learning.',
  },
  {
    pattern: /\b(developer|engineer|operator) broke\b/gi,
    suggestion: 'a deployment introduced a regression in',
    reason: 'Describe the change or mechanism rather than who triggered it.',
  },
];

/**
 * Scans text for blaming/hindsight language and returns actionable blameless suggestions.
 * @param {string} text
 * @returns {Array<{ match: string, index: number, suggestion: string, reason: string }>}
 */
export function detectBlameLanguage(text = '') {
  if (!text || typeof text !== 'string') return [];
  const findings = [];
  for (const rule of BLAMELESS_PATTERNS) {
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags);
    let m;
    while ((m = regex.exec(text)) !== null) {
      findings.push({
        match: m[0],
        index: m.index,
        suggestion: rule.suggestion,
        reason: rule.reason,
      });
    }
  }
  return findings.sort((a, b) => a.index - b.index);
}

// ==========================================
// RELIABILITY SCORE FORMULA (DOCUMENTED)
// ==========================================

export const RELIABILITY_SCORE_FORMULA = {
  version: '1.0',
  description:
    'Weighted 0-100 reliability score combining SLO compliance (30%), incident frequency (25%), MTTR (20%), error budget burn (15%), and open critical action items (10%).',
  weights: {
    sloCompliance: 0.3,
    incidentFrequency: 0.25,
    mttr: 0.2,
    errorBudgetBurn: 0.15,
    openCriticalActions: 0.1,
  },
  grades: [
    { min: 90, grade: 'A' },
    { min: 80, grade: 'B' },
    { min: 70, grade: 'C' },
    { min: 60, grade: 'D' },
    { min: 0, grade: 'F' },
  ],
};

function clamp(val, min = 0, max = 100) {
  return Math.max(min, Math.min(max, val));
}

function round1(val) {
  return Math.round(val * 10) / 10;
}

/**
 * Computes a deterministic 0-100 reliability score for a service.
 *
 * @param {object} inputs
 * @param {number} [inputs.sloCompliancePct=100] - Average SLO compliance % (0..100)
 * @param {number} [inputs.weightedIncidentCount=0] - Severity-weighted incidents in window (SEV1=3, SEV2=2, SEV3=1, SEV4=0.5)
 * @param {number} [inputs.avgMttrSeconds=0] - Mean Time To Resolve in seconds (0..infinity)
 * @param {number} [inputs.maxErrorBudgetBurnRate=0] - Peak SLO burn rate (e.g. 0 = none, 1 = 1x, 4 = 4x)
 * @param {number} [inputs.openCriticalActionItemsCount=0] - Open CRITICAL/HIGH action items
 */
export function computeServiceReliabilityScore({
  sloCompliancePct = 100,
  weightedIncidentCount = 0,
  avgMttrSeconds = 0,
  maxErrorBudgetBurnRate = 0,
  openCriticalActionItemsCount = 0,
} = {}) {
  const sloComplianceScore = round1(clamp(Number(sloCompliancePct) || 0));
  const incidentFrequencyScore = round1(clamp(100 - (Number(weightedIncidentCount) || 0) * 15));
  const avgMttrMinutes = (Number(avgMttrSeconds) || 0) / 60;
  // 0 min => 100; 240 min (4h) => 0
  const mttrScore = round1(clamp(100 - (avgMttrMinutes / 240) * 100));
  // Burn rate 0 => 100; 4x => 0
  const errorBudgetBurnScore = round1(clamp(100 - (Number(maxErrorBudgetBurnRate) || 0) * 25));
  // Each open critical/high action item deducts 25 points
  const openCriticalActionsScore = round1(
    clamp(100 - (Number(openCriticalActionItemsCount) || 0) * 25)
  );

  const w = RELIABILITY_SCORE_FORMULA.weights;
  const total = round1(
    clamp(
      sloComplianceScore * w.sloCompliance +
        incidentFrequencyScore * w.incidentFrequency +
        mttrScore * w.mttr +
        errorBudgetBurnScore * w.errorBudgetBurn +
        openCriticalActionsScore * w.openCriticalActions
    )
  );

  const grade =
    RELIABILITY_SCORE_FORMULA.grades.find((g) => total >= g.min)?.grade || 'F';

  return {
    score: total,
    grade,
    factors: {
      sloCompliance: {
        score: sloComplianceScore,
        weight: w.sloCompliance,
        rawValue: sloCompliancePct,
      },
      incidentFrequency: {
        score: incidentFrequencyScore,
        weight: w.incidentFrequency,
        rawValue: weightedIncidentCount,
      },
      mttr: {
        score: mttrScore,
        weight: w.mttr,
        rawValue: Math.round(avgMttrSeconds),
      },
      errorBudgetBurn: {
        score: errorBudgetBurnScore,
        weight: w.errorBudgetBurn,
        rawValue: maxErrorBudgetBurnRate,
      },
      openCriticalActions: {
        score: openCriticalActionsScore,
        weight: w.openCriticalActions,
        rawValue: openCriticalActionItemsCount,
      },
    },
  };
}

// ==========================================
// RECURRING FAILURE CLUSTERING
// ==========================================

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'on',
  'in',
  'at',
  'to',
  'for',
  'of',
  'and',
  'or',
  'with',
  'from',
  'is',
  'was',
  'are',
  'incident',
  'alert',
  'service',
]);

/**
 * Normalizes an incident's error signature by stripping dynamic IDs, numbers, and timestamps.
 * @param {object} incident
 * @returns {string}
 */
export function extractErrorSignature(incident) {
  const raw = [
    incident.errorSignature,
    incident.title,
    incident.rootCause,
    incident.description,
  ]
    .filter(Boolean)
    .join(' ');

  return raw
    .toLowerCase()
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>')
    .replace(/\b0x[0-9a-f]+\b/gi, '<hex>')
    .replace(/\b\d+(\.\d+)?\b/g, '<n>')
    .replace(/[^a-z0-9<>\s_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeSignature(sig) {
  return new Set(
    sig
      .split(' ')
      .map((t) => t.trim())
      .filter((t) => t.length > 1 && !STOP_WORDS.has(t) && t !== '<n>' && t !== '<uuid>')
  );
}

function jaccardSimilarity(setA, setB) {
  if (setA.size === 0 && setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function severityWeight(severity) {
  switch ((severity || '').toUpperCase()) {
    case 'SEV1':
    case 'CRITICAL':
      return 3;
    case 'SEV2':
    case 'HIGH':
      return 2;
    case 'SEV3':
    case 'MEDIUM':
      return 1;
    default:
      return 0.5;
  }
}

/**
 * Clusters incidents by error signature, service, hour of day, and correlated deployments.
 *
 * @param {Array<object>} incidents
 * @param {Array<object>} [deployments=[]]
 * @param {object} [options]
 * @param {number} [options.similarityThreshold=0.45]
 * @returns {{ clusters: Array<object>, repeatOffenders: Array<object>, topReliabilityRisks: Array<object> }}
 */
export function clusterRecurringIncidents(
  incidents = [],
  deployments = [],
  { similarityThreshold = 0.45 } = {}
) {
  const prepared = incidents.map((inc) => {
    const sig = extractErrorSignature(inc);
    const tokens = tokenizeSignature(sig);
    const createdAt = new Date(inc.createdAt || Date.now());
    const hourOfDay = createdAt.getUTCHours();

    // Find deployments within 4 hours prior to incident on the same service
    const correlatedDeploys = deployments.filter((d) => {
      if (d.serviceId && inc.serviceId && d.serviceId !== inc.serviceId) return false;
      const depTime = new Date(d.deployedAt || d.createdAt).getTime();
      const incTime = createdAt.getTime();
      return depTime <= incTime && incTime - depTime <= 4 * 60 * 60 * 1000;
    });

    return {
      incident: inc,
      sig,
      tokens,
      hourOfDay,
      correlatedDeployIds: new Set(correlatedDeploys.map((d) => d.version || d.id)),
    };
  });

  const clusters = [];

  for (const item of prepared) {
    let bestCluster = null;
    let bestScore = 0;

    for (const cluster of clusters) {
      const rep = cluster.representative;
      let score = 0;

      // 1. Service match
      if (item.incident.serviceId && rep.incident.serviceId === item.incident.serviceId) {
        score += 0.3;
      }

      // 2. Error signature similarity
      const tokenSim = jaccardSimilarity(item.tokens, rep.tokens);
      score += tokenSim * 0.5;

      // 3. Hour of day proximity (within 1 hour UTC)
      const hourDiff = Math.abs(item.hourOfDay - rep.hourOfDay);
      if (hourDiff <= 1 || hourDiff >= 23) {
        score += 0.1;
      }

      // 4. Correlated deployment overlap
      if (item.correlatedDeployIds.size > 0 && rep.correlatedDeployIds.size > 0) {
        let hasOverlap = false;
        for (const id of item.correlatedDeployIds) {
          if (rep.correlatedDeployIds.has(id)) hasOverlap = true;
        }
        if (hasOverlap || item.incident.serviceId === rep.incident.serviceId) {
          score += 0.1;
        }
      }

      if (score >= similarityThreshold && score > bestScore) {
        bestScore = score;
        bestCluster = cluster;
      }
    }

    if (bestCluster) {
      bestCluster.items.push(item);
    } else {
      clusters.push({
        id: `cluster-${clusters.length + 1}`,
        representative: item,
        items: [item],
      });
    }
  }

  const formattedClusters = clusters
    .map((c) => {
      const serviceCounts = new Map();
      const hourCounts = new Map();
      const deployVersions = new Set();
      let riskScore = 0;

      for (const it of c.items) {
        const sid = it.incident.serviceId || 'unassigned';
        serviceCounts.set(sid, (serviceCounts.get(sid) || 0) + 1);
        hourCounts.set(it.hourOfDay, (hourCounts.get(it.hourOfDay) || 0) + 1);
        for (const dv of it.correlatedDeployIds) deployVersions.add(dv);
        riskScore += severityWeight(it.incident.severity);
      }

      let dominantServiceId = null;
      let maxSvc = 0;
      for (const [sid, cnt] of serviceCounts.entries()) {
        if (cnt > maxSvc) {
          maxSvc = cnt;
          dominantServiceId = sid === 'unassigned' ? null : sid;
        }
      }

      let peakHourUtc = 0;
      let maxHr = 0;
      for (const [hr, cnt] of hourCounts.entries()) {
        if (cnt > maxHr) {
          maxHr = cnt;
          peakHourUtc = hr;
        }
      }

      return {
        id: c.id,
        label: c.representative.incident.title || c.representative.sig || 'Unnamed Failure Cluster',
        errorSignature: c.representative.sig,
        serviceId: dominantServiceId,
        peakHourUtc,
        correlatedDeployments: Array.from(deployVersions),
        incidentCount: c.items.length,
        riskScore: round1(riskScore),
        supportingIncidents: c.items.map((it) => ({
          id: it.incident.id,
          title: it.incident.title,
          severity: it.incident.severity,
          status: it.incident.status,
          serviceId: it.incident.serviceId,
          createdAt: it.incident.createdAt,
        })),
      };
    })
    .sort((a, b) => b.incidentCount - a.incidentCount || b.riskScore - a.riskScore);

  const repeatOffenders = formattedClusters.filter((c) => c.incidentCount >= 2);

  const topReliabilityRisks = [...formattedClusters]
    .sort((a, b) => b.riskScore - a.riskScore || b.incidentCount - a.incidentCount)
    .slice(0, 10);

  return {
    clusters: formattedClusters,
    repeatOffenders,
    topReliabilityRisks,
  };
}
