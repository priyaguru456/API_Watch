# APIWatch UI Overhaul & 3D Landing Page Plan

> **Status:** Ready for Review — awaiting your approval before making any code changes  
> **Scope:** `apps/web` — all **40 page files**, **30 shared components**, layouts, **3-mode Theme Engine (`System Default` / `Light` / `Dark`)**, new **3D Landing Page**, **Ultra-Pro-Max Login & Register**, and full zero-error QA across every route.

---

## 1. Visual Overview

```mermaid
flowchart LR
  Root["/ (New 3D Landing Page)"] --> Login["/login (Ultra Pro Max Split-Screen)"]
  Root --> Register["/register (Split-Screen Onboarding)"]
  Login --> App["/dashboard (Grouped Shell + Refresh)"]
  Register --> App
  App --> Observe["Observe (6 pages)"]
  App --> Telemetry["Telemetry & Analytics (5 pages)"]
  App --> Respond["Reliability & Respond (10 pages)"]
  App --> Automate["Build & Automate (9 pages)"]
  App --> Workspace["AI, Billing & Admin (4 pages)"]
```

### What You Will Get

1. **3-Mode Theme Engine (`System Default` / `Light` / `Dark`)**
   - **Defaults to `System Default`** on first visit and listens live to OS/browser `prefers-color-scheme` changes.
   - Clean 3-option segmented switcher (`Monitor` System / `Sun` Light / `Moon` Dark) accessible in the **Landing header**, **Auth pages**, **Dashboard sidebar**, and **Settings → Preferences**.
   - Fixes the **Tailwind CSS v4 dark-mode bug** so `Light`, `Dark`, and `System Default` all work flawlessly everywhere.
2. **Fresh Brand Color Palette** (pick Option A, B, or C below) — replacing all **350+ hardcoded `indigo-`/`violet-` classes** with centralized `@theme` CSS tokens.
3. **Brand-New 3D Animated Landing Page (`/`)** — interactive rotating 3D global probe globe linking all 7 APIWatch regions with glowing request arcs, mouse parallax, floating 3D-tilt glass metric cards, bento feature grid, and scroll-flattening dashboard preview. Zero heavy dependencies (`< 10 KB` gzip) so the app stays under the **650 KB JS gzip budget**.
4. **Ultra-Pro-Max Login & Register UI** — desktop split-screen with a live 3D mini probe canvas, frosted white/dark glass card, password visibility toggle, Caps Lock warning, strength meter (register), smooth inline validation, and dev-only quick demo autofill chip.
5. **Full Refresh & Thorough Error Check Across All 40 Pages** — grouped sidebar navigation, cohesive cards/tables/charts/modals, mobile (`390px`) polish, WCAG 2A/2AA accessibility checks, and a real-stack Playwright crawl verifying zero console, network, or render errors on every page.

---

## 2. Three-Mode Theme System (NEW Requirement)

### How It Works

| Mode               | Stored Value | Behavior                                                                                                                             | Default?          |
| ------------------ | ------------ | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| **System Default** | `'system'`   | Follows OS/browser `window.matchMedia('(prefers-color-scheme: dark)')` automatically, including live switching when OS theme changes | **YES (Default)** |
| **Light Mode**     | `'light'`    | Always renders crisp light theme regardless of OS preference                                                                         | No                |
| **Dark Mode**      | `'dark'`     | Always renders high-contrast dark theme regardless of OS preference                                                                  | No                |

### Architecture & Sync

- **Single Source of Truth:** `apps/web/src/context/ThemeContext.jsx`
  - Reads `apiwatch_theme` from `localStorage`, defaulting to `'system'` when unset or invalid.
  - Exposes `{ theme, resolvedTheme, isDark, setTheme, cycleTheme }` where `theme` is `'system' | 'light' | 'dark'` and `resolvedTheme` is `'light' | 'dark'`.
  - Attaches a `MediaQueryList` `change` listener whenever `theme === 'system'` so toggling Windows/macOS/browser appearance updates the UI instantly without reload.
  - Applies/removes `.dark` on `document.documentElement` **and** sets `document.documentElement.dataset.themeMode = theme` and `style.colorScheme = resolvedTheme`.
