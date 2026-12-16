'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  LayoutTemplate,
  Zap,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  Layers,
  ArrowRight,
  Sparkles,
  BarChart2,
  CheckCircle2,
  BookOpen,
  Search,
  SlidersHorizontal,
  Flame,
  Activity,
  Code2,
} from 'lucide-react';
import { FurnaceIcon } from '@/components/brand/FurnaceIcon';
import OptionsPayoffChart from '@/components/strategies/options-payoff-chart';
import { UserManualModal } from '@/components/manual/UserManualModal';
import { useApp } from '@/context/AppContext';
import { CountryFlag } from '@/components/ui/CountryFlag';
import STRATEGY_MANIFEST from '../../../../docs/schemas/strategies/_manifest.json';
import { ExecutionSupportBadge } from '@/components/execution/ExecutionSupportBadge';

interface StrategyTemplateCard {
  id: string;
  name: string;
  market_type: 'US_EQUITY' | 'EQUITY';
  category: 'INTRADAY' | 'OPTIONS' | 'SWING' | 'MOMENTUM' | 'ARBITRAGE' | 'REBALANCE';
  timeframe: string;
  symbol: string;
  description: string;
  backtest_stats: {
    win_rate: string;
    sharpe: string;
    annual_return: string;
  };
  prompt_text: string;
  python_code: string;
}

const FEATURED_TEMPLATES: StrategyTemplateCard[] = [
  // 🇮🇳 Indian Cash Equity Flagship Blueprints
  {
    id: 'in-eq-29-vwap-2sd-mean-reversion-cash',
    name: 'VWAP 2-SD Mean Reversion Cash Equities',
    market_type: 'EQUITY',
    category: 'INTRADAY',
    timeframe: '5m',
    symbol: 'NSE:NIFTY50',
    description: 'Captures statistical price extremes: buys NIFTY 50 cash equity when price drops below the 2-standard-deviation intraday VWAP band, targeting reversion to mean VWAP.',
    backtest_stats: { win_rate: '66.8%', sharpe: '2.34', annual_return: '+34.2%' },
    prompt_text: 'Buy NIFTY 50 cash equity on 5m candle close below 2-SD VWAP band with 0.8% stop loss and 15:15 IST square-off.',
    python_code: `# VWAP 2-SD Mean Reversion
import backtrader as bt

class VWAPMeanReversion(bt.Strategy):
    params = (('dev_mult', 2.0), ('exit_time', '15:15'))
`,
  },
  {
    id: 'in-swing-34-nifty100-connors-rsi2-pullback',
    name: 'Nifty 100 Connors RSI(2) Institutional Pullback',
    market_type: 'EQUITY',
    category: 'SWING',
    timeframe: '1D',
    symbol: 'NSE:RELIANCE',
    description: 'Captures deep short-term oversold dips in institutional large-cap equities: buys RELIANCE when daily close is above 200 EMA and 2-period RSI drops below 10.',
    backtest_stats: { win_rate: '71.4%', sharpe: '2.15', annual_return: '+28.5%' },
    prompt_text: 'Buy RELIANCE when daily close is above 200 EMA and 2-period RSI drops below 10. Exit when price closes above 5-day EMA.',
    python_code: `# Connors RSI(2) Pullback
import backtrader as bt

class ConnorsRSI2(bt.Strategy):
    params = (('rsi_period', 2), ('trend_ema', 200))
`,
  },
  {
    id: 'in-etf-200-day-trend-shield',
    name: '200-DMA Trend Shield & Dynamic Rebalancing',
    market_type: 'EQUITY',
    category: 'REBALANCE',
    timeframe: '1D',
    symbol: 'NSE:NIFTYBEES',
    description: 'Systematic core equity capital preservation: allocates 100% to NiftyBeES when price is above 200-day SMA, moving to defensive cash/liquid assets when below.',
    backtest_stats: { win_rate: '64.2%', sharpe: '1.95', annual_return: '+22.0%' },
    prompt_text: 'Allocate 100% to NiftyBeES when above 200-day SMA, shifting to LiquidBeES when below, with monthly rebalance.',
    python_code: `# 200-DMA Trend Shield
import backtrader as bt

class TrendShield(bt.Strategy):
    params = (('sma_period', 200),)
`,
  },

  // 🇺🇸 US Markets (NYSE / NASDAQ)
  {
    id: 'us-mr-05-connors-rsi2',
    name: 'Larry Connors RSI(2) Institutional Mean Reversion',
    market_type: 'US_EQUITY',
    category: 'SWING',
    timeframe: '1D',
    symbol: 'NYSE:SPY',
    description: 'Documented daily equity edge: buys extreme 2-period RSI pullbacks (< 10) inside a primary 200-SMA uptrend on SPY, exiting on close above 5-SMA.',
    backtest_stats: { win_rate: '78.5%', sharpe: '2.26', annual_return: '+26.4%' },
    prompt_text: 'Buy SPY at market-on-close when Daily Close is above 200-SMA and 2-period RSI drops below 10. Exit when price closes above 5-day SMA or after 10 bars.',
    python_code: `# Larry Connors RSI(2) Mean Reversion
import backtrader as bt

class ConnorsRSI2(bt.Strategy):
    params = (('rsi_period', 2), ('sma_trend', 200), ('sma_exit', 5))
`,
  },
  {
    id: 'us-intra-01-nvda-orb',
    name: 'Institutional 15-Min ORB + RVOL Breakout (NVDA)',
    market_type: 'US_EQUITY',
    category: 'MOMENTUM',
    timeframe: '5m',
    symbol: 'NASDAQ:NVDA',
    description: 'Captures institutional order-flow imbalance when Relative Volume (RVOL > 1.8) confirms 15-minute Opening Range Breakout above VWAP with trailing stops.',
    backtest_stats: { win_rate: '65.4%', sharpe: '2.18', annual_return: '+44.2%' },
    prompt_text: 'Trade NVDA 15-minute Opening Range Breakout after 09:30 EST when RVOL is above 1.8 and price is above VWAP. Stop loss at 1.5x ATR, profit target at 2.5R.',
    python_code: `# NVDA 15-Min ORB + RVOL
import backtrader as bt

class NVDAOpeningRange(bt.Strategy):
    params = (('orb_minutes', 15), ('min_rvol', 1.8))
`,
  },
  {
    id: 'us-factor-16-all-weather',
    name: 'Bridgewater Dynamic All-Weather Risk Parity',
    market_type: 'US_EQUITY',
    category: 'REBALANCE',
    timeframe: '1D',
    symbol: 'NYSE:SPY',
    description: 'Multi-asset systematic risk parity: balances risk across equity (SPY), long-term Treasuries (TLT), and gold (GLD) with quarterly drift rebalancing.',
    backtest_stats: { win_rate: '72.0%', sharpe: '2.10', annual_return: '+18.5%' },
    prompt_text: 'Allocate systematically across SPY, TLT, and GLD with monthly rebalancing and 3% drift corridors.',
    python_code: `# All-Weather Risk Parity
import backtrader as bt

class AllWeather(bt.Strategy):
    params = (('rebalance_days', 30), ('drift_pct', 0.03))
`,
  },
];

