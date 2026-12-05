import React from 'react';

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

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#111216] text-white p-6">
          <div className="max-w-md rounded-xl bg-[#1B1D22] border border-[#2E3138] p-6 space-y-4">
            <h2 className="text-lg font-bold">WeBlox encountered an issue</h2>
            <p className="text-xs text-[#9CA3AF] break-words font-mono-num">
              {this.state.message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-[#0074E0] text-white text-xs font-semibold hover:bg-[#0063C2] transition-colors"
            >
              Reload WeBlox
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