- **Tailwind CSS v4 Fix (`apps/web/src/index.css`):**
  - Adds `@custom-variant dark (&:where(.dark, .dark *));` so every `dark:` utility obeys `ThemeContext` accurately instead of fighting OS media queries.
  - Removes the conflicting raw `@media (prefers-color-scheme: dark)` rule on `body`; `body` pulls background/text straight from CSS tokens.
- **No Flash on Load (`apps/web/index.html`):**
  - Tiny inline bootstrap script in `<head>` reads `localStorage.apiwatch_theme` (default `'system'`), checks `prefers-color-scheme`, and applies `.dark` _before_ React mounts so there is zero white/black flash.
- **Preferences Sync (`PreferencesContext.jsx` & `SettingsPage.jsx`):**
  - Keeps backend preference `theme` (`'system' | 'light' | 'dark'`) in sync with `ThemeContext`.
- **Reusable Component (`apps/web/src/components/ui/ThemeSwitcher.jsx`):**
  - Compact 3-button segmented control with icons + accessible `aria-label`/`aria-pressed` states:
    - `System` (Monitor icon)
    - `Light` (Sun icon)
    - `Dark` (Moon icon)
  - Placed in:
    1. Marketing / 3D Landing Page header
    2. AuthLayout (top-right corner of Login & Register)
    3. DashboardLayout sidebar footer (replaces the old 2-way toggle)
    4. SettingsPage → Appearance tab (with live mini preview cards)

---

## 3. Color Theme Options (Choose One)

All three options look ultra-clean in **both** Light and Dark modes (when switched directly or via **System Default**).

### Option A — **Warm Citrus White** _(Slight Orange + White)_ — Recommended

Energetic, warm, crisp, and distinctive — stands apart from generic blue/indigo SaaS apps.

| Token                   | Role                     | Light Mode                  | Dark Mode                     |
| ----------------------- | ------------------------ | --------------------------- | ----------------------------- |
| `--color-bg`            | App canvas               | `#FFFBF7` (Warm Alabaster)  | `#120F0D` (Espresso Charcoal) |
| `--color-surface`       | Cards / panels / sidebar | `#FFFFFF`                   | `#1B1613`                     |
| `--color-surface-muted` | Inputs / subtle wells    | `#FFF4EC` (Soft Peach Tint) | `#251E1A`                     |
| `--color-border`        | Hairline borders         | `#F0E4DA`                   | `#332922`                     |
| `--color-primary`       | Brand CTA / active nav   | `#EA580C` (Vibrant Orange)  | `#F97316`                     |
| `--color-primary-hover` | Hover state              | `#C2410C`                   | `#FB923C`                     |
| `--color-primary-soft`  | Active pill / badge bg   | `#FFF1E6`                   | `rgba(249,115,22,0.16)`       |
| `--color-accent`        | Highlight / gradient     | `#F59E0B` (Warm Amber)      | `#FBBF24`                     |
| `--color-ink`           | Primary text             | `#1C1917`                   | `#FAFAF9`                     |
| `--color-ink-muted`     | Secondary text           | `#57534E`                   | `#A8A29E`                     |

### Option B — **Emerald Crisp White** _(Fresh Green + White)_ — Recommended

Calm, clinical, trustworthy — instantly communicates uptime and reliability.

| Token                   | Role                     | Light Mode                 | Dark Mode                     |
| ----------------------- | ------------------------ | -------------------------- | ----------------------------- |
| `--color-bg`            | App canvas               | `#F6FBF9` (Mint Frost)     | `#091310` (Deep Forest Slate) |
| `--color-surface`       | Cards / panels / sidebar | `#FFFFFF`                  | `#0F1E1A`                     |
| `--color-surface-muted` | Inputs / subtle wells    | `#ECF7F2` (Soft Sage Tint) | `#152923`                     |
| `--color-border`        | Hairline borders         | `#D7EBE2`                  | `#203A32`                     |
| `--color-primary`       | Brand CTA / active nav   | `#059669` (Emerald 600)    | `#10B981`                     |
| `--color-primary-hover` | Hover state              | `#047857`                  | `#34D399`                     |
| `--color-primary-soft`  | Active pill / badge bg   | `#E6F7F0`                  | `rgba(16,185,129,0.16)`       |
| `--color-accent`        | Highlight / gradient     | `#0D9488` (Teal 600)       | `#2DD4BF`                     |
| `--color-ink`           | Primary text             | `#0F1F1B`                  | `#F0FDF9`                     |
| `--color-ink-muted`     | Secondary text           | `#4B635C`                  | `#9BB3AB`                     |

