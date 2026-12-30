import { useEffect, useState } from 'react';
import { Check, Copy, Link2, Trash2, X } from 'lucide-react';
import { dashboardsApi } from '../../../services/dashboards.api.js';

export function ShareDashboardModal({ open, dashboard, onVisibilityChange, onClose }) {
  const [tokens, setTokens] = useState([]);
  const [label, setLabel] = useState('External viewer link');
  const [expiresInHours, setExpiresInHours] = useState(168);
  const [newTokenUrl, setNewTokenUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !dashboard?.id) return;
    setNewTokenUrl('');
    dashboardsApi
      .listShareTokens(dashboard.id)
      .then((res) => setTokens(res?.tokens || res?.data?.tokens || []))
      .catch(() => {});
  }, [open, dashboard?.id]);

  if (!open || !dashboard) return null;

  const handleCreateToken = async () => {
    setBusy(true);
    try {
      const res = await dashboardsApi.createShareToken(dashboard.id, {
        label,
        expiresInHours: Number(expiresInHours) || 168,
        allowedScopes: ['monitors:read', 'services:read', 'incidents:read', 'deployments:read'],
      });
      const raw = res?.token || res?.data?.token;
      if (raw) {
        setNewTokenUrl(`${window.location.origin}/share/dashboard/${raw}`);
      }
      const listRes = await dashboardsApi.listShareTokens(dashboard.id);
      setTokens(listRes?.tokens || listRes?.data?.tokens || []);
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (tokenId) => {
    await dashboardsApi.revokeShareToken(dashboard.id, tokenId);
    setTokens((prev) => prev.map((t) => (t.id === tokenId ? { ...t, isRevoked: true } : t)));
  };

  const handleCopy = () => {
    if (!newTokenUrl) return;
    navigator.clipboard?.writeText(newTokenUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      role="dialog"
      aria-label="Share dashboard"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-stone-800">
          <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
            Share "{dashboard.name}"
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-1 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Visibility RBAC */}
          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-2">
              Workspace Visibility
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'PRIVATE', label: 'Private', desc: 'Only you' },
                { key: 'TEAM', label: 'Team', desc: 'Your team' },
                { key: 'ORG', label: 'Organization', desc: 'Workspace' },
              ].map((vis) => (
                <button
                  key={vis.key}
                  type="button"
                  onClick={() => onVisibilityChange(vis.key)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors text-center ${
                    dashboard.visibility === vis.key
                      ? 'bg-orange-600 text-white border-orange-600'
                      : 'border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
                  }`}
                >
                  <div>{vis.label}</div>
                  <div className="text-[10px] font-normal opacity-80">{vis.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Expiring Read-Only Link Generator */}
          <div className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-3">
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Expiring Read-Only Share Link
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Link label"
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
              />
              <select
                aria-label="Share link expiration"
                value={expiresInHours}
                onChange={(e) => setExpiresInHours(Number(e.target.value))}
                className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
              >
                <option value={24}>24 hours</option>
                <option value={168}>7 days</option>
                <option value={720}>30 days</option>
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={handleCreateToken}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-orange-600 text-white text-xs font-semibold hover:bg-orange-500 disabled:opacity-50"
              >
                <Link2 className="w-3.5 h-3.5" />
                Create Link
              </button>
            </div>

            {newTokenUrl && (
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
                <input
                  readOnly
                  aria-label="Generated share link"
                  value={newTokenUrl}
                  className="flex-1 bg-transparent text-xs font-mono text-emerald-800 dark:text-emerald-200 outline-none"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold"
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}

            {tokens.length > 0 && (
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {tokens.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between px-3 py-2 rounded-lg bg-stone-50 dark:bg-stone-800/60 text-xs"
                  >
                    <div>
                      <span className="font-medium text-stone-800 dark:text-stone-200">
                        {t.label || 'Untitled share link'}
                      </span>
                      <span className="ml-2 text-[10px] text-stone-400">
                        {t.isRevoked
                          ? 'Revoked'
                          : t.expiresAt
                            ? `Expires ${new Date(t.expiresAt).toLocaleDateString()}`
                            : 'Active'}
                      </span>
                    </div>
                    {!t.isRevoked && (
                      <button
                        type="button"
                        onClick={() => handleRevoke(t.id)}
                        aria-label={`Revoke ${t.label || 'link'}`}
                        className="text-red-500 hover:text-red-600 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default ShareDashboardModal;
