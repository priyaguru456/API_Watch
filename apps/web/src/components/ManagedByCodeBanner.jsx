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
      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-xl border border-orange-200 bg-orange-50/80 dark:border-orange-900/60 dark:bg-orange-950/40 text-orange-950 dark:text-orange-100"
    >
      <div className="flex items-start sm:items-center gap-3">
        <div className="p-2 rounded-lg bg-orange-100 dark:bg-orange-900/60 text-orange-600 dark:text-orange-300 shrink-0">
          <Lock className="w-4 h-4" />
        </div>
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">Managed by Code (Read-Only)</span>
            <Badge
              variant="outline"
              className="text-[10px] border-orange-300 text-orange-700 dark:border-orange-700 dark:text-orange-300"
            >
              <GitBranch className="w-3 h-3 mr-1 inline" />
              Synced from Git
            </Badge>
          </div>
          <p className="text-xs text-orange-800/80 dark:text-orange-200/80">
            This {resourceLabel} is managed in your repository (
            <code className="font-mono">apiwatch.yml</code>). Update it in Git to apply changes.
          </p>
        </div>
      </div>

      {resource.sourceRepo && (
        <a
          href={resource.sourceRepo}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-orange-600 hover:bg-orange-700 text-white transition-colors shrink-0"
        >
          View Source Repo
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      )}
    </div>
  );
}
