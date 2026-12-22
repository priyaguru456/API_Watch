import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPkgRoot = path.resolve(__dirname, '..');
const schemaPath = path.join(dbPkgRoot, 'prisma', 'schema.prisma');
const defaultOutputPath = path.join(dbPkgRoot, 'prisma', 'migrations', '0002_rls', 'migration.sql');

/**
 * Parses schema.prisma and returns all models with their mapped table name
 * and organizationId column metadata.
 *
 * @param {string} schemaSource
 * @returns {{ tenantTables: Array<{ model: string, table: string, nullable: boolean }>, globalTables: Array<{ model: string, table: string }> }}
 */
export function parseSchemaForRls(schemaSource) {
  const modelMatches = [...schemaSource.matchAll(/model\s+(\w+)\s*\{([\s\S]*?)\n\}/g)];
  const tenantTables = [];
  const globalTables = [];

  for (const [, modelName, body] of modelMatches) {
    const mapMatch = body.match(/@@map\("([^"]+)"\)/);
    const tableName = mapMatch ? mapMatch[1] : modelName;
    const orgLine = body.split('\n').find((line) => /^\s*organizationId\s+/.test(line));

    if (orgLine) {
      const nullable = orgLine.includes('String?');
      tenantTables.push({ model: modelName, table: tableName, nullable });
    } else {
      globalTables.push({ model: modelName, table: tableName });
    }
  }

  return { tenantTables, globalTables };
}

/**
 * Generates the complete 0002_rls SQL migration from parsed schema metadata.
 *
 * @param {string} schemaSource
 * @returns {string}
 */
