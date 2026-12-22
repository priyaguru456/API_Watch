import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../apps/api/src/app.js';
import { extractExpressRoutes } from '../apps/api/src/utils/route-introspection.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const webSrcDir = path.join(rootDir, 'apps', 'web', 'src');
const openApiPath = path.join(rootDir, 'packages', 'client', 'openapi.json');

async function walkFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
      files.push(...(await walkFiles(fullPath)));
    } else if (entry.isFile() && /\.(js|jsx|ts|tsx)$/.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

function normalizeFrontendUrl(rawUrl) {
  let u = rawUrl.trim();
  // Strip baseURL / baseUrl / origin template prefixes
  u = u.replace(/^\$\{\s*(?:baseURL|baseUrl|API_BASE_URL|apiBase)\s*\}/, '');
  // Strip query string (including template query strings like ?${...})
  const qIdx = u.indexOf('?');
  if (qIdx !== -1) {
    u = u.slice(0, qIdx);
  }
  // Replace template interpolations ${...} with :param
  u = u.replace(/\$\{[^}]+\}/g, ':param');
  // Normalize slashes
  u = u.replace(/\/+/g, '/');
  if (!u.startsWith('/')) {
    u = `/${u}`;
  }
  if (u.length > 1 && u.endsWith('/')) {
    u = u.slice(0, -1);
  }
  // Map relative API paths to /api/v1 unless already prefixed
  if (u === '/health') {
    return '/health';
  }
  if (!u.startsWith('/api/v1')) {
    u = `/api/v1${u}`;
  }
  return u;
}

/**
 * Extracts all frontend API calls from apps/web/src.
 * @returns {Promise<Array<{ method: string, path: string, rawPath: string, file: string, line: number, source: string }>>}
 */
