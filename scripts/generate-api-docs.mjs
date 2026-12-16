import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildOpenApiSpec } from '../apps/api/src/v1/openapi.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const outPath = path.join(rootDir, 'docs', 'api-reference.md');

const spec = buildOpenApiSpec();
const lines = [];

lines.push('# API Reference (OpenAPI 3.1)');
lines.push('');
lines.push(`**Title:** ${spec.info?.title || 'APIWatch Public API'}  `);
lines.push(`**Version:** \`${spec.info?.version || '1.0.0'}\`  `);
lines.push(`**OpenAPI:** \`${spec.openapi || '3.1.0'}\``);
lines.push('');
if (spec.info?.description) {
  lines.push(spec.info.description.trim());
  lines.push('');
}

lines.push('## Authentication');
lines.push('');
lines.push(
  'Authenticate requests using either a Bearer JWT (`Authorization: Bearer <token>`) or a scoped API key (`X-API-Key: ak_live_...`).'
);
lines.push('');

lines.push('## Endpoints');
lines.push('');

const paths = Object.entries(spec.paths || {}).sort(([a], [b]) => a.localeCompare(b));
for (const [routePath, methods] of paths) {
  lines.push(`### \`${routePath}\``);
  lines.push('');
  for (const [method, op] of Object.entries(methods)) {
    if (!['get', 'post', 'put', 'patch', 'delete'].includes(method.toLowerCase())) continue;
    const summary = op.summary || op.operationId || '';
    const scopes = Array.isArray(op['x-required-scopes'])
      ? op['x-required-scopes'].map((s) => `\`${s}\``).join(', ')
      : op.security
        ? 'Authenticated'
        : 'Public';
    lines.push(`- **${method.toUpperCase()}** — ${summary}`);
    if (op.description) {
      lines.push(`  ${op.description.trim()}`);
    }
    lines.push(`  - Auth / Scopes: ${scopes}`);
    if (Array.isArray(op.parameters) && op.parameters.length > 0) {
      const params = op.parameters.map((p) => `\`${p.name}\` (${p.in})`).join(', ');
      lines.push(`  - Parameters: ${params}`);
    }
  }
  lines.push('');
}

fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
console.info(`Generated ${outPath} with ${paths.length} OpenAPI paths.`);
