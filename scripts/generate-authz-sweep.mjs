import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMockPrisma } from '@apiwatch/db';
import { createApp } from '../apps/api/src/app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function extractMountPath(layer) {
  if (layer.regexp?.fast_slash) return '';
  if (layer.regexp?.fast_star) return '/*';
  if (!layer.regexp?.source) return '';

  const keys = Array.isArray(layer.keys) ? layer.keys : [];
  let keyIndex = 0;

  let src = layer.regexp.source;
  src = src.replace(/^\^/, '');
  src = src.replace(/\\\/\?\(\?=\\\/\|\$\)$/, '');
  src = src.replace(/\(\?=\\\/\|\$\)$/, '');
  src = src.replace(/\$$/, '');

  src = src.replace(/\(\?:\\\/\(\[\^\\\/\]\+\?\)\)/g, () => {
    const key = keys[keyIndex++];
    return key ? `/:${key.name}` : '/:param';
  });
  src = src.replace(/\(\?:\(\[\^\\\/\]\+\?\)\)/g, () => {
    const key = keys[keyIndex++];
    return key ? `:${key.name}` : ':param';
  });
  src = src.replace(/\(\[\^\\\/\]\+\?\)/g, () => {
    const key = keys[keyIndex++];
    return key ? `:${key.name}` : ':param';
  });

  return src.replace(/\\\//g, '/');
}

function normalizePath(p) {
  const cleaned = p.replace(/\/+/g, '/');
  if (cleaned.length > 1 && cleaned.endsWith('/')) {
    return cleaned.slice(0, -1);
  }
  return cleaned || '/';
}

const PUBLIC_ROUTE_PATTERNS = [
  /^\/health$/,
  /^\/ready$/,
  /^\/metrics$/,
  /^\/\.well-known\/security\.txt$/,
  /^(?:\/api\/v1|\/v1)?\/health$/,
  /^(?:\/api\/v1|\/v1)?\/ready$/,
  /^(?:\/api\/v1|\/v1)?\/metrics$/,
  /^(?:\/api\/v1|\/v1)?\/docs/,
  /^(?:\/api\/v1|\/v1)?\/openapi\.json$/,
  /^(?:\/api\/v1|\/v1)?\/plans$/,
  /^(?:\/api\/v1|\/v1)?\/probe-regions\/regions$/,
  /^(?:\/api\/v1|\/v1)?\/probes\/regions$/,
  /^(?:\/api\/v1|\/v1)?\/auth\/(register|login|refresh|logout|2fa\/verify|verify-email\/request|verify-email\/confirm|password-reset\/request|password-reset\/confirm)$/,
  /^(?:\/api\/v1|\/v1)?\/public\//,
  /^(?:\/api\/v1|\/v1)?\/status-pages\/public\//,
  /^(?:\/api\/v1|\/v1)?\/deployments\/webhook/,
  /^(?:\/api\/v1|\/v1)?\/slack\/(commands|interactions|events)/,
  /^(?:\/api\/v1|\/v1)?\/invites\/accept/,
  /^(?:\/api\/v1|\/v1)?\/ingest/,
];

export function isExplicitPublicRoute(routePath) {
  return PUBLIC_ROUTE_PATTERNS.some((re) => re.test(routePath));
}

