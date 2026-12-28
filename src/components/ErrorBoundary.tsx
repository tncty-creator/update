import React from 'react';
import { humanizeSyncError } from '../lib/firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: humanizeSyncError(error),
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('Application error boundary caught:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--ui-canvas,#f8fafc)] text-[var(--ui-ink,#0f172a)] flex items-center justify-center p-6">
          <div className="bg-[var(--ui-surface,#ffffff)] border border-[var(--ui-border,#e2e8f0)] rounded-2xl p-6 max-w-md w-full shadow-sm space-y-4">
            <h1 className="text-lg font-bold text-[var(--ui-heading,#0f172a)]">
              Unable to complete action
            </h1>
            <p className="text-sm text-[var(--ui-muted,#475569)] leading-relaxed">
              {this.state.message ||
                'An unexpected error occurred while syncing or displaying your portal.'}
            </p>
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-[var(--ui-accent,#0f766e)] text-white hover:opacity-90 transition cursor-pointer"
              >
                Reload portal
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2 rounded-xl text-sm font-medium border border-[var(--ui-border,#e2e8f0)] hover:bg-black/5 transition cursor-pointer"
              >
                Try again
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
