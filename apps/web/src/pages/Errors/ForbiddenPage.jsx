/**
 * Forbidden (403) Page
 */
import { Link } from 'react-router-dom';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { ROUTES } from '../../constants/routes.js';

export function ForbiddenPage() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="aw-card max-w-md w-full rounded-3xl p-8 text-center">
        <div className="inline-flex p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 ring-1 ring-amber-200/70 dark:ring-amber-500/25 mb-4">
          <ShieldAlert className="w-7 h-7" aria-hidden="true" />
        </div>
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400 mb-1">
          Permission Required
        </p>
        <h1 className="text-xl font-bold text-stone-900 dark:text-stone-100 mb-2">
          Access Restricted
        </h1>
        <p className="text-sm text-stone-500 dark:text-stone-400 mb-6">
          Your current organization role does not have permission to view or perform this action.
        </p>
        <Link
          to={ROUTES.DASHBOARD}
          className="inline-flex items-center px-5 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-b from-orange-500 to-orange-600 hover:to-orange-700 text-white shadow-sm shadow-orange-600/25 transition-all"
        >
          <ArrowLeft className="w-4 h-4 mr-1.5" aria-hidden="true" />
          Back to Command Center
        </Link>
      </div>
    </div>
  );
}

export default ForbiddenPage;
