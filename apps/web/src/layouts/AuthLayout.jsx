/**
 * Auth Layout — Ultra Pro Max Split-Screen
 * Left: Live 3D orbital probe canvas + reliability highlights.
 * Right: Crisp frosted auth card with 3-mode ThemeSwitcher and Back to Home link.
 */
import { Activity, ArrowLeft, CheckCircle2, Globe2, ShieldCheck, Zap } from 'lucide-react';
import { Link, Outlet } from 'react-router-dom';
import { Globe3DCanvas } from '../components/landing/Globe3DCanvas.jsx';
import { ThemeSwitcher } from '../components/ui/ThemeSwitcher.jsx';
import { ROUTES } from '../constants/routes.js';

const HIGHLIGHTS = [
  {
    icon: Globe2,
    title: '7 Global Probe Regions',
    desc: 'Sub-second HTTP, API & synthetic browser checks worldwide.',
  },
  {
    icon: Zap,
    title: 'Instant Incident Response',
    desc: 'Smart correlation, automated runbooks & AI-assisted root cause.',
  },
  {
    icon: ShieldCheck,
    title: 'Isolated & Secure',
    desc: 'Dedicated workspace isolation, protected checks, and encrypted secrets.',
  },
];

export function AuthLayout() {
  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-canvas text-ink">
      {/* Left 3D Visual Panel (Desktop) */}
      <aside className="hidden lg:flex lg:col-span-6 xl:col-span-7 relative flex-col justify-between p-10 xl:p-14 overflow-hidden border-r border-line bg-gradient-to-br from-[#fff5eb] via-[#fffbf7] to-[#effbf5] dark:from-[#1f1611] dark:via-[#120f0d] dark:to-[#0d1915]">
        <div className="absolute inset-0 aw-dot-grid opacity-60 pointer-events-none" />
        <div
          className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-orange-400/20 blur-3xl pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute -bottom-28 -right-20 w-96 h-96 rounded-full bg-emerald-400/18 blur-3xl pointer-events-none"
          aria-hidden="true"
        />

        {/* Brand */}
        <div className="relative z-10 flex items-center justify-between">
          <Link to={ROUTES.HOME} className="inline-flex items-center gap-2.5 group">
            <div className="p-2 rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 text-white shadow-md shadow-orange-600/25">
              <Activity className="h-5 w-5" aria-hidden="true" />
            </div>
            <span className="font-extrabold text-xl tracking-tight text-stone-900 dark:text-stone-100">
              API<span className="text-orange-600 dark:text-orange-400">Watch</span>
            </span>
          </Link>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50/90 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            99.98% Uptime Live
          </span>
        </div>

        {/* Center 3D Globe */}
        <div className="relative z-10 my-6 flex flex-col items-center">
          <div className="w-full max-w-[400px] h-[300px] xl:h-[340px]">
            <Globe3DCanvas showLabels={false} compact />
          </div>
          <div className="text-center max-w-md mt-2">
            <h2 className="text-2xl xl:text-3xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100 leading-tight">
              Know before your <span className="aw-text-gradient">users notice</span>
            </h2>
            <p className="mt-2.5 text-sm text-stone-600 dark:text-stone-400">
              Unified uptime probes, OpenTelemetry logs &amp; traces, SLO burn rates, and incident
              workflows built for modern engineering teams.
            </p>
          </div>
        </div>

        {/* Bottom Highlights */}
        <div className="relative z-10 grid grid-cols-3 gap-3">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="aw-glass rounded-2xl p-3.5 transition-transform hover:-translate-y-0.5"
              >
                <div className="inline-flex p-1.5 rounded-lg bg-orange-50 dark:bg-orange-500/15 text-orange-600 dark:text-orange-400 mb-2">
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
                <p className="text-xs font-bold text-stone-900 dark:text-stone-100">{item.title}</p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 leading-snug">
                  {item.desc}
                </p>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Right Auth Form Panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-between p-5 sm:p-8 lg:p-10 relative">
        <div className="flex items-center justify-between gap-3">
          <Link
            to={ROUTES.HOME}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-400 hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Home</span>
          </Link>
          <ThemeSwitcher showLabels />
        </div>

        <div className="w-full max-w-md mx-auto my-8">
          <div className="flex lg:hidden items-center justify-center gap-2 mb-6">
            <div className="p-2 rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 text-white shadow-sm shadow-orange-600/25">
              <Activity className="h-5 w-5" aria-hidden="true" />
            </div>
            <span className="text-xl font-extrabold tracking-tight">
              API<span className="text-orange-600 dark:text-orange-400">Watch</span>
            </span>
          </div>

          <div className="aw-card rounded-3xl p-6 sm:p-8 animate-aw-fade-up">
            <Outlet />
          </div>
        </div>

        <div className="flex items-center justify-center gap-2 text-[11px] text-stone-500 dark:text-stone-400">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
          <span>
            Protected by encrypted password hashing, secure sessions &amp; optional two-factor
            authentication
          </span>
        </div>
      </div>
    </div>
  );
}

export default AuthLayout;
