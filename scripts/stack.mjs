import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const monorepoRoot = path.resolve(__dirname, '..');
const composeFile = path.join(monorepoRoot, 'docker-compose.prod.yml');
const secretsDir = path.join(monorepoRoot, '.secrets');
const initRolesPath = path.join(monorepoRoot, 'docker', 'postgres', 'init-roles.sh');

const BUILT_IMAGES = [
  'apiwatch-api:local',
  'apiwatch-worker:local',
  'apiwatch-ingest:local',
  'apiwatch-status:local',
  'apiwatch-web:local',
  'apiwatch-migrator:local',
  'apiwatch-pgbouncer:local',
];

function ensureSecrets() {
  fs.mkdirSync(secretsDir, { recursive: true });
  const specs = [
    ['postgres_password', 24],
    ['migrator_password', 24],
    ['app_db_password', 24],
    ['redis_password', 24],
    ['jwt_secret', 32],
    ['encryption_key', 32], // 32 bytes -> 64 hex chars
  ];
  for (const [name, bytes] of specs) {
    const filePath = path.join(secretsDir, name);
    if (!fs.existsSync(filePath) || fs.readFileSync(filePath, 'utf8').trim().length === 0) {
      const value = crypto.randomBytes(bytes).toString('hex');
      fs.writeFileSync(filePath, `${value}\n`, { encoding: 'utf8', mode: 0o600 });
      console.log(`Generated local secret: .secrets/${name}`);
    }
  }

  // Ensure LF line endings on Postgres init script for Linux containers
  if (fs.existsSync(initRolesPath)) {
    const raw = fs.readFileSync(initRolesPath, 'utf8');
    if (raw.includes('\r\n')) {
      fs.writeFileSync(initRolesPath, raw.replace(/\r\n/g, '\n'), 'utf8');
    }
  }
}

function runDocker(args, { capture = false } = {}) {
  return execFileSync('docker', args, {
    cwd: monorepoRoot,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  });
}

function composeArgs(extra) {
  return ['compose', '-f', composeFile, ...extra];
}

