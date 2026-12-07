import { Router } from 'express';
import { z } from 'zod';
import {
  BadRequestError,
  NotFoundError,
  getApiwatchJsonSchema,
  parseApiwatchYaml,
} from '@apiwatch/shared';
import { createVaultService } from '@apiwatch/vault';
import { requireScope } from './scopes.js';
import { planSync, applySync, exportSync } from '../services/sync.service.js';

const syncPlanBodySchema = z.object({
  yaml: z.string().optional(),
  config: z.record(z.any()).optional(),
  prune: z.boolean().default(false),
  secrets: z.record(z.string()).optional(),
});

const syncApplyBodySchema = z.object({
  yaml: z.string().optional(),
  config: z.record(z.any()).optional(),
  prune: z.boolean().default(false),
  sourceRepo: z.string().url().optional().nullable(),
  secrets: z.record(z.string()).optional(),
});

const upsertSecretBodySchema = z.object({
  value: z.string().min(1, 'Secret value is required'),
  description: z.string().max(300).optional().nullable(),
});

const SECRET_NAME_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Public unauthenticated schema route for editor autocomplete and validation.
 */
export function createSyncSchemaRouter() {
  const router = Router();
  router.get('/schema.json', (_req, res) => {
    res.json(getApiwatchJsonSchema());
  });
  return router;
}

/**
 * Authenticated /v1/sync router for plan, apply, export, validate, and secrets.
 */
export function createSyncRouter(options = {}) {
  const { db } = options;
  const vault = options.vault || createVaultService({ db });
  const router = Router();

  router.post('/validate', requireScope('sync:read'), (req, res, next) => {
    try {
      const yamlText = typeof req.body === 'string' ? req.body : req.body?.yaml;
      if (typeof yamlText !== 'string') {
        throw new BadRequestError('Request body must contain a yaml string');
      }
      const result = parseApiwatchYaml(yamlText);
      if (!result.valid) {
        return res.status(400).json({
          valid: false,
          errors: result.errors,
        });
      }
      return res.json({ valid: true, errors: [] });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/plan', requireScope('sync:read'), async (req, res, next) => {
    try {
      const parsed = syncPlanBodySchema.parse(req.body || {});
      const result = await planSync({
        db,
        organizationId: req.organizationId,
        yamlText: parsed.yaml,
        config: parsed.config,
        prune: parsed.prune,
        envSecrets: parsed.secrets || {},
      });
      res.json({ data: result });
    } catch (err) {
      next(err);
    }
  });

  router.post('/apply', requireScope('sync:write'), async (req, res, next) => {
    try {
      const parsed = syncApplyBodySchema.parse(req.body || {});
      const result = await applySync({
        db,
        vault,
        organizationId: req.organizationId,
        yamlText: parsed.yaml,
        config: parsed.config,
        prune: parsed.prune,
        sourceRepo: parsed.sourceRepo || undefined,
        envSecrets: parsed.secrets || {},
      });
      res.json({ data: result });
    } catch (err) {
      next(err);
    }
  });

  router.get('/export', requireScope('sync:read'), async (req, res, next) => {
    try {
      const result = await exportSync({
        db,
        organizationId: req.organizationId,
        sourceRepo: typeof req.query.sourceRepo === 'string' ? req.query.sourceRepo : undefined,
      });

      if (req.query.format === 'json' || req.headers.accept === 'application/json') {
        return res.json({ data: result });
      }
      return res.type('text/yaml; charset=utf-8').send(result.yaml);
    } catch (err) {
      return next(err);
    }
  });

  // Org Secret Store (values are encrypted via @apiwatch/vault and NEVER returned)
  router.get('/secrets', requireScope('secrets:read'), async (req, res, next) => {
    try {
      const rows = await db.orgSecret.findMany({
        where: { organizationId: req.organizationId },
      });
      const sanitized = rows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description ?? null,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }));
      res.json({ data: sanitized });
    } catch (err) {
      next(err);
    }
  });

  router.put('/secrets/:name', requireScope('secrets:write'), async (req, res, next) => {
    try {
      const { name } = req.params;
      if (!SECRET_NAME_REGEX.test(name)) {
        throw new BadRequestError(
          'Secret name must start with a letter or underscore and contain only letters, digits, and underscores'
        );
      }
      const parsed = upsertSecretBodySchema.parse(req.body || {});
      const encryptedValue = await vault.encrypt(req.organizationId, parsed.value);

      const saved = await db.orgSecret.upsert({
        where: {
          organizationId_name: {
            organizationId: req.organizationId,
            name,
          },
        },
        create: {
          organizationId: req.organizationId,
          name,
          encryptedValue,
          description: parsed.description ?? null,
        },
        update: {
          encryptedValue,
          description: parsed.description ?? null,
        },
      });

      res.json({
        data: {
          id: saved.id,
          name: saved.name,
          description: saved.description ?? null,
          createdAt: saved.createdAt,
          updatedAt: saved.updatedAt,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/secrets/:name', requireScope('secrets:write'), async (req, res, next) => {
    try {
      const { name } = req.params;
      const existing = await db.orgSecret.findUnique({
        where: {
          organizationId_name: {
            organizationId: req.organizationId,
            name,
          },
        },
      });
      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError('Secret not found');
      }
      await db.orgSecret.delete({ where: { id: existing.id } });
      res.json({ deleted: true, name });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
