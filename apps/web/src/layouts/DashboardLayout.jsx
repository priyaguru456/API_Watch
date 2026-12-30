/**
 * Dashboard Layout
 * Grouped sidebar navigation, sticky glass top bar with LIVE SSE pill,
 * 3-mode ThemeSwitcher (System Default / Light / Dark), and responsive mobile shell.
 */
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  Code,
  FileText,
  GitBranch,
  GitCommit,
  Globe,
  Keyboard,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Radio,
  Search,
  Server,
  Settings,
  Shield,
  Sparkles,
  Target,
  Terminal,
  TrendingUp,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ROUTES } from '../constants/routes.js';
import { useAuth } from '../hooks/useAuth.js';
import { OrgSwitcher } from '../components/navigation/OrgSwitcher.jsx';
import { CommandPalette } from '../components/navigation/CommandPalette.jsx';
import { ShortcutsHelpModal } from '../components/navigation/ShortcutsHelpModal.jsx';
import { NotificationCenter } from '../components/navigation/NotificationCenter.jsx';
import { NetworkStatusBanner } from '../components/resilience/NetworkStatusBanner.jsx';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { ThemeSwitcher } from '../components/ui/ThemeSwitcher.jsx';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts.js';
import { useEventStream } from '../hooks/useEventStream.js';
import { useIncidents } from '../hooks/useIncidents.js';
import { useFeatureFlag } from '../hooks/useFeatureFlags.js';

