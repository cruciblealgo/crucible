'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  BookOpen,
  Search,
  X,
  Sparkles,
  Rocket,
  ShieldCheck,
  TrendingUp,
  Building2,
  Cpu,
  Layers,
  HelpCircle,
  CheckCircle2,
  ExternalLink,
  ChevronRight,
  Zap,
  Activity,
  AlertTriangle,
  Lock,
  ArrowUpRight,
  Copy,
  Check,
  PieChart,
  BarChart3,
  Receipt,
  LineChart,
  Briefcase,
  Radar,
  Landmark,
  Store,
  FileText,
  Radio,
  ScrollText,
  Bell,
  Shield,
  Users,
  CreditCard,
  LayoutDashboard,
  Terminal,
  Settings,
  Crosshair,
  Clock,
  Eye,
  Sliders,
  RefreshCw,
  BarChart2,
  Flame,
  Database,
  Smartphone,
  Mail,
  AlertCircle,
} from 'lucide-react';
import Link from 'next/link';
import { FurnaceIcon } from '@/components/brand/FurnaceIcon';

interface UserManualModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTopic?: string;
  initialSection?: string;
}

export interface ManualTopic {
  id: string;
  category: string;
  categoryLabel: string;
  title: string;
  summary: string;
  content: React.ReactNode;
  tags: string[];
}

const TOPIC_ALIASES: Record<string, string> = {
  // Chart (Trading Chart)
  'chart': 'chart-guide',
  'charts': 'chart-guide',
  'trading-chart': 'chart-guide',
  'candlestick': 'chart-guide',

  // Dashboard
  'dashboard': 'dashboard',
  'overview': 'dashboard',

  // Strategies & Vaults & Studio & Templates & Marketplace
  'strategies': 'strategies',
  'strategy-lab': 'strategies',
  'strategy': 'strategies',
  'vaults': 'vaults-guide',
  'vault': 'vaults-guide',
  'builder': 'studio-guide',
  'studio': 'studio-guide',
  'furnace': 'studio-guide',
  'templates': 'templates-guide',
  'template': 'templates-guide',
  'marketplace': 'marketplace',

  // Portfolio Desk
  'portfolio': 'portfolio-overview',
  'portfolio-overview': 'portfolio-overview',
  'allocator': 'portfolio-allocator',
  'portfolio-allocator': 'portfolio-allocator',
  'factors': 'portfolio-factors',
  'portfolio-factors': 'portfolio-factors',
  'tca': 'portfolio-tca',
  'portfolio-tca': 'portfolio-tca',
  'cost-analysis': 'portfolio-tca',
  'analytics': 'portfolio-risk',
  'risk': 'portfolio-risk',
  'risk-analytics': 'portfolio-risk',
  'portfolio-risk': 'portfolio-risk',
  'metrics': 'metrics-explained',

  // Quant Desk
  'intel': 'market-intelligence',
  'market-intel': 'market-intelligence',
  'market-intelligence': 'market-intelligence',

  // Live Operations
  'deployments': 'deployments-guide',
  'deployment': 'deployments-guide',
  'live': 'live-monitor',
  'live-monitor': 'live-monitor',
  'terminal': 'logs-guide',
  'logs': 'logs-guide',
  'execution': 'paper-vs-live',
  'paper': 'paper-vs-live',
  'paper-vs-live': 'paper-vs-live',
  'brokers': 'broker-setup',
  'broker': 'broker-setup',
  'gateway': 'broker-setup',
  'gateways': 'broker-setup',

  // Settings & Compliance & Team & Billing
  'settings': 'settings-guide',
  'preferences': 'settings-guide',
  'team': 'team-guide',
  'notifications': 'notifications-guide',
  'notification': 'notifications-guide',
  'compliance': 'compliance-guide',
  'sebi': 'compliance-guide',
  'ra-portal': 'ra-portal-guide',
  'ra': 'ra-portal-guide',
  'billing': 'billing-guide',
  'plans': 'billing-guide',

  // Getting started & FAQs
  'intro': 'what-is-crucible',
  'what-is-crucible': 'what-is-crucible',
  'quickstart': 'quickstart',
  'faq': 'faqs',
  'faqs': 'faqs',
  'manual': 'manual-index',
};

function resolveTopicId(id?: string): string {
  if (!id) return 'what-is-crucible';
  const clean = id.toLowerCase().trim();
  return TOPIC_ALIASES[clean] || clean;
}

