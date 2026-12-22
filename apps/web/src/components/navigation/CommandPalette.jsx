import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Command } from 'cmdk';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Clock,
  Edit3,
  GitCommit,
  Keyboard,
  LayoutDashboard,
  Maximize2,
  Moon,
  Plus,
  Search,
  Server,
  Settings,
  Sun,
} from 'lucide-react';
import { searchApi } from '../../services/search.api.js';
import { incidentsApi } from '../../services/incidents.api.js';
import { useTheme } from '../../context/ThemeContext.jsx';
import { ROUTES } from '../../constants/routes.js';

const RECENT_KEY = 'apiwatch_recent_palette_items';

const NAV_PAGES = [
  {
    id: 'nav-dashboard',
    title: 'Go to Command Center',
    path: ROUTES.DASHBOARD,
    icon: LayoutDashboard,
  },
  { id: 'nav-services', title: 'Go to Services', path: ROUTES.SERVICES, icon: Server },
  {
    id: 'nav-monitoring',
    title: 'Go to Real-Time Monitoring',
    path: ROUTES.MONITORING,
    icon: Activity,
  },
  { id: 'nav-incidents', title: 'Go to Incidents', path: ROUTES.INCIDENTS, icon: AlertTriangle },
  { id: 'nav-deployments', title: 'Go to Deployments', path: ROUTES.DEPLOYMENTS, icon: GitCommit },
  { id: 'nav-slos', title: 'Go to SLOs & Budgets', path: ROUTES.SLOS, icon: Activity },
  { id: 'nav-logs', title: 'Go to Logs Explorer', path: ROUTES.LOGS, icon: Activity },
  { id: 'nav-traces', title: 'Go to Traces', path: ROUTES.TRACES, icon: Activity },
  {
    id: 'nav-infrastructure',
    title: 'Go to Infrastructure',
    path: ROUTES.INFRASTRUCTURE,
    icon: Server,
  },
  {
    id: 'nav-settings',
    title: 'Go to Settings & Preferences',
    path: ROUTES.SETTINGS,
    icon: Settings,
  },
];

