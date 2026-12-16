'use client';

import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export class SafeErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[SafeErrorBoundary Intercepted Error]:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/5 text-[var(--qp-text)] text-xs space-y-2.5 my-2">
          <div className="flex items-center gap-2 text-rose-400 font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{this.props.fallbackTitle || 'Component encountered a render issue'}</span>
          </div>
          <p className="text-[11px] text-[var(--qp-text-muted)] font-sans break-all leading-relaxed">
            {this.state.error?.message || 'Rendering error intercepted safely.'}
          </p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, error: undefined });
                this.props.onReset?.();
              }}
              className="px-2.5 py-1 rounded bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[11px] font-sans hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] transition cursor-pointer flex items-center gap-1.5 shadow-xs"
            >
              <RotateCcw className="w-3 h-3 text-[var(--qp-text-muted)]" />
              <span>Retry Component</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

