import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export * from './schema.js';
export * from './yaml-parser.js';
export * from './secrets.js';
export * from './hash.js';
export * from './spec-extractor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Loads the published JSON Schema for `apiwatch.yml`.
 * @returns {object}
 */
export function getApiwatchJsonSchema() {
  const schemaPath = path.join(__dirname, 'apiwatch.schema.json');
  return JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
}
