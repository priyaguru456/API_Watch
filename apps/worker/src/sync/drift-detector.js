import { computeSyncHash, extractSpecFromRecord } from '@apiwatch/shared';
import { logger } from '../logger.js';

const DRIFT_RESOURCE_TYPES = [
  { type: 'groups', model: 'serviceGroup' },
  { type: 'services', model: 'service' },
  { type: 'workflows', model: 'workflow' },
  { type: 'escalationPolicies', model: 'escalationPolicy', include: { steps: true } },
  { type: 'alertRules', model: 'alertRule' },
  { type: 'slos', model: 'slo' },
  { type: 'statusPageComponents', model: 'statusPageComponent' },
];

/**
 * Scheduled drift detector that compares CODE-managed resources against their
 * last synced hash (`syncHash`) and raises a drift alert (Incident) on manual edits.
 */
export class DriftDetector {
  /**
   * @param {object} options
   * @param {any} options.db
   * @param {any} [options.leaderElector]
   * @param {number} [options.intervalMs=60000]
   * @param {Function} [options.onDrift]
   */
  constructor(options = {}) {
    this.db = options.db;
    this.leaderElector = options.leaderElector || null;
    this.intervalMs = options.intervalMs || 60000;
    this.onDrift = options.onDrift || null;
    this._timer = null;
  }

  start() {
    if (this._timer) return;
    this._timer = setInterval(() => {
      this.runOnce().catch((err) => {
        logger.error({ err }, '[DriftDetector] Failed to run drift detection cycle');
      });
    }, this.intervalMs);
    if (typeof this._timer.unref === 'function') {
      this._timer.unref();
    }
  }

  stop() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  async runOnce() {
    if (this.leaderElector && !this.leaderElector.isLeader) {
      return [];
    }
    const orgs = await this.db.organization.findMany({});
    const allDrifts = [];
    for (const org of orgs) {
      const drifts = await this.detectDriftForOrg(org.id);
      allDrifts.push(...drifts);
    }
    return allDrifts;
  }

  async detectDriftForOrg(organizationId) {
    const [groups, services, workflows, policies, alertRules, slos, statusPages, components] =
      await Promise.all([
        this.db.serviceGroup.findMany({ where: { organizationId } }),
        this.db.service.findMany({ where: { organizationId } }),
        this.db.workflow.findMany({ where: { organizationId } }),
        this.db.escalationPolicy.findMany({ where: { organizationId }, include: { steps: true } }),
        this.db.alertRule.findMany({ where: { organizationId } }),
        this.db.slo.findMany({ where: { organizationId } }),
        this.db.statusPage.findMany({ where: { organizationId } }),
        this.db.statusPageComponent.findMany({ where: { organizationId } }),
      ]);

    const lookups = {
      groupIdToKey: new Map(groups.filter((g) => g.syncKey).map((g) => [g.id, g.syncKey])),
      serviceIdToKey: new Map(services.filter((s) => s.syncKey).map((s) => [s.id, s.syncKey])),
      workflowIdToKey: new Map(workflows.filter((w) => w.syncKey).map((w) => [w.id, w.syncKey])),
      policyIdToKey: new Map(policies.filter((p) => p.syncKey).map((p) => [p.id, p.syncKey])),
      statusPageIdToSlug: new Map(statusPages.map((sp) => [sp.id, sp.slug])),
    };

    const recordsByType = {
      groups,
      services,
      workflows,
      escalationPolicies: policies,
      alertRules,
      slos,
      statusPageComponents: components,
    };

    const existingIncidents = await this.db.incident.findMany({
      where: { organizationId },
    });

    const drifts = [];

    for (const { type } of DRIFT_RESOURCE_TYPES) {
      const list = recordsByType[type] || [];
      for (const record of list) {
        if (record.managedBy !== 'CODE' || !record.syncHash) continue;

        const liveSpec = extractSpecFromRecord(type, record, lookups);
        const liveHash = computeSyncHash(type, liveSpec);
        if (liveHash === record.syncHash) continue;

        const fingerprint = `drift:${type}:${record.id}`;
        const alreadyOpen = existingIncidents.some(
          (inc) => inc.metadata?.driftFingerprint === fingerprint && inc.status !== 'RESOLVED'
        );

        let incident = null;
        if (!alreadyOpen) {
          incident = await this.db.incident.create({
            data: {
              organizationId,
              serviceId: type === 'services' ? record.id : (record.serviceId ?? null),
              workflowId: type === 'workflows' ? record.id : (record.workflowId ?? null),
              title: `Configuration drift detected on ${type} '${record.name}' (${record.syncKey || record.id})`,
              summary: `Code-managed resource '${record.syncKey || record.id}' was modified outside of GitOps sync (expected hash ${record.syncHash.slice(0, 12)}, live hash ${liveHash.slice(0, 12)}).`,
              severity: 'MEDIUM',
              status: 'OPEN',
              metadata: {
                source: 'DRIFT_DETECTION',
                driftFingerprint: fingerprint,
                resourceType: type,
                resourceId: record.id,
                syncKey: record.syncKey,
                expectedHash: record.syncHash,
                liveHash,
              },
            },
          });

          if (this.db.incidentEvent?.create) {
            await this.db.incidentEvent.create({
              data: {
                organizationId,
                incidentId: incident.id,
                type: 'DRIFT_DETECTED',
                message: `Manual modification detected on CODE-managed ${type} '${record.syncKey || record.name}'`,
                metadata: {
                  resourceType: type,
                  resourceId: record.id,
                  syncKey: record.syncKey,
                  expectedHash: record.syncHash,
                  liveHash,
                },
              },
            });
          }
        }

        const driftEvent = {
          organizationId,
          resourceType: type,
          resourceId: record.id,
          syncKey: record.syncKey,
          name: record.name,
          expectedHash: record.syncHash,
          liveHash,
          incidentId: incident?.id || null,
        };
        drifts.push(driftEvent);
        if (this.onDrift) {
          await this.onDrift(driftEvent);
        }
      }
    }

    return drifts;
  }
}
