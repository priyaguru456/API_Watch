import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { parseSchemaForRls } from '../../packages/db/src/generate-rls.js';
import { createIntegrationContext } from './harness.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const schemaPath = path.resolve(__dirname, '../../packages/db/prisma/schema.prisma');

/**
 * Introspects PostgreSQL metadata for all public base tables, columns, enums, and foreign keys
 * so we can dynamically generate valid rows for EVERY tenant table in schema.prisma.
 */
async function loadTableMetadata(adminDb) {
  const columns = await adminDb.$queryRaw`
    SELECT
      c.relname AS table_name,
      a.attname AS column_name,
      a.attnotnull AS not_null,
      a.atthasdef AS has_default,
      t.typname AS type_name,
      t.typtype AS type_kind,
      t.oid AS type_oid
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_type t ON t.oid = a.atttypid
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND c.relispartition = false
      AND a.attnum > 0
      AND NOT a.attisdropped
    ORDER BY c.relname, a.attnum
  `;

  const fks = await adminDb.$queryRaw`
    SELECT
      cl.relname AS table_name,
      att.attname AS column_name,
      ref_cl.relname AS ref_table,
      ref_att.attname AS ref_column
    FROM pg_constraint con
    JOIN pg_class cl ON cl.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace
    JOIN pg_class ref_cl ON ref_cl.oid = con.confrelid
    JOIN LATERAL unnest(con.conkey, con.confkey) WITH ORDINALITY AS u(col_num, ref_col_num, ord) ON true
    JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = u.col_num
    JOIN pg_attribute ref_att ON ref_att.attrelid = con.confrelid AND ref_att.attnum = u.ref_col_num
    WHERE n.nspname = 'public'
      AND con.contype = 'f'
  `;

  const enums = await adminDb.$queryRaw`
    SELECT t.typname AS type_name, e.enumlabel AS label
    FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    ORDER BY t.typname, e.enumsortorder
  `;

  const enumMap = new Map();
  for (const row of enums) {
    if (!enumMap.has(row.type_name)) enumMap.set(row.type_name, row.label);
  }

  const columnsByTable = new Map();
  for (const col of columns) {
    if (!columnsByTable.has(col.table_name)) columnsByTable.set(col.table_name, []);
    columnsByTable.get(col.table_name).push(col);
  }

  const fksByTable = new Map();
  for (const fk of fks) {
    if (!fksByTable.has(fk.table_name)) fksByTable.set(fk.table_name, new Map());
    fksByTable.get(fk.table_name).set(fk.column_name, {
      refTable: fk.ref_table,
      refColumn: fk.ref_column,
    });
  }

  return { columnsByTable, fksByTable, enumMap };
}

function buildDummyValue(col, enumMap, seq) {
  if (col.type_kind === 'e') {
    return enumMap.get(col.type_name);
  }
  switch (col.type_name) {
    case 'uuid':
      return crypto.randomUUID();
    case 'bool':
      return false;
    case 'int2':
    case 'int4':
    case 'int8':
      return seq;
    case 'float4':
    case 'float8':
    case 'numeric':
      return 1.5;
    case 'timestamp':
    case 'timestamptz':
    case 'date':
      return new Date();
    case 'json':
    case 'jsonb':
      return {};
    case 'bytea':
      return Buffer.from('test');
    default:
      if (col.column_name.toLowerCase().includes('email')) {
        return `rls-${seq}-${crypto.randomBytes(3).toString('hex')}@example.com`;
      }
      if (col.column_name.toLowerCase().includes('slug')) {
        return `rls-slug-${seq}-${crypto.randomBytes(3).toString('hex')}`;
      }
      return `rls_${col.column_name}_${seq}_${crypto.randomBytes(3).toString('hex')}`;
  }
}

function sqlCastForColumn(col) {
  if (col.type_kind === 'e') return `::"${col.type_name}"`;
  if (col.type_name === 'jsonb') return '::jsonb';
  if (col.type_name === 'json') return '::json';
  if (col.type_name === 'uuid') return '::uuid';
  if (col.type_name === 'timestamptz') return '::timestamptz';
  if (col.type_name === 'timestamp') return '::timestamp';
  if (col.type_name === 'date') return '::date';
  return '';
}