export function generateRlsMigrationSql(schemaSource) {
  const { tenantTables } = parseSchemaForRls(schemaSource);

  const lines = [
    '-- APIWatch - PostgreSQL Row-Level Security (RLS) & Database Roles',
    '-- GENERATED FILE: Do not edit manually. Run `npm run db:rls:generate` to regenerate.',
    `-- Covers all ${tenantTables.length} tenant-scoped models with an organizationId column.`,
    '',
    '-- ============================================================================',
    '-- 1. Database Roles (apiwatch_migrator, apiwatch_app, apiwatch_readonly)',
    '-- ============================================================================',
    'DO $$',
    'BEGIN',
    "  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'apiwatch_migrator') THEN",
    "    CREATE ROLE apiwatch_migrator WITH LOGIN PASSWORD 'apiwatch_migrator_password' NOSUPERUSER NOCREATEDB NOCREATEROLE;",
    '  END IF;',
    "  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'apiwatch_app') THEN",
    "    CREATE ROLE apiwatch_app WITH LOGIN PASSWORD 'apiwatch_app_secure_password' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;",
    '  END IF;',
    "  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'apiwatch_readonly') THEN",
    "    CREATE ROLE apiwatch_readonly WITH LOGIN PASSWORD 'apiwatch_readonly_password' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;",
    '  END IF;',
    'END',
    '$$;',
    '',
    'DO $$',
    'BEGIN',
    '  IF (SELECT usesuper FROM pg_user WHERE usename = current_user) THEN',
    '    ALTER ROLE apiwatch_migrator NOSUPERUSER NOCREATEDB NOCREATEROLE;',
    '    ALTER ROLE apiwatch_app NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;',
    '    ALTER ROLE apiwatch_readonly NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;',
    '  END IF;',
    'END',
    '$$;',
    '',
    '-- Grant database & schema privileges dynamically for the current database',
    'DO $$',
    'DECLARE',
    '  db_name TEXT := current_database();',
    '  rec RECORD;',
    'BEGIN',
    "  EXECUTE format('GRANT ALL PRIVILEGES ON DATABASE %I TO apiwatch_migrator;', db_name);",
    "  EXECUTE format('GRANT CONNECT ON DATABASE %I TO apiwatch_app;', db_name);",
    "  EXECUTE format('GRANT CONNECT ON DATABASE %I TO apiwatch_readonly;', db_name);",
    '',
    '  -- Transfer ownership of schema objects to apiwatch_migrator when run by a superuser/owner',
    '  IF (SELECT usesuper FROM pg_user WHERE usename = current_user) THEN',
    '    ALTER SCHEMA public OWNER TO apiwatch_migrator;',
    "    FOR rec IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP",
    "      EXECUTE format('ALTER TABLE public.%I OWNER TO apiwatch_migrator;', rec.tablename);",
    '    END LOOP;',
    "    FOR rec IN SELECT sequence_name FROM information_schema.sequences WHERE sequence_schema = 'public' LOOP",
    "      EXECUTE format('ALTER SEQUENCE public.%I OWNER TO apiwatch_migrator;', rec.sequence_name);",
    '    END LOOP;',
    '  END IF;',
    'END',
    '$$;',
    '',
    '-- Minimal privileges: apiwatch_app has NO DDL (no CREATE on schema public)',
    'GRANT USAGE, CREATE ON SCHEMA public TO apiwatch_migrator;',
    'GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO apiwatch_migrator;',
    'GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO apiwatch_migrator;',
    '',
    'REVOKE CREATE ON SCHEMA public FROM PUBLIC;',
    'GRANT USAGE ON SCHEMA public TO apiwatch_app;',
    'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO apiwatch_app;',
    'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO apiwatch_app;',
    '',
    'GRANT USAGE ON SCHEMA public TO apiwatch_readonly;',
    'GRANT SELECT ON ALL TABLES IN SCHEMA public TO apiwatch_readonly;',
    'GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO apiwatch_readonly;',
    '',
    '-- Default privileges for future tables/sequences created by apiwatch_migrator or current role',
    'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO apiwatch_app;',
    'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO apiwatch_app;',
    'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO apiwatch_readonly;',
    'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO apiwatch_readonly;',
    'ALTER DEFAULT PRIVILEGES FOR ROLE apiwatch_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO apiwatch_app;',
    'ALTER DEFAULT PRIVILEGES FOR ROLE apiwatch_migrator IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO apiwatch_app;',
    'ALTER DEFAULT PRIVILEGES FOR ROLE apiwatch_migrator IN SCHEMA public GRANT SELECT ON TABLES TO apiwatch_readonly;',
    'ALTER DEFAULT PRIVILEGES FOR ROLE apiwatch_migrator IN SCHEMA public GRANT SELECT ON SEQUENCES TO apiwatch_readonly;',
    '',
    '-- ============================================================================',
    '-- 2. Tenant Context Helper Function',
    '-- ============================================================================',
    'CREATE OR REPLACE FUNCTION current_tenant_org_id() RETURNS text AS $$',
    'BEGIN',
    "  RETURN NULLIF(current_setting('app.org_id', true), '');",
    'END;',
    '$$ LANGUAGE plpgsql STABLE;',
    '',
    'GRANT EXECUTE ON FUNCTION current_tenant_org_id() TO apiwatch_app;',
    'GRANT EXECUTE ON FUNCTION current_tenant_org_id() TO apiwatch_readonly;',
    '',
    '-- ============================================================================',
    `-- 3. Enable & Force RLS on All ${tenantTables.length} Tenant Tables`,
    '-- ============================================================================',
    '',
  ];

  for (const { model, table } of tenantTables) {
    lines.push(`-- ${model} (${table})`);
    lines.push('DO $$');
    lines.push('BEGIN');
    lines.push(`  IF to_regclass('public."${table}"') IS NOT NULL THEN`);
    lines.push(`    ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`);
    lines.push(`    ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY;`);
    lines.push(`    DROP POLICY IF EXISTS tenant_isolation_policy ON "${table}";`);
    lines.push(`    CREATE POLICY tenant_isolation_policy ON "${table}"`);
    lines.push('      FOR ALL');
    lines.push(
      '      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())'
    );
    lines.push(
      '      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());'
    );
    lines.push('  END IF;');
    lines.push('END');
    lines.push('$$;');
    lines.push('');
  }

  lines.push('-- ============================================================================');
  lines.push('-- 4. Additional Performance Indexes');
  lines.push('-- ============================================================================');
  lines.push(
    'CREATE INDEX IF NOT EXISTS "idx_services_tags_gin" ON "services" USING GIN ("tags");'
  );
  lines.push('');

  return lines.join('\n');
}

function main() {
  const outputPath = process.argv[2] ? path.resolve(process.argv[2]) : defaultOutputPath;
  const schemaSource = fs.readFileSync(schemaPath, 'utf8');
  const sql = generateRlsMigrationSql(schemaSource);

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, sql, 'utf8');

  const { tenantTables, globalTables } = parseSchemaForRls(schemaSource);
  console.info(
    `Generated RLS migration at ${path.relative(process.cwd(), outputPath)} (${tenantTables.length} tenant tables, ${globalTables.length} global/exception tables).`
  );
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  main();
}
