'use client';

import React, { useState, useEffect } from 'react';
import { 
  Info, 
  Sparkles, 
  CheckCircle2, 
  Copy, 
  Check, 
  Zap, 
  ShieldCheck, 
  TrendingUp, 
  Layers, 
  X,
  BookOpen
} from 'lucide-react';

interface PromptGuidePopoverProps {
  onSelectTemplate?: (templateText: string) => void;
  className?: string;
  variant?: 'button' | 'icon' | 'compact';
}

const PROMPT_FORMULA = [
  {
    step: '1. Asset & Segment',
    desc: 'Specify exact US equity, Indian stock, index, or commodity ticker.',
    examples: 'SPY, QQQ, NVDA, NIFTY50, BANKNIFTY, CRUDEOIL',
    icon: TrendingUp,
    badgeColor: 'bg-zinc-800/50 text-zinc-400 dark:text-zinc-300 border-zinc-700/60'
  },
  {
    step: '2. Timeframe & Signal',
    desc: 'Define the candle interval, indicators, or scheduled clock time.',
    examples: '5m EMA 9/21 cross, 15m RSI < 30 & VWAP, Thursday 09:30 AM',
    icon: Zap,
    badgeColor: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
  },
  {
    step: '3. Instrument & Legs',
    desc: 'Specify Cash Equity, Futures, or Multi-Leg Options with strike/delta.',
    examples: 'Cash Equity Buy, ATM CE, 0.15 Delta Short Straddle with 0.05 Delta Wings',
    icon: Layers,
    badgeColor: 'bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/30'
  },
  {
    step: '4. Risk & Square-Off',
    desc: 'Provide exact Stop Loss %, Target %, Trailing SL, or PDT limiter.',
    examples: '0.5% SL, 1.5% TP, 25% Trailing SL, FINRA PDT Limiter, 15:15 IST Square-off',
    icon: ShieldCheck,
    badgeColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
  }
];

const PROMPT_TEMPLATES = [
  {
    category: 'US Markets (NYSE / NASDAQ)',
    title: 'SPY 15m Opening Range Breakout',
    prompt: '15-minute Opening Range Breakout on SPY after 09:30 EST market open with volume > 1.8x average, 1% trailing stop loss, and FINRA PDT rate limiter on Alpaca Markets.',
  },
  {
    category: 'Systematic Portfolio Rebalancing',
    title: '60/25/15 Demat All-Weather',
    prompt: 'Allocate 60% NIFTYBEES, 25% GOLDBEES, and 15% LIQUIDBEES. Rebalance quarterly or when any asset drifts > 5% from target weight.',
  },
  {
    category: 'Sector Momentum Rotation',
    title: 'NSE Sector ETF Rotation',
    prompt: 'Allocate across top 3 NSE sector ETFs by 3-month momentum. Rotate quarterly with 5% max drift tolerance.',
  },
  {
    category: 'Momentum Stock Scanner',
    title: 'NIFTY 500 Pullback Scanner',
    prompt: 'Scan NIFTY500 stocks on 15m: Filter for Top Gainers with Gap < 4%, Price above 20 SMA, and RSI > 60. Buy intraday pullback with 1.5% stop loss and 3% target.',
  },
  {
    category: 'Multi-Timeframe Mean Reversion',
    title: 'Bollinger + RSI Reversion',
    prompt: 'Daily and 15m multi-timeframe mean reversion on RELIANCE: Daily trend must be above 200 SMA, 15m candle closes below lower Bollinger Band (20,2) with RSI < 25. Target 20 SMA midline, Stop loss 1.2%.',
  }
];

