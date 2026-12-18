'use client';

import React from 'react';
import { ChevronDown, Sparkles, TrendingUp, Fuel, Layers } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { CountryFlag } from '@/components/ui/CountryFlag';

export type FurnaceMarketType = 'stocks' | 'us_equities' | 'etfs';

export interface MarketInstrument {
  chipLabel: string;
  symbol: string;
  fullName: string;
  details: string;
}

export const MARKET_CONFIG: Record<
  FurnaceMarketType,
  {
    label: string;
    shortLabel: string;
    flag: string;
    description: string;
    currencySymbol: string;
    instruments: MarketInstrument[];
    quickPrompts: { label: string; snippet: string }[];
  }
> = {
  us_equities: {
    label: 'US Equities',
    shortLabel: 'US Stocks',
    flag: '🇺🇸',
    description: 'NYSE & NASDAQ Cash Equities and ETFs (23/5 Session)',
    currencySymbol: '$',
    instruments: [
      { chipLabel: 'SPY', symbol: 'SPY', fullName: 'SPDR S&P 500 ETF Trust', details: 'NYSE Arca • S&P 500 Index Benchmark' },
      { chipLabel: 'QQQ', symbol: 'QQQ', fullName: 'Invesco QQQ Trust (Nasdaq 100)', details: 'NASDAQ • Megacap Tech' },
      { chipLabel: 'NVDA', symbol: 'NVDA', fullName: 'NVIDIA Corporation', details: 'NASDAQ • AI Hardware Leader' },
      { chipLabel: 'AAPL', symbol: 'AAPL', fullName: 'Apple Inc.', details: 'NASDAQ • Consumer Tech' },
      { chipLabel: 'TSLA', symbol: 'TSLA', fullName: 'Tesla, Inc.', details: 'NASDAQ • High-Beta EV' },
      { chipLabel: 'MSFT', symbol: 'MSFT', fullName: 'Microsoft Corporation', details: 'NASDAQ • Cloud & Software' },
    ],
    quickPrompts: [
      { label: 'SPY 5m VWAP Mean Reversion', snippet: 'Trade SPY 5m candles buying at 2.0 sigma below VWAP with 0.5% stop loss and 1.2% target during US Core hours (09:30-16:00 ET)' },
      { label: 'NVDA 15m Opening Range Breakout', snippet: 'Trade NVDA 15-min Opening Range Breakout after 09:30 ET US market open with 1.5% trailing stop' },
      { label: 'FINRA $25k PDT Shield', snippet: 'with automatic intraday day-trade rate limiter adhering to FINRA Rule 4210' },
      { label: 'US Bracket Execution', snippet: 'Execute bracket order via connected US broker with primary limit entry and simultaneous OCO profit target and stop loss' },
    ],
  },
  etfs: {
    label: 'US Macro & ETFs',
    shortLabel: 'ETFs',
    flag: '🇺🇸',
    description: 'US Commodities, Fixed Income & Thematic ETFs (NYSE Arca)',
    currencySymbol: '$',
    instruments: [
      { chipLabel: 'GLD', symbol: 'GLD', fullName: 'SPDR Gold Shares', details: 'Gold Trust • Pure Exposure No Delivery Tender' },
      { chipLabel: 'USO', symbol: 'USO', fullName: 'United States Oil Fund', details: 'WTI Light Sweet Crude Oil' },
      { chipLabel: 'UNG', symbol: 'UNG', fullName: 'United States Natural Gas Fund', details: 'Natural Gas Futures' },
      { chipLabel: 'TLT', symbol: 'TLT', fullName: 'iShares 20+ Year Treasury Bond ETF', details: 'Long Duration US Treasuries' },
      { chipLabel: 'IWM', symbol: 'IWM', fullName: 'iShares Russell 2000 ETF', details: 'Small Cap Growth' },
    ],
    quickPrompts: [
      { label: 'GLD Trend Follower', snippet: 'Trade GLD Gold ETF on 1h candles with 21/55 EMA trend filter and 2% trailing stop' },
      { label: 'USO Breakout Momentum', snippet: 'Buy USO on 15m breakout above yesterday high with 1.2% stop loss and 2.5% profit target' },
      { label: 'TLT Macro Duration Hedge', snippet: 'Trade TLT 30m candles with RSI momentum crossover during US 23/5 extended or core hours' },
      { label: '23/5 US Market Hours', snippet: 'with 23/5 limit-collar execution across overnight, pre-market, core, and after-hours sessions' },
    ],
  },
  stocks: {
    label: 'Equities & ETFs (NSE/BSE)',
    shortLabel: 'India',
    flag: '🇮🇳',
    description: 'NSE & BSE Equities & Demat ETF Portfolio Rebalancing',
    currencySymbol: '₹',
    instruments: [
      { chipLabel: 'NIFTYBEES', symbol: 'NIFTYBEES', fullName: 'Nippon India Nifty 50 ETF', details: 'Large-cap Benchmark • Demat ETF' },
      { chipLabel: 'GOLDBEES', symbol: 'GOLDBEES', fullName: 'Nippon India Gold ETF', details: 'Gold Reserve • Demat ETF' },
      { chipLabel: 'LIQUIDBEES', symbol: 'LIQUIDBEES', fullName: 'Nippon India Liquid ETF', details: 'Cash & Overnight Reserve • Demat ETF' },
      { chipLabel: 'BANKBEES', symbol: 'BANKBEES', fullName: 'Nippon India Nifty Bank ETF', details: 'Banking Sector • Demat ETF' },
      { chipLabel: 'RELIANCE', symbol: 'RELIANCE', fullName: 'Reliance Industries', details: 'Cash Equity • Blue-chip Core' },
      { chipLabel: 'TCS', symbol: 'TCS', fullName: 'Tata Consultancy Services', details: 'Cash Equity • Quality Tech' },
      { chipLabel: 'HDFCBANK', symbol: 'HDFCBANK', fullName: 'HDFC Bank Ltd', details: 'Cash Equity • Financials' },
    ],
    quickPrompts: [
      { label: 'All-Weather 60/25/15', snippet: 'Allocate 60% NIFTYBEES, 25% GOLDBEES, 15% LIQUIDBEES. Rebalance quarterly or when asset drift exceeds 5%.' },
      { label: 'NSE Sector Rotation', snippet: 'Allocate across top 3 NSE sector ETFs by 3-month momentum. Rotate quarterly with 5% drift threshold.' },
      { label: '200-DMA Trend Shield', snippet: 'Hold 70% Nifty ETF and 30% Gold ETF. When NIFTY closes below 200 EMA, rebalance 50% into Liquid ETF.' },
      { label: 'Demat 1-Click Rebalance', snippet: 'Rebalance portfolio back to target weights with non-custodial 1-click execution on Zerodha / Dhan.' },
    ],
  },
};