describe('Schema-Generated RLS Isolation (Real PostgreSQL)', () => {
  let ctx;
  let meta;
  let seqCounter = 1;
  const schemaSource = fs.readFileSync(schemaPath, 'utf8');
  const { tenantTables } = parseSchemaForRls(schemaSource);

  beforeAll(async () => {
    ctx = await createIntegrationContext({ name: 'rls_all_tables' });
    meta = await loadTableMetadata(ctx.adminDb);
  });

  beforeEach(async () => {
    await ctx.truncateAll();
    seqCounter = 1;
  });

  afterAll(async () => {
    if (ctx) await ctx.cleanup();
  });

  async function buildInsertSpec(tableName, orgId, rowCache, visiting = new Set()) {
    const cols = meta.columnsByTable.get(tableName);
    if (!cols) throw new Error(`Unknown table in metadata: ${tableName}`);
    const fkMap = meta.fksByTable.get(tableName) || new Map();

    const insertCols = [];
    const insertVals = [];

    for (const col of cols) {
      const fk = fkMap.get(col.column_name);
      const isOrgCol = col.column_name === 'organizationId' || col.column_name === 'org_id';

      // Skip self-referential nullable FKs to avoid infinite recursion
      if (fk && fk.refTable === tableName && !col.not_null) continue;
      if (fk && visiting.has(fk.refTable) && !col.not_null) continue;

      if (isOrgCol) {
        insertCols.push(col);
        insertVals.push(orgId);
        continue;
      }

      if (fk && (col.not_null || col.column_name === 'serviceId' || col.column_name === 'userId')) {
        if (fk.refTable === tableName) continue;
        const parentRow = await ensureRowForTable(fk.refTable, orgId, rowCache, visiting);
        insertCols.push(col);
        insertVals.push(parentRow[fk.refColumn]);
        continue;
      }

      if (col.not_null && !col.has_default) {
        insertCols.push(col);
        insertVals.push(buildDummyValue(col, meta.enumMap, seqCounter++));
      } else if (col.column_name === 'id' && !col.has_default) {
        insertCols.push(col);
        insertVals.push(crypto.randomUUID());
      }
    }

    return { insertCols, insertVals };
  }

  async function ensureRowForTable(tableName, orgId, rowCache, visiting = new Set()) {
    const cacheKey = `${tableName}:${orgId}`;
    if (rowCache.has(cacheKey)) return rowCache.get(cacheKey);

    visiting.add(tableName);
    try {
      const { insertCols, insertVals } = await buildInsertSpec(
        tableName,
        orgId,
        rowCache,
        visiting
      );
      const colSql = insertCols.map((c) => `"${c.column_name}"`).join(', ');
      const paramSql = insertCols.map((c, idx) => `$${idx + 1}${sqlCastForColumn(c)}`).join(', ');

      const sql = `INSERT INTO "public"."${tableName}" (${colSql}) VALUES (${paramSql}) RETURNING *`;
      const rows = await ctx.adminDb.$queryRawUnsafe(sql, ...insertVals);
      const row = rows[0];
      rowCache.set(cacheKey, row);
      return row;
    } finally {
      visiting.delete(tableName);
    }
  }

  it('blocks org B from SELECT, UPDATE, DELETE, and INSERT of org A rows on EVERY tenant table as apiwatch_app', async () => {
    expect(tenantTables.length).toBeGreaterThanOrEqual(90);

    const orgA = await ctx.adminDb.organization.create({
      data: { name: 'RLS Matrix Org A', slug: 'rls-matrix-org-a' },
    });
    const orgB = await ctx.adminDb.organization.create({
      data: { name: 'RLS Matrix Org B', slug: 'rls-matrix-org-b' },
    });

    const rowCache = new Map();
    rowCache.set(`organizations:${orgA.id}`, orgA);
    rowCache.set(`organizations:${orgB.id}`, orgB);

    // 1. Seed 1 row in EVERY tenant table belonging to orgA (as admin)
    const orgARowsByTable = new Map();
    for (const { table } of tenantTables) {
      const row = await ensureRowForTable(table, orgA.id, rowCache);
      expect(row).toBeDefined();
      orgARowsByTable.set(table, row);
    }

    // 2. As apiwatch_app scoped to orgB with NO application WHERE filter,
    //    verify SELECT, UPDATE, DELETE, and cross-tenant INSERT are all blocked by RLS.
    const failures = [];

    await ctx.appDb.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(`SELECT set_config('app.org_id', $1, true)`, orgB.id);
        for (const { table } of tenantTables) {
          // SELECT without application filter
          const selected = await tx.$queryRawUnsafe(
            `SELECT COUNT(*)::int AS cnt FROM "public"."${table}"`
          );
          if (selected[0].cnt !== 0) {
            failures.push(`${table}: SELECT returned ${selected[0].cnt} orgA rows to orgB`);
          }

          // UPDATE without application filter
          const updatedCount = await tx.$executeRawUnsafe(
            `UPDATE "public"."${table}" SET "organizationId" = $1`,
            orgB.id
          );
          if (updatedCount !== 0) {
            failures.push(`${table}: UPDATE affected ${updatedCount} orgA rows as orgB`);
          }

          // DELETE without application filter
          const deletedCount = await tx.$executeRawUnsafe(`DELETE FROM "public"."${table}"`);
          if (deletedCount !== 0) {
            failures.push(`${table}: DELETE affected ${deletedCount} orgA rows as orgB`);
          }

          // INSERT with orgA's organizationId while session app.org_id = orgB.id
          const { insertCols, insertVals } = await buildInsertSpec(table, orgA.id, rowCache);
          const colSql = insertCols.map((c) => `"${c.column_name}"`).join(', ');
          const paramSql = insertCols
            .map((c, idx) => `$${idx + 1}${sqlCastForColumn(c)}`)
            .join(', ');

          await tx.$executeRawUnsafe('SAVEPOINT rls_insert_sp');
          try {
            await tx.$executeRawUnsafe(
              `INSERT INTO "public"."${table}" (${colSql}) VALUES (${paramSql})`,
              ...insertVals
            );
            failures.push(`${table}: cross-tenant INSERT for orgA succeeded under orgB session`);
          } catch (err) {
            await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT rls_insert_sp');
            const msg = String(err?.message || '');
            if (!msg.includes('row-level security policy')) {
              failures.push(`${table}: cross-tenant INSERT failed with unexpected error: ${msg}`);
            }
          }
          await tx.$executeRawUnsafe('RELEASE SAVEPOINT rls_insert_sp');
        }
      },
      { timeout: 60000, maxWait: 10000 }
    );

    expect(failures).toEqual([]);

    // 3. Verify orgA's rows are still intact in adminDb
    for (const { table } of tenantTables) {
      const countRows = await ctx.adminDb.$queryRawUnsafe(
        `SELECT COUNT(*)::int AS cnt FROM "public"."${table}" WHERE "organizationId" = $1`,
        orgA.id
      );
      expect(countRows[0].cnt).toBeGreaterThanOrEqual(1);
    }
  }, 60000);
});