export default function StrategyGalleryPage() {
  const router = useRouter();
  const { marketRegime } = useApp();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('ALL');
  const activeMarket: 'US_EQ' | 'INDIA_EQ' = marketRegime === 'US' ? 'US_EQ' : 'INDIA_EQ';
  const [isManualOpen, setIsManualOpen] = useState(false);

  const handleLoadStrategyToBuilder = (prompt: string, name: string, code?: string, templateId?: string) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('qp_loaded_template_prompt', prompt);
      localStorage.setItem('qp_loaded_template_name', name);
      if (code) {
        localStorage.setItem('qp_loaded_template_code', code);
      }
    }
    router.push(templateId ? `/builder?template_id=${encodeURIComponent(templateId)}` : '/builder');
  };

  // Filter Strategy Schemas strictly to supported Cash Equities & ETFs
  const supportedManifest = useMemo(() => {
    return STRATEGY_MANIFEST.filter((entry) => {
      const sid = entry.strategy_id.toUpperCase();
      const style = (entry.style || '').toLowerCase();
      if (style === 'options' || sid.includes('_OPT_') || sid.includes('_SELL_') || sid.includes('_EXP_') || sid.includes('_POS_')) return false;
      if (sid.includes('_FUT_') || sid.includes('_ARB_')) return false;
      return true;
    });
  }, []);

  const filteredStrategies = useMemo(() => {
    return supportedManifest.filter((entry) => {
      // Market filter derived from global Settings / IP detection
      if (activeMarket === 'US_EQ' && entry.market !== 'us_equities' && entry.market !== 'us_equity') return false;
      if (activeMarket === 'INDIA_EQ' && entry.market !== 'india_equity_fo' && entry.market !== 'etfs') return false;

      // Category filter
      const sid = entry.strategy_id.toUpperCase();
      const style = entry.style.toLowerCase();
      if (activeCategory === 'INTRADAY' && style !== 'intraday' && style !== 'scalping' && !sid.includes('_INTRA_') && !sid.includes('_EQ_')) return false;
      if (activeCategory === 'SWING' && style !== 'swing' && !sid.includes('_SWING_') && !sid.includes('_MR_') && !sid.includes('_VOL_')) return false;
      if (activeCategory === 'REBALANCE' && style !== 'positional' && !sid.includes('_REBALANCE_') && !sid.includes('_FACTOR_') && !sid.includes('_ETF_')) return false;

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = entry.name.toLowerCase().includes(q);
        const matchesId = entry.strategy_id.toLowerCase().includes(q);
        const matchesMech = entry.mechanism.toLowerCase().includes(q);
        const matchesStyle = entry.style.toLowerCase().includes(q);
        const matchesMarket = entry.market.toLowerCase().includes(q);
        if (!matchesName && !matchesId && !matchesMech && !matchesStyle && !matchesMarket) {
          return false;
        }
      }

      return true;
    });
  }, [supportedManifest, searchQuery, activeCategory, activeMarket]);

  return (
    <div className="max-w-7xl mx-auto p-3.5 sm:p-6 space-y-4 font-sans select-none">
      {/* Filter Strategy Schemas strictly to supported Cash Equities & ETFs */}
      <div className="p-2.5 sm:p-3 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="p-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] shrink-0">
            <LayoutTemplate className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-sm sm:text-base font-bold text-[var(--qp-text)] tracking-tight font-sans">
                Strategy Blueprints
              </h1>
              <span className="text-[10px] font-sans px-2 py-0.5 rounded-md bg-[var(--qp-bg)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] font-medium">
                {marketRegime === 'INDIA' ? 'NSE / BSE · INR' : 'NYSE / NASDAQ · USD'}
              </span>
            </div>
          </div>
        </div>

        {/* Right Search + Actions */}
        <div className="flex items-center gap-2 w-full sm:w-auto justify-end flex-wrap">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--qp-text-dim)]" />
            <input
              type="text"
              placeholder="Filter blueprints by keyword..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-2.5 py-1.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-xs text-[var(--qp-text)] focus:outline-none focus:border-[var(--qp-border-hover)] font-sans"
            />
          </div>

          <button
            type="button"
            onClick={() => setIsManualOpen(true)}
            className="flex items-center p-1.5 rounded-xl bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer shrink-0"
            title="Open User Manual"
            aria-label="User Manual"
          >
            <BookOpen className="w-3.5 h-3.5" />
          </button>

          <Link
            href="/builder"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ff6a00] hover:bg-[#e85d00] text-white text-xs font-semibold transition shrink-0 cursor-pointer"
          >
            <FurnaceIcon className="w-3.5 h-3.5 fill-current" />
            <span className="text-[11px]">New Strategy</span>
          </Link>
        </div>
      </div>

      {/* Category Filter Strip (Single Market Scoped from Global Settings) */}
      <div className="flex items-center justify-between pb-2 border-b border-[var(--qp-border)] gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: 'ALL', label: 'All Blueprints' },
            { id: 'INTRADAY', label: 'Intraday Cash' },
            { id: 'SWING', label: 'Swing' },
            { id: 'REBALANCE', label: 'ETFs & Rebalancing' },
          ].map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap ${activeCategory === cat.id
                ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] font-semibold'
                : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border border-transparent'
                }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
        <Link href="/settings" className="text-[11px] font-sans text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition-colors">
          Region via Settings ({marketRegime === 'INDIA' ? 'IN' : 'US'})
        </Link>
      </div>

      {/* ── 3. Featured Flagship Strategies Spotlight ── */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <BarChart2 className="w-4 h-4 text-[var(--qp-text-muted)]" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--qp-text-dim)] font-sans">
            Featured Cash Equity Blueprints
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {FEATURED_TEMPLATES.filter((t) =>
            activeMarket === 'US_EQ' ? t.market_type === 'US_EQUITY' : t.market_type === 'EQUITY'
          ).map((tmpl) => (
            <div
              key={tmpl.id}
              className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] transition-all flex flex-col justify-between space-y-4 shadow-2xs group"
            >
              <div className="space-y-2.5 font-sans">
                {/* Header Tag */}
                <div className="flex items-center justify-between text-[11px] font-sans">
                  <span className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[var(--qp-bg)] text-[var(--qp-text-muted)] font-sans border border-[var(--qp-border)] text-[10px]">
                    <CountryFlag country={tmpl.market_type === 'US_EQUITY' ? 'US' : 'IN'} className="w-3 h-2 rounded-2xs" />
                    <span>{tmpl.market_type === 'US_EQUITY' ? 'US Equities' : 'NSE / BSE'}</span>
                  </span>
                  <span className="text-[var(--qp-text-dim)] font-sans text-[10px]">
                    {tmpl.symbol} · {tmpl.timeframe}
                  </span>
                </div>

                {/* Title & Description */}
                <div>
                  <h3 className="text-sm font-bold text-[var(--qp-text)]">
                    {tmpl.name}
                  </h3>
                  <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed pt-1 line-clamp-3">
                    {tmpl.description}
                  </p>
                </div>

                <div className="space-y-1.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2.5">
                  <ExecutionSupportBadge draft />
                  <p className="text-[11px] leading-5 text-[var(--qp-text-dim)]">Simulation schema ready to inspect and backtest in Strategy Studio.</p>
                </div>
              </div>

              {/* Action Button */}
              <button
                type="button"
                onClick={() => handleLoadStrategyToBuilder(tmpl.prompt_text, tmpl.name, tmpl.python_code, tmpl.id)}
                className="w-full py-2 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] hover:bg-[var(--qp-surface-hover)] hover:border-[var(--qp-border-hover)] text-[var(--qp-text)] text-xs font-sans font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Open in Studio</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* ── 4. Full Strategy Schema Catalog ── */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--qp-text)] font-sans">
              Canonical Institutional Blueprint Catalog ({filteredStrategies.length})
            </h2>
          </div>

          {/* Search Box */}
          <div className="relative w-full sm:w-64 font-sans">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--qp-text-dim)]" />
            <input
              type="text"
              placeholder="Filter by keyword, id..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-xs text-[var(--qp-text)] focus:outline-none focus:border-zinc-700 font-sans"
            />
          </div>
        </div>

        {/* Schema Table / Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredStrategies.map((schema) => (
            <div
              key={schema.strategy_id}
              className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] transition-colors flex flex-col justify-between space-y-3 font-sans"
            >
              <div className="space-y-1.5 font-sans">
                <div className="flex items-center justify-between text-[10px] font-sans">
                  <span className="px-2 py-0.5 rounded font-sans border border-[var(--qp-border)] text-[var(--qp-text-dim)]">
                    {schema.market === 'us_equities' ? 'US · NYSE / NASDAQ' : 'IN · NSE / BSE'}
                  </span>
                  <span className="text-[var(--qp-text-dim)] capitalize">
                    {schema.style} · {schema.direction}
                  </span>
                </div>

                <h4 className="text-xs font-bold text-[var(--qp-text)] font-sans truncate" title={schema.name}>
                  {schema.name}
                </h4>

                <div className="text-[10px] font-sans text-[var(--qp-text-dim)]">
                  Mechanism: <span className="text-[var(--qp-text-muted)]">{schema.mechanism.replace(/_/g, ' ')}</span>
                </div>
                <ExecutionSupportBadge draft />
              </div>

              <button
                type="button"
                onClick={() => handleLoadStrategyToBuilder(
                  `Load ${schema.name} algorithmic strategy with risk-managed rules.`,
                  schema.name,
                  undefined,
                  schema.strategy_id
                )}
                className="w-full py-1.5 rounded-lg bg-[var(--qp-card)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] text-[11px] font-sans font-medium transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Code2 className="w-3 h-3" />
                <span>Open AST Blueprint</span>
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* User Manual Modal */}
      <UserManualModal
        isOpen={isManualOpen}
        onClose={() => setIsManualOpen(false)}
        initialSection="templates"
      />
    </div>
  );
}
