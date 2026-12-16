'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { FlaskConical, X, ChevronDown, ChevronUp } from 'lucide-react';

export interface ExecutionEnvironmentPanelProps {
  onClose?: () => void;
  className?: string;
  defaultCollapsed?: boolean;
}

export function ExecutionEnvironmentPanel({
  onClose,
  className = '',
  defaultCollapsed = false,
}: ExecutionEnvironmentPanelProps) {
  const [state, setState] = useState<{ contract_version?: string; engines?: any[] } | null>(null);
  const [error, setError] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(defaultCollapsed);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && localStorage.getItem('crucible_execution_env_dismissed') === 'true') {
        setIsDismissed(true);
      }
    } catch {
      // ignore localStorage security/quota errors
    }
  }, []);

  useEffect(() => {
    if (isDismissed) return;
    const controller = new AbortController();
    void fetch('/api/execution/capabilities', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const data = await response.json().catch(() => null);
        if (!response.ok || !data?.success || !Array.isArray(data.engines)) throw new Error('Capabilities unavailable');
        setState(data);
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [isDismissed]);

  const handleDismiss = useCallback(() => {
    setIsDismissed(true);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('crucible_execution_env_dismissed', 'true');
      }
    } catch {
      // ignore
    }
    onClose?.();
  }, [onClose]);

  if (isDismissed) return null;

  if (error) {
    return (
      <section
        aria-label="Execution environment status"
        className={`relative flex items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-[var(--qp-surface)]/95 p-3 text-[11px] text-amber-600 shadow-2xl backdrop-blur-md dark:text-amber-400 ${className}`}
      >
        <div className="flex items-start gap-2">
          <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <p role="note">
            Execution environment capabilities could not be loaded. No LEAN or US production execution is available through this interface.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="shrink-0 rounded-lg p-1 text-[var(--qp-text-muted)] hover:bg-[var(--qp-surface-hover)] hover:text-[var(--qp-text)] transition-colors focus:outline-none focus:ring-1 focus:ring-amber-500"
          aria-label="Dismiss banner"
          title="Dismiss"
        >
          <X className="h-4 w-4" />
        </button>
      </section>
    );
  }

  if (!state) return null;

  const scalar = state.engines?.find(engine => engine.engine === 'CRUCIBLE_SCALAR_V1');
  const lean = state.engines?.find(engine => engine.engine === 'US_LEAN_RESEARCH');
  const portfolio = state.engines?.find(engine => engine.engine === 'US_LEAN_PORTFOLIO');

  return (
    <section
      aria-label="Execution environment status"
      className={`relative flex flex-col rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)]/95 p-3 text-[11px] leading-5 text-[var(--qp-text-muted)] shadow-2xl backdrop-blur-md ${className}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <FlaskConical className="h-4 w-4 shrink-0 text-sky-500" />
          <strong className="truncate font-semibold text-[var(--qp-text)]">
            Execution environment{state.contract_version ? ` · contract ${state.contract_version}` : ''}
          </strong>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setIsCollapsed(prev => !prev)}
            className="rounded-lg p-1 text-[var(--qp-text-muted)] hover:bg-[var(--qp-surface-hover)] hover:text-[var(--qp-text)] transition-colors focus:outline-none focus:ring-1 focus:ring-sky-500"
            aria-label={isCollapsed ? 'Expand execution environment details' : 'Collapse execution environment details'}
            title={isCollapsed ? 'Expand' : 'Collapse'}
          >
            {isCollapsed ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            className="rounded-lg p-1 text-[var(--qp-text-muted)] hover:bg-[var(--qp-surface-hover)] hover:text-[var(--qp-text)] transition-colors focus:outline-none focus:ring-1 focus:ring-sky-500"
            aria-label="Dismiss execution environment banner"
            title="Dismiss banner"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="mt-2 space-y-1 border-t border-[var(--qp-border)]/60 pt-2 text-[10.5px]">
          <p>{scalar ? `Scalar engine: ${String(scalar.status || 'Status unavailable').replaceAll('_', ' ').toLowerCase()}; NSE/BSE cash-equity subset only.` : 'Scalar engine status unavailable.'}</p>
          <p>{lean ? `US LEAN: ${lean.modes?.BACKTEST ? 'private worker configured; exact snapshot/adapter/revision checks still apply.' : 'private worker not configured.'} No scheduler or live execution.` : 'US LEAN execution is unavailable.'}</p>
          <p>{portfolio ? 'US portfolio: contract/worker/preview implementation exists, but operational verification is required. No automated rebalance or live execution.' : 'US portfolio execution is unavailable.'}</p>
        </div>
      )}
    </section>
  );
}
