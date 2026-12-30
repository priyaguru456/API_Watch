/**
 * AppErrorBoundary Component
 * Catches unexpected React rendering errors at the application level and provides recovery actions.
 */
import { Component } from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import { ROUTES } from '../../constants/routes.js';

export class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[AppErrorBoundary] Uncaught render error:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-canvas text-ink">
          <div className="aw-card max-w-md w-full rounded-3xl p-8 text-center shadow-xl">
            <div className="inline-flex p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 mb-4">
              <AlertTriangle className="w-7 h-7" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-bold mb-2">Something went wrong</h1>
            <p className="text-sm text-stone-500 dark:text-stone-400 mb-5">
              {import.meta.env.DEV && this.state.error?.message
                ? this.state.error.message
                : 'Something went wrong while loading this view. Please try again.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex items-center px-4 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-b from-orange-500 to-orange-600 hover:to-orange-700 text-white shadow-sm shadow-orange-600/25 transition-all cursor-pointer"
              >
                <RefreshCw className="w-4 h-4 mr-1.5" aria-hidden="true" />
                Try again
              </button>
              <a
                href={ROUTES.DASHBOARD}
                className="inline-flex items-center px-4 py-2.5 rounded-xl text-sm font-semibold bg-surface-muted hover:opacity-90 border border-line text-stone-800 dark:text-stone-200 transition-all"
              >
                <Home className="w-4 h-4 mr-1.5" aria-hidden="true" />
                Dashboard
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default AppErrorBoundary;
