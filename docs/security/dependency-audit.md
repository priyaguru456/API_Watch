# Dependency Security Audit & Mitigation Log

This document records the high and critical `npm audit` findings evaluated during the ultra-hardening pass, the upgrades applied, and the documented mitigations for any remaining advisories that require breaking major-version migrations.

## Resolved Vulnerabilities

| Package | Severity | Path | Advisory | Resolution |
| --- | --- | --- | --- | --- |
| `cross-spawn` (`7.0.0 - 7.1.0`) | Critical | `node_modules/cross-spawn` (via `eslint`, `foreground-child`) | GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f | Upgraded to `7.1.2` via `npm audit fix`. |
| `vitest` (`0.0.95 - 4.1.10`) & `tinypool` (`<=2.1.1`) | Critical | `node_modules/vitest`, `node_modules/tinypool` | GHSA-82fw-gwwq-j7x9, GHSA-qxg6-89mg-rqv8, GHSA-5gmw-xhrv-c9v3, GHSA-85c8-ppgw-ccpr | Upgraded `vitest` and `@vitest/coverage-v8` devDependencies to `^5.1.2`. |
| `prisma` (`6.13.0 - 7.10.0`), `@prisma/config`, `deepmerge-ts` (`<8.0.0`), `effect` (`<=3.22.0`) | High | `node_modules/prisma`, `node_modules/@prisma/config`, `node_modules/deepmerge-ts`, `node_modules/effect` | GHSA-ggr8-5vv4-36mx, GHSA-7589-6fvf-x4pw | Resolved via `npm audit fix` (`prisma@6.12.0`, removing `@prisma/config`'s vulnerable transitive `deepmerge-ts` and `effect`). |

## Remaining Advisories (Documented Mitigations)

| Package | Severity | Path | Advisory | Available Fix | Reason Not Upgraded & Active Mitigation |
| --- | --- | --- | --- | --- | --- |
| `zod` (`<4.6.6`) | High | `node_modules/zod` (used in `apps/api`, `apps/ingest`, `apps/web`, `packages/shared`, `packages/vault`, `packages/evidence`) | [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) — Zod can exhaust memory while validating oversized constrained collections | `zod@4.6.7` (major breaking change) | **Reason:** Upgrading Zod v3 (`^3.24.2`) to Zod v4 (`4.6.7`) is a breaking major-version migration across all workspace schemas and requires upgrading `@asteasolutions/zod-to-openapi` (`7.3.4` -> `9.2.0`), which introduces breaking OpenAPI registry API changes. **Mitigation:** All HTTP JSON and URL-encoded request bodies are strictly capped at `1mb` in `apps/api/src/app.js` (`express.json({ limit: '1mb' })`, `express.urlencoded({ limit: '1mb' })`) before Zod validation runs, preventing oversized payloads from reaching collection validators. |
| `@asteasolutions/zod-to-openapi` (`<=8.0.0-beta.4`) | High (transitive) | `node_modules/@asteasolutions/zod-to-openapi` (via `apps/api`) | Transitive dependency on `zod <4.6.6` (GHSA-mrhx-c7xc-m3w5) | `@asteasolutions/zod-to-openapi@9.2.0` (major breaking change) | **Reason:** Requires Zod v4 migration. **Mitigation:** Used only at startup/build time to generate OpenAPI 3.1 specifications from trusted internal route definitions, never on untrusted user input. |

## Automated Dependency Updates

- Configured `.github/dependabot.yml` for weekly automated dependency update PRs across `npm` workspaces and `github-actions`.
