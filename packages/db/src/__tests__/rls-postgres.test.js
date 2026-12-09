import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { withTenantTransaction } from '../extension.js';
import { assertSafeResetEnvironment } from '../cli.js';
import { ensureProbeRegion, seedProbeRegions } from '../seed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const monorepoRoot = path.resolve(__dirname, '../../../..');
const exceptionsDocPath = path.join(monorepoRoot, 'docs', 'rls-exceptions.md');

/**
 * Parses table names documented in docs/rls-exceptions.md.
 * @returns {Set<string>}
 */
function loadRlsExceptions() {
  const content = fs.readFileSync(exceptionsDocPath, 'utf8');
  const tables = new Set();
  for (const line of content.split('\n')) {
    const match = line.match(/^\|\s*`([^`]+)`\s*\|/);
    if (match) {
      tables.add(match[1]);
    }
  }
  return tables;
}

function buildAppRoleUrl(baseUrl) {
  const url = new URL(baseUrl);
  url.username = 'apiwatch_app';
  url.password = 'apiwatch_app_secure_password';
  return url.toString();
}

const adminUrl = process.env.MIGRATOR_DATABASE_URL || process.env.DATABASE_URL;
let postgresAvailable = false;

if (adminUrl) {
  const probeClient = new PrismaClient({ datasources: { db: { url: adminUrl } } });
  try {
    await probeClient.$queryRaw`SELECT 1`;
    postgresAvailable = true;
  } catch {
    postgresAvailable = false;
  } finally {
    await probeClient.$disconnect().catch(() => {});
  }
}

describe('Database Safety Guards', () => {
  it('db:reset guard refuses production and non-dev/test/audit databases', () => {
    expect(() =>
      assertSafeResetEnvironment('postgresql://postgres@localhost:5432/apiwatch_dev', 'production')
    ).toThrow(/NODE_ENV is "production"/);

    expect(() =>
      assertSafeResetEnvironment('postgresql://postgres@localhost:5432/apiwatch', 'development')
    ).toThrow(/must end with _dev, _test, or _audit/);

    expect(() =>
      assertSafeResetEnvironment(
        'postgresql://postgres@localhost:5432/apiwatch_prod',
        'development'
      )
    ).toThrow(/must end with _dev, _test, or _audit/);

    expect(
      assertSafeResetEnvironment('postgresql://postgres@localhost:5432/apiwatch_dev', 'development')
    ).toBe('apiwatch_dev');
    expect(
      assertSafeResetEnvironment('postgresql://postgres@localhost:5432/apiwatch_test', 'test')
    ).toBe('apiwatch_test');
    expect(
      assertSafeResetEnvironment(
        'postgresql://postgres@localhost:5432/apiwatch_audit',
        'development'
      )
    ).toBe('apiwatch_audit');
  });
});

describe.skipIf(!postgresAvailable)('Real PostgreSQL RLS, Roles & Partitions', () => {
  let adminClient;
  let appClient;
  const createdOrgIds = [];

  beforeAll(async () => {
    adminClient = new PrismaClient({ datasources: { db: { url: adminUrl } } });
    appClient = new PrismaClient({ datasources: { db: { url: buildAppRoleUrl(adminUrl) } } });
    await adminClient.$connect();
    await appClient.$connect();
  });

  afterAll(async () => {
    for (const orgId of createdOrgIds) {
      await adminClient.organization.delete({ where: { id: orgId } }).catch(() => {});
    }
    await appClient?.$disconnect().catch(() => {});
    await adminClient?.$disconnect().catch(() => {});
  });

  it('enforces and forces RLS with USING + WITH CHECK on every table with organizationId', async () => {
    const exceptions = loadRlsExceptions();

    const tablesWithOrg = await adminClient.$queryRaw`
      SELECT c.relname AS table_name,
             c.relrowsecurity AS rls_enabled,
             c.relforcerowsecurity AS rls_forced
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN information_schema.columns col
        ON col.table_schema = n.nspname
       AND col.table_name = c.relname
      WHERE n.nspname = 'public'
        AND c.relkind IN ('r', 'p')
        AND c.relispartition = false
        AND col.column_name IN ('organizationId', 'org_id')
      ORDER BY c.relname
    `;

    expect(tablesWithOrg.length).toBeGreaterThanOrEqual(90);

    const policies = await adminClient.$queryRaw`
      SELECT tablename, policyname, qual, with_check
      FROM pg_policies
      WHERE schemaname = 'public'
    `;
    const policiesByTable = new Map();
    for (const p of policies) {
      if (!policiesByTable.has(p.tablename)) policiesByTable.set(p.tablename, []);
      policiesByTable.get(p.tablename).push(p);
    }

    const failures = [];
    for (const row of tablesWithOrg) {
      if (exceptions.has(row.table_name)) continue;
      if (!row.rls_enabled) failures.push(`${row.table_name}: RLS not enabled`);
      if (!row.rls_forced) failures.push(`${row.table_name}: RLS not forced`);
      const tablePolicies = policiesByTable.get(row.table_name) || [];
      if (tablePolicies.length === 0) {
        failures.push(`${row.table_name}: missing pg_policies entry`);
      } else if (!tablePolicies.some((p) => p.qual && p.with_check)) {
        failures.push(`${row.table_name}: policy missing USING or WITH CHECK`);
      }
    }

    expect(failures).toEqual([]);
  });

  it('grants apiwatch_app no BYPASSRLS and no DDL privileges', async () => {
    const [role] = await adminClient.$queryRaw`
      SELECT rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
      FROM pg_roles
      WHERE rolname = 'apiwatch_app'
    `;
    expect(role).toBeDefined();
    expect(role.rolsuper).toBe(false);
    expect(role.rolbypassrls).toBe(false);
    expect(role.rolcreatedb).toBe(false);
    expect(role.rolcreaterole).toBe(false);

    const [schemaPriv] = await adminClient.$queryRaw`
      SELECT has_schema_privilege('apiwatch_app', 'public', 'CREATE') AS can_create
    `;
    expect(schemaPriv.can_create).toBe(false);
  });

  it('returns zero rows as apiwatch_app without app.org_id and isolates tenants', async () => {
    const suffix = Date.now().toString(36);
    const orgA = await adminClient.organization.create({
      data: { name: `RLS Org A ${suffix}`, slug: `rls-org-a-${suffix}` },
    });
    const orgB = await adminClient.organization.create({
      data: { name: `RLS Org B ${suffix}`, slug: `rls-org-b-${suffix}` },
    });
    createdOrgIds.push(orgA.id, orgB.id);

    await withTenantTransaction(appClient, orgA.id, async (tx) => {
      await tx.monitor.create({
        data: {
          organizationId: orgA.id,
          name: 'Org A Monitor',
          url: 'https://a.example.com/health',
        },
      });
    });

    await withTenantTransaction(appClient, orgB.id, async (tx) => {
      await tx.monitor.create({
        data: {
          organizationId: orgB.id,
          name: 'Org B Monitor',
          url: 'https://b.example.com/health',
        },
      });
    });

    // Without app.org_id set, apiwatch_app MUST see zero rows
    const unscopedMonitors = await appClient.monitor.findMany();
    expect(unscopedMonitors).toHaveLength(0);

    const unscopedChecks = await appClient.checkResult.findMany();
    expect(unscopedChecks).toHaveLength(0);

    // With app.org_id = orgA.id, apiwatch_app sees only orgA
    const orgAMonitors = await withTenantTransaction(appClient, orgA.id, (tx) =>
      tx.monitor.findMany()
    );
    expect(orgAMonitors).toHaveLength(1);
    expect(orgAMonitors[0].organizationId).toBe(orgA.id);

    // Cross-tenant write is blocked by WITH CHECK
    await expect(
      withTenantTransaction(appClient, orgA.id, (tx) =>
        tx.monitor.create({
          data: {
            organizationId: orgB.id,
            name: 'Cross Tenant Attack',
            url: 'https://evil.example.com',
          },
        })
      )
    ).rejects.toThrow();
  });

  it('has monthly range partitions for check_results, logs, and spans and routes inserts', async () => {
    const partitioned = await adminClient.$queryRaw`
      SELECT c.relname AS table_name,
             c.relkind AS relkind,
             COUNT(i.inhrelid)::int AS partition_count
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_inherits i ON i.inhparent = c.oid
      WHERE n.nspname = 'public'
        AND c.relname IN ('check_results', 'logs', 'spans')
      GROUP BY c.relname, c.relkind
      ORDER BY c.relname
    `;

    expect(partitioned).toHaveLength(3);
    for (const row of partitioned) {
      expect(row.relkind).toBe('p');
      expect(row.partition_count).toBeGreaterThanOrEqual(3);
    }

    // Verify apiwatch_app can ensure a partition via SECURITY DEFINER helper
    const partNames = await appClient.$queryRawUnsafe(
      `SELECT create_monthly_partition('check_results', NOW()::timestamptz) AS name`
    );
    expect(partNames[0].name).toMatch(/^check_results_y\d{4}m\d{2}$/);
  });

  it('upserts ProbeRegion before creating Probe so worker/API never fail on probes_regionCode_fkey', async () => {
    await seedProbeRegions(appClient);
    const customRegion = `custom-test-${Date.now().toString(36)}`;
    const probeId = `probe-${customRegion}`;

    await ensureProbeRegion(appClient, customRegion);
    const probe = await appClient.probe.create({
      data: {
        id: probeId,
        name: `Probe ${probeId}`,
        regionCode: customRegion,
        status: 'ONLINE',
        lastHeartbeat: new Date(),
      },
    });
    expect(probe.regionCode).toBe(customRegion);

    await adminClient.probe.delete({ where: { id: probeId } }).catch(() => {});
    await adminClient.probeRegion.delete({ where: { code: customRegion } }).catch(() => {});
  });
});
