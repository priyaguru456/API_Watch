import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ResponsiveGridLayout, useContainerWidth } from 'react-grid-layout';
import { Activity, Lock } from 'lucide-react';
import { dashboardsApi } from '../../services/dashboards.api.js';
import { WidgetRenderer } from './widgets/WidgetRenderer.jsx';
import { WidgetErrorBoundary } from './widgets/WidgetErrorBoundary.jsx';

export function SharedDashboardPage() {
  const { token } = useParams();
  const [dashboard, setDashboard] = useState(null);
  const [results, setResults] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const { width, containerRef, mounted } = useContainerWidth({ initialWidth: 1200 });

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    dashboardsApi
      .getShared(token)
      .then(async (res) => {
        const d = res?.dashboard || res?.data?.dashboard;
        setDashboard(d);
        if (d?.layout?.length) {
          const qRes = await dashboardsApi.querySharedBatch(token, {
            widgets: d.layout.map((w) => ({
              id: w.i,
              widgetType: w.widgetType,
              config: w.config || {},
            })),
            variables: d.variables || {},
            timeRange: d.timeRange || '24h',
          });
          const map = {};
          for (const r of qRes?.results || qRes?.data?.results || []) map[r.id] = r;
          setResults(map);
        }
      })
      .catch((err) => {
        setError(
          err?.response?.data?.message || 'This shared dashboard link is invalid or expired.'
        );
      })
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-300 text-sm">
        Loading shared dashboard...
      </div>
    );
  }

  if (error || !dashboard) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 text-slate-200 p-6">
        <Lock className="w-8 h-8 text-red-400 mb-3" />
        <h1 className="text-base font-bold">Access Unavailable</h1>
        <p className="text-xs text-slate-400 mt-1">{error}</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 p-6">
      <header className="flex items-center justify-between mb-6 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-indigo-600 text-white">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-base font-bold">{dashboard.name}</h1>
            <p className="text-[11px] text-slate-500">
              Read-only shared view • Range: {dashboard.timeRange}
            </p>
          </div>
        </div>
      </header>

      <div ref={containerRef} className="w-full">
        {mounted && (
          <ResponsiveGridLayout
            width={width}
            layouts={{ lg: dashboard.layout || [] }}
            breakpoints={{ lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 }}
            cols={{ lg: 12, md: 10, sm: 6, xs: 4, xxs: 2 }}
            rowHeight={64}
            isDraggable={false}
            isResizable={false}
          >
            {(dashboard.layout || []).map((widget) => (
              <div
                key={widget.i}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col overflow-hidden"
              >
                <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800">
                  <h2 className="text-xs font-semibold truncate">{widget.title}</h2>
                </div>
                <div className="flex-1 p-3 min-h-0 overflow-hidden">
                  <WidgetErrorBoundary widgetId={widget.i}>
                    <WidgetRenderer
                      widget={widget}
                      queryResult={results[widget.i]}
                      isLoading={false}
                    />
                  </WidgetErrorBoundary>
                </div>
              </div>
            ))}
          </ResponsiveGridLayout>
        )}
      </div>
    </div>
  );
}

export default SharedDashboardPage;
