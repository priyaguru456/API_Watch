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
  Plus,
  Shield,
  Sliders,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { apiClient } from '../../services/api.js';
import { useOrg } from '../../context/OrgContext.jsx';
import { usePreferences } from '../../context/PreferencesContext.jsx';

export function SettingsPage() {
  const { currentOrg } = useOrg();
  const { preferences, updatePreferences } = usePreferences();
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(searchParams.get('tab') || 'team'); // team | preferences
  useEffect(() => {
    const t = searchParams.get('tab');
    if (t) setActiveTab(t);
  }, [searchParams]);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('ENGINEER');
  const [inviteSuccessMsg, setInviteSuccessMsg] = useState(null);

  // Members query
  const {
    data: membersData,
    isLoading: membersLoading,
    refetch: refetchMembers,
  } = useQuery({
    queryKey: ['org-members', currentOrg?.id],
    queryFn: () => apiClient.get('/orgs/members'),
    enabled: Boolean(currentOrg?.id),
  });

  const members = membersData?.members || [];

  const handleInvite = async (e) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    try {
      await apiClient.post('/orgs/invites', {
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      setInviteSuccessMsg(`Invitation dispatched to ${inviteEmail}!`);
      setIsInviteOpen(false);
      setInviteEmail('');
      refetchMembers();
      setTimeout(() => setInviteSuccessMsg(null), 5000);
    } catch (err) {
      console.error('[SettingsPage] Failed to send organization invite:', err);
      setInviteSuccessMsg(`Failed to send invitation: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleRoleChange = async (memberId, newRole) => {
    try {
      await apiClient.patch(`/orgs/members/${memberId}`, { role: newRole });
      refetchMembers();
    } catch (err) {
      console.error('[SettingsPage] Failed to update member role:', err);
    }
  };

  const handleRemoveMember = async (memberId) => {
    if (window.confirm('Remove this member from the organization?')) {
      await apiClient.delete(`/orgs/members/${memberId}`);
      refetchMembers();
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="pb-2 border-b border-slate-200 dark:border-slate-800">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center">
          <Building2 className="w-6 h-6 mr-2 text-indigo-600 dark:text-indigo-400" /> Organization
          Settings & Team
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Manage workspace members, role-based access control, API tokens, and tenant audit trails.
        </p>
      </div>

      {inviteSuccessMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 flex items-center space-x-2 animate-fadeIn">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{inviteSuccessMsg}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center space-x-2 border-b border-slate-200 dark:border-slate-800 text-xs">
        <button
          onClick={() => setActiveTab('team')}
          className={`px-4 py-2 font-medium border-b-2 transition-all flex items-center space-x-1.5 ${
            activeTab === 'team'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Team Members ({members.length || 1})</span>
        </button>
        <button
          onClick={() => setActiveTab('preferences')}
          className={`px-4 py-2 font-medium border-b-2 transition-all flex items-center space-x-1.5 ${
            activeTab === 'preferences'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Preferences</span>
        </button>
      </div>

      {/* PREFERENCES TAB */}
      {activeTab === 'preferences' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5 max-w-2xl">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              User Preferences
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Customize theme, density, timezone, default time range, and motion.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Theme
              </label>
              <select
                aria-label="Theme preference"
                value={preferences.theme}
                onChange={(e) => updatePreferences({ theme: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="dark">Dark</option>
                <option value="light">Light</option>
                <option value="system">System</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Density
              </label>
              <select
                aria-label="Density preference"
                value={preferences.density}
                onChange={(e) => updatePreferences({ density: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="comfortable">Comfortable</option>
                <option value="compact">Compact</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Timezone
              </label>
              <select
                aria-label="Timezone preference"
                value={preferences.timezone}
                onChange={(e) => updatePreferences({ timezone: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {[
                  'UTC',
                  'America/New_York',
                  'America/Los_Angeles',
                  'Europe/London',
                  'Europe/Berlin',
                  'Asia/Tokyo',
                  'Asia/Kolkata',
                ].map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Default Time Range
              </label>
              <select
                aria-label="Default time range"
                value={preferences.defaultTimeRange}
                onChange={(e) => updatePreferences({ defaultTimeRange: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {['1h', '6h', '24h', '7d', '30d', '90d'].map((r) => (
                  <option key={r} value={r}>
                    Last {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Reduced Motion
              </label>
              <select
                aria-label="Reduced motion preference"
                value={preferences.reducedMotion}
                onChange={(e) => updatePreferences({ reducedMotion: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="system">System</option>
                <option value="reduce">Reduce Motion</option>
                <option value="no-preference">Full Motion</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* TEAM TAB */}
      {activeTab === 'team' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Organization Members ({currentOrg?.name})
            </span>
            <Button variant="primary" size="sm" onClick={() => setIsInviteOpen(true)}>
              <UserPlus className="w-3.5 h-3.5 mr-1.5" /> Invite Member
            </Button>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            {membersLoading ? (
              <div className="p-6 space-y-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : members.length === 0 ? (
              <div className="p-6 divide-y divide-slate-100 dark:divide-slate-800">
                <div className="py-3 flex items-center justify-between text-xs">
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center text-xs">
                      O
                    </div>
                    <div>
                      <p className="font-bold text-slate-900 dark:text-slate-100">
                        Workspace Owner
                      </p>
                      <p className="text-slate-400 text-[11px]">owner@apiwatch.local</p>
                    </div>
                  </div>
                  <Badge variant="success">OWNER</Badge>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {members.map((m) => (
                  <div
                    key={m.id}
                    className="p-4 flex items-center justify-between text-xs hover:bg-slate-50/50 dark:hover:bg-slate-800/40"
                  >
                    <div className="flex items-center space-x-3">
                      <div className="w-8 h-8 rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center text-xs">
                        {m.user?.name?.charAt(0) || m.user?.email?.charAt(0) || 'M'}
                      </div>
                      <div>
                        <p className="font-bold text-slate-900 dark:text-slate-100">
                          {m.user?.name || 'Member'}
                        </p>
                        <p className="text-slate-400 text-[11px]">
                          {m.user?.email || 'user@company.com'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center space-x-3">
                      <select
                        value={m.role}
                        onChange={(e) => handleRoleChange(m.id, e.target.value)}
                        className="px-2 py-1 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
                      >
                        <option value="OWNER">OWNER</option>
                        <option value="ADMIN">ADMIN</option>
                        <option value="ENGINEER">ENGINEER</option>
                        <option value="VIEWER">VIEWER</option>
                      </select>

                      {m.role !== 'OWNER' && (
                        <button
                          onClick={() => handleRemoveMember(m.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600"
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
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center">
                <UserPlus className="w-4 h-4 mr-2 text-indigo-600" /> Invite Team Member
              </h3>
              <button onClick={() => setIsInviteOpen(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>

            <form onSubmit={handleInvite} className="space-y-3 text-xs">
              <Input
                label="Email Address"
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="developer@company.com"
              />

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Assigned RBAC Role
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg text-sm bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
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
                  onClick={() => setIsInviteOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={!inviteEmail.trim()}>
                  Send Invitation
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default SettingsPage;
