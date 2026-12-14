/**
 * Forbidden (403) Page
 */
import { Link } from 'react-router-dom';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { ROUTES } from '../../constants/routes.js';

export function ForbiddenPage() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center shadow-xs">
        <div className="inline-flex p-3 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 mb-4">
          <ShieldAlert className="w-7 h-7" aria-hidden="true" />
        </div>
        <p className="text-xs font-mono font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400 mb-1">
          403 Forbidden
        </p>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-2">
          Access Restricted
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
          Your current organization role does not have permission to view or perform this action.
        </p>
        <Link
          to={ROUTES.DASHBOARD}
          className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4 mr-1.5" aria-hidden="true" />
          Back to Command Center
        </Link>
      </div>
    </div>
  );
}

export default ForbiddenPage;