export function DashboardLayout() {
  const { user, isAuthenticated, loading, logout } = useAuth();
  const { isConnected } = useEventStream();
  const location = useLocation();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useKeyboardShortcuts({
    onOpenPalette: () => setPaletteOpen(true),
    onToggleShortcuts: () => setShortcutsOpen((v) => !v),
  });

  const { data: incidentData } = useIncidents({ status: 'OPEN' });
  const openIncidentsCount = incidentData?.incidents?.length || incidentData?.total || 0;
  const { enabled: billingPortalEnabled } = useFeatureFlag('billing_portal_v2', false);

  const navGroups = useMemo(
    () => [
      {
        title: 'Overview',
        items: [
          { label: 'Command Center', path: ROUTES.DASHBOARD, icon: LayoutDashboard },
          { label: 'Reliability Insights', path: ROUTES.INSIGHTS, icon: BarChart3 },
          { label: 'Analytics', path: ROUTES.ANALYTICS, icon: TrendingUp },
        ],
      },
      {
        title: 'Monitor',
        items: [
          { label: 'Services', path: ROUTES.SERVICES, icon: Server },
          { label: 'Monitoring', path: ROUTES.MONITORING, icon: Activity },
          { label: 'Deployments', path: ROUTES.DEPLOYMENTS, icon: GitCommit },
          { label: 'Dependency Map', path: ROUTES.DEPENDENCIES, icon: GitBranch },
          { label: 'Infrastructure', path: ROUTES.INFRASTRUCTURE, icon: Server },
          { label: 'Browser Monitors', path: ROUTES.BROWSER_MONITORS, icon: Globe },
        ],
      },
      {
        title: 'Telemetry',
        items: [
          { label: 'Logs Explorer', path: ROUTES.LOGS, icon: Terminal },
          { label: 'Traces', path: ROUTES.TRACES, icon: Activity },
        ],
      },
      {
        title: 'Respond',
        items: [
          {
            label: 'Incidents',
            path: ROUTES.INCIDENTS,
            icon: AlertTriangle,
            badge: openIncidentsCount > 0 ? openIncidentsCount : null,
          },
          { label: 'Alerting', path: ROUTES.ALERTING, icon: Bell },
          { label: 'Reliability Goals', path: ROUTES.SLOS, icon: Target },
          { label: 'Anomalies', path: ROUTES.ANOMALIES, icon: Zap },
          { label: 'Postmortems', path: ROUTES.POSTMORTEMS, icon: FileText },
          { label: 'Runbooks', path: ROUTES.RUNBOOKS, icon: BookOpen },
          { label: 'Status Pages', path: ROUTES.STATUS_PAGES, icon: Radio },
        ],
      },
      {
        title: 'Automate',
        items: [
          { label: 'Workflows', path: ROUTES.WORKFLOWS, icon: Layers },
          { label: 'Automations', path: ROUTES.AUTOMATIONS, icon: Zap },
          { label: 'Studio', path: ROUTES.STUDIO, icon: Code },
        ],
      },
      {
        title: 'Workspace',
        items: [
          { label: 'AI Copilot & Usage', path: ROUTES.AI_USAGE, icon: Sparkles },
          { label: 'Plan & Usage', path: ROUTES.USAGE, icon: BarChart3 },
          ...(user?.isPlatformAdmin
            ? [{ label: 'Platform Admin', path: ROUTES.PLATFORM_ADMIN, icon: Shield }]
            : []),
          { label: 'Settings & Team', path: ROUTES.SETTINGS, icon: Settings },
        ],
      },
    ],
    [billingPortalEnabled, openIncidentsCount, user?.isPlatformAdmin]
  );

  const activeLabel = useMemo(() => {
    for (const group of navGroups) {
      for (const item of group.items) {
        if (location.pathname === item.path || location.pathname.startsWith(`${item.path}/`)) {
          return { group: group.title, label: item.label };
        }
      }
    }
    return { group: 'Workspace', label: 'APIWatch' };
  }, [location.pathname, navGroups]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-canvas">
        <div className="w-full max-w-md space-y-3">
          <Skeleton className="h-8 w-48 mx-auto" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`${ROUTES.LOGIN}?redirect=${redirect}`} replace />;
  }

  return (
    <div className="flex h-screen bg-canvas text-ink overflow-hidden">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-stone-950/50 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        aria-label="Primary navigation"
        className={`fixed inset-y-0 left-0 z-50 w-64 border-r border-line bg-surface flex flex-col shrink-0 transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="p-4 border-b border-line">
          <div className="flex items-center justify-between mb-3">
            <Link to={ROUTES.HOME} className="flex items-center gap-2.5 group">
              <div className="p-1.5 rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 text-white shadow-sm shadow-orange-600/25">
                <Activity className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
              <span className="font-extrabold text-lg tracking-tight text-stone-900 dark:text-stone-100">
                API<span className="text-orange-600 dark:text-orange-400">Watch</span>
              </span>
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="lg:hidden p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Org Switcher */}
          <OrgSwitcher />

          {/* Command Palette Trigger */}
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Open command palette"
            className="mt-2.5 w-full flex items-center justify-between px-3 py-1.5 rounded-xl border border-line bg-surface-muted/70 text-xs text-stone-500 dark:text-stone-400 hover:border-orange-300 dark:hover:border-orange-500/40 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Search or jump...</span>
            </span>
            <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded-md bg-surface border border-line">
              ⌘K
            </kbd>
          </button>
        </div>

        {/* Grouped Navigation Menu */}
        <nav className="flex-1 p-3 space-y-4 overflow-y-auto">
          {navGroups.map((group) => (
            <div key={group.title} className="space-y-0.5">
              <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500">
                {group.title}
              </p>
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = location.pathname === item.path;
                return (
                  <NavLink
                    key={`${group.title}-${item.label}`}
                    to={item.path}
                    className={`flex items-center justify-between px-3 py-2 text-xs font-medium rounded-xl transition-all ${
                      isActive
                        ? 'bg-gradient-to-r from-orange-500 to-orange-600 text-white shadow-sm shadow-orange-600/20'
                        : 'text-stone-600 dark:text-stone-400 hover:bg-surface-muted hover:text-stone-900 dark:hover:text-stone-100'
                    }`}
                  >
                    <div className="flex items-center min-w-0">
                      <Icon
                        className={`h-4 w-4 mr-2.5 shrink-0 ${
                          isActive ? 'text-white' : 'text-stone-400 dark:text-stone-500'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </div>
                    {item.badge !== null && item.badge !== undefined && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                          isActive ? 'bg-white/25 text-white' : 'bg-red-500 text-white'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Footer: 3-Mode Theme Switcher, Shortcuts & User Profile */}
        <div className="p-3 border-t border-line space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <ThemeSwitcher showLabels className="w-full justify-between" />
          </div>

          <div className="flex items-center justify-between px-1">
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts help"
              title="Keyboard shortcuts (?)"
              className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-surface-muted cursor-pointer"
            >
              <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Shortcuts (?)</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-surface-muted/70 border border-line/70">
            <div className="flex items-center gap-2.5 truncate">
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center font-bold text-xs text-white shrink-0 shadow-xs">
                {user?.name?.charAt(0)?.toUpperCase() || 'U'}
              </div>
              <div className="truncate">
                <p className="text-xs font-semibold truncate leading-tight text-stone-900 dark:text-stone-100">
                  {user?.name || 'Engineer'}
                </p>
                {user?.email && (
                  <p className="text-[10px] text-stone-500 dark:text-stone-400 truncate">
                    {user.email}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              className="p-1.5 text-stone-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer shrink-0"
              title="Sign Out"
              aria-label="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col h-screen overflow-hidden min-w-0">
        <NetworkStatusBanner />

        {/* Sticky Top Header Bar */}
        <header className="h-14 px-4 sm:px-6 border-b border-line bg-surface/90 backdrop-blur-md flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="lg:hidden p-2 rounded-xl text-stone-600 dark:text-stone-300 hover:bg-surface-muted"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs truncate">
              <span className="text-stone-400 dark:text-stone-500 font-medium">
                {activeLabel.group}
              </span>
              <span className="text-stone-300 dark:text-stone-600">/</span>
              <span className="font-bold text-stone-900 dark:text-stone-100 truncate">
                {activeLabel.label}
              </span>
            </div>
            <span className="sm:hidden font-extrabold text-sm tracking-tight text-stone-900 dark:text-stone-100">
              API<span className="text-orange-600 dark:text-orange-400">Watch</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Live SSE status pill (Emerald strictly for live health) */}
            <div
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                isConnected
                  ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-200/80 dark:border-emerald-500/30'
                  : 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-200/80 dark:border-amber-500/30'
              }`}
              title={
                isConnected ? 'Connected to live SSE event stream' : 'Reconnecting to SSE stream...'
              }
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                }`}
              />
              <span>{isConnected ? 'LIVE' : 'SYNCING'}</span>
            </div>

            <NotificationCenter />

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open command palette"
              className="lg:hidden p-2 rounded-xl text-stone-600 dark:text-stone-300 hover:bg-surface-muted"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <Outlet />
        </div>
      </main>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />
      <ShortcutsHelpModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}

export default DashboardLayout;
