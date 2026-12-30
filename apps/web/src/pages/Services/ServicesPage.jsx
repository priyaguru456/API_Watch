/**
 * Services Page
 * Advanced monitored services table featuring search, multi-factor filtering,
 * saved views, bulk actions (pause, resume, delete), live probe tests, and outage simulations.
 */
import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ExternalLink,
  Flame,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  Trash2,
  Zap,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useOrg } from '../../context/OrgContext.jsx';
import { useServices } from '../../hooks/useServices.js';
import { servicesApi } from '../../services/services.api.js';
import { ServiceFormModal } from './components/ServiceFormModal.jsx';
import {
  formatEnvironment,
  formatInterval,
  formatSeverity,
  formatStatus,
  getFriendlyErrorMessage,
} from '../../utils/formatters.js';

export function ServicesPage() {
  const toast = useToast();
  const { canMutate } = useOrg();
  const { data: servicesData, isLoading, error, refetch } = useServices();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [envFilter, setEnvFilter] = useState('ALL');
  const [activeTab, setActiveTab] = useState('all'); // all | prod | failing | critical
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingService, setEditingService] = useState(null);
  const [bulkActionLoading, setBulkActionLoading] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const services = useMemo(() => {
    return servicesData?.services || (Array.isArray(servicesData) ? servicesData : []);
  }, [servicesData]);

  // Filtered & sorted services
  const filteredServices = useMemo(() => {
    return services.filter((s) => {
      // Saved views tabs
      if (activeTab === 'prod' && s.environment !== 'prod') return false;
      if (activeTab === 'failing' && s.status !== 'DOWN' && s.status !== 'DEGRADED') return false;
      if (activeTab === 'critical' && s.criticality !== 'CRITICAL') return false;

      // Dropdown filters
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (envFilter !== 'ALL' && s.environment !== envFilter) return false;

      // Text search
      if (search.trim()) {
        const query = search.toLowerCase();
        const matchesName = s.name?.toLowerCase().includes(query);
        const matchesUrl = s.url?.toLowerCase().includes(query);
        if (!matchesName && !matchesUrl) return false;
      }

      return true;
    });
  }, [services, activeTab, statusFilter, envFilter, search]);

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredServices.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredServices.map((s) => s.id)));
    }
  };

  const toggleSelectOne = (id) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const handleBulkAction = async (action) => {
    if (selectedIds.size === 0) return;
    setBulkActionLoading(true);
    try {
      await servicesApi.bulkActions({
        action,
        serviceIds: Array.from(selectedIds),
      });
      setSelectedIds(new Set());
      refetch();
    } catch (_err) {
      // handled
    } finally {
      setBulkActionLoading(false);
    }
  };

  const handleSimulateFlip = async (id, currentStatus) => {
    try {
      const nextStatus = currentStatus === 'DOWN' ? 'OPERATIONAL' : 'DOWN';
      await servicesApi.simulateFlip(id, { status: nextStatus });
      refetch();
    } catch (_err) {
      // handled
    }
  };

  const handleDelete = (id) => {
    setDeleteTargetId(id);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTargetId) return;
    setIsDeleting(true);
    try {
      await servicesApi.delete(deleteTargetId);
      toast.success('Monitored service deleted.');
      setDeleteTargetId(null);
      refetch();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err, "Couldn't delete this service."));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Title & Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-stone-200 dark:border-stone-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Monitored Services
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
            Manage monitored APIs, check schedules, multi-region checks, and validation rules.
          </p>
        </div>
        <div className="flex items-center space-x-2.5">
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
          </Button>
          {canMutate && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setEditingService(null);
                setIsFormOpen(true);
              }}
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Service
            </Button>
          )}
        </div>
      </div>

      {/* Saved Views Tabs */}
      <div className="flex items-center space-x-1 border-b border-stone-200 dark:border-stone-800 text-xs">
        {[
          { key: 'all', label: 'All Services', count: services.length },
          {
            key: 'prod',
            label: 'Production Only',
            count: services.filter((s) => s.environment === 'prod').length,
          },
          {
            key: 'failing',
            label: 'Failing & Down',
            count: services.filter((s) => s.status === 'DOWN' || s.status === 'DEGRADED').length,
          },
          {
            key: 'critical',
            label: 'Critical Tier',
            count: services.filter((s) => s.criticality === 'CRITICAL').length,
          },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-3.5 py-2 font-medium border-b-2 transition-all flex items-center space-x-1.5 ${
              activeTab === tab.key
                ? 'border-orange-600 text-orange-600 dark:text-orange-400'
                : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-300'
            }`}
          >
            <span>{tab.label}</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-stone-100 dark:bg-stone-800 font-semibold">
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by name or URL..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-orange-500"
          />
        </div>

        <div className="flex items-center space-x-2 text-xs">
          <select
            aria-label="Filter by service status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300"
          >
            <option value="ALL">All Statuses</option>
            <option value="OPERATIONAL">Operational</option>
            <option value="DEGRADED">Degraded</option>
            <option value="DOWN">Down</option>
            <option value="PAUSED">Paused</option>
          </select>

          <select
            aria-label="Filter by environment"
            value={envFilter}
            onChange={(e) => setEnvFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300"
          >
            <option value="ALL">All Environments</option>
            <option value="prod">Production</option>
            <option value="staging">Staging</option>
            <option value="dev">Development</option>
            <option value="test">Test</option>
          </select>
        </div>
      </div>

      {/* Bulk Actions Floating Toolbar */}
      {selectedIds.size > 0 && (
        <div className="p-3 rounded-xl bg-orange-50 dark:bg-orange-950/60 border border-orange-200 dark:border-orange-900 flex items-center justify-between text-xs animate-fadeIn">
          <span className="font-semibold text-orange-900 dark:text-orange-200">
            {selectedIds.size} service(s) selected
          </span>
          <div className="flex items-center space-x-2">
            <Button
              variant="outline"
              size="sm"
              disabled={bulkActionLoading}
              onClick={() => handleBulkAction('pause')}
              className="bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300"
            >
              <Pause className="w-3.5 h-3.5 mr-1" /> Pause Selected
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={bulkActionLoading}
              onClick={() => handleBulkAction('resume')}
              className="bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300"
            >
              <Play className="w-3.5 h-3.5 mr-1" /> Resume Selected
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={bulkActionLoading}
              onClick={() => handleBulkAction('delete')}
            >
              <Trash2 className="w-3.5 h-3.5 mr-1" /> Delete Selected
            </Button>
          </div>
        </div>
      )}

      {/* Services Advanced Table */}
      <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden">
        {isLoading ? (
          <div className="p-8 space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : filteredServices.length === 0 ? (
          <EmptyState
            title="No services match your filters"
            description="Adjust your search criteria or add a new monitored API service."
            action={
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setEditingService(null);
                  setIsFormOpen(true);
                }}
              >
                <Plus className="w-4 h-4 mr-1.5" /> Add First Service
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-800/40 text-stone-500 font-semibold uppercase tracking-wider text-[10px]">
                  <th className="p-3 w-8 text-center">
                    <input
                      type="checkbox"
                      checked={
                        selectedIds.size === filteredServices.length && filteredServices.length > 0
                      }
                      onChange={toggleSelectAll}
                      className="rounded border-stone-300"
                    />
                  </th>
                  <th className="p-3">Service</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Endpoint</th>
                  <th className="p-3">Env / Tier</th>
                  <th className="p-3">Interval</th>
                  <th className="p-3">Last Checked</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800/60">
                {filteredServices.map((service) => {
                  const isDown = service.status === 'DOWN';
                  const isDegraded = service.status === 'DEGRADED';
                  const isPaused = service.status === 'PAUSED';

                  return (
                    <tr
                      key={service.id}
                      className={`hover:bg-stone-50/80 dark:hover:bg-stone-800/40 transition-colors ${
                        isDown ? 'bg-red-50/20 dark:bg-red-950/10' : ''
                      }`}
                    >
                      <td className="p-3 text-center">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(service.id)}
                          onChange={() => toggleSelectOne(service.id)}
                          className="rounded border-stone-300"
                        />
                      </td>

                      {/* Name & link */}
                      <td className="p-3">
                        <Link
                          to={`/services/${service.id}`}
                          className="font-semibold text-stone-900 dark:text-stone-100 hover:text-orange-600 dark:hover:text-orange-400 flex items-center group"
                        >
                          {service.name}
                          <ExternalLink className="w-3 h-3 ml-1 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </Link>
                      </td>

                      {/* Status */}
                      <td className="p-3">
                        <Badge
                          variant={
                            isDown
                              ? 'danger'
                              : isDegraded
                                ? 'warning'
                                : isPaused
                                  ? 'default'
                                  : 'success'
                          }
                        >
                          {formatStatus(service.status)}
                        </Badge>
                      </td>

                      {/* Endpoint URL & Method */}
                      <td className="p-3 font-mono text-stone-600 dark:text-stone-300 truncate max-w-xs">
                        <span className="font-bold mr-1.5 text-stone-800 dark:text-stone-200">
                          {service.method}
                        </span>
                        <span className="truncate">{service.url}</span>
                      </td>

                      {/* Environment / Criticality */}
                      <td className="p-3">
                        <span className="font-medium text-[11px] text-stone-600 dark:text-stone-300 mr-2">
                          {formatEnvironment(service.environment)}
                        </span>
                        <span
                          className={`font-semibold text-[10px] ${
                            service.criticality === 'CRITICAL' ? 'text-red-600' : 'text-stone-400'
                          }`}
                        >
                          {formatSeverity(service.criticality)}
                        </span>
                      </td>

                      {/* Interval */}
                      <td className="p-3 text-stone-500">
                        {formatInterval(service.interval || 60)}
                      </td>

                      {/* Last Checked */}
                      <td className="p-3 text-stone-500">
                        {service.lastCheckedAt
                          ? new Date(service.lastCheckedAt).toLocaleTimeString()
                          : 'Pending'}
                      </td>

                      {/* Actions */}
                      <td className="p-3 text-right">
                        <div className="inline-flex items-center space-x-1">
                          {/* Live Outage Flip Simulator */}
                          {canMutate && (
                            <button
                              onClick={() => handleSimulateFlip(service.id, service.status)}
                              className={`p-1 rounded text-xs transition-colors ${
                                isDown
                                  ? 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                  : 'text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                              }`}
                              title={
                                isDown
                                  ? 'Test recovery (mark as operational)'
                                  : 'Test outage (mark as down)'
                              }
                            >
                              <Zap className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <Link
                            to={`/services/${service.id}`}
                            className="p-1 rounded text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                            title="View diagnostics & history"
                          >
                            <Activity className="w-3.5 h-3.5" />
                          </Link>

                          {canMutate && (
                            <button
                              onClick={() => handleDelete(service.id)}
                              disabled={service.managedBy === 'CODE'}
                              className="p-1 rounded text-stone-400 hover:text-red-600 disabled:opacity-40 disabled:cursor-not-allowed"
                              title={
                                service.managedBy === 'CODE'
                                  ? 'Managed via config file — update in your repository to delete'
                                  : 'Delete service'
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Service Create / Edit Modal */}
      <ServiceFormModal
        isOpen={isFormOpen}
        initialData={editingService}
        onClose={() => setIsFormOpen(false)}
        onSuccess={() => {
          setIsFormOpen(false);
          refetch();
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTargetId)}
        title="Delete Monitored Service"
        description="Are you sure you want to delete this monitored service? Check history and associated rules will be removed."
        confirmLabel="Delete Service"
        isPending={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTargetId(null)}
      />
    </div>
  );
}

export default ServicesPage;
