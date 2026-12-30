/**
 * Settings Page
 * Team & Member management (invite members, role assignment, revoke),
 * API keys creation and audit logs viewer.
 */
import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  CheckCircle2,
  Key,
  Monitor,
  Moon,
  Plus,
  Shield,
  Sliders,
  Sun,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { z } from 'zod';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { FormError } from '../../components/ui/FormError.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { apiClient } from '../../services/api.js';
import { incidentsApi } from '../../services/incidents.api.js';
import { customersApi } from '../../services/customers.api.js';
import { useOrg } from '../../context/OrgContext.jsx';
import { usePreferences } from '../../context/PreferencesContext.jsx';
import { useTheme } from '../../context/ThemeContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { PushSettingsPanel } from '../../components/settings/PushSettingsPanel.jsx';

const inviteSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  role: z.enum(['ADMIN', 'ENGINEER', 'VIEWER']),
});

export function SettingsPage() {
  const { currentOrg } = useOrg();
  const { preferences, updatePreferences } = usePreferences();
  const { theme: activeTheme, setTheme } = useTheme();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(searchParams.get('tab') || 'team'); // team | preferences
  useEffect(() => {
    const t = searchParams.get('tab');
    if (t) setActiveTab(t);
  }, [searchParams]);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('ENGINEER');
  const [inviteError, setInviteError] = useState(null);
  const [isInviting, setIsInviting] = useState(false);
  const [inviteSuccessMsg, setInviteSuccessMsg] = useState(null);
  const [memberToRemove, setMemberToRemove] = useState(null);
  const [isRemoving, setIsRemoving] = useState(false);

  // Correlation & Customer Impact Settings
  const [corrSettings, setCorrSettings] = useState({
    correlationMode: 'SUPPRESS',
    correlationWindowMinutes: 30,
    allowSuppressCriticalSev1: false,
    downstreamEscalationMinutes: 15,
    raiseSeverityForTopTierCustomers: false,
    topTierCustomerTiers: ['ENTERPRISE', 'VIP'],
  });
  const [savingCorr, setSavingCorr] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [importingCsv, setImportingCsv] = useState(false);

  const { data: corrData } = useQuery({
    queryKey: ['correlation-settings', currentOrg?.id],
    queryFn: async () => (await incidentsApi.getCorrelationSettings()).data?.settings,
    enabled: activeTab === 'correlation' && Boolean(currentOrg?.id),
  });

  useEffect(() => {
    if (corrData) setCorrSettings((prev) => ({ ...prev, ...corrData }));
  }, [corrData]);

  const { data: customersData, refetch: refetchCustomers } = useQuery({
    queryKey: ['customers', currentOrg?.id],
    queryFn: async () => (await customersApi.list({ limit: 50 })).data?.customers || [],
    enabled: activeTab === 'correlation' && Boolean(currentOrg?.id),
  });

  const handleSaveCorrelation = async (e) => {
    e.preventDefault();
    setSavingCorr(true);
    try {
      await incidentsApi.updateCorrelationSettings({
        ...corrSettings,
        correlationWindowMinutes: Number(corrSettings.correlationWindowMinutes),
        downstreamEscalationMinutes: Number(corrSettings.downstreamEscalationMinutes),
      });
      toast.success('Correlation rules saved');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save correlation rules');
    } finally {
      setSavingCorr(false);
    }
  };

  const handleImportCsv = async (e) => {
    e.preventDefault();
    if (!csvText.trim()) return;
    setImportingCsv(true);
    try {
      const res = await customersApi.importCsv(csvText);
      toast.success(`Imported ${res.data?.importedCount ?? 0} customers`);
      setCsvText('');
      refetchCustomers();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'CSV import failed');
    } finally {
      setImportingCsv(false);
    }
  };

  // Members query
  const {
    data: membersData,
    isLoading: membersLoading,
    isError: membersError,
    error: membersErrObj,
    refetch: refetchMembers,
  } = useQuery({
    queryKey: ['org-members', currentOrg?.id],
    queryFn: () => apiClient.get('/orgs/members'),
    enabled: Boolean(currentOrg?.id),
  });

  const members = membersData?.members || [];

  const handleInvite = async (e) => {
    e.preventDefault();
    setInviteError(null);
    const parsed = inviteSchema.safeParse({ email: inviteEmail, role: inviteRole });
    if (!parsed.success) {
      setInviteError({
        message: parsed.error.errors[0]?.message || 'Invalid invitation input',
        details: parsed.error.errors.map((err) => ({
          field: err.path.join('.'),
          message: err.message,
        })),
      });
      return;
    }

    setIsInviting(true);
    try {
      await apiClient.post('/orgs/invites', parsed.data);
      const msg = `Invitation dispatched to ${parsed.data.email}!`;
      setInviteSuccessMsg(msg);
      toast.success(msg);
      setIsInviteOpen(false);
      setInviteEmail('');
      refetchMembers();
      setTimeout(() => setInviteSuccessMsg(null), 5000);
    } catch (err) {
      setInviteError(err);
      toast.error(err?.message || 'Failed to send organization invite', {
        requestId: err?.requestId,
      });
    } finally {
      setIsInviting(false);
    }
  };

  const handleRoleChange = async (memberId, newRole) => {
    try {
      await apiClient.patch(`/orgs/members/${memberId}`, { role: newRole });
      toast.success('Member role updated.');
      refetchMembers();
    } catch (err) {
      toast.error(err?.message || 'Failed to update member role', {
        requestId: err?.requestId,
      });
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!memberToRemove) return;
    setIsRemoving(true);
    try {
      await apiClient.delete(`/orgs/members/${memberToRemove.id}`);
      toast.success('Member removed from organization.');
      setMemberToRemove(null);
      refetchMembers();
    } catch (err) {
      toast.error("Couldn't remove this member. Please try again.");
    } finally {
      setIsRemoving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="pb-2 border-b border-stone-200 dark:border-stone-800">
        <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 flex items-center">
          <Building2 className="w-6 h-6 mr-2 text-orange-600 dark:text-orange-400" /> Organization
          Settings & Team
        </h1>
        <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
          Manage team members, permissions, appearance, and alert preferences.
        </p>
      </div>

      {inviteSuccessMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 flex items-center space-x-2 animate-fadeIn">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{inviteSuccessMsg}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center space-x-2 border-b border-stone-200 dark:border-stone-800 text-xs">
        <button
          onClick={() => setActiveTab('team')}
          className={`px-4 py-2 font-medium border-b-2 transition-all flex items-center space-x-1.5 ${
            activeTab === 'team'
              ? 'border-orange-600 text-orange-600 dark:text-orange-400'
              : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-300'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Team Members ({members.length || 1})</span>
        </button>
        <button
          onClick={() => setActiveTab('preferences')}
          className={`px-4 py-2 font-medium border-b-2 transition-all flex items-center space-x-1.5 ${
            activeTab === 'preferences'
              ? 'border-orange-600 text-orange-600 dark:text-orange-400'
              : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-300'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Preferences</span>
        </button>
        <button
          onClick={() => setActiveTab('correlation')}
          className={`px-4 py-2 font-medium border-b-2 transition-all flex items-center space-x-1.5 ${
            activeTab === 'correlation'
              ? 'border-orange-600 text-orange-600 dark:text-orange-400'
              : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-300'
          }`}
        >
          <Shield className="w-3.5 h-3.5" />
          <span>Correlation &amp; Customers</span>
        </button>
      </div>

      {/* CORRELATION & CUSTOMERS TAB */}
      {activeTab === 'correlation' && (
        <div className="space-y-6 max-w-3xl">
          <form
            onSubmit={handleSaveCorrelation}
            className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 p-6 space-y-4"
          >
            <div>
              <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                Alert Correlation &amp; Safety Valves
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">
                Configure how downstream failures are handled when a critical upstream service is
                already experiencing an outage.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 dark:text-stone-300">
                  Correlation Mode
                </span>
                <select
                  value={corrSettings.correlationMode}
                  onChange={(e) =>
                    setCorrSettings((s) => ({ ...s, correlationMode: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800"
                >
                  <option value="SUPPRESS">Suppress downstream pages</option>
                  <option value="GROUP">Group into upstream incident</option>
                  <option value="PAGE_ANYWAY">Page anyway (no suppression)</option>
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 dark:text-stone-300">
                  Correlation Window (minutes)
                </span>
                <input
                  type="number"
                  min={0}
                  max={1440}
                  value={corrSettings.correlationWindowMinutes}
                  onChange={(e) =>
                    setCorrSettings((s) => ({ ...s, correlationWindowMinutes: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800"
                />
              </label>

              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 dark:text-stone-300">
                  Downstream Escalation After Upstream Ack (minutes)
                </span>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={corrSettings.downstreamEscalationMinutes}
                  onChange={(e) =>
                    setCorrSettings((s) => ({
                      ...s,
                      downstreamEscalationMinutes: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800"
                />
              </label>
            </div>

            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={corrSettings.allowSuppressCriticalSev1}
                  onChange={(e) =>
                    setCorrSettings((s) => ({
                      ...s,
                      allowSuppressCriticalSev1: e.target.checked,
                    }))
                  }
                />
                <span className="text-stone-700 dark:text-stone-300">
                  Allow suppressing Severity 1 (critical) incidents on critical services (off by
                  default as a safety valve)
                </span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={corrSettings.raiseSeverityForTopTierCustomers}
                  onChange={(e) =>
                    setCorrSettings((s) => ({
                      ...s,
                      raiseSeverityForTopTierCustomers: e.target.checked,
                    }))
                  }
                />
                <span className="text-stone-700 dark:text-stone-300">
                  Raise incident severity when top-tier customers (Enterprise / VIP) are affected
                </span>
              </label>
            </div>

            <Button type="submit" disabled={savingCorr}>
              {savingCorr ? 'Saving...' : 'Save Correlation Rules'}
            </Button>
          </form>

          <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 p-6 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                Customer Directory &amp; CSV Import
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">
                Import customers and service dependencies (columns: name, tier, external_id, notes,
                services).
              </p>
            </div>
            <form onSubmit={handleImportCsv} className="space-y-2">
              <textarea
                rows={4}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={
                  'name,tier,external_id,notes,services\nAcme Corp,ENTERPRISE,cust-1,VIP account,payments-api:2;checkout-api:1'
                }
                className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
              />
              <Button type="submit" disabled={importingCsv || !csvText.trim()}>
                {importingCsv ? 'Importing...' : 'Import Customers CSV'}
              </Button>
            </form>

            {Array.isArray(customersData) && customersData.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-stone-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500">
                    <tr>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">Tier</th>
                      <th className="px-3 py-2">Account ID</th>
                      <th className="px-3 py-2">Services</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                    {customersData.map((c) => (
                      <tr key={c.id}>
                        <td className="px-3 py-2 font-semibold">{c.name}</td>
                        <td className="px-3 py-2">{c.tier}</td>
                        <td className="px-3 py-2 text-stone-500">{c.externalId || '—'}</td>
                        <td className="px-3 py-2 text-stone-500">{c.services?.length ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PREFERENCES TAB */}
      {activeTab === 'preferences' && (
        <div className="aw-card rounded-2xl p-6 space-y-6 max-w-2xl">
          <div>
            <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Appearance &amp; Preferences
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Choose System Default, Light Mode, or Dark Mode, plus density, timezone, and motion.
            </p>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Theme Mode
            </label>
            <div
              role="radiogroup"
              aria-label="Theme preference"
              className="grid grid-cols-1 sm:grid-cols-3 gap-3"
            >
              {[
                {
                  id: 'system',
                  title: 'System Default',
                  desc: 'Matches your device',
                  icon: Monitor,
                  preview: (
                    <div className="h-12 rounded-lg overflow-hidden border border-line flex">
                      <div className="w-1/2 bg-[#fffbf7] p-1.5 space-y-1">
                        <div className="h-2 w-8 rounded bg-orange-500/80" />
                        <div className="h-1.5 w-full rounded bg-stone-200" />
                      </div>
                      <div className="w-1/2 bg-[#120f0d] p-1.5 space-y-1">
                        <div className="h-2 w-8 rounded bg-orange-400/90" />
                        <div className="h-1.5 w-full rounded bg-stone-700" />
                      </div>
                    </div>
                  ),
                },
                {
                  id: 'light',
                  title: 'Light Mode',
                  desc: 'Warm white canvas',
                  icon: Sun,
                  preview: (
                    <div className="h-12 rounded-lg overflow-hidden border border-[#f0e4da] bg-[#fffbf7] p-2 space-y-1.5">
                      <div className="flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" />
                        <span className="h-2 w-12 rounded bg-orange-500" />
                      </div>
                      <div className="h-1.5 w-3/4 rounded bg-stone-200" />
                    </div>
                  ),
                },
                {
                  id: 'dark',
                  title: 'Dark Mode',
                  desc: 'Low-glare charcoal',
                  icon: Moon,
                  preview: (
                    <div className="h-12 rounded-lg overflow-hidden border border-[#332922] bg-[#120f0d] p-2 space-y-1.5">
                      <div className="flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-emerald-400" />
                        <span className="h-2 w-12 rounded bg-orange-400" />
                      </div>
                      <div className="h-1.5 w-3/4 rounded bg-stone-700" />
                    </div>
                  ),
                },
              ].map((opt) => {
                const Icon = opt.icon;
                const selected = activeTheme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setTheme(opt.id);
                      updatePreferences({ theme: opt.id });
                    }}
                    className={`text-left rounded-xl p-3 border transition-all cursor-pointer ${
                      selected
                        ? 'border-orange-500 bg-orange-50/70 dark:bg-orange-500/12 ring-2 ring-orange-500/20'
                        : 'border-line bg-surface hover:border-orange-300 dark:hover:border-orange-500/40'
                    }`}
                  >
                    {opt.preview}
                    <div className="flex items-center gap-1.5 mt-2.5">
                      <Icon
                        className={`w-3.5 h-3.5 ${
                          selected
                            ? 'text-orange-600 dark:text-orange-400'
                            : 'text-stone-400 dark:text-stone-500'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="text-xs font-bold text-stone-900 dark:text-stone-100">
                        {opt.title}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Density
              </label>
              <select
                aria-label="Density preference"
                value={preferences.density}
                onChange={(e) => updatePreferences({ density: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
              >
                <option value="comfortable">Comfortable</option>
                <option value="compact">Compact</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Timezone
              </label>
              <select
                aria-label="Timezone preference"
                value={preferences.timezone}
                onChange={(e) => updatePreferences({ timezone: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
              >
                {[
                  { value: 'UTC', label: 'UTC' },
                  { value: 'America/New_York', label: 'New York (EST/EDT)' },
                  { value: 'America/Los_Angeles', label: 'Los Angeles (PST/PDT)' },
                  { value: 'Europe/London', label: 'London (GMT/BST)' },
                  { value: 'Europe/Berlin', label: 'Berlin (CET/CEST)' },
                  { value: 'Asia/Tokyo', label: 'Tokyo (JST)' },
                  { value: 'Asia/Kolkata', label: 'Kolkata (IST)' },
                ].map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Default Time Range
              </label>
              <select
                aria-label="Default time range"
                value={preferences.defaultTimeRange}
                onChange={(e) => updatePreferences({ defaultTimeRange: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
              >
                {[
                  { value: '1h', label: 'Last 1 hour' },
                  { value: '6h', label: 'Last 6 hours' },
                  { value: '24h', label: 'Last 24 hours' },
                  { value: '7d', label: 'Last 7 days' },
                  { value: '30d', label: 'Last 30 days' },
                  { value: '90d', label: 'Last 90 days' },
                ].map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Reduced Motion
              </label>
              <select
                aria-label="Reduced motion preference"
                value={preferences.reducedMotion}
                onChange={(e) => updatePreferences({ reducedMotion: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
              >
                <option value="system">System</option>
                <option value="reduce">Reduce Motion</option>
                <option value="no-preference">Full Motion</option>
              </select>
            </div>
          </div>
          <PushSettingsPanel />
        </div>
      )}

      {/* TEAM TAB */}
      {activeTab === 'team' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500 uppercase tracking-wider">
              Organization Members ({currentOrg?.name})
            </span>
            <Button variant="primary" size="sm" onClick={() => setIsInviteOpen(true)}>
              <UserPlus className="w-3.5 h-3.5 mr-1.5" /> Invite Member
            </Button>
          </div>

          <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden">
            {membersLoading ? (
              <div className="p-6 space-y-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : membersError ? (
              <div className="p-4">
                <ErrorState
                  title="Failed to load organization members"
                  error={membersErrObj}
                  onRetry={refetchMembers}
                />
              </div>
            ) : members.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={Users}
                  title="No team members found"
                  description="Invite engineers or viewers to collaborate in this workspace."
                  action={
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => setIsInviteOpen(true)}
                    >
                      <UserPlus className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                      Invite Member
                    </Button>
                  }
                />
              </div>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-stone-800">
                {members.map((m) => (
                  <div
                    key={m.id}
                    className="p-4 flex items-center justify-between text-xs hover:bg-stone-50/50 dark:hover:bg-stone-800/40"
                  >
                    <div className="flex items-center space-x-3">
                      <div className="w-8 h-8 rounded-full bg-orange-600 text-white font-bold flex items-center justify-center text-xs">
                        {m.user?.name?.charAt(0) || m.user?.email?.charAt(0) || 'M'}
                      </div>
                      <div>
                        <p className="font-bold text-stone-900 dark:text-stone-100">
                          {m.user?.name || 'Member'}
                        </p>
                        <p className="text-stone-400 text-[11px]">
                          {m.user?.email || 'No email provided'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center space-x-3">
                      <select
                        value={m.role}
                        onChange={(e) => handleRoleChange(m.id, e.target.value)}
                        className="px-2 py-1 text-xs font-semibold rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-800 dark:text-stone-200"
                      >
                        <option value="OWNER">Owner</option>
                        <option value="ADMIN">Admin</option>
                        <option value="ENGINEER">Engineer</option>
                        <option value="VIEWER">Viewer</option>
                      </select>

                      {m.role !== 'OWNER' && (
                        <button
                          type="button"
                          onClick={() => setMemberToRemove(m)}
                          aria-label={`Remove ${m.user?.name || m.user?.email || 'member'}`}
                          className="p-1.5 text-stone-400 hover:text-red-600"
                          title="Remove member"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Invite Member Modal */}
      {isInviteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-2xl shadow-xl w-full max-w-md border border-stone-200 dark:border-stone-800 p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-stone-200 dark:border-stone-800">
              <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100 flex items-center">
                <UserPlus className="w-4 h-4 mr-2 text-orange-600" /> Invite Team Member
              </h3>
              <button
                type="button"
                aria-label="Close invite modal"
                onClick={() => {
                  setInviteError(null);
                  setIsInviteOpen(false);
                }}
              >
                <X className="w-4 h-4 text-stone-400" />
              </button>
            </div>

            <form onSubmit={handleInvite} className="space-y-3 text-xs" noValidate>
              <FormError error={inviteError} />
              <Input
                id="invite-email"
                label="Email Address"
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="developer@company.com"
                disabled={isInviting}
              />

              <div>
                <label
                  htmlFor="invite-role"
                  className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1"
                >
                  Assigned RBAC Role
                </label>
                <select
                  id="invite-role"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  disabled={isInviting}
                  className="w-full px-3 py-2 border rounded-lg text-sm bg-white dark:bg-stone-900 border-stone-300 dark:border-stone-700"
                >
                  <option value="ADMIN">ADMIN - Full administrative control</option>
                  <option value="ENGINEER">ENGINEER - Create & modify services/alerts</option>
                  <option value="VIEWER">VIEWER - Read-only dashboards</option>
                </select>
              </div>

              <div className="pt-2 flex justify-end space-x-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isInviting}
                  onClick={() => {
                    setInviteError(null);
                    setIsInviteOpen(false);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={!inviteEmail.trim() || isInviting}
                >
                  {isInviting ? 'Sending...' : 'Send Invitation'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(memberToRemove)}
        title="Remove Team Member"
        description={`Remove ${memberToRemove?.user?.email || 'this member'} from the organization? They will lose access immediately.`}
        confirmLabel="Remove Member"
        isPending={isRemoving}
        onConfirm={handleConfirmRemoveMember}
        onCancel={() => setMemberToRemove(null)}
      />
    </div>
  );
}

export default SettingsPage;
