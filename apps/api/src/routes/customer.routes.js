import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@apiwatch/db';
import { BadRequestError, NotFoundError, parseCustomerCsv } from '@apiwatch/shared';
import { createAuditService } from '../services/audit.service.js';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';

const serviceWeightSchema = z.object({
  serviceId: z.string().min(1).optional(),
  serviceName: z.string().min(1).optional(),
  serviceRef: z.string().min(1).optional(),
  weight: z.number().positive().max(1000).default(1.0),
});

const createCustomerSchema = z.object({
  name: z.string().min(1).max(200),
  tier: z.string().min(1).max(60).default('STANDARD'),
  externalId: z.string().max(200).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  services: z.array(serviceWeightSchema).optional(),
});

const updateCustomerSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  tier: z.string().min(1).max(60).optional(),
  externalId: z.string().max(200).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

const setCustomerServicesSchema = z.object({
  services: z.array(
    z.object({
      serviceId: z.string().min(1),
      weight: z.number().positive().max(1000).default(1.0),
    })
  ),
});

const bulkImportSchema = z.object({
  customers: z.array(createCustomerSchema).min(1).max(5000),
});

const csvImportSchema = z.object({
  csv: z.string().min(1).max(2_000_000),
});

function resolveServiceId(ref, serviceById, serviceByName) {
  if (!ref) return null;
  if (serviceById.has(ref)) return ref;
  const byName = serviceByName.get(String(ref).trim().toLowerCase());
  return byName ? byName.id : null;
}

