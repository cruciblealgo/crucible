'use client';

import React, { useState } from 'react';
import {
  X,
  Search,
  Check,
  Plus,
  SlidersHorizontal,
  TrendingUp,
  Activity,
  Zap,
  Layers,
  Info,
} from 'lucide-react';

export interface ChartIndicatorConfig {
  id: string;
  name: string;
  shortLabel: string;
  type: 'EMA' | 'SMA' | 'VWAP' | 'RSI' | 'BOLLINGER' | 'SUPERTREND';
  category: 'Moving Averages' | 'Intraday Anchors' | 'Momentum' | 'Volatility' | 'Trend';
  period?: number;
  multiplier?: number;
  color: string;
  description: string;
  isVisible: boolean;
}

export const AVAILABLE_INDICATORS: Omit<ChartIndicatorConfig, 'isVisible'>[] = [
  {
    id: 'ema-9',
    name: 'EMA 9 (Fast Exponential Moving Average)',
    shortLabel: 'EMA 9',
    type: 'EMA',
    category: 'Moving Averages',
    period: 9,
    color: '#A1A1AA', // Cyan
    description: 'Ultra-fast moving average reacting quickly to intraday price impulses.',
  },
  {
    id: 'ema-20',
    name: 'EMA 20 (Short-Term Trend Baseline)',
    shortLabel: 'EMA 20',
    type: 'EMA',
    category: 'Moving Averages',
    period: 20,
    color: '#10B981', // Emerald
    description: 'Standard 20-period pullback and pullback retest baseline.',
  },
  {
    id: 'ema-50',
    name: 'EMA 50 (Intermediate Trend)',
    shortLabel: 'EMA 50',
    type: 'EMA',
    category: 'Moving Averages',
    period: 50,
    color: '#F59E0B', // Amber
    description: 'Dynamic support and resistance line across hourly & daily swings.',
  },
  {
    id: 'ema-200',
    name: 'EMA 200 (Institutional Bull/Bear Divider)',
    shortLabel: 'EMA 200',
    type: 'EMA',
    category: 'Moving Averages',
    period: 200,
    color: '#A855F7', // Purple
    description: 'Primary institutional filter separating bullish and bearish macro regimes.',
  },
  {
    id: 'sma-20',
    name: 'SMA 20 (Simple Moving Average)',
    shortLabel: 'SMA 20',
    type: 'SMA',
    category: 'Moving Averages',
    period: 20,
    color: '#3B82F6', // Blue
    description: 'Unweighted arithmetic average of the last 20 candle closes.',
  },
  {
    id: 'vwap',
    name: 'VWAP (Volume Weighted Average Price)',
    shortLabel: 'VWAP',
    type: 'VWAP',
    category: 'Intraday Anchors',
    color: '#EAB308', // Gold
    description: 'The golden benchmark used by mutual funds and institutional algorithmic execution algos.',
  },
  {
    id: 'rsi-14',
    name: 'RSI 14 (Relative Strength Index)',
    shortLabel: 'RSI 14',
    type: 'RSI',
    category: 'Momentum',
    period: 14,
    color: '#F43F5E', // Rose
    description: 'Momentum oscillator measuring speed and velocity of price changes (Overbought > 70, Oversold < 30).',
  },
  {
    id: 'bollinger-20',
    name: 'Bollinger Bands (20, 2σ)',
    shortLabel: 'BB 20, 2',
    type: 'BOLLINGER',
    category: 'Volatility',
    period: 20,
    multiplier: 2,
    color: '#38BDF8', // Sky
    description: 'Volatility envelope with standard deviation bands capturing squeezes and breakouts.',
  },
  {
    id: 'supertrend-10-3',
    name: 'Supertrend (10, 3 ATR)',
    shortLabel: 'Supertrend',
    type: 'SUPERTREND',
    category: 'Trend',
    period: 10,
    multiplier: 3,
    color: '#10B981', // Emerald / Green
    description: 'Adaptive trend-following indicator providing clear trailing stop loss and flip signals.',
  },
];

