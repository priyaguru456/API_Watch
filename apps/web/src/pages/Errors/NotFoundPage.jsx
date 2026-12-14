/**
 * Not Found (404) Page
 */
import { Link, useLocation } from 'react-router-dom';
import { Compass, ArrowLeft } from 'lucide-react';
import { ROUTES } from '../../constants/routes.js';

export function NotFoundPage() {
  const location = useLocation();

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center shadow-xs">
        <div className="inline-flex p-3 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 mb-4">
          <Compass className="w-7 h-7" aria-hidden="true" />
        </div>
        <p className="text-xs font-mono font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 mb-1">
          404 Not Found
        </p>
        <h1 className="text-xl font-bold mb-2">Page not found</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
          No route matches{' '}
          <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-xs">
            {location.pathname}
          </code>
          .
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

export default NotFoundPage;
