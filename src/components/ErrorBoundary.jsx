import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('Caught by ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-5 m-4 rounded-lg bg-red-950/80 border border-red-500/70 text-red-100 space-y-3 text-xs">
          <div className="flex items-center gap-2 font-bold text-sm text-red-200">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>Application panel error</span>
          </div>
          <p className="m-0 font-mono text-red-200">{this.state.error?.toString()}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="ws-btn ws-btn-sm ws-btn-danger"
          >
            <RefreshCw size={12} aria-hidden="true" />
            <span>Reload Engine</span>
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
