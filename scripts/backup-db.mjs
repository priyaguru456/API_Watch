import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const monorepoRoot = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(monorepoRoot, '.env') });

/**
 * Derives a 32-byte AES-256 key from a hex string or passphrase.
 * @param {string} rawKey
 * @returns {Buffer}
 */
export function deriveBackupKey(rawKey) {
  if (!rawKey || typeof rawKey !== 'string') {
    throw new Error('BACKUP_ENCRYPTION_KEY or ENCRYPTION_KEY must be set');
  }
  const trimmed = rawKey.trim();
  if (/^[0-9a-f]{64}$/i.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  return crypto.createHash('sha256').update(trimmed, 'utf8').digest();
}

/**
 * Encrypts a Buffer using AES-256-GCM: [12-byte IV][16-byte AuthTag][ciphertext].
 * @param {Buffer} plaintext
 * @param {Buffer} key
 * @returns {Buffer}
 */
export function encryptBuffer(plaintext, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]);
}

/**
 * Decrypts a Buffer produced by `encryptBuffer`.
 * @param {Buffer} payload
 * @param {Buffer} key
 * @returns {Buffer}
 */
export function decryptBuffer(payload, key) {
  if (payload.length < 28) {
    throw new Error('Encrypted backup payload is truncated or invalid');
  }
  const iv = payload.subarray(0, 12);
  const authTag = payload.subarray(12, 28);
  const ciphertext = payload.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function runPgDump(
  databaseUrl,
  dockerContainer = process.env.POSTGRES_CONTAINER || 'apiwatch-postgres'
) {
  const parsed = new URL(databaseUrl);
  const dbName = parsed.pathname.replace(/^\/+/, '');
  const user = decodeURIComponent(parsed.username || 'postgres');
  const password = decodeURIComponent(parsed.password || '');

  try {
    return execFileSync(
      'pg_dump',
      ['--no-owner', '--no-acl', '--clean', '--if-exists', databaseUrl],
      { maxBuffer: 256 * 1024 * 1024 }
    );
  } catch (localErr) {
    if (localErr.code !== 'ENOENT') throw localErr;
    // Fallback to pg_dump inside the local Docker Postgres container
    return execFileSync(
      'docker',
      [
        'exec',
        '-e',
        `PGPASSWORD=${password}`,
        dockerContainer,
        'pg_dump',
        '-U',
        user,
        '--no-owner',
        '--no-acl',
        '--clean',
        '--if-exists',
        dbName,
      ],
      { maxBuffer: 256 * 1024 * 1024 }
    );
  }
}

/**
 * Creates an encrypted pg_dump backup, updates manifest.json with SHA-256 checksums,
 * and enforces retention count.
 */
export function runBackup({
  databaseUrl = process.env.DATABASE_URL,
  backupDir = path.join(monorepoRoot, 'backups'),
  encryptionKey = process.env.BACKUP_ENCRYPTION_KEY || process.env.ENCRYPTION_KEY,
  retentionCount = parseInt(process.env.BACKUP_RETENTION_COUNT || '7', 10),
  dumpFn = runPgDump,
} = {}) {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run backup');
  }
  const key = deriveBackupKey(encryptionKey);
  fs.mkdirSync(backupDir, { recursive: true });

  const parsedUrl = new URL(databaseUrl);
  const databaseName = parsedUrl.pathname.replace(/^\/+/, '');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `apiwatch-${databaseName}-${timestamp}.sql.gz.enc`;
  const filePath = path.join(backupDir, filename);

  const sqlBuffer = dumpFn(databaseUrl);
  const plaintextSha256 = sha256Hex(sqlBuffer);
  const gzipped = zlib.gzipSync(sqlBuffer, { level: 6 });
  const encrypted = encryptBuffer(gzipped, key);
  const encryptedSha256 = sha256Hex(encrypted);

  fs.writeFileSync(filePath, encrypted);

  const manifestPath = path.join(backupDir, 'manifest.json');
  let manifest = {
    version: 1,
    walArchivingNote:
      'Point-in-time recovery (PITR) via PostgreSQL WAL archiving (archive_mode=on, pgBackRest/wal-g) is documented as the next production step.',
    backups: [],
  };
  if (fs.existsSync(manifestPath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (Array.isArray(existing.backups)) {
        manifest.backups = existing.backups;
      }
    } catch {
      // Recreate corrupted manifest cleanly
    }
  }

  const entry = {
    filename,
    databaseName,
    createdAt: new Date().toISOString(),
    sizeBytes: encrypted.length,
    plaintextBytes: sqlBuffer.length,
    algorithm: 'aes-256-gcm',
    compression: 'gzip',
    plaintextSha256,
    sha256: encryptedSha256,
  };

  manifest.backups.unshift(entry);

  // Enforce retention
  const keepCount = Math.max(1, retentionCount);
  const pruned = manifest.backups.slice(keepCount);
  manifest.backups = manifest.backups.slice(0, keepCount);

  for (const old of pruned) {
    const oldPath = path.join(backupDir, old.filename);
    if (fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
    }
  }

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

  return { entry, manifestPath, prunedCount: pruned.length };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const result = runBackup();
  console.info(JSON.stringify({ ok: true, ...result }, null, 2));
}
