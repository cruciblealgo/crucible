"use client";

import React, { useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  TrendingUp,
  Layers,
  Zap,
  SlidersHorizontal,
  ShieldCheck,
  CheckCircle2,
  Lock,
  Activity,
} from "lucide-react";
import Link from "next/link";
import { ArrowReveal } from "@/components/landing/ArrowReveal";
import {
  DhanLogo,
  ZerodhaLogo,
  AlpacaLogo,
} from "@/components/landing/BrokerIntegrationRibbon";
import { triggerHaptic } from "@/lib/haptics";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";

interface FeatureTab {
  id: "backtest" | "risk" | "allocation" | "screener" | "brokers";
  label: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  subtitle: string;
  ctaText: string;
  ctaHref: string;
}

const FEATURE_TABS: FeatureTab[] = [
  {
    id: "backtest",
    label: "Backtest Engine",
    icon: TrendingUp,
    title: "Deterministic Historical Backtesting",
    subtitle: "Validate rules on historical bars with statutory brokerage, STT, exchange fees, and slippage applied before risking real capital.",
    ctaText: "Explore Backtest",
    ctaHref: "/builder",
  },
  {
    id: "risk",
    label: "Risk Sentinel",
    icon: Layers,
    title: "Position Sizing & Capital Safeguards",
    subtitle: "Automate hard stop-loss limits, trailing profit brackets, and daily drawdown circuit breakers.",
    ctaText: "Configure Risk Controls",
    ctaHref: "/deployments",
  },
  {
    id: "allocation",
    label: "Systematic Allocation",
    icon: Zap,
    title: "Portfolio Rebalancing & Multi-Asset Allocation",
    subtitle: "Rule-based target weight rebalancing, momentum rotation, and trend shields across equities and ETFs.",
    ctaText: "Explore Allocation Blueprints",
    ctaHref: "/builder",
  },
  {
    id: "screener",
    label: "Market Screener",
    badge: "LIVE",
    icon: SlidersHorizontal,
    title: "Multi-Asset Momentum Screener",
    subtitle: "Scan 500+ cash equities and ETFs in milliseconds for institutional volume expansion, RSI dips, and volatility breakouts.",
    ctaText: "Launch Live Screener",
    ctaHref: "/quant-desk/intel",
  },
  {
    id: "brokers",
    label: "Broker Bridges",
    icon: ShieldCheck,
    title: "Direct DMA Multi-Broker Routing",
    subtitle: "Low-latency REST & WebSocket order bridges for Zerodha, Dhan, and Alpaca.",
    ctaText: "View Supported Brokers",
    ctaHref: "/brokers",
  },
];

const LIGHT_WORKBENCH_STYLE = {
  '--qp-bg': '#ffffff',
  '--qp-bg-secondary': '#f8fafc',
  '--qp-surface': '#ffffff',
  '--qp-surface-hover': '#f1f5f9',
  '--qp-border': '#e2e8f0',
  '--qp-border-hover': '#cbd5e1',
  '--qp-text': '#0f172a',
  '--qp-text-muted': '#475569',
  '--qp-text-dim': '#64748b',
} as React.CSSProperties;

