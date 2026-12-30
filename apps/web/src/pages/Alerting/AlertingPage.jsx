/**
 * Alerting & Notifications Page
 * Configures notification channels (Slack, Webhook, Email, Discord, Teams)
 * and alert rules with live dispatch testing.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  CheckCircle2,
  ExternalLink,
  Flame,
  Mail,
  Plus,
  Radio,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { alertingApi } from '../../services/alerting.api.js';
import { BacktestPanel } from '../../components/backtest/BacktestPanel.jsx';
import {
  formatChannelType,
  formatSeverity,
  formatSeverityWithCode,
  getFriendlyErrorMessage,
  maskWebhookUrl,
} from '../../utils/formatters.js';

export function AlertingPage() {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('channels'); // channels | rules
  const [isChannelModalOpen, setIsChannelModalOpen] = useState(false);
  const [isRuleModalOpen, setIsRuleModalOpen] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState(null); // { type: 'success' | 'error', text: string }
  const [deleteTarget, setDeleteTarget] = useState(null); // { type: 'channel' | 'rule', id }
  const [isDeleting, setIsDeleting] = useState(false);
  const [simulatingRuleId, setSimulatingRuleId] = useState(null);

  // Channels state
  const {
    data: channelsData,
    isLoading: channelsLoading,
    isError: channelsError,
    error: channelsErrObj,
    refetch: refetchChannels,
  } = useQuery({
    queryKey: ['alert-channels'],
    queryFn: () => alertingApi.getChannels(),
  });

  // Rules state
  const {
    data: rulesData,
    isLoading: rulesLoading,
    refetch: refetchRules,
  } = useQuery({
    queryKey: ['alert-rules'],
    queryFn: () => alertingApi.getRules(),
  });

  const channels = channelsData?.channels || [];
  const rules = rulesData?.rules || [];

  // Form states for creating Channel
  const [channelName, setChannelName] = useState('');
  const [channelType, setChannelType] = useState('SLACK');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [emailAddress, setEmailAddress] = useState('');

  // Form states for creating Rule
  const [ruleName, setRuleName] = useState('');
  const [selectedSeverities, setSelectedSeverities] = useState(['SEV1', 'SEV2']);

  const handleCreateChannel = async (e) => {
    e.preventDefault();
    try {
      const config = channelType === 'EMAIL' ? { recipients: [emailAddress] } : { webhookUrl };
      await alertingApi.createChannel({
        name: channelName.trim(),
        type: channelType,
        config,
        isEnabled: true,
      });
      setIsChannelModalOpen(false);
      setChannelName('');
      setWebhookUrl('');
      setEmailAddress('');
      refetchChannels();
    } catch (err) {
      console.error('[AlertingPage] Failed to create channel:', err);
      setFeedbackBanner({
        type: 'error',
        text: getFriendlyErrorMessage(
          err,
          "Couldn't create notification channel. Please try again."
        ),
      });
    }
  };

  const handleCreateRule = async (e) => {
    e.preventDefault();
    try {
      await alertingApi.createRule({
        name: ruleName.trim(),
        severities: selectedSeverities,
        environments: ['prod'],
        channelIds: channels.map((c) => c.id),
        isEnabled: true,
      });
      setIsRuleModalOpen(false);
      setRuleName('');
      refetchRules();
    } catch (err) {
      console.error('[AlertingPage] Failed to create rule:', err);
      setFeedbackBanner({
        type: 'error',
        text: getFriendlyErrorMessage(err, "Couldn't create alert rule. Please try again."),
      });
    }
  };

  const handleTestChannel = async (id, name) => {
    try {
      const res = await alertingApi.testChannel(id);
      setFeedbackBanner({
        type: 'success',
        text: res.message || `Test alert sent to ${name}.`,
      });
      setTimeout(() => setFeedbackBanner(null), 5000);
    } catch (err) {
      setFeedbackBanner({
        type: 'error',
        text: getFriendlyErrorMessage(err, `Couldn't send test alert to ${name}.`),
      });
    }
  };

  const handleDeleteChannel = (id) => {
    setDeleteTarget({ type: 'channel', id });
  };

  const handleDeleteRule = (id) => {
    setDeleteTarget({ type: 'rule', id });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      if (deleteTarget.type === 'channel') {
        await alertingApi.deleteChannel(deleteTarget.id);
        toast.success('Notification channel deleted.');
        refetchChannels();
      } else {
        await alertingApi.deleteRule(deleteTarget.id);
        toast.success('Alert rule deleted.');
        refetchRules();
      }
      setDeleteTarget(null);
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err, "Couldn't delete this item. Please try again."));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-stone-200 dark:border-stone-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 flex items-center">
            <Bell className="w-6 h-6 mr-2 text-orange-600 dark:text-orange-400" /> Alerting &
            Notification Rules
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
            Configure Slack webhooks, email paging, severity routing, and automated on-call
            dispatching.
          </p>
        </div>

        <div>
          {activeTab === 'channels' ? (
            <Button variant="primary" size="sm" onClick={() => setIsChannelModalOpen(true)}>
              <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Notification Channel
            </Button>
          ) : (
            <Button variant="primary" size="sm" onClick={() => setIsRuleModalOpen(true)}>
              <Plus className="w-3.5 h-3.5 mr-1.5" /> Create Alert Rule
            </Button>
          )}
        </div>
      </div>

      {/* Feedback banner */}
      {feedbackBanner && (
        <div
          role={feedbackBanner.type === 'error' ? 'alert' : 'status'}
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 animate-fadeIn ${
            feedbackBanner.type === 'error'
              ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-center space-x-2">
            <CheckCircle2
              className={`w-4 h-4 shrink-0 ${
                feedbackBanner.type === 'error' ? 'hidden' : 'text-emerald-600'
              }`}
            />
            <span>{feedbackBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="text-current opacity-60 hover:opacity-100"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center space-x-2 border-b border-stone-200 dark:border-stone-800 text-xs">
        <button
          onClick={() => setActiveTab('channels')}
          className={`px-4 py-2 font-medium border-b-2 transition-all ${
            activeTab === 'channels'
              ? 'border-orange-600 text-orange-600 dark:text-orange-400'
              : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-300'
          }`}
        >
          Notification Channels ({channels.length})
        </button>
        <button
          onClick={() => setActiveTab('rules')}
          className={`px-4 py-2 font-medium border-b-2 transition-all ${
            activeTab === 'rules'
              ? 'border-orange-600 text-orange-600 dark:text-orange-400'
              : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-300'
          }`}
        >
          Alert Rules ({rules.length})
        </button>
      </div>

      {/* CHANNELS TAB */}
      {activeTab === 'channels' && (
        <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden">
          {channelsLoading ? (
            <div className="p-8 space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : channelsError ? (
            <div className="p-4">
              <ErrorState
                title="Failed to load alert channels"
                error={channelsErrObj}
                onRetry={refetchChannels}
              />
            </div>
          ) : channels.length === 0 ? (
            <EmptyState
              title="No alert channels configured"
              description="Add Slack, Email, or Webhooks to receive real-time incident notifications."
              action={
                <Button variant="primary" size="sm" onClick={() => setIsChannelModalOpen(true)}>
                  <Plus className="w-3.5 h-3.5 mr-1" /> Add Channel
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-stone-100 dark:divide-stone-800">
              {channels.map((ch) => (
                <div
                  key={ch.id}
                  className="p-4 flex items-center justify-between text-xs hover:bg-stone-50/50 dark:hover:bg-stone-800/40"
                >
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      <span className="font-bold text-stone-900 dark:text-stone-100">
                        {ch.name}
                      </span>
                      <Badge variant="default">{formatChannelType(ch.type)}</Badge>
                      <Badge variant={ch.isEnabled ? 'success' : 'default'}>
                        {ch.isEnabled ? 'Active' : 'Disabled'}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-stone-400">
                      {ch.config?.webhookUrl
                        ? maskWebhookUrl(ch.config.webhookUrl)
                        : ch.config?.recipients?.join(', ') || 'Configured'}
                    </p>
                  </div>

                  <div className="flex items-center space-x-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleTestChannel(ch.id, ch.name)}
                      className="border-orange-300 text-orange-600 dark:border-orange-800 dark:text-orange-300"
                    >
                      <Send className="w-3 h-3 mr-1" /> Send Test Alert
                    </Button>
                    <button
                      onClick={() => handleDeleteChannel(ch.id)}
                      className="p-1.5 text-stone-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* RULES TAB */}
      {activeTab === 'rules' && (
        <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden">
          {rulesLoading ? (
            <div className="p-8 space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : rules.length === 0 ? (
            <EmptyState
              title="No alert rules created"
              description="Create automated routing rules to page responders when services degrade."
              action={
                <Button variant="primary" size="sm" onClick={() => setIsRuleModalOpen(true)}>
                  <Plus className="w-3.5 h-3.5 mr-1" /> Create First Rule
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-stone-100 dark:divide-stone-800">
              {rules.map((rule) => (
                <div key={rule.id} className="p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs hover:bg-stone-50/50 dark:hover:bg-stone-800/40 rounded-lg p-1">
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <span className="font-bold text-stone-900 dark:text-stone-100">
                          {rule.name}
                        </span>
                        <Badge variant={rule.isEnabled !== false ? 'success' : 'default'}>
                          {rule.isEnabled !== false ? 'Active' : 'Paused'}
                        </Badge>
                        {rule.managedBy === 'CODE' && (
                          <Badge variant="outline">
                            Synced from repository
                            {rule.sourceRepo && (
                              <a
                                href={rule.sourceRepo}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ml-1 underline"
                              >
                                (Repo)
                              </a>
                            )}
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-stone-500">
                        Severity:{' '}
                        {(rule.severities || ['SEV1', 'SEV2'])
                          .map((s) => formatSeverity(s))
                          .join(', ')}{' '}
                        • Target:{' '}
                        {rule.serviceIds?.length
                          ? `${rule.serviceIds.length} Service(s)`
                          : 'All Monitored Services'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          setSimulatingRuleId((cur) => (cur === rule.id ? null : rule.id))
                        }
                      >
                        {simulatingRuleId === rule.id ? 'Hide Preview' : 'Preview Past Alerts'}
                      </Button>
                      <button
                        onClick={() => handleDeleteRule(rule.id)}
                        disabled={rule.managedBy === 'CODE'}
                        title={
                          rule.managedBy === 'CODE'
                            ? 'Read-only — edit this rule in your Git repository'
                            : 'Delete rule'
                        }
                        className="p-1.5 text-stone-400 hover:text-red-600 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {simulatingRuleId === rule.id && (
                    <BacktestPanel
                      mode="rule"
                      rule={rule}
                      title={`Simulate "${rule.name}" on last 7 or 30 days`}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add Channel Modal */}
      {isChannelModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-2xl shadow-xl w-full max-w-md border border-stone-200 dark:border-stone-800 p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-stone-200 dark:border-stone-800">
              <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100">
                Add Alert Notification Channel
              </h3>
              <button onClick={() => setIsChannelModalOpen(false)}>
                <X className="w-4 h-4 text-stone-400" />
              </button>
            </div>

            <form onSubmit={handleCreateChannel} className="space-y-3 text-xs">
              <Input
                label="Channel Name"
                required
                value={channelName}
                onChange={(e) => setChannelName(e.target.value)}
                placeholder="e.g. #ops-critical-alerts"
              />

              <div>
                <label className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Channel Type
                </label>
                <select
                  value={channelType}
                  onChange={(e) => setChannelType(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg text-sm bg-white dark:bg-stone-900 border-stone-300 dark:border-stone-700"
                >
                  <option value="SLACK">Slack Webhook</option>
                  <option value="EMAIL">Email Address</option>
                  <option value="WEBHOOK">Custom HTTPS Webhook</option>
                  <option value="DISCORD">Discord</option>
                  <option value="TEAMS">Microsoft Teams</option>
                </select>
              </div>

              {channelType === 'EMAIL' ? (
                <Input
                  label="Recipient Email Address"
                  type="email"
                  required
                  value={emailAddress}
                  onChange={(e) => setEmailAddress(e.target.value)}
                  placeholder="oncall@company.com"
                />
              ) : (
                <Input
                  label="Destination Webhook URL"
                  type="url"
                  required
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://hooks.slack.com/services/..."
                />
              )}

              <div className="pt-2 flex justify-end space-x-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsChannelModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={!channelName.trim()}>
                  Add Channel
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Rule Modal */}
      {isRuleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-2xl shadow-xl w-full max-w-md border border-stone-200 dark:border-stone-800 p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-stone-200 dark:border-stone-800">
              <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100">
                Create Alert Notification Rule
              </h3>
              <button onClick={() => setIsRuleModalOpen(false)}>
                <X className="w-4 h-4 text-stone-400" />
              </button>
            </div>

            <form onSubmit={handleCreateRule} className="space-y-3 text-xs">
              <Input
                label="Rule Name"
                required
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                placeholder="e.g. Page On-Call on Production Outage"
              />

              <div>
                <label className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Trigger on Severities
                </label>
                <div className="flex items-center space-x-2 pt-1">
                  {['SEV1', 'SEV2', 'SEV3', 'SEV4'].map((sev) => {
                    const active = selectedSeverities.includes(sev);
                    return (
                      <button
                        key={sev}
                        type="button"
                        onClick={() => {
                          if (active)
                            setSelectedSeverities((prev) => prev.filter((s) => s !== sev));
                          else setSelectedSeverities((prev) => [...prev, sev]);
                        }}
                        className={`px-2.5 py-1 rounded text-xs font-bold border transition-colors ${
                          active
                            ? 'bg-orange-600 text-white border-orange-600'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 border-stone-300 dark:border-stone-700'
                        }`}
                      >
                        {formatSeverityWithCode(sev)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 flex justify-end space-x-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsRuleModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={!ruleName.trim()}>
                  Create Rule
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={deleteTarget?.type === 'channel' ? 'Delete Alert Channel' : 'Delete Alert Rule'}
        description={
          deleteTarget?.type === 'channel'
            ? 'Delete this alert notification channel? Active rules referencing it will stop delivering.'
            : 'Delete this alert rule? You will no longer receive alerts for its conditions.'
        }
        confirmLabel="Delete"
        isPending={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default AlertingPage;
