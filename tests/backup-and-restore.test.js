import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, it, expect } from 'vitest';
import {
  decryptBuffer,
  deriveBackupKey,
  runBackup,
  sha256Hex,
} from '../scripts/backup-db.mjs';

describe('Encrypted Database Backup Script', () => {
  it('encrypts pg_dump output with AES-256-GCM, records SHA-256 manifest, and enforces retention', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apiwatch-backup-test-'));
    const rawKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const sampleSql = '-- PostgreSQL dump\nCREATE TABLE test_t (id int);\n';

    try {
      const r1 = runBackup({
        databaseUrl: 'postgresql://postgres:postgres@localhost:5432/apiwatch_test',
        backupDir: tmpDir,
        encryptionKey: rawKey,
        retentionCount: 2,
        dumpFn: () => Buffer.from(sampleSql, 'utf8'),
      });
      const r2 = runBackup({
        databaseUrl: 'postgresql://postgres:postgres@localhost:5432/apiwatch_test',
        backupDir: tmpDir,
        encryptionKey: rawKey,
        retentionCount: 2,
        dumpFn: () => Buffer.from(sampleSql, 'utf8'),
      });
      const r3 = runBackup({
        databaseUrl: 'postgresql://postgres:postgres@localhost:5432/apiwatch_test',
        backupDir: tmpDir,
        encryptionKey: rawKey,
        retentionCount: 2,
        dumpFn: () => Buffer.from(sampleSql, 'utf8'),
      });

      expect(r3.prunedCount).toBe(1);
      const manifest = JSON.parse(fs.readFileSync(r3.manifestPath, 'utf8'));
      expect(manifest.backups).toHaveLength(2);
      expect(manifest.walArchivingNote).toContain('WAL archiving');
      expect(fs.existsSync(path.join(tmpDir, r1.entry.filename))).toBe(false);
      expect(fs.existsSync(path.join(tmpDir, r2.entry.filename))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, r3.entry.filename))).toBe(true);

      // Verify decryption + checksum
      const encryptedBuf = fs.readFileSync(path.join(tmpDir, r3.entry.filename));
      expect(sha256Hex(encryptedBuf)).toBe(r3.entry.sha256);
      const decrypted = zlib.gunzipSync(decryptBuffer(encryptedBuf, deriveBackupKey(rawKey)));
      expect(decrypted.toString('utf8')).toBe(sampleSql);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
