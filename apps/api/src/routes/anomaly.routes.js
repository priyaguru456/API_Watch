import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import {
  anomalyEventQuerySchema,
  anomalyFeedbackSchema,
  updateAnomalySettingsSchema,
  NotFoundError,
} from '@apiwatch/shared';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';
import {
  AnomalyDetector,
  measureDetectorPrecision,
  SENSITIVITY_CONFIGS,
} from '../../../worker/src/anomaly/anomaly-detector.js';

export function createAnomalyRouter({ db = prisma } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth);
  router.use(resolveOrg);

  const detector = new AnomalyDetector({ db });

  // ==========================================
  // 1. LIST ANOMALY EVENTS
  // ==========================================
  router.get('/events', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const parsed = anomalyEventQuerySchema.safeParse(req.query);
      const query = parsed.success ? parsed.data : {};
      const page = query.page || 1;
      const limit = query.limit || 20;
      const skip = (page - 1) * limit;

      const where = { organizationId: req.organizationId };
      if (query.serviceId) where.serviceId = query.serviceId;
      if (query.deviationType) where.deviationType = query.deviationType;
      if (query.metricName) where.metricName = query.metricName;
      if (query.severity) where.severity = query.severity;
      if (query.feedback) where.feedback = query.feedback;
      if (query.startDate) where.detectedAt = { gte: new Date(query.startDate) };
      if (query.endDate) {
        where.detectedAt = { ...(where.detectedAt || {}), lte: new Date(query.endDate) };
      }

      const events = await db.anomalyEvent.findMany({
        where,
        orderBy: { detectedAt: 'desc' },
        skip,
        take: limit,
      });

      const total = await db.anomalyEvent.count({ where });

      res.json({
        success: true,
        data: events,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 2. GET SINGLE ANOMALY EVENT
  // ==========================================
  router.get('/events/:id', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const event = await db.anomalyEvent.findUnique({
        where: { id: req.params.id },
      });

      if (!event || event.organizationId !== req.organizationId) {
        throw new NotFoundError('Anomaly event not found');
      }

      res.json({
        success: true,
        data: event,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 3. RECORD FEEDBACK (USEFUL OR NOISE)
  // ==========================================
  router.post(
    '/events/:id/feedback',
    requirePermission('monitors:write'),
    async (req, res, next) => {
      try {
        const event = await db.anomalyEvent.findUnique({
          where: { id: req.params.id },
        });

        if (!event || event.organizationId !== req.organizationId) {
          throw new NotFoundError('Anomaly event not found');
        }

        const { feedback } = anomalyFeedbackSchema.parse(req.body);

        const updated = await db.anomalyEvent.update({
          where: { id: event.id },
          data: {
            feedback,
            feedbackAt: new Date(),
            feedbackBy: req.user?.id || 'user',
          },
        });

        res.json({
          success: true,
          data: updated,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // 4. GET ORGANIZATION SENSITIVITY SETTINGS
  // ==========================================
  router.get('/settings', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const settings = await detector.getSettings(req.organizationId);
      res.json({
        success: true,
        data: settings,
        presets: SENSITIVITY_CONFIGS,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 5. UPDATE ORGANIZATION SENSITIVITY SETTINGS
  // ==========================================
  router.put('/settings', requirePermission('monitors:write'), async (req, res, next) => {
    try {
      const input = updateAnomalySettingsSchema.parse(req.body);

      const updated = await db.anomalySettings.upsert({
        where: { organizationId: req.organizationId },
        create: {
          organizationId: req.organizationId,
          ...input,
        },
        update: input,
      });

      res.json({
        success: true,
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 6. TRIGGER ON-DEMAND ANOMALY DETECTION
  // ==========================================
  router.post('/detect', requirePermission('monitors:write'), async (req, res, next) => {
    try {
      const { serviceId, recentLatencies, historicalBaselines } = req.body;
      if (!serviceId) {
        return res.status(400).json({ error: 'serviceId is required' });
      }

      const outcome = await detector.detectServiceAnomalies({
        organizationId: req.organizationId,
        serviceId,
        atTime: new Date(),
        recentLatencies: Array.isArray(recentLatencies) ? recentLatencies : null,
        historicalBaselines: Array.isArray(historicalBaselines) ? historicalBaselines : null,
      });

      res.json({
        success: true,
        ...outcome,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 7. PRECISION MEASUREMENT BENCHMARK REPORT
  // ==========================================
  router.get('/benchmark', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      // Synthetic baseline: 100-140ms
      const baselineSeries = [120, 115, 125, 118, 122, 121, 119, 123, 117, 124, 120, 122];

      const testCases = [
        // True negatives: normal jitter (115-135ms)
        { series: [122, 125, 120], hasAnomaly: false, type: 'normal_jitter' },
        { series: [118, 119, 121], hasAnomaly: false, type: 'normal_jitter' },
        { series: [130, 128, 125], hasAnomaly: false, type: 'slight_elevation' },
        // Transient noise blip (single 850ms spike, rejected by sustainedPeriods=2)
        { series: [850, 120, 122], hasAnomaly: false, type: 'transient_blip' },
        { series: [120, 900, 122], hasAnomaly: false, type: 'transient_blip' },
        // True positives: sustained latency regressions (120ms to 950ms, +691%)
        { series: [950, 940, 960], hasAnomaly: true, type: 'sustained_regression_691%' },
        { series: [820, 840, 830], hasAnomaly: true, type: 'sustained_regression_580%' },
        { series: [450, 480, 460], hasAnomaly: true, type: 'sustained_regression_275%' },
        { series: [600, 620, 610], hasAnomaly: true, type: 'sustained_regression_400%' },
      ];

      const benchmarkResult = measureDetectorPrecision({
        baselineSeries,
        testCases,
        settings: SENSITIVITY_CONFIGS.medium,
      });

      res.json({
        success: true,
        benchmark: benchmarkResult,
        documentation: {
          description: 'Explainable Anomaly Detector Precision & Recall Benchmark',
          baselineMedian: `${benchmarkResult.baselineMedian}ms`,
          mad: `${benchmarkResult.baselineMad}ms`,
          precision: `${benchmarkResult.precision}%`,
          recall: `${benchmarkResult.recall}%`,
          falsePositiveRate: `${benchmarkResult.falsePositiveRate}%`,
          noiseRejection:
            'Transient single-sample blips (e.g. 850ms) are filtered by sustainedPeriods >= 2 and minimum sample size.',
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