export async function extractFrontendApiCalls() {
  const files = await walkFiles(webSrcDir);
  const calls = [];

  for (const file of files) {
    const content = await fs.readFile(file, 'utf8');
    const relFile = path.relative(rootDir, file).replace(/\\/g, '/');

    // 1. apiClient.<method>(url, ...)
    const apiClientRegex = /\bapiClient\.(get|post|put|patch|delete)\s*\(\s*(['"`])([\s\S]*?)\2/g;
    for (const match of content.matchAll(apiClientRegex)) {
      const method = match[1].toUpperCase();
      const rawPath = match[3];
      const line = content.slice(0, match.index).split('\n').length;
      calls.push({
        method,
        path: normalizeFrontendUrl(rawPath),
        rawPath,
        file: relFile,
        line,
        source: 'apiClient',
      });
    }

    // 2. axios.<method>(`${baseURL}/auth/refresh`, ...)
    const axiosRegex = /\baxios\.(get|post|put|patch|delete)\s*\(\s*(['"`])([\s\S]*?)\2/g;
    for (const match of content.matchAll(axiosRegex)) {
      const method = match[1].toUpperCase();
      const rawPath = match[3];
      if (!rawPath.includes('baseURL') && !rawPath.includes('/api/v1')) continue;
      const line = content.slice(0, match.index).split('\n').length;
      calls.push({
        method,
        path: normalizeFrontendUrl(rawPath),
        rawPath,
        file: relFile,
        line,
        source: 'axios',
      });
    }

    // 3. fetch(`${baseURL}/...` or `/api/v1/...`, { method: '...' })
    const fetchRegex = /\bfetch\s*\(\s*(['"`])([\s\S]*?)\1(?:\s*,\s*\{([\s\S]*?)\})?/g;
    for (const match of content.matchAll(fetchRegex)) {
      const rawPath = match[2];
      if (!rawPath.includes('baseURL') && !rawPath.includes('/api/v1')) continue;
      const optsBlock = match[3] || '';
      const methodMatch = optsBlock.match(/method\s*:\s*['"]([A-Za-z]+)['"]/i);
      const method = methodMatch ? methodMatch[1].toUpperCase() : 'GET';
      const line = content.slice(0, match.index).split('\n').length;
      calls.push({
        method,
        path: normalizeFrontendUrl(rawPath),
        rawPath,
        file: relFile,
        line,
        source: 'fetch',
      });
    }

    // 4. EventSource(url) — handle both inline string/template and `useEventStream` / `LogsExplorerPage`
    const esRegex = /\bnew\s+EventSource\s*\(\s*(['"`])([\s\S]*?)\1/g;
    for (const match of content.matchAll(esRegex)) {
      const rawPath = match[2];
      if (!rawPath.includes('/api/v1') && !rawPath.includes('baseUrl')) continue;
      const line = content.slice(0, match.index).split('\n').length;
      calls.push({
        method: 'GET',
        path: normalizeFrontendUrl(rawPath),
        rawPath,
        file: relFile,
        line,
        source: 'EventSource',
      });
    }

    // Special case: useEventStream builds sseUrl = `${baseUrl}/events?...`
    if (relFile === 'apps/web/src/hooks/useEventStream.js') {
      const sseLineMatch = content.match(/const sseUrl\s*=\s*`([^`]+)`/);
      if (sseLineMatch) {
        const line = content.slice(0, sseLineMatch.index).split('\n').length;
        calls.push({
          method: 'GET',
          path: normalizeFrontendUrl(sseLineMatch[1]),
          rawPath: sseLineMatch[1],
          file: relFile,
          line,
          source: 'EventSource',
        });
      }
    }
  }

  return calls;
}

export function pathMatchesPattern(callPath, routePath) {
  const openApiNormalized = routePath.replace(/\{([^}]+)\}/g, ':$1');
  const aSegs = callPath.split('/').filter(Boolean);
  const bSegs = openApiNormalized.split('/').filter(Boolean);
  if (aSegs.length !== bSegs.length) return false;
  for (let i = 0; i < aSegs.length; i++) {
    const a = aSegs[i];
    const b = bSegs[i];
    if (a === b) continue;
    if (a.startsWith(':') || b.startsWith(':')) continue;
    return false;
  }
  return true;
}

export async function runParityCheck({ checkOpenApi = true } = {}) {
  const frontendCalls = await extractFrontendApiCalls();
  const app = createApp();
  const expressRoutes = extractExpressRoutes(app);

  let openApiOps = [];
  if (checkOpenApi) {
    try {
      const raw = await fs.readFile(openApiPath, 'utf8');
      const spec = JSON.parse(raw);
      for (const [p, methodsObj] of Object.entries(spec.paths || {})) {
        for (const m of Object.keys(methodsObj)) {
          if (['get', 'post', 'put', 'patch', 'delete', 'head', 'options'].includes(m)) {
            openApiOps.push({ method: m.toUpperCase(), path: p });
          }
        }
      }
    } catch (err) {
      return {
        ok: false,
        error: `Failed to read OpenAPI spec at ${openApiPath}: ${err.message}`,
        frontendCalls,
        expressRoutes,
        missingInExpress: [],
        missingInOpenApi: [],
        unusedBackendRoutes: [],
      };
    }
  }

  const missingInExpress = [];
  const missingInOpenApi = [];
  const usedExpressKeys = new Set();

  for (const call of frontendCalls) {
    const matchedExpress = expressRoutes.filter(
      (r) => r.method === call.method && pathMatchesPattern(call.path, r.path)
    );
    if (matchedExpress.length === 0) {
      missingInExpress.push(call);
    } else {
      for (const r of matchedExpress) {
        usedExpressKeys.add(`${r.method} ${r.path}`);
      }
    }

    if (checkOpenApi) {
      const matchedOpenApi = openApiOps.filter(
        (op) => op.method === call.method && pathMatchesPattern(call.path, op.path)
      );
      if (matchedOpenApi.length === 0) {
        missingInOpenApi.push(call);
      }
    }
  }

  // Canonicalize backend routes under /api/v1 and /v1 to report unused routes cleanly
  const unusedBackendRoutes = expressRoutes.filter((r) => {
    const key = `${r.method} ${r.path}`;
    return !usedExpressKeys.has(key);
  });

  const ok = missingInExpress.length === 0 && (!checkOpenApi || missingInOpenApi.length === 0);

  return {
    ok,
    frontendCalls,
    expressRoutes,
    openApiOps,
    missingInExpress,
    missingInOpenApi,
    unusedBackendRoutes,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const skipOpenApi = process.argv.includes('--skip-openapi');
  const result = await runParityCheck({ checkOpenApi: !skipOpenApi });

  console.info(`Frontend API calls discovered: ${result.frontendCalls.length}`);
  console.info(`Express routes discovered:     ${result.expressRoutes.length}`);
  if (!skipOpenApi) {
    console.info(`OpenAPI operations discovered: ${result.openApiOps.length}`);
  }

  if (result.error) {
    console.error(`ERROR: ${result.error}`);
    process.exit(1);
  }

  if (result.missingInExpress.length > 0) {
    console.error('\nFAIL: Frontend calls with NO matching Express route:');
    for (const c of result.missingInExpress) {
      console.error(`  - ${c.method} ${c.path} (${c.file}:${c.line})`);
    }
  }

  if (result.missingInOpenApi.length > 0) {
    console.error('\nFAIL: Frontend calls with NO matching OpenAPI operation:');
    for (const c of result.missingInOpenApi) {
      console.error(`  - ${c.method} ${c.path} (${c.file}:${c.line})`);
    }
  }

  const unusedApiV1 = result.unusedBackendRoutes.filter((r) => r.path.startsWith('/api/v1/'));
  console.info(
    `\nBackend /api/v1 routes not called by UI (${unusedApiV1.length} of ${
      result.expressRoutes.filter((r) => r.path.startsWith('/api/v1/')).length
    }):`
  );
  for (const r of unusedApiV1.slice(0, 40)) {
    console.info(`  - ${r.method} ${r.path}`);
  }
  if (unusedApiV1.length > 40) {
    console.info(`  ... and ${unusedApiV1.length - 40} more`);
  }

  if (!result.ok) {
    process.exit(1);
  }
  console.info(
    '\nPASS: 100% of frontend API calls match Express routes' +
      (skipOpenApi ? '.' : ' and OpenAPI spec.')
  );
  process.exit(0);
}
