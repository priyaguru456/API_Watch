/**
 * Marketing Layout
 * Sticky frosted-glass header with 3-mode ThemeSwitcher, navigation links, auth CTA, and footer.
 */
import { Activity, ArrowRight } from 'lucide-react';
import { Link, Outlet } from 'react-router-dom';
import { ThemeSwitcher } from '../components/ui/ThemeSwitcher.jsx';
import { ROUTES } from '../constants/routes.js';
import { useAuth } from '../hooks/useAuth.js';

export function MarketingLayout() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      <header className="sticky top-0 z-40 aw-glass border-b border-line/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to={ROUTES.HOME} className="flex items-center gap-2.5 group shrink-0">
            <div className="p-2 rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 text-white shadow-sm shadow-orange-600/25 group-hover:scale-105 transition-transform">
              <Activity className="h-5 w-5" aria-hidden="true" />
            </div>
            <span className="font-extrabold text-lg tracking-tight text-stone-900 dark:text-stone-100">
              API<span className="text-orange-600 dark:text-orange-400">Watch</span>
            </span>
          </Link>

          <nav
            aria-label="Marketing navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-stone-600 dark:text-stone-300"
          >
            <a
              href="#features"
              className="hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
            >
              Features
            </a>
            <a
              href="#preview"
              className="hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
            >
              Platform
            </a>
            <a
              href="#security"
              className="hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
            >
              Security
            </a>
          </nav>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <ThemeSwitcher className="hidden sm:inline-flex" />
            {isAuthenticated ? (
              <Link
                to={ROUTES.DASHBOARD}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-gradient-to-b from-orange-500 to-orange-600 text-white shadow-sm shadow-orange-600/25 hover:to-orange-700 transition-all"
              >
                Dashboard
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  to={ROUTES.LOGIN}
                  className="px-3 py-2 text-xs sm:text-sm font-semibold text-stone-700 dark:text-stone-200 hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  to={ROUTES.REGISTER}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-gradient-to-b from-orange-500 to-orange-600 text-white shadow-sm shadow-orange-600/25 hover:to-orange-700 transition-all"
                >
                  Get Started
                  <ArrowRight className="w-3.5 h-3.5 hidden sm:inline" aria-hidden="true" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-line bg-surface/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-gradient-to-br from-orange-500 to-orange-600 text-white">
              <Activity className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="font-bold text-sm text-stone-900 dark:text-stone-100">
              APIWatch Platform
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-stone-500 dark:text-stone-400">
            <ThemeSwitcher showLabels className="sm:hidden" />
            <Link to={ROUTES.LOGIN} className="hover:text-orange-600 dark:hover:text-orange-400">
              Sign In
            </Link>
            <Link to={ROUTES.REGISTER} className="hover:text-orange-600 dark:hover:text-orange-400">
              Create Workspace
            </Link>
            <span>© {new Date().getFullYear()} APIWatch</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default MarketingLayout;
