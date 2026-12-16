'use client';

export const dynamic = 'force-dynamic';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  ArrowLeft,
  Check,
  ShieldCheck,
  BarChart3,
  TrendingUp,
  Activity,
  Play,
} from 'lucide-react';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';
import { CountryFlag } from '@/components/ui/CountryFlag';
import { useApp } from '@/context/AppContext';

const MARKET_OPTIONS = [
  {
    id: 'india' as const,
    label: 'India',
    countryCode: 'IN' as const,
    market: 'NSE · BSE',
    subtitle: 'Cash Equities & ETFs — NIFTYBEES, RELIANCE, TCS, INFY, GOLDBEES',
    defaultSymbol: 'NIFTYBEES',
  },
  {
    id: 'us' as const,
    label: 'United States',
    countryCode: 'US' as const,
    market: 'NYSE · NASDAQ',
    subtitle: 'Cash Equities & ETFs — SPY, QQQ, NVDA, AAPL, MSFT',
    defaultSymbol: 'SPY',
  },
];

const OBJECTIVE_OPTIONS = [
  {
    id: 'swing_momentum',
    title: 'Systematic Swing & Momentum',
    desc: 'Rule-based Cash Equity and ETF trend entries using EMA crossovers and ATR trailing stops.',
    icon: TrendingUp,
  },
  {
    id: 'mean_reversion',
    title: 'Mean Reversion & Pullback Entries',
    desc: 'Accumulate liquid equities and ETFs on RSI or VWAP pullbacks with defined stop-loss limits.',
    icon: Activity,
  },
  {
    id: 'risk_discipline',
    title: 'Automated Risk & Drawdown Guardrails',
    desc: 'Enforce strict stop-loss, take-profit, and daily loss collars before every simulated fill.',
    icon: ShieldCheck,
  },
  {
    id: 'historical_backtest',
    title: 'Historical Equity Backtesting',
    desc: 'Validate rules across multi-year NSE/BSE or US historical bars with slippage and fee models.',
    icon: BarChart3,
  },
  {
    id: 'paper_trading',
    title: 'Risk-Free Paper Trading Desk',
    desc: 'Forward-test strategies in a live simulation sandbox before risking real capital.',
    icon: Play,
  },
];

interface BaselineBlueprint {
  name: string;
  symbol: string;
  timeframe: string;
  style: string;
  prompt: string;
  historicalSharpe: number;
  maxDrawdown: string;
  winRate: string;
  profitFactor: string;
  dailyLossCollar: string;
}

