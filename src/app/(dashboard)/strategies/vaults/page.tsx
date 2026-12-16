'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Landmark,
  ShieldCheck,
  ShieldAlert,
  Zap,
  TrendingUp,
  Activity,
  ArrowUpRight,
  Info,
  CheckCircle2,
  Lock,
  Layers,
  BarChart3,
  Sliders,
  ChevronRight,
  Cpu,
  Building2,
  Filter,
  BookOpen,
  Store,
  FileText,
} from 'lucide-react';
import { FurnaceIcon } from '@/components/brand/FurnaceIcon';
import { DeployBrokerModal } from '@/components/deploy/DeployBrokerModal';
import { UserManualModal } from '@/components/manual/UserManualModal';

import { useApp } from '@/context/AppContext';

interface VaultStrategy {
  id: string;
  vault_code: string;
  name: string;
  subtitle: string;
  asset_class: 'US_EQUITY' | 'EQUITY_FO' | 'COMMODITY';
  asset_badge: string;
  flag: string;
  structure_type: string;
  market_exposure: string;
  risk_profile: 'HEDGED' | 'SYSTEMATIC' | 'ARBITRAGE';
  execution_profile: string;
  trading_hours: string;
  rebalance_frequency: string;
  supported_brokers: string[];
  summary: string;
  rules_overview: {
    entry: string;
    exit: string;
    risk_collar: string;
  };
  strategy_payload: any;
}

