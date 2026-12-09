import { Router } from 'express';
import { prisma, ensureProbeRegion } from '@apiwatch/db';
import {
  createProbeRegionSchema,
  updateProbeRegionSchema,
  registerProbeSchema,
  probeHeartbeatSchema,
  generateProbeToken,
  verifyProbeToken,
  hashToken,
  NotFoundError,
  BadRequestError,
  ProbeAuthError,
} from '@apiwatch/shared';
import { createRequireAuthMiddleware, requireRole } from '../middleware/auth.js';

/**
 * Middleware that authenticates probe workers using signed HMAC tokens.
 */
export function requireProbeTokenAuth() {
  return (req, _res, next) => {
    const authHeader = req.headers.authorization;
    const tokenHeader = req.headers['x-probe-token'];

    const token =
      (authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null) ||
      (typeof tokenHeader === 'string' ? tokenHeader.trim() : null) ||
      (req.body && req.body.token);

    if (!token) {
      return next(new ProbeAuthError('Missing probe authentication token'));
    }

    try {
      const decoded = verifyProbeToken(token);
      req.probe = decoded;
      next();
    } catch (err) {
      next(new ProbeAuthError(`Probe authentication failed: ${err.message}`));
    }
  };
}

export function createProbeRouter({ db = prisma } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });

  // ==========================================
  // 1. PROBE REGIONS MANAGEMENT
  // ==========================================

  // List all probe regions (Public / Authenticated)
  router.get('/regions', async (_req, res, next) => {
    try {
      const regions = await db.probeRegion.findMany({
        where: { isEnabled: true },
        include: { probes: true },
      });

      // Enrich with active probe counts
      const enriched = regions.map((r) => {
        const activeProbes = (r.probes || []).filter(
          (p) =>
            p.status === 'ONLINE' &&
            p.lastHeartbeat &&
            Date.now() - new Date(p.lastHeartbeat).getTime() < 60000
        ).length;

        return {
          id: r.id,
          code: r.code,
          name: r.name,
          description: r.description,
          latitude: r.latitude,
          longitude: r.longitude,
          country: r.country,
          city: r.city,
          isEnabled: r.isEnabled,
          totalProbes: (r.probes || []).length,
          activeProbes,
          status:
            activeProbes > 0 ? 'HEALTHY' : (r.probes || []).length > 0 ? 'DEGRADED' : 'UNKNOWN',
        };
      });

      res.json({
        success: true,
        regions: enriched,
      });
    } catch (err) {
      next(err);
    }
  });

  // Create new probe region (Admin role required)
  router.post('/regions', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const parsed = createProbeRegionSchema.parse(req.body);
      const existing = await db.probeRegion.findUnique({ where: { code: parsed.code } });
      if (existing) {
        throw new BadRequestError(`Probe region "${parsed.code}" already exists`);
      }

      const region = await db.probeRegion.create({ data: parsed });
      res.status(201).json({
        success: true,
        region,
      });
    } catch (err) {
      next(err);
    }
  });

  // Update probe region (e.g. enable/disable, coordinates)
  router.patch('/regions/:code', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const { code } = req.params;
      const parsed = updateProbeRegionSchema.parse(req.body);

      const existing = await db.probeRegion.findUnique({ where: { code } });
      if (!existing) {
        throw new NotFoundError(`Probe region "${code}" not found`);
      }

      const updated = await db.probeRegion.update({
        where: { code },
        data: parsed,
      });

      res.json({
        success: true,
        region: updated,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 2. PROBE REGISTRATION & TOKEN ISSUANCE
  // ==========================================

  // Register probe worker and issue signed authentication token
  router.post('/register', async (req, res, next) => {
    try {
      const parsed = registerProbeSchema.parse(req.body);
      const region = await db.probeRegion.findUnique({ where: { code: parsed.regionCode } });
      if (!region) {
        throw new NotFoundError(`Probe region "${parsed.regionCode}" not found`);
      }

      const probeId = `probe-${parsed.regionCode}-${Date.now().toString(36)}`;
      const signedToken = generateProbeToken({
        probeId,
        regionCode: parsed.regionCode,
        name: parsed.name,
      });
      const tokenHash = hashToken(signedToken);

      const probe = await db.probe.create({
        data: {
          id: probeId,
          name: parsed.name,
          regionCode: parsed.regionCode,
          status: 'ONLINE',
          version: parsed.version || '1.0.0',
          lastHeartbeat: new Date(),
          metadata: parsed.metadata || {},
          tokenHash,
        },
      });

      res.status(201).json({
        success: true,
        probe: {
          id: probe.id,
          name: probe.name,
          regionCode: probe.regionCode,
          status: probe.status,
          version: probe.version,
        },
        token: signedToken,
      });
    } catch (err) {
      next(err);
    }
  });

  // Generate signed token for an existing or newly provisioned probe
  router.post('/token', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const { probeId, regionCode } = req.body;
      if (!probeId || !regionCode) {
        throw new BadRequestError('probeId and regionCode are required');
      }

      const signedToken = generateProbeToken({ probeId, regionCode });
      res.json({
        success: true,
        probeId,
        regionCode,
        token: signedToken,
      });
    } catch (err) {
      next(err);
    }
  });

  // List all probes (Admin/Engineer observability)
  router.get('/', requireAuth, async (_req, res, next) => {
    try {
      const probes = await db.probe.findMany({
        include: { region: true },
      });

      const now = Date.now();
      const enriched = probes.map((p) => {
        const lastHb = p.lastHeartbeat ? new Date(p.lastHeartbeat).getTime() : 0;
        const isFresh = now - lastHb < 60000;
        const status = isFresh ? p.status : 'OFFLINE';

        return {
          id: p.id,
          name: p.name,
          regionCode: p.regionCode,
          status,
          version: p.version,
          lastHeartbeat: p.lastHeartbeat,
          metadata: p.metadata,
        };
      });

      res.json({
        success: true,
        probes: enriched,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 3. PROBE HEARTBEAT (Authenticated with Signed Token)
  // ==========================================
  router.post('/heartbeat', requireProbeTokenAuth(), async (req, res, next) => {
    try {
      const parsed = probeHeartbeatSchema.parse(req.body);
      const {
        probeId,
        regionCode,
        status,
        activeJobs,
        completedJobs,
        failedJobs,
        uptimeSeconds,
        metadata,
      } = parsed;

      // Verify probe matches token claims
      if (req.probe.probeId && req.probe.probeId !== probeId) {
        throw new ProbeAuthError('Token probeId claim mismatch');
      }

      const existing = await db.probe.findUnique({ where: { id: probeId } });
      let probe;
      if (existing) {
        probe = await db.probe.update({
          where: { id: probeId },
          data: {
            status,
            lastHeartbeat: new Date(),
            metadata: {
              ...metadata,
              activeJobs,
              completedJobs,
              failedJobs,
              uptimeSeconds,
            },
          },
        });
      } else {
        await ensureProbeRegion(db, regionCode);
        probe = await db.probe.create({
          data: {
            id: probeId,
            name: `Probe ${probeId} (${regionCode})`,
            regionCode,
            status,
            lastHeartbeat: new Date(),
            metadata: {
              ...metadata,
              activeJobs,
              completedJobs,
              failedJobs,
              uptimeSeconds,
            },
          },
        });
      }

      res.json({
        success: true,
        status: probe.status,
        lastHeartbeat: probe.lastHeartbeat,
        acknowledgedAt: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
