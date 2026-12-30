import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Radio,
  Plus,
  ExternalLink,
  Globe,
  Lock,
  Layers,
  Settings,
  Trash2,
  CheckCircle,
  AlertTriangle,
} from 'lucide-react';
import statusPageApi from '../../services/status-page.api.js';
import { Button } from '../../components/ui/Button.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { formatVisibility } from '../../utils/formatters.js';

export function StatusPagesPage() {
  const queryClient = useQueryClient();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Form states
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState('PUBLIC');
  const [password, setPassword] = useState('');
  const [customDomain, setCustomDomain] = useState('');

  const {
    data: statusPagesData,
    isLoading,
    isError: pagesError,
    error: pagesErrObj,
    refetch: refetchPages,
  } = useQuery({
    queryKey: ['status-pages'],
    queryFn: () => statusPageApi.listStatusPages(),
  });

  const createMutation = useMutation({
    mutationFn: (data) => statusPageApi.createStatusPage(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['status-pages'] });
      setIsCreateModalOpen(false);
      resetForm();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => statusPageApi.deleteStatusPage(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['status-pages'] });
    },
  });

  function resetForm() {
    setTitle('');
    setSlug('');
    setDescription('');
    setVisibility('PUBLIC');
    setPassword('');
    setCustomDomain('');
  }

  function handleCreate(e) {
    e.preventDefault();
    createMutation.mutate({
      title,
      slug: slug.toLowerCase().trim(),
      description: description || null,
      visibility,
      password: visibility === 'PRIVATE' ? password : null,
      customDomain: customDomain || null,
      branding: {
        primaryColor: '#c2410c',
        accentColor: '#10b981',
        theme: 'auto',
      },
    });
  }

  const pages = statusPagesData?.data || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-stone-200 dark:border-stone-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 flex items-center">
            <Radio className="w-6 h-6 mr-2.5 text-orange-600 dark:text-orange-400" />
            Public & Private Status Pages
          </h1>
          <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">
            Build branded status pages with 90-day uptime bars, component groups, custom domains,
            and subscriber notifications.
          </p>
        </div>
        <Button onClick={() => setIsCreateModalOpen(true)}>
          <Plus className="w-4 h-4 mr-1.5" />
          Create Status Page
        </Button>
      </div>

      {/* Pages List */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-40 w-full rounded-2xl" />
        </div>
      ) : pagesError ? (
        <ErrorState
          title="Failed to load status pages"
          error={pagesErrObj}
          onRetry={refetchPages}
        />
      ) : pages.length === 0 ? (
        <EmptyState
          icon={Radio}
          title="No Status Pages Yet"
          description="Publish an external status page to keep customers informed during incidents and scheduled maintenance."
          action={
            <Button onClick={() => setIsCreateModalOpen(true)}>
              Create Your First Status Page
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {pages.map((page) => {
            const isPrivate = page.visibility === 'PRIVATE';
            const componentCount = (page.components || []).length;
            const subscriberCount = (page.subscribers || []).length;

            return (
              <div
                key={page.id}
                className="p-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:border-stone-300 dark:hover:border-stone-700 transition-all flex flex-col justify-between space-y-4"
              >
                <div>
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-bold text-base text-stone-900 dark:text-stone-100">
                        {page.title}
                      </h3>
                      <p className="text-xs text-stone-400 font-mono mt-0.5">/status/{page.slug}</p>
                    </div>
                    <Badge
                      variant={isPrivate ? 'secondary' : 'default'}
                      className="flex items-center gap-1"
                    >
                      {isPrivate ? <Lock className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
                      {formatVisibility(page.visibility)}
                    </Badge>
                  </div>

                  {page.description && (
                    <p className="text-xs text-stone-600 dark:text-stone-400 mt-2 line-clamp-2">
                      {page.description}
                    </p>
                  )}

                  <div className="mt-4 pt-3 border-t border-stone-100 dark:border-stone-800/60 grid grid-cols-2 gap-2 text-xs text-stone-500">
                    <div>
                      Components:{' '}
                      <strong className="text-stone-800 dark:text-stone-200">
                        {componentCount}
                      </strong>
                    </div>
                    <div>
                      Subscribers:{' '}
                      <strong className="text-stone-800 dark:text-stone-200">
                        {subscriberCount}
                      </strong>
                    </div>
                    {page.customDomain && (
                      <div className="col-span-2 text-[11px] truncate flex items-center">
                        <Globe className="w-3 h-3 mr-1 text-orange-500" />
                        <span className="truncate">{page.customDomain}</span>
                        {page.domainVerified ? (
                          <CheckCircle className="w-3 h-3 ml-1 text-emerald-500 shrink-0" />
                        ) : (
                          <span className="ml-1 text-[9px] text-amber-500">(Unverified)</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Link
                      to={`/status-pages/${page.id}`}
                      className="px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-300 hover:bg-stone-200 transition-colors"
                    >
                      Manage
                    </Link>
                    <a
                      href={`/status/${page.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:bg-orange-100 transition-colors flex items-center"
                    >
                      View Live
                      <ExternalLink className="w-3 h-3 ml-1" />
                    </a>
                  </div>

                  <button
                    onClick={() => setDeleteTarget(page)}
                    className="p-1.5 text-stone-400 hover:text-red-500 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/20"
                    title="Delete status page"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Modal */}
      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title="Create Status Page"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            label="Page Title"
            placeholder="e.g. Acme Corp Service Health"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (!slug) {
                setSlug(
                  e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .slice(0, 30)
                );
              }
            }}
            required
          />

          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Page URL
            </label>
            <div className="flex items-center rounded-xl border border-stone-300 dark:border-stone-700 overflow-hidden bg-white dark:bg-stone-800">
              <span className="px-3 py-2 text-xs bg-stone-100 dark:bg-stone-700 text-stone-500">
                /status/
              </span>
              <input
                type="text"
                className="flex-1 px-3 py-2 text-xs bg-transparent text-stone-900 dark:text-stone-100 outline-none"
                placeholder="acme"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                required
              />
            </div>
          </div>

          <Input
            label="Description (Optional)"
            placeholder="Public description shown on status page"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Visibility
              </label>
              <select
                className="w-full text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 px-3 py-2 text-stone-900 dark:text-stone-100"
                value={visibility}
                onChange={(e) => setVisibility(e.target.value)}
              >
                <option value="PUBLIC">Public (Accessible to everyone)</option>
                <option value="PRIVATE">Private (Password Protected)</option>
              </select>
            </div>

            {visibility === 'PRIVATE' && (
              <Input
                type="password"
                label="Access Password"
                placeholder="Password for visitors"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required={visibility === 'PRIVATE'}
              />
            )}
          </div>

          <Input
            label="Custom Domain (Optional)"
            placeholder="e.g. status.example.com"
            value={customDomain}
            onChange={(e) => setCustomDomain(e.target.value)}
          />

          <div className="flex justify-end space-x-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setIsCreateModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Creating...' : 'Create Status Page'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Status Page"
        description={`Are you sure you want to delete "${deleteTarget?.title || 'this status page'}"? This action cannot be undone.`}
        confirmLabel="Delete"
        isPending={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) {
            deleteMutation.mutate(deleteTarget.id, {
              onSettled: () => setDeleteTarget(null),
            });
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default StatusPagesPage;
