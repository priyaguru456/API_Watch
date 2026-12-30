/**
 * Not Found (404) Page
 */
import { Link } from 'react-router-dom';
import { Compass, ArrowLeft, Home } from 'lucide-react';
import { ROUTES } from '../../constants/routes.js';

export function NotFoundPage() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-canvas text-ink aw-dot-grid">
      <div className="aw-card max-w-md w-full rounded-3xl p-8 text-center">
        <div className="inline-flex p-3.5 rounded-2xl bg-orange-50 dark:bg-orange-500/15 text-orange-600 dark:text-orange-400 ring-1 ring-orange-200/70 dark:ring-orange-500/25 mb-4">
          <Compass className="w-7 h-7" aria-hidden="true" />
        </div>
        <p className="text-xs font-semibold uppercase tracking-wider text-orange-600 dark:text-orange-400 mb-1">
          404 Not Found
        </p>
        <h1 className="text-xl font-bold mb-2 text-stone-900 dark:text-stone-100">
          Page not found
        </h1>
        <p className="text-sm text-stone-500 dark:text-stone-400 mb-6">
          We couldn&apos;t find the page you&apos;re looking for. It may have been moved or deleted.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <Link
            to={ROUTES.DASHBOARD}
            className="inline-flex items-center px-4 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-b from-orange-500 to-orange-600 hover:to-orange-700 text-white shadow-sm shadow-orange-600/25 transition-all"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" aria-hidden="true" />
            Back to Command Center
          </Link>
          <Link
            to={ROUTES.HOME}
            className="inline-flex items-center px-4 py-2.5 rounded-xl text-sm font-semibold bg-surface-muted hover:opacity-90 border border-line text-stone-700 dark:text-stone-200 transition-all"
          >
            <Home className="w-4 h-4 mr-1.5" aria-hidden="true" />
            Home
          </Link>
        </div>
      </div>
    </div>
  );
}

export default NotFoundPage;
