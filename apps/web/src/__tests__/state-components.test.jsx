// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { ErrorState } from '../components/ui/ErrorState.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { FormError } from '../components/ui/FormError.jsx';
import { ToastProvider, useToast } from '../context/ToastContext.jsx';
import { AppErrorBoundary } from '../components/resilience/AppErrorBoundary.jsx';

afterEach(() => {
  cleanup();
});

describe('Reusable UI State Components', () => {
  it('renders Skeleton with pulse class', () => {
    const { container } = render(<Skeleton className="h-6 w-24" />);
    expect(container.firstChild.className).toContain('animate-pulse');
    expect(container.firstChild.className).toContain('h-6');
  });

  it('renders EmptyState with title, description, and next-step action', () => {
    const onAction = vi.fn();
    render(
      <EmptyState
        title="No services"
        description="Add a service to start monitoring."
        action={
          <button type="button" onClick={onAction}>
            Create Service
          </button>
        }
      />
    );
    expect(screen.getByText('No services')).toBeTruthy();
    expect(screen.getByText('Add a service to start monitoring.')).toBeTruthy();
    fireEvent.click(screen.getByText('Create Service'));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('renders ErrorState with message, requestId, and retry action', () => {
    const onRetry = vi.fn();
    render(
      <ErrorState
        title="Load failed"
        error={{ message: 'Database timeout', requestId: 'req-abc-123' }}
        onRetry={onRetry}
      />
    );
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Load failed')).toBeTruthy();
    expect(screen.getByText('Database timeout')).toBeTruthy();
    expect(screen.getByText('Request ID: req-abc-123')).toBeTruthy();
    fireEvent.click(screen.getByText('Try again'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders ConfirmDialog and handles confirm/cancel/pending states', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const { rerender } = render(
      <ConfirmDialog isOpen={false} title="Delete item" onConfirm={onConfirm} onCancel={onCancel} />
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();

    rerender(
      <ConfirmDialog
        isOpen={true}
        title="Delete item"
        description="Permanent action"
        confirmLabel="Delete"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    fireEvent.click(screen.getByText('Delete'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('renders FormError with validation details and requestId', () => {
    render(
      <FormError
        error={{
          message: 'Validation Error',
          requestId: 'req-form-99',
          details: [{ field: 'email', message: 'Invalid email address' }],
        }}
      />
    );
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Validation Error')).toBeTruthy();
    expect(screen.getByText('Invalid email address')).toBeTruthy();
    expect(screen.getByText('Request ID: req-form-99')).toBeTruthy();
  });

  it('renders and dismisses Toasts via ToastProvider', () => {
    function Trigger() {
      const toast = useToast();
      return (
        <button
          type="button"
          onClick={() => toast.error('Save failed', { requestId: 'req-toast-1' })}
        >
          Trigger Toast
        </button>
      );
    }

    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>
    );

    fireEvent.click(screen.getByText('Trigger Toast'));
    expect(screen.getByText('Save failed')).toBeTruthy();
    expect(screen.getByText('Request ID: req-toast-1')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Dismiss notification'));
    expect(screen.queryByText('Save failed')).toBeNull();
  });

  it('catches render errors in AppErrorBoundary and allows reset', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let shouldThrow = true;

    function Bomb() {
      if (shouldThrow) throw new Error('Boom!');
      return <div>Recovered</div>;
    }

    render(
      <AppErrorBoundary>
        <Bomb />
      </AppErrorBoundary>
    );

    expect(screen.getByText('Something went wrong')).toBeTruthy();
    expect(screen.getByText('Boom!')).toBeTruthy();

    shouldThrow = false;
    fireEvent.click(screen.getByText('Try again'));
    expect(screen.getByText('Recovered')).toBeTruthy();
    consoleSpy.mockRestore();
  });
});
