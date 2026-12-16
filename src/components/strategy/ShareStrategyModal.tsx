'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Share2,
  Copy,
  Check,
  ShieldCheck,
  Globe,
  Loader2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { FurnaceIcon } from '@/components/brand/FurnaceIcon';

export interface ShareStrategyModalProps {
  isOpen: boolean;
  onClose: () => void;
  strategy: {
    id?: string;
    strategyName?: string;
    strategy_name?: string;
    name?: string;
    symbol?: string;
    asset?: string;
    timeframe?: string;
    cagr?: string | number;
    sharpeRatio?: string | number;
    sharpe_ratio?: string | number;
    winRate?: string | number;
    win_rate_pct?: string | number;
    maxDrawdown?: string | number;
    max_drawdown_pct?: string | number;
    description?: string;
    rules?: any;
    entryRules?: any;
    exitRules?: any;
    riskManagement?: any;
    equityCurve?: any;
    equity_curve?: any;
    slug?: string;
    pythonCode?: string;
    pinescriptCode?: string;
    provenance?: {
      source: 'BACKTEST' | 'LIVE' | 'PAPER';
      resultId: string;
      generatedAt: string;
      dataSource: string;
    };
    [key: string]: any;
  };
}

export function ShareStrategyModal({ isOpen, onClose, strategy }: ShareStrategyModalProps) {
  const [isCopied, setIsCopied] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [sharePath, setSharePath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [origin, setOrigin] = useState('');
  const requestSequence = useRef(0);
  const requestPayload = useMemo(() => JSON.stringify({ strategy }), [strategy]);

  const stratName = strategy.strategyName || strategy.strategy_name || strategy.name || 'Unnamed strategy';
  const asset = strategy.asset || strategy.symbol || 'Unspecified';
  const cagr = strategy.cagr != null ? String(strategy.cagr).replace('+', '').replace('%', '') : null;
  const sharpe = strategy.sharpeRatio ?? strategy.sharpe_ratio ?? null;
  const maxDd = strategy.maxDrawdown ?? strategy.max_drawdown_pct ?? null;
  const cleanLink = sharePath ? `${origin}${sharePath}` : null;

  useEffect(() => {
    if (!isOpen) return;
    const sequence = ++requestSequence.current;
    const controller = new AbortController();
    setOrigin(window.location.origin);
    setIsGenerating(true);
    setSharePath(null);
    setError(null);
    setIsCopied(false);

    async function createDurableShare() {
      try {
        const res = await fetch('/api/strategies/share', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          signal: controller.signal,
          body: requestPayload,
        });
        const data = await res.json().catch(() => null);
        if (requestSequence.current !== sequence || controller.signal.aborted) return;
        if (!res.ok || !data?.success || typeof data.slug !== 'string' || typeof data.url !== 'string') {
          setError(data?.error || 'The public strategy could not be saved. No share link was created.');
          return;
        }
        if (!/^\/s\/[a-z0-9][a-z0-9-]*$/.test(data.url) || !data.url.endsWith(data.slug)) {
          setError('The share service returned an invalid link. No link is being shown.');
          return;
        }
        // A link becomes visible only after Supabase confirms durable insertion.
        setSharePath(data.url);
      } catch (requestError) {
        if (controller.signal.aborted || requestSequence.current !== sequence) return;
        setError(requestError instanceof Error
          ? `Unable to save the public strategy: ${requestError.message}. No share link was created.`
          : 'Unable to save the public strategy. No share link was created.');
      } finally {
        if (requestSequence.current === sequence) setIsGenerating(false);
      }
    }

    void createDurableShare();
    return () => {
      controller.abort();
    };
  }, [isOpen, requestPayload, attempt]);

  if (!isOpen) return null;

  const viralMessage = cleanLink
    ? `Check out "${stratName}" on Crucible. Supplied result metrics; no independent verification is implied.\n${cleanLink}`
    : '';
  const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(viralMessage)}`;
  const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(cleanLink || '')}&text=${encodeURIComponent(viralMessage)}`;
  const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(viralMessage)}&url=${encodeURIComponent(cleanLink || '')}`;

  const handleCopy = async () => {
    if (!cleanLink) return;
    try {
      await navigator.clipboard.writeText(cleanLink);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 3000);
    } catch {
      setError('The link could not be copied. Please copy it from the input instead.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 animate-fade-in">
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-6 sm:p-7 shadow-2xl space-y-6 relative"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-strategy-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="absolute top-0 right-0 w-64 h-64 bg-sky-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex items-start justify-between relative z-10">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-400">
              <Share2 className="w-5 h-5" />
            </div>
            <div>
              <h3 id="share-strategy-title" className="text-base font-bold text-[var(--qp-text)] font-sans">
                Share Public Strategy Scorecard
              </h3>
              <p className="text-xs text-[var(--qp-text-muted)] mt-0.5">
                Save a durable public link for WhatsApp, Telegram &amp; X
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-1.5 rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isGenerating && (
          <div role="status" className="relative z-10 flex items-center gap-3 p-4 rounded-2xl border border-sky-500/30 bg-sky-500/5 text-xs text-[var(--qp-text-muted)]">
            <Loader2 className="w-4 h-4 animate-spin text-sky-400 shrink-0" />
            Saving the strategy to the durable public store…
          </div>
        )}

        {!isGenerating && error && (
          <div role="alert" className="relative z-10 p-4 rounded-2xl border border-rose-500/30 bg-rose-500/5 space-y-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-semibold text-rose-300">No public link was created</p>
                <p className="text-[var(--qp-text-muted)] leading-relaxed">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAttempt((value) => value + 1)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--qp-text)] hover:underline cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Try again
            </button>
          </div>
        )}

        {!isGenerating && cleanLink && (
          <>
            <div className="space-y-2 relative z-10">
              <label htmlFor="durable-share-link" className="block text-xs font-sans font-medium text-[var(--qp-text-muted)] uppercase tracking-wider">
                Durable Public Link
              </label>
              <div className="flex items-center gap-2 p-1.5 rounded-2xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
                <div className="pl-2.5 text-[var(--qp-text-dim)]">
                  <Globe className="w-4 h-4 text-sky-400" />
                </div>
                <input
                  id="durable-share-link"
                  type="text"
                  readOnly
                  value={cleanLink}
                  onFocus={(event) => event.currentTarget.select()}
                  className="w-full bg-transparent text-xs font-sans text-[var(--qp-text)] focus:outline-none truncate"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs transition cursor-pointer shrink-0"
                >
                  {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{isCopied ? 'Copied!' : 'Copy'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-2 relative z-10">
              <label className="block text-xs font-sans font-medium text-[var(--qp-text-muted)] uppercase tracking-wider">
                Distribute to Trading Communities
              </label>
              <div className="grid grid-cols-3 gap-2">
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-2xl bg-emerald-500/10 hover:bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-semibold text-xs transition flex flex-col items-center justify-center gap-1.5 cursor-pointer text-center"
                >
                  <span className="font-bold">WhatsApp</span>
                  <span className="text-[10px] text-emerald-300/80 font-sans">Groups &amp; Chats</span>
                </a>
                <a
                  href={telegramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-2xl bg-sky-500/10 hover:bg-sky-500/15 border border-sky-500/30 text-sky-400 font-semibold text-xs transition flex flex-col items-center justify-center gap-1.5 cursor-pointer text-center"
                >
                  <span className="font-bold">Telegram</span>
                  <span className="text-[10px] text-sky-300/80 font-sans">Channels</span>
                </a>
                <a
                  href={twitterUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-2xl bg-slate-500/10 hover:bg-slate-500/15 border border-[var(--qp-border)] text-[var(--qp-text)] font-semibold text-xs transition flex flex-col items-center justify-center gap-1.5 cursor-pointer text-center"
                >
                  <span className="font-bold">Twitter / X</span>
                  <span className="text-[10px] text-[var(--qp-text-dim)] font-sans">Post Tweet</span>
                </a>
              </div>
            </div>
          </>
        )}

        <div className="space-y-2 relative z-10">
          <label className="block text-xs font-sans font-medium text-[var(--qp-text-muted)] uppercase tracking-wider">
            Scorecard Preview
          </label>
          <div className="p-4 rounded-2xl bg-[var(--qp-bg)] border border-[var(--qp-border)] space-y-2">
            <div className="flex items-center justify-between text-[11px] font-sans text-[var(--qp-text-dim)]">
              <span className="flex items-center gap-1 text-sky-400">
                <FurnaceIcon className="w-3.5 h-3.5" />
                Crucible
              </span>
              <span className="flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                Supplied result; not independently verified
              </span>
            </div>
            <h4 className="text-sm font-bold text-[var(--qp-text)]">{stratName} ({asset})</h4>
            <div className="flex flex-wrap items-center gap-3 text-xs font-sans pt-1">
              {cagr != null && <span>CAGR {cagr}%</span>}
              {sharpe != null && <span>Sharpe {sharpe}</span>}
              {maxDd != null && <span>Max DD {maxDd}%</span>}
              {cagr == null && sharpe == null && maxDd == null && <span className="text-[var(--qp-text-dim)]">No result metrics available</span>}
            </div>
          </div>
        </div>

        <div className="pt-1 flex items-center justify-end text-xs text-[var(--qp-text-dim)] relative z-10">
          <button type="button" onClick={onClose} className="text-[var(--qp-text)] hover:underline cursor-pointer">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export default ShareStrategyModal;