export function UserManualModal({ isOpen, onClose, initialTopic, initialSection }: UserManualModalProps) {
  const [activeTab, setActiveTab] = useState<string>(resolveTopicId(initialSection || initialTopic));
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Sync activeTab whenever the modal opens or a specific page topic is provided
  useEffect(() => {
    if (isOpen) {
      const target = initialTopic || initialSection;
      if (target) {
        setActiveTab(resolveTopicId(target));
      }
    }
  }, [isOpen, initialTopic, initialSection]);

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCode(id);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const MANUAL_TOPICS: ManualTopic[] = useMemo(() => [
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 1. TRADING CHART (THE USER'S PRIMARY REPORTED CONCERN)
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'chart-guide',
      category: 'quant-desk',
      categoryLabel: 'Trading Chart',
      title: 'Interactive Multi-Asset Trading Chart: Complete Guide',
      summary: 'Professional candlestick charting with technical overlays, drawing tools, and 1-click broker order dispatch.',
      tags: ['chart', 'candlestick', 'tradingview', 'timeframe', 'indicators', 'ema', 'rsi', 'supertrend', 'drawings', 'order strip', 'dhan', 'zerodha', 'alpaca'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-gradient-to-r from-sky-500/10 to-indigo-500/10 border border-sky-500/20">
            <h4 className="font-bold text-sm text-[var(--qp-text)] mb-1 flex items-center gap-2">
              <LineChart className="w-4 h-4 text-sky-500" />
              Professional Candlestick Trading Desk
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              The Crucible Trading Chart connects live exchange WebSocket feeds directly to an institutional canvas. It allows you to analyze price action across 🇺🇸 US Equities &amp; Options (NYSE/NASDAQ) and 🇮🇳 Indian Equities &amp; Derivatives (NSE/BSE), draw custom technical levels, and dispatch live broker orders without leaving the chart.
            </p>
          </div>

          <div className="space-y-2">
            <h4 className="font-semibold text-xs text-[var(--qp-text)] uppercase tracking-wider font-sans">
              Core Trading Chart Features:
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
                <div className="flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-sky-500" />
                  <h5 className="font-bold text-xs text-[var(--qp-text)]">Multi-Timeframe Engine</h5>
                </div>
                <p className="text-[11px] text-[var(--qp-text-muted)]">
                  Switch effortlessly between <strong>1m, 5m, 15m, 1h, and 1D</strong> candle intervals. High-frequency 1m and 5m candles update in sub-seconds via real-time WebSocket tick streams.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
                <div className="flex items-center gap-2">
                  <Sliders className="w-3.5 h-3.5 text-emerald-500" />
                  <h5 className="font-bold text-xs text-[var(--qp-text)]">Quantitative Indicator Overlays</h5>
                </div>
                <p className="text-[11px] text-[var(--qp-text-muted)]">
                  Toggle overlays directly onto price action: <strong>9 EMA, 21 EMA, 200 EMA, VWAP, Supertrend (10,3), Bollinger Bands</strong>, and sub-pane <strong>RSI (14)</strong> with automatic divergence zones.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
                <div className="flex items-center gap-2">
                  <Crosshair className="w-3.5 h-3.5 text-amber-500" />
                  <h5 className="font-bold text-xs text-[var(--qp-text)]">Drawing Tools Suite</h5>
                </div>
                <p className="text-[11px] text-[var(--qp-text-muted)]">
                  Use the left toolbar to place <strong>Trendlines, Horizontal Support/Resistance Rays, Fibonacci Retracement Envelopes, and Volume Profile Boxes</strong>. Drawings persist automatically across sessions.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
                <div className="flex items-center gap-2">
                  <Zap className="w-3.5 h-3.5 text-rose-500" />
                  <h5 className="font-bold text-xs text-[var(--qp-text)]">1-Click Fast Order Strip</h5>
                </div>
                <p className="text-[11px] text-[var(--qp-text-muted)]">
                  Execute direct <strong>Market & Limit Buy/Sell orders</strong> routed straight to Zerodha, Dhan, or Alpaca with pre-configured stop-loss and target brackets.
                </p>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
            <h4 className="font-semibold text-xs text-[var(--qp-text)] flex items-center gap-2">
              <Eye className="w-3.5 h-3.5 text-sky-400" />
              Live Strategy Execution Markers
            </h4>
            <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed">
              When you have active algorithms deployed on the selected symbol, the chart automatically plots <strong>green entry markers (&Delta;)</strong> and <strong>red exit markers (&nabla;)</strong> at the exact tick where your strategy triggered, providing visual confirmation of algorithmic execution.
            </p>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 2. DASHBOARD
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'dashboard',
      category: 'dashboard',
      categoryLabel: 'Executive Dashboard',
      title: 'Executive Quant Dashboard: Real-Time Fleet & NAV Overview',
      summary: 'Central cockpit for monitoring portfolio NAV, 24h P&L, active bot status, and risk alerts.',
      tags: ['dashboard', 'nav', 'pnl', 'portfolio', 'active bots', 'metrics', 'overview'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
            <h4 className="font-bold text-sm text-[var(--qp-text)] flex items-center gap-2">
              <LayoutDashboard className="w-4 h-4 text-sky-500" />
              Executive Quantitative Command Center
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              The Dashboard gives you an instant, high-level operational overview of your entire algorithmic trading operation across all connected brokers and paper accounts.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
              <h5 className="font-bold text-xs text-[var(--qp-text)]">Live Consolidated Demat NAV</h5>
              <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                Aggregates authentic cash equity and open position mark-to-market values across your linked Zerodha, Dhan, and Alpaca accounts.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
              <h5 className="font-bold text-xs text-[var(--qp-text)]">Active Bot Fleet Telemetry</h5>
              <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                Displays the live status (Running, Paused, Tripped) of all your deployed bots with 1-click pause and kill controls.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
              <h5 className="font-bold text-xs text-[var(--qp-text)]">Intraday 24h Realized P&L</h5>
              <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                Real-time tracking of net realized gains and losses after exchange taxes, STT, and broker commissions.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
              <h5 className="font-bold text-xs text-[var(--qp-text)]">Pre-Market Readiness Status</h5>
              <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                Verifies broker API token health, 08:30 AM SMS sentinel delivery, and market session time sync before 09:15 AM opening.
              </p>
            </div>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 3. STRATEGY LAB
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'strategies',
      category: 'strategies',
      categoryLabel: 'Strategy Lab',
      title: 'Strategy Lab: Managing, Filtering & Testing Your Bot Fleet',
      summary: 'Central repository for all created, cloned, and backtested algorithmic trading strategies.',
      tags: ['strategies', 'lab', 'bots', 'backtest', 'filter', 'nifty', 'banknifty', 'options'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
            <h4 className="font-bold text-sm text-[var(--qp-text)] flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-500" />
              Quantitative Strategy Warehouse
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              Strategy Lab is your home base for algorithmic models. Every bot created via Crucible Quantitative Studio or launched from Strategy Blueprints lives here with its verified backtest score and operational toggle.
            </p>
          </div>

          <div className="space-y-2">
            <h5 className="font-semibold text-xs text-[var(--qp-text)]">Key Operations in Strategy Lab:</h5>
            <ul className="space-y-1.5 text-[11px] text-[var(--qp-text-muted)]">
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• Asset Class &amp; Archetype Filters:</span>
                Quickly filter by US Mega-Caps (SPY/QQQ/NVDA/AAPL), Indian Index Options (NIFTY/BANKNIFTY), Equity Momentum, or Trend Following vs Mean Reversion.
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• 1-Click Backtest Recompute:</span>
                Re-evaluate any strategy over updated 3M, 1Y, or 3Y historical tick datasets to ensure the edge has not degraded.
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• Instant Forward Deployment:</span>
                Click &ldquo;Deploy&rdquo; on any strategy card to launch in Paper Trading (₹10L sandbox) or Live Broker Execution.
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• Fork & Parameter Variations:</span>
                Duplicate a strategy to experiment with tighter stop-loss thresholds or higher profit targets without overwriting the master configuration.
              </li>
            </ul>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 4. INSTITUTIONAL VAULTS
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'vaults-guide',
      category: 'strategies',
      categoryLabel: 'Institutional Vaults',
      title: 'Institutional Strategy Vaults & Quantitative Archetypes',
      summary: 'Audited quantitative strategy structures: Delta-Neutral Basis, Multi-Asset Risk Parity, and Options Volatility Harvester.',
      tags: ['vaults', 'institutional', 'risk parity', 'gamma scalping', 'cash and carry', 'arbitrage', 'delta neutral'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
            <h4 className="font-bold text-sm text-[var(--qp-text)] mb-1 flex items-center gap-2">
              <Landmark className="w-4 h-4 text-sky-500" />
              Quantitative Strategy Archetypes
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              Institutional Vaults are <strong>open, white-box algorithmic templates</strong> illustrating mathematical trade structures used by systematic trading desks.
            </p>
          </div>

          <div className="space-y-2">
            <h4 className="font-semibold text-xs text-[var(--qp-text)] uppercase tracking-wider font-sans">
              Core Strategy Structures:
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <h5 className="font-bold text-xs text-[var(--qp-text)]">Delta-Neutral Basis (Cash & Carry)</h5>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                  Holds long spot asset while shorting 1x perpetual futures to capture positive funding rates with zero directional price risk.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <h5 className="font-bold text-xs text-[var(--qp-text)]">Multi-Asset Risk Parity</h5>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                  Dynamically balances capital inversely proportional to realized volatility across equities, gold, and cash buffers.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <h5 className="font-bold text-xs text-[var(--qp-text)]">Options Volatility Harvester</h5>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                  Harvests implied-vs-realized volatility premium using hedged credit spreads with strict intraday trailing stop loss rules.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <h5 className="font-bold text-xs text-[var(--qp-text)]">Event-Driven Breakouts</h5>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                  Captures macro volatility expansion on high-volume momentum triggers during US market sessions (09:30–16:00 EST) and Indian sessions (09:15–15:30 IST).
                </p>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1.5">
            <h4 className="font-semibold text-xs text-[var(--qp-text)] flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
              Non-Advisory Independent Backtesting Notice
            </h4>
            <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed">
              Crucible provides mathematical models for educational and quantitative research purposes. Users must always execute an independent backtest on historical exchange tick data to verify transaction friction, taxes, and slippage before deploying live capital.
            </p>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 5. FURNACE AI BUILDER
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'studio-guide',
      category: 'studio',
      categoryLabel: 'Crucible Studio',
      title: 'Crucible Studio 70/30 IDE & Visual Node Graph',
      summary: 'How to write effective prompts, tweak indicator parameters, and toggle view modes.',
      tags: ['prompting', 'studio', 'nodes', 'canvas', 'indicators', 'ema', 'rsi', 'code'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
            <h4 className="font-bold text-sm text-[var(--qp-text)] flex items-center gap-2">
              <Cpu className="w-4 h-4 text-sky-500" />
              Institutional 70/30 Split Architecture
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              Crucible Studio pairs an interactive <strong>Visual Node Canvas (Left ~70%)</strong> with a dedicated <strong>Crucible AI Conversational Assistant (Right ~30%)</strong>. Editing parameters in the nodes immediately updates the strategy AST and chat context, while chat prompt refinements sync bi-directionally back into the visual flow graph without jarring modal popups.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
              <h5 className="font-bold text-xs text-[var(--qp-text)]">Left 70%: Studio Workspace</h5>
              <p className="text-[11px] text-[var(--qp-text-muted)]">
                Access the <strong>Visual Node Canvas</strong> (Market, Timeframe, Signals, Legs, and Risk Collar), the <strong>Expiry Payoff Diagram</strong> (Greeks &amp; Breakevens), and the <strong>Backtest Tearsheet</strong> with verified historical win rate and drawdown.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
              <h5 className="font-bold text-xs text-[var(--qp-text)]">Right 30%: Conversational Sidecar</h5>
              <p className="text-[11px] text-[var(--qp-text-muted)]">
                Chat directly with Crucible AI to adjust stop losses, modify position sizing lots, or ask quantitative questions without obscuring your strategy canvas or charts.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="font-bold text-xs text-[var(--qp-text)]">Effective Prompting Formula:</h4>
            <div className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] font-sans text-[11px] text-sky-500 dark:text-sky-400">
              [ASSET] + [TIMEFRAME] + [ENTRY CONDITION] + [EXIT / TARGET] + [STOP-LOSS]
            </div>
            <p className="text-[11px] text-[var(--qp-text-muted)]">
              Example: <em>&ldquo;Trade NIFTY on 5m candles. Enter Long when RSI(14) crosses above 40 and 20 EMA is above 50 EMA. Exit with 1.5% target or 0.8% stop loss.&rdquo;</em>
            </p>
          </div>

          <div className="space-y-3">
            <h4 className="font-bold text-xs text-[var(--qp-text)]">
              4-Step Strategy Prompting Architecture:
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="p-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="font-bold text-[11px] text-zinc-400 block mb-0.5">1. Asset &amp; Segment</span>
                <span className="text-[10.5px] text-[var(--qp-text-muted)] block">Specify exact ticker or benchmark (e.g. SPY, QQQ, NVDA, NIFTY50, BANKNIFTY, CRUDEOIL).</span>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="font-bold text-[11px] text-amber-500 block mb-0.5">2. Timeframe &amp; Indicators</span>
                <span className="text-[10.5px] text-[var(--qp-text-muted)] block">Define candle interval &amp; signals (e.g. 5m 9/21 EMA cross, 15m RSI &lt; 30, VWAP intraday).</span>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="font-bold text-[11px] text-violet-500 block mb-0.5">3. Instrument &amp; Legs</span>
                <span className="text-[10.5px] text-[var(--qp-text-muted)] block">Cash Equity, Near Futures, or Multi-Leg Options (ATM CE, 0.15 Delta Short Straddle with wings).</span>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="font-bold text-[11px] text-emerald-500 block mb-0.5">4. Risk &amp; Square-Off</span>
                <span className="text-[10.5px] text-[var(--qp-text-muted)] block">Exact Stop-loss %, Target Profit %, trailing stop, or mandatory 15:15 IST square-off.</span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="font-bold text-xs text-[var(--qp-text)]">
              Ready Strategy Prompts (1-Click Copy):
            </h4>
            <div className="space-y-2">
              {[
                {
                  cat: 'Trend Following (Cash/Futures)',
                  prompt: '5-minute 9/21 EMA crossover on NIFTY50 with 0.5% stop loss, 1.5% target profit, and mandatory intraday square-off at 15:15 IST.',
                  id: 'tmpl-ema'
                },
                {
                  cat: 'Options Income (Delta-Hedged)',
                  prompt: 'Weekly BANKNIFTY Short Iron Condor on Thursday 09:30 AM: Sell 0.15 Delta OTM CE and PE, Buy 0.05 Delta wings for margin protection. Exit if combined premium spikes 50% or at 15:15 IST square-off.',
                  id: 'tmpl-ic'
                },
                {
                  cat: 'Momentum Stock Scanner',
                  prompt: 'Scan NIFTY500 stocks on 15m: Filter for Top Gainers with Gap < 4%, Price above 20 SMA, and RSI > 60. Buy intraday pullback with 1.5% stop loss and 3% target.',
                  id: 'tmpl-scan'
                },
                {
                  cat: 'Multi-Timeframe Mean Reversion',
                  prompt: 'Daily and 15m multi-timeframe mean reversion on RELIANCE: Daily trend must be above 200 SMA, 15m candle closes below lower Bollinger Band (20,2) with RSI < 25. Target 20 SMA midline, Stop loss 1.2%.',
                  id: 'tmpl-bb'
                },
              ].map((t) => (
                <div key={t.id} className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-sans text-zinc-400 dark:text-zinc-300 font-semibold block">{t.cat}</span>
                    <p className="text-[11px] text-[var(--qp-text)] font-sans mt-0.5">&ldquo;{t.prompt}&rdquo;</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(t.prompt, t.id)}
                    className="px-2 py-1 rounded-md bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:bg-[var(--qp-surface-hover)] text-[10px] font-sans font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedCode === t.id ? (
                      <>
                        <Check className="w-2.5 h-2.5 text-emerald-500" />
                        <span className="text-emerald-500">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-2.5 h-2.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="font-bold text-xs text-[var(--qp-text)]">Studio View Modes:</h4>
            <ul className="space-y-1.5 text-[11px] text-[var(--qp-text-muted)]">
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• Chat Mode:</span>
                Natural language iterative conversation with the AI quant engine.
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• Nodes Mode:</span>
                Visual block flow showing Data Feed &rarr; Signal Generator &rarr; Risk Filter &rarr; Order Execution. Click any node to change values.
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• Split Mode:</span>
                Side-by-side view for power traders who like to chat on the left and see node updates in real time on the right.
              </li>
            </ul>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 6. STRATEGY TEMPLATES (129+ SCHEMAS)
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'templates-guide',
      category: 'strategies',
      categoryLabel: 'Templates Library',
      title: 'Strategy Templates Library (129+ Quantitative Schemas)',
      summary: 'Explore pre-built AST strategy schemas across Trend Following, Mean Reversion, Options Selling, and Scalping.',
      tags: ['templates', 'schemas', 'ast', 'prebuilt', 'momentum', 'mean reversion', 'straddles', 'iron condor'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
            <h4 className="font-bold text-sm text-[var(--qp-text)] flex items-center gap-2">
              <FileText className="w-4 h-4 text-sky-500" />
              129+ Pre-Built Quantitative Schemas
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              The Templates Library contains 129+ verified, production-ready algorithmic schemas designed for US Equities &amp; Options (NYSE/NASDAQ) and Indian Equities &amp; Derivatives (NSE/BSE).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
              <h5 className="font-bold text-xs text-[var(--qp-text)]">Trend Following Archetypes</h5>
              <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                Multi-timeframe EMA crosses, Supertrend breakout filters, ADX trend strength confirmation, and Donchian Channel turtle trading.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
              <h5 className="font-bold text-xs text-[var(--qp-text)]">Mean Reversion Archetypes</h5>
              <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                Bollinger Band 2&sigma; squeezes, RSI oversold/overbought exhaustion reversals, and VWAP intraday mean regression.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
              <h5 className="font-bold text-xs text-[var(--qp-text)]">Options Theta Decay Archetypes</h5>
              <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                Short Straddles, Short Strangles, Iron Condors, and Ratio Spreads with automated delta-hedging and trailing profit stops.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
              <h5 className="font-bold text-xs text-[var(--qp-text)]">Intraday Scalping Archetypes</h5>
              <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                Opening Range Breakout (ORB 15m), CPR (Central Pivot Range) bounces, and high-frequency orderbook imbalance scalpers.
              </p>
            </div>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 7. STRATEGY MARKETPLACE
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'marketplace',
      category: 'strategies',
      categoryLabel: 'Marketplace',
      title: 'Strategy Marketplace: Curated Quant Algorithms & RA Subscriptions',
      summary: 'Subscribe to verified quantitative strategies curated by SEBI-Registered Research Analysts or monetize your own algorithms.',
      tags: ['marketplace', 'subscriptions', 'sebi ra', 'monetization', 'verified', 'copy trading', 'revenue'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
            <h4 className="font-bold text-sm text-[var(--qp-text)] flex items-center gap-2">
              <Store className="w-4 h-4 text-sky-500" />
              Verified Strategy Marketplace &amp; RA Desk
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              Crucible Marketplace allows retail traders to subscribe to algorithms curated exclusively by SEBI-Registered Research Analysts (RAs) who have completed digital empanelment.
            </p>
          </div>

          <div className="space-y-2">
            <h5 className="font-semibold text-xs text-[var(--qp-text)]">Regulatory &amp; Execution Safeguards:</h5>
            <ul className="space-y-1.5 text-[11px] text-[var(--qp-text-muted)]">
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• Zero-Custody Order Routing:</span>
                Subscribers do not deposit money with the creator. When an RA strategy triggers, orders are dispatched directly through your connected broker API using your private credentials.
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• SEBI RA Accreditation Required:</span>
                Only verified analysts with valid SEBI registration numbers (INH series) can publish paid strategies on the marketplace.
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• Track Record Integrity:</span>
                Listed algorithms feature authentic backtest tearsheets and forward paper performance records that cannot be artificially inflated.
              </li>
            </ul>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 8. PORTFOLIO OVERVIEW
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'portfolio-overview',
      category: 'portfolio',
      categoryLabel: 'Portfolio & Risk Desk',
      title: 'Portfolio Intelligence & Why Connecting Your Broker is Essential',
      summary: 'Understand the multi-strategy portfolio engine and why broker synchronization is required for authentic telemetry.',
      tags: ['portfolio', 'allocator', 'broker', 'dhan', 'zerodha', 'alpaca', 'demat', 'intelligence'],
      content: (
        <div className="space-y-3.5 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/20 space-y-1.5">
            <h4 className="font-bold text-xs text-sky-400 flex items-center gap-1.5">
              <Briefcase className="w-4 h-4 text-sky-400" />
              Why Must You Connect Your Broker to Unlock Portfolio Intelligence?
            </h4>
            <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed">
              Individual backtests simulate a single strategy on paper. But in the real world, you trade multiple algorithms simultaneously with finite demat capital. <strong>Your broker holds your ground-truth balance, real executed fills, margin utilization, and open positions.</strong>
            </p>
            <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed">
              When you connect your broker (<strong>Zerodha, Dhan, or Alpaca</strong>), Crucible pulls your authentic demat equity, calculates live strategy weights, detects cross-strategy correlation risk, and tracks real slippage in rupees and basis points.
            </p>
          </div>

          <div className="space-y-2">
            <h5 className="font-bold text-xs text-[var(--qp-text)]">The 4 Pillars of the Portfolio Segment:</h5>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-sky-500/10 text-sky-400 font-bold flex items-center gap-1 w-fit">
                  <PieChart className="w-3 h-3" /> THE ALLOCATOR
                </span>
                <h6 className="font-bold text-xs text-[var(--qp-text)] mt-1.5">Capital &amp; Risk Weighting</h6>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                  Calculates mathematically optimal capital distribution across your bots using Markowitz Mean-Variance, Risk Parity, and Ledoit-Wolf shrinkage.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 font-bold flex items-center gap-1 w-fit">
                  <BarChart3 className="w-3 h-3" /> FACTORS
                </span>
                <h6 className="font-bold text-xs text-[var(--qp-text)] mt-1.5">Alpha vs Systematic Beta</h6>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                  Decomposes strategy returns into pure skill (Idiosyncratic Alpha) versus market momentum, mean-reversion, and India VIX volatility exposure.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 font-bold flex items-center gap-1 w-fit">
                  <Receipt className="w-3 h-3" /> COST ANALYSIS (TCA)
                </span>
                <h6 className="font-bold text-xs text-[var(--qp-text)] mt-1.5">Slippage &amp; Statutory Taxes</h6>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                  Audits the &ldquo;Backtest vs Reality Gap&rdquo; by measuring fill slippage in basis points alongside STT, exchange charges, and GST.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 font-bold flex items-center gap-1 w-fit">
                  <LineChart className="w-3 h-3" /> RISK ANALYTICS
                </span>
                <h6 className="font-bold text-xs text-[var(--qp-text)] mt-1.5">Benchmark Alpha &amp; VaR</h6>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                  Evaluates aggregate portfolio returns against NIFTY 50 and quantifies 95%/99% Value at Risk and Expected Shortfall for black swan protection.
                </p>
              </div>
            </div>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 9. PORTFOLIO ALLOCATOR
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'portfolio-allocator',
      category: 'portfolio',
      categoryLabel: 'Portfolio Allocator',
      title: 'The Portfolio Allocator: Optimization & Automated Rebalancing',
      summary: 'How mathematical algorithms distribute capital across strategies to maximize Sharpe ratio and prevent concentration risk.',
      tags: ['allocator', 'markowitz', 'risk parity', 'ledoit-wolf', 'rebalancing', 'weights', 'correlation'],
      content: (
        <div className="space-y-3.5 text-xs leading-relaxed text-[var(--qp-text)]">
          <p className="text-[var(--qp-text-muted)]">
            Individual strategies often perform well in isolation. However, if three of your strategies simultaneously go Long on BankNifty, a gap-down crash can cause a triple drawdown. The <strong>Portfolio Allocator</strong> balances strategy weights using quantitative covariance models.
          </p>

          <div className="space-y-2">
            <h5 className="font-bold text-xs text-[var(--qp-text)]">Supported Optimization Models:</h5>
            <div className="space-y-2">
              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <div className="flex items-center justify-between">
                  <h6 className="font-bold text-xs text-[var(--qp-text)]">1. Ledoit-Wolf Covariance Shrinkage</h6>
                  <span className="px-2 py-0.5 rounded text-[10px] font-sans bg-sky-500/10 text-sky-400">Institutional Grade</span>
                </div>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                  Sample correlation matrices in Indian markets can be distorted by short-term noise. Ledoit-Wolf shrinks the empirical sample covariance matrix toward a structured target, eliminating estimation error and extreme weights.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <div className="flex items-center justify-between">
                  <h6 className="font-bold text-xs text-[var(--qp-text)]">2. Equal Risk Parity (ERP)</h6>
                  <span className="px-2 py-0.5 rounded text-[10px] font-sans bg-emerald-500/10 text-emerald-400">Drawdown Shield</span>
                </div>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                  Rather than allocating equal capital, Risk Parity allocates capital inversely proportional to each strategy's historical volatility. This prevents high-volatility option scalpers from overwhelming stable equity momentum bots.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <div className="flex items-center justify-between">
                  <h6 className="font-bold text-xs text-[var(--qp-text)]">3. Mean-Variance Optimization (Markowitz)</h6>
                  <span className="px-2 py-0.5 rounded text-[10px] font-sans bg-amber-500/10 text-amber-400">Max Sharpe</span>
                </div>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                  Solves for the point on the Efficient Frontier that delivers the highest portfolio Sharpe ratio subject to minimum/maximum strategy concentration limits.
                </p>
              </div>
            </div>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 10. FACTOR ATTRIBUTION
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'portfolio-factors',
      category: 'portfolio',
      categoryLabel: 'Factor Attribution',
      title: 'Factor Attribution: Decomposing Alpha vs Systematic Betas',
      summary: 'Discover whether your trading profits come from genuine market edge (Alpha) or passive factor beta exposure.',
      tags: ['factors', 'alpha', 'beta', 'momentum', 'mean reversion', 'volatility', 'regimes'],
      content: (
        <div className="space-y-3.5 text-xs leading-relaxed text-[var(--qp-text)]">
          <p className="text-[var(--qp-text-muted)]">
            A common trap in algorithmic trading is believing a bot has proprietary alpha when it is actually just riding broad market momentum. <strong>Factor Attribution</strong> uses multi-variate regression to decompose your returns into 4 canonical market factors.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
              <div className="flex items-center justify-between">
                <h6 className="font-bold text-xs text-[var(--qp-text)]">Market Beta (&beta;<sub>M</sub>)</h6>
                <span className="text-[10px] font-sans text-sky-400">Directional NIFTY</span>
              </div>
              <p className="text-[11px] text-[var(--qp-text-muted)]">
                Measures co-movement with the NIFTY 50 index. A &beta; of 1.2 means your strategy moves 1.2% for every 1.0% change in the market.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
              <div className="flex items-center justify-between">
                <h6 className="font-bold text-xs text-[var(--qp-text)]">Momentum (&beta;<sub>MOM</sub>)</h6>
                <span className="text-[10px] font-sans text-emerald-400">Trend Persistence</span>
              </div>
              <p className="text-[11px] text-[var(--qp-text-muted)]">
                Quantifies exposure to cross-sectional price trends (buying 52-week highs and breakouts versus shorting breakdown assets).
              </p>
            </div>

            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
              <div className="flex items-center justify-between">
                <h6 className="font-bold text-xs text-[var(--qp-text)]">Mean Reversion (&beta;<sub>MR</sub>)</h6>
                <span className="text-[10px] font-sans text-amber-400">Oscillations</span>
              </div>
              <p className="text-[11px] text-[var(--qp-text-muted)]">
                Sensitivity to oversold/overbought counter-trend reversals (e.g. 5-minute RSI exhaustion or Bollinger Band squeezes).
              </p>
            </div>

            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
              <div className="flex items-center justify-between">
                <h6 className="font-bold text-xs text-[var(--qp-text)]">Volatility Beta (&beta;<sub>VOL</sub>)</h6>
                <span className="text-[10px] font-sans text-purple-400">India VIX</span>
              </div>
              <p className="text-[11px] text-[var(--qp-text-muted)]">
                Exposure to volatility regime spikes. Crucial for option sellers who are short Vega and vulnerable to sudden event risk.
              </p>
            </div>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 11. TRANSACTION COST ANALYSIS (TCA)
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'portfolio-tca',
      category: 'portfolio',
      categoryLabel: 'Cost Analysis (TCA)',
      title: 'Transaction Cost Analysis (TCA): Real Slippage & Indian Fees',
      summary: 'Diagnose the gap between theoretical backtests and real broker execution to protect your bottom line.',
      tags: ['tca', 'slippage', 'stt', 'gst', 'exchange fees', 'brokerage', 'execution cost'],
      content: (
        <div className="space-y-3.5 text-xs leading-relaxed text-[var(--qp-text)]">
          <p className="text-[var(--qp-text-muted)]">
            A backtest without transaction costs is fiction. In the Indian markets, frequent intraday trading without cost auditing can turn an apparently profitable bot into a net loser. <strong>Transaction Cost Analysis (TCA)</strong> reveals every penny of execution friction.
          </p>

          <div className="space-y-2">
            <h5 className="font-bold text-xs text-[var(--qp-text)]">The 3 Components of TCA:</h5>
            <div className="space-y-2">
              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <div className="flex items-center justify-between">
                  <h6 className="font-bold text-xs text-[var(--qp-text)]">1. Microstructure Slippage (in Basis Points)</h6>
                  <span className="text-[10px] font-sans text-amber-400">Arrival vs Fill</span>
                </div>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                  Measures the difference between the exact candle price when the signal triggered and the actual executed fill price returned by the broker.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <div className="flex items-center justify-between">
                  <h6 className="font-bold text-xs text-[var(--qp-text)]">2. Indian Statutory Taxes &amp; Tariffs</h6>
                  <span className="text-[10px] font-sans text-rose-400">STT, GST &amp; Stamp Duty</span>
                </div>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                  Crucible automatically breaks down Securities Transaction Tax (STT), NSE/BSE transaction turnover fees, SEBI turnover charges, 18% GST on brokerage, and State Stamp Duty.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <div className="flex items-center justify-between">
                  <h6 className="font-bold text-xs text-[var(--qp-text)]">3. Backtest vs Reality Gap</h6>
                  <span className="text-[10px] font-sans text-sky-400">Model Verification</span>
                </div>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                  Compares the assumed slippage in your Crucible backtest with actual live broker executions to recommend order type changes (e.g. Limit vs Market).
                </p>
              </div>
            </div>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 12. RISK ANALYTICS & BENCHMARKS
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'portfolio-risk',
      category: 'portfolio',
      categoryLabel: 'Risk Analytics',
      title: 'Risk Analytics & Benchmark Comparison (VaR & CVaR)',
      summary: 'Measure aggregate portfolio alpha against NIFTY 50 and calculate Value at Risk to prepare for black swan shocks.',
      tags: ['risk', 'analytics', 'var', 'cvar', 'expected shortfall', 'nifty50', 'alpha', 'information ratio'],
      content: (
        <div className="space-y-3.5 text-xs leading-relaxed text-[var(--qp-text)]">
          <p className="text-[var(--qp-text-muted)]">
            Professional quant desks do not only ask &ldquo;how much can I make?&rdquo; They ask <strong>&ldquo;what is the maximum I can lose tomorrow under a 99% market shock?&rdquo;</strong> The Risk Analytics desk benchmarks your portfolio against the NIFTY 50 and evaluates tail risk.
          </p>

          <div className="space-y-2">
            <h5 className="font-bold text-xs text-[var(--qp-text)]">Benchmark Metrics vs NIFTY 50:</h5>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="text-[10px] font-sans text-emerald-400 font-bold">ALPHA (&alpha;)</span>
                <h6 className="font-bold text-xs text-[var(--qp-text)] mt-1">Excess Benchmark Return</h6>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                  The percentage return generated above the NIFTY 50 buy-and-hold index over the identical time horizon.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="text-[10px] font-sans text-sky-400 font-bold">INFORMATION RATIO (IR)</span>
                <h6 className="font-bold text-xs text-[var(--qp-text)] mt-1">Active Consistency</h6>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                  Measures active return divided by tracking error. An IR &gt; 0.75 proves that outperformance is consistent and systematic.
                </p>
              </div>
            </div>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 13. MARKET INTELLIGENCE
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'market-intelligence',
      category: 'quant-desk',
      categoryLabel: 'Market Intelligence',
      title: 'Market Intelligence: Screener, Option Chain & Segment Toggles',
      summary: 'Learn how to analyze real-time market data across US Equities (NYSE/NASDAQ) and Indian Markets (NSE/BSE).',
      tags: ['intel', 'market intelligence', 'option chain', 'us equities', 'spy', 'qqq', 'screener', 'pcr', 'greeks', 'oi buildup'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
            <h4 className="font-bold text-sm text-[var(--qp-text)] mb-1 flex items-center gap-2">
              <Radar className="w-4 h-4 text-sky-500" />
              Real-Time Multi-Asset Market Radar
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              The Market Intelligence dashboard provides real-time market telemetry to validate your algorithmic hypotheses before deploying capital.
            </p>
          </div>

          <div className="space-y-2">
            <h4 className="font-semibold text-xs text-[var(--qp-text)] uppercase tracking-wider font-sans">
              Dual Market Execution Modes:
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-500 font-bold">🇺🇸 US MARKETS</span>
                <h5 className="font-bold text-xs text-[var(--qp-text)] mt-1.5">NYSE / NASDAQ Bluechips</h5>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                  SPY, QQQ, NVDA, AAPL, TSLA, and CBOE Options with real-time institutional dark pool telemetry, gamma levels, and Alpaca direct routing.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-sky-500/10 text-sky-500 font-bold">🇮🇳 NSE / BSE</span>
                <h5 className="font-bold text-xs text-[var(--qp-text)] mt-1.5">Indian Equities &amp; F&amp;O</h5>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                  NIFTY 50, BANKNIFTY, FINNIFTY, SENSEX, and liquid F&amp;O stocks with real-time PCR, Max Pain, and FII/DII flow telemetry.
                </p>
              </div>
            </div>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 14. ACTIVE DEPLOYMENTS
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'deployments-guide',
      category: 'execution',
      categoryLabel: 'Active Deployments',
      title: 'Active Deployments: Bot Fleet Runtime & Capital Collars',
      summary: 'Monitor and control running algorithmic bots, inspect live Demat allocations, and configure safety collars.',
      tags: ['deployments', 'runtime', 'collars', 'bots', 'pause', 'kill', 'capital allocation'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
            <h4 className="font-bold text-sm text-[var(--qp-text)] flex items-center gap-2">
              <Zap className="w-4 h-4 text-sky-500" />
              Algorithmic Fleet Operations
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              The Deployments tab tracks every active bot instance currently running on Crucible cloud infrastructure.
            </p>
          </div>

          <div className="space-y-2">
            <h5 className="font-semibold text-xs text-[var(--qp-text)]">Operational Controls &amp; Protections:</h5>
            <ul className="space-y-1.5 text-[11px] text-[var(--qp-text-muted)]">
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• Capital Allocation Collar:</span>
                Assign hard monetary ceilings (e.g. max ₹1,00,000) per bot. The execution engine blocks new orders if total exposure exceeds this collar.
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• Paper vs Live Toggles:</span>
                Switch individual bots between Paper Sandbox and Live Broker Routing instantly.
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• Circuit Breakers:</span>
                If a bot hits its max daily drawdown limit (e.g. 2%), it enters auto-quarantine, cancels working orders, and sends an urgent SMS notification.
              </li>
            </ul>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 15. LIVE MONITOR
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'live-monitor',
      category: 'execution',
      categoryLabel: 'Live Monitor',
      title: 'Live Stream Monitor: Order Dispatch, Latency & Emergency Kill Switch',
      summary: 'Real-time tick-level execution stream, broker WebSocket connection status, packet round-trip latency, and instant panic controls.',
      tags: ['live', 'monitor', 'stream', 'kill switch', 'latency', 'websocket', 'orders'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
            <h4 className="font-bold text-sm text-[var(--qp-text)] flex items-center gap-2">
              <Radio className="w-4 h-4 text-emerald-500" />
              Real-Time Order Execution Stream
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              Watch orders transition from strategy signal evaluation &rarr; risk pre-check &rarr; broker gateway dispatch &rarr; exchange acknowledgement in real time.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 space-y-2">
            <h5 className="font-bold text-xs text-rose-500 flex items-center gap-1.5">
              <Activity className="w-4 h-4" />
              Emergency Hard-Stop Kill Switch
            </h5>
            <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed">
              When market conditions turn chaotic or exchange connectivity degrades, the <strong>Emergency Kill Switch</strong> sends immediate market exit requests for all open positions across all connected brokers and cancels pending limit orders in under 300ms.
            </p>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 16. BROKERS (GATEWAYS)
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'broker-setup',
      category: 'brokers',
      categoryLabel: 'Broker Setup',
      title: 'BYOB Broker Integration & Daily 06:00 AM IST Session Login',
      summary: 'Connect Zerodha, Dhan & Alpaca with zero fund custody and daily SEBI authentication.',
      tags: ['broker', 'alpaca', 'dhan', 'zerodha', 'api key', 'gateway', 'session reset'],
      content: (
        <div className="space-y-3.5 text-xs leading-relaxed text-[var(--qp-text)]">
          <p className="text-[var(--qp-text-muted)]">
            Crucible connects directly to regulated US broker-dealers (Alpaca) and Indian SEBI-registered brokers via official developer APIs. <strong>Your capital never leaves your broker account.</strong>
          </p>

          <div className="space-y-2.5">
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-sky-500/30">
              <h5 className="font-bold text-xs text-sky-400 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-sky-400"></span>
                🇺🇸 Alpaca Markets (US Equities &amp; Options)
              </h5>
              <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                Zero-commission US stock and options API with a $100,000 cloud paper trading sandbox. Go to <em>alpaca.markets &rarr; API Keys &rarr; Generate Live / Paper Keys</em> and paste your Key ID and Secret into Crucible.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
              <h5 className="font-bold text-xs text-[var(--qp-text)] flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                🇮🇳 DhanHQ (Recommended for India)
              </h5>
              <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                Go to <em>dhan.co &rarr; Profile &rarr; DhanHQ APIs &rarr; Generate Access Token</em>. Paste your Client ID and Access Token into the Crucible Broker Modal.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
              <h5 className="font-bold text-xs text-[var(--qp-text)] flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                🇮🇳 Zerodha Kite Connect
              </h5>
              <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                Obtain your Kite Connect API Key from <em>developers.kite.trade</em>. Token refreshes daily via 2FA.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
              <h5 className="font-bold text-xs text-[var(--qp-text)] flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-sky-500"></span>
                🇺🇸 Alpaca Markets (BYOK)
              </h5>
              <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                Generate your Paper or Live API Key ID &amp; Secret from <em>app.alpaca.markets</em> for US Equities &amp; ETFs.
              </p>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
            <h4 className="font-semibold text-xs text-[var(--qp-text)] flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-amber-500" />
              Daily 06:00 AM IST Session Expiry
            </h4>
            <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed">
              Under SEBI cybersecurity directives, broker access tokens expire every day at 06:00 AM IST. Crucible alerts you at 08:30 AM via SMS and Push to re-authenticate with 1 click before the market opens.
            </p>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 17. EXECUTION LOGS
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'logs-guide',
      category: 'execution',
      categoryLabel: 'Execution Logs',
      title: 'Execution Logs: Granular Broker Telemetry & Audit Logs',
      summary: 'Inspect machine-readable system logs, broker API request/response payloads, exchange timestamps, and error codes.',
      tags: ['logs', 'telemetry', 'audit', 'broker api', 'errors', 'payloads', 'timestamps'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
            <h4 className="font-bold text-sm text-[var(--qp-text)] flex items-center gap-2">
              <ScrollText className="w-4 h-4 text-sky-500" />
              Deterministic Execution Audit Logs
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              Every action taken by Crucible is logged with microsecond precision: strategy triggers, risk checks, broker HTTP payloads, and exchange order status updates.
            </p>
          </div>

          <div className="space-y-2">
            <h5 className="font-semibold text-xs text-[var(--qp-text)]">Understanding Log Levels:</h5>
            <div className="space-y-1.5">
              <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-between">
                <span className="font-sans text-emerald-500 font-bold">INFO</span>
                <span className="text-[11px] text-[var(--qp-text-muted)]">Routine heartbeats, candle closes, and successful order placements.</span>
              </div>
              <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-between">
                <span className="font-sans text-amber-500 font-bold">WARN</span>
                <span className="text-[11px] text-[var(--qp-text-muted)]">Approaching max daily loss limit or minor broker network latency.</span>
              </div>
              <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-between">
                <span className="font-sans text-rose-500 font-bold">ERROR</span>
                <span className="text-[11px] text-[var(--qp-text-muted)]">Broker order rejections (e.g. margin shortfall or invalid strike).</span>
              </div>
            </div>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 18. PLATFORM SETTINGS
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'settings-guide',
      category: 'settings',
      categoryLabel: 'Settings',
      title: 'Platform Settings, Preferences & Risk Configuration',
      summary: 'Configure global risk collars, default slippage assumptions, session security, and UI preferences.',
      tags: ['settings', 'preferences', 'risk collars', 'slippage', 'security', 'theme'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
            <h4 className="font-bold text-sm text-[var(--qp-text)] flex items-center gap-2">
              <Settings className="w-4 h-4 text-sky-500" />
              Global Platform Configuration
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              Tailor Crucible to your personal risk tolerance, default order sizing, preferred color themes, and statutory tax parameters.
            </p>
          </div>

          <div className="space-y-2">
            <h5 className="font-semibold text-xs text-[var(--qp-text)]">Configuration Sections:</h5>
            <ul className="space-y-1.5 text-[11px] text-[var(--qp-text-muted)]">
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• Default Risk Limits:</span>
                Set default capital at risk per trade (e.g. 1.0%), max open positions (e.g. 4), and max account drawdown collar.
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• Execution Models:</span>
                Set default backtest slippage basis points (e.g. 5 bps for NIFTY, 2 bps for SPY/NVDA) and brokerage rates.
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• Security &amp; Sessions:</span>
                Configure automatic idle logout timers, active session management, and multi-factor 2FA controls.
              </li>
            </ul>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 19. NOTIFICATIONS DISPATCHER
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'notifications-guide',
      category: 'settings',
      categoryLabel: 'Notifications',
      title: 'Notification Dispatcher: SMS, Push & EOD Ledger Alerts',
      summary: 'Configure direct cellular SMS alerts, browser lockscreen push banners, and daily 03:45 PM IST EOD performance ledger emails.',
      tags: ['notifications', 'sms', 'push', 'email', 'sentinel', 'alerts', 'dlt'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
            <h4 className="font-bold text-sm text-[var(--qp-text)] flex items-center gap-2">
              <Bell className="w-4 h-4 text-sky-500" />
              Multi-Channel Alert Dispatcher
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              Crucible keeps you informed without requiring you to sit in front of charts all day. All SMS messages comply with SEBI DLT transactional messaging mandates.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
              <div className="flex items-center gap-2">
                <Smartphone className="w-3.5 h-3.5 text-sky-500" />
                <h5 className="font-bold text-xs text-[var(--qp-text)]">Carrier Mobile SMS</h5>
              </div>
              <p className="text-[11px] text-[var(--qp-text-muted)]">
                Direct SMS delivered to your phone for 08:30 AM morning broker session links, OTPs, and emergency circuit breaker triggers.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
              <div className="flex items-center gap-2">
                <Bell className="w-3.5 h-3.5 text-purple-500" />
                <h5 className="font-bold text-xs text-[var(--qp-text)]">Browser &amp; Mobile Push</h5>
              </div>
              <p className="text-[11px] text-[var(--qp-text-muted)]">
                Lockscreen alerts on desktop and mobile web browsers even when Crucible tabs are minimized or closed.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-indigo-500" />
                <h5 className="font-bold text-xs text-[var(--qp-text)]">EOD Ledger Email</h5>
              </div>
              <p className="text-[11px] text-[var(--qp-text-muted)]">
                Daily market close performance summary and full trade audit log delivered to your email at 03:45 PM IST.
              </p>
            </div>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 20. SEBI COMPLIANCE VAULT
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'compliance-guide',
      category: 'compliance',
      categoryLabel: 'SEBI Compliance',
      title: 'SEBI Compliance Vault & Algorithmic Audit Records',
      summary: 'Institutional regulatory vault housing immutable SHA-256 strategy hashes, broker client tags, and 15:15 IST trade audit exports.',
      tags: ['sebi', 'compliance', 'audit', 'sha-256', 'client tag', '15:15', 'regulatory'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
            <h4 className="font-bold text-sm text-[var(--qp-text)] flex items-center gap-2">
              <Shield className="w-4 h-4 text-sky-500" />
              Institutional Algorithmic Compliance Vault
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              Crucible provides verifiable compliance infrastructure aligned with SEBI circulars on algorithmic and retail trading controls.
            </p>
          </div>

          <div className="space-y-2">
            <h5 className="font-semibold text-xs text-[var(--qp-text)]">Authentic Regulatory Design:</h5>
            <ul className="space-y-1.5 text-[11px] text-[var(--qp-text-muted)]">
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• Client Order Tags vs Algo Approvals:</span>
                Retail broker APIs (Kite, Dhan) use client order tags (e.g. <code>tag: CRUC_ORB_15</code>) to tag automated orders. Crucible strictly reflects genuine broker client tags without fabricating fake exchange algo licenses.
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• Deterministic SHA-256 Code Signatures:</span>
                Every generated Python strategy is hashed cryptographically so you can mathematically verify that live execution matches your backtested rules.
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-[var(--qp-text)]">• 15:15 IST Pre-Close Reconciliations:</span>
                Compliant daily trade logs are generated automatically upon order dispatch and archived for audit compliance.
              </li>
            </ul>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 21. SEBI RA PORTAL
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'ra-portal-guide',
      category: 'compliance',
      categoryLabel: 'RA Portal',
      title: 'SEBI Research Analyst (RA) Portal: Empanelment & Licensing',
      summary: 'Regulatory portal for SEBI-registered Research Analysts to verify INH credentials, empanel with broker partners, and license algorithms.',
      tags: ['ra', 'research analyst', 'empanelment', 'sebi', 'inh', 'licensing', 'broker partner'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
            <h4 className="font-bold text-sm text-[var(--qp-text)] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-sky-500" />
              SEBI Research Analyst Empanelment Portal
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              Designed specifically for certified SEBI Registered Research Analysts (RAs) to license algorithmic strategies to their clientele under compliant frameworks.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 space-y-1.5">
            <h5 className="font-bold text-xs flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              Default Unregistered Enforcement
            </h5>
            <p className="text-[11px] leading-relaxed">
              By default, all user accounts display <strong>NOT EMPANELED / UNREGISTERED</strong>. To obtain verified status, an analyst must submit an active SEBI Registration Number (<code>INH...</code>), firm entity details, and sign digital broker partner empanelment agreements.
            </p>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 22. BILLING & QUOTAS
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'billing-guide',
      category: 'settings',
      categoryLabel: 'Billing & Quotas',
      title: 'Billing, Subscription Tiers & Backtest Compute Quotas',
      summary: 'Transparent pricing tiers (Standard Free, Pro Quant, Institutional Suite), compute quotas, live bot allowances, and tax invoices.',
      tags: ['billing', 'plans', 'subscription', 'pricing', 'quotas', 'invoices', 'gst'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
            <h4 className="font-bold text-sm text-[var(--qp-text)] flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-sky-500" />
              Tiered Quantitative Compute Infrastructure
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              Crucible provides predictable, quota-based pricing with transparent limits on concurrent live bots, tick backtesting capacity, and institutional factor desks.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
              <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-slate-500/10 text-slate-400 font-bold">STARTER FREE</span>
              <h5 className="font-bold text-xs text-[var(--qp-text)]">₹0 / Free Forever</h5>
              <p className="text-[11px] text-[var(--qp-text-muted)]">
                5 AI prompts/day, 1 active paper trading bot (0 live bots), 3-mo &amp; 1-yr backtests, pre-trade loss limits.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
              <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-sky-500/10 text-sky-400 font-bold">PRO TRADER</span>
              <h5 className="font-bold text-xs text-[var(--qp-text)]">₹999 / month (Launch Offer)</h5>
              <p className="text-[11px] text-[var(--qp-text-muted)]">
                30 AI prompts/day, 1 active live bot, 3 active paper bots, 3-year historical backtests, Monte Carlo, Greeks, and code export.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
              <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 font-bold">INSTITUTIONAL</span>
              <h5 className="font-bold text-xs text-[var(--qp-text)]">₹4,999 / month</h5>
              <p className="text-[11px] text-[var(--qp-text-muted)]">
                80 AI prompts/day, 5 concurrent live bots, 10 active paper bots, Deflated Sharpe (DSR), Overfitting (PBO), and white-label branding.
              </p>
            </div>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 23. TEAM WORKSPACE
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'team-guide',
      category: 'settings',
      categoryLabel: 'Team Workspace',
      title: 'Team Workspace: Multi-Seat Quant Collaboration & RBAC',
      summary: 'Collaborate with analysts, risk officers, and traders in a unified team workspace with granular role-based permissions.',
      tags: ['team', 'seats', 'collaboration', 'rbac', 'roles', 'quant desk', 'permissions'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
            <h4 className="font-bold text-sm text-[var(--qp-text)] flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-500" />
              Multi-Seat Quantitative Team Governance
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              For quant funds, family offices, and proprietary trading desks operating collaboratively across research, execution, and risk oversight.
            </p>
          </div>

          <div className="space-y-2">
            <h5 className="font-semibold text-xs text-[var(--qp-text)]">Granular Role-Based Permissions (RBAC):</h5>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="font-bold text-xs text-[var(--qp-text)]">Quant Researcher:</span>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">Design, refine, and backtest strategies in Crucible Studio without live trade dispatch rights.</p>
              </div>
              <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="font-bold text-xs text-[var(--qp-text)]">Risk Officer:</span>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">Configure drawdown collars, approve live deployment requests, and access the Emergency Kill Switch.</p>
              </div>
              <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="font-bold text-xs text-[var(--qp-text)]">Execution Trader:</span>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">Monitor live order streams, execute manual rebalances, and manage broker gateway connections.</p>
              </div>
              <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="font-bold text-xs text-[var(--qp-text)]">Desk Admin:</span>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">Full administrative rights over workspace membership, billing, API webhooks, and security audit logs.</p>
              </div>
            </div>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 24. WHAT IS CRUCIBLE
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'what-is-crucible',
      category: 'getting-started',
      categoryLabel: 'Getting Started',
      title: 'What is Crucible & How Does It Work?',
      summary: 'Understand Crucible in plain English: from natural language idea to live broker execution.',
      tags: ['overview', 'what is', 'architecture', 'beginner', 'introduction', 'dhan', 'zerodha', 'alpaca'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
            <h4 className="font-bold text-sm text-[var(--qp-text)] mb-1 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sky-500" />
              The Core Concept
            </h4>
            <p className="text-[var(--qp-text-muted)] leading-relaxed">
              Crucible is an <strong>AI-powered quantitative trading platform</strong> for retail traders and institutional funds. Instead of coding complex Python or PineScript by hand, you describe your trading strategy in everyday conversational English.
            </p>
          </div>

          <div className="space-y-2">
            <h4 className="font-semibold text-xs text-[var(--qp-text)] uppercase tracking-wider font-sans">
              The 4-Step Crucible Pipeline:
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-sky-500/10 text-sky-500 font-bold">STEP 1</span>
                <h5 className="font-bold text-xs text-[var(--qp-text)] mt-1.5">You Speak Plain English</h5>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                  &ldquo;Buy BankNifty when 9 EMA crosses 21 EMA with 1% stop loss on 15m candles.&rdquo;
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-500 font-bold">STEP 2</span>
                <h5 className="font-bold text-xs text-[var(--qp-text)] mt-1.5">AI Quant Compilation</h5>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                  Crucible transforms your words into deterministic Python code and an interactive visual node graph.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-amber-500/10 text-amber-500 font-bold">STEP 3</span>
                <h5 className="font-bold text-xs text-[var(--qp-text)] mt-1.5">3-Year Tick Backtest</h5>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                  Instantly tests the strategy across historical tick data to reveal win rate, drawdown, and Sharpe ratio.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-500 font-bold">STEP 4</span>
                <h5 className="font-bold text-xs text-[var(--qp-text)] mt-1.5">1-Click Broker Execution</h5>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                  Run forward in ₹0 risk Paper Trading, or route live orders automatically to Zerodha, Dhan, or Alpaca.
                </p>
              </div>
            </div>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 25. QUICKSTART
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'quickstart',
      category: 'getting-started',
      categoryLabel: 'Getting Started',
      title: 'Quickstart: Zero to First Algo in 3 Minutes',
      summary: 'Step-by-step tutorial to create, test, and paper-deploy your first algorithmic bot.',
      tags: ['quickstart', 'tutorial', 'beginner', 'first strategy', 'steps', 'how to'],
      content: (
        <div className="space-y-4 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="space-y-3">
            <div className="flex items-start gap-3 p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
              <span className="w-6 h-6 rounded-full bg-sky-500/10 text-sky-500 flex items-center justify-center font-sans font-bold text-xs shrink-0">1</span>
              <div>
                <h5 className="font-bold text-xs text-[var(--qp-text)]">Open Crucible Quantitative Studio</h5>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                  Navigate to <strong>Crucible Studio</strong> from the sidebar. You can type an entry/exit rule in the chat sidecar or pick from curated institutional strategy blueprints across Options, Futures, Stocks, and ETFs.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
              <span className="w-6 h-6 rounded-full bg-sky-500/10 text-sky-500 flex items-center justify-center font-sans font-bold text-xs shrink-0">2</span>
              <div>
                <h5 className="font-bold text-xs text-[var(--qp-text)]">Review Backtest Tearsheet</h5>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                  Inspect the equity curve, CAGR, win rate, and drawdown profile. Toggle between 3 Months, 1 Year, or 3 Years. You can edit parameters directly in the node graph.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
              <span className="w-6 h-6 rounded-full bg-sky-500/10 text-sky-500 flex items-center justify-center font-sans font-bold text-xs shrink-0">3</span>
              <div>
                <h5 className="font-bold text-xs text-[var(--qp-text)]">Deploy to Paper Trading (Forward Test)</h5>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                  Click <strong>&ldquo;Deploy Strategy&rdquo;</strong> and select <strong>Paper Trading</strong>. Your bot will run live during market hours with ₹10,00,000 virtual balance.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
              <span className="w-6 h-6 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center font-sans font-bold text-xs shrink-0">4</span>
              <div>
                <h5 className="font-bold text-xs text-[var(--qp-text)]">Switch to Live Broker Routing (Optional)</h5>
                <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                  When satisfied with forward results, connect your broker gateway in <strong>Brokers</strong> tab, set your capital collar, and toggle to <strong>Live Trading</strong>.
                </p>
              </div>
            </div>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 26. METRICS EXPLAINED
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'metrics-explained',
      category: 'metrics',
      categoryLabel: 'Metrics & Analytics',
      title: 'Strategy Metrics Explained (Beginner to Pro)',
      summary: 'Clear, plain-English definitions of Sharpe Ratio, Max Drawdown, Win Rate, and Profit Factor.',
      tags: ['sharpe', 'drawdown', 'win rate', 'profit factor', 'cagr', 'sortino', 'metrics'],
      content: (
        <div className="space-y-3.5 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
            <div className="flex items-center justify-between">
              <h5 className="font-bold text-xs text-[var(--qp-text)]">Sharpe Ratio</h5>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-sans font-bold bg-emerald-500/10 text-emerald-500">Benchmark: &gt; 1.5 is Good</span>
            </div>
            <p className="text-[11px] text-[var(--qp-text-muted)]">
              Measures return generated per unit of total risk. A Sharpe of <strong>2.0+</strong> means the strategy delivers excellent risk-adjusted performance.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
            <div className="flex items-center justify-between">
              <h5 className="font-bold text-xs text-[var(--qp-text)]">Max Drawdown (MDD)</h5>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-sans font-bold bg-rose-500/10 text-rose-500">Benchmark: &lt; 15% is Safe</span>
            </div>
            <p className="text-[11px] text-[var(--qp-text-muted)]">
              The largest peak-to-trough drop in account equity during the worst historical losing streak.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
            <div className="flex items-center justify-between">
              <h5 className="font-bold text-xs text-[var(--qp-text)]">Win Rate vs Profit Factor</h5>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-sans font-bold bg-sky-500/10 text-sky-500">PF Benchmark: &gt; 1.5</span>
            </div>
            <p className="text-[11px] text-[var(--qp-text-muted)]">
              <strong>Win Rate</strong> is the % of profitable trades. <strong>Profit Factor (PF)</strong> is Total Gross Profit divided by Total Gross Loss.
            </p>
          </div>
        </div>
      ),
    },

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 27. FAQS & TROUBLESHOOTING
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    {
      id: 'faqs',
      category: 'faq',
      categoryLabel: 'FAQs',
      title: 'Frequently Asked Questions & Troubleshooting',
      summary: 'Common queries regarding order rejections, margin, and cloud uptime.',
      tags: ['faq', 'troubleshooting', 'errors', 'margin', 'order rejected', 'cloud'],
      content: (
        <div className="space-y-3 text-xs leading-relaxed text-[var(--qp-text)]">
          <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
            <h5 className="font-bold text-xs text-[var(--qp-text)]">Do I need to keep my laptop on?</h5>
            <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
              No. Once deployed (either in Paper or Live mode), your algorithms run in the cloud 24/7 without needing your browser or computer open.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
            <h5 className="font-bold text-xs text-[var(--qp-text)]">Why was my live order rejected?</h5>
            <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
              Common reasons: (1) Insufficient demat margin, (2) Broker token expired (daily 06:00 AM reset requires morning login), or (3) Market closed outside 09:15–15:30 IST. Check <strong>Execution Logs</strong> for exact broker response error codes.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
            <h5 className="font-bold text-xs text-[var(--qp-text)]">Can I download the Python source code?</h5>
            <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
              Yes! In Crucible Studio, click the <strong>&ldquo;Export Python&rdquo;</strong> button to inspect, copy, or self-host the complete Python backtest &amp; execution script.
            </p>
          </div>
        </div>
      ),
    },
  ], []);

  const filteredTopics = useMemo(() => {
    if (!searchQuery.trim()) return MANUAL_TOPICS;
    const query = searchQuery.toLowerCase().trim();
    return MANUAL_TOPICS.filter((t) =>
      t.title.toLowerCase().includes(query) ||
      t.summary.toLowerCase().includes(query) ||
      t.tags.some((tag) => tag.includes(query))
    );
  }, [searchQuery, MANUAL_TOPICS]);

  const currentTopic = useMemo(() => {
    return MANUAL_TOPICS.find((t) => t.id === activeTab || t.category === activeTab) || MANUAL_TOPICS[0];
  }, [activeTab, MANUAL_TOPICS]);

  useEffect(() => {
    if (isOpen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-6 bg-black/90 animate-in fade-in">
      <div className="relative w-full max-w-4xl max-h-[92dvh] bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden font-sans">
        
        {/* Header Strip */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-[var(--qp-border)] bg-[var(--qp-nav-bg)] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-sky-500/10 border border-sky-500/20 text-sky-600 dark:text-sky-400">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[var(--qp-text)] font-sans">
                Crucible User Manual &amp; Knowledge Base
              </h2>
              <p className="text-[11px] text-[var(--qp-text-muted)] hidden sm:block">
                Comprehensive step-by-step guides for every tab from A to Z.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/manual"
              onClick={onClose}
              className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline px-2.5 py-1 rounded-lg border border-sky-500/20 bg-sky-500/5 hidden sm:flex items-center gap-1"
            >
              <span>Full Page Docs</span>
              <ArrowUpRight className="w-3 h-3" />
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] transition cursor-pointer"
              aria-label="Close Manual"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search Bar Strip */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/50 shrink-0">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[var(--qp-text-dim)] absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search topics (e.g., Chart, Dhan, Allocator, TCA, Factors, SEBI, SMS)..."
              className="w-full bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl pl-9 pr-4 py-1.5 text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)] focus:outline-none focus:border-sky-500 transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 text-xs text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Body (Sidebar + Content) */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          {/* Navigation Sidebar */}
          <div
            className="md:col-span-4 border-r border-[var(--qp-border)] overflow-y-auto overscroll-contain touch-pan-y p-2.5 space-y-1 bg-[var(--qp-bg)]/50 max-h-[220px] md:max-h-none"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            {filteredTopics.length === 0 ? (
              <div className="p-4 text-center text-xs text-[var(--qp-text-dim)]">
                No matching topics found.
              </div>
            ) : (
              filteredTopics.map((topic) => {
                const isActive = topic.id === currentTopic.id;
                return (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => setActiveTab(topic.id)}
                    className={`w-full text-left p-2.5 rounded-xl text-xs transition cursor-pointer flex flex-col gap-0.5 border ${
                      isActive
                        ? 'bg-[var(--qp-surface)] border-[var(--qp-border)] text-[var(--qp-text)] shadow-xs font-semibold'
                        : 'border-transparent text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-sans text-sky-600 dark:text-sky-400 font-semibold uppercase tracking-wider">
                        {topic.categoryLabel}
                      </span>
                      {isActive && <ChevronRight className="w-3 h-3 text-sky-500" />}
                    </div>
                    <span className="truncate font-sans">{topic.title}</span>
                  </button>
                );
              })
            )}
          </div>

          {/* Main Topic Reader Pane */}
          <div
            className="md:col-span-8 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 sm:p-6 space-y-4 bg-[var(--qp-surface)]"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            <div className="border-b border-[var(--qp-border)] pb-3">
              <span className="text-[10px] font-sans font-bold text-sky-600 dark:text-sky-400 uppercase tracking-widest">
                {currentTopic.categoryLabel}
              </span>
              <h3 className="text-base sm:text-lg font-bold text-[var(--qp-text)] font-sans mt-0.5">
                {currentTopic.title}
              </h3>
              <p className="text-xs text-[var(--qp-text-muted)] mt-1">
                {currentTopic.summary}
              </p>
            </div>

            {/* Render Topic Detailed Content */}
            <div className="pt-1">
              {currentTopic.content}
            </div>
          </div>
        </div>

        {/* Footer Strip */}
        <div className="px-4 sm:px-6 py-2.5 border-t border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/50 flex items-center justify-between shrink-0 text-xs">
          <span className="text-[11px] text-[var(--qp-text-dim)]">
            Crucible v2.4 • Deterministic White-Box Quant Engine
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] font-semibold text-xs hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
          >
            Close Manual
          </button>
        </div>

      </div>
    </div>
  );
}
