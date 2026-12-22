import { execSync } from 'node:child_process';

const DOCUMENTED_ALLOWED_ADVISORY_URLS = new Set([
  // Documented in docs/security/dependency-audit.md (Zod v3 -> v4 is a major breaking change; bounded by 1MB body limit)
  'https://github.com/advisories/GHSA-mrhx-c7xc-m3w5',
]);

const DOCUMENTED_DEV_ONLY_DOCS_PACKAGES = new Set([
  // VitePress 1.x internally bundles vite@5.4.21 at docs build time only (not shipped in runtime images)
  'node_modules/vitepress/node_modules/vite',
]);

function parseAuditJson() {
  let raw = '';
  try {
    raw = execSync('npm audit --json', {
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
    });
  } catch (err) {
    // npm audit exits 1 when vulnerabilities are found; stdout still holds the JSON report
    raw = err.stdout || '';
    if (!raw.trim()) {
      throw err;
    }
  }
  return JSON.parse(raw);
}

function isAllowlistedVulnerability(vuln) {
  const nodes = Array.isArray(vuln.nodes) ? vuln.nodes : [];
  if (nodes.length > 0 && nodes.every((n) => DOCUMENTED_DEV_ONLY_DOCS_PACKAGES.has(n))) {
    return true;
  }

  const via = Array.isArray(vuln.via) ? vuln.via : [];
  if (via.length === 0) return false;

  return via.every((entry) => {
    if (typeof entry === 'string') {
      // Transitive dependency reference (e.g. '@asteasolutions/zod-to-openapi' via 'zod')
      return entry === 'zod';
    }
    return Boolean(entry?.url && DOCUMENTED_ALLOWED_ADVISORY_URLS.has(entry.url));
  });
}

function main() {
  const report = parseAuditJson();
  const vulnerabilities = Object.values(report.vulnerabilities || {});
  const highOrCritical = vulnerabilities.filter(
    (v) => v.severity === 'high' || v.severity === 'critical'
  );

  const unmitigated = [];
  const allowlisted = [];

  for (const vuln of highOrCritical) {
    if (isAllowlistedVulnerability(vuln)) {
      allowlisted.push(vuln);
    } else {
      unmitigated.push(vuln);
    }
  }

  console.info(
    `[audit:check] High/Critical findings: ${highOrCritical.length} total, ${allowlisted.length} documented/mitigated, ${unmitigated.length} unmitigated.`
  );
  for (const v of allowlisted) {
    console.info(`  [allowlisted] ${v.name} (${v.severity}) -> ${v.range}`);
  }

  if (unmitigated.length > 0) {
    console.error('[audit:check] FAILED: Unmitigated high/critical vulnerabilities detected:');
    for (const v of unmitigated) {
      console.error(
        `  - ${v.name} (${v.severity}): ${v.range} [nodes: ${(v.nodes || []).join(', ')}]`
      );
    }
    process.exit(1);
  }

  console.info('[audit:check] PASSED: No unmitigated high or critical vulnerabilities.');
}

main();