interface IndicatorsModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeIndicators: ChartIndicatorConfig[];
  onToggleIndicator: (indicator: Omit<ChartIndicatorConfig, 'isVisible'>) => void;
}

export function IndicatorsModal({
  isOpen,
  onClose,
  activeIndicators,
  onToggleIndicator,
}: IndicatorsModalProps) {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  if (!isOpen) return null;

  const categories = ['All', 'Moving Averages', 'Intraday Anchors', 'Momentum', 'Volatility', 'Trend'];

  const filtered = AVAILABLE_INDICATORS.filter((ind) => {
    const matchesCat = selectedCategory === 'All' || ind.category === selectedCategory;
    const matchesSearch =
      ind.name.toLowerCase().includes(search.toLowerCase()) ||
      ind.shortLabel.toLowerCase().includes(search.toLowerCase()) ||
      ind.type.toLowerCase().includes(search.toLowerCase());
    return matchesCat && matchesSearch;
  });

  const isAdded = (id: string) => activeIndicators.some((a) => a.id === id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 animate-fade-in">
      <div
        className="w-full max-w-xl rounded-3xl border border-[var(--qp-border)] bg-[var(--qp-surface)] shadow-2xl flex flex-col max-h-[85vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-5 border-b border-[var(--qp-border)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-400">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--qp-text)] font-sans">
                Technical Indicators &amp; Overlays
              </h3>
              <p className="text-[11px] text-[var(--qp-text-muted)]">
                Select indicators to overlay on your TradingView candlestick chart
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Bar */}
        <div className="p-4 border-b border-[var(--qp-border)]/60 bg-[var(--qp-bg)]">
          <div className="relative flex items-center">
            <Search className="absolute left-3 w-4 h-4 text-[var(--qp-text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search indicators (e.g., EMA, VWAP, RSI, Bollinger, Supertrend)..."
              className="w-full pl-9 pr-4 py-2 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-xs text-[var(--qp-text)] placeholder-[var(--qp-text-dim)] focus:outline-none focus:border-sky-500 transition"
              autoFocus
            />
          </div>

          {/* Category Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pt-3">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1 rounded-lg text-[11px] font-sans whitespace-nowrap transition cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30 font-semibold'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Indicator List */}
        <div className="flex-1 overflow-y-auto p-4 divide-y divide-[var(--qp-border)]/50 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-[var(--qp-text-dim)]">
              No technical indicators found matching &quot;{search}&quot;.
            </div>
          ) : (
            filtered.map((ind) => {
              const added = isAdded(ind.id);
              return (
                <div
                  key={ind.id}
                  className="py-3 px-2 flex items-center justify-between gap-4 hover:bg-[var(--qp-surface-hover)] rounded-xl transition cursor-pointer"
                  onClick={() => onToggleIndicator(ind)}
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: ind.color }}
                      />
                      <h4 className="text-xs font-semibold text-[var(--qp-text)] truncate font-sans">
                        {ind.name}
                      </h4>
                      <span className="text-[10px] font-sans px-1.5 py-0.2 rounded bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text-dim)] shrink-0">
                        {ind.category}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--qp-text-muted)] line-clamp-1">
                      {ind.description}
                    </p>
                  </div>

                  <button
                    type="button"
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
                      added
                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 hover:bg-rose-500/10 hover:text-rose-400 hover:border-rose-500/30'
                        : 'bg-[var(--qp-bg)] text-[var(--qp-text)] border border-[var(--qp-border)] hover:border-sky-500/40 hover:text-sky-400'
                    }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleIndicator(ind);
                    }}
                  >
                    {added ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Active</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        <span>Apply</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[var(--qp-border)] bg-[var(--qp-bg)] flex items-center justify-between text-xs text-[var(--qp-text-dim)]">
          <span>{activeIndicators.length} indicator(s) applied</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] font-semibold hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

export default IndicatorsModal;