const VAULT_STRATEGIES: VaultStrategy[] = [
  {
    id: 'vault-us-dma-04',
    vault_code: 'CRUCIBLE-VAULT-04',
    name: 'Alpaca US S&P 500 & Nasdaq 100 DMA Alpha',
    subtitle: 'Direct Market Access Dynamic Momentum on SPY & QQQ with FINRA Shield',
    asset_class: 'US_EQUITY',
    asset_badge: 'US Equities (NYSE / NASDAQ)',
    flag: '🇺🇸',
    structure_type: 'Dual Moving Average Momentum',
    market_exposure: 'US Equities (SPY / QQQ / MegaCaps)',
    risk_profile: 'SYSTEMATIC',
    execution_profile: 'Alpaca Markets (US DMA)',
    trading_hours: '09:30 – 16:00 EST (RTH)',
    rebalance_frequency: 'Continuous Intraday (15m Candles)',
    supported_brokers: ['Alpaca Markets'],
    summary: 'Direct Market Access execution engine trading S&P 500 (SPY) and Invesco QQQ trend breakouts. Leverages Alpaca Markets native bracket orders with automatic FINRA Rule 4210 day-trade rate limiting and sub-100ms REST order dispatch.',
    rules_overview: {
      entry: 'Enter long on 15m candle close above 20 EMA when Volume > 1.8x 20-bar SMA during US regular market hours.',
      exit: 'ATR-based trailing 1.8% profit target or automated 15:55 EST regular market session square-off.',
      risk_collar: 'FINRA $25,000 PDT circuit breaker limiter; max 3 intraday day-trades per 5 rolling business days.',
    },
    strategy_payload: {
      id: 'vault-us-dma-04',
      strategy_name: 'Alpaca US S&P 500 DMA Alpha',
      symbol: 'SPY',
      timeframe: '15m',
      asset_class: 'US_EQUITY',
      type: 'DUAL_MOMENTUM',
    },
  },
  {
    id: 'vault-marp-01',
    vault_code: 'CRUCIBLE-VAULT-01',
    name: 'Multi-Asset Institutional Risk Parity',
    subtitle: 'Dynamic Volatility-Inverse Allocation across Nifty 50, Gold & Cash',
    asset_class: 'EQUITY_FO',
    asset_badge: 'Multi-Asset / Equities',
    flag: '🇮🇳',
    structure_type: 'Inverse Volatility Parity',
    market_exposure: 'Equities, Gold & Liquid Cash',
    risk_profile: 'HEDGED',
    execution_profile: 'Monthly Rebalance (Zerodha / Dhan)',
    trading_hours: '09:15 – 15:30 IST',
    rebalance_frequency: 'Monthly (1st Trading Day)',
    supported_brokers: ['Dhan', 'Zerodha'],
    summary: 'Employs Ledoit-Wolf covariance shrinkage and inverse-volatility parity to dynamically reweight capital between equity index momentum, physical gold reserves, and liquid overnight cash buffers. Hard cash-protection buffers activate systematically when India VIX crosses 22.',
    rules_overview: {
      entry: 'Inverse 30-day realized volatility weighting across Nifty 50 and Gold BeES.',
      exit: 'Systematic monthly rebalance or VIX circuit-breaker threshold.',
      risk_collar: 'Max 10% cash buffer drawdown limit; zero overnight derivative leverage.',
    },
    strategy_payload: {
      id: 'vault-marp-01',
      strategy_name: 'Multi-Asset Institutional Risk Parity',
      symbol: 'NSE:NIFTY50',
      timeframe: '1D',
      asset_class: 'EQUITIES',
      type: 'RISK_PARITY',
    },
  },
  {
    id: 'vault-dnvh-02',
    vault_code: 'CRUCIBLE-VAULT-02',
    name: 'NIFTY Delta-Neutral Volatility Harvester',
    subtitle: 'Gamma-Scalped 15-Delta Options Income with Dynamic Delta Hedging',
    asset_class: 'EQUITY_FO',
    asset_badge: 'Index Derivatives F&O',
    flag: '🇮🇳',
    structure_type: 'Variance Risk Premium Spread',
    market_exposure: 'Delta-Neutral Hedged (±0.25 Beta)',
    risk_profile: 'HEDGED',
    execution_profile: 'Intraday Gamma Hedging (09:20–15:15 IST)',
    trading_hours: '09:20 – 15:15 IST (Mon–Fri)',
    rebalance_frequency: 'Continuous Intraday (1m Delta Ticks)',
    supported_brokers: ['Dhan', 'Zerodha'],
    summary: 'Captures index implied-vs-realized volatility spread by selling 15-Delta wings with automated OTM protective hedges. Continuous tick monitors trigger automated delta hedging futures whenever portfolio net delta drifts beyond ±0.30.',
    rules_overview: {
      entry: 'Sell 15-Delta Call & Put on Nifty Index; Buy 5-Delta out-of-the-money wings.',
      exit: 'Target 50% theta capture or mandatory 15:15 IST intraday square-off.',
      risk_collar: 'Automated position freeze if intraday loss exceeds 1.5% of allocated margin.',
    },
    strategy_payload: {
      id: 'vault-dnvh-02',
      strategy_name: 'NIFTY Delta-Neutral Volatility Harvester',
      symbol: 'NSE:NIFTY-OPT',
      timeframe: '5m',
      asset_class: 'OPTIONS',
      type: 'DELTA_NEUTRAL',
    },
  },
  {
    id: 'vault-crude-03',
    vault_code: 'CRUCIBLE-VAULT-03',
    name: 'MCX Crude Oil US EIA Inventory Straddle',
    subtitle: 'High-Velocity Commodity Volatility Breakout (Wednesday Evening Session)',
    asset_class: 'COMMODITY',
    asset_badge: 'MCX Commodities',
    flag: '🛢️',
    structure_type: 'Macro Event-Driven Breakout',
    market_exposure: 'Commodity Volatility Expansion',
    risk_profile: 'SYSTEMATIC',
    execution_profile: 'Evening MCX Session (19:45–23:25 IST)',
    trading_hours: '19:45 – 23:25 IST (Evening Session)',
    rebalance_frequency: 'Event-Driven (US EIA Weekly Releases)',
    supported_brokers: ['Dhan', 'Zerodha'],
    summary: 'Operates strictly during the MCX evening commodity session aligned with US Energy Information Administration (EIA) petroleum status announcements. Triggers algorithmic volume-weighted breakout orders when momentum exceeds volatility thresholds.',
    rules_overview: {
      entry: 'Arms at 20:00 IST. Enters 5-min range breakout if tick volume > 2.2x 20-bar average.',
      exit: 'ATR-based trailing profit target or mandatory 23:25 IST session close.',
      risk_collar: 'Hard 1.8 ATR stop loss; max 2 active mini/mega contracts per account.',
    },
    strategy_payload: {
      id: 'vault-crude-03',
      strategy_name: 'MCX Crude Oil US EIA Inventory Straddle',
      symbol: 'MCX:CRUDEOIL',
      timeframe: '5m',
      asset_class: 'COMMODITIES',
      type: 'EVENT_BREAKOUT',
    },
  },
];

