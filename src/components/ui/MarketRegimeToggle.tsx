'use client';

import React from 'react';
import { motion } from 'motion/react';
import { useApp } from '@/context/AppContext';
import { GlobalMarketRegime } from '@/config/marketMicrostructure';
import { triggerHaptic } from '@/lib/haptics';
import { CountryFlag } from '@/components/ui/CountryFlag';

interface MarketRegimeToggleProps {
  className?: string;
  variant?: 'compact' | 'full';
}

export function MarketRegimeToggle({
  className = '',
  variant = 'compact',
}: MarketRegimeToggleProps) {
  const { marketRegimeCode, setMarketRegime, detectedCountry } = useApp();

  const handleSelect = (regime: GlobalMarketRegime) => {
    if (regime === marketRegimeCode) return;
    triggerHaptic('selection');
    setMarketRegime(regime);
  };

  const isAutoDetectedUS = detectedCountry && detectedCountry !== 'IN';
  const isAutoDetectedIndia = detectedCountry === 'IN';
  const isUS = marketRegimeCode === 'US_EQUITIES';
  const isIN = marketRegimeCode === 'IN_EQUITIES_FO';

  if (variant === 'compact') {
    return (
      <div
        className={`inline-flex items-center p-0.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] select-none shadow-xs ${className}`}
        role="group"
        aria-label="Market Regime Switcher"
      >
        <button
          type="button"
          onClick={() => handleSelect('US_EQUITIES')}
          className={`relative px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 sm:gap-1.5 ${
            isUS
              ? 'text-[var(--qp-surface)] font-bold shadow-xs'
              : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
          }`}
          title={`Mode A: 🇺🇸 US Markets (NYSE / NASDAQ) [market_regime: "US_EQUITIES"]${isAutoDetectedUS ? ' • Primary (Auto-detected from IP)' : ''}`}
        >
          {isUS && (
            <motion.span
              layoutId="marketRegimePillCompact"
              className="absolute inset-0 bg-[var(--qp-text)] rounded-lg z-0"
              transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
            />
          )}
          <span className="relative z-10 flex items-center shrink-0">
            <CountryFlag country="US" className="w-3.5 sm:w-4 h-2 sm:h-2.5 rounded-xs" />
          </span>
          <span className="relative z-10 text-[11px] tracking-tight hidden sm:inline">US Markets</span>
          <span className="relative z-10 text-[11px] tracking-tight font-semibold sm:hidden inline">US</span>
          {isAutoDetectedUS && isUS && (
            <span className="relative z-10 w-1.5 h-1.5 rounded-full bg-emerald-400" title="Primary: IP Match" />
          )}
        </button>

        <button
          type="button"
          onClick={() => handleSelect('IN_EQUITIES_FO')}
          className={`relative px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 sm:gap-1.5 ${
            isIN
              ? 'text-[var(--qp-surface)] font-bold shadow-xs'
              : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
          }`}
          title={`Mode B: 🇮🇳 India Markets (NSE / BSE) [market_regime: "IN_EQUITIES_FO"]${isAutoDetectedIndia ? ' • Primary (Auto-detected from IP)' : ''}`}
        >
          {isIN && (
            <motion.span
              layoutId="marketRegimePillCompact"
              className="absolute inset-0 bg-[var(--qp-text)] rounded-lg z-0"
              transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
            />
          )}
          <span className="relative z-10 flex items-center shrink-0">
            <CountryFlag country="IN" className="w-3.5 sm:w-4 h-2 sm:h-2.5 rounded-xs" />
          </span>
          <span className="relative z-10 text-[11px] tracking-tight hidden sm:inline">India Markets</span>
          <span className="relative z-10 text-[11px] tracking-tight font-semibold sm:hidden inline">India</span>
          {isAutoDetectedIndia && isIN && (
            <span className="relative z-10 w-1.5 h-1.5 rounded-full bg-emerald-400" title="Primary: IP Match" />
          )}
        </button>
      </div>
    );
  }

  return (
    <div
      className={`w-full p-1.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] select-none shadow-xs ${className}`}
      role="group"
      aria-label="Market Regime Switcher"
    >
      <div className="grid grid-cols-2 gap-1 text-xs">
        <button
          type="button"
          onClick={() => handleSelect('US_EQUITIES')}
          className={`relative px-2.5 py-2 rounded-lg font-medium transition-all cursor-pointer flex flex-col items-start gap-0.5 text-left ${
            isUS
              ? 'text-[var(--qp-surface)] font-bold shadow-xs'
              : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]'
          }`}
          title="Mode A: 🇺🇸 US Markets (NYSE / NASDAQ) — market_regime: US_EQUITIES"
        >
          {isUS && (
            <motion.span
              layoutId="marketRegimePillFull"
              className="absolute inset-0 bg-[var(--qp-text)] rounded-lg z-0"
              transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
            />
          )}
          <div className="relative z-10 flex items-center justify-between w-full">
            <div className="flex items-center gap-1.5 font-semibold text-xs truncate">
              <CountryFlag country="US" className="w-4 h-2.5 rounded-xs shrink-0" />
              <span className="truncate">US Markets</span>
            </div>
            {isAutoDetectedUS && (
              <span className="text-[9px] font-sans px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-normal shrink-0 hidden xs:inline">
                IP Match
              </span>
            )}
          </div>
          <span className="relative z-10 text-[10px] opacity-80 font-sans">
            NYSE / NASDAQ
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleSelect('IN_EQUITIES_FO')}
          className={`relative px-2.5 py-2 rounded-lg font-medium transition-all cursor-pointer flex flex-col items-start gap-0.5 text-left ${
            isIN
              ? 'text-[var(--qp-surface)] font-bold shadow-xs'
              : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]'
          }`}
          title="Mode B: 🇮🇳 India Markets (NSE / BSE) — market_regime: IN_EQUITIES_FO"
        >
          {isIN && (
            <motion.span
              layoutId="marketRegimePillFull"
              className="absolute inset-0 bg-[var(--qp-text)] rounded-lg z-0"
              transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
            />
          )}
          <div className="relative z-10 flex items-center justify-between w-full">
            <div className="flex items-center gap-1.5 font-semibold text-xs truncate">
              <CountryFlag country="IN" className="w-4 h-2.5 rounded-xs shrink-0" />
              <span className="truncate">India Markets</span>
            </div>
            {isAutoDetectedIndia && (
              <span className="text-[9px] font-sans px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-normal shrink-0 hidden xs:inline">
                IP Match
              </span>
            )}
          </div>
          <span className="relative z-10 text-[10px] opacity-80 font-sans">
            NSE / BSE
          </span>
        </button>
      </div>
    </div>
  );
}
