import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ResponsiveGridLayout, useContainerWidth } from 'react-grid-layout';
import {
  Copy,
  Download,
  Edit3,
  Eye,
  History,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  Save,
  Settings,
  Share2,
  Trash2,
  Upload,
} from 'lucide-react';
import { dashboardsApi } from '../../services/dashboards.api.js';
import { incidentsApi } from '../../services/incidents.api.js';
import { useServices } from '../../hooks/useServices.js';
import { usePreferences } from '../../context/PreferencesContext.jsx';
import { WIDGET_LIST, WIDGET_REGISTRY } from './widgets/widgetRegistry.js';
import { formatEnvironment, formatTimeRange, formatVisibility } from '../../utils/formatters.js';
import { WidgetRenderer } from './widgets/WidgetRenderer.jsx';
import { WidgetErrorBoundary } from './widgets/WidgetErrorBoundary.jsx';
import { WidgetSettingsDrawer } from './components/WidgetSettingsDrawer.jsx';
import { ShareDashboardModal } from './components/ShareDashboardModal.jsx';
import { VersionHistoryDrawer } from './components/VersionHistoryDrawer.jsx';
import { SafeToDeployWidget } from '../../components/deploy-gate/SafeToDeployWidget.jsx';

const TIME_RANGES = ['1h', '6h', '24h', '7d', '30d', '90d'];
const REFRESH_OPTIONS = [
  { value: 0, label: 'Auto-refresh: Off' },
  { value: 15, label: '15s' },
  { value: 30, label: '30s' },
  { value: 60, label: '1m' },
  { value: 300, label: '5m' },
];