export default function InstitutionalVaultsPage() {
  const { marketRegime } = useApp();
  const [filter, setFilter] = useState<'ALL' | 'US_EQUITY' | 'EQUITY_FO' | 'COMMODITY'>('ALL');
  const [selectedVaultForDeploy, setSelectedVaultForDeploy] = useState<VaultStrategy | null>(null);
  const [inspectingVaultId, setInspectingVaultId] = useState<string | null>(null);
  const [isManualOpen, setIsManualOpen] = useState(false);

  // Set default view based on detected IP regime if on ALL
  React.useEffect(() => {
    if (marketRegime === 'US') {
      setFilter('US_EQUITY');
    }
  }, [marketRegime]);

  const filteredVaults = filter === 'ALL'
    ? VAULT_STRATEGIES
    : VAULT_STRATEGIES.filter(v => v.asset_class === filter);

  return (
    <div className="max-w-7xl mx-auto p-3.5 sm:p-6 space-y-4 font-sans select-none">
      {/* ── Sleek Institutional Header Command Strip ── */}
      <div className="p-2.5 sm:p-3 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="p-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-sky-500 shrink-0">
            <Landmark className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold text-[var(--qp-text)] tracking-tight font-sans">
                Institutional Vaults
              </h1>
              <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20 font-semibold">
                White-Box Alpha
              </span>
              <span className="text-[10px] font-sans px-1.5 py-0.5 rounded bg-[var(--qp-bg-secondary)] text-[var(--qp-text-dim)] border border-[var(--qp-border)]">
                {filteredVaults.length} Models
              </span>
            </div>
          </div>
        </div>

        {/* Middle mini metrics */}
        <div className="hidden xl:flex items-center gap-3 font-sans text-[11px] text-[var(--qp-text-muted)] border-x border-[var(--qp-border)] px-3">
          <span>Model Logic: <strong className="text-sky-500">100% White-Box</strong></span>
          <span className="text-[var(--qp-border)]">|</span>
          <span>Capital Custody: <strong className="text-emerald-500">Zero (BYOB)</strong></span>
          <span className="text-[var(--qp-border)]">|</span>
          <span>Broker REST RTT: <strong className="text-amber-500">~35–120ms</strong></span>
        </div>

        {/* Right Actions & Market Regime Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsManualOpen(true)}
            className="flex items-center p-1.5 rounded-xl bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
            title="Open User Manual & Docs"
            aria-label="User Manual"
          >
            <BookOpen className="w-3.5 h-3.5 text-sky-500" />
          </button>
        </div>
      </div>

      {/* ── Transparent Educational & Non-Advisory Archetypes Banner ── */}
      <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-[var(--qp-text)] space-y-1">
        <div className="flex items-center gap-2 font-semibold text-amber-600 dark:text-amber-400">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>Quantitative Archetypes &amp; Educational Models — Non-Advisory Notice</span>
        </div>
        <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed">
          The algorithmic frameworks presented below (Cash &amp; Carry Basis Arbitrage, Variance Risk Premium, Volatility Parity, Dual Moving Average) are mathematical archetypes based on published quantitative finance literature. <strong>They do NOT guarantee profit, and historical metrics are illustrative of mathematical characteristics rather than guaranteed returns.</strong> No advisory services are provided. Users must backtest each strategy on their own parameters and historical data in the Studio before connecting to their personal broker API.
        </p>
      </div>

      {/* ── Slim Segmented Navigation Strip (Unified Minimalist Tabs across Strategies Workspace) ── */}
      <div className="flex items-center gap-1 border-b border-[var(--qp-border)] pb-2 overflow-x-auto text-xs font-semibold">
        <Link
          href="/strategies"
          className="px-3 py-1 rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition flex items-center gap-1.5 shrink-0"
        >
          <Layers className="w-3 h-3 text-sky-500" />
          <span>My Strategies</span>
        </Link>
        <Link
          href="/strategies/vaults"
          className="px-3 py-1 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] shadow-xs flex items-center gap-1.5 shrink-0"
        >
          <Landmark className="w-3 h-3 text-sky-500" />
          <span>Institutional Vaults</span>
        </Link>
        <Link
          href="/builder"
          className="px-3 py-1 rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition flex items-center gap-1.5 shrink-0"
        >
          <FurnaceIcon className="w-3 h-3" />
          <span>Furnace AI Studio</span>
        </Link>
        <Link
          href="/templates"
          className="px-3 py-1 rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition flex items-center gap-1.5 shrink-0"
        >
          <FileText className="w-3 h-3" />
          <span>129 Templates</span>
        </Link>
        <Link
          href="/quant-desk/marketplace"
          className="px-3 py-1 rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition flex items-center gap-1.5 shrink-0"
        >
          <Store className="w-3 h-3" />
          <span>RA Marketplace</span>
        </Link>
      </div>

      {/* ── Segmented Category Tabs with Flags ── */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[var(--qp-border)]">
        <button
          onClick={() => setFilter('ALL')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
            filter === 'ALL'
              ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] shadow-xs font-semibold'
              : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border border-transparent'
          }`}
        >
          🌍 All Vaults ({VAULT_STRATEGIES.length})
        </button>
        <button
          onClick={() => setFilter('US_EQUITY')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
            filter === 'US_EQUITY'
              ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] shadow-xs font-semibold'
              : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border border-transparent'
          }`}
        >
          <span>🇺🇸</span>
          <span>US Markets (NYSE / NASDAQ)</span>
        </button>
        <button
          onClick={() => setFilter('EQUITY_FO')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
            filter === 'EQUITY_FO'
              ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] shadow-xs font-semibold'
              : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border border-transparent'
          }`}
        >
          <span>🇮🇳</span>
          <span>India (NSE / BSE F&amp;O)</span>
        </button>
        <button
          onClick={() => setFilter('COMMODITY')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
            filter === 'COMMODITY'
              ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] shadow-xs font-semibold'
              : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border border-transparent'
          }`}
        >
          <span>🛢️</span>
          <span>MCX Commodities</span>
        </button>
      </div>

      {/* Vault Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filteredVaults.map((vault) => {
          const isInspecting = inspectingVaultId === vault.id;

          return (
            <div
              key={vault.id}
              className="rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-5 space-y-4 hover:border-[var(--qp-border-focus)] transition-all shadow-xs flex flex-col justify-between"
            >
              {/* Card Header */}
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-[var(--qp-bg-secondary)] text-[var(--qp-text)] border border-[var(--qp-border)] font-bold">
                        {vault.vault_code}
                      </span>
                      <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20 flex items-center gap-1">
                        <span>{vault.flag}</span>
                        <span>{vault.asset_badge}</span>
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-[var(--qp-text)] leading-snug">
                      {vault.name}
                    </h3>
                    <p className="text-xs text-[var(--qp-text-muted)] mt-0.5">
                      {vault.subtitle}
                    </p>
                  </div>

                  <div className="text-right shrink-0 bg-sky-500/10 border border-sky-500/20 px-3 py-1.5 rounded-xl">
                    <span className="text-[10px] text-sky-500 font-sans block">Exposure</span>
                    <span className="text-xs font-bold text-sky-600 dark:text-sky-400 font-sans">
                      {vault.market_exposure.replace('_', ' ')}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                  {vault.summary}
                </p>
              </div>

              {/* Archetype Quantitative Characteristics Ribbon */}
              <div className="grid grid-cols-3 gap-2 bg-[var(--qp-nav-bg)] p-3 rounded-xl border border-[var(--qp-border)] text-center">
                <div>
                  <span className="text-[10px] text-[var(--qp-text-muted)] block">Structure Type</span>
                  <span className="text-xs font-bold text-[var(--qp-text)] font-sans truncate block" title={vault.structure_type}>
                    {vault.structure_type}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--qp-text-muted)] block">Risk Profile</span>
                  <span className={`text-xs font-bold font-sans ${
                    vault.risk_profile === 'ARBITRAGE' ? 'text-emerald-500' :
                    vault.risk_profile === 'HEDGED' ? 'text-sky-500' : 'text-amber-500'
                  }`}>
                    {vault.risk_profile}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--qp-text-muted)] block">Rebalance</span>
                  <span className="text-xs font-bold text-[var(--qp-text-muted)] font-sans truncate block" title={vault.rebalance_frequency}>
                    {vault.rebalance_frequency}
                  </span>
                </div>
              </div>

              {/* White-Box Collapsible Rules */}
              {isInspecting && (
                <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2 text-xs">
                  <div className="flex items-center gap-1.5 text-[var(--qp-text)] font-semibold mb-1">
                    <ShieldCheck className="w-4 h-4 text-sky-500" />
                    <span>White-Box Mathematical Rules Specification</span>
                  </div>
                  <div className="space-y-1.5 text-[11px] font-sans text-[var(--qp-text-muted)]">
                    <div>
                      <span className="text-emerald-500 font-bold">ENTRY: </span>
                      {vault.rules_overview.entry}
                    </div>
                    <div>
                      <span className="text-sky-500 font-bold">EXIT: </span>
                      {vault.rules_overview.exit}
                    </div>
                    <div>
                      <span className="text-amber-500 font-bold">RISK COLLAR: </span>
                      {vault.rules_overview.risk_collar}
                    </div>
                  </div>
                  <div className="pt-2 border-t border-[var(--qp-border)] flex items-center justify-between text-[10px] text-[var(--qp-text-muted)]">
                    <span>Execution Venue: {vault.execution_profile}</span>
                    <span>Hours: {vault.trading_hours}</span>
                  </div>
                </div>
              )}

              {/* Footer Actions */}
              <div className="pt-3 border-t border-[var(--qp-border)] flex items-center justify-between gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => setInspectingVaultId(isInspecting ? null : vault.id)}
                  className="text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] font-medium flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Sliders className="w-3.5 h-3.5 text-sky-500" />
                  {isInspecting ? 'Hide Formula' : 'Inspect Math Rules'}
                </button>

                <div className="flex items-center gap-2">
                  <Link
                    href={`/builder?symbol=${encodeURIComponent(vault.strategy_payload.symbol)}&name=${encodeURIComponent(vault.strategy_payload.strategy_name)}`}
                    className="px-3 py-1.5 rounded-xl bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-semibold transition-all shadow-xs flex items-center gap-1.5"
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                    Backtest in Studio &rarr;
                  </Link>
                  <button
                    type="button"
                    onClick={() => setSelectedVaultForDeploy(vault)}
                    className="px-3.5 py-1.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    1-Click Deploy (BYOB)
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* SEBI Compliance Banner */}
      <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[var(--qp-text-muted)]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>
            <strong>100% BYOB Non-Custodial Architecture:</strong> Orders route through your authenticated broker API. Public internet broker REST round-trip latency ranges between 35ms–120ms. Zero capital custody, deterministic transparent logic, and manual one-click emergency kill-switch.
          </span>
        </div>
        <Link
          href="/compliance"
          className="text-sky-500 hover:underline shrink-0 font-medium"
        >
          View SEBI Audit Records &rarr;
        </Link>
      </div>

      {/* Broker Deployment Modal */}
      {selectedVaultForDeploy && (
        <DeployBrokerModal
          isOpen={!!selectedVaultForDeploy}
          onClose={() => setSelectedVaultForDeploy(null)}
          strategyData={selectedVaultForDeploy.strategy_payload}
        />
      )}

      {/* User Manual Modal */}
      <UserManualModal
        isOpen={isManualOpen}
        onClose={() => setIsManualOpen(false)}
        initialSection="vaults"
      />
    </div>
  );
}
