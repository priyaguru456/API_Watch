/**
 * Application Providers
 * Wraps root components with AppErrorBoundary, ToastProvider, QueryClientProvider,
 * ThemeProvider, PreferencesProvider, and AuthProvider.
 */
import { useMemo } from 'react';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../context/AuthContext.jsx';
import { ThemeProvider } from '../context/ThemeContext.jsx';
import { PreferencesProvider } from '../context/PreferencesContext.jsx';
import { ToastProvider, useToast } from '../context/ToastContext.jsx';
import { AppErrorBoundary } from '../components/resilience/AppErrorBoundary.jsx';

function QueryWithToast({ children }) {
  const toast = useToast();

  const queryClient = useMemo(
    () =>
      new QueryClient({
        queryCache: new QueryCache({
          onError: (error, query) => {
            if (query?.meta?.suppressErrorToast) return;
            if (error?.status === 401) return;
            toast.error(error?.message || 'Failed to fetch data', {
              id: `query-err-${query?.queryHash || 'global'}`,
              requestId: error?.requestId || null,
            });
          },
        }),
        mutationCache: new MutationCache({
          onError: (error, _variables, _context, mutation) => {
            if (mutation?.meta?.suppressErrorToast) return;
            if (error?.status === 401) return;
            toast.error(error?.message || 'Action failed', {
              requestId: error?.requestId || null,
            });
          },
        }),
        defaultOptions: {
          queries: {
            retry: 1,
            refetchOnWindowFocus: false,
            staleTime: 10000,
          },
        },
      }),
    [toast]
  );

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

export function AppProviders({ children }) {
  return (
    <AppErrorBoundary>
      <ToastProvider>
        <QueryWithToast>
          <ThemeProvider>
            <PreferencesProvider>
              <AuthProvider>{children}</AuthProvider>
            </PreferencesProvider>
          </ThemeProvider>
        </QueryWithToast>
      </ToastProvider>
    </AppErrorBoundary>
  );
}

export default AppProviders;