function classifyHandlers(handlers, fullPath) {
  const sources = handlers.map((fn) => ({
    name: fn?.name || '',
    src: typeof fn === 'function' ? fn.toString() : '',
  }));
  const combined = sources.map((s) => `${s.name}\n${s.src}`).join('\n');

  let auth = 'None';
  if (
    /requireAuth|createRequireAuthMiddleware|authenticate|bearer|x-api-key|req\.user/i.test(
      combined
    )
  ) {
    auth = 'JWT / API Key';
  } else if (/requirePlatformAdmin|isPlatformAdmin/i.test(combined)) {
    auth = 'Platform Admin';
  } else if (/x-probe-token|probeToken|verifyProbeToken/i.test(combined)) {
    auth = 'Probe Token';
  } else if (/verifySlackSignature|x-slack-signature/i.test(combined)) {
    auth = 'Slack HMAC';
  } else if (/signature|x-hub-signature|webhookSecret|csrfProtection/i.test(combined)) {
    auth = 'Signed / CSRF';
  } else if (isExplicitPublicRoute(fullPath)) {
    auth = 'Public';
  }

  let role = 'None';
  const permMatches = [...combined.matchAll(/requirePermission\(['"`]([^'"`]+)['"`]\)/g)].map(
    (m) => m[1]
  );
  if (permMatches.length > 0) {
    role = `Perm: ${[...new Set(permMatches)].join(', ')}`;
  } else if (/requirePlatformAdmin/i.test(combined)) {
    role = 'PLATFORM_ADMIN';
  } else if (/requireRole|OWNER|ADMIN|MEMBER|VIEWER/.test(combined)) {
    role = 'RBAC Check';
  }

  let orgScoping = 'None';
  if (/resolveOrg|createResolveOrgMiddleware|organizationId/.test(combined) || fullPath.includes(':organizationId')) {
    orgScoping = 'Org-Scoped';
  }

  let validation = 'None';
  if (/\.parse\(|\.safeParse\(|Schema/.test(combined)) {
    validation = 'Zod Schema';
  } else if (/validate|schema/i.test(combined)) {
    validation = 'Input Checked';
  }

  return { auth, role, orgScoping, validation };
}

/**
 * Introspects an Express app and returns every route with its security posture.
 * @param {import('express').Express} app
 */
export function collectRouteAuthzSweep(app) {
  const rows = [];
  const seen = new Set();

  function walk(stack, prefix = '', inheritedMiddlewares = []) {
    if (!Array.isArray(stack)) return;
    const routerMiddlewares = [...inheritedMiddlewares];

    for (const layer of stack) {
      if (layer.route) {
        const routePaths = Array.isArray(layer.route.path)
          ? layer.route.path
          : [layer.route.path];
        const methods = Object.keys(layer.route.methods || {})
          .filter((m) => layer.route.methods[m])
          .map((m) => m.toUpperCase());
        const routeHandlers = (layer.route.stack || []).map((s) => s.handle);
        const allHandlers = [...routerMiddlewares, ...routeHandlers];

        for (const rp of routePaths) {
          const fullPath = normalizePath(`${prefix}${rp === '/' ? '' : rp}`);
          for (const method of methods) {
            const key = `${method} ${fullPath}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const posture = classifyHandlers(allHandlers, fullPath);
            rows.push({ method, path: fullPath, ...posture });
          }
        }
      } else if (layer.name === 'router' && layer.handle?.stack) {
        const mount = extractMountPath(layer);
        walk(layer.handle.stack, `${prefix}${mount}`, routerMiddlewares);
      } else if (typeof layer.handle === 'function' && layer.name !== 'bound dispatch') {
        // Router-level middleware inside a mounted feature router (e.g. router.use(requireAuth))
        if (prefix !== '') {
          routerMiddlewares.push(layer.handle);
        }
      }
    }
  }

  walk(app?._router?.stack || []);
  return rows.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
}

/**
 * Returns any routes that declare no auth requirement, no role/permission,
 * no org scoping, and no input validation.
 * @param {import('express').Express} app
 */
export function findUnprotectedRoutes(app) {
  return collectRouteAuthzSweep(app).filter(
    (r) =>
      r.auth === 'None' &&
      r.role === 'None' &&
      r.orgScoping === 'None' &&
      r.validation === 'None'
  );
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const db = createMockPrisma();
  const app = createApp({ db });
  const rows = collectRouteAuthzSweep(app);

  const lines = [
    '# API Authorization & Validation Matrix',
    '',
    `Generated automatically by \`scripts/generate-authz-sweep.mjs\` (${rows.length} routes).`,
    '',
    '| Method | Path | Auth Requirement | Role / Permission | Org Scoping | Validation |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows.map(
      (r) =>
        `| \`${r.method}\` | \`${r.path}\` | ${r.auth} | ${r.role} | ${r.orgScoping} | ${r.validation} |`
    ),
    '',
  ];

  const outPath = path.join(rootDir, 'docs', 'security', 'authorization-matrix.md');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
  console.info(`Generated ${outPath} with ${rows.length} routes.`);
  process.exit(0);
}
