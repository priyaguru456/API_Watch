import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const SCAN_ROOTS = [
  'apps/api/src',
  'apps/worker/src',
  'apps/ingest/src',
  'apps/status/src',
  'packages/cli/src',
  'packages/db/src',
  'packages/evidence/src',
  'packages/shared/src',
  'packages/vault/src',
];

const IGNORE_PATTERNS = [
  /[\\/]__tests__[\\/]/,
  /\.test\.[cm]?js$/,
  /\.spec\.[cm]?js$/,
  /[\\/]generated[\\/]/,
  /[\\/]openapi[\\/]/,
];

const FORBIDDEN_PATTERNS = [
  {
    name: 'direct fetch()',
    regex: /(?<![a-zA-Z0-9_$.])fetch\s*\(/,
  },
  {
    name: 'forbidden HTTP/network package import',
    regex:
      /from\s+['"](?:axios|got|node-fetch|undici|node:https|https|node:net|net|node:dns(?:\/promises)?|dns|node:tls|tls)['"]/,
  },
  {
    name: 'direct http/https request or get',
    regex: /\b(?:http|https)\.(?:request|get)\s*\(/,
  },
  {
    name: 'direct net/dns/tls call',
    regex:
      /\b(?:net\.(?:connect|createConnection|Socket)|dns\.(?:lookup|resolve\w*)|tls\.connect)\b/,
  },
];

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      walk(full, files);
    } else if (/\.[cm]?js$/.test(entry.name)) {
      if (!IGNORE_PATTERNS.some((p) => p.test(full))) {
        files.push(full);
      }
    }
  }
  return files;
}

function stripComments(code) {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

const violations = [];
for (const relRoot of SCAN_ROOTS) {
  const absRoot = path.join(rootDir, relRoot);
  for (const file of walk(absRoot)) {
    const raw = fs.readFileSync(file, 'utf8');
    const lines = stripComments(raw).split(/\r?\n/);
    lines.forEach((line, idx) => {
      for (const rule of FORBIDDEN_PATTERNS) {
        if (rule.regex.test(line)) {
          violations.push({
            file: path.relative(rootDir, file),
            line: idx + 1,
            rule: rule.name,
            snippet: line.trim().slice(0, 120),
          });
        }
      }
    });
  }
}

if (violations.length > 0) {
  console.error(
    'SSRF Enforcement Check FAILED. Direct outbound HTTP/net/dns/tls found outside @apiwatch/ssrf-guard:'
  );
  for (const v of violations) {
    console.error(`  - ${v.file}:${v.line} [${v.rule}] ${v.snippet}`);
  }
  process.exit(1);
}

console.info(
  'SSRF Enforcement Check PASSED: 0 direct outbound HTTP/net/dns/tls violations outside @apiwatch/ssrf-guard.'
);