### Option C — **Citrus + Emerald Hybrid** _(Best of Both)_

- **Orange + White** for brand identity, buttons, active nav, and 3D hero glow.
- **Emerald (`#059669` / `#10B981`)** reserved strictly for `LIVE` SSE pulse, healthy uptime bars, and 200 OK indicators so status signals never blend into brand chrome.

_(Semantic status colors remain consistent across all options: Healthy `#16A34A`/`#22C55E`, Warning `#D97706`/`#F59E0B`, Critical `#DC2626`/`#EF4444`.)_

---

## 4. Technical Fixes Discovered During Codebase Audit

| Finding                                                                                     | Location                                                                            | Planned Fix                                                                                                          |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Tailwind v4 dark mode bug** — toggling `.dark` doesn't properly control `dark:` utilities | `apps/web/src/index.css`                                                            | Add `@custom-variant dark (&:where(.dark, .dark *));` and remove raw `@media (prefers-color-scheme: dark)` on `body` |
| **350 hardcoded `indigo-`/`violet-` references** and **1,522 `dark:` utilities**            | `apps/web/src/**`                                                                   | Centralize tokens in `@theme` so switching/tweaking palettes is single-source                                        |
| **JS gzip budget is tight** — `590.3 KB / 650 KB` max                                       | `scripts/check-perf-budget.js`                                                      | Build custom zero-dependency 3D Canvas globe + CSS 3D cards (`< 10 KB` gzip) instead of Three.js (~150 KB+ gzip)     |
| **No landing page at `/`** — redirects straight to `/dashboard`                             | `apps/web/src/app/router.jsx`                                                       | Add `ROUTES.HOME = '/'` rendering `LandingPage` inside `MarketingLayout`                                             |
| **4 pages missing from `docs/ui-matrix.md`**                                                | `BrowserMonitorsPage`, `BrowserRunViewerPage`, `InfrastructurePage`, `RunbooksPage` | Include all **40 page files** in the UI refresh, error sweep, and updated `docs/ui-matrix.md`                        |
| **Legacy theme toggle only has 2 states**                                                   | `DashboardLayout.jsx`, `ThemeContext.jsx`                                           | Upgrade to 3-way `System Default` / `Light` / `Dark` with `System Default` as initial default                        |

---

## 5. New 3D Animated Landing Page (`/`)

**New / updated files:**

- `apps/web/src/pages/Landing/LandingPage.jsx` _(lazy-loaded)_
- `apps/web/src/components/landing/Globe3DCanvas.jsx` — Interactive 3D wireframe globe plotting all **7 real APIWatch probe regions** (`us-east-1`, `us-west-2`, `eu-west-1`, `eu-central-1`, `ap-southeast-1`, `ap-northeast-1`, `sa-east-1`), animated glowing packet arcs, pulse rings, DPR-crisp canvas scaling, mouse parallax, and theme-reactive colors (`System` / `Light` / `Dark`!).
- `apps/web/src/components/landing/FloatingMetricCard.jsx` — CSS `perspective(1200px)` 3D tilt-on-hover frosted glass KPI cards (`99.98% Uptime`, `42ms p95`, `7 Global Regions`, `0 Open Incidents`).
- `apps/web/src/layouts/MarketingLayout.jsx` — Sticky glass header with logo, anchor links, **3-mode ThemeSwitcher**, `Sign In`, `Get Started` _(or `Go to Dashboard` when logged in)_, and clean multi-column footer.

**Sections (top → bottom):**

1. **Hero Section with 3D Probe Globe:** Bold value prop headline, dual CTAs (**Start Monitoring Free** + **Live Demo**), trust badges (`Multi-Tenant RLS`, `SSRF-Guarded Probes`, `OpenTelemetry Ready`), and the interactive 3D globe + floating KPI cards.
2. **Telemetry Capabilities Strip:** HTTP/HTTPS Probes, Browser Monitors, OTel Logs & Traces, SLO Burn Rates, Incident Copilot, Public Status Pages.
3. **Interactive Bento Feature Grid (6 cards):** Multi-region probing, incident correlation & postmortems, logs & trace waterfalls, dependency maps, automated runbooks/workflows, public status pages — with subtle hover lift and mini SVG sparklines.
4. **3D Perspective Dashboard Preview:** Angled frosted preview of the new Command Center that smoothly flattens (`rotateX`) as you scroll into view.
5. **Security & Architecture Strip:** PostgreSQL `FORCE RLS`, `@apiwatch/ssrf-guard`, AES-256-GCM Vault, SHA-256 audit chains.
6. **Closing CTA Band & Footer:** High-contrast call to action linking to `/register` and `/login`.

