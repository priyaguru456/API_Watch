import { describe, it, expect } from 'vitest';
import { encryptSecret, decryptSecret, maskSecret, generateVaultKey } from '../vault.js';

describe('packages/vault: vault.js mutant-killing tests', () => {
  it('generateVaultKey produces a 64-char hex string and encryptSecret/decryptSecret round-trip', () => {
    const key = generateVaultKey();
    expect(key).toMatch(/^[0-9a-f]{64}$/);

    const encrypted = encryptSecret('super-secret-api-key', key);
    expect(encrypted.startsWith('v1:')).toBe(true);
    expect(encrypted.split(':')).toHaveLength(4);
    expect(decryptSecret(encrypted, key)).toBe('super-secret-api-key');

    // Legacy 3-part format (without v1: prefix) also decrypts cleanly
    const legacy = encrypted.slice(3);
    expect(decryptSecret(legacy, key)).toBe('super-secret-api-key');
  });

  it('rejects invalid plaintexts, keys, tampered ciphertexts, and malformed payloads', () => {
    const key = generateVaultKey();
    expect(() => encryptSecret(null, key)).toThrow(TypeError);
    expect(() => encryptSecret(undefined, key)).toThrow(TypeError);
    expect(() => encryptSecret(123, key)).toThrow(TypeError);
    expect(() => encryptSecret('abc', 'short-key')).toThrow(/64-character hex/);

    expect(() => decryptSecret('', key)).toThrow(TypeError);
    expect(() => decryptSecret(null, key)).toThrow(TypeError);
    expect(() => decryptSecret('v2:aa:bb:cc', key)).toThrow(/Invalid ciphertext format/);
    expect(() => decryptSecret('only-two:parts', key)).toThrow(/Invalid ciphertext format/);

    const encrypted = encryptSecret('hello', key);
    const parts = encrypted.split(':');
    const tampered = `${parts[0]}:${parts[1]}:${parts[2]}:${'ff'.repeat(parts[3].length / 2)}`;
    expect(() => decryptSecret(tampered, key)).toThrow();
  });

  it('maskSecret masks short/invalid strings and truncates long strings', () => {
    expect(maskSecret('')).toBe('******');
    expect(maskSecret(null)).toBe('******');
    expect(maskSecret(123)).toBe('******');
    expect(maskSecret('12345678')).toBe('******');
    expect(maskSecret('123456789')).toBe('1234...6789');
  });
});
