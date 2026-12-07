import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@apiwatch/db';
import { BadRequestError } from '@apiwatch/shared';
import { createRequireAuthMiddleware } from '../middleware/auth.js';

const updatePreferencesSchema = z.object({
  theme: z.enum(['dark', 'light', 'system']).optional(),
  density: z.enum(['comfortable', 'compact']).optional(),
  timezone: z.string().min(1).max(64).optional(),
  defaultTimeRange: z.enum(['1h', '6h', '24h', '7d', '30d', '90d']).optional(),
  reducedMotion: z.enum(['system', 'reduce', 'no-preference']).optional(),
});

const DEFAULT_PREFS = {
  theme: 'dark',
  density: 'comfortable',
  timezone: 'UTC',
  defaultTimeRange: '24h',
  reducedMotion: 'system',
};

export function createPreferencesRouter({ db = prisma } = {}) {
  const router = Router();
  const requireAuth = createRequireAuthMiddleware({ db });

  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const userId = req.user?.id || req.userId;
      const pref = await db.userPreference.findUnique({ where: { userId } });
      res.json({ preferences: pref || { userId, ...DEFAULT_PREFS } });
    } catch (err) {
      next(err);
    }
  });

  router.put('/', async (req, res, next) => {
    try {
      const userId = req.user?.id || req.userId;
      const parsed = updatePreferencesSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(new BadRequestError('Invalid preferences payload', parsed.error.issues));
      }
      const pref = await db.userPreference.upsert({
        where: { userId },
        create: {
          userId,
          ...DEFAULT_PREFS,
          ...parsed.data,
        },
        update: parsed.data,
      });
      res.json({ preferences: pref });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
