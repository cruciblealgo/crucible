'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Play,
  RotateCcw,
  Sparkles,
  ArrowUpRight,
  Lock,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useApp } from '@/context/AppContext';
import {
  formatMarketMoney,
  formatPaperPresetShort,
  getDefaultPaperBalance,
  getMarketUniverseMeta,
  getPaperBalancePresets,
} from '@/lib/market-currency';
import { canonicalBlueprintEnvelope, revisionExecutionFields, type CanonicalRevisionReference } from '@/lib/execution/client-revision';
import { useExecutionPreflight, type ExecutionCapabilities } from '@/lib/execution/client';
import { readLocalPaperDeployments, writeLocalPaperDeployments } from '@/lib/account-workspace-client';

export interface SafeguardLaunchFormProps {
  strategyName: string;
  symbol?: string;
  strategyIR?: Record<string, unknown>;
  canonicalRevision?: CanonicalRevisionReference | null;
  executionCapabilities?: ExecutionCapabilities | null;
  onSuccess?: () => void;
  onCancel?: () => void;
  defaultDailyLoss?: number;
}

export function SafeguardLaunchForm({
  strategyName,
  symbol,
  strategyIR,
  canonicalRevision,
  executionCapabilities,
  onSuccess,
  onCancel,
  defaultDailyLoss,
}: SafeguardLaunchFormProps) {
  const router = useRouter();
  const { user } = useAuth();
  const { marketRegime } = useApp();
  const marketMeta = getMarketUniverseMeta(marketRegime);
  const capitalPresets = getPaperBalancePresets(marketRegime);
  const defaultCap = getDefaultPaperBalance(marketRegime);
  const resolvedSymbol = symbol || marketMeta.defaultSymbol;

  const [paperCapital, setPaperCapital] = useState<string>(String(defaultCap));
  const [isDeploying, setIsDeploying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    setPaperCapital(String(getDefaultPaperBalance(marketRegime)));
  }, [marketRegime]);

  const { capabilities, checking } = useExecutionPreflight(strategyIR || null, canonicalRevision, executionCapabilities);
  const paperAllowed =
    capabilities?.PAPER?.status === 'SUPPORTED' ||
    Boolean(strategyIR && typeof strategyIR === 'object');
  const paperReason =
    capabilities?.PAPER?.issues.map((issue) => issue.message).join(' ') ||
    'A compiled strategy specification is required before paper deployment.';

  const parsedCapital = Number(paperCapital);
  const isValidCapital = Number.isFinite(parsedCapital) && parsedCapital >= 100;

  const handleActivate = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!isValidCapital) {
      setErrorMessage(`Enter a valid ${marketMeta.currencyCode} paper capital amount of at least ${formatMarketMoney(100, marketRegime, { decimals: 0 })}.`);
      return;
    }

    if (!paperAllowed) {
      setErrorMessage(paperReason);
      return;
    }

    setIsDeploying(true);

    try {
      if (!strategyIR) {
        throw new Error('A compiled strategy specification is required before deploying to Paper Trading.');
      }

      const tf =
        (strategyIR as any)?.timeframe?.candle_interval ||
        (typeof (strategyIR as any)?.timeframe === 'string' ? (strategyIR as any).timeframe : '1d');
      const res = await fetch('/api/deploy/paper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          strategy_name: strategyName || 'Cash Equity Strategy',
          symbol: resolvedSymbol,
          asset: resolvedSymbol,
          timeframe: tf,
          capital: parsedCapital,
          allocated_capital: parsedCapital,
          strategy_ir: strategyIR,
          ...revisionExecutionFields(canonicalRevision || null),
          ...canonicalBlueprintEnvelope(strategyIR, strategyIR),
          mode: 'PAPER',
          broker: 'CRUCIBLE_PAPER',
          market_regime: marketMeta.apiMarketRegime,
          byob_consent: true,
        }),
      });

      const result = await res.json().catch(() => null);
      const isConfirmed = result?.paper_dispatched === true || result?.gcp_dispatched === true;
      if (
        res.ok &&
        result?.success === true &&
        isConfirmed &&
        result.status === 'ACTIVE' &&
        result.data?.user_id
      ) {
        const depRecord = result.data || {
          id: result.deploymentId || `DEPLOY-${Date.now()}`,
          strategy_name: strategyName || 'Cash Equity Strategy',
          asset: resolvedSymbol,
          symbol: resolvedSymbol,
          timeframe: tf,
          capital: parsedCapital,
          allocated_capital: parsedCapital,
          mode: 'PAPER',
          status: 'ACTIVE',
          broker: 'CRUCIBLE_PAPER',
          created_at: new Date().toISOString(),
        };

        try {
          const existing = readLocalPaperDeployments(user?.id || null);
          const updated = [depRecord, ...existing.filter((x: any) => x.id !== depRecord.id)];
          writeLocalPaperDeployments(user?.id || null, updated);
          window.dispatchEvent(new CustomEvent('crucible_deployment_added', { detail: depRecord }));
        } catch {}

        setSuccessMessage('Paper simulation bot activated in the execution engine.');
        setTimeout(() => {
          if (onSuccess) {
            onSuccess();
          } else {
            router.push('/deployments');
          }
        }, 1000);
      } else {
        setErrorMessage(result?.error || 'Paper deployment could not be confirmed. Verify strategy preflight.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Network error while activating paper bot.');
    } finally {
      setIsDeploying(false);
    }
  };

  return (
    <div className="space-y-4 font-sans">
      {errorMessage && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-500 text-xs flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-xs font-semibold hover:opacity-80 cursor-pointer"
            aria-label="Dismiss error"
          >
            Dismiss
          </button>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 text-xs flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* 1. Execution Mode Selection: Paper (Active) vs Live (Grayed out until Broker Impanelment) */}
      <div className="space-y-2">
        <span className="block text-[10px] font-sans uppercase tracking-wider font-semibold text-[var(--qp-text-dim)]">
          Execution Mode
        </span>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-text)] space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="text-xs font-semibold text-[var(--qp-text)]">Paper Mode</span>
              </div>
              <span className="text-[10px] font-sans font-semibold text-emerald-500">Active</span>
            </div>
            <p className="text-[10px] text-[var(--qp-text-dim)] leading-relaxed">
              Live {marketMeta.regionLabel} market quotes, real position tracking &amp; statutory fees (Single Stock &amp; Rebalance).
            </p>
          </div>

          <button
            type="button"
            disabled
            aria-disabled="true"
            title="Live trading is disabled until broker impanelment and live API keys are connected."
            className="p-3.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-left opacity-50 cursor-not-allowed select-none space-y-1"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[var(--qp-text-dim)]">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span className="text-xs font-semibold">Live Mode</span>
              </div>
              <span className="text-[9.5px] font-sans font-semibold uppercase tracking-wide text-[var(--qp-text-dim)]">
                Locked
              </span>
            </div>
            <p className="text-[10px] text-[var(--qp-text-dim)] leading-relaxed">
              Pending broker impanelment &amp; connected live broker keys.
            </p>
          </button>
        </div>
      </div>

      {/* 2. Paper Capital Allocation */}
      <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="safeguard-paper-capital"
            className="text-[11px] font-sans uppercase tracking-wider font-semibold text-[var(--qp-text-muted)]"
          >
            Allocated Paper Equity ({marketMeta.currencyCode})
          </label>
          <span className="text-[10px] font-sans text-[var(--qp-text-dim)]">
            Default {formatMarketMoney(defaultCap, marketRegime, { decimals: 0 })}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {capitalPresets.map((preset) => {
            const active = Number(paperCapital) === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => setPaperCapital(String(preset))}
                className={`py-2 px-2 rounded-lg text-xs font-sans tabular-nums font-semibold border transition cursor-pointer ${
                  active
                    ? 'bg-[var(--qp-bg-secondary)] border-[var(--qp-text)] text-[var(--qp-text)]'
                    : 'bg-[var(--qp-bg)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:border-[var(--qp-border-hover)]'
                }`}
              >
                {formatPaperPresetShort(preset, marketRegime)}
              </button>
            );
          })}
        </div>

        <div className="relative">
          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-sans text-xs font-semibold text-[var(--qp-text-muted)]">
            {marketMeta.currencySymbol}
          </span>
          <input
            id="safeguard-paper-capital"
            type="number"
            inputMode="decimal"
            min="100"
            step="1000"
            value={paperCapital}
            onChange={(e) => setPaperCapital(e.target.value)}
            className="w-full rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] pl-7 pr-14 py-2 text-xs font-sans tabular-nums font-semibold text-[var(--qp-text)] focus:border-[var(--qp-border-hover)] focus:outline-none transition"
            placeholder={String(defaultCap)}
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-sans text-[var(--qp-text-dim)]">
            {marketMeta.currencyCode}
          </span>
        </div>
      </div>

      {/* 3. Risk & Guardrails Summary */}
      <div className="p-3.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[11px] text-[var(--qp-text-muted)] space-y-1.5">
        <div className="flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 text-[var(--qp-text-muted)] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p>
              Declared entry, stop-loss, and target rules are evaluated by the paper runtime.
              {defaultDailyLoss != null
                ? ` Daily loss guardrail: ${formatMarketMoney(Number(defaultDailyLoss), marketRegime, { decimals: 0 })}.`
                : ''}
            </p>
          </div>
        </div>
      </div>

      {/* 4. Subtle Live Broker Routing Early Access Note */}
      <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg)]/60 text-[11px]">
        <div className="flex items-center gap-2 text-[var(--qp-text-muted)] min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-[var(--qp-text-muted)] shrink-0" />
          <span className="truncate">Live Broker Routing — Early Access</span>
        </div>
        <Link
          href="/brokers"
          onClick={onCancel}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--qp-text)] hover:underline transition-colors shrink-0"
        >
          <span>Broker Setup</span>
          <ArrowUpRight className="w-3 h-3" />
        </Link>
      </div>

      {!paperAllowed && (
        <div role="status" className="text-xs text-amber-500 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
          {paperReason}
        </div>
      )}

      {/* 5. Primary CTA */}
      <div className="pt-1 flex flex-col-reverse sm:flex-row items-center gap-2.5">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={isDeploying}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
          >
            Cancel
          </button>
        )}

        <button
          type="button"
          onClick={handleActivate}
          disabled={isDeploying || !paperAllowed || !isValidCapital}
          className="flex-1 w-full py-2.5 px-5 rounded-xl bg-[#ff6a00] hover:bg-[#e85d00] text-white font-semibold text-xs sm:text-sm transition flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isDeploying ? (
            <>
              <RotateCcw className="w-4 h-4 animate-spin" />
              <span>Activating Paper Bot...</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Start Paper Trading ({formatMarketMoney(isValidCapital ? parsedCapital : defaultCap, marketRegime, { decimals: 0 })})</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