> [!NOTE]
> **Motion & Accessibility:** When the user enables `prefers-reduced-motion: reduce` (or `html.reduce-motion`), the 3D globe renders a crisp static frame with zero animation. Decorative canvases carry `aria-hidden="true"`.

---

## 6. "Ultra Pro Max" Login & Register Redesign

**Files to update:** `AuthLayout.jsx`, `LoginPage.jsx`, `RegisterPage.jsx`

- **Desktop Split-Screen Layout (50/50):**
  - **Left Visual Panel:** Soft theme-tinted gradient backdrop with a compact **live 3D orbital probe canvas**, crisp tagline, 3 reliability highlights, and subtle floating status card.
  - **Right Form Panel:** Clean card with generous spacing, top-right **3-mode ThemeSwitcher**, **Back to Home** link, and smooth focus rings.
- **Form Polish:**
  - **Show / hide password toggle** (accessible `aria-label`).
  - **Caps Lock indicator** when typing passwords.
  - **Password strength meter** on RegisterPage.
  - **Inline Zod + backend validation errors** with `requestId` display.
  - **Built-in spinner** on submit CTA while loading.
  - **Dev-only quick demo chip** (`import.meta.env.DEV`) to fill `demo@apiwatch.local` with one click — never included in production builds.
- **E2E Compatibility Preserved:** Keeps exact IDs (`#email`, `#password`, `#name`, `#organizationName`), placeholders (`engineer@company.com`, `••••••••`), heading `Welcome back`, and button label `Sign In`.

---

## 7. Core Design System & Navigation Shell

- **`apps/web/src/index.css`:** `@custom-variant dark`, `@theme` tokens for all colors/radii/shadows, crisp keyframes (`float`, `pulse-ring`, `fade-up`, `shimmer`), styled scrollbars, updated `.react-grid-placeholder` accent.
- **`apps/web/src/components/ui/`:**
  - `ThemeSwitcher.jsx` _(new)_ — 3-mode `System Default` / `Light` / `Dark` segmented control.
  - `Button.jsx` — Primary with subtle elevation & press scale, soft-tinted, secondary, outline, ghost, danger, built-in loading spinner.
  - `Badge.jsx` — Soft status pills with optional live dot indicator.
  - `Input.jsx` — Leading icon & trailing slot (password toggle), crisp focus glow.
  - `Modal.jsx` — Backdrop blur, smooth scale-in, `Escape` close, `role="dialog"`, `aria-modal="true"`.
  - `EmptyState.jsx`, `ErrorState.jsx`, `FormError.jsx`, `Skeleton.jsx`, `Dropdown.jsx`, `ConfirmDialog.jsx`, `Tooltip.jsx`, `ContextMenu.jsx`, `VirtualList.jsx` — Fully tokenized surfaces & borders.
- **`apps/web/src/layouts/DashboardLayout.jsx`:**
  - **Grouped Sidebar Navigation** (clean & scannable instead of a flat 25-item list):
    - **Overview:** Command Center, Reliability Insights, Analytics
    - **Monitor:** Services, Monitoring, Deployments, Dependency Map, Infrastructure, Browser Monitors
    - **Telemetry:** Logs Explorer, Traces
    - **Respond:** Incidents _(with live open count badge)_, Alerting, SLOs & Budgets, Anomalies, Postmortems, Runbooks, Status Pages
    - **Automate:** Workflows, Automations, Studio
    - **Workspace:** AI Copilot & Usage, Plan & Usage, Platform Admin _(admins)_, Settings & Team
  - **Top Header Bar:** Breadcrumb/title, live SSE `LIVE` indicator pill, `⌘K` search trigger, Notification Center, and clean mobile drawer.
  - **Sidebar Footer:** 3-mode **ThemeSwitcher** (`System Default` / `Light` / `Dark`), shortcuts hint, and upgraded user profile card.

