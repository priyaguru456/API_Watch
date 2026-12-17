import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../apps/api/src/app.js';
import { extractExpressRoutes } from '../apps/api/src/utils/route-introspection.js';
import { extractFrontendApiCalls, pathMatchesPattern } from './check-api-parity.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const openApiPath = path.join(rootDir, 'packages', 'client', 'openapi.json');
const outputPath = path.join(rootDir, 'docs', 'integration-matrix.md');

function deriveUiAction(call, fileContent) {
  const lines = fileContent.split('\n');
  const lineText = lines[call.line - 1] || '';
  const prevLine = lines[call.line - 2] || '';
  const propMatch =
    lineText.match(/^\s*([a-zA-Z0-9_]+)\s*:\s*/) || prevLine.match(/^\s*([a-zA-Z0-9_]+)\s*:\s*/);
  const fileBase = path.basename(call.file).replace(/\.(api\.js|jsx|js)$/, '');
  if (propMatch) {
    return `${fileBase}.${propMatch[1]}`;
  }
  return `${fileBase} (${call.method} ${call.path})`;
}

async function main() {
  const calls = await extractFrontendApiCalls();
  const app = createApp();
  const expressRoutes = extractExpressRoutes(app);

  const specRaw = await fs.readFile(openApiPath, 'utf8');
  const spec = JSON.parse(specRaw);
  const openApiOps = [];
  for (const [p, methodsObj] of Object.entries(spec.paths || {})) {
    for (const m of Object.keys(methodsObj)) {
      if (['get', 'post', 'put', 'patch', 'delete', 'head', 'options'].includes(m)) {
        openApiOps.push({ method: m.toUpperCase(), path: p });
      }
    }
  }

  const fileCache = new Map();
  const verifiedDate = new Date().toISOString().slice(0, 10);
  const rows = [];
  let verifiedCount = 0;

  for (const call of calls) {
    const absFile = path.join(rootDir, call.file);
    if (!fileCache.has(absFile)) {
      fileCache.set(absFile, await fs.readFile(absFile, 'utf8'));
    }
    const uiAction = deriveUiAction(call, fileCache.get(absFile));

    const matchedExpress = expressRoutes.find(
      (r) => r.method === call.method && pathMatchesPattern(call.path, r.path)
    );
    const matchedOpenApi = openApiOps.find(
      (op) => op.method === call.method && pathMatchesPattern(call.path, op.path)
    );

    const isVerified = Boolean(matchedExpress && matchedOpenApi);
    if (isVerified) verifiedCount += 1;

    rows.push({
      uiAction,
      frontendCall: `${call.method} ${call.path}`,
      backendRoute: matchedExpress ? `${matchedExpress.method} ${matchedExpress.path}` : 'MISSING',
      schemaMatch: isVerified ? 'VERIFIED' : 'MISMATCH',
      lastVerifiedDate: verifiedDate,
    });
  }

  const lines = [
    '# APIWatch Frontend-Backend Integration Matrix',
    '',
    `Generated automatically by \`scripts/generate-integration-matrix.mjs\` on **${verifiedDate}**.`,
    '',
    `- **Total UI Actions:** ${rows.length}`,
    `- **Verified:** ${verifiedCount}/${rows.length}`,
    `- **OpenAPI Spec:** [packages/client/openapi.json](../packages/client/openapi.json)`,
    '',
    '| UI Action | Frontend Call | Backend Route | Schema Match | Last Verified Date |',
    '| --- | --- | --- | --- | --- |',
    ...rows.map(
      (r) =>
        `| \`${r.uiAction}\` | \`${r.frontendCall}\` | \`${r.backendRoute}\` | **${r.schemaMatch}** | ${r.lastVerifiedDate} |`
    ),
    '',
  ];

  await fs.writeFile(outputPath, lines.join('\n'), 'utf8');
  console.info(`Wrote ${outputPath} (${verifiedCount}/${rows.length} VERIFIED).`);
  if (verifiedCount !== rows.length) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
