import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const ROOTS = ['apps', 'packages'];
const EXCLUDED_APPS = new Set(['web']); // Vite/JSX browser app; checked via ESLint & Vite build
const VALID_EXTENSIONS = new Set(['.js', '.mjs']);

function collectModules(dir, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (
        entry.name === 'node_modules' ||
        entry.name === '__tests__' ||
        entry.name === 'generated' ||
        entry.name === 'dist'
      ) {
        continue;
      }
      collectModules(fullPath, results);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name);
      if (
        VALID_EXTENSIONS.has(ext) &&
        !entry.name.endsWith('.test.js') &&
        !entry.name.endsWith('.spec.js') &&
        !entry.name.endsWith('.test.mjs') &&
        !entry.name.endsWith('.spec.mjs')
      ) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

async function main() {
  // Ensure test defaults so modules that read env at import time don't fail on missing .env in CI
  process.env.NODE_ENV = process.env.NODE_ENV || 'test';
  process.env.DATABASE_URL =
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgrespassword@localhost:5432/apiwatch_test';
  process.env.REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6380';

  const files = [];
  for (const root of ROOTS) {
    const rootPath = path.join(rootDir, root);
    if (!fs.existsSync(rootPath)) continue;
    for (const entry of fs.readdirSync(rootPath, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (root === 'apps' && EXCLUDED_APPS.has(entry.name)) continue;
      const srcDir = path.join(rootPath, entry.name, 'src');
      collectModules(srcDir, files);
    }
  }

  files.sort();
  const failures = [];

  for (const file of files) {
    const rel = path.relative(rootDir, file);
    try {
      await import(pathToFileURL(file).href);
    } catch (err) {
      failures.push({ file: rel, err });
    }
  }

  if (failures.length > 0) {
    console.error(
      `\n[check-imports] FAILED: ${failures.length} of ${files.length} module(s) failed to import:\n`
    );
    for (const { file, err } of failures) {
      console.error(`  ✗ ${file}`);
      console.error(`    ${err?.stack || err?.message || err}\n`);
    }
    process.exit(1);
  }

  console.info(`[check-imports] OK: dynamically imported ${files.length} modules with 0 errors.`);
  process.exit(0);
}

main();
