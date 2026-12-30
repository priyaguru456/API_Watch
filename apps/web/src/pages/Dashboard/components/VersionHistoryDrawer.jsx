import { useEffect, useState } from 'react';
import { History, RotateCcw, X } from 'lucide-react';
import { dashboardsApi } from '../../../services/dashboards.api.js';

export function VersionHistoryDrawer({ open, dashboardId, onRestore, onClose }) {
  const [versions, setVersions] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !dashboardId) return;
    setLoading(true);
    dashboardsApi
      .getVersions(dashboardId)
      .then((res) => setVersions(res?.versions || res?.data?.versions || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open, dashboardId]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="Dashboard version history"
      className="fixed inset-y-0 right-0 z-50 w-full max-w-sm bg-white dark:bg-stone-900 border-l border-stone-200 dark:border-stone-800 shadow-2xl flex flex-col"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-stone-800">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-orange-500" />
          <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">Version History</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close version history"
          className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-2">
        {loading && <p className="text-xs text-stone-400">Loading versions...</p>}
        {!loading && versions.length === 0 && (
          <p className="text-xs text-stone-400">No saved versions yet.</p>
        )}
        {versions.map((v) => (
          <div
            key={v.id}
            className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/40 flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-orange-600 dark:text-orange-400">
                  v{v.version}
                </span>
                <span className="text-xs font-medium text-stone-800 dark:text-stone-100 truncate">
                  {v.name}
                </span>
              </div>
              <p className="text-[11px] text-stone-500 truncate">
                {v.changeNote || 'Saved snapshot'}
              </p>
              <p className="text-[10px] text-stone-400">{new Date(v.createdAt).toLocaleString()}</p>
            </div>
            <button
              type="button"
              onClick={() => onRestore(v.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 hover:border-orange-500 shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              Restore
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default VersionHistoryDrawer;
