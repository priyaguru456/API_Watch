# Zero-Downtime Database Migrations (Expand-and-Contract)

APIWatch runs migrations as a dedicated one-shot job (`migrate` in `docker-compose.prod.yml`) using the `apiwatch_migrator` role over a **direct** PostgreSQL connection (`DIRECT_URL`, bypassing PgBouncer), while application containers (`api`, `worker`, `scheduler`, `ingest`, `status`) connect as `apiwatch_app` through PgBouncer in **transaction** mode (`?pgbouncer=true`).

Because old application containers may still be serving traffic while a migration runs—and during rolling deploys—every schema change must remain backwards-compatible with both `N-1` and `N` application versions.

## The Expand-and-Contract Pattern

### Phase 1 — Expand (Backwards-Compatible Schema Addition)

1. **Add, never rename or drop in place**:
   - Add new columns as `NULL`able or with a lightweight `DEFAULT` (PostgreSQL 11+ adds non-volatile defaults without a full table rewrite).
   - Add new tables, enums, or indexes (`CREATE INDEX CONCURRENTLY` outside a transaction block when indexing large hot tables).
2. **Deploy the migration** before or alongside the new application code that begins writing to both old and new columns (dual-write) while reading with fallback.
3. **Backfill in small batches**:
   - Never `UPDATE` millions of rows in a single transaction; batch by primary key/timestamp (`LIMIT 1000`) with brief pauses so autovacuum and replication keep up.

### Phase 2 — Transition (Switch Reads & Stop Old Writes)

1. Once backfill is complete and verified, deploy the application version that reads exclusively from the new column/table and stops writing to the legacy one.
2. Add `NOT NULL` or `CHECK` constraints using PostgreSQL's `NOT VALID` + `VALIDATE CONSTRAINT` two-step pattern to avoid holding an `ACCESS EXCLUSIVE` lock during table scans:
   ```sql
   ALTER TABLE services ADD CONSTRAINT chk_services_new_col CHECK (new_col IS NOT NULL) NOT VALID;
   ALTER TABLE services VALIDATE CONSTRAINT chk_services_new_col;
   ```

### Phase 3 — Contract (Cleanup)

1. Only after the old `N-1` application containers are completely retired (and you no longer need instant rollback to `N-1`), create a follow-up migration to drop the legacy column, table, or trigger.

## Operational Rules for APIWatch

- **Always use `DIRECT_URL` / `MIGRATOR_DATABASE_URL`** for `prisma migrate deploy` (never route DDL or advisory locks through PgBouncer in transaction mode).
- **Set `lock_timeout` and `statement_timeout`** on manual/hotfix DDL so a blocked migration fails fast instead of queuing all application queries behind an `ACCESS EXCLUSIVE` lock.
- **Partitioned tables (`check_results`, `logs`, `spans`)**: Ensure new columns or indexes are compatible with declarative partitioning (see `docs/database-migrations.md`).
- **RLS policies**: Any new tenant-scoped table with `organizationId` must have `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` applied (run `npm run db:rls:generate` and verify with `npm run db:drift`).
