import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { parseFirestoreErrorMessage } from '../lib/firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      const friendly = parseFirestoreErrorMessage(this.state.error);
      return (
        <div className="min-h-screen bg-[var(--p-bg)] text-[var(--p-text)] flex items-center justify-center p-6">
          <div className="glass-panel max-w-lg w-full rounded-2xl p-8 space-y-5">
            <div className="flex items-center gap-3 text-[var(--p-danger)]">
              <div className="h-11 w-11 rounded-xl bg-[var(--p-danger-soft)] border border-[var(--p-border)] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h1 className="text-xl font-display font-semibold text-[var(--p-text)]">
                Something went wrong
              </h1>
            </div>
            <p className="text-sm text-[var(--p-text-secondary)] leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="p-btn-primary inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold"
            >
              <RefreshCw className="w-4 h-4" />
              Reload PULSE
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
