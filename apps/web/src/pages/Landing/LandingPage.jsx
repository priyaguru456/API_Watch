/**
 * Landing Page (/)
 * Public marketing showcase featuring a lightweight interactive 3D global probe globe,
 * 3D-tilt floating KPI cards, bento feature grid, scroll-flattening dashboard preview,
 * and zero-trust security architecture strip.
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  FileCode2,
  GitBranch,
  Globe2,
  KeyRound,
  Layers,
  Lock,
  Radio,
  ShieldCheck,
  Sparkles,
  Terminal,
  Timer,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { FloatingMetricCard } from '../../components/landing/FloatingMetricCard.jsx';
import { Globe3DCanvas } from '../../components/landing/Globe3DCanvas.jsx';
import { ROUTES } from '../../constants/routes.js';
import { useAuth } from '../../hooks/useAuth.js';

const CAPABILITIES = [
  'Multi-Region HTTP/HTTPS Probes',
  'Synthetic Browser Monitors',
  'OpenTelemetry Logs & Traces',
  'SLO Error Budgets & Burn Rates',
  'AI Incident Copilot',
  'Automated Runbooks & Approvals',
  'Public Branded Status Pages',
  'Real-Time Dependency Maps',
  'DORA Deployment Correlation',
];

const BENTO_FEATURES = [
  {
    icon: Globe2,
    tag: 'Probing',
    title: 'Multi-region uptime & latency',
    desc: 'Continuously probe REST, GraphQL, and gRPC endpoints from 7 regions with DNS, TCP, TLS, and TTFB timing breakdowns.',
    accent: 'orange',
    bars: [62, 74, 68, 86, 92, 81, 95, 88, 91, 97, 89, 99],
  },
  {
    icon: AlertTriangle,
    tag: 'Incident Response',
    title: 'Correlated alerts & postmortems',
    desc: 'Deduplicate noisy flapping alerts, correlate failures with recent deployments, and generate blameless postmortems in one flow.',
    accent: 'emerald',
    bars: [35, 50, 42, 85, 92, 60, 38, 30, 26, 22, 18, 16],
  },
  {
    icon: Terminal,
    tag: 'Observability',
    title: 'Logs & trace waterfalls',
    desc: 'Ingest OTLP telemetry natively, cluster noisy log patterns, save queries, and inspect distributed span waterfalls side by side.',
    accent: 'orange',
    bars: [48, 60, 72, 66, 80, 75, 88, 82, 91, 78, 85, 90],
  },
  {
    icon: GitBranch,
    tag: 'Topology',
    title: 'Live dependency maps',
    desc: 'Visualize upstream and downstream blast radius automatically so on-call engineers spot the root service in seconds.',
    accent: 'emerald',
    bars: [70, 76, 82, 79, 88, 85, 92, 90, 94, 96, 95, 98],
  },
  {
    icon: Layers,
    tag: 'Automation',
    title: 'No-code workflows & runbooks',
    desc: 'Chain synthetic checks, approval gates, webhook triggers, and kill switches to remediate incidents safely and repeatably.',
    accent: 'orange',
    bars: [55, 63, 71, 68, 79, 84, 80, 88, 92, 90, 94, 97],
  },
  {
    icon: Radio,
    tag: 'Communication',
    title: 'Branded public status pages',
    desc: 'Publish crystal-clear real-time uptime bars, maintenance windows, and subscriber notifications on custom domains.',
    accent: 'emerald',
    bars: [98, 100, 99, 100, 97, 100, 100, 99, 100, 100, 100, 100],
  },
];

const SECURITY_PILLARS = [
  {
    icon: ShieldCheck,
    title: 'Strict Workspace Isolation',
    desc: 'Every organization’s data is isolated at the database level so teams only access their own records.',
  },
  {
    icon: Lock,
    title: 'Protected Monitoring Checks',
    desc: 'Checks automatically block private and internal network addresses to prevent misuse.',
  },
  {
    icon: KeyRound,
    title: 'Encrypted Secrets Vault',
    desc: 'API keys and tokens are encrypted per workspace with automatic key rotation.',
  },
  {
    icon: FileCode2,
    title: 'Tamper-Evident Audit History',
    desc: 'Cryptographically verified audit logs and signed incident records protect your compliance trail.',
  },
];

export function LandingPage() {
  const { isAuthenticated } = useAuth();
  const previewRef = useRef(null);
  const [previewProgress, setPreviewProgress] = useState(0);

  useEffect(() => {
    const el = previewRef.current;
    if (!el || typeof window === 'undefined') return undefined;
    const reduce =
      document.documentElement.classList.contains('reduce-motion') ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduce) {
      setPreviewProgress(1);
      return undefined;
    }

    const onScroll = () => {
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const raw = (vh - rect.top) / (vh * 0.72);
      setPreviewProgress(Math.max(0, Math.min(1, raw)));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const rotateX = (1 - previewProgress) * 14;
  const scale = 0.94 + previewProgress * 0.06;

  return (
    <div className="relative overflow-x-clip">
      {/* HERO SECTION */}
      <section className="relative pt-10 pb-16 sm:pt-16 sm:pb-24 lg:pt-20 lg:pb-28">
        {/* Ambient radial glows & subtle dot grid */}
        <div className="absolute inset-0 aw-dot-grid opacity-55 pointer-events-none" />
        <div
          className="absolute top-0 left-1/4 -translate-x-1/2 w-[520px] h-[520px] rounded-full bg-orange-400/18 dark:bg-orange-500/12 blur-3xl pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute top-24 right-0 w-[440px] h-[440px] rounded-full bg-emerald-400/15 dark:bg-emerald-500/10 blur-3xl pointer-events-none"
          aria-hidden="true"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-10 lg:gap-6 items-center">
          {/* Left Copy Column */}
          <div className="lg:col-span-6 space-y-6 text-center lg:text-left animate-aw-fade-up">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 shadow-xs">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              <span>7 global monitoring regions</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-[1.06] text-stone-900 dark:text-stone-50">
              Monitor every API.
              <br />
              <span className="aw-text-gradient">Resolve before downtime.</span>
            </h1>

            <p className="text-base sm:text-lg text-stone-600 dark:text-stone-300 max-w-xl mx-auto lg:mx-0 leading-relaxed">
              APIWatch unites multi-region uptime checks, OpenTelemetry logs &amp; traces, SLO burn
              rates, automated runbooks, and public status pages in one fast, self-hostable command
              center.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3 pt-1">
              <Link
                to={isAuthenticated ? ROUTES.DASHBOARD : ROUTES.REGISTER}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-sm font-bold text-white bg-gradient-to-b from-orange-500 to-orange-600 shadow-lg shadow-orange-600/25 hover:to-orange-700 hover:shadow-xl hover:shadow-orange-600/30 hover:-translate-y-0.5 transition-all"
              >
                {isAuthenticated ? 'Open Command Center' : 'Start Monitoring Free'}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                to={ROUTES.LOGIN}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-sm font-bold bg-surface border border-line text-stone-800 dark:text-stone-100 hover:border-orange-300 dark:hover:border-orange-500/40 hover:bg-surface-muted/60 transition-all"
              >
                <Zap className="w-4 h-4 text-orange-500" aria-hidden="true" />
                Sign In to Workspace
              </Link>
            </div>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 pt-2 text-xs font-medium text-stone-500 dark:text-stone-400">
              {['Workspace Data Isolation', 'Protected Checks', 'Logs & Traces Included'].map(
                (label) => (
                  <span key={label} className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                    {label}
                  </span>
                )
              )}
            </div>
          </div>

          {/* Right 3D Globe + Floating KPI Cards */}
          <div className="lg:col-span-6 relative h-[360px] sm:h-[460px] lg:h-[500px] flex items-center justify-center">
            <Globe3DCanvas className="max-w-[540px]" />

            <FloatingMetricCard
              icon={CheckCircle2}
              label="Global Uptime (30d)"
              value="99.98%"
              meta="SLA"
              accent="emerald"
              className="hidden sm:block absolute top-6 left-0 xl:-left-4 animate-aw-float"
            />
            <FloatingMetricCard
              icon={Timer}
              label="p95 Probe Latency"
              value="42 ms"
              meta="−18%"
              accent="orange"
              className="hidden sm:block absolute bottom-10 right-0 xl:-right-2 animate-aw-float-delayed"
            />
            <FloatingMetricCard
              icon={Bell}
              label="Open Incidents"
              value="0"
              meta="All clear"
              accent="emerald"
              className="hidden md:block absolute top-20 right-2 animate-aw-float"
            />
          </div>
        </div>
      </section>

      {/* CAPABILITIES MARQUEE */}
      <section
        aria-label="Platform capabilities"
        className="border-y border-line bg-surface/70 py-4 overflow-hidden"
      >
        <div className="flex w-max animate-aw-marquee">
          {[...CAPABILITIES, ...CAPABILITIES].map((cap, i) => (
            <div
              key={`${cap}-${i}`}
              className="inline-flex items-center gap-2.5 px-6 text-xs sm:text-sm font-semibold text-stone-600 dark:text-stone-300 whitespace-nowrap"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  i % 2 === 0 ? 'bg-orange-500' : 'bg-emerald-500'
                }`}
              />
              {cap}
            </div>
          ))}
        </div>
      </section>

      {/* BENTO FEATURE GRID */}
      <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-24">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-orange-50 text-orange-700 border border-orange-200/80 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30 mb-3">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Built for modern SRE teams
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-stone-900 dark:text-stone-50">
            Every reliability signal, zero tool sprawl
          </h2>
          <p className="mt-3 text-sm sm:text-base text-stone-600 dark:text-stone-400">
            From synthetic probes and distributed traces to automated incident response — everything
            shares one crisp, unified workspace.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {BENTO_FEATURES.map((feat) => {
            const Icon = feat.icon;
            const isEmerald = feat.accent === 'emerald';
            return (
              <div
                key={feat.title}
                className="aw-card rounded-2xl p-6 group transition-all duration-200 hover:-translate-y-1 hover:border-orange-300 dark:hover:border-orange-500/40"
              >
                <div className="flex items-center justify-between mb-4">
                  <div
                    className={`p-2.5 rounded-xl ring-1 ${
                      isEmerald
                        ? 'bg-emerald-50 text-emerald-600 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-400 dark:ring-emerald-500/30'
                        : 'bg-orange-50 text-orange-600 ring-orange-200/70 dark:bg-orange-500/15 dark:text-orange-400 dark:ring-orange-500/30'
                    }`}
                  >
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500">
                    {feat.tag}
                  </span>
                </div>
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 mb-1.5">
                  {feat.title}
                </h3>
                <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed mb-5">
                  {feat.desc}
                </p>
                {/* Micro sparkline bars */}
                <div className="flex items-end gap-1 h-9 pt-2 border-t border-line/70">
                  {feat.bars.map((val, idx) => (
                    <div
                      key={idx}
                      style={{ height: `${Math.max(16, val)}%` }}
                      className={`flex-1 rounded-t-sm transition-all duration-300 group-hover:opacity-100 ${
                        isEmerald
                          ? 'bg-emerald-400/55 dark:bg-emerald-500/50 group-hover:bg-emerald-500'
                          : 'bg-orange-400/55 dark:bg-orange-500/50 group-hover:bg-orange-500'
                      }`}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3D PERSPECTIVE DASHBOARD PREVIEW */}
      <section
        id="preview"
        ref={previewRef}
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20"
      >
        <div className="text-center max-w-2xl mx-auto mb-10">
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-stone-900 dark:text-stone-50">
            A calm, high-signal command center
          </h2>
          <p className="mt-2.5 text-sm sm:text-base text-stone-600 dark:text-stone-400">
            Automatic System Default, Light, and Dark modes engineered for both daytime clarity and
            3 AM on-call calm.
          </p>
        </div>

        <div
          style={{
            transform: `perspective(1400px) rotateX(${rotateX}deg) scale(${scale})`,
            transformOrigin: 'center top',
            transition: 'transform 120ms ease-out',
          }}
          className="aw-card rounded-3xl overflow-hidden shadow-2xl shadow-orange-950/10 dark:shadow-black/50"
        >
          {/* Mock Window Chrome */}
          <div className="px-5 py-3 border-b border-line bg-surface-muted/60 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-red-400/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
            </div>
            <span className="text-[11px] font-mono text-stone-500 dark:text-stone-400">
              app.apiwatch.io/dashboard
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live
            </span>
          </div>

          {/* Preview Content Grid */}
          <div className="p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-5 bg-canvas">
            <div className="lg:col-span-8 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'Availability', value: '99.98%', tone: 'emerald' },
                  { label: 'Avg Latency', value: '38 ms', tone: 'orange' },
                  { label: 'Checks / min', value: '4,280', tone: 'stone' },
                  { label: 'Error Budget', value: '94.2%', tone: 'emerald' },
                ].map((kpi) => (
                  <div key={kpi.label} className="aw-card rounded-2xl p-3.5">
                    <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                      {kpi.label}
                    </p>
                    <p
                      className={`text-xl font-extrabold mt-1 ${
                        kpi.tone === 'emerald'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : kpi.tone === 'orange'
                            ? 'text-orange-600 dark:text-orange-400'
                            : 'text-stone-900 dark:text-stone-100'
                      }`}
                    >
                      {kpi.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="aw-card rounded-2xl p-4 sm:p-5">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-orange-500" />
                    <span className="text-xs font-bold text-stone-800 dark:text-stone-100">
                      Global Response Time — Last 24 hours
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-stone-400">7 regions</span>
                </div>
                <div className="flex items-end gap-1.5 h-32">
                  {[
                    38, 42, 40, 44, 52, 49, 43, 39, 41, 47, 56, 48, 42, 38, 36, 41, 45, 50, 44, 39,
                    37, 42, 40, 38,
                  ].map((h, i) => (
                    <div
                      key={i}
                      style={{ height: `${h + 25}%` }}
                      className="flex-1 rounded-t-md bg-gradient-to-t from-orange-500/80 via-amber-400/70 to-emerald-400/65 opacity-90"
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-4 aw-card rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-800 dark:text-stone-100">
                  Core Services
                </span>
                <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                  All Healthy
                </span>
              </div>
              {[
                { name: 'Checkout API', latency: '28 ms', uptime: '100%' },
                { name: 'Identity Edge', latency: '19 ms', uptime: '99.99%' },
                { name: 'Webhook Ingest', latency: '41 ms', uptime: '99.97%' },
                { name: 'Billing Worker', latency: '53 ms', uptime: '99.98%' },
                { name: 'GraphQL Gateway', latency: '34 ms', uptime: '99.99%' },
              ].map((svc) => (
                <div
                  key={svc.name}
                  className="flex items-center justify-between py-2 px-3 rounded-xl bg-surface-muted/50 border border-line/60"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    <span className="text-xs font-semibold truncate text-stone-800 dark:text-stone-200">
                      {svc.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 text-[11px] font-mono shrink-0">
                    <span className="text-stone-500 dark:text-stone-400">{svc.latency}</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                      {svc.uptime}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECURITY & ARCHITECTURE STRIP */}
      <section id="security" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {SECURITY_PILLARS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="aw-card rounded-2xl p-5">
                <div className="inline-flex p-2 rounded-xl bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400 mb-3">
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
                <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                  {item.title}
                </h3>
                <p className="mt-1 text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* CLOSING CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20">
        <div className="relative overflow-hidden rounded-3xl p-8 sm:p-12 lg:p-16 bg-gradient-to-br from-orange-600 via-orange-500 to-amber-500 text-white shadow-2xl shadow-orange-600/20">
          <div className="absolute inset-0 aw-dot-grid opacity-25 pointer-events-none" />
          <div className="relative flex flex-col lg:flex-row items-center justify-between gap-6 text-center lg:text-left">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/18 backdrop-blur-xs mb-3">
                <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                Ready in under 60 seconds
              </div>
              <h2 className="text-3xl sm:text-4xl font-black tracking-tight">
                Ship APIs with calm confidence
              </h2>
              <p className="mt-2.5 text-sm sm:text-base text-orange-50">
                Create your workspace, add your first endpoint, and watch live multi-region probes
                light up immediately.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                to={isAuthenticated ? ROUTES.DASHBOARD : ROUTES.REGISTER}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-bold bg-white text-orange-700 hover:bg-orange-50 shadow-lg transition-all"
              >
                {isAuthenticated ? 'Go to Dashboard' : 'Create Free Workspace'}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                to={ROUTES.LOGIN}
                className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl text-sm font-bold border border-white/40 text-white hover:bg-white/10 transition-all"
              >
                Sign In
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default LandingPage;
