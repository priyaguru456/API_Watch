import { describe, it, expect } from 'vitest';
import { loadEnv } from '../env.js';

describe('Environment Loader (@apiwatch/shared/env)', () => {
  const baseValidEnv = {
    NODE_ENV: 'test',
    PORT: '5000',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/apiwatch_test?schema=public',
    REDIS_URL: 'redis://localhost:6380',
    JWT_SECRET: 'super_secret_jwt_key_that_is_at_least_32_chars_long',
    ENCRYPTION_KEY: 'a9b8c7d6e5f4a3b2c1d0e9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9b8',
    CORS_ORIGIN: 'https://app.apiwatch.example',
  };

  it('successfully parses valid environment variables with defaults', () => {
    const parsed = loadEnv(baseValidEnv);
    expect(parsed.NODE_ENV).toBe('test');
    expect(parsed.PORT).toBe(5000);
    expect(parsed.HOST).toBe('0.0.0.0');
    expect(parsed.API_PREFIX).toBe('/api/v1');
    expect(parsed.DATABASE_URL).toBe(baseValidEnv.DATABASE_URL);
    expect(parsed.REDIS_URL).toBe(baseValidEnv.REDIS_URL);
    expect(parsed.REDIS_KEY_PREFIX).toBe('apiwatch:');
  });

  it('fails validation when DATABASE_URL is not a valid postgres connection URI', () => {
    expect(() =>
      loadEnv({
        ...baseValidEnv,
        DATABASE_URL: 'http://localhost:5432',
      })
    ).toThrow(/DATABASE_URL must be a valid PostgreSQL connection URI/);
  });

  it('fails validation when REDIS_URL is not a valid redis connection URI', () => {
    expect(() =>
      loadEnv({
        ...baseValidEnv,
        REDIS_URL: 'mongodb://localhost:27017',
      })
    ).toThrow(/REDIS_URL must be a valid Redis connection URI/);
  });

  it('fails validation when JWT_SECRET is less than 32 characters', () => {
    expect(() =>
      loadEnv({
        ...baseValidEnv,
        JWT_SECRET: 'too_short',
      })
    ).toThrow(/JWT_SECRET must be at least 32 characters/);
  });

  it('fails validation when ENCRYPTION_KEY is not a 64-character hex string', () => {
    expect(() =>
      loadEnv({
        ...baseValidEnv,
        ENCRYPTION_KEY: 'not-hex-or-length-64',
      })
    ).toThrow(/ENCRYPTION_KEY/);
  });

  it('refuses default or weak JWT_SECRET and ENCRYPTION_KEY outside development', () => {
    expect(() =>
      loadEnv({
        ...baseValidEnv,
        NODE_ENV: 'production',
        JWT_SECRET: 'apiwatch_dev_super_secret_jwt_key_at_least_32_characters_long',
      })
    ).toThrow(/must not use a weak or default value outside development/);

    expect(() =>
      loadEnv({
        ...baseValidEnv,
        NODE_ENV: 'production',
        ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      })
    ).toThrow(/must not use a weak or default value outside development/);

    expect(() =>
      loadEnv({
        ...baseValidEnv,
        NODE_ENV: 'production',
        JWT_SECRET: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      })
    ).toThrow(/must not use a weak or default value outside development/);

    // Development allows defaults
    const devEnv = loadEnv({
      NODE_ENV: 'development',
      DATABASE_URL: baseValidEnv.DATABASE_URL,
      REDIS_URL: baseValidEnv.REDIS_URL,
    });
    expect(devEnv.NODE_ENV).toBe('development');
  });

  it('refuses development CORS_ORIGIN and default DB credentials in production', () => {
    expect(() =>
      loadEnv({
        ...baseValidEnv,
        NODE_ENV: 'production',
        CORS_ORIGIN: 'http://localhost:5173',
      })
    ).toThrow(/CORS_ORIGIN must not use the development default in production/);

    expect(() =>
      loadEnv({
        ...baseValidEnv,
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://postgres:postgrespassword@postgres:5432/apiwatch',
      })
    ).toThrow(/DATABASE_URL must not use development default credentials in production/);
  });

  it('supports *_FILE secret resolution for Docker secrets', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apiwatch-env-test-'));
    const jwtPath = path.join(tmpDir, 'jwt_secret');
    fs.writeFileSync(jwtPath, 'file_backed_super_secret_jwt_key_32chars_min\n');

    try {
      const parsed = loadEnv({
        ...baseValidEnv,
        NODE_ENV: 'production',
        JWT_SECRET: '',
        JWT_SECRET_FILE: jwtPath,
      });
      expect(parsed.JWT_SECRET).toBe('file_backed_super_secret_jwt_key_32chars_min');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