export function DashboardPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { preferences } = usePreferences();
  const { data: servicesData } = useServices();
  const services = useMemo(
    () => servicesData?.services || (Array.isArray(servicesData) ? servicesData : []),
    [servicesData]
  );

  const [dashboards, setDashboards] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [activeDashboard, setActiveDashboard] = useState(null);
  const [layout, setLayout] = useState([]);
  const [variables, setVariables] = useState({ environment: '', group: '', tag: '', service: '' });
  const [timeRange, setTimeRange] = useState(preferences.defaultTimeRange || '24h');
  const [refreshInterval, setRefreshInterval] = useState(0);
  const [dashboardName, setDashboardName] = useState('Command Center');

  const [isEditing, setIsEditing] = useState(false);
  const [isKiosk, setIsKiosk] = useState(false);
  const [showAddWidget, setShowAddWidget] = useState(false);
  const [showNewModal, setShowNewModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newTemplate, setNewTemplate] = useState('sre');
  const [selectedWidgetId, setSelectedWidgetId] = useState(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const [widgetResults, setWidgetResults] = useState({});
  const [queryLoading, setQueryLoading] = useState(false);
  const [incidentSummary, setIncidentSummary] = useState({
    alertsAvoided: 0,
    openCount: 0,
    openIncidents: [],
  });
  const importInputRef = useRef(null);

  const { width, containerRef, mounted } = useContainerWidth({ initialWidth: 1200 });

  const loadDashboardList = useCallback(async () => {
    try {
      const [listRes, tplRes, metricsRes, openRes] = await Promise.all([
        dashboardsApi.list(),
        dashboardsApi.getTemplates(),
        incidentsApi.getMetrics().catch(() => null),
        incidentsApi.getAll({ limit: 5 }).catch(() => null),
      ]);
      const mData = metricsRes?.metrics || metricsRes?.data?.metrics;
      const openList = openRes?.incidents || openRes?.data?.incidents;
      if (mData || openList) {
        const active = (openList || []).filter((i) => i.status !== 'RESOLVED');
        setIncidentSummary({
          alertsAvoided: mData?.alertsAvoided ?? 0,
          openCount: mData?.openCount ?? active.length,
          openIncidents: active,
        });
      }
      const list = listRes?.dashboards || listRes?.data?.dashboards || [];
      const tpls = tplRes?.templates || tplRes?.data?.templates || [];
      setDashboards(list);
      setTemplates(tpls);

      const requestedId = searchParams.get('id');
      const target = (requestedId && list.find((d) => d.id === requestedId)) || list[0];
      if (target) {
        setActiveDashboard(target);
        setDashboardName(target.name);
        setLayout(Array.isArray(target.layout) ? target.layout : []);
        setVariables({
          environment: '',
          group: '',
          tag: '',
          service: '',
          ...(target.variables || {}),
        });
        setTimeRange(target.timeRange || preferences.defaultTimeRange || '24h');
        setRefreshInterval(target.refreshInterval || 0);
      } else if (tpls.length > 0) {
        // Fallback to SRE template in-memory until user saves
        const sre = tpls[0];
        setActiveDashboard(null);
        setDashboardName(sre.name);
        setLayout(sre.layout || []);
        setVariables({
          environment: '',
          group: '',
          tag: '',
          service: '',
          ...(sre.variables || {}),
        });
        setTimeRange(sre.timeRange || '24h');
        setRefreshInterval(sre.refreshInterval || 0);
      }
    } catch {
      // Handled gracefully
    }
  }, [searchParams, preferences.defaultTimeRange]);

  useEffect(() => {
    loadDashboardList();
  }, [loadDashboardList]);

  // Listen for global custom events from Command Palette
  useEffect(() => {
    const onToggleEdit = () => setIsEditing((v) => !v);
    const onToggleKiosk = () => setIsKiosk((v) => !v);
    window.addEventListener('apiwatch:toggle-dashboard-edit', onToggleEdit);
    window.addEventListener('apiwatch:toggle-kiosk', onToggleKiosk);
    return () => {
      window.removeEventListener('apiwatch:toggle-dashboard-edit', onToggleEdit);
      window.removeEventListener('apiwatch:toggle-kiosk', onToggleKiosk);
    };
  }, []);

  // Esc exits kiosk mode
  useEffect(() => {
    if (!isKiosk) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setIsKiosk(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isKiosk]);

  // Batched widget query execution
  const fetchWidgets = useCallback(async () => {
    if (!layout.length) {
      setWidgetResults({});
      return;
    }
    setQueryLoading(true);
    try {
      const res = await dashboardsApi.queryBatch({
        widgets: layout.map((w) => ({
          id: w.i,
          widgetType: w.widgetType,
          config: w.config || {},
        })),
        variables,
        timeRange,
      });
      const map = {};
      for (const r of res?.results || res?.data?.results || []) {
        map[r.id] = r;
      }
      setWidgetResults(map);
    } catch {
      // Individual widgets remain isolated
    } finally {
      setQueryLoading(false);
    }
  }, [layout, variables, timeRange]);

  useEffect(() => {
    fetchWidgets();
  }, [fetchWidgets]);

  // Auto-refresh interval
  useEffect(() => {
    if (!refreshInterval || refreshInterval <= 0) return;
    const timer = setInterval(fetchWidgets, refreshInterval * 1000);
    return () => clearInterval(timer);
  }, [refreshInterval, fetchWidgets]);

  const selectDashboard = (d) => {
    setActiveDashboard(d);
    setDashboardName(d.name);
    setLayout(Array.isArray(d.layout) ? d.layout : []);
    setVariables({ environment: '', group: '', tag: '', service: '', ...(d.variables || {}) });
    setTimeRange(d.timeRange || '24h');
    setRefreshInterval(d.refreshInterval || 0);
    setSearchParams({ id: d.id });
    setIsEditing(false);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      if (activeDashboard?.id) {
        const res = await dashboardsApi.update(activeDashboard.id, {
          name: dashboardName,
          layout,
          variables,
          timeRange,
          refreshInterval,
        });
        const updated = res?.dashboard || res?.data?.dashboard;
        if (updated) {
          setActiveDashboard(updated);
          setDashboards((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
        }
      } else {
        const res = await dashboardsApi.create({
          name: dashboardName || 'My Dashboard',
          visibility: 'PRIVATE',
          layout,
          variables,
          timeRange,
          refreshInterval,
        });
        const created = res?.dashboard || res?.data?.dashboard;
        if (created) {
          setActiveDashboard(created);
          setDashboards((prev) => [created, ...prev]);
          setSearchParams({ id: created.id });
        }
      }
      setIsEditing(false);
      setStatusMessage('Dashboard saved');
      setTimeout(() => setStatusMessage(''), 2500);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreateFromTemplate = async (e) => {
    e.preventDefault();
    const res = await dashboardsApi.create({
      name: newName.trim() || 'New Dashboard',
      templateId: newTemplate || undefined,
      visibility: 'PRIVATE',
    });
    const created = res?.dashboard || res?.data?.dashboard;
    if (created) {
      setDashboards((prev) => [created, ...prev]);
      selectDashboard(created);
      setIsEditing(true);
    }
    setShowNewModal(false);
    setNewName('');
  };

  const handleDuplicate = async () => {
    if (!activeDashboard?.id) return;
    const res = await dashboardsApi.duplicate(activeDashboard.id);
    const copy = res?.dashboard || res?.data?.dashboard;
    if (copy) {
      setDashboards((prev) => [copy, ...prev]);
      selectDashboard(copy);
    }
  };

  const handleExportJson = () => {
    const payload = {
      name: dashboardName,
      description: activeDashboard?.description || '',
      visibility: activeDashboard?.visibility || 'PRIVATE',
      layout,
      variables,
      timeRange,
      refreshInterval,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${dashboardName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    let parsed;
    try {
      const text = await file.text();
      parsed = JSON.parse(text);
    } catch {
      setStatusMessage('The selected file is not a valid dashboard export.');
      setTimeout(() => setStatusMessage(''), 3000);
      e.target.value = '';
      return;
    }
    try {
      const res = await dashboardsApi.importJson(parsed);
      const imported = res?.dashboard || res?.data?.dashboard;
      if (imported) {
        setDashboards((prev) => [imported, ...prev]);
        selectDashboard(imported);
      }
    } catch {
      setStatusMessage('Could not import this dashboard. Please try again.');
      setTimeout(() => setStatusMessage(''), 3000);
    } finally {
      e.target.value = '';
    }
  };

  const handleAddWidget = (widgetType) => {
    const meta = WIDGET_REGISTRY[widgetType];
    if (!meta) return;
    const maxY = layout.reduce((acc, w) => Math.max(acc, (w.y || 0) + (w.h || 2)), 0);
    const newWidget = {
      i: `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      x: 0,
      y: maxY,
      w: meta.defaultW,
      h: meta.defaultH,
      minW: meta.minW,
      minH: meta.minH,
      widgetType,
      title: meta.label,
      config: { ...meta.defaultConfig },
    };
    setLayout((prev) => [...prev, newWidget]);
    setShowAddWidget(false);
    setSelectedWidgetId(newWidget.i);
  };

  const handleRemoveWidget = (id) => {
    setLayout((prev) => prev.filter((w) => w.i !== id));
    if (selectedWidgetId === id) setSelectedWidgetId(null);
  };

  const handleGridLayoutChange = (currentLayout) => {
    if (!isEditing) return;
    setLayout((prev) =>
      prev.map((w) => {
        const match = currentLayout.find((l) => l.i === w.i);
        return match ? { ...w, x: match.x, y: match.y, w: match.w, h: match.h } : w;
      })
    );
  };

  const handleVisibilityChange = async (visibility) => {
    if (!activeDashboard?.id) return;
    const res = await dashboardsApi.update(activeDashboard.id, { visibility });
    const updated = res?.dashboard || res?.data?.dashboard;
    if (updated) {
      setActiveDashboard(updated);
      setDashboards((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    }
  };

  const handleRestoreVersion = async (versionId) => {
    if (!activeDashboard?.id) return;
    const res = await dashboardsApi.restoreVersion(activeDashboard.id, versionId);
    const updated = res?.dashboard || res?.data?.dashboard;
    if (updated) {
      selectDashboard(updated);
      setShowHistoryDrawer(false);
    }
  };

  const handleAcknowledgeIncident = async (incidentId) => {
    await incidentsApi.updateStatus(incidentId, 'ACKNOWLEDGED');
    fetchWidgets();
  };

  const selectedWidget = useMemo(
    () => layout.find((w) => w.i === selectedWidgetId) || null,
    [layout, selectedWidgetId]
  );

  const uniqueTags = useMemo(() => {
    const set = new Set();
    services.forEach((s) => (s.tags || []).forEach((t) => set.add(t)));
    return Array.from(set);
  }, [services]);

  return (
    <div
      className={
        isKiosk ? 'fixed inset-0 z-50 bg-stone-950 text-stone-100 p-6 overflow-y-auto' : 'space-y-4'
      }
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          {!isKiosk && (
            <select
              aria-label="Select dashboard"
              value={activeDashboard?.id || ''}
              onChange={(e) => {
                const found = dashboards.find((d) => d.id === e.target.value);
                if (found) selectDashboard(found);
              }}
              className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
            >
              {dashboards.length === 0 && <option value="">Default Template</option>}
              {dashboards.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({formatVisibility(d.visibility)})
                </option>
              ))}
            </select>
          )}

          {isEditing ? (
            <input
              type="text"
              aria-label="Dashboard name"
              value={dashboardName}
              onChange={(e) => setDashboardName(e.target.value)}
              className="px-3 py-1.5 text-sm font-bold rounded-xl border border-orange-400 bg-white dark:bg-stone-900"
            />
          ) : (
            <h1 className="text-lg font-bold tracking-tight text-stone-900 dark:text-stone-100">
              {dashboardName}
            </h1>
          )}

          {activeDashboard && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-500">
              v{activeDashboard.version} • {formatVisibility(activeDashboard.visibility)}
            </span>
          )}
          {statusMessage && (
            <span className="text-xs font-medium text-emerald-500">{statusMessage}</span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Time Range */}
          <select
            aria-label="Time range"
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
          >
            {TIME_RANGES.map((r) => (
              <option key={r} value={r}>
                {formatTimeRange(r)}
              </option>
            ))}
          </select>

          {/* Auto-refresh */}
          <select
            aria-label="Auto refresh interval"
            value={refreshInterval}
            onChange={(e) => setRefreshInterval(Number(e.target.value))}
            className="px-2.5 py-1.5 text-xs rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
          >
            {REFRESH_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={fetchWidgets}
            aria-label="Refresh widgets"
            className="p-2 rounded-xl border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${queryLoading ? 'animate-spin' : ''}`} />
          </button>

          {!isKiosk && (
            <>
              <button
                type="button"
                onClick={() => setShowNewModal(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800"
              >
                <Plus className="w-3.5 h-3.5" />
                New
              </button>

              {isEditing ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowAddWidget((v) => !v)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-stone-900 dark:bg-stone-800 text-white"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    Add Widget
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={handleSave}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-orange-600 text-white hover:bg-orange-500 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {isSaving ? 'Saving...' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-stone-200 dark:border-stone-700"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    View
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit
                </button>
              )}

              {activeDashboard && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowShareModal(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Share
                  </button>
                  <button
                    type="button"
                    onClick={handleDuplicate}
                    aria-label="Duplicate dashboard"
                    title="Duplicate dashboard"
                    className="p-2 rounded-xl border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowHistoryDrawer(true)}
                    aria-label="Version history"
                    title="Version history"
                    className="p-2 rounded-xl border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800"
                  >
                    <History className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleExportJson}
                aria-label="Export dashboard"
                title="Export dashboard"
                className="p-2 rounded-xl border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                aria-label="Import dashboard"
                title="Import dashboard"
                className="p-2 rounded-xl border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800"
              >
                <Upload className="w-3.5 h-3.5" />
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={handleImportJson}
              />
            </>
          )}

          <button
            type="button"
            onClick={() => setIsKiosk((v) => !v)}
            aria-label={isKiosk ? 'Exit full-screen mode' : 'Enter full-screen mode'}
            title={isKiosk ? 'Exit full-screen (Esc)' : 'Full-screen display mode'}
            className="p-2 rounded-xl border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            {isKiosk ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Safe to Deploy? Command Center Widget */}
      {!isKiosk && <SafeToDeployWidget services={services} />}

      {/* Correlation & Customer Impact Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Alerts Avoided
            </p>
            <p className="text-xl font-bold text-emerald-900 dark:text-emerald-200">
              {incidentSummary.alertsAvoided}
            </p>
          </div>
          <span className="text-xs text-emerald-700 dark:text-emerald-400">
            via dependency correlation
          </span>
        </div>
        <div className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/60 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Open Incidents
            </p>
            <p className="text-xl font-bold text-stone-900 dark:text-stone-100">
              {incidentSummary.openCount}
            </p>
          </div>
          <span className="text-xs text-stone-500">active outages</span>
        </div>
        <div className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/60 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Impacted Customers (Active)
            </p>
            <p className="text-xl font-bold text-rose-600 dark:text-rose-400">
              {incidentSummary.openIncidents.reduce(
                (sum, inc) => sum + (inc.affectedCustomerCount ?? 0),
                0
              )}
            </p>
          </div>
          {(() => {
            const peak = incidentSummary.openIncidents.reduce(
              (max, inc) => Math.max(max, inc.impactScore ?? 0),
              0
            );
            return peak > 0 ? (
              <span className="text-xs text-stone-500">
                Peak impact: {peak >= 70 ? 'High' : peak >= 40 ? 'Medium' : 'Low'}
              </span>
            ) : null;
          })()}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/60 text-xs">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 px-1">
          Filters:
        </span>
        <select
          aria-label="Filter by environment"
          value={variables.environment}
          onChange={(e) => setVariables((v) => ({ ...v, environment: e.target.value }))}
          className="px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
        >
          <option value="">All Environments</option>
          {['prod', 'staging', 'dev', 'test', 'preview'].map((env) => (
            <option key={env} value={env}>
              {formatEnvironment(env)}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by service"
          value={variables.service}
          onChange={(e) => setVariables((v) => ({ ...v, service: e.target.value }))}
          className="px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
        >
          <option value="">All Services</option>
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by tag"
          value={variables.tag}
          onChange={(e) => setVariables((v) => ({ ...v, tag: e.target.value }))}
          className="px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
        >
          <option value="">All Tags</option>
          {uniqueTags.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      {/* Add Widget Picker */}
      {isEditing && showAddWidget && (
        <div className="p-4 rounded-2xl border border-orange-300 dark:border-orange-800 bg-white dark:bg-stone-900 shadow-lg">
          <p className="text-xs font-bold text-stone-800 dark:text-stone-100 mb-3">
            Select a Widget to Add
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
            {WIDGET_LIST.map((w) => {
              const Icon = w.icon;
              return (
                <button
                  key={w.type}
                  type="button"
                  onClick={() => handleAddWidget(w.type)}
                  className="flex flex-col items-start p-2.5 rounded-xl border border-stone-200 dark:border-stone-800 hover:border-orange-500 hover:bg-orange-50/40 dark:hover:bg-orange-950/30 text-left transition-colors"
                >
                  <Icon className="w-4 h-4 text-orange-500 mb-1.5" />
                  <span className="text-xs font-semibold text-stone-800 dark:text-stone-100">
                    {w.label}
                  </span>
                  <span className="text-[10px] text-stone-400 line-clamp-2 mt-0.5">
                    {w.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Grid Canvas */}
      <div ref={containerRef} className="w-full min-h-[400px]">
        {mounted && (
          <ResponsiveGridLayout
            width={width}
            layouts={{ lg: layout }}
            breakpoints={{ lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 }}
            cols={{ lg: 12, md: 10, sm: 6, xs: 4, xxs: 2 }}
            rowHeight={64}
            isDraggable={isEditing}
            isResizable={isEditing}
            onLayoutChange={handleGridLayoutChange}
            draggableHandle=".widget-drag-handle"
          >
            {layout.map((widget) => (
              <div
                key={widget.i}
                data-testid={`dashboard-widget-${widget.i}`}
                className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 shadow-xs flex flex-col overflow-hidden"
              >
                <div className="flex items-center justify-between px-3.5 py-2 border-b border-stone-100 dark:border-stone-800/70">
                  <div className="flex items-center gap-2 min-w-0">
                    {isEditing && (
                      <span className="widget-drag-handle cursor-grab text-stone-400 hover:text-stone-600 text-xs select-none">
                        ⋮⋮
                      </span>
                    )}
                    <h2 className="text-xs font-semibold text-stone-800 dark:text-stone-100 truncate">
                      {widget.title}
                    </h2>
                  </div>
                  {isEditing && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSelectedWidgetId(widget.i)}
                        aria-label={`Configure ${widget.title}`}
                        className="p-1 rounded-md text-stone-400 hover:text-orange-500"
                      >
                        <Settings className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveWidget(widget.i)}
                        aria-label={`Remove ${widget.title}`}
                        className="p-1 rounded-md text-stone-400 hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex-1 p-3 min-h-0 overflow-hidden">
                  <WidgetErrorBoundary widgetId={widget.i}>
                    <WidgetRenderer
                      widget={widget}
                      queryResult={widgetResults[widget.i]}
                      isLoading={queryLoading}
                      onAcknowledgeIncident={handleAcknowledgeIncident}
                    />
                  </WidgetErrorBoundary>
                </div>
              </div>
            ))}
          </ResponsiveGridLayout>
        )}
      </div>

      {/* Create New Dashboard Modal */}
      {showNewModal && (
        <div
          role="dialog"
          aria-label="Create dashboard"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <form
            onSubmit={handleCreateFromTemplate}
            className="w-full max-w-md rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4 shadow-2xl"
          >
            <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Create Dashboard
            </h2>
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Dashboard Name
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Payments SRE Overview"
                className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Template
              </label>
              <select
                aria-label="Dashboard template"
                value={newTemplate}
                onChange={(e) => setNewTemplate(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
                <option value="">Blank Dashboard</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="px-3 py-1.5 rounded-lg text-xs border border-stone-200 dark:border-stone-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-orange-600 text-white hover:bg-orange-500"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Drawers & Modals */}
      <WidgetSettingsDrawer
        widget={selectedWidget}
        queryResult={selectedWidget ? widgetResults[selectedWidget.i] : null}
        onChange={(updated) =>
          setLayout((prev) => prev.map((w) => (w.i === updated.i ? updated : w)))
        }
        onClose={() => setSelectedWidgetId(null)}
      />

      <ShareDashboardModal
        open={showShareModal}
        dashboard={activeDashboard}
        onVisibilityChange={handleVisibilityChange}
        onClose={() => setShowShareModal(false)}
      />

      <VersionHistoryDrawer
        open={showHistoryDrawer}
        dashboardId={activeDashboard?.id}
        onRestore={handleRestoreVersion}
        onClose={() => setShowHistoryDrawer(false)}
      />
    </div>
  );
}

export default DashboardPage;
