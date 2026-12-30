import { Component } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

/**
 * Per-widget React ErrorBoundary so one failing widget never blanks the dashboard.
 */
export class WidgetErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          data-testid={`widget-error-${this.props.widgetId || 'unknown'}`}
          className="h-full flex flex-col items-center justify-center p-4 text-center rounded-xl bg-red-50/70 dark:bg-red-950/20 border border-red-200 dark:border-red-900/50"
        >
          <AlertTriangle className="w-5 h-5 text-red-500 mb-1.5" />
          <p className="text-xs font-semibold text-red-700 dark:text-red-300">
            Couldn&apos;t display this widget
          </p>
          <p className="text-[11px] text-red-600/80 dark:text-red-400/80 mt-0.5 line-clamp-2">
            Try refreshing or editing this widget&apos;s settings.
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, error: null })}
            className="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-200 hover:bg-red-200 dark:hover:bg-red-900/60"
          >
            <RefreshCw className="w-3 h-3" />
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default WidgetErrorBoundary;