export function PlatformFeaturesShowcase() {
  const [activeTabId, setActiveTabId] = useState<FeatureTab["id"]>("backtest");
  const [backtestCostView, setBacktestCostView] = useState<"net" | "gross">("net");
  const [screenerFilter, setScreenerFilter] = useState<"volume" | "rsi" | "momentum">("volume");
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const currentTab = FEATURE_TABS.find((t) => t.id === activeTabId) || FEATURE_TABS[0];

  const handleSelectTab = (id: FeatureTab["id"]) => {
    triggerHaptic("selection");
    setActiveTabId(id);
  };

  return (
    <section className="py-12 sm:py-16 px-4 sm:px-6 max-w-7xl mx-auto z-10 relative scroll-mt-20" id="platform-suite">
      {/* ── Section Header (inherits Obsidian dark canvas text cleanly) ── */}
      <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-12">
        <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-[var(--qp-text)]">
          Complete Execution &amp; Analytics Suite
        </h2>
        <p className="mt-3 text-base text-[var(--qp-text-muted)] leading-relaxed max-w-2xl mx-auto">
          Research historical behavior, configure portfolio risk guardrails, rebalance weights, and route orders across Indian &amp; US equities.
        </p>
      </div>

      {/* ── Clean Flat White Contrast Console floating on Flat Black Section ── */}
      <div
        style={LIGHT_WORKBENCH_STYLE}
        className="w-full relative overflow-hidden rounded-2xl border border-white/15 bg-[var(--qp-surface)] text-[var(--qp-text)] font-sans shadow-xl"
      >
          {/* ── 1. Top Feature Tabs ── */}
          <div className="border-b border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] p-2 flex items-center justify-between gap-2">
            <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar [touch-action:pan-x] px-0.5 sm:grid sm:grid-cols-5 sm:gap-1.5">
              {FEATURE_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTabId === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[tab.id] = el;
                    }}
                    type="button"
                    onClick={() => handleSelectTab(tab.id)}
                    className={`relative shrink-0 sm:shrink sm:w-full py-2.5 px-3 sm:px-2 rounded-xl text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer text-center select-none whitespace-nowrap ${
                      isActive
                        ? "text-[var(--qp-text)] font-semibold"
                        : "text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]"
                    }`}
                  >
                    {isActive && (
                      <motion.div
                        layoutId="activeFeatureSuitePill"
                        className="absolute inset-0 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs"
                        transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-1.5">
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-[var(--qp-text)]" : "text-[var(--qp-text-dim)]"}`} />
                      <span className="text-xs font-medium">{tab.label}</span>
                      {tab.badge && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-[var(--qp-text)] text-[var(--qp-surface)] font-bold tracking-wider">
                          {tab.badge}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ── 2. Feature Stage Content ── */}
          <div className="p-5 sm:p-8 min-h-[380px] flex flex-col justify-between bg-[var(--qp-surface)]">
            <div className="mb-5 sm:mb-6">
              <h3 className="text-xl sm:text-2xl font-bold text-[var(--qp-text)] tracking-tight">
                {currentTab.title}
              </h3>
              <p className="mt-1.5 text-xs sm:text-sm text-[var(--qp-text-muted)] max-w-2xl leading-relaxed">
                {currentTab.subtitle}
              </p>
            </div>

            <div className="flex-1 flex flex-col justify-center">
              <AnimatePresence mode="wait">
                {/* TAB 1: DETERMINISTIC BACKTEST */}
                {activeTabId === "backtest" && (
                  <motion.div
                    key="backtest"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                    className="space-y-4 tabular-nums"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-[var(--qp-text-muted)] font-medium">
                        Illustrative NSE Cash-Equity Sample (RELIANCE · Daily Swing · 48 Trades)
                      </span>
                      <div
                        role="group"
                        aria-label="Toggle statutory costs"
                        className="inline-flex p-0.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]"
                      >
                        <button
                          type="button"
                          aria-pressed={backtestCostView === "gross"}
                          onClick={() => {
                            triggerHaptic("selection");
                            setBacktestCostView("gross");
                          }}
                          className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                            backtestCostView === "gross"
                              ? "bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold border border-[var(--qp-border)]"
                              : "text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent"
                          }`}
                        >
                          Before Costs
                        </button>
                        <button
                          type="button"
                          aria-pressed={backtestCostView === "net"}
                          onClick={() => {
                            triggerHaptic("selection");
                            setBacktestCostView("net");
                          }}
                          className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                            backtestCostView === "net"
                              ? "bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold border border-[var(--qp-border)]"
                              : "text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent"
                          }`}
                        >
                          After Statutory Costs
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="p-3.5 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)]">
                        <span className="text-[10px] text-[var(--qp-text-dim)] uppercase font-semibold tracking-wider block">
                          {backtestCostView === "net" ? "Net Return (12M)" : "Gross Return (12M)"}
                        </span>
                        <span className="text-lg sm:text-xl font-bold text-[var(--qp-text)] mt-1 block">
                          <AnimatedNumber
                            value={backtestCostView === "net" ? 16.4 : 21.8}
                            prefix="+"
                            suffix="%"
                            format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                          />
                        </span>
                        <span className="text-[11px] text-[var(--qp-text-muted)]">Illustrative Sample</span>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)]">
                        <span className="text-[10px] text-[var(--qp-text-dim)] uppercase font-semibold tracking-wider block">Win Rate</span>
                        <span className="text-lg sm:text-xl font-bold text-[var(--qp-text)] mt-1 block">
                          <AnimatedNumber
                            value={backtestCostView === "net" ? 47.2 : 48.6}
                            suffix="%"
                            format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                          />
                        </span>
                        <span className="text-[11px] text-[var(--qp-text-muted)]">142 Modeled Fills</span>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)]">
                        <span className="text-[10px] text-[var(--qp-text-dim)] uppercase font-semibold tracking-wider block">Max Drawdown</span>
                        <span className="text-lg sm:text-xl font-bold text-[var(--qp-text)] mt-1 block">
                          <AnimatedNumber
                            value={backtestCostView === "net" ? -6.8 : -5.9}
                            suffix="%"
                            format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                          />
                        </span>
                        <span className="text-[11px] text-[var(--qp-text-muted)]">Next-Bar Open Entry</span>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)]">
                        <span className="text-[10px] text-[var(--qp-text-dim)] uppercase font-semibold tracking-wider block">Statutory Costs</span>
                        <span className="text-lg sm:text-xl font-bold text-[var(--qp-text)] mt-1 block">
                          <AnimatedNumber
                            value={backtestCostView === "net" ? 14820 : 0}
                            prefix={backtestCostView === "net" ? "-₹" : "₹"}
                            format={{ maximumFractionDigits: 0 }}
                          />
                        </span>
                        <span className="text-[11px] text-[var(--qp-text-muted)]">STT · GST · Brokerage</span>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)]">
                      <div className="flex items-center justify-between text-xs mb-2">
                        <span className="text-[var(--qp-text)] font-semibold flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-[var(--qp-text)]" />
                          <span>
                            Modeled Equity Curve ({backtestCostView === "net" ? "Net After Costs" : "Gross Before Costs"})
                          </span>
                        </span>
                        <span className="text-[var(--qp-text-dim)] text-[11px]">
                          Historical research only · not live returns
                        </span>
                      </div>
                      <div className="h-20 w-full flex items-end">
                        <svg viewBox="0 0 480 80" className="w-full h-full overflow-visible">
                          <path
                            d={
                              backtestCostView === "net"
                                ? "M0,70 L40,65 L80,67 L120,58 L160,60 L200,50 L240,46 L280,49 L320,38 L360,33 L400,36 L440,25 L480,18"
                                : "M0,70 L40,67 L80,70 L120,63 L160,66 L200,57 L240,54 L280,58 L320,48 L360,44 L400,48 L440,39 L480,32"
                            }
                            fill="none"
                            stroke="var(--qp-border-hover)"
                            strokeWidth="1.5"
                            strokeDasharray="4 4"
                          />
                          <path
                            d={
                              backtestCostView === "net"
                                ? "M0,70 L40,67 L80,70 L120,63 L160,66 L200,57 L240,54 L280,58 L320,48 L360,44 L400,48 L440,39 L480,32"
                                : "M0,70 L40,65 L80,67 L120,58 L160,60 L200,50 L240,46 L280,49 L320,38 L360,33 L400,36 L440,25 L480,18"
                            }
                            fill="none"
                            stroke="var(--qp-text)"
                            strokeWidth="2"
                          />
                        </svg>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[var(--qp-text-dim)] pt-2 mt-1 border-t border-[var(--qp-border)]">
                        <span>Q1</span>
                        <span>Q2</span>
                        <span>Q3</span>
                        <span>Q4 (CNC Delivery · Year-End)</span>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* TAB 2: RISK DESK */}
                {activeTabId === "risk" && (
                  <motion.div
                    key="risk"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                    className="space-y-4 tabular-nums"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="p-4 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)]">
                        <span className="text-[10px] text-[var(--qp-text-dim)] uppercase font-semibold tracking-wider block">HARD STOP CONTROLS</span>
                        <span className="text-base font-bold text-[var(--qp-text)] mt-1 block">Fixed 1.0%</span>
                        <span className="text-xs text-[var(--qp-text-muted)]">Per-Trade Server-Side Guard</span>
                      </div>
                      <div className="p-4 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)]">
                        <span className="text-[10px] text-[var(--qp-text-dim)] uppercase font-semibold tracking-wider block">POSITION SIZING ENGINE</span>
                        <span className="text-base font-bold text-[var(--qp-text)] mt-1 block">Dynamic Volatility</span>
                        <span className="text-xs text-[var(--qp-text-muted)]">Capital-Weighted ATR Sizing</span>
                      </div>
                      <div className="p-4 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)]">
                        <span className="text-[10px] text-[var(--qp-text-dim)] uppercase font-semibold tracking-wider block">DAILY CIRCUIT BREAKER</span>
                        <span className="text-base font-bold text-[var(--qp-text)] mt-1 block">-2.0% Max Drawdown</span>
                        <span className="text-xs text-[var(--qp-text-muted)]">Instant Master Kill-Switch</span>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[var(--qp-text)]">NSE Cash Equities &amp; ETFs Exposure</span>
                        <span className="text-[var(--qp-text-muted)] font-semibold">50% Allocated</span>
                      </div>
                      <div className="w-full bg-[var(--qp-bg-secondary)] h-2 rounded-full overflow-hidden">
                        <div className="bg-[var(--qp-text)] h-full w-1/2" />
                      </div>
                      <div className="flex items-center justify-between text-xs text-[var(--qp-text-muted)] pt-1">
                        <span>US Equities &amp; ETFs: 30%</span>
                        <span>Cash / Liquid Reserve: 20%</span>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* TAB 3: SYSTEMATIC ALLOCATION */}
                {activeTabId === "allocation" && (
                  <motion.div
                    key="allocation"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                    className="space-y-3.5 text-xs tabular-nums"
                  >
                    <div className="grid grid-cols-3 gap-2.5 text-center">
                      <div className="p-3 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)]">
                        <span className="text-[10px] text-[var(--qp-text-dim)] uppercase font-semibold tracking-wider block">REBALANCE CADENCE</span>
                        <span className="font-bold text-[var(--qp-text)] text-sm mt-0.5 block">Quarterly / Monthly</span>
                      </div>
                      <div className="p-3 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)]">
                        <span className="text-[10px] text-[var(--qp-text-dim)] uppercase font-semibold tracking-wider block">DRIFT THRESHOLD</span>
                        <span className="font-bold text-[var(--qp-text)] text-sm mt-0.5 block">5.0% Corridor</span>
                      </div>
                      <div className="p-3 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)]">
                        <span className="text-[10px] text-[var(--qp-text-dim)] uppercase font-semibold tracking-wider block">EXECUTION MODE</span>
                        <span className="font-bold text-[var(--qp-text)] text-sm mt-0.5 block">Direct Demat Basket</span>
                      </div>
                    </div>

                    <div className="border border-[var(--qp-border)] rounded-xl overflow-hidden bg-[var(--qp-surface-hover)] text-xs">
                      <div className="grid grid-cols-3 p-3 border-b border-[var(--qp-border)] font-semibold text-[var(--qp-text-muted)] text-center text-[11px]">
                        <span>ASSET SLICE</span>
                        <span>TARGET WEIGHT</span>
                        <span>DRIFT STATUS</span>
                      </div>
                      {[
                        { asset: "Index Core (NIFTYBEES / SPY)", weight: "60.0%", drift: "+1.2% (In Corridor)" },
                        { asset: "Gold & Sovereign Hedge (GOLDBEES)", weight: "25.0%", drift: "-1.4% (In Corridor)" },
                        { asset: "Cash & Liquid Reserve (LIQUIDBEES)", weight: "15.0%", drift: "+0.2% (In Corridor)" },
                      ].map((row) => (
                        <div
                          key={row.asset}
                          className="grid grid-cols-3 p-3 text-center text-[var(--qp-text-muted)] border-b last:border-b-0 border-[var(--qp-border)]"
                        >
                          <span className="text-[var(--qp-text)] font-medium">{row.asset}</span>
                          <span className="font-bold text-[var(--qp-text)]">{row.weight}</span>
                          <span className="text-[var(--qp-text-muted)]">{row.drift}</span>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}

                {/* TAB 4: MARKET SCREENER */}
                {activeTabId === "screener" && (
                  <motion.div
                    key="screener"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                    className="space-y-3.5 tabular-nums"
                  >
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      {[
                        { id: "volume" as const, label: "Volume Expansion (>1.5x)" },
                        { id: "rsi" as const, label: "RSI Pullback (<40)" },
                        { id: "momentum" as const, label: "20-Day High Breakout" },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setScreenerFilter(f.id)}
                          className={`px-3 py-1.5 rounded-lg transition cursor-pointer text-xs font-medium ${
                            screenerFilter === f.id
                              ? "bg-[var(--qp-text)] text-[var(--qp-surface)] font-semibold"
                              : "bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-2">
                      {[
                        { sym: "TATASTEEL", chg: "+3.4%", signal: "Volume Surge (3.8x)" },
                        { sym: "RELIANCE", chg: "+1.2%", signal: "20 EMA Pullback" },
                        { sym: "HDFCBANK", chg: "+0.8%", signal: "Trend Support Bounce" },
                      ].map((stock) => (
                        <div
                          key={stock.sym}
                          className="p-3.5 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] flex items-center justify-between text-xs"
                        >
                          <div className="flex items-center gap-3">
                            <span className="font-bold text-[var(--qp-text)]">{stock.sym}</span>
                            <span className="text-[var(--qp-text-muted)] font-semibold">{stock.chg}</span>
                          </div>
                          <span className="text-xs text-[var(--qp-text-muted)]">{stock.signal}</span>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}

                {/* TAB 5: BROKER BRIDGES */}
                {activeTabId === "brokers" && (
                  <motion.div
                    key="brokers"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                    className="space-y-3.5 tabular-nums"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {[
                        { name: "Zerodha", tag: "KiteConnect v3", logo: <ZerodhaLogo className="w-5 h-5" /> },
                        { name: "Dhan", tag: "DhanHQ API", logo: <DhanLogo className="w-5 h-5" /> },
                        { name: "Alpaca", tag: "US BYOK API", logo: <AlpacaLogo className="w-5 h-5" /> },
                      ].map((b) => (
                        <div
                          key={b.name}
                          className="p-3.5 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] flex flex-col justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2">
                            {b.logo}
                            <span className="text-xs font-bold text-[var(--qp-text)] truncate">{b.name}</span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] pt-2 border-t border-[var(--qp-border)]">
                            <span className="text-[var(--qp-text-dim)] truncate">{b.tag}</span>
                            <span className="text-[var(--qp-text)] font-semibold shrink-0">Active</span>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="p-3.5 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] flex items-center justify-between text-xs text-[var(--qp-text-muted)]">
                      <span className="flex items-center gap-2">
                        <Lock className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                        <span>Non-Custodial Architecture: Direct User-Authorized Order Signing</span>
                      </span>
                      <span className="hidden sm:inline font-bold text-[var(--qp-text)]">AES-256 GCM</span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* ── 3. Bottom CTA Link ── */}
            <div className="pt-4 border-t border-[var(--qp-border)] mt-5 flex items-center justify-between gap-3 flex-wrap">
              <span className="text-xs text-[var(--qp-text-dim)]">
                Self-Directed Quantitative Software Engine
              </span>
              <Link
                href={currentTab.ctaHref}
                className="group inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] text-xs font-semibold cursor-pointer active:scale-[0.97] transition-all"
              >
                <span>{currentTab.ctaText}</span>
                <ArrowReveal className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
      </div>
    </section>
  );
}
export default PlatformFeaturesShowcase;
