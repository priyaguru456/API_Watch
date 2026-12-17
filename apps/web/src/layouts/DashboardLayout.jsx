/**
 * Dashboard Layout
 * Application shell with sidebar navigation, organization switcher, theme toggle,
 * live SSE status indicator, and responsive main content area.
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
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Radio,
  Server,
  Settings,
  Sparkles,
  Sun,
  Target,
  Terminal,
  TrendingUp,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ROUTES } from '../constants/routes.js';
import { useAuth } from '../hooks/useAuth.js';
import { useTheme } from '../context/ThemeContext.jsx';
import { OrgSwitcher } from '../components/navigation/OrgSwitcher.jsx';
import { CommandPalette } from '../components/navigation/CommandPalette.jsx';
import { ShortcutsHelpModal } from '../components/navigation/ShortcutsHelpModal.jsx';
import { NotificationCenter } from '../components/navigation/NotificationCenter.jsx';
import { NetworkStatusBanner } from '../components/resilience/NetworkStatusBanner.jsx';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts.js';
import { useEventStream } from '../hooks/useEventStream.js';
import { useIncidents } from '../hooks/useIncidents.js';
import { useFeatureFlag } from '../hooks/useFeatureFlags.js';
import { Keyboard, Search, Shield } from 'lucide-react';

export function DashboardLayout() {
  const { user, isAuthenticated, loading, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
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

  // Fetch active incidents count for badge
  const { data: incidentData } = useIncidents({ status: 'OPEN' });
  const openIncidentsCount = incidentData?.incidents?.length || incidentData?.total || 0;
  const { enabled: billingPortalEnabled } = useFeatureFlag('billing_portal_v2', false);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950">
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

  const navItems = [
    { label: 'Command Center', path: ROUTES.DASHBOARD, icon: LayoutDashboard },
    { label: 'Services', path: ROUTES.SERVICES, icon: Server },
    { label: 'Monitoring', path: ROUTES.MONITORING, icon: Activity },
    { label: 'Deployments', path: ROUTES.DEPLOYMENTS, icon: GitCommit },
    { label: 'Dependency Map', path: ROUTES.DEPENDENCIES, icon: GitBranch },
    { label: 'Logs Explorer', path: ROUTES.LOGS, icon: Terminal },
    { label: 'Traces', path: ROUTES.TRACES, icon: Activity },
    { label: 'Infrastructure', path: ROUTES.INFRASTRUCTURE, icon: Server },
    { label: 'Workflows', path: ROUTES.WORKFLOWS, icon: Layers },
    { label: 'Browser Monitors', path: ROUTES.BROWSER_MONITORS, icon: Globe },
    { label: 'Automations', path: ROUTES.AUTOMATIONS, icon: Zap },
    { label: 'Studio', path: ROUTES.STUDIO, icon: Code },
    { label: 'SLOs & Budgets', path: ROUTES.SLOS, icon: Target },
    { label: 'Anomalies', path: ROUTES.ANOMALIES, icon: Zap },
    { label: 'Status Pages', path: ROUTES.STATUS_PAGES, icon: Radio },
    {
      label: 'Incidents',
      path: ROUTES.INCIDENTS,
      icon: AlertTriangle,
      badge: openIncidentsCount > 0 ? openIncidentsCount : null,
    },
    { label: 'Postmortems', path: ROUTES.POSTMORTEMS, icon: FileText },
    { label: 'Runbooks', path: ROUTES.RUNBOOKS, icon: BookOpen },
    { label: 'Reliability Insights', path: ROUTES.INSIGHTS, icon: BarChart3 },
    { label: 'Analytics', path: ROUTES.ANALYTICS, icon: TrendingUp },
    { label: 'Alerting', path: ROUTES.ALERTING, icon: Bell },
    { label: 'AI Copilot & Usage', path: ROUTES.AI_USAGE, icon: Sparkles },
    { label: 'Plan & Usage', path: ROUTES.USAGE, icon: BarChart3 },
    ...(billingPortalEnabled
      ? [{ label: 'Billing Portal V2', path: ROUTES.USAGE, icon: Users }]
      : []),
    ...(user?.isPlatformAdmin
      ? [{ label: 'Platform Admin', path: ROUTES.PLATFORM_ADMIN, icon: Shield }]
      : []),
    { label: 'Settings & Team', path: ROUTES.SETTINGS, icon: Settings },
  ];

  return (
    <div className="flex h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        aria-label="Primary navigation"
        className={`fixed inset-y-0 left-0 z-50 w-64 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col shrink-0 transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center space-x-2">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white">
                <Activity className="h-5 w-5" />
              </div>
              <span className="font-bold text-lg tracking-tight bg-gradient-to-r from-indigo-600 to-violet-500 bg-clip-text text-transparent">
                APIWatch
              </span>
            </div>
            {/* Live SSE status indicator */}
            <div
              className={`flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide border ${
                isConnected
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900'
                  : 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-900'
              }`}
              title={
                isConnected
                  ? 'Connected to live Redis SSE event stream'
                  : 'Reconnecting to SSE stream...'
              }
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                }`}
              />
              <span>{isConnected ? 'LIVE' : 'SYNCING'}</span>
            </div>
          </div>

          {/* Org Switcher */}
          <OrgSwitcher />

          {/* Command Palette Trigger */}
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Open command palette"
            className="mt-2.5 w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 hover:border-indigo-400 transition-colors"
          >
            <span className="flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5" />
              <span>Search or jump...</span>
            </span>
            <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
              ⌘K
            </kbd>
          </button>
        </div>

        {/* Navigation Menu */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={`flex items-center justify-between px-3 py-2 text-xs font-medium rounded-xl transition-all ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <div className="flex items-center">
                  <Icon
                    className={`h-4 w-4 mr-2.5 ${isActive ? 'text-white' : 'text-slate-400'}`}
                  />
                  {item.label}
                </div>
                {item.badge !== null && item.badge !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      isActive ? 'bg-white/20 text-white' : 'bg-red-500 text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Footer: Theme Toggle & User Info */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          {/* Quick Actions: Notifications & Shortcuts */}
          <div className="flex items-center justify-between px-1">
            <NotificationCenter />
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts help"
              title="Keyboard shortcuts (?)"
              className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span>Shortcuts (?)</span>
            </button>
          </div>
          {/* Theme toggle bar */}
          <div className="flex items-center justify-between p-2 rounded-xl bg-slate-100 dark:bg-slate-800/50 text-xs">
            <span className="text-slate-500 dark:text-slate-400 flex items-center font-medium">
              {theme === 'dark' ? (
                <Moon className="w-3.5 h-3.5 mr-1.5 text-indigo-400" />
              ) : (
                <Sun className="w-3.5 h-3.5 mr-1.5 text-amber-500" />
              )}
              {theme === 'dark' ? 'Dark Mode' : 'Light Mode'}
            </span>
            <button
              onClick={toggleTheme}
              className="p-1 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors"
              title="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          {/* User profile & Logout */}
          <div className="flex items-center justify-between px-2 pt-1">
            <div className="flex items-center space-x-2 truncate">
              <div className="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center font-bold text-xs text-slate-700 dark:text-slate-200 shrink-0">
                {user?.name?.charAt(0)?.toUpperCase() || 'U'}
              </div>
              <div className="truncate">
                <p className="text-xs font-semibold truncate leading-tight text-slate-900 dark:text-slate-100">
                  {user?.name || 'Engineer'}
                </p>
                <p className="text-[10px] text-slate-400 truncate">
                  {user?.email || 'user@apiwatch.local'}
                </p>
              </div>
            </div>
            <button
              onClick={logout}
              className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
              title="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col h-screen overflow-hidden min-w-0">
        <NetworkStatusBanner />
        {/* Mobile Header Bar */}
        <div className="lg:hidden flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <span className="font-bold text-sm tracking-tight text-indigo-600 dark:text-indigo-400">
            APIWatch
          </span>
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Open command palette"
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Search className="w-4 h-4" />
          </button>
        </div>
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
