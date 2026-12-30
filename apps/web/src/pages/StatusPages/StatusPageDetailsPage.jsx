import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Radio,
  Layers,
  Server,
  Plus,
  Trash2,
  Edit,
  ExternalLink,
  Shield,
  CheckCircle,
  AlertTriangle,
  Globe,
  Bell,
  MessageSquare,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Eye,
} from 'lucide-react';
import statusPageApi from '../../services/status-page.api.js';
import servicesApi from '../../services/services.api.js';
import { Button } from '../../components/ui/Button.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import {
  formatAnnouncementType,
  formatChannelType,
  formatComponentStatus,
  formatDateTime,
  formatEnvironment,
  formatSeverity,
  formatStatus,
  formatTimezone,
  formatVisibility,
} from '../../utils/formatters.js';

export function StatusPageDetailsPage() {
  const { statusPageId } = useParams();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState('components'); // 'components' | 'announcements' | 'subscribers' | 'settings'

  // Modal states
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [isCompModalOpen, setIsCompModalOpen] = useState(false);
  const [isAnnounceModalOpen, setIsAnnounceModalOpen] = useState(false);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [selectedAnnouncement, setSelectedAnnouncement] = useState(null);

  // Form states
  const [groupName, setGroupName] = useState('');
  const [compName, setCompName] = useState('');
  const [compDescription, setCompDescription] = useState('');
  const [compGroupId, setCompGroupId] = useState('');
  const [compServiceId, setCompServiceId] = useState('');
  const [compStatus, setCompStatus] = useState('OPERATIONAL');
  const [compIsManual, setCompIsManual] = useState(false);

  // Announcement form
  const [announceTitle, setAnnounceTitle] = useState('');
  const [announceType, setAnnounceType] = useState('INCIDENT');
  const [announceStatus, setAnnounceStatus] = useState('INVESTIGATING');
  const [announceSeverity, setAnnounceSeverity] = useState('MINOR');
  const [announceMessage, setAnnounceMessage] = useState('');
  const [announceScheduledStart, setAnnounceScheduledStart] = useState('');
  const [announceScheduledEnd, setAnnounceScheduledEnd] = useState('');
  const [announceAffectedIds, setAnnounceAffectedIds] = useState([]);
  const [compShowUptime, setCompShowUptime] = useState(true);

  // Update form
  const [updateStatus, setUpdateStatus] = useState('INVESTIGATING');
  const [updateMessage, setUpdateMessage] = useState('');

  // Queries
  const { data: pageData, isLoading } = useQuery({
    queryKey: ['status-page', statusPageId],
    queryFn: () => statusPageApi.getStatusPage(statusPageId),
  });

  const { data: templatesData } = useQuery({
    queryKey: ['status-page-templates'],
    queryFn: () => statusPageApi.getTemplates(),
  });
  const templates = templatesData?.data || [];

  const { data: servicesData } = useQuery({
    queryKey: ['services-lookup'],
    queryFn: () => servicesApi.getServices({ limit: 100 }),
  });

  // Mutations
  const createGroupMutation = useMutation({
    mutationFn: (data) => statusPageApi.createGroup(statusPageId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['status-page', statusPageId] });
      setIsGroupModalOpen(false);
      setGroupName('');
    },
  });

  const deleteGroupMutation = useMutation({
    mutationFn: (groupId) => statusPageApi.deleteGroup(statusPageId, groupId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['status-page', statusPageId] });
    },
  });

  const createCompMutation = useMutation({
    mutationFn: (data) => statusPageApi.createComponent(statusPageId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['status-page', statusPageId] });
      setIsCompModalOpen(false);
      resetCompForm();
    },
  });

  const deleteCompMutation = useMutation({
    mutationFn: (compId) => statusPageApi.deleteComponent(statusPageId, compId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['status-page', statusPageId] });
    },
  });

  const reorderCompMutation = useMutation({
    mutationFn: (items) => statusPageApi.reorderComponents(statusPageId, items),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['status-page', statusPageId] });
    },
  });

  const createAnnounceMutation = useMutation({
    mutationFn: (data) => statusPageApi.createAnnouncement(statusPageId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['status-page', statusPageId] });
      setIsAnnounceModalOpen(false);
      setAnnounceTitle('');
      setAnnounceMessage('');
    },
  });

  const addUpdateMutation = useMutation({
    mutationFn: ({ announcementId, data }) =>
      statusPageApi.addUpdate(statusPageId, announcementId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['status-page', statusPageId] });
      setIsUpdateModalOpen(false);
      setUpdateMessage('');
    },
  });

  const verifyDomainMutation = useMutation({
    mutationFn: () => statusPageApi.verifyDomain(statusPageId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['status-page', statusPageId] });
    },
  });

  function resetCompForm() {
    setCompName('');
    setCompDescription('');
    setCompGroupId('');
    setCompServiceId('');
    setCompStatus('OPERATIONAL');
    setCompIsManual(false);
  }

  const page = pageData?.data;
  const services = servicesData?.data || [];

  if (isLoading || !page) {
    return <div className="p-8 text-center text-stone-500">Loading status page details...</div>;
  }

  const groups = page.componentGroups || [];
  const components = page.components || [];
  const announcements = page.announcements || [];
  const subscribers = page.subscribers || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-stone-200 dark:border-stone-800">
        <div>
          <div className="flex items-center space-x-2 text-xs text-stone-400 mb-1">
            <Link to="/status-pages" className="hover:text-orange-600 flex items-center">
              <ArrowLeft className="w-3.5 h-3.5 mr-1" />
              Status Pages
            </Link>
            <span>/</span>
            <span className="text-stone-600 dark:text-stone-300">{page.title}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 flex items-center">
            <Radio className="w-6 h-6 mr-2.5 text-orange-600 dark:text-orange-400" />
            {page.title}
          </h1>
          <p className="text-xs text-stone-400 mt-0.5">
            Public link: <span className="font-mono">/status/{page.slug}</span> • Visibility:{' '}
            {formatVisibility(page.visibility)}
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <a
            href={`/status/${page.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:bg-orange-100 transition-colors flex items-center"
          >
            Open Live Status Page
            <ExternalLink className="w-3.5 h-3.5 ml-1.5" />
          </a>
        </div>
      </div>

      {/* Custom Domain Card */}
      {page.customDomain && (
        <div className="p-4 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center space-x-3">
            <Globe className="w-5 h-5 text-orange-500" />
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-bold text-stone-900 dark:text-stone-100">
                  {page.customDomain}
                </span>
                {page.domainVerified ? (
                  <Badge variant="default" className="text-[10px]">
                    Verified
                  </Badge>
                ) : (
                  <Badge variant="destructive" className="text-[10px]">
                    Pending Verification
                  </Badge>
                )}
              </div>
              {!page.domainVerified && page.domainVerificationToken && (
                <p className="text-[11px] text-stone-500 mt-1">
                  Add a <span className="font-semibold">TXT</span> DNS record with value:{' '}
                  <code className="bg-stone-100 dark:bg-stone-800 px-1.5 py-0.5 rounded font-mono">
                    {page.domainVerificationToken}
                  </code>
                </p>
              )}
            </div>
          </div>

          {!page.domainVerified && (
            <Button
              size="sm"
              onClick={() => verifyDomainMutation.mutate()}
              disabled={verifyDomainMutation.isPending}
            >
              Verify Domain
            </Button>
          )}
        </div>
      )}

      {/* Tabs */}
      <div className="flex space-x-1 border-b border-stone-200 dark:border-stone-800">
        <button
          onClick={() => setActiveTab('components')}
          className={`px-4 py-2 font-medium text-xs transition-colors border-b-2 ${
            activeTab === 'components'
              ? 'border-orange-600 text-orange-600 dark:text-orange-400'
              : 'border-transparent text-stone-500 hover:text-stone-700'
          }`}
        >
          Components & Groups ({components.length})
        </button>
        <button
          onClick={() => setActiveTab('announcements')}
          className={`px-4 py-2 font-medium text-xs transition-colors border-b-2 ${
            activeTab === 'announcements'
              ? 'border-orange-600 text-orange-600 dark:text-orange-400'
              : 'border-transparent text-stone-500 hover:text-stone-700'
          }`}
        >
          Announcements & Incidents ({announcements.length})
        </button>
        <button
          onClick={() => setActiveTab('subscribers')}
          className={`px-4 py-2 font-medium text-xs transition-colors border-b-2 ${
            activeTab === 'subscribers'
              ? 'border-orange-600 text-orange-600 dark:text-orange-400'
              : 'border-transparent text-stone-500 hover:text-stone-700'
          }`}
        >
          Subscribers ({subscribers.length})
        </button>
        <button
          onClick={() => setActiveTab('preview')}
          className={`px-4 py-2 font-medium text-xs transition-colors border-b-2 flex items-center gap-1.5 ${
            activeTab === 'preview'
              ? 'border-orange-600 text-orange-600 dark:text-orange-400'
              : 'border-transparent text-stone-500 hover:text-stone-700'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          Live Preview
        </button>
      </div>

      {/* Components Tab */}
      {activeTab === 'components' && (
        <div className="space-y-6">
          <div className="flex justify-end space-x-2">
            <Button variant="outline" size="sm" onClick={() => setIsGroupModalOpen(true)}>
              <Layers className="w-3.5 h-3.5 mr-1" />
              Add Group
            </Button>
            <Button size="sm" onClick={() => setIsCompModalOpen(true)}>
              <Plus className="w-3.5 h-3.5 mr-1" />
              Add Component
            </Button>
          </div>

          {components.length === 0 ? (
            <div className="p-8 text-center rounded-2xl border border-dashed border-stone-300 dark:border-stone-800 bg-white dark:bg-stone-900 text-xs text-stone-500">
              No components added to this status page. Add your first component or group to show
              uptime bars.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Render by Groups */}
              {groups.map((group) => {
                const groupComps = components.filter((c) => c.groupId === group.id);
                return (
                  <div
                    key={group.id}
                    className="p-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 space-y-3"
                  >
                    <div className="flex items-center justify-between pb-2 border-b border-stone-100 dark:border-stone-800">
                      <span className="font-bold text-xs uppercase tracking-wider text-stone-500">
                        {group.name}
                      </span>
                      <button
                        onClick={() => deleteGroupMutation.mutate(group.id)}
                        className="p-1 text-stone-400 hover:text-red-500"
                        title="Delete Group"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="space-y-2">
                      {groupComps.map((c, idx) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between p-3 rounded-xl bg-stone-50 dark:bg-stone-800/40 text-xs"
                        >
                          <div>
                            <span className="font-semibold text-stone-900 dark:text-stone-100">
                              {c.name}
                            </span>
                            {c.description && (
                              <p className="text-[11px] text-stone-400">{c.description}</p>
                            )}
                          </div>
                          <div className="flex items-center space-x-2">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => {
                                const prev = groupComps[idx - 1];
                                reorderCompMutation.mutate([
                                  { id: c.id, order: idx - 1, groupId: group.id },
                                  { id: prev.id, order: idx, groupId: group.id },
                                ]);
                              }}
                              className="p-1 text-stone-400 hover:text-stone-700 disabled:opacity-30"
                              title="Move Up"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === groupComps.length - 1}
                              onClick={() => {
                                const next = groupComps[idx + 1];
                                reorderCompMutation.mutate([
                                  { id: c.id, order: idx + 1, groupId: group.id },
                                  { id: next.id, order: idx, groupId: group.id },
                                ]);
                              }}
                              className="p-1 text-stone-400 hover:text-stone-700 disabled:opacity-30"
                              title="Move Down"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <Badge variant={c.status === 'OPERATIONAL' ? 'default' : 'destructive'}>
                              {formatComponentStatus(c.status)}
                            </Badge>
                            <button
                              onClick={() => deleteCompMutation.mutate(c.id)}
                              className="text-stone-400 hover:text-red-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}

              {/* Ungrouped components */}
              {components.some((c) => !c.groupId) && (
                <div className="p-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 space-y-2">
                  <span className="font-bold text-xs uppercase tracking-wider text-stone-500">
                    Ungrouped Components
                  </span>
                  {components
                    .filter((c) => !c.groupId)
                    .map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between p-3 rounded-xl bg-stone-50 dark:bg-stone-800/40 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-stone-900 dark:text-stone-100">
                            {c.name}
                          </span>
                          {c.description && (
                            <p className="text-[11px] text-stone-400">{c.description}</p>
                          )}
                        </div>
                        <div className="flex items-center space-x-3">
                          <Badge variant={c.status === 'OPERATIONAL' ? 'default' : 'destructive'}>
                            {formatComponentStatus(c.status)}
                          </Badge>
                          <button
                            onClick={() => deleteCompMutation.mutate(c.id)}
                            className="text-stone-400 hover:text-red-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Announcements Tab */}
      {activeTab === 'announcements' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setIsAnnounceModalOpen(true)}>
              <Plus className="w-3.5 h-3.5 mr-1" />
              New Announcement
            </Button>
          </div>

          {announcements.length === 0 ? (
            <div className="p-8 text-center rounded-2xl border border-dashed border-stone-300 dark:border-stone-800 bg-white dark:bg-stone-900 text-xs text-stone-500">
              No active or past announcements posted on this status page.
            </div>
          ) : (
            <div className="space-y-4">
              {announcements.map((ann) => (
                <div
                  key={ann.id}
                  className="p-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center space-x-2">
                        <Badge variant={ann.type === 'INCIDENT' ? 'destructive' : 'secondary'}>
                          {formatAnnouncementType(ann.type)}
                        </Badge>
                        <h4 className="font-bold text-sm text-stone-900 dark:text-stone-100">
                          {ann.title}
                        </h4>
                      </div>
                      <span className="text-[11px] text-stone-400">
                        Status:{' '}
                        <strong className="text-stone-700 dark:text-stone-300">
                          {formatStatus(ann.status)}
                        </strong>{' '}
                        • Severity: {formatSeverity(ann.severity)} • {formatDateTime(ann.createdAt)}
                      </span>
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedAnnouncement(ann);
                        setUpdateStatus(ann.status);
                        setIsUpdateModalOpen(true);
                      }}
                    >
                      <MessageSquare className="w-3.5 h-3.5 mr-1" />
                      Post Update
                    </Button>
                  </div>

                  {/* Updates timeline */}
                  <div className="pl-4 border-l-2 border-stone-200 dark:border-stone-800 space-y-3 pt-1">
                    {(ann.updates || []).map((u) => (
                      <div key={u.id} className="text-xs space-y-1">
                        <div className="flex items-center space-x-2 font-semibold text-stone-700 dark:text-stone-300">
                          <span className="text-[10px] text-orange-600 dark:text-orange-400">
                            {formatStatus(u.status)}
                          </span>
                          <span className="text-[10px] text-stone-400">
                            • {formatDateTime(u.createdAt)}
                          </span>
                        </div>
                        <p className="text-stone-600 dark:text-stone-300">{u.message}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Subscribers Tab */}
      {activeTab === 'subscribers' && (
        <div className="p-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100">
              Active Subscribers
            </h3>
            <span className="text-xs text-stone-500">
              {subscribers.filter((s) => s.verified).length} verified of {subscribers.length} total
            </span>
          </div>

          <div className="space-y-2">
            {subscribers.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between p-3 rounded-xl bg-stone-50 dark:bg-stone-800/40 text-xs"
              >
                <div>
                  <span className="font-semibold text-stone-800 dark:text-stone-200">
                    {s.destination}
                  </span>
                  <Badge variant="outline" className="ml-2 text-[10px]">
                    {formatChannelType(s.type)}
                  </Badge>
                </div>
                <div className="flex items-center space-x-2">
                  <Badge variant={s.verified ? 'default' : 'secondary'}>
                    {s.verified ? 'Verified' : 'Pending'}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live Preview Tab */}
      {activeTab === 'preview' &&
        (() => {
          const hasOutage = components.some(
            (c) => c.status === 'MAJOR_OUTAGE' || c.status === 'PARTIAL_OUTAGE'
          );
          const hasDegraded = components.some((c) => c.status === 'DEGRADED_PERFORMANCE');
          const bannerColor = hasOutage
            ? '#dc2626'
            : hasDegraded
              ? '#d97706'
              : page.branding?.accentColor || '#10b981';
          const bannerText = hasOutage
            ? 'Active Service Disruption'
            : hasDegraded
              ? 'Partial System Degradation'
              : 'All Systems Operational';
          return (
            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100">
                    {page.title}
                  </h2>
                  {page.description && <p className="text-xs text-stone-500">{page.description}</p>}
                </div>
                <span className="text-[11px] px-2.5 py-1 rounded-full bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300 font-semibold">
                  Live Preview ({formatTimezone(page.timezone || 'UTC')})
                </span>
              </div>

              <div
                className="p-4 rounded-xl text-white font-semibold text-sm flex items-center justify-between"
                style={{ backgroundColor: bannerColor }}
              >
                <span>{bannerText}</span>
                <span className="text-xs opacity-90">90-day uptime preview</span>
              </div>

              <div className="space-y-3">
                {components.map((c) => {
                  const barClass =
                    c.status === 'MAJOR_OUTAGE'
                      ? 'bg-red-500/90'
                      : c.status === 'PARTIAL_OUTAGE' || c.status === 'DEGRADED_PERFORMANCE'
                        ? 'bg-amber-500/90'
                        : 'bg-emerald-500/90';
                  return (
                    <div
                      key={c.id}
                      className="p-4 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-stone-900 dark:text-stone-100">
                          {c.name}
                        </span>
                        <Badge variant={c.status === 'OPERATIONAL' ? 'default' : 'destructive'}>
                          {formatComponentStatus(c.status)}
                        </Badge>
                      </div>
                      {c.showUptime !== false && (
                        <div className="flex gap-0.5 h-5">
                          {Array.from({ length: 45 }).map((_, i) => (
                            <div
                              key={i}
                              className={`flex-1 rounded-sm ${i === 44 ? barClass : 'bg-emerald-500/90'}`}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

      {/* Add Group Modal */}
      <Modal
        isOpen={isGroupModalOpen}
        onClose={() => setIsGroupModalOpen(false)}
        title="Add Component Group"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createGroupMutation.mutate({ name: groupName });
          }}
          className="space-y-4"
        >
          <Input
            label="Group Name"
            placeholder="e.g. APIs & Gateways, Databases"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            required
          />
          <div className="flex justify-end space-x-2">
            <Button variant="outline" type="button" onClick={() => setIsGroupModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Group</Button>
          </div>
        </form>
      </Modal>

      {/* Add Component Modal */}
      <Modal
        isOpen={isCompModalOpen}
        onClose={() => setIsCompModalOpen(false)}
        title="Add Component"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createCompMutation.mutate({
              name: compName,
              description: compDescription || null,
              groupId: compGroupId || null,
              serviceId: compServiceId || null,
              status: compStatus,
              isManual: compIsManual,
            });
          }}
          className="space-y-4"
        >
          <Input
            label="Component Name"
            placeholder="e.g. Auth Service, Checkout API"
            value={compName}
            onChange={(e) => setCompName(e.target.value)}
            required
          />

          <Input
            label="Description"
            placeholder="e.g. Handles OAuth2 token issue and validation"
            value={compDescription}
            onChange={(e) => setCompDescription(e.target.value)}
          />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Component Group
              </label>
              <select
                className="w-full text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 px-3 py-2 text-stone-900 dark:text-stone-100"
                value={compGroupId}
                onChange={(e) => setCompGroupId(e.target.value)}
              >
                <option value="">(None - Ungrouped)</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Link to Monitored Service
              </label>
              <select
                className="w-full text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 px-3 py-2 text-stone-900 dark:text-stone-100"
                value={compServiceId}
                onChange={(e) => setCompServiceId(e.target.value)}
              >
                <option value="">(Manual Status - No Monitored Service)</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({formatEnvironment(s.environment)})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end space-x-2">
            <Button variant="outline" type="button" onClick={() => setIsCompModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Create Component</Button>
          </div>
        </form>
      </Modal>

      {/* New Announcement Modal */}
      <Modal
        isOpen={isAnnounceModalOpen}
        onClose={() => setIsAnnounceModalOpen(false)}
        title="New Announcement"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createAnnounceMutation.mutate({
              title: announceTitle,
              type: announceType,
              status: announceStatus,
              severity: announceSeverity,
              initialMessage: announceMessage,
              scheduledStart:
                announceType === 'MAINTENANCE' && announceScheduledStart
                  ? announceScheduledStart
                  : undefined,
              scheduledEnd:
                announceType === 'MAINTENANCE' && announceScheduledEnd
                  ? announceScheduledEnd
                  : undefined,
              affectedComponentIds: announceAffectedIds,
            });
          }}
          className="space-y-4"
        >
          {templates.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Apply Update Template (Optional)
              </label>
              <select
                className="w-full text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 px-3 py-2 text-stone-900 dark:text-stone-100"
                defaultValue=""
                onChange={(e) => {
                  const tpl = templates.find((t) => t.id === e.target.value);
                  if (tpl) {
                    setAnnounceType(tpl.type);
                    setAnnounceStatus(tpl.status);
                    setAnnounceMessage(tpl.message);
                  }
                }}
              >
                <option value="">-- Choose a template --</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {formatAnnouncementType(t.type)} — {t.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <Input
            label="Announcement Title"
            placeholder="e.g. Elevated Latency in US-East"
            value={announceTitle}
            onChange={(e) => setAnnounceTitle(e.target.value)}
            required
          />

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Type
              </label>
              <select
                className="w-full text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 px-3 py-2 text-stone-900 dark:text-stone-100"
                value={announceType}
                onChange={(e) => {
                  const nextType = e.target.value;
                  setAnnounceType(nextType);
                  setAnnounceStatus(nextType === 'MAINTENANCE' ? 'SCHEDULED' : 'INVESTIGATING');
                }}
              >
                <option value="INCIDENT">Incident</option>
                <option value="MAINTENANCE">Maintenance</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Status
              </label>
              <select
                className="w-full text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 px-3 py-2 text-stone-900 dark:text-stone-100"
                value={announceStatus}
                onChange={(e) => setAnnounceStatus(e.target.value)}
              >
                <option value="INVESTIGATING">Investigating</option>
                <option value="IDENTIFIED">Identified</option>
                <option value="MONITORING">Monitoring</option>
                <option value="RESOLVED">Resolved</option>
                <option value="SCHEDULED">Scheduled</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="COMPLETED">Completed</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Severity
              </label>
              <select
                className="w-full text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 px-3 py-2 text-stone-900 dark:text-stone-100"
                value={announceSeverity}
                onChange={(e) => setAnnounceSeverity(e.target.value)}
              >
                <option value="MINOR">Minor</option>
                <option value="MAJOR">Major</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </div>
          </div>

          {announceType === 'MAINTENANCE' && (
            <div className="grid grid-cols-2 gap-2">
              <Input
                label="Scheduled Start"
                type="datetime-local"
                value={announceScheduledStart}
                onChange={(e) => setAnnounceScheduledStart(e.target.value)}
              />
              <Input
                label="Scheduled End"
                type="datetime-local"
                value={announceScheduledEnd}
                onChange={(e) => setAnnounceScheduledEnd(e.target.value)}
              />
            </div>
          )}

          {components.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Affected Components
              </label>
              <div className="flex flex-wrap gap-2">
                {components.map((c) => {
                  const checked = announceAffectedIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setAnnounceAffectedIds((prev) =>
                            checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                          );
                        }}
                      />
                      <span>{c.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Initial Update Message
            </label>
            <textarea
              className="w-full text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 p-3 text-stone-900 dark:text-stone-100 h-24 outline-none"
              placeholder="We are investigating elevated response times affecting..."
              value={announceMessage}
              onChange={(e) => setAnnounceMessage(e.target.value)}
              required
            />
          </div>

          <div className="flex justify-end space-x-2">
            <Button variant="outline" type="button" onClick={() => setIsAnnounceModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Publish Announcement</Button>
          </div>
        </form>
      </Modal>

      {/* Add Progress Update Modal */}
      {selectedAnnouncement && (
        <Modal
          isOpen={isUpdateModalOpen}
          onClose={() => setIsUpdateModalOpen(false)}
          title="Post Announcement Update"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addUpdateMutation.mutate({
                announcementId: selectedAnnouncement.id,
                data: {
                  status: updateStatus,
                  message: updateMessage,
                },
              });
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Updated Status
              </label>
              <select
                className="w-full text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 px-3 py-2 text-stone-900 dark:text-stone-100"
                value={updateStatus}
                onChange={(e) => setUpdateStatus(e.target.value)}
              >
                <option value="INVESTIGATING">Investigating</option>
                <option value="IDENTIFIED">Identified</option>
                <option value="MONITORING">Monitoring</option>
                <option value="RESOLVED">Resolved</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Message
              </label>
              <textarea
                className="w-full text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 p-3 text-stone-900 dark:text-stone-100 h-24 outline-none"
                placeholder="A fix has been deployed and we are monitoring recovery..."
                value={updateMessage}
                onChange={(e) => setUpdateMessage(e.target.value)}
                required
              />
            </div>

            <div className="flex justify-end space-x-2">
              <Button variant="outline" type="button" onClick={() => setIsUpdateModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Post Update</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export default StatusPageDetailsPage;
