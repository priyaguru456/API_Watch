import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_MAX_OBJECT_BYTES = 25 * 1024 * 1024; // 25 MB

function getSigningSecret() {
  const configured = process.env.ARTIFACT_SIGNING_SECRET || process.env.JWT_SECRET;
  if (configured) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('ARTIFACT_SIGNING_SECRET must be set in production');
  }
  return 'apiwatch-dev-artifact-signing-secret';
}

/**
 * Sanitizes an object key to prevent directory traversal or absolute path escapes.
 * @param {string} key
 * @returns {string}
 */
export function sanitizeObjectKey(key) {
  if (!key || typeof key !== 'string') {
    throw new Error('Object key must be a non-empty string');
  }
  if (key.includes('\0')) {
    throw new Error('Object key contains null byte');
  }
  const normalized = path.posix.normalize(key.replace(/\\/g, '/')).replace(/^\/+/, '');
  if (
    !normalized ||
    normalized === '.' ||
    normalized.startsWith('..') ||
    normalized.includes('/../')
  ) {
    throw new Error(`Invalid object key: ${key}`);
  }
  return normalized;
}

/**
 * LocalDiskObjectStore: Local filesystem implementation of an ObjectStore interface
 * (putObject, getObject, deleteObject, headObject, signDownloadUrl, verifyDownloadSignature).
 */
export class LocalDiskObjectStore {
  /**
   * @param {object} [options]
   * @param {string} [options.rootDir]
   * @param {number} [options.maxObjectBytes]
   * @param {string} [options.signingSecret]
   */
  constructor(options = {}) {
    this.rootDir = path.resolve(
      options.rootDir ||
        process.env.BROWSER_ARTIFACT_DIR ||
        path.join(process.cwd(), 'artifacts', 'browser')
    );
    this.maxObjectBytes = options.maxObjectBytes ?? DEFAULT_MAX_OBJECT_BYTES;
    this.signingSecret = options.signingSecret || null;
  }

  _resolvePath(key) {
    const safeKey = sanitizeObjectKey(key);
    const fullPath = path.resolve(this.rootDir, safeKey);
    if (!fullPath.startsWith(this.rootDir + path.sep) && fullPath !== this.rootDir) {
      throw new Error(`Path traversal rejected for key: ${key}`);
    }
    return { safeKey, fullPath };
  }

  /**
   * Stores a Buffer or string under `key`, enforcing size caps.
   * @param {string} key
   * @param {Buffer|string} data
   * @param {{ maxBytes?: number }} [options]
   * @returns {Promise<{ key: string, sizeBytes: number, sha256: string }>}
   */
  async putObject(key, data, options = {}) {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
    const maxBytes = options.maxBytes ?? this.maxObjectBytes;
    if (buf.length > maxBytes) {
      throw new Error(
        `Artifact size ${buf.length} bytes exceeds maximum allowed ${maxBytes} bytes`
      );
    }

    const { safeKey, fullPath } = this._resolvePath(key);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, buf);

    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    return {
      key: safeKey,
      sizeBytes: buf.length,
      sha256,
    };
  }

  /**
   * Reads an object as a Buffer. Returns null if not found.
   * @param {string} key
   * @returns {Promise<Buffer|null>}
   */
  async getObject(key) {
    const { fullPath } = this._resolvePath(key);
    try {
      return await fs.readFile(fullPath);
    } catch (err) {
      if (err?.code === 'ENOENT') return null;
      throw err;
    }
  }

  /**
   * Checks object existence and size.
   * @param {string} key
   * @returns {Promise<{ exists: boolean, sizeBytes: number }>}
   */
  async headObject(key) {
    const { fullPath } = this._resolvePath(key);
    try {
      const stat = await fs.stat(fullPath);
      return { exists: stat.isFile(), sizeBytes: stat.size };
    } catch (err) {
      if (err?.code === 'ENOENT') return { exists: false, sizeBytes: 0 };
      throw err;
    }
  }

  /**
   * Deletes an object if it exists.
   * @param {string} key
   * @returns {Promise<boolean>}
   */
  async deleteObject(key) {
    const { fullPath } = this._resolvePath(key);
    try {
      await fs.unlink(fullPath);
      return true;
    } catch (err) {
      if (err?.code === 'ENOENT') return false;
      throw err;
    }
  }

  /**
   * Generates a signed download URL path for an artifact.
   * Note: Download endpoints MUST still enforce authentication and organization membership.
   *
   * @param {object} params
   * @param {string} params.artifactId
   * @param {string} params.organizationId
   * @param {number} [params.expiresInSeconds=300]
   * @param {string} [params.basePath='/api/v1/browser-monitors/artifacts']
   * @returns {{ url: string, expiresAt: number, signature: string }}
   */
  signDownloadUrl({
    artifactId,
    organizationId,
    expiresInSeconds = 300,
    basePath = '/api/v1/browser-monitors/artifacts',
  }) {
    const secret = this.signingSecret || getSigningSecret();
    const expiresAt = Math.floor(Date.now() / 1000) + Math.max(10, Number(expiresInSeconds) || 300);
    const payload = `${artifactId}:${organizationId}:${expiresAt}`;
    const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    const url = `${basePath}/${encodeURIComponent(artifactId)}/download?expires=${expiresAt}&sig=${signature}`;
    return { url, expiresAt, signature };
  }

  /**
   * Verifies a signed download URL's expiration and HMAC signature.
   * @param {object} params
   * @param {string} params.artifactId
   * @param {string} params.organizationId
   * @param {number|string} params.expiresAt
   * @param {string} params.signature
   * @returns {{ valid: boolean, reason?: string }}
   */
  verifyDownloadSignature({ artifactId, organizationId, expiresAt, signature }) {
    const expNum = Number(expiresAt);
    if (!Number.isFinite(expNum) || expNum <= 0) {
      return { valid: false, reason: 'Invalid expiration timestamp' };
    }
    if (Math.floor(Date.now() / 1000) > expNum) {
      return { valid: false, reason: 'Signed URL has expired' };
    }
    if (!signature || typeof signature !== 'string') {
      return { valid: false, reason: 'Missing signature' };
    }

    const secret = this.signingSecret || getSigningSecret();
    const payload = `${artifactId}:${organizationId}:${expNum}`;
    const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');

    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return { valid: false, reason: 'Invalid signature' };
    }

    return { valid: true };
  }
}
