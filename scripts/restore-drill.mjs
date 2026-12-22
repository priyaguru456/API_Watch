import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { AuditChainVerifier } from '../apps/worker/src/security/audit-chain-verifier.js';
import { decryptBuffer, deriveBackupKey, sha256Hex } from './backup-db.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const monorepoRoot = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(monorepoRoot, '.env') });

function runPsql(
  adminUrl,
  targetDb,
  sqlInput,
  dockerContainer = process.env.POSTGRES_CONTAINER || 'apiwatch-postgres'
) {
  const parsed = new URL(adminUrl);
  const user = decodeURIComponent(parsed.username || 'postgres');
  const password = decodeURIComponent(parsed.password || '');

  try {
    const targetUrl = new URL(adminUrl);
    targetUrl.pathname = `/${targetDb}`;
    return execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', targetUrl.toString()], {
      input: sqlInput,
      maxBuffer: 256 * 1024 * 1024,
    }).toString('utf8');
  } catch (localErr) {
    if (localErr.code !== 'ENOENT') throw localErr;
    return execFileSync(
      'docker',
      [
        'exec',
        '-i',
        '-e',
        `PGPASSWORD=${password}`,
        dockerContainer,
        'psql',
        '-U',
        user,
        '-v',
        'ON_ERROR_STOP=1',
        '-d',
        targetDb,
      ],
      {
        input: sqlInput,
        maxBuffer: 256 * 1024 * 1024,
      }
    ).toString('utf8');
  }
}

/**
 * Restores the latest encrypted backup from `backups/manifest.json` into a scratch database,
 * runs sanity queries and the AuditChainVerifier, and returns the measured recovery time.
 */
export async function runRestoreDrill({
  databaseUrl = process.env.DATABASE_URL,
  backupDir = path.join(monorepoRoot, 'backups'),
  encryptionKey = process.env.BACKUP_ENCRYPTION_KEY || process.env.ENCRYPTION_KEY,
  scratchDbName = process.env.RESTORE_SCRATCH_DB || 'apiwatch_restore_drill_test',
  keepScratchDb = process.argv.includes('--keep'),
} = {}) {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run restore drill');
  }
  if (!/_(dev|test|audit)$/.test(scratchDbName)) {
    throw new Error(`Scratch database "${scratchDbName}" must end with _dev, _test, or _audit`);
  }

  const startedAt = performance.now();
  const manifestPath = path.join(backupDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Backup manifest not found at ${manifestPath}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const latest = manifest.backups?.[0];
  if (!latest) {
    throw new Error('No backups recorded in manifest.json');
  }

  const encryptedPath = path.join(backupDir, latest.filename);
  const encryptedBuf = fs.readFileSync(encryptedPath);
  const actualSha = sha256Hex(encryptedBuf);
  if (actualSha !== latest.sha256) {
    throw new Error(
      `Checksum mismatch for ${latest.filename}: expected ${latest.sha256}, got ${actualSha}`
    );
  }

  const key = deriveBackupKey(encryptionKey);
  const gzipped = decryptBuffer(encryptedBuf, key);
  const sqlBuffer = zlib.gunzipSync(gzipped);
  if (latest.plaintextSha256 && sha256Hex(sqlBuffer) !== latest.plaintextSha256) {
    throw new Error(`Plaintext checksum mismatch after decrypting ${latest.filename}`);
  }

  // Recreate scratch database
  runPsql(
    databaseUrl,
    'postgres',
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${scratchDbName}' AND pid <> pg_backend_pid();\nDROP DATABASE IF EXISTS "${scratchDbName}";\nCREATE DATABASE "${scratchDbName}";\n`
  );

  // Restore SQL dump into scratch database
  runPsql(databaseUrl, scratchDbName, sqlBuffer);

  // Connect Prisma to scratch database and run sanity queries + AuditChainVerifier
  const scratchUrl = new URL(databaseUrl);
  scratchUrl.pathname = `/${scratchDbName}`;
  const scratchPrisma = new PrismaClient({
    datasources: { db: { url: scratchUrl.toString() } },
  });

  try {
    const [orgCount, serviceCount, auditCount, checkCount] = await Promise.all([
      scratchPrisma.organization.count(),
      scratchPrisma.service.count(),
      scratchPrisma.auditLog.count(),
      scratchPrisma.checkResult.count(),
    ]);

    const verifier = new AuditChainVerifier({ db: scratchPrisma });
    const auditVerification = await verifier.verifyAll();

    if (!auditVerification.allValid) {
      throw new Error(
        `Audit chain verification failed on restored database (${auditVerification.failedCount} org(s) invalid)`
      );
    }

    const rtoMs = Math.round(performance.now() - startedAt);
    return {
      ok: true,
      backupFile: latest.filename,
      scratchDbName,
      rtoMs,
      rtoSeconds: Number((rtoMs / 1000).toFixed(2)),
      sanityCounts: {
        organizations: orgCount,
        services: serviceCount,
        auditLogs: auditCount,
        checkResults: checkCount,
      },
      auditVerification: {
        checkedOrganizations: auditVerification.checkedOrganizations,
        failedCount: auditVerification.failedCount,
        allValid: auditVerification.allValid,
      },
    };
  } finally {
    await scratchPrisma.$disconnect().catch(() => {});
    if (!keepScratchDb) {
      try {
        runPsql(
          databaseUrl,
          'postgres',
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${scratchDbName}' AND pid <> pg_backend_pid();\nDROP DATABASE IF EXISTS "${scratchDbName}";\n`
        );
      } catch {
        // Best-effort cleanup
      }
    }
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  runRestoreDrill()
    .then((result) => {
      console.info(JSON.stringify(result, null, 2));
      return result;
    })
    .catch((err) => {
      console.error('Restore drill failed:', err);
      process.exit(1);
    });
}