export function createCustomerRouter({
  db = prisma,
  auditService = createAuditService({ db }),
} = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth);
  router.use(resolveOrg);

  // GET /customers
  router.get('/', requirePermission('incidents:read'), async (req, res, next) => {
    try {
      const { organizationId } = req;
      const tier = req.query.tier ? String(req.query.tier).toUpperCase() : null;
      const search = req.query.search ? String(req.query.search).trim().toLowerCase() : null;
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));

      const all = await db.customer.findMany({
        where: { organizationId, ...(tier ? { tier } : {}) },
        orderBy: { createdAt: 'desc' },
        include: { services: true },
      });

      const filtered = search
        ? all.filter(
            (c) =>
              c.name.toLowerCase().includes(search) ||
              (c.externalId && c.externalId.toLowerCase().includes(search)) ||
              (c.notes && c.notes.toLowerCase().includes(search))
          )
        : all;

      const start = (page - 1) * limit;
      const customers = filtered.slice(start, start + limit);

      res.status(200).json({
        success: true,
        customers,
        pagination: {
          page,
          limit,
          total: filtered.length,
          totalPages: Math.ceil(filtered.length / limit) || 1,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /customers/reports/impact
  router.get('/reports/impact', requirePermission('incidents:read'), async (req, res, next) => {
    try {
      const { organizationId } = req;
      const monthParam = req.query.month ? String(req.query.month) : null;
      let fromDate = req.query.from ? new Date(String(req.query.from)) : null;
      let toDate = req.query.to ? new Date(String(req.query.to)) : null;

      if (monthParam && /^\d{4}-\d{2}$/.test(monthParam)) {
        const [yr, mo] = monthParam.split('-').map(Number);
        fromDate = new Date(Date.UTC(yr, mo - 1, 1, 0, 0, 0));
        toDate = new Date(Date.UTC(yr, mo, 0, 23, 59, 59, 999));
      }

      const [incidents, impacts] = await Promise.all([
        db.incident.findMany({
          where: { organizationId },
          orderBy: { detectedAt: 'desc' },
        }),
        db.incidentCustomerImpact
          ? db.incidentCustomerImpact.findMany({ where: { organizationId } })
          : Promise.resolve([]),
      ]);

      const nowMs = Date.now();
      const inRange = (d) => {
        const t = new Date(d).getTime();
        if (fromDate && !Number.isNaN(fromDate.getTime()) && t < fromDate.getTime()) return false;
        if (toDate && !Number.isNaN(toDate.getTime()) && t > toDate.getTime()) return false;
        return true;
      };

      const filteredIncidents = incidents.filter((inc) =>
        inRange(inc.startedAt || inc.detectedAt || inc.createdAt)
      );

      const impactsByIncident = new Map();
      for (const imp of impacts) {
        if (!impactsByIncident.has(imp.incidentId)) impactsByIncident.set(imp.incidentId, []);
        impactsByIncident.get(imp.incidentId).push(imp);
      }

      const perIncident = [];
      const monthlyMap = new Map();
      const customerMap = new Map();
      const uniqueCustomerIds = new Set();
      let totalCustomerImpactMinutes = 0;
      let alertsAvoided = 0;

      for (const inc of filteredIncidents) {
        alertsAvoided += inc.suppressedAlertCount || 0;
        const startMs = new Date(inc.startedAt || inc.detectedAt || inc.createdAt).getTime();
        const endMs = inc.resolvedAt ? new Date(inc.resolvedAt).getTime() : nowMs;
        const incDurationMin = Math.max(1, Math.round((endMs - startMs) / 60000));

        const monthKey = new Date(startMs).toISOString().slice(0, 7);
        if (!monthlyMap.has(monthKey)) {
          monthlyMap.set(monthKey, {
            month: monthKey,
            totalIncidents: 0,
            incidentsWithCustomerImpact: 0,
            customerIds: new Set(),
            totalImpactMinutes: 0,
            alertsAvoided: 0,
          });
        }
        const mEntry = monthlyMap.get(monthKey);
        mEntry.totalIncidents += 1;
        mEntry.alertsAvoided += inc.suppressedAlertCount || 0;

        // Prefer IncidentCustomerImpact rows; fallback to incident.affectedCustomers JSON
        const dbImpacts = impactsByIncident.get(inc.id) || [];
        const custList =
          dbImpacts.length > 0
            ? dbImpacts.map((imp) => ({
                customerId: imp.customerId,
                name: imp.customerName,
                tier: imp.customerTier,
                score: imp.impactScore,
                durationMinutes:
                  imp.durationMinutes !== null && imp.durationMinutes !== undefined
                    ? imp.durationMinutes
                    : incDurationMin,
              }))
            : (Array.isArray(inc.affectedCustomers) ? inc.affectedCustomers : []).map((c) => ({
                customerId: c.customerId,
                name: c.name,
                tier: c.tier,
                score: c.score,
                durationMinutes: incDurationMin,
              }));

        if (custList.length > 0) {
          mEntry.incidentsWithCustomerImpact += 1;
        }

        for (const c of custList) {
          uniqueCustomerIds.add(c.customerId);
          mEntry.customerIds.add(c.customerId);
          mEntry.totalImpactMinutes += c.durationMinutes;
          totalCustomerImpactMinutes += c.durationMinutes;

          if (!customerMap.has(c.customerId)) {
            customerMap.set(c.customerId, {
              customerId: c.customerId,
              name: c.name,
              tier: c.tier,
              incidentsImpacted: 0,
              totalMinutesOfImpact: 0,
              totalImpactScore: 0,
            });
          }
          const cEntry = customerMap.get(c.customerId);
          cEntry.incidentsImpacted += 1;
          cEntry.totalMinutesOfImpact += c.durationMinutes;
          cEntry.totalImpactScore = Number((cEntry.totalImpactScore + (c.score || 0)).toFixed(2));
        }

        perIncident.push({
          incidentId: inc.id,
          incidentNumber: inc.incidentNumber ?? null,
          title: inc.title,
          severity: inc.severity,
          status: inc.status,
          detectedAt: inc.detectedAt,
          resolvedAt: inc.resolvedAt,
          durationMinutes: incDurationMin,
          impactScore: inc.impactScore ?? 0,
          affectedCustomerCount: custList.length,
          suppressedAlertCount: inc.suppressedAlertCount ?? 0,
          customers: custList,
        });
      }

      const perMonth = Array.from(monthlyMap.values())
        .map((m) => ({
          month: m.month,
          totalIncidents: m.totalIncidents,
          incidentsWithCustomerImpact: m.incidentsWithCustomerImpact,
          uniqueCustomersImpacted: m.customerIds.size,
          totalImpactMinutes: m.totalImpactMinutes,
          alertsAvoided: m.alertsAvoided,
        }))
        .sort((a, b) => b.month.localeCompare(a.month));

      const perCustomer = Array.from(customerMap.values()).sort(
        (a, b) => b.totalMinutesOfImpact - a.totalMinutesOfImpact
      );

      if (String(req.query.format || '').toLowerCase() === 'csv') {
        const header =
          'customerId,name,tier,incidentsImpacted,totalMinutesOfImpact,totalImpactScore';
        const lines = perCustomer.map(
          (c) =>
            `"${c.customerId}","${String(c.name).replace(/"/g, '""')}","${c.tier}",${c.incidentsImpacted},${c.totalMinutesOfImpact},${c.totalImpactScore}`
        );
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        return res.status(200).send([header, ...lines].join('\n'));
      }

      res.status(200).json({
        success: true,
        report: {
          summary: {
            totalIncidents: filteredIncidents.length,
            totalIncidentsWithCustomerImpact: perIncident.filter((i) => i.affectedCustomerCount > 0)
              .length,
            uniqueCustomersImpacted: uniqueCustomerIds.size,
            totalCustomerImpactMinutes,
            alertsAvoided,
          },
          perIncident,
          perMonth,
          perCustomer,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /customers/import (JSON API bulk import)
  router.post('/import', requirePermission('incidents:write'), async (req, res, next) => {
    try {
      const { organizationId } = req;
      const { customers: rows } = bulkImportSchema.parse(req.body);
      const result = await upsertCustomersWithServices({ db, organizationId, rows });
      await auditService.log({
        organizationId,
        actorId: req.user?.id || null,
        action: 'CUSTOMERS_IMPORTED',
        resourceType: 'customer',
        metadata: { importedCount: result.importedCount, format: 'json' },
      });
      res.status(200).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  });

  // POST /customers/import-csv
  router.post('/import-csv', requirePermission('incidents:write'), async (req, res, next) => {
    try {
      const { organizationId } = req;
      const csvText = typeof req.body === 'string' ? req.body : csvImportSchema.parse(req.body).csv;
      const parsedRows = parseCustomerCsv(csvText);
      if (parsedRows.length === 0) {
        throw new BadRequestError('CSV contained no valid customer rows');
      }
      const result = await upsertCustomersWithServices({
        db,
        organizationId,
        rows: parsedRows,
      });
      await auditService.log({
        organizationId,
        actorId: req.user?.id || null,
        action: 'CUSTOMERS_IMPORTED',
        resourceType: 'customer',
        metadata: { importedCount: result.importedCount, format: 'csv' },
      });
      res.status(200).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  });

  // POST /customers
  router.post('/', requirePermission('incidents:write'), async (req, res, next) => {
    try {
      const { organizationId } = req;
      const data = createCustomerSchema.parse(req.body);
      const { services: svcInput, ...customerFields } = data;

      const customer = await db.customer.create({
        data: {
          organizationId,
          name: customerFields.name,
          tier: customerFields.tier.toUpperCase(),
          externalId: customerFields.externalId || null,
          notes: customerFields.notes || null,
        },
      });

      if (Array.isArray(svcInput) && svcInput.length > 0) {
        const orgServices = await db.service.findMany({ where: { organizationId } });
        const byId = new Map(orgServices.map((s) => [s.id, s]));
        const byName = new Map(orgServices.map((s) => [s.name.toLowerCase(), s]));
        for (const item of svcInput) {
          const sid = resolveServiceId(
            item.serviceId || item.serviceName || item.serviceRef,
            byId,
            byName
          );
          if (!sid) continue;
          await db.customerService.upsert({
            where: { customerId_serviceId: { customerId: customer.id, serviceId: sid } },
            create: {
              organizationId,
              customerId: customer.id,
              serviceId: sid,
              weight: item.weight ?? 1.0,
            },
            update: { weight: item.weight ?? 1.0 },
          });
        }
      }

      const full = await db.customer.findUnique({
        where: { id: customer.id },
        include: { services: true },
      });
      res.status(201).json({ success: true, customer: full });
    } catch (err) {
      next(err);
    }
  });

  // GET /customers/:id
  router.get('/:id', requirePermission('incidents:read'), async (req, res, next) => {
    try {
      const customer = await db.customer.findUnique({
        where: { id: req.params.id },
        include: { services: true },
      });
      if (!customer || customer.organizationId !== req.organizationId) {
        throw new NotFoundError('Customer not found');
      }
      res.status(200).json({ success: true, customer });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /customers/:id
  router.patch('/:id', requirePermission('incidents:write'), async (req, res, next) => {
    try {
      const existing = await db.customer.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError('Customer not found');
      }
      const data = updateCustomerSchema.parse(req.body);
      const updated = await db.customer.update({
        where: { id: existing.id },
        data: {
          ...data,
          ...(data.tier ? { tier: data.tier.toUpperCase() } : {}),
        },
        include: { services: true },
      });
      res.status(200).json({ success: true, customer: updated });
    } catch (err) {
      next(err);
    }
  });

  // PUT /customers/:id/services
  router.put('/:id/services', requirePermission('incidents:write'), async (req, res, next) => {
    try {
      const existing = await db.customer.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError('Customer not found');
      }
      const { services: svcList } = setCustomerServicesSchema.parse(req.body);
      await db.customerService.deleteMany({
        where: { organizationId: req.organizationId, customerId: existing.id },
      });
      for (const item of svcList) {
        await db.customerService.create({
          data: {
            organizationId: req.organizationId,
            customerId: existing.id,
            serviceId: item.serviceId,
            weight: item.weight ?? 1.0,
          },
        });
      }
      const updated = await db.customer.findUnique({
        where: { id: existing.id },
        include: { services: true },
      });
      res.status(200).json({ success: true, customer: updated });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /customers/:id
  router.delete('/:id', requirePermission('incidents:write'), async (req, res, next) => {
    try {
      const existing = await db.customer.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError('Customer not found');
      }
      await db.customer.delete({ where: { id: existing.id } });
      res.status(200).json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

async function upsertCustomersWithServices({ db, organizationId, rows }) {
  const orgServices = await db.service.findMany({ where: { organizationId } });
  const serviceById = new Map(orgServices.map((s) => [s.id, s]));
  const serviceByName = new Map(orgServices.map((s) => [s.name.toLowerCase(), s]));

  const imported = [];
  let linkedServicesCount = 0;

  for (const row of rows) {
    let customer;
    if (row.externalId) {
      customer = await db.customer.upsert({
        where: {
          organizationId_externalId: {
            organizationId,
            externalId: row.externalId,
          },
        },
        create: {
          organizationId,
          name: row.name,
          tier: (row.tier || 'STANDARD').toUpperCase(),
          externalId: row.externalId,
          notes: row.notes || null,
        },
        update: {
          name: row.name,
          tier: (row.tier || 'STANDARD').toUpperCase(),
          notes: row.notes !== undefined ? row.notes : undefined,
        },
      });
    } else {
      const existingByName = await db.customer.findFirst({
        where: { organizationId },
      });
      // Match by exact case-insensitive name if no externalId
      const allCustomers = existingByName
        ? await db.customer.findMany({ where: { organizationId } })
        : [];
      const match = allCustomers.find(
        (c) => c.name.toLowerCase() === String(row.name).toLowerCase()
      );
      if (match) {
        customer = await db.customer.update({
          where: { id: match.id },
          data: {
            tier: (row.tier || 'STANDARD').toUpperCase(),
            notes: row.notes !== undefined ? row.notes : match.notes,
          },
        });
      } else {
        customer = await db.customer.create({
          data: {
            organizationId,
            name: row.name,
            tier: (row.tier || 'STANDARD').toUpperCase(),
            externalId: null,
            notes: row.notes || null,
          },
        });
      }
    }

    for (const svc of row.services || []) {
      const sid = resolveServiceId(
        svc.serviceId || svc.serviceName || svc.serviceRef,
        serviceById,
        serviceByName
      );
      if (!sid) continue;
      await db.customerService.upsert({
        where: {
          customerId_serviceId: {
            customerId: customer.id,
            serviceId: sid,
          },
        },
        create: {
          organizationId,
          customerId: customer.id,
          serviceId: sid,
          weight: svc.weight ?? 1.0,
        },
        update: {
          weight: svc.weight ?? 1.0,
        },
      });
      linkedServicesCount++;
    }

    imported.push(customer);
  }

  return {
    importedCount: imported.length,
    linkedServicesCount,
    customers: imported,
  };
}
