import { GitBranch, Lock, ExternalLink } from 'lucide-react';
import { Badge } from './ui/Badge.jsx';

/**
 * Displays a clear read-only banner for resources managed by GitOps (`managedBy === 'CODE'`),
 * including a clickable link to the source repository.
 */
export function ManagedByCodeBanner({ resource, resourceLabel = 'resource' }) {
  if (!resource || resource.managedBy !== 'CODE') {
    return null;
  }

  return (
    <div
      data-testid="managed-by-code-banner"
      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-xl border border-indigo-200 bg-indigo-50/80 dark:border-indigo-900/60 dark:bg-indigo-950/40 text-indigo-950 dark:text-indigo-100"
    >
      <div className="flex items-start sm:items-center gap-3">
        <div className="p-2 rounded-lg bg-indigo-100 dark:bg-indigo-900/60 text-indigo-600 dark:text-indigo-300 shrink-0">
          <Lock className="w-4 h-4" />
        </div>
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">Managed by Code (Read-Only)</span>
            <Badge
              variant="outline"
              className="text-[10px] border-indigo-300 text-indigo-700 dark:border-indigo-700 dark:text-indigo-300"
            >
              <GitBranch className="w-3 h-3 mr-1 inline" />
              {resource.syncKey || 'GitOps'}
            </Badge>
          </div>
          <p className="text-xs text-indigo-800/80 dark:text-indigo-200/80">
            This {resourceLabel} is declaratively synced from{' '}
            <code className="font-mono">apiwatch.yml</code>. Edit it in Git and merge to apply
            changes.
          </p>
        </div>
      </div>

      {resource.sourceRepo && (
        <a
          href={resource.sourceRepo}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white transition-colors shrink-0"
        >
          View Source Repo
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      )}
    </div>
  );
}