export function CommandPalette({ open, onOpenChange, onOpenShortcuts }) {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState({
    services: [],
    incidents: [],
    dashboards: [],
    runbooks: [],
    settings: [],
  });
  const [recent, setRecent] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = setTimeout(() => {
      searchApi
        .search(query, 10)
        .then((res) => {
          const searchResults = res?.results || res?.data?.results;
          if (active && searchResults) {
            setResults(searchResults);
          }
        })
        .catch(() => {});
    }, 120);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query]);

  const recordRecent = (item) => {
    const next = [item, ...recent.filter((r) => r.path !== item.path)].slice(0, 6);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  };

  const go = (path, title, type = 'page') => {
    recordRecent({ path, title, type });
    onOpenChange(false);
    setQuery('');
    navigate(path);
  };

  const handleAckFirstIncident = async () => {
    const openInc = results.incidents?.find(
      (i) => i.status !== 'ACKNOWLEDGED' && i.status !== 'RESOLVED'
    );
    if (openInc) {
      await incidentsApi.updateStatus(openInc.id, 'ACKNOWLEDGED').catch(() => {});
      go(openInc.path, openInc.title, 'incident');
    } else {
      go(ROUTES.INCIDENTS, 'Incidents', 'page');
    }
  };

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="Global Command Palette"
      className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] bg-black/50 p-4"
    >
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <Command.Input
            value={query}
            onValueChange={setQuery}
            placeholder="Search services, incidents, dashboards, runbooks, or type a command..."
            aria-label="Command palette search"
            className="w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none"
          />
          <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
            ESC
          </kbd>
        </div>

        <Command.List className="max-h-[55vh] overflow-y-auto p-2 text-xs">
          <Command.Empty className="py-8 text-center text-slate-400">
            No matching results or commands.
          </Command.Empty>

          {!query && recent.length > 0 && (
            <Command.Group
              heading="Recent"
              className="px-1 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400"
            >
              {recent.map((item) => (
                <Command.Item
                  key={`recent-${item.path}`}
                  value={`recent ${item.title}`}
                  onSelect={() => go(item.path, item.title, item.type)}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl cursor-pointer text-slate-700 dark:text-slate-200 aria-selected:bg-indigo-600 aria-selected:text-white"
                >
                  <Clock className="w-3.5 h-3.5 shrink-0 opacity-70" />
                  <span className="truncate font-medium">{item.title}</span>
                </Command.Item>
              ))}
            </Command.Group>
          )}

          <Command.Group
            heading="Actions"
            className="px-1 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400"
          >
            <Command.Item
              value="create service new monitor"
              onSelect={() => go(`${ROUTES.SERVICES}?create=1`, 'Create Service')}
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl cursor-pointer text-slate-700 dark:text-slate-200 aria-selected:bg-indigo-600 aria-selected:text-white"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Create Service</span>
            </Command.Item>
            <Command.Item
              value="acknowledge incident"
              onSelect={handleAckFirstIncident}
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl cursor-pointer text-slate-700 dark:text-slate-200 aria-selected:bg-indigo-600 aria-selected:text-white"
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Acknowledge Incident</span>
            </Command.Item>
            <Command.Item
              value="switch theme toggle dark light mode"
              onSelect={() => {
                toggleTheme();
                onOpenChange(false);
              }}
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl cursor-pointer text-slate-700 dark:text-slate-200 aria-selected:bg-indigo-600 aria-selected:text-white"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Moon className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>Switch Theme ({theme === 'dark' ? 'Light' : 'Dark'})</span>
            </Command.Item>
            <Command.Item
              value="toggle dashboard edit mode"
              onSelect={() => {
                window.dispatchEvent(new CustomEvent('apiwatch:toggle-dashboard-edit'));
                onOpenChange(false);
              }}
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl cursor-pointer text-slate-700 dark:text-slate-200 aria-selected:bg-indigo-600 aria-selected:text-white"
            >
              <Edit3 className="w-3.5 h-3.5 shrink-0" />
              <span>Toggle Dashboard Edit Mode</span>
            </Command.Item>
            <Command.Item
              value="tv kiosk mode fullscreen"
              onSelect={() => {
                window.dispatchEvent(new CustomEvent('apiwatch:toggle-kiosk'));
                onOpenChange(false);
              }}
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl cursor-pointer text-slate-700 dark:text-slate-200 aria-selected:bg-indigo-600 aria-selected:text-white"
            >
              <Maximize2 className="w-3.5 h-3.5 shrink-0" />
              <span>Toggle TV / Kiosk Mode</span>
            </Command.Item>
            <Command.Item
              value="keyboard shortcuts help"
              onSelect={() => {
                onOpenChange(false);
                onOpenShortcuts?.();
              }}
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl cursor-pointer text-slate-700 dark:text-slate-200 aria-selected:bg-indigo-600 aria-selected:text-white"
            >
              <Keyboard className="w-3.5 h-3.5 shrink-0" />
              <span>Show Keyboard Shortcuts (?)</span>
            </Command.Item>
          </Command.Group>

          <Command.Group
            heading="Pages"
            className="px-1 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400"
          >
            {NAV_PAGES.map((p) => {
              const Icon = p.icon;
              return (
                <Command.Item
                  key={p.id}
                  value={p.title}
                  onSelect={() => go(p.path, p.title)}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl cursor-pointer text-slate-700 dark:text-slate-200 aria-selected:bg-indigo-600 aria-selected:text-white"
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{p.title}</span>
                </Command.Item>
              );
            })}
          </Command.Group>

          {results.dashboards?.length > 0 && (
            <Command.Group
              heading="Dashboards"
              className="px-1 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400"
            >
              {results.dashboards.map((d) => (
                <Command.Item
                  key={`dash-${d.id}`}
                  value={`dashboard ${d.title} ${d.subtitle}`}
                  onSelect={() => go(d.path, d.title, 'dashboard')}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl cursor-pointer text-slate-700 dark:text-slate-200 aria-selected:bg-indigo-600 aria-selected:text-white"
                >
                  <span className="flex items-center gap-2 truncate">
                    <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-medium">{d.title}</span>
                  </span>
                  <span className="text-[10px] opacity-70 shrink-0">{d.subtitle}</span>
                </Command.Item>
              ))}
            </Command.Group>
          )}

          {results.services?.length > 0 && (
            <Command.Group
              heading="Services"
              className="px-1 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400"
            >
              {results.services.map((s) => (
                <Command.Item
                  key={`svc-${s.id}`}
                  value={`service ${s.title} ${s.subtitle}`}
                  onSelect={() => go(s.path, s.title, 'service')}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl cursor-pointer text-slate-700 dark:text-slate-200 aria-selected:bg-indigo-600 aria-selected:text-white"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Server className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-medium">{s.title}</span>
                  </span>
                  <span className="text-[10px] opacity-70 shrink-0">{s.subtitle}</span>
                </Command.Item>
              ))}
            </Command.Group>
          )}

          {results.incidents?.length > 0 && (
            <Command.Group
              heading="Incidents"
              className="px-1 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400"
            >
              {results.incidents.map((inc) => (
                <Command.Item
                  key={`inc-${inc.id}`}
                  value={`incident ${inc.title} ${inc.subtitle}`}
                  onSelect={() => go(inc.path, inc.title, 'incident')}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl cursor-pointer text-slate-700 dark:text-slate-200 aria-selected:bg-indigo-600 aria-selected:text-white"
                >
                  <span className="flex items-center gap-2 truncate">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-medium">{inc.title}</span>
                  </span>
                  <span className="text-[10px] opacity-70 shrink-0">{inc.subtitle}</span>
                </Command.Item>
              ))}
            </Command.Group>
          )}

          {results.runbooks?.length > 0 && (
            <Command.Group
              heading="Runbooks"
              className="px-1 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400"
            >
              {results.runbooks.map((rb) => (
                <Command.Item
                  key={`rb-${rb.id}`}
                  value={`runbook ${rb.title} ${rb.subtitle}`}
                  onSelect={() => go(rb.path, rb.title, 'runbook')}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl cursor-pointer text-slate-700 dark:text-slate-200 aria-selected:bg-indigo-600 aria-selected:text-white"
                >
                  <span className="flex items-center gap-2 truncate">
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-medium">{rb.title}</span>
                  </span>
                  <span className="text-[10px] opacity-70 shrink-0">{rb.subtitle}</span>
                </Command.Item>
              ))}
            </Command.Group>
          )}

          {results.settings?.length > 0 && (
            <Command.Group
              heading="Settings"
              className="px-1 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400"
            >
              {results.settings.map((st) => (
                <Command.Item
                  key={`st-${st.id}`}
                  value={`settings ${st.title} ${st.subtitle}`}
                  onSelect={() => go(st.path, st.title, 'settings')}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl cursor-pointer text-slate-700 dark:text-slate-200 aria-selected:bg-indigo-600 aria-selected:text-white"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Settings className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-medium">{st.title}</span>
                  </span>
                  <span className="text-[10px] opacity-70 shrink-0">{st.subtitle}</span>
                </Command.Item>
              ))}
            </Command.Group>
          )}
        </Command.List>
      </div>
    </Command.Dialog>
  );
}

export default CommandPalette;
