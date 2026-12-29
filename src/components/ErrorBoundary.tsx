import React from 'react';
import { RotateCcw, AlertTriangle } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected studio error.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('DOVEXIO runtime error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen w-full items-center justify-center bg-[#0B0D12] p-6 text-[#F1F3F9]">
          <div className="w-full max-w-md rounded-2xl border border-[#303542] bg-[#151821] p-6 text-center shadow-2xl space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EF4444]/15 text-[#EF4444]">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-lg font-bold text-[#F1F3F9]">
                Studio paused safely
              </h1>
              <p className="text-xs text-[#9299AB] leading-relaxed">
                Something unexpected interrupted the view. Your saved projects remain stored locally on this device.
              </p>
            </div>
            {this.state.errorMessage && (
              <div className="rounded-lg border border-[#303542] bg-[#0B0D12] px-3 py-2 text-[11px] font-mono text-[#9299AB] break-words">
                {this.state.errorMessage}
              </div>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="studio-brand-gradient inline-flex h-10 items-center justify-center gap-2 rounded-xl px-5 text-xs font-semibold text-white hover:brightness-110 transition-all"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reload Studio</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