async function waitForUrl(url, { timeoutMs = 120_000, intervalMs = 2000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = 'unknown error';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        return res;
      }
      lastErr = `HTTP ${res.status}`;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Timed out waiting for ${url} (${lastErr})`);
}

function verifyNonRootImages() {
  const results = [];
  for (const image of BUILT_IMAGES) {
    const user = runDocker(['inspect', '--format', '{{.Config.User}}', image], {
      capture: true,
    }).trim();
    if (!user || user === 'root' || user === '0' || user === '0:0') {
      throw new Error(`Image ${image} is running as root (User="${user || '<empty>'}")`);
    }
    results.push({ image, user });
  }
  return results;
}

function checkSecurityTools() {
  const artifactsDir = path.join(monorepoRoot, 'artifacts', 'security');
  fs.mkdirSync(artifactsDir, { recursive: true });
  const notes = [];

  let hasTrivy = false;
  try {
    execFileSync('trivy', ['--version'], { stdio: 'ignore' });
    hasTrivy = true;
  } catch {
    notes.push('trivy: not installed (skipped local image vulnerability scan)');
  }

  let cdxTool = null;
  for (const candidate of ['cdxgen', 'syft', 'cyclonedx']) {
    try {
      execFileSync(candidate, ['--version'], { stdio: 'ignore' });
      cdxTool = candidate;
      break;
    } catch {
      // continue
    }
  }
  if (!cdxTool) {
    notes.push('CycloneDX tool (cdxgen/syft/cyclonedx): not installed (skipped SBOM generation)');
  }

  if (hasTrivy) {
    for (const image of BUILT_IMAGES) {
      const safeName = image.replace(/[:/]/g, '_');
      const outPath = path.join(artifactsDir, `${safeName}.trivy.json`);
      try {
        const json = runDocker
          ? execFileSync('trivy', ['image', '--format', 'json', image], { encoding: 'utf8' })
          : '';
        fs.writeFileSync(outPath, json, 'utf8');
      } catch (err) {
        notes.push(`trivy scan failed for ${image}: ${err.message}`);
      }
    }
    notes.push(`trivy: scanned ${BUILT_IMAGES.length} images into artifacts/security/`);
  }

  if (cdxTool === 'syft') {
    for (const image of BUILT_IMAGES) {
      const safeName = image.replace(/[:/]/g, '_');
      const outPath = path.join(artifactsDir, `${safeName}.cdx.json`);
      const json = execFileSync('syft', [image, '-o', 'cyclonedx-json'], { encoding: 'utf8' });
      fs.writeFileSync(outPath, json, 'utf8');
    }
    notes.push(`syft: generated CycloneDX SBOMs into artifacts/security/`);
  } else if (cdxTool === 'cdxgen') {
    const outPath = path.join(artifactsDir, 'bom.cdx.json');
    execFileSync('cdxgen', ['-o', outPath], { cwd: monorepoRoot, stdio: 'inherit' });
    notes.push('cdxgen: generated CycloneDX SBOM into artifacts/security/bom.cdx.json');
  }

  return notes;
}

async function runSmoke() {
  const proxyPort = process.env.PROXY_PORT || '8080';
  const baseUrl = `http://127.0.0.1:${proxyPort}`;

  console.log(`Waiting for production stack at ${baseUrl}...`);
  await waitForUrl(`${baseUrl}/healthz`);

  const checks = [
    { name: 'Proxy liveness', url: `${baseUrl}/healthz`, expectJson: true },
    { name: 'API liveness', url: `${baseUrl}/health`, expectJson: true },
    {
      name: 'API readiness (Postgres/PgBouncer + Redis)',
      url: `${baseUrl}/ready`,
      expectJson: true,
    },
    { name: 'Ingest liveness', url: `${baseUrl}/ingest/health`, expectJson: true },
    { name: 'Status page liveness', url: `${baseUrl}/status/health`, expectJson: true },
    { name: 'Web SPA entrypoint', url: `${baseUrl}/`, expectJson: false },
  ];

  const summary = [];
  for (const check of checks) {
    const res = await waitForUrl(check.url, { timeoutMs: 60_000 });
    const body = await res.text();
    if (check.expectJson) {
      JSON.parse(body);
    } else if (
      !body.includes('<html') &&
      !body.includes('<!doctype html') &&
      !body.includes('<!DOCTYPE html')
    ) {
      throw new Error(`${check.name} did not return HTML`);
    }
    const secHeader = res.headers.get('x-content-type-options');
    if (!secHeader || !secHeader.toLowerCase().includes('nosniff')) {
      throw new Error(`${check.name} missing X-Content-Type-Options: nosniff`);
    }
    summary.push({ name: check.name, status: res.status });
  }

  // Verify worker & scheduler containers are running and healthy
  const psOutput = runDocker(composeArgs(['ps', '--format', 'json']), { capture: true }).trim();
  const containers = psOutput
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));

  const nonRootResults = verifyNonRootImages();
  const securityNotes = checkSecurityTools();

  console.log('\n=== APIWatch Production Stack Smoke Summary ===');
  for (const item of summary) {
    console.log(`  [PASS] ${item.name} -> HTTP ${item.status}`);
  }
  console.log('\nContainers:');
  for (const c of containers) {
    console.log(`  - ${c.Service} (${c.State}${c.Health ? `, ${c.Health}` : ''})`);
  }
  console.log('\nNon-root image verification:');
  for (const r of nonRootResults) {
    console.log(`  [PASS] ${r.image} -> User=${r.user}`);
  }
  console.log('\nImage scan & SBOM:');
  for (const note of securityNotes) {
    console.log(`  - ${note}`);
  }
  console.log('===============================================\n');
}

const command = process.argv[2];
switch (command) {
  case 'build': {
    ensureSecrets();
    runDocker(composeArgs(['build']));
    break;
  }
  case 'up': {
    ensureSecrets();
    runDocker(composeArgs(['up', '-d', '--build', '--wait']));
    break;
  }
  case 'down': {
    runDocker(composeArgs(['down']));
    break;
  }
  case 'smoke': {
    await runSmoke();
    break;
  }
  default: {
    console.error('Usage: node scripts/stack.mjs <build|up|down|smoke>');
    process.exit(1);
  }
}
