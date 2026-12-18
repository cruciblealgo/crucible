"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Terminal,
  Cpu,
  Layers,
  ShieldCheck,
  CheckCircle2,
  Copy,
  Check,
  ExternalLink,
  ChevronRight,
  Sparkles,
  Zap,
  TrendingUp,
  FileCode,
  BookOpen,
  Lock,
  ArrowRight,
  Activity,
  Server,
  Code2
} from "lucide-react";
import { CrucibleLogo } from "@/components/brand/CrucibleLogo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { LEGAL_ENTITY } from "@/config/legalConfig";

interface NavSection {
  id: string;
  title: string;
  badge?: string;
}

const SECTIONS: NavSection[] = [
  { id: "overview", title: "Platform Architecture Overview" },
  { id: "nlp-compiler", title: "1. NLP Strategy Compiler", badge: "Core Engine" },
  { id: "broker-hooks", title: "2. Broker Execution Hooks", badge: "Low-Latency" },
  { id: "backtest-engine", title: "3. Backtest Engine & Friction Modeling", badge: "Vectorized" },
  { id: "compliance-security", title: "4. Regulatory Architecture & Zero Custody", badge: "Multi-Market" },
];

export default function DocsClientView() {
  const [activeSection, setActiveSection] = useState("overview");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-[var(--qp-bg)] text-[var(--qp-text)] font-sans selection:bg-sky-500/20 selection:text-sky-400">
      {/* Top Header */}
      <header className="sticky top-0 z-40 w-full border-b border-[var(--qp-border)] bg-[var(--qp-nav-bg)] px-4 sm:px-8 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 sm:gap-4 min-w-0 overflow-hidden">
            <Link
              href="/"
              className="p-2 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-sky-500/40 text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <CrucibleLogo href="/" size="sm" showBadge="DOCS" />
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/builder"
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-semibold text-xs hover:opacity-90 transition shadow-xs"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Launch Sandbox</span>
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main Documentation Layout */}
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
        {/* Left Sticky Sidebar */}
        <aside className="lg:col-span-3">
          <div className="sticky top-24 space-y-6">
            <div className="p-3.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
              <div className="text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)] font-bold mb-2">
                Public Architecture Guide
              </div>
              <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                Technical reference for quantitative developers, prop desks, and algorithmic traders across US &amp; Indian markets.
              </p>
            </div>

            <nav className="space-y-1">
              {SECTIONS.map((sec) => (
                <a
                  key={sec.id}
                  href={`#${sec.id}`}
                  onClick={() => setActiveSection(sec.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all ${
                    activeSection === sec.id
                      ? "bg-sky-500/10 text-sky-600 dark:text-sky-400 font-bold border border-sky-500/20"
                      : "text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]"
                  }`}
                >
                  <span className="truncate">{sec.title}</span>
                  {sec.badge && (
                    <span className="text-[9px] font-sans px-1.5 py-0.5 rounded bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-dim)] shrink-0">
                      {sec.badge}
                    </span>
                  )}
                </a>
              ))}
            </nav>

            <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800 text-xs space-y-2 font-sans text-zinc-400">
              <div className="flex items-center gap-2 text-zinc-200 font-bold">
                <ShieldCheck className="w-4 h-4 text-[var(--qp-text-muted)]" />
                <span>SEBI &amp; SEC Subordinate Tech</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                Crucible operates as an independent quantitative execution technology vendor across US (NYSE/NASDAQ) and Indian (NSE/BSE) venues. Non-custodial, non-advisory, BYOB/BYOK architecture.
              </p>
            </div>
          </div>
        </aside>

        {/* Right Main Content */}
        <main className="lg:col-span-9 min-w-0 space-y-12">
          {/* Section: Overview */}
          <section id="overview" className="space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky-500/10 border border-sky-500/20 text-sky-600 dark:text-sky-400 text-xs font-semibold">
              <Terminal className="w-3.5 h-3.5" />
              <span>Crucible Platform Architecture v2.6 · Dual-Market US &amp; India</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight font-display text-[var(--qp-text)]">
              Quantitative Architecture &amp; Multi-Market Specifications
            </h1>
            <p className="text-sm sm:text-base text-[var(--qp-text-muted)] leading-relaxed">
              Crucible provides an end-to-end quantitative infrastructure that bridges natural-language strategy formulation, deterministic AST code synthesis, multi-asset backtesting with statutory friction modeling, and multi-broker order dispatch across <strong>US Cash Equities &amp; ETFs (NYSE/NASDAQ)</strong> and <strong>Indian Cash Equities &amp; ETFs (NSE/BSE)</strong>.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4">
              <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <div className="text-sky-500 font-sans text-xs font-bold uppercase mb-1">01. NLP Compiler</div>
                <div className="text-xs text-[var(--qp-text-muted)]">
                  AST grammar parser converting plain English into deterministic Python 3.11 strategies for US &amp; Indian equities.
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <div className="text-[var(--qp-text)] font-sans text-xs font-bold uppercase mb-1">02. Broker Hooks</div>
                <div className="text-xs text-[var(--qp-text-muted)]">
                  Low-latency REST &amp; WebSocket execution bridges to Alpaca, Dhan, and Zerodha.
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <div className="text-purple-500 font-sans text-xs font-bold uppercase mb-1">03. Backtest Engine</div>
                <div className="text-xs text-[var(--qp-text-muted)]">
                  3-Year deep tick simulations with precise STT, exchange turnover, SEC Section 31, and FINRA TAF friction modeling.
                </div>
              </div>
            </div>
          </section>

          {/* Section 1: NLP Strategy Compiler */}
          <section id="nlp-compiler" className="space-y-6 pt-6 border-t border-[var(--qp-border)]">
            <div>
              <div className="text-xs font-sans uppercase tracking-wider text-sky-600 dark:text-sky-400 font-bold mb-1">
                Core Synthesis Engine
              </div>
              <h2 className="text-2xl font-bold font-display text-[var(--qp-text)]">
                1. Natural Language (NLP) Strategy Compiler
              </h2>
              <p className="text-xs sm:text-sm text-[var(--qp-text-muted)] mt-1.5 leading-relaxed">
                The NLP Strategy Compiler isolates natural-language intent recognition from deterministic code execution. It compiles conversational English rules into an Abstract Syntax Tree (AST) representing mathematical triggers, risk collars, and position sizing without LLM runtime hallucinations.
              </p>
            </div>

            <div className="p-5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-4">
              <h3 className="text-sm font-bold text-[var(--qp-text)] flex items-center gap-2">
                <Cpu className="w-4 h-4 text-sky-500" />
                <span>Compiler Pipeline &amp; Validation Stages</span>
              </h3>
              <div className="space-y-3 text-xs text-[var(--qp-text-muted)]">
                <div className="p-3 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                  <strong className="text-[var(--qp-text)]">Step 1: Tokenization &amp; Entity Extraction:</strong> Resolves ticker symbols (e.g. SPY, QQQ, AAPL, NVDA, TSLA, NIFTYBEES, GOLDBEES, RELIANCE, TCS), candle periodicity (15m, 1h, 1D, Weekly), and indicator parameters (EMA periods, RSI thresholds, ATR bands).
                </div>
                <div className="p-3 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                  <strong className="text-[var(--qp-text)]">Step 2: Rule AST Formulation:</strong> Converts trade conditions into Boolean expressions:
                  <code className="block mt-1 font-mono text-[11px] text-sky-400 bg-zinc-950 p-2 rounded">
                    trigger = (cross_above(data[&apos;close&apos;], ema(data, 20))) and (rsi(data, 14) &gt; 55)
                  </code>
                </div>
                <div className="p-3 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                  <strong className="text-[var(--qp-text)]">Step 3: Pre-Trade Risk Collar Injection:</strong> Mandates stop-loss collars (fixed %, ATR multiple, or trailing points) and maximum single-trade position limits before execution can be flagged valid.
                </div>
              </div>
            </div>

            {/* Code Sample */}
            <div className="rounded-xl bg-zinc-950 border border-zinc-800 overflow-hidden text-xs font-sans">
              <div className="p-3 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between text-zinc-400">
                <span className="flex items-center gap-2">
                  <FileCode className="w-3.5 h-3.5 text-zinc-300" />
                  <span>Synthesized Python Strategy Output (Sandboxed AST)</span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    copyToClipboard(
                      `class CrucibleStrategy(BaseStrategy):
    def __init__(self):
        self.fast_ema = 9
        self.slow_ema = 21
        self.stop_loss_pct = 0.01
        self.target_pct = 0.025

    def on_tick(self, candle, position):
        if not position.is_open:
            if candle.ema(self.fast_ema) > candle.ema(self.slow_ema):
                return Signal.BUY(sl=candle.close * (1 - self.stop_loss_pct), tp=candle.close * (1 + self.target_pct))
        return Signal.HOLD`,
                      "code-sample"
                    )
                  }
                  className="flex items-center gap-1 text-[11px] hover:text-white transition"
                >
                  {copiedKey === "code-sample" ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey === "code-sample" ? "Copied" : "Copy"}</span>
                </button>
              </div>
              <pre className="p-4 text-zinc-300 overflow-x-auto leading-relaxed">
{`class CrucibleStrategy(BaseStrategy):
    def __init__(self):
        self.fast_ema = 9
        self.slow_ema = 21
        self.stop_loss_pct = 0.01  # 1.0% Hard Collar
        self.target_pct = 0.025     # 2.5% Target

    def on_tick(self, candle, position):
        # Deterministic evaluation without runtime LLM dependencies
        if not position.is_open:
            if candle.ema(self.fast_ema) > candle.ema(self.slow_ema):
                return Signal.BUY(
                    qty=self.calculate_position_size(risk_pct=0.01),
                    sl=candle.close * (1 - self.stop_loss_pct),
                    tp=candle.close * (1 + self.target_pct)
                )
        return Signal.HOLD`}
              </pre>
            </div>
          </section>

          {/* Section 2: Broker Execution Hooks */}
          <section id="broker-hooks" className="space-y-6 pt-6 border-t border-[var(--qp-border)]">
            <div>
              <div className="text-xs font-sans uppercase tracking-wider text-[var(--qp-text)] font-bold mb-1">
                Zero-Custody Execution Layer
              </div>
              <h2 className="text-2xl font-bold font-display text-[var(--qp-text)]">
                2. Broker Execution Hooks &amp; Gateways
              </h2>
              <p className="text-xs sm:text-sm text-[var(--qp-text-muted)] mt-1.5 leading-relaxed">
                Crucible implements a normalized Broker Gateway abstraction layer adhering to SEBI Algo Architecture circulars and US SEC Rule 15c3-5 standards. Orders route directly from the client’s secure cloud container to the broker’s registered order routing server using AES-256-GCM hardware-secured API credentials.
              </p>
            </div>

            {/* Broker Matrix */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border border-[var(--qp-border)] rounded-xl overflow-hidden">
                <thead className="bg-[var(--qp-bg-secondary)] border-b border-[var(--qp-border)] font-sans text-[11px] text-[var(--qp-text-dim)] uppercase">
                  <tr>
                    <th className="p-3">Broker Partner</th>
                    <th className="p-3">Protocol / Hook</th>
                    <th className="p-3">Order Latency</th>
                    <th className="p-3">Regulatory Authority &amp; Entity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--qp-border)] bg-[var(--qp-surface)]">
                  <tr>
                    <td className="p-3 font-bold text-sky-400">🇺🇸 Alpaca</td>
                    <td className="p-3 font-sans text-sky-500">Alpaca Trading REST + WebSocket Stream</td>
                    <td className="p-3 font-sans text-[var(--qp-text)]">sub-12ms</td>
                    <td className="p-3 text-[var(--qp-text-muted)]">Alpaca Securities LLC (SEC #8-70234 · FINRA/SIPC)</td>
                  </tr>
                  <tr>
                    <td className="p-3 font-bold text-[var(--qp-text)]">🇮🇳 Dhan</td>
                    <td className="p-3 font-sans text-sky-500">DhanHQ API v2 (WebSocket Order Feed)</td>
                    <td className="p-3 font-sans text-[var(--qp-text)]">sub-18ms</td>
                    <td className="p-3 text-[var(--qp-text-muted)]">Moneylicious Securities (SEBI INZ000006031)</td>
                  </tr>
                  <tr>
                    <td className="p-3 font-bold text-[var(--qp-text)]">🇮🇳 Zerodha</td>
                    <td className="p-3 font-sans text-sky-500">Kite Connect REST + Binary Ticker</td>
                    <td className="p-3 font-sans text-[var(--qp-text)]">sub-22ms</td>
                    <td className="p-3 text-[var(--qp-text-muted)]">Zerodha Broking Ltd (SEBI INZ000031633)</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2 text-xs font-sans text-zinc-300">
              <div className="text-[var(--qp-text)] font-bold uppercase text-[11px]">
                Pre-Trade RMS &amp; Circuit Breakers
              </div>
              <ul className="space-y-1.5 text-zinc-400">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--qp-text-dim)] shrink-0 mt-0.5" />
                  <span><strong>Max Single Order Qty Filter:</strong> Enforces SEBI &amp; SEC Rule 15c3-5 price-band collars, order size limits, and prevents fat-finger errors before broker dispatch.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--qp-text-dim)] shrink-0 mt-0.5" />
                  <span><strong>Max Daily Drawdown Kill Switch:</strong> Closes all active open positions and freezes broker API access if daily loss hits user-configured limit.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--qp-text-dim)] shrink-0 mt-0.5" />
                  <span><strong>Static IP Gateway Routing:</strong> Dispatches all outbound orders via dedicated whitelisted IP gateways compliant with broker audit mandates.</span>
                </li>
              </ul>
            </div>
          </section>

          {/* Section 3: Backtest Engine Parameters & Friction Modeling */}
          <section id="backtest-engine" className="space-y-6 pt-6 border-t border-[var(--qp-border)]">
            <div>
              <div className="text-xs font-sans uppercase tracking-wider text-purple-600 dark:text-purple-400 font-bold mb-1">
                Vectorized Financial Modeling
              </div>
              <h2 className="text-2xl font-bold font-display text-[var(--qp-text)]">
                3. Backtest Engine Parameters &amp; Cross-Market Friction Modeling
              </h2>
              <p className="text-xs sm:text-sm text-[var(--qp-text-muted)] mt-1.5 leading-relaxed">
                Unlike consumer backtesters that produce unrealistic paper profits with zero transaction costs, Crucible implements full Transaction Cost Analysis (TCA) reflecting the exact statutory tax regimes and exchange fee structures across both US and Indian markets.
              </p>
            </div>

            {/* Statutory Friction Table */}
            <div className="p-5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-4">
              <h3 className="text-sm font-bold text-[var(--qp-text)] flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-purple-500" />
                <span>Statutory Friction &amp; Fee Parameters Modeled in Every Backtest</span>
              </h3>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border border-[var(--qp-border)] rounded-lg overflow-hidden">
                  <thead className="bg-[var(--qp-bg-secondary)] border-b border-[var(--qp-border)] font-sans text-[10px] text-[var(--qp-text-dim)] uppercase">
                    <tr>
                      <th className="p-2.5">Cost Component</th>
                      <th className="p-2.5">US Cash Equities &amp; ETFs (NYSE/NASDAQ)</th>
                      <th className="p-2.5">Indian Equity Delivery / CNC (NSE/BSE)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--qp-border)] font-sans text-[11px] text-[var(--qp-text-muted)]">
                    <tr>
                      <td className="p-2.5 font-bold text-[var(--qp-text)]">Regulatory &amp; Transaction Taxes</td>
                      <td className="p-2.5">SEC Sec 31: $20.60/$1M ($0.0000206) on Sells</td>
                      <td className="p-2.5">STT: 0.1% on Buy &amp; Sell (Delivery)</td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-bold text-[var(--qp-text)]">Turnover / Activity Fees</td>
                      <td className="p-2.5">FINRA TAF: $0.00 Q4 2026 holiday ($0.000195/sh, max $9.79 in 2027)</td>
                      <td className="p-2.5">NSE Txn: 0.00297%</td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-bold text-[var(--qp-text)]">Regulatory Body Charges</td>
                      <td className="p-2.5">SEC Annual Fee Assessment</td>
                      <td className="p-2.5">SEBI: ₹10 / Crore</td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-bold text-[var(--qp-text)]">Clearing / Stamp Duty</td>
                      <td className="p-2.5">NSCC / DTC Pass-Through</td>
                      <td className="p-2.5">Stamp Duty: 0.015% on Buy</td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-bold text-[var(--qp-text)]">Sales / Turnover Tax</td>
                      <td className="p-2.5">N/A (US Federal Exemption)</td>
                      <td className="p-2.5">GST: 18% on (Brokerage + Txn)</td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-bold text-[var(--qp-text)]">Default Brokerage</td>
                      <td className="p-2.5">$0.00 (US Cash Equities &amp; ETFs)</td>
                      <td className="p-2.5">₹0 (Delivery) / ₹20 max / order</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="text-xs text-[var(--qp-text-dim)] font-sans">
                * Parameters are automatically re-calculated per trade tick in the native currency (USD / INR) and subtracted from gross PnL to yield net institutional return.
              </div>
            </div>

            {/* Quantitative Statistical Metrics */}
            <div className="p-5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-3">
              <h3 className="text-sm font-bold text-[var(--qp-text)]">
                Key Statistical Evaluation Metrics
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                  <div className="font-bold text-[var(--qp-text)] font-sans">Deflated Sharpe Ratio (DSR)</div>
                  <div className="text-[var(--qp-text-muted)] mt-1">
                    Corrects for selection bias under multiple strategy testing (Bailey &amp; López de Prado methodology).
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                  <div className="font-bold text-[var(--qp-text)] font-sans">Probability of Backtest Overfitting (PBO)</div>
                  <div className="text-[var(--qp-text-muted)] mt-1">
                    Combinatorially symmetric cross-validation (CSCV) over historical market regimes.
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                  <div className="font-bold text-[var(--qp-text)] font-sans">Sortino &amp; Calmar Ratios</div>
                  <div className="text-[var(--qp-text-muted)] mt-1">
                    Downside volatility penalty and annualized return over maximum peak-to-trough drawdown.
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                  <div className="font-bold text-[var(--qp-text)] font-sans">Monte Carlo Reshuffling</div>
                  <div className="text-[var(--qp-text-muted)] mt-1">
                    10,000 randomized permutations testing trade sequence variance and worst-case drawdown tails.
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Section 4: SEBI Architecture & Zero Custody */}
          <section id="compliance-security" className="space-y-6 pt-6 border-t border-[var(--qp-border)]">
            <div>
              <div className="text-xs font-sans uppercase tracking-wider text-[var(--qp-text)] font-bold mb-1">
                Statutory Compliance
              </div>
              <h2 className="text-2xl font-bold font-display text-[var(--qp-text)]">
                4. Multi-Jurisdiction Regulatory Architecture (SEBI &amp; US SEC/FINRA) &amp; Zero Custody
              </h2>
              <p className="text-xs sm:text-sm text-[var(--qp-text-muted)] mt-1.5 leading-relaxed">
                Crucible is architected in strict compliance with the SEBI circular dated February 04, 2025 on algorithmic trading systems, US SEC Rule 15c3-5 Market Access standards, Information Technology (Intermediary Guidelines) Rules 2021, and the DPDP Act 2023.
              </p>
            </div>

            <div className="p-5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-3 text-xs leading-relaxed text-[var(--qp-text-muted)]">
              <div className="text-[var(--qp-text)] font-bold text-sm">Non-Custodial, Non-Advisory Software Vendor Principle Across Global Markets</div>
              <p>
                Crucible Technologies Private Limited operates strictly as a quantitative technology infrastructure provider. Crucible never holds, touches, or pools user trading funds. All capital resides exclusively in the user’s individual brokerage account with their chosen regulated broker-dealer (e.g. Alpaca Securities LLC, Dhan, Zerodha).
              </p>
              <div className="pt-2 border-t border-[var(--qp-border)] flex flex-wrap items-center gap-4 text-xs font-sans">
                <Link href="/terms" className="text-sky-500 hover:underline">Terms of Service</Link>
                <Link href="/privacy" className="text-sky-500 hover:underline">Privacy Policy</Link>
                <Link href="/about" className="text-sky-500 hover:underline">Corporate Entity Information</Link>
                <Link href="/status" className="text-[var(--qp-text)] hover:underline">System Status</Link>
              </div>
            </div>

            {/* Launch Banner */}
            <div className="p-6 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="space-y-1 text-left">
                <div className="text-base font-bold text-white font-display">
                  Ready to test Crucible&apos;s quantitative engine?
                </div>
                <div className="text-xs text-zinc-400">
                  Launch the interactive strategy builder sandbox or explore paper trading without capital risk.
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <Link
                  href="/builder"
                  className="terminal-btn-primary font-bold text-xs cursor-pointer shadow-xs"
                >
                  <span className="tracking-tight">Launch Web App</span>
                  <ArrowRight className="w-3.5 h-3.5 ml-1" />
                </Link>
                <Link
                  href="/dashboard"
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white font-semibold text-xs transition border border-zinc-700"
                >
                  Explore Demo
                </Link>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
