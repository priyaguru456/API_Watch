# Third-Party License Report

Generated offline from `package-lock.json` (lockfileVersion `3`) and local `node_modules/*/package.json` manifests.

- **Generated Date:** 2026-12-24
- **Project Version:** `1.0.0` (license: `ISC`)
- **Workspace Packages:** 15
- **Third-Party Package Entries:** 1051
- **Distinct License Expressions:** 12
- **Strong Copyleft / Non-Standard Licenses Requiring Review:** 0
- **Weak Copyleft (`MPL-2.0`) Entries:** 15
- **Unknown Licenses (Third-Party):** 0

## License Distribution (Third-Party Entries)

| License Expression | Count |
| ------------------ | ----: |
| `MIT`              |   908 |
| `Apache-2.0`       |    48 |
| `ISC`              |    47 |
| `MPL-2.0`          |    15 |
| `BSD-3-Clause`     |    14 |
| `BSD-2-Clause`     |    10 |
| `BlueOak-1.0.0`    |     3 |
| `0BSD`             |     2 |
| `CC0-1.0`          |     1 |
| `Python-2.0`       |     1 |
| `CC-BY-4.0`        |     1 |
| `MIT AND ISC`      |     1 |

## Workspace Packages

Individual internal workspace `package.json` files omit a `license` field and inherit the root `package.json` license (`ISC`).

| Path                  | Package                   | Version | License           |
| --------------------- | ------------------------- | ------- | ----------------- |
| `apps/agent`          | `@apiwatch/agent`         | `1.0.0` | `Inherited (ISC)` |
| `apps/api`            | `@apiwatch/api`           | `1.0.0` | `Inherited (ISC)` |
| `apps/browser-probe`  | `@apiwatch/browser-probe` | `1.0.0` | `Inherited (ISC)` |
| `apps/ingest`         | `@apiwatch/ingest`        | `1.0.0` | `Inherited (ISC)` |
| `apps/otel-demo`      | `@apiwatch/otel-demo`     | `1.0.0` | `Inherited (ISC)` |
| `apps/status`         | `@apiwatch/status`        | `1.0.0` | `Inherited (ISC)` |
| `apps/web`            | `@apiwatch/web`           | `1.0.0` | `Inherited (ISC)` |
| `apps/worker`         | `@apiwatch/worker`        | `1.0.0` | `Inherited (ISC)` |
| `packages/cli`        | `apiwatch`                | `1.0.0` | `Inherited (ISC)` |
| `packages/client`     | `@apiwatch/client`        | `1.0.0` | `Inherited (ISC)` |
| `packages/db`         | `@apiwatch/db`            | `1.0.0` | `Inherited (ISC)` |
| `packages/evidence`   | `@apiwatch/evidence`      | `1.0.0` | `Inherited (ISC)` |
| `packages/shared`     | `@apiwatch/shared`        | `1.0.0` | `Inherited (ISC)` |
| `packages/ssrf-guard` | `@apiwatch/ssrf-guard`    | `1.0.0` | `Inherited (ISC)` |
| `packages/vault`      | `@apiwatch/vault`         | `1.0.0` | `Inherited (ISC)` |

## Weak Copyleft (`MPL-2.0`) Entries

File-level weak copyleft (`MPL-2.0`). Generally compatible with proprietary/permissive projects when used unmodified as dependencies; review if modifying or redistributing source.

| Package                            | Version  | Scope    | Path                                            |
| ---------------------------------- | -------- | -------- | ----------------------------------------------- |
| `@axe-core/playwright`             | `4.14.1` | dev      | `node_modules/@axe-core/playwright`             |
| `axe-core`                         | `4.14.1` | dev      | `node_modules/axe-core`                         |
| `lightningcss`                     | `1.33.0` | runtime  | `node_modules/lightningcss`                     |
| `lightningcss-android-arm64`       | `1.33.0` | optional | `node_modules/lightningcss-android-arm64`       |
| `lightningcss-darwin-arm64`        | `1.33.0` | optional | `node_modules/lightningcss-darwin-arm64`        |
| `lightningcss-darwin-x64`          | `1.33.0` | optional | `node_modules/lightningcss-darwin-x64`          |
| `lightningcss-freebsd-x64`         | `1.33.0` | optional | `node_modules/lightningcss-freebsd-x64`         |
| `lightningcss-linux-arm-gnueabihf` | `1.33.0` | optional | `node_modules/lightningcss-linux-arm-gnueabihf` |
| `lightningcss-linux-arm64-gnu`     | `1.33.0` | optional | `node_modules/lightningcss-linux-arm64-gnu`     |
| `lightningcss-linux-arm64-musl`    | `1.33.0` | optional | `node_modules/lightningcss-linux-arm64-musl`    |
| `lightningcss-linux-x64-gnu`       | `1.33.0` | optional | `node_modules/lightningcss-linux-x64-gnu`       |
| `lightningcss-linux-x64-musl`      | `1.33.0` | optional | `node_modules/lightningcss-linux-x64-musl`      |
| `lightningcss-win32-arm64-msvc`    | `1.33.0` | optional | `node_modules/lightningcss-win32-arm64-msvc`    |
| `lightningcss-win32-x64-msvc`      | `1.33.0` | optional | `node_modules/lightningcss-win32-x64-msvc`      |
| `web-push`                         | `4.0.0`  | runtime  | `node_modules/web-push`                         |

## Strong Copyleft / Non-Standard Licenses Requiring Review

None detected.

## Unknown Licenses (Third-Party)

None detected.

## Notes & Regeneration

- Generated completely offline with zero new dependencies and zero telemetry.
- Corresponding machine-readable CycloneDX 1.5 SBOM: [docs/sbom.cdx.json](./sbom.cdx.json).
- Before public distribution, confirm license obligations for the `MPL-2.0` packages listed above.
