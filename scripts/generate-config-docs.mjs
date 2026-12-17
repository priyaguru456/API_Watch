import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { baseEnvObject, ingestEnvObject, statusEnvObject } from '../packages/shared/src/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const monorepoRoot = path.resolve(__dirname, '..');
const outputPath = path.join(monorepoRoot, 'docs', 'configuration.md');

function unwrapZodType(schema) {
  let current = schema;
  let isOptional = false;
  let hasDefault = false;
  let defaultValue;
  let description = current.description || '';
  const constraints = [];

  while (current && current._def) {
    if (!description && current.description) {
      description = current.description;
    }
    const typeName = current._def.typeName;
    if (typeName === 'ZodOptional' || typeName === 'ZodNullable') {
      isOptional = true;
      current = current._def.innerType;
    } else if (typeName === 'ZodDefault') {
      hasDefault = true;
      defaultValue = current._def.defaultValue();
      current = current._def.innerType;
    } else if (typeName === 'ZodEffects') {
      current = current._def.schema;
    } else {
      break;
    }
  }

  let typeLabel = 'string';
  if (current?._def?.typeName === 'ZodEnum') {
    typeLabel = `enum(${current._def.values.map((v) => `\`${v}\``).join(' \\| ')})`;
  } else if (current?._def?.typeName === 'ZodUnion') {
    typeLabel = 'integer (port 0–65535)';
  } else if (current?._def?.typeName === 'ZodString') {
    for (const check of current._def.checks || []) {
      if (check.kind === 'min') constraints.push(`min length ${check.value}`);
      if (check.kind === 'length') constraints.push(`exact length ${check.value}`);
      if (check.kind === 'regex') constraints.push(`regex \`${check.regex.source}\``);
    }
  }

  return {
    typeLabel,
    required: !isOptional && !hasDefault,
    defaultValue: hasDefault ? String(defaultValue) : '—',
    constraints: constraints.join('; ') || '—',
    description: description || '—',
  };
}

function getServiceApplicability(key, ingestShape, statusShape) {
  const services = ['api', 'worker', 'scheduler'];
  if (ingestShape[key]) services.push('ingest');
  if (statusShape[key]) services.push('status');
  return services.join(', ');
}

export function generateConfigDocs() {
  const baseShape = baseEnvObject.shape;
  const ingestShape = ingestEnvObject.shape;
  const statusShape = statusEnvObject.shape;

  const lines = [
    '# Configuration Reference',
    '',
    '> **Auto-generated** from the Zod environment schemas in `packages/shared/src/env.js`.',
    '> Do not edit manually — regenerate with `node scripts/generate-config-docs.mjs`.',
    '',
    '## Runtime & Secret Hardening Rules',
    '',
    '- Every service (`api`, `worker`, `scheduler`, `ingest`, `status`) validates its environment at startup via `validateEnvOrExit()` and exits with code `1` on failure.',
    '- **Docker Secrets (`*_FILE`)**: Any variable supports a `<KEY>_FILE` companion (for example `JWT_SECRET_FILE=/run/secrets/jwt_secret`). When `<KEY>` is unset, the value is read from the file and trimmed.',
    '- **Production / Staging Guardrails**:',
    '  - `JWT_SECRET` and `ENCRYPTION_KEY` must not use development defaults, placeholders (`changeme`, `placeholder`, `dev_super_secret`, `default_secret`), or low-entropy strings (< 8 unique characters) when `NODE_ENV` is `production` or `staging`.',
    '  - `CORS_ORIGIN`, `DATABASE_URL`, and `DIRECT_URL` must not use development defaults (`http://localhost:5173`, `postgres:postgrespassword@`) when `NODE_ENV` is `production`.',
    '',
    '## Environment Variables',
    '',
    '| Variable | Type | Required | Default | Constraints | Services | Description |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];

  for (const [key, fieldSchema] of Object.entries(baseShape)) {
    const meta = unwrapZodType(fieldSchema);
    const requiredText = meta.required ? 'Yes' : 'No';
    const defaultText = meta.defaultValue === '—' ? '—' : `\`${meta.defaultValue}\``;
    const services = getServiceApplicability(key, ingestShape, statusShape);
    const notes = [];
    if (key === 'REDIS_URL') {
      notes.push('Optional in `ingest` and `status`.');
    }
    const desc = [meta.description, ...notes].join(' ');
    lines.push(
      `| \`${key}\` | ${meta.typeLabel} | ${requiredText} | ${defaultText} | ${meta.constraints} | ${services} | ${desc} |`
    );
  }

  lines.push(
    '',
    '## Frontend Build-Time Variables (`apps/web`)',
    '',
    '| Variable | Type | Required | Default | Description |',
    '| --- | --- | --- | --- | --- |',
    '| `VITE_API_BASE_URL` | string | No | `/api/v1` (in prod proxy) | Base URL for API requests baked into the Vite static bundle at build time. |',
    ''
  );

  return lines.join('\n');
}

const content = generateConfigDocs();
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, content, 'utf8');
console.log(`Generated ${path.relative(monorepoRoot, outputPath)}`);