export function PromptGuidePopover({
  onSelectTemplate,
  className = '',
  variant = 'button',
}: PromptGuidePopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  // Close on Escape key press
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const handleApplyTemplate = (promptText: string, idx: number) => {
    onSelectTemplate?.(promptText);
    setCopiedIdx(idx);
    setTimeout(() => {
      setCopiedIdx(null);
      setIsOpen(false);
    }, 450);
  };

  return (
    <>
      {/* ℹ️ Guide Trigger Button based on variant */}
      {variant === 'icon' ? (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className={`p-2 rounded-xl transition-all duration-150 flex items-center justify-center cursor-pointer bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] hover:text-zinc-400 dark:hover:text-zinc-300 border border-[var(--qp-border)] hover:border-zinc-700/50 shadow-xs active:scale-95 shrink-0 ${className}`}
          aria-label="Prompt Guide"
          title="Prompt Guide: How to prompt Furnace AI & ready templates"
        >
          <Info className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-300 shrink-0" />
        </button>
      ) : variant === 'compact' ? (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className={`group flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg sm:rounded-xl text-xs font-sans font-medium text-slate-700 dark:text-zinc-200 bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] hover:border-zinc-700/50 transition-all duration-150 shadow-xs cursor-pointer active:scale-95 shrink-0 ${className}`}
          aria-label="Prompt Guide"
          title="Prompt Guide: How to prompt Furnace AI & ready templates"
        >
          <Info className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-300 shrink-0" />
          <span className="text-[11px] font-semibold text-slate-800 dark:text-zinc-200 group-hover:text-zinc-400 dark:group-hover:text-zinc-300 whitespace-nowrap">
            <span className="hidden xs:inline">Prompt </span>Guide
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className={`group flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-sans font-medium text-slate-700 dark:text-zinc-200 bg-white dark:bg-[var(--qp-surface)] hover:text-zinc-300 dark:hover:bg-zinc-900/40 border border-slate-200 dark:border-[var(--qp-border)] hover:border-zinc-700/50 transition-all duration-200 shadow-sm cursor-pointer active:scale-95 shrink-0 ${className}`}
          aria-label="Prompting Instructions & Examples"
          title="View Furnace AI prompt guide & examples"
        >
          <div className="w-4 h-4 rounded-full bg-zinc-800/60 border border-zinc-700/50 flex items-center justify-center text-zinc-400 dark:text-zinc-300 group-hover:scale-110 group-hover:bg-zinc-200 text-zinc-900/30 transition shrink-0">
            <Info className="w-2.5 h-2.5" />
          </div>
          <span className="text-[11px] font-semibold text-slate-800 dark:text-zinc-100 group-hover:text-zinc-400 dark:group-hover:text-zinc-300">
            Prompt Guide
          </span>
          <span className="hidden sm:inline-block text-[9px] px-1.5 py-0.5 rounded-md bg-zinc-800/50 text-zinc-400 dark:text-zinc-300 border border-zinc-700/50 font-bold uppercase tracking-wider">
            How to Prompt
          </span>
        </button>
      )}

      {/* 📖 High-Z-Index Modal Dialog with Backdrop (Never Clipped) */}
      {isOpen && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200">
          {/* Backdrop Click Dismiss */}
          <div 
            className="fixed inset-0" 
            onClick={() => setIsOpen(false)} 
            aria-hidden="true" 
          />

          {/* Modal Container */}
          <div 
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-2xl max-h-[90vh] rounded-2xl bg-white dark:bg-[#0b101c] border border-zinc-200 dark:border-zinc-700/50 shadow-lg p-4 sm:p-6 text-left text-xs overflow-y-auto custom-scrollbar animate-in zoom-in-95 duration-200"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-zinc-800">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-500 dark:text-orange-400 shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white font-sans tracking-tight">
                    How to Write Winning Strategy Prompts in Furnace AI
                  </h3>
                  <p className="text-[12px] text-slate-500 dark:text-zinc-400 font-sans mt-0.5">
                    Furnace compiles natural language into institutional quant models. Follow this 4-step structure for 100% compilation accuracy.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 transition cursor-pointer shrink-0"
                aria-label="Close dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* The 4-Part Formula */}
            <div className="mt-4 space-y-2">
              <div className="text-[11px] uppercase font-sans font-bold tracking-wider text-zinc-400 dark:text-zinc-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                The 4 Essential Components:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {PROMPT_FORMULA.map((item, i) => {
                  const Icon = item.icon;
                  return (
                    <div 
                      key={i} 
                      className="p-3 rounded-xl bg-slate-50 dark:bg-[#121829] border border-slate-200 dark:border-zinc-800/80 flex flex-col justify-between hover:border-zinc-700/60 transition"
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <Icon className="w-4 h-4 text-zinc-400 dark:text-zinc-300 shrink-0" />
                        <span className="font-bold text-xs text-slate-900 dark:text-zinc-100 font-sans">
                          {item.step}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-zinc-300 leading-snug mb-2 font-sans">
                        {item.desc}
                      </p>
                      <div className="text-[10px] font-sans text-zinc-300 dark:text-zinc-300 bg-zinc-800/50 px-2 py-1 rounded-lg border border-zinc-700/50 truncate">
                        e.g. {item.examples}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 1-Click Loadable Templates */}
            <div className="mt-5 pt-4 border-t border-slate-100 dark:border-zinc-800">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-[11px] uppercase font-sans font-bold tracking-wider text-slate-400 dark:text-zinc-400">
                  Ready-to-Use Battle-Tested Templates:
                </span>
                <span className="text-[11px] text-zinc-400 dark:text-zinc-300 font-sans font-medium">
                  Tap any to insert into Furnace ↵
                </span>
              </div>

              <div className="space-y-2">
                {PROMPT_TEMPLATES.map((tmpl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleApplyTemplate(tmpl.prompt, idx)}
                    className="w-full text-left p-3 rounded-lg bg-slate-50 dark:bg-[#101728] hover:bg-[var(--qp-surface-hover)] border border-slate-200 dark:border-zinc-800 hover:border-[var(--qp-border-hover)] transition-colors group cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="text-xs font-medium text-slate-900 dark:text-zinc-200 font-sans flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--qp-text-dim)] inline-block shrink-0" />
                        {tmpl.title} <span className="text-[10px] font-normal text-slate-500 dark:text-zinc-400">({tmpl.category})</span>
                      </span>
                      <span className="text-[10px] text-slate-400 dark:text-zinc-400">
                        {copiedIdx === idx ? (
                          <span className="flex items-center gap-1 text-emerald-500 font-bold">
                            <Check className="w-3.5 h-3.5" /> Loaded into Prompt!
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition">
                            <Copy className="w-3 h-3" /> Click to Use
                          </span>
                        )}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-zinc-300 font-sans leading-relaxed group-hover:text-slate-900 dark:group-hover:text-white">
                      "{tmpl.prompt}"
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* Pro-Tips & Good vs Bad */}
            <div className="mt-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-slate-700 dark:text-zinc-300 font-sans flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div>
                  <strong className="text-emerald-700 dark:text-emerald-400">Pro-Tip for Precision:</strong> Always mention whether you want <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-sans text-[10px] text-emerald-800 dark:text-emerald-300">Cash Equity</span>, <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-sans text-[10px] text-emerald-800 dark:text-emerald-300">Futures</span>, or <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-sans text-[10px] text-emerald-800 dark:text-emerald-300">Options (Delta / CE / PE)</span>, along with a Stop Loss % and square-off time.
                </div>
              </div>
            </div>

            {/* Footer Action */}
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-zinc-800 flex justify-end">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-4 py-2 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs transition cursor-pointer"
              >
                Got It, Let's Build →
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default PromptGuidePopover;
