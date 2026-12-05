import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Download, RefreshCw, ShieldAlert } from 'lucide-react';
import { downloadNimbusBackup } from '../../db/backup';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  exportStatus: string | null;
}

export class ErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    exportStatus: null,
  };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error captured cleanly by recovery UI without leaking unhandled crashes
  }

  handleExportData = async () => {
    try {
      await downloadNimbusBackup();
      this.setState({
        exportStatus: 'Backup downloaded safely to your device.',
      });
    } catch {
      this.setState({
        exportStatus: 'Could not read local IndexedDB storage from this state.',
      });
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        className="min-h-screen flex items-center justify-center px-4 py-10"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        <main
          className="w-full max-w-[500px] rounded-xl border p-6 sm:p-8 space-y-5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="flex items-start gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
              style={{
                backgroundColor: 'var(--amber-soft)',
                color: 'var(--amber-text)',
              }}
            >
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight">
                Something interrupted Nimbus
              </h1>
              <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
                Your local data in IndexedDB is still stored safely. You can export a backup right now or reload the page.
              </p>
            </div>
          </div>

          {this.state.errorMessage && (
            <div
              className="font-mono-num rounded-lg border px-3 py-2 text-xs break-words"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              {this.state.errorMessage}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium"
              style={{
                backgroundColor: 'var(--accent-solid)',
                color: 'var(--accent-solid-fg)',
              }}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Reload Nimbus
            </button>
            <button
              type="button"
              onClick={() => void this.handleExportData()}
              className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-strong)',
              }}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export my data
            </button>
          </div>

          {this.state.exportStatus && (
            <p
              role="status"
              aria-live="polite"
              className="text-xs font-medium"
              style={{ color: 'var(--accent-text)' }}
            >
              {this.state.exportStatus}
            </p>
          )}
        </main>
      </div>
    );
  }
}

export function StorageUnavailableScreen() {
  return (
    <div
      className="min-h-screen flex items-center justify-center px-4 py-10"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      <main
        className="w-full max-w-[500px] rounded-xl border p-6 sm:p-8 space-y-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="flex items-start gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
            style={{
              backgroundColor: 'var(--crimson-soft)',
              color: 'var(--crimson-text)',
            }}
          >
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">
              Local browser storage is unavailable
            </h1>
            <p className="mt-1 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Nimbus stores all Money and Career records locally in IndexedDB with no remote server. This browser window (for example strict private browsing or blocked site storage) does not allow IndexedDB access.
            </p>
          </div>
        </div>
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          Open Nimbus in a standard browser window with site storage enabled, then refresh to continue.
        </p>
      </main>
    </div>
  );
}