export default function OnboardingPage() {
  const router = useRouter();
  const { marketRegime, setMarketRegime } = useApp();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedMarket, setSelectedMarket] = useState<'india' | 'us'>(
    marketRegime === 'US' ? 'us' : 'india'
  );
  const [hasExplicitMarketChange, setHasExplicitMarketChange] = useState(false);

  useEffect(() => {
    if (!hasExplicitMarketChange) {
      setSelectedMarket(marketRegime === 'US' ? 'us' : 'india');
    }
  }, [marketRegime, hasExplicitMarketChange]);
  const [selectedObjectives, setSelectedObjectives] = useState<string[]>([
    'swing_momentum',
    'historical_backtest',
  ]);
  const [experienceLevel, setExperienceLevel] = useState<'visual' | 'developer'>('visual');
  const [launching, setLaunching] = useState(false);

  const toggleObjective = (id: string) => {
    setSelectedObjectives((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((item) => item !== id) : prev) : [...prev, id]
    );
  };

  const getStrategyBlueprint = (): BaselineBlueprint => {
    if (selectedMarket === 'india') {
      if (selectedObjectives.includes('mean_reversion')) {
        return {
          name: 'NIFTYBEES RSI(14) Pullback Mean Reversion',
          symbol: 'NIFTYBEES · 1D Cash ETF',
          timeframe: '1D',
          style: 'Cash ETF Mean Reversion',
          prompt:
            'Buy NIFTYBEES on daily candles when price is above 200 EMA and RSI(14) drops below 35, with a 2.5% stop loss and 6.0% profit target.',
          historicalSharpe: 1.42,
          maxDrawdown: '7.4%',
          winRate: '61.5%',
          profitFactor: '1.68',
          dailyLossCollar: '₹2,500',
        };
      }
      return {
        name: 'RELIANCE 9/21 EMA Swing Momentum',
        symbol: 'RELIANCE · 1D Cash Equity',
        timeframe: '1D',
        style: 'Cash Equity Swing Momentum',
        prompt:
          'Buy RELIANCE on daily candles when 9 EMA crosses above 21 EMA with volume above 20-day average, 2.0% stop loss and 5.0% profit target.',
        historicalSharpe: 1.54,
        maxDrawdown: '8.9%',
        winRate: '56.8%',
        profitFactor: '1.74',
        dailyLossCollar: '₹3,000',
      };
    }

    if (selectedObjectives.includes('mean_reversion')) {
      return {
        name: 'SPY 15m VWAP & RSI Pullback Reversion',
        symbol: 'SPY · 15m Cash ETF',
        timeframe: '15m',
        style: 'Cash ETF Mean Reversion',
        prompt:
          'Buy SPY on 15m candles when price is above 50 EMA and RSI(14) drops below 35, with a 1.0% stop loss and 2.5% profit target.',
        historicalSharpe: 1.48,
        maxDrawdown: '6.5%',
        winRate: '60.2%',
        profitFactor: '1.71',
        dailyLossCollar: '$350',
      };
    }

    return {
      name: 'QQQ 20/50 EMA Trend Breakout',
      symbol: 'QQQ · 1D Cash ETF',
      timeframe: '1D',
      style: 'Cash ETF Trend Momentum',
      prompt:
        'Buy QQQ on daily candles when 20 EMA crosses above 50 EMA with a 2.0% trailing stop loss and 6.0% profit target.',
      historicalSharpe: 1.61,
      maxDrawdown: '9.2%',
      winRate: '58.4%',
      profitFactor: '1.82',
      dailyLossCollar: '$500',
    };
  };

  const blueprint = getStrategyBlueprint();

  const handleLaunch = (destination: 'paper' | 'builder') => {
    setLaunching(true);

    if (typeof window !== 'undefined') {
      localStorage.setItem('crucible_onboarding_completed', 'true');
      if (hasExplicitMarketChange) {
        setMarketRegime(selectedMarket === 'india' ? 'INDIA' : 'US');
      }
      localStorage.setItem(
        'crucible_quant_profile',
        JSON.stringify({
          market: selectedMarket,
          objectives: selectedObjectives,
          experienceLevel,
        })
      );
      localStorage.setItem('crucible_recommended_strategy', JSON.stringify(blueprint));
      localStorage.setItem('crucible_pending_strategy_prompt', blueprint.prompt);
      localStorage.setItem('crucible_draft_prompt', blueprint.prompt);
    }

    if (destination === 'paper') {
      router.push('/deployments?mode=paper');
    } else {
      router.push(`/builder?prompt=${encodeURIComponent(blueprint.prompt)}&autogenerate=true&onboarded=true`);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--qp-bg)] text-[var(--qp-text)] flex flex-col font-sans select-none">
      {/* Header */}
      <header className="border-b border-[var(--qp-border)] px-6 py-4 flex items-center justify-between bg-[var(--qp-surface)]">
        <CrucibleLogo href="/" size="sm" />
        <div className="flex items-center gap-3">
          <span className="text-xs font-sans text-[var(--qp-text-dim)] tabular-nums">
            Step {step} of 3
          </span>
          <span className="hidden sm:inline text-[11px] text-[var(--qp-text-dim)]">
            &bull; Cash Equities &amp; ETFs
          </span>
        </div>
      </header>

      {/* Progress Bar */}
      <div className="w-full h-0.5 bg-[var(--qp-border)]" aria-hidden="true">
        <div
          className="h-full bg-[var(--qp-accent)] transition-all duration-200"
          style={{ width: `${(step / 3) * 100}%` }}
        />
      </div>

      {/* Main Container */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-xl space-y-6">
          {/* STEP 1: MARKET SELECTION */}
          {step === 1 && (
            <motion.section
              aria-labelledby="onboarding-step-1-heading"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
              className="space-y-6"
            >
              <div className="space-y-1.5">
                <span className="text-[10px] font-sans uppercase tracking-widest text-[var(--qp-text-dim)] block">
                  Setup 01 · Market Regime
                </span>
                <h1 id="onboarding-step-1-heading" className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--qp-text)]">
                  Select Primary Cash Market
                </h1>
                <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                  Configures market session hours, fee models, and baseline Cash Equity &amp; ETF templates.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Primary Trading Market">
                {MARKET_OPTIONS.map((m) => {
                  const isActive = selectedMarket === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      onClick={() => {
                        setSelectedMarket(m.id);
                        setHasExplicitMarketChange(true);
                      }}
                      className={`p-4 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                        isActive
                          ? 'border-[var(--qp-accent)] bg-[var(--qp-surface)] shadow-xs'
                          : 'border-[var(--qp-border)] bg-[var(--qp-surface)]/40 hover:border-[var(--qp-border-hover)]'
                      }`}
                    >
                      <div className="flex items-start justify-between mb-3">
                        <CountryFlag country={m.countryCode} className="w-6 h-4 rounded-xs" />
                        {isActive && (
                          <span className="text-[10px] font-sans uppercase px-1.5 py-0.5 rounded border border-[var(--qp-accent-border)] bg-[var(--qp-accent-bg)] text-[var(--qp-accent)]">
                            Selected
                          </span>
                        )}
                      </div>
                      <div className="space-y-0.5">
                        <div className="font-semibold text-sm text-[var(--qp-text)]">{m.label}</div>
                        <div className="text-xs text-[var(--qp-text-muted)] font-sans">{m.market}</div>
                        <div className="text-[11px] text-[var(--qp-text-dim)] pt-1 leading-relaxed">{m.subtitle}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="w-full py-3 rounded-xl font-semibold text-xs bg-[var(--qp-text)] text-[var(--qp-surface)] hover:opacity-90 transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Continue</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.section>
          )}

          {/* STEP 2: OBJECTIVES */}
          {step === 2 && (
            <motion.section
              aria-labelledby="onboarding-step-2-heading"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
              className="space-y-6"
            >
              <div className="space-y-1.5">
                <span className="text-[10px] font-sans uppercase tracking-widest text-[var(--qp-text-dim)] block">
                  Setup 02 · Strategy Focus
                </span>
                <h2 id="onboarding-step-2-heading" className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--qp-text)]">
                  Choose Your Workflow Priorities
                </h2>
                <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                  Pre-configures your starter Cash Equity strategy for historical backtesting and paper simulation.
                </p>
              </div>

              <div className="grid gap-2" role="group" aria-label="Strategy objectives">
                {OBJECTIVE_OPTIONS.map((obj) => {
                  const isChecked = selectedObjectives.includes(obj.id);
                  const Icon = obj.icon;
                  return (
                    <button
                      key={obj.id}
                      type="button"
                      role="checkbox"
                      aria-checked={isChecked}
                      onClick={() => toggleObjective(obj.id)}
                      className={`p-3 rounded-xl border text-left transition flex items-start gap-3 cursor-pointer ${
                        isChecked
                          ? 'border-[var(--qp-accent)] bg-[var(--qp-surface)]'
                          : 'border-[var(--qp-border)] bg-[var(--qp-surface)]/40 hover:border-[var(--qp-border-hover)]'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded border flex items-center justify-center mt-0.5 shrink-0 transition-colors ${
                          isChecked
                            ? 'border-[var(--qp-accent)] bg-[var(--qp-accent)] text-white'
                            : 'border-[var(--qp-border)]'
                        }`}
                      >
                        {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-[var(--qp-text)] flex items-center gap-2">
                          <Icon className={`w-3.5 h-3.5 ${isChecked ? 'text-[var(--qp-accent)]' : 'text-[var(--qp-text-dim)]'}`} />
                          <span>{obj.title}</span>
                        </div>
                        <div className="text-[11px] text-[var(--qp-text-dim)] leading-relaxed">
                          {obj.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Workflow preference */}
              <div className="p-3 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)]/40 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-[var(--qp-text)]">Authoring Interface</div>
                  <div className="text-[11px] text-[var(--qp-text-dim)]">Switchable anytime inside Strategy Studio</div>
                </div>
                <div className="inline-flex rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] p-0.5 text-xs font-medium shrink-0">
                  <button
                    type="button"
                    aria-pressed={experienceLevel === 'visual'}
                    onClick={() => setExperienceLevel('visual')}
                    className={`px-3 py-1 rounded-md transition cursor-pointer ${
                      experienceLevel === 'visual'
                        ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                        : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                    }`}
                  >
                    Plain English
                  </button>
                  <button
                    type="button"
                    aria-pressed={experienceLevel === 'developer'}
                    onClick={() => setExperienceLevel('developer')}
                    className={`px-3 py-1 rounded-md transition cursor-pointer ${
                      experienceLevel === 'developer'
                        ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                        : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                    }`}
                  >
                    Code Spec
                  </button>
                </div>
              </div>

              {/* Navigation */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  aria-label="Back to market selection"
                  className="px-3.5 py-3 rounded-xl border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="flex-1 py-3 rounded-xl font-semibold text-xs bg-[var(--qp-text)] text-[var(--qp-surface)] hover:opacity-90 transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Review Baseline Strategy</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.section>
          )}

          {/* STEP 3: BASELINE STRATEGY & LAUNCH */}
          {step === 3 && (
            <motion.section
              aria-labelledby="onboarding-step-3-heading"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
              className="space-y-6"
            >
              <div className="space-y-1.5">
                <span className="text-[10px] font-sans uppercase tracking-widest text-[var(--qp-text-dim)] block">
                  Setup 03 · Ready to Test
                </span>
                <h2 id="onboarding-step-3-heading" className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--qp-text)]">
                  Your Starter Cash Equity Strategy
                </h2>
                <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                  Open this blueprint in Strategy Studio to run a live historical backtest, or jump straight into the Paper Trading Desk.
                </p>
              </div>

              {/* Strategy Card */}
              <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-5 space-y-4 shadow-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <span className="text-[10px] font-sans uppercase tracking-wider text-[var(--qp-accent)]">
                      {blueprint.style}
                    </span>
                    <h3 className="text-sm font-semibold text-[var(--qp-text)]">{blueprint.name}</h3>
                    <div className="text-xs text-[var(--qp-text-dim)] font-sans">{blueprint.symbol}</div>
                  </div>
                  <span className="text-[10px] font-sans uppercase px-2 py-0.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] shrink-0">
                    Paper Ready
                  </span>
                </div>

                {/* Rule Summary */}
                <div className="p-3 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] text-xs text-[var(--qp-text-muted)] leading-relaxed">
                  {blueprint.prompt}
                </div>

                {/* Sample Historical Baseline Stats */}
                <div>
                  <div className="text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)] mb-1.5">
                    Historical Sample Baseline
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)]">
                    <div>
                      <div className="text-[10px] uppercase font-sans text-[var(--qp-text-dim)]">Sharpe</div>
                      <div className="text-xs font-bold font-sans text-[var(--qp-text)] tabular-nums">
                        {blueprint.historicalSharpe.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase font-sans text-[var(--qp-text-dim)]">Win Rate</div>
                      <div className="text-xs font-bold font-sans text-emerald-500 tabular-nums">
                        {blueprint.winRate}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase font-sans text-[var(--qp-text-dim)]">Profit Factor</div>
                      <div className="text-xs font-bold font-sans text-[var(--qp-text)] tabular-nums">
                        {blueprint.profitFactor}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase font-sans text-[var(--qp-text-dim)]">Max Drawdown</div>
                      <div className="text-xs font-bold font-sans text-rose-500 tabular-nums">
                        {blueprint.maxDrawdown}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleLaunch('builder')}
                    disabled={launching}
                    className="w-full py-3 rounded-xl font-semibold text-xs bg-[var(--qp-text)] text-[var(--qp-surface)] hover:opacity-90 transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>Open &amp; Backtest in Strategy Studio</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleLaunch('paper')}
                    disabled={launching}
                    className="w-full py-2.5 rounded-xl border border-[var(--qp-border)] text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>
                      Launch in Paper Trading ({selectedMarket === 'india' ? '₹0' : '$0'} Capital Risk)
                    </span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Edit preferences</span>
                </button>
                <p className="text-[10px] text-[var(--qp-text-dim)] text-right leading-relaxed">
                  Simulated historical reference only. Past performance does not guarantee future results.
                </p>
              </div>
            </motion.section>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--qp-border)] px-6 py-4 text-center">
        <p className="text-[10px] text-[var(--qp-text-dim)] font-sans">
          Crucible Quantitative Technologies &bull; Cash Equities &amp; ETFs &bull; Non-Custodial Architecture
        </p>
      </footer>
    </div>
  );
}