---

## 8. Complete 40-Page Redesign Checklist

### Public, Auth & Error Pages (7)

| Page                   | Route                     | Key Upgrade                                                                  |
| ---------------------- | ------------------------- | ---------------------------------------------------------------------------- |
| `LandingPage` _(new)_  | `/`                       | 3D probe globe, tilt glass KPIs, bento grid, scroll-reveal dashboard preview |
| `LoginPage`            | `/login`                  | Split-screen 3D panel, password toggle, Caps Lock hint, dev demo chip        |
| `RegisterPage`         | `/register`               | Split-screen 3D panel, password strength meter                               |
| `PublicStatusViewPage` | `/status/:slug`           | Crisp uptime bars, component pills, subscribe modal                          |
| `SharedDashboardPage`  | `/share/dashboard/:token` | Branded read-only header, themed grid                                        |
| `ForbiddenPage`        | `/403`                    | Tokenized warning card & CTAs                                                |
| `NotFoundPage`         | `*`                       | Tokenized 404 card linking to Home & Dashboard                               |

### Observe & Infrastructure (6)

| Page                 | Route                           | Key Upgrade                                                         |
| -------------------- | ------------------------------- | ------------------------------------------------------------------- |
| `DashboardPage`      | `/dashboard`                    | Segmented time range bar, polished widget chrome & edit mode        |
| `ServicesPage`       | `/services`                     | KPI summary row, filter pills, upgraded table/cards with sparklines |
| `ServiceDetailsPage` | `/services/:serviceId`          | Hero health strip, clean tabs, themed charts & deploy gate          |
| `MonitoringPage`     | `/monitoring`                   | Live SSE pulse header, DNS/TCP/TTFB waterfall bars                  |
| `DependencyMapPage`  | `/dependencies`                 | Light/dark theme-aware React Flow canvas & dot grid                 |
| `InfrastructurePage` | `/infrastructure`, `/:hostname` | Host KPI cards & themed CPU/RAM/disk gauges                         |

### Telemetry & Analytics (5)

| Page                 | Route              | Key Upgrade                                                             |
| -------------------- | ------------------ | ----------------------------------------------------------------------- |
| `LogsExplorerPage`   | `/logs`            | Crisp query bar, monospace log table, severity pills, detail drawer     |
| `TracesPage`         | `/traces`          | Latency filters, inline duration bars                                   |
| `TraceWaterfallPage` | `/traces/:traceId` | Color-coded span waterfall tuned to theme                               |
| `AnalyticsPage`      | `/analytics`       | Unified Recharts palette, upgraded `RegionHealthMap` & `LatencyHeatmap` |
| `InsightsPage`       | `/insights`        | Clustering cards & clean digest KPIs                                    |

### Reliability & Respond (10)

| Page                    | Route                         | Key Upgrade                                                   |
| ----------------------- | ----------------------------- | ------------------------------------------------------------- |
| `IncidentsPage`         | `/incidents`                  | Severity chips, clean status pills, mobile-ready cards        |
| `IncidentDetailsPage`   | `/incidents/:incidentId`      | Vertical timeline, polished AI Copilot & runbook quick-launch |
| `AlertingPage`          | `/alerting`                   | Clean Channels / Rules / Policies tabs & toggle switches      |
| `SloPage`               | `/slos`                       | Error budget progress bars & burn-rate callouts               |
| `AnomaliesPage`         | `/anomalies`                  | Highlighted anomaly chart bands & styled sensitivity controls |
| `PostmortemsPage`       | `/postmortems`                | Clean card grid with status tags                              |
| `PostmortemEditorPage`  | `/postmortems/:postmortemId`  | Focused editor layout & action items checklist                |
| `RunbooksPage`          | `/runbooks`                   | Searchable step-preview cards                                 |
| `StatusPagesPage`       | `/status-pages`               | Card grid with live badge & copy-URL action                   |
| `StatusPageDetailsPage` | `/status-pages/:statusPageId` | Component mapping list & theme preview card                   |

### Build, Synthetic & Automation (9)

