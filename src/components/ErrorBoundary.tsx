import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'A apărut o eroare neașteptată în aplicație.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#231438] p-6">
          <div className="yim-window rounded-lg max-w-md w-full overflow-hidden">
            <div className="yim-titlebar px-4 py-2.5 flex items-center justify-between text-white">
              <span className="font-display font-bold text-sm">Y!Retro Messenger — Eroare</span>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-display font-semibold text-base text-slate-900">
                    Conexiunea sau sesiunea a întâmpinat o problemă
                  </h2>
                  <p className="text-sm text-slate-600 mt-1 break-words">{this.state.message}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="w-full py-2.5 px-4 rounded-md bg-[#5d1c93] hover:bg-[#4c157a] text-white font-medium text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reîncarcă aplicația</span>
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