export interface FurnaceMarketBarProps {
  activeMarket: FurnaceMarketType;
  onSelectMarket: (market: FurnaceMarketType) => void;
  activeSymbol: string;
  onSelectSymbol: (symbol: string) => void;
  className?: string;
}

export function FurnaceMarketBar({
  activeMarket,
  onSelectMarket,
  activeSymbol,
  onSelectSymbol,
  className = '',
}: FurnaceMarketBarProps) {
  const { marketRegime } = useApp();

  // Intra-regime categories only: strictly prevent cross-market pollution (e.g. no Indian pills in US mode)
  const marketKeys: FurnaceMarketType[] =
    marketRegime === 'US'
      ? ['us_equities', 'etfs']
      : ['stocks'];

  const currentConfig = MARKET_CONFIG[activeMarket] || MARKET_CONFIG[marketKeys[0]];

  // Automatically synchronize active market when global marketRegime changes
  React.useEffect(() => {
    if (marketRegime === 'US' && (activeMarket as string) === 'stocks') {
      onSelectMarket('us_equities');
      onSelectSymbol('SPY');
    } else if (marketRegime === 'INDIA' && (activeMarket === 'us_equities' || activeMarket === 'etfs')) {
      onSelectMarket('stocks');
      onSelectSymbol('NIFTY50');
    }
  }, [marketRegime, activeMarket, onSelectMarket, onSelectSymbol]);

  // Combined instruments for one-tap access on mobile phones (no redundant second toggle)
  const mobileInstruments = React.useMemo(() => {
    if (marketRegime === 'US') {
      return [...MARKET_CONFIG.us_equities.instruments, ...MARKET_CONFIG.etfs.instruments];
    }
    return MARKET_CONFIG.stocks.instruments;
  }, [marketRegime]);

  // Normalize symbol lookup
  const currentInstrument =
    currentConfig.instruments.find(
      (inst) =>
        inst.symbol.toUpperCase() === activeSymbol.toUpperCase() ||
        inst.chipLabel.toUpperCase() === activeSymbol.toUpperCase()
    ) || currentConfig.instruments[0];

  return (
    <div
      className={`w-full bg-[var(--qp-surface)] border-b border-[var(--qp-border)] px-3 sm:px-4 py-1.5 sm:py-2 flex items-center justify-between gap-3 overflow-x-auto no-scrollbar scrollbar-none touch-scroll-x shrink-0 select-none ${className}`}
    >
      {/* Left: Intra-Regime Sub-Category Pills (if multiple) + Instrument Quick Chips */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-max">
        {/* Segmented Sub-Market Pill Switcher - Desktop Only (when > 1 category in active regime) */}
        {marketKeys.length > 1 && (
          <div className="hidden sm:flex items-center p-0.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] shadow-xs">
            {marketKeys.map((key) => {
              const config = MARKET_CONFIG[key];
              const isActive = activeMarket === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    onSelectMarket(key);
                    if (activeMarket !== key) {
                      onSelectSymbol(config.instruments[0].symbol);
                    }
                  }}
                  className={`relative px-3 py-1 rounded-md text-xs font-sans font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold shadow-xs border border-[var(--qp-border)]'
                      : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
                  }`}
                >
                  <CountryFlag country={key === 'us_equities' || key === 'etfs' ? 'US' : 'IN'} className="w-3.5 h-2.5 rounded-2xs" />
                  <span>{config.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Vertical Divider (Desktop) */}
        {marketKeys.length > 1 && (
          <div className="h-4 w-px bg-[var(--qp-border)] shrink-0 hidden sm:block" />
        )}

        {/* 📱 Mobile Direct Instrument Quick Chips (One-tap access, zero redundant toggle clutter) */}
        <div className="flex sm:hidden items-center gap-1.5">
          {mobileInstruments.map((inst) => {
            const isSelected =
              inst.symbol.toUpperCase() === activeSymbol.toUpperCase() ||
              inst.chipLabel.toUpperCase() === activeSymbol.toUpperCase();

            return (
              <button
                key={`mob-${inst.symbol}`}
                type="button"
                onClick={() => {
                  // If switching between US Equities and ETFs on mobile, align active market
                  if (marketRegime === 'US') {
                    const isEtf = MARKET_CONFIG.etfs.instruments.some((e) => e.symbol === inst.symbol);
                    if (isEtf && activeMarket !== 'etfs') onSelectMarket('etfs');
                    else if (!isEtf && activeMarket !== 'us_equities') onSelectMarket('us_equities');
                  }
                  onSelectSymbol(inst.symbol);
                }}
                title={`${inst.fullName} • ${inst.details}`}
                className={`px-2.5 py-1 rounded-md text-[11px] font-sans font-medium transition-all cursor-pointer border ${
                  isSelected
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] border-transparent font-medium shadow-xs'
                    : 'bg-[var(--qp-bg-secondary)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:border-slate-400 dark:hover:border-slate-600'
                }`}
              >
                {inst.chipLabel}
              </button>
            );
          })}
        </div>

        {/* 🖥️ Desktop Instrument Quick Chips (Spacious, high-clarity 1-click selectors) */}
        <div className="hidden sm:flex items-center gap-1.5">
          {currentConfig.instruments.map((inst) => {
            const isSelected =
              inst.symbol.toUpperCase() === activeSymbol.toUpperCase() ||
              inst.chipLabel.toUpperCase() === activeSymbol.toUpperCase() ||
              (currentInstrument && currentInstrument.symbol === inst.symbol);

            return (
              <button
                key={inst.symbol}
                type="button"
                onClick={() => onSelectSymbol(inst.symbol)}
                title={`${inst.fullName} • ${inst.details}`}
                className={`px-3 py-1 rounded-md text-xs font-sans font-medium transition-all cursor-pointer border ${
                  isSelected
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] border-transparent font-semibold shadow-xs'
                    : 'bg-[var(--qp-bg-secondary)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:border-[var(--qp-border-hover)]'
                }`}
              >
                {inst.chipLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Institutional Active Instrument Telemetry & Status Badge (Replaces duplicate dropdown) */}
      <div className="hidden md:flex items-center gap-2 text-xs font-sans bg-[var(--qp-bg-secondary)] px-3 py-1 rounded-lg border border-[var(--qp-border)] shrink-0">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
        <span className="text-[var(--qp-text)] font-semibold">{currentInstrument.fullName}</span>
        <span className="text-[11px] text-[var(--qp-text-dim)] hidden xl:inline">({currentInstrument.details})</span>
      </div>
    </div>
  );
}
