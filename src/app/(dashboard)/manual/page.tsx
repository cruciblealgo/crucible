'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Search,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  TrendingUp,
  Building2,
  Cpu,
  Layers,
  HelpCircle,
  CheckCircle2,
  ChevronRight,
  Zap,
  Activity,
  AlertTriangle,
  Lock,
  ArrowUpRight,
  SlidersHorizontal
} from 'lucide-react';
import { FurnaceIcon } from '@/components/brand/FurnaceIcon';

export default function ManualPage() {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const SECTIONS = [
    {
      id: 'what-is-crucible',
      category: 'intro',
      title: 'What is Crucible & How Does It Work?',
      badge: 'Core Identity',
      summary: 'Plain English overview: from your natural language trading prompt to deterministic Python code and broker execution.',
      points: [
        'Zero-coding workflow: describe rules in normal words.',
        'Compiled into high-speed vectorized Python algorithmic code.',
        'Backtested against authentic US (NYSE/NASDAQ) & Indian (NSE/BSE) OHLCV tick data.',
        'Direct 1-click execution through Alpaca, Dhan, or Zerodha.',
      ],
      actionText: 'Launch Studio',
      actionHref: '/builder',
    },
    {
      id: 'quickstart-3min',
      category: 'intro',
      title: '3-Minute Quickstart: Zero to First Algo Bot',
      badge: 'Tutorial',
      summary: 'Step-by-step walkthrough to build, backtest, and deploy your first automated strategy in 3 minutes.',
      points: [
        'Step 1: Open Crucible Studio (70/30 IDE) and type rules or pick an institutional blueprint across Options, Futures, Stocks, or ETFs.',
        'Step 2: Inspect historical win rate, drawdown, and CAGR on the tearsheet.',
        'Step 3: Deploy to Paper Trading (Forward Test) with ₹10,00,000 virtual demat.',
        'Step 4: Connect your broker gateway when ready to route live demat orders.',
      ],
      actionText: 'Explore Templates',
      actionHref: '/templates',
    },
    {
      id: 'studio-nodes',
      category: 'studio',
      title: 'Crucible Studio: Chat vs Interactive Node Graph',
      badge: 'Studio Guide',
      summary: 'Master the dual-engine interface to design, tune, and test quantitative strategies.',
      points: [
        'Conversational Chat: iterative prompt refinement with quant AI.',
        'Visual Node Graph: adjust Signal, Multi-Leg, Stop-Loss, and Target parameters directly on the canvas.',
        '70/30 IDE Split: Left 70% Node Canvas & Tearsheet with Right 30% Crucible AI Chat Sidecar.',
        'Export Python: white-box Python script generation with zero vendor lock-in.',
      ],
      actionText: 'Open Studio',
      actionHref: '/builder',
    },
    {
      id: 'metrics-glossary',
      category: 'analytics',
      title: 'Key Quant Metrics Explained for Beginners',
      badge: 'Metrics Glossary',
      summary: 'Demystifying Sharpe Ratio, Max Drawdown, Win Rate, and Profit Factor with institutional benchmarks.',
      points: [
        'Sharpe Ratio (> 1.5): measures returns relative to volatility risk.',
        'Max Drawdown (< 15%): worst peak-to-trough equity drop during losing streaks.',
        'Win Rate vs Profit Factor: why 45% win rate can be extremely profitable with PF > 1.8.',
        'Sortino Ratio (> 2.0): focuses purely on harmful downside price swings.',
      ],
      actionText: 'View Vaults',
      actionHref: '/strategies/vaults',
    },
    {
      id: 'portfolio-overview',
      category: 'portfolio',
      title: 'Portfolio Intelligence & Broker Connectivity',
      badge: 'Multi-Strategy',
      summary: 'Why connecting your broker is essential to consolidate multi-strategy allocations, real demat capital, and live broker feeds.',
      points: [
        'Connecting Zerodha, Dhan, or Alpaca synchronizes ground-truth equity.',
        'Replaces single-strategy silo testing with aggregate portfolio risk monitoring.',
        'Eliminates hidden correlation spikes when multiple bots take identical directional bets.',
        'Real-time demat margin utilization, cash buffers, and circuit-breaker alerts.',
      ],
      actionText: 'Portfolio Hub',
      actionHref: '/portfolio',
    },
    {
      id: 'portfolio-allocator',
      category: 'portfolio',
      title: 'The Portfolio Allocator & Risk Parity',
      badge: 'Mathematical Weighting',
      summary: 'Optimal capital distribution across active algorithms to maximize Sharpe ratio and minimize portfolio drawdowns.',
      points: [
        'Ledoit-Wolf Covariance Shrinkage: eliminates noisy correlation estimation errors.',
        'Equal Risk Parity (ERP): balances risk contribution inversely to strategy volatility.',
        'Markowitz Mean-Variance: solves for the Efficient Frontier with concentration caps.',
        'Automated Drift Tracking: alerts when weights diverge and generates 1-click rebalances.',
      ],
      actionText: 'Open Allocator',
      actionHref: '/quant-desk/allocator',
    },
    {
      id: 'portfolio-factors',
      category: 'portfolio',
      title: 'Factor Attribution: Alpha vs Systematic Betas',
      badge: 'Factor Analysis',
      summary: 'Decompose returns into genuine proprietary edge (Idiosyncratic Alpha) versus Market, Momentum, Mean-Reversion, and Volatility factors.',
      points: [
        'Market Beta: co-movement sensitivity relative to broad NIFTY 50 swings.',
        'Momentum Beta: exposure to cross-sectional trend persistence.',
        'Mean-Reversion Beta: counter-trend oscillation capture (RSI / Bollinger squeezes).',
        'Idiosyncratic Alpha: pure uncorrelated edge surviving changing macro regimes.',
      ],
      actionText: 'Analyze Factors',
      actionHref: '/quant-desk/factors',
    },
    {
      id: 'portfolio-tca',
      category: 'portfolio',
      title: 'Transaction Cost Analysis (TCA & Indian Taxes)',
      badge: 'Cost Breakdown',
      summary: 'Audit the Backtest vs Reality gap. Track microstructure slippage in basis points alongside STT, NSE turnover fees, and GST.',
      points: [
        'Arrival vs Fill Slippage: exact price drift between bot signal and exchange match.',
        'Indian Statutory Fee Engine: STT, exchange turnover fees, SEBI charges, stamp duty, GST.',
        'Backtest vs Reality Gap: flags when actual execution slippage degrades theoretical edge.',
        'Broker Fill Comparison: benchmark speed and execution quality across brokers.',
      ],
      actionText: 'Inspect TCA',
      actionHref: '/quant-desk/tca',
    },
    {
      id: 'portfolio-risk',
      category: 'portfolio',
      title: 'Risk Analytics & Benchmark VaR (vs NIFTY 50)',
      badge: 'Tail Risk & VaR',
      summary: 'Benchmark your aggregate portfolio against NIFTY 50, calculate Information Ratio, and quantify 95%/99% Value at Risk (VaR).',
      points: [
        'Alpha & Beta vs NIFTY 50: excess returns and relative volatility to market benchmark.',
        'Information Ratio (IR): measures consistency and stability of active outperformance.',
        '95% & 99% Value at Risk (VaR): statistical maximum expected 1-day drawdown loss.',
        'Conditional VaR (CVaR / Expected Shortfall): average loss in catastrophic 1% tail events.',
      ],
      actionText: 'Risk Analytics',
      actionHref: '/analytics',
    },
    {
      id: 'paper-vs-live',
      category: 'execution',
      categoryLabel: 'Execution Modes',
      title: 'Paper Sandbox vs Live Broker Execution',
      badge: 'Forward Testing',
      summary: 'How virtual forward testing simulates live market conditions with ₹0 financial risk.',
      points: [
        'Paper Sandbox: ₹10,00,000 virtual demat with real-time live ticker stream.',
        'Forward P&L starts at ₹0.00 upon deployment to test real execution slippage.',
        'Live Mode: order packets dispatched directly to your broker demat via low-latency API.',
        '24/7 cloud execution: no need to keep your laptop or browser open.',
      ],
      actionText: 'View Deployments',
      actionHref: '/deployments',
    },
    {
      id: 'broker-setup',
      category: 'brokers',
      title: 'Connecting Brokers: Zerodha, Dhan & Alpaca',
      badge: 'Brokers',
      summary: 'Secure OAuth and API gateway setup. Capital always remains strictly inside your personal broker account.',
      points: [
        'Zerodha Kite: daily authenticated session tokens with 2FA.',
        'DhanHQ: Client ID + Access Token for zero-fee algo order routing.',
        'Alpaca Markets: BYOK API Key & Secret for US Equities & ETFs (Paper & Live).',
      ],
      actionText: 'Configure Brokers',
      actionHref: '/brokers',
    },
    {
      id: 'sebi-compliance',
      category: 'compliance',
      title: 'Risk Guardrails & SEBI Algorithmic Compliance',
      badge: 'Safety & Audit',
      summary: 'Deterministic SHA-256 White-Box hashing, pre-trade collars, and Emergency Kill Switch.',
      points: [
        'Pre-Trade Risk Collars: blocks orders deviating more than ±10% from market.',
        'Single Order Limit: configurable order cap (default ₹25,00,000) for safety.',
        'Emergency Kill Switch: 1-click market liquidation & order cancel in < 300ms.',
        'SHA-256 Hash Trail: tamper-proof code fingerprints for SEBI algorithmic compliance.',
      ],
      actionText: 'Compliance Vault',
      actionHref: '/compliance',
    },
    {
      id: 'trading-chart',
      category: 'quant-desk',
      title: 'Interactive Multi-Asset Trading Chart',
      badge: 'Candlestick Desk',
      summary: 'Professional candlestick charting with 1m-1D intervals, technical indicator overlays, drawing tools, and 1-click broker order dispatch.',
      points: [
        'Multi-Timeframe Engine: 1m, 5m, 15m, 1h, and 1D real-time WebSocket candles.',
        'Technical Indicator Overlays: 9 EMA, 21 EMA, 200 EMA, VWAP, Supertrend, Bollinger Bands, and RSI.',
        'Drawing Tools Suite: Trendlines, Horizontal Rays, Fibonacci Retracements, and Volume Boxes.',
        '1-Click Order Execution: Instant Buy/Sell order dispatch routed to your connected broker gateway.',
      ],
      actionText: 'Open Chart',
      actionHref: '/chart',
    },
    {
      id: 'dashboard-overview',
      category: 'intro',
      title: 'Executive Quant Dashboard & NAV Fleet',
      badge: 'Executive',
      summary: 'Central cockpit for live consolidated Demat NAV, intraday 24h P&L, active bot fleet status, and 08:30 AM pre-market sentinel.',
      points: [
        'Consolidated NAV: aggregates authentic demat cash equity and open positions across brokers.',
        'Active Bot Telemetry: live status of running bots with 1-click pause and kill controls.',
        'Intraday 24h Realized P&L: real-time tracking of net gains and statutory deductions.',
        'Pre-Market Sentinel: verifies broker API tokens and session sync before 09:15 AM.',
      ],
      actionText: 'Open Dashboard',
      actionHref: '/dashboard',
    },
    {
      id: 'marketplace-desk',
      category: 'studio',
      title: 'Strategy Marketplace & SEBI RA Monetization',
      badge: 'Marketplace',
      summary: 'Subscribe to verified quantitative strategies curated by SEBI-Registered Research Analysts or monetize your algorithms.',
      points: [
        'Zero-Custody Execution: subscribers route orders through their private broker APIs.',
        'SEBI RA Accreditation: only verified INH analysts can list paid strategies.',
        'Authentic Track Records: verified backtest tearsheets and forward paper records.',
        'Developer Revenue Share: recurring subscription payouts credited automatically.',
      ],
      actionText: 'Browse Marketplace',
      actionHref: '/quant-desk/marketplace',
    },
    {
      id: 'notifications-dispatcher',
      category: 'compliance',
      title: 'Notification Dispatcher (SMS, Push & EOD Email)',
      badge: 'Alerts',
      summary: 'Configure direct cellular SMS alerts, browser lockscreen push banners, and daily 03:45 PM IST EOD performance ledger emails.',
      points: [
        'Carrier SMS (SEBI DLT Compliant): direct mobile texts for 08:30 AM broker links and OTPs.',
        'Browser & Mobile Push: instant lockscreen alerts even when tabs are closed.',
        'EOD Ledger Email: daily market close performance summary delivered at 03:45 PM IST.',
        'Status Verification: displays CONFIGURED or NOT CONFIGURED based on saved settings.',
      ],
      actionText: 'Notification Settings',
      actionHref: '/settings/notifications',
    },
    {
      id: 'ra-portal-licensing',
      category: 'compliance',
      title: 'SEBI Research Analyst (RA) Portal',
      badge: 'Regulatory',
      summary: 'Empanelment and licensing portal for SEBI-registered Research Analysts to verify credentials and link broker partner codes.',
      points: [
        'Regulatory Compliance: aligned with SEBI (Research Analysts) Regulations, 2014.',
        'Digital Empanelment: verify active INH registration and upload credential certificates.',
        'Default Unregistered: strictly enforces NOT EMPANELED status until verified.',
        'Standardized Agreements: compliant subscriber agreements and risk disclosures.',
      ],
      actionText: 'RA Portal',
      actionHref: '/compliance/ra-portal',
    },
    {
      id: 'execution-telemetry-logs',
      category: 'execution',
      title: 'Execution Logs & Granular Telemetry',
      badge: 'Audit Trail',
      summary: 'Inspect machine-readable system logs, broker API request/response payloads, exchange timestamps, and error codes.',
      points: [
        'Microsecond Timestamps: audit trail from signal trigger to exchange fill acknowledgement.',
        'Raw JSON Payloads: full HTTP request bodies and WebSocket frame packets for debugging.',
        'Rejection Diagnostics: instant translation of broker rejection codes.',
        'Search & Filter: filter by log severity level, strategy ID, or symbol.',
      ],
      actionText: 'View Logs',
      actionHref: '/logs',
    },
    {
      id: 'billing-quotas-tiers',
      category: 'compliance',
      title: 'Billing, Subscription Tiers & Quotas',
      badge: 'Subscriptions',
      summary: 'Transparent pricing tiers (Starter Free, Pro Trader Launch Offer, Institutional Desk), compute quotas, live bot allowances, and tax invoices.',
      points: [
        'Starter Free (₹0): 5 AI prompts/day, 1 active paper trading bot (0 live), 3-mo & 1-yr backtests.',
        'Pro Trader (₹999/mo Launch Offer): 30 AI prompts/day, 1 active live execution bot, 3 active paper bots, 3-yr historical backtests, source code export.',
        'Institutional Desk (₹4,999/mo): 80 AI prompts/day, 5 concurrent live bots, 10 active paper bots, DSR/PBO overfitting tests, white-label branding.',
        'GST Compliant Invoices: downloadable tax receipts with PAN and GSTIN.',
      ],
      actionText: 'View Billing',
      actionHref: '/billing',
    },
    {
      id: 'team-governance',
      category: 'compliance',
      title: 'Team Workspace & Multi-Seat Governance',
      badge: 'Multi-Seat',
      summary: 'Collaborate with analysts, risk officers, and traders in a unified team workspace with granular role-based permissions.',
      points: [
        'Role-Based Permissions (RBAC): Quant Researcher, Risk Officer, Execution Trader, Desk Admin.',
        'Shared Strategy Repos: version history, AST diffing, and peer reviews.',
        'Audit Trail per Member: track which user changed a risk collar or triggered a bot.',
        'Enterprise SSO: Single Sign-On integration for institutional trading desks.',
      ],
      actionText: 'Team Desk',
      actionHref: '/quant-desk/team',
    },
  ];

  const filteredSections = SECTIONS.filter((sec) => {
    const matchCategory = selectedCategory === 'all' || sec.category === selectedCategory;
    const matchSearch =
      !searchQuery.trim() ||
      sec.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      sec.summary.toLowerCase().includes(searchQuery.toLowerCase()) ||
      sec.points.some((p) => p.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchCategory && matchSearch;
  });

  return (
    <div className="max-w-7xl mx-auto p-3.5 sm:p-6 space-y-4 sm:space-y-6 font-sans">
      {/* Sleek Compact Header Bar */}
      <div className="p-3 sm:p-4 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-sky-500/10 border border-sky-500/20 text-sky-600 dark:text-sky-400 shrink-0">
            <BookOpen className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-[var(--qp-text)] tracking-tight">
              Crucible User Manual &amp; Knowledge Base
            </h1>
            <p className="text-xs text-[var(--qp-text-muted)]">
              Complete beginner-to-pro guide for AI strategy creation, backtesting, and automated broker routing.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Link
            href="/builder"
            className="flex-1 sm:flex-initial px-3.5 py-1.5 rounded-xl bg-[var(--qp-text)] text-[var(--qp-surface)] font-bold text-xs hover:opacity-90 transition flex items-center justify-center gap-1.5"
          >
            <FurnaceIcon className="w-3.5 h-3.5" />
            <span>Open Studio</span>
          </Link>
          <Link
            href="/dashboard"
            className="flex-1 sm:flex-initial px-3.5 py-1.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] font-semibold text-xs hover:bg-[var(--qp-surface-hover)] transition flex items-center justify-center gap-1.5"
          >
            <span>Dashboard</span>
          </Link>
        </div>
      </div>

      {/* Category Pills + Search Filter Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {[
            { id: 'all', label: 'All Topics' },
            { id: 'intro', label: 'Getting Started' },
            { id: 'quant-desk', label: 'Quant Desk & Chart' },
            { id: 'studio', label: 'Crucible Studio' },
            { id: 'analytics', label: 'Metrics' },
            { id: 'portfolio', label: 'Portfolio & Risk Desk' },
            { id: 'execution', label: 'Execution' },
            { id: 'brokers', label: 'Brokers' },
            { id: 'compliance', label: 'Risk & SEBI' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSelectedCategory(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap border ${
                selectedCategory === tab.id
                  ? 'bg-[var(--qp-surface)] border-[var(--qp-border)] text-[var(--qp-text)] shadow-xs'
                  : 'border-transparent text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative flex items-center min-w-[260px]">
          <Search className="w-3.5 h-3.5 text-[var(--qp-text-dim)] absolute left-3 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search manual (e.g. Sharpe, Dhan, Stop Loss)..."
            className="w-full bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl pl-8 pr-4 py-1.5 text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)] focus:outline-none focus:border-sky-500 transition"
          />
        </div>
      </div>

      {/* Topics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredSections.map((sec) => (
          <div
            key={sec.id}
            className="p-4 sm:p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] transition-all shadow-sm space-y-3 flex flex-col justify-between"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-sans font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                  {sec.badge}
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-bold text-[var(--qp-text)] font-sans">
                {sec.title}
              </h3>
              <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                {sec.summary}
              </p>

              <ul className="space-y-1.5 pt-1 text-xs text-[var(--qp-text)]">
                {sec.points.map((pt, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    <span className="text-[11px] leading-relaxed text-[var(--qp-text-muted)]">{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-2 border-t border-[var(--qp-border)] flex items-center justify-between">
              <span className="text-[10px] font-sans text-[var(--qp-text-dim)]">Verified White-Box Standard</span>
              <Link
                href={sec.actionHref}
                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-1"
              >
                <span>{sec.actionText}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