| Page                    | Route                                    | Key Upgrade                                        |
| ----------------------- | ---------------------------------------- | -------------------------------------------------- |
| `DeploymentsPage`       | `/deployments`                           | 4-column DORA metric cards & deploy timeline       |
| `DeploymentDetailsPage` | `/deployments/:deploymentId`             | Before/after check correlation cards               |
| `WorkflowsPage`         | `/workflows`                             | Clean card/table view with run status badges       |
| `WorkflowBuilderPage`   | `/workflows/builder`, `/:workflowId`     | Polished step cards & inline test runner           |
| `BrowserMonitorsPage`   | `/browser-monitors`                      | Screenshot preview cards & pass/fail badges        |
| `BrowserRunViewerPage`  | `/browser-monitors/:monitorId`           | Step replay scrubber & console panel               |
| `AutomationsPage`       | `/automations`                           | Prominent kill-switch card & approval queue badges |
| `AutomationBuilderPage` | `/automations/builder`, `/:automationId` | Clean AST condition cards & sticky save bar        |
| `StudioPage`            | `/studio`                                | HTTP method pills, clean request/response runner   |

### AI, Billing, Admin & Workspace (4)

| Page                | Route             | Key Upgrade                                                                         |
| ------------------- | ----------------- | ----------------------------------------------------------------------------------- |
| `AiUsagePage`       | `/ai-usage`       | Token/cost charts & refined NL query bar                                            |
| `UsagePage`         | `/usage`          | Quota progress bars & plan cards                                                    |
| `PlatformAdminPage` | `/admin/platform` | Tenant management table & danger confirms                                           |
| `SettingsPage`      | `/settings`       | Tabbed layout with **Appearance** tab (System Default / Light / Dark preview cards) |

---

## 9. Thorough Verification & Zero-Error QA Plan

After implementing the redesign, we will run and fix any issues caught by:

1. **Static, Lint & Build Checks**
   - `npm run lint` (ESLint)
   - `npm run format:check` (Prettier)
   - `npm --workspace=@apiwatch/web run build` (clean production build)
   - `node scripts/check-perf-budget.js` (confirm JS gzip ≤ **650 KB**, CSS gzip ≤ **50 KB**)
2. **Unit & Route Integrity Tests**
   - `npm run test:unit` (including `route-integrity.test.jsx`, `state-components.test.jsx`, plus new unit tests for `ThemeContext` 3-mode `system`/`light`/`dark` switching & live `matchMedia` updates)
3. **Full Real-Stack Playwright Crawl (Every Page)**
   - Run against live API + seeded demo data (`demo@apiwatch.local` / `DemoPassword!2026`).
   - Visit **every single route** (public `/`, `/login`, `/register`, `/status/acme-cloud-status`, all static & parameterized authenticated routes, `/403`, `/404`).
   - Verify **zero** `console.error`, **zero** `pageerror`, **zero** failed HTTP requests (`>= 400`), **zero** `AppErrorBoundary` triggers ("Something went wrong"), and **zero** horizontal overflow at `390px` mobile width.
   - Verify `System Default`, `Light`, and `Dark` switching persists across reloads.
4. **Accessibility & Visual Inspection**
   - Run `tests/e2e/a11y-and-web-vitals.spec.js` (WCAG 2A/2AA via Axe).
   - Capture & inspect screenshots for Landing, Login, Register, Dashboard, Services, Incidents, and Settings in Light & Dark modes.
5. **Docs Update**
   - Update `docs/ui-matrix.md` to cover all 40 pages including `LandingPage`, `BrowserMonitorsPage`, `BrowserRunViewerPage`, `InfrastructurePage`, and `RunbooksPage`.

---

## 10. Quick Decisions Before We Start

> [!IMPORTANT]
> Reply with your choices below (or click **Proceed** to accept the recommended defaults) and I will begin implementation immediately.

1. **Color Palette:** **Option A** (Orange + White), **Option B** (Green + White), or **Option C** _(Recommended)_ (Orange + White brand + Emerald live health)?
2. **Default Theme Mode:** Confirmed as **`System Default`** (with **Light Mode** & **Dark Mode** switcher available everywhere).
3. **Root Route (`/`):** Show the **3D Landing Page** to everyone (with a `Go to Dashboard` button when logged in) _(Recommended)_, or auto-redirect signed-in users to `/dashboard`?
4. **3D Animation Engine:** Custom zero-dependency **3D Canvas + CSS 3D** _(Recommended — 60fps & stays under 650 KB gzip)_, or Three.js (requires raising the perf budget)?
