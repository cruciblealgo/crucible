'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ChevronDown,
  SlidersHorizontal,
  ExternalLink,
  Check,
  Loader2,
  TrendingUp,
  TrendingDown,
  BarChart2,
  Zap,
} from 'lucide-react';
import type { ScreenerStock } from '@/lib/live-screener-engine';

interface ScreenerResultsProps {
  stocks: ScreenerStock[];
  onSendToFurnace?: (prompt: string) => void;
}

export function ScreenerResultCard({ stocks, onSendToFurnace }: ScreenerResultsProps) {
  const router = useRouter();
  // Minimized by default per user specification
  const [isExpanded, setIsExpanded] = useState(false);
  const [buyingSymbol, setBuyingSymbol] = useState<string | null>(null);
  const [boughtSymbols, setBoughtSymbols] = useState<Record<string, string>>({});

  if (!stocks || stocks.length === 0) return null;

  const handleSynthesizeAlgo = (stock: ScreenerStock) => {
    if (onSendToFurnace) {
      onSendToFurnace(stock.strategy_prompt);
    } else {
      router.push(`/builder?prompt=${encodeURIComponent(stock.strategy_prompt)}`);
    }
  };

  const handleViewChart = (symbol: string) => {
    router.push(`/chart?symbol=${encodeURIComponent(symbol)}`);
  };

  const handlePaperBuy = async (stock: ScreenerStock) => {
    setBuyingSymbol(stock.symbol);
    try {
      const res = await fetch('/api/options/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: stock.symbol,
          strike: stock.ltp,
          option_type: 'CE',
          side: 'BUY',
          lots: 1,
          quantity: 25,
          price: stock.ltp,
          broker: 'PAPER',
          is_paper: true,
          strategy_name: `Screener Order: ${stock.symbol}`,
        }),
      });

      const currencySym = stock.currency === 'USD' ? '$' : '₹';
      const fillText = `Filled 1 Lot @ ${currencySym}${stock.ltp.toLocaleString()}`;
      setBoughtSymbols(prev => ({ ...prev, [stock.symbol]: fillText }));

      setTimeout(() => {
        setBoughtSymbols(prev => {
          const next = { ...prev };
          delete next[stock.symbol];
          return next;
        });
      }, 5000);
    } catch {
      const currencySym = stock.currency === 'USD' ? '$' : '₹';
      setBoughtSymbols(prev => ({ ...prev, [stock.symbol]: `Simulated @ ${currencySym}${stock.ltp.toLocaleString()}` }));
    } finally {
      setBuyingSymbol(null);
    }
  };

  const symbolSummary = stocks.slice(0, 4).map(s => s.symbol).join(', ') + (stocks.length > 4 ? ` +${stocks.length - 4}` : '');

  return (
    <div className="w-full mt-2.5 font-sans select-text">
      {/* ── Minimized Accordion Header (Default View) ── */}
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] flex items-center justify-between transition-colors cursor-pointer group text-left"
        aria-expanded={isExpanded}
      >
        <div className="flex items-center gap-2 min-w-0 pr-2">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--qp-text-muted)] group-hover:text-[var(--qp-text)] shrink-0 transition-colors" />
          <span className="text-xs font-semibold text-[var(--qp-text)] tracking-tight shrink-0">
            Screener Matches ({stocks.length})
          </span>
          <span className="text-[11px] text-[var(--qp-text-muted)] font-sans truncate hidden sm:inline">
            • {symbolSummary}
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] font-sans text-[var(--qp-text-muted)] group-hover:text-[var(--qp-text)] shrink-0 transition-colors">
          <span>{isExpanded ? 'Collapse' : 'View Stocks'}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-200 ${
              isExpanded ? 'rotate-180' : ''
            }`}
          />
        </div>
      </button>

      {/* ── Expanded Minimalist Stock List ── */}
      {isExpanded && (
        <div className="mt-2 space-y-2 animate-fade-in">
          {stocks.map((stock) => {
            const isPos = stock.change_pct >= 0;
            const currencySym = stock.currency === 'USD' ? '$' : '₹';
            const isBought = Boolean(boughtSymbols[stock.symbol]);
            const isSubmitting = buyingSymbol === stock.symbol;

            return (
              <div
                key={stock.symbol}
                className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover,rgba(255,255,255,0.18))] transition-colors space-y-2"
              >
                {/* Header: Symbol, Name, Price, Change */}
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span className="text-xs font-bold font-sans text-[var(--qp-text)] tracking-wide">
                      {stock.symbol}
                    </span>
                    <span className="text-[10px] text-[var(--qp-text-muted)] font-sans uppercase">
                      {stock.segment}
                    </span>
                    <span className="text-[11px] text-[var(--qp-text-muted)] truncate hidden sm:inline">
                      {stock.name}
                    </span>
                  </div>

                  <div className="text-right shrink-0 flex items-baseline gap-1.5 font-sans">
                    <span className="text-xs font-bold text-[var(--qp-text)]">
                      {currencySym}{stock.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                    <span className={`text-[11px] font-medium ${isPos ? 'text-emerald-500 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'}`}>
                      {isPos ? '+' : ''}{stock.change_pct.toFixed(2)}%
                    </span>
                  </div>
                </div>

                {/* Minimalist Metrics Strip (No neon colors) */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-sans text-[var(--qp-text-muted)]">
                  <span>
                    RSI: <strong className="text-[var(--qp-text)] font-semibold">{stock.rsi_14.toFixed(1)}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Vol: <strong className="text-[var(--qp-text)] font-semibold">{stock.volume_surge_ratio.toFixed(1)}x</strong>
                  </span>
                  <span>•</span>
                  <span>
                    200 EMA: <strong className="text-[var(--qp-text)] font-semibold">{stock.above_ema_200 ? 'Above' : 'Below'}</strong>
                  </span>
                  <span>•</span>
                  <span className="capitalize">
                    {stock.fno_buildup.toLowerCase().replace('_', ' ')}
                  </span>
                  {stock.pe_ratio !== undefined && stock.pe_ratio > 0 && (
                    <>
                      <span>•</span>
                      <span>P/E: <strong className="text-[var(--qp-text)] font-semibold">{stock.pe_ratio.toFixed(1)}x</strong></span>
                    </>
                  )}
                </div>

                {/* Action Row: Minimalist Buttons */}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--qp-border)]">
                  <div className="flex items-center gap-1.5 flex-1">
                    <button
                      type="button"
                      onClick={() => handleSynthesizeAlgo(stock)}
                      className="px-2.5 py-1 rounded-lg bg-[var(--qp-bg)] hover:bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[11px] font-medium text-[var(--qp-text)] transition-colors flex items-center gap-1 cursor-pointer"
                      title="Generate strategy in Furnace AI"
                    >
                      <Zap className="w-3 h-3 text-[var(--qp-text-muted)]" />
                      <span>Furnace</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleViewChart(stock.symbol)}
                      className="px-2.5 py-1 rounded-lg bg-[var(--qp-bg)] hover:bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[11px] font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors flex items-center gap-1 cursor-pointer"
                      title="Open candlestick chart"
                    >
                      <BarChart2 className="w-3 h-3" />
                      <span>Chart</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => handlePaperBuy(stock)}
                    disabled={isSubmitting || isBought}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors flex items-center gap-1 cursor-pointer ${
                      isBought
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                        : 'bg-[var(--qp-bg)] hover:bg-[var(--qp-bg-secondary)] border-[var(--qp-border)] text-[var(--qp-text)]'
                    }`}
                  >
                    {isSubmitting ? (
                      <Loader2 className="w-3 h-3 animate-spin text-[var(--qp-text-muted)]" />
                    ) : isBought ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        <span>Filled</span>
                      </>
                    ) : (
                      <span>Paper Buy</span>
                    )}
                  </button>
                </div>

                {/* Fill Notification if order placed */}
                {isBought && (
                  <div className="text-[10px] font-sans text-emerald-400 pt-0.5">
                    ✓ {boughtSymbols[stock.symbol]} (Paper Sandbox)
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
