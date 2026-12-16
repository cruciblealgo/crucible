'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Brain,
  GitBranch,
  BookmarkCheck,
  Sparkles,
  Play,
  ChevronRight,
  Zap,
  Loader2,
  CheckCircle2,
  AlertCircle,
  BarChart3,
  Maximize2,
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { useDashboard } from '@/components/providers/DashboardContext';
import { useApp } from '@/context/AppContext';
import AIInsightsCard from '@/components/dashboard/AIInsightsCard';
import PromptInput from '@/components/strategy/PromptInput';
import { trackBacktestExecution } from '@/lib/analytics';

/* ─── Types ─── */

interface StrategyJSON {
  strategy_ir?: Record<string, unknown>;
  meta?: { name?: string };
  market?: { symbols?: string[] };
  strategy_name: string;
  symbol: string;
  timeframe: string;
  indicators: { name: string; period: number; params?: Record<string, unknown> }[];
  entry_rules: string;
  exit_rules: string;
  stop_loss_pct: number;
  target_pct: number;
}

interface BacktestResults {
  strategy_name: string;
  symbol: string;
  total_return_pct: number;
  win_rate_pct: number;
  max_drawdown_pct: number;
  sharpe_ratio: number;
  profit_factor: number;
  total_trades: number;
  avg_trade_duration: string;
  equity_curve: { time: string; value: number }[];
}

/* ─── Strategy Data ─── */
interface Strategy {
  id: string;
  name: string;
  assetClass: 'US Equities (NYSE/NASDAQ)' | 'NSE/BSE Equity' | 'F&O (Futures & Options)' | 'Commodities (MCX)';
  flag: string;
  description: string;
  winRate: string;
  maxDrawdown: string;
  totalReturn: string;
  sharpeRatio: string;
  riskProfile: 'Low' | 'Medium' | 'High';
}

const STRATEGIES: Strategy[] = [
  {
    id: 'alpaca-us-momentum',
    name: 'Apex US Tech Momentum',
    assetClass: 'US Equities (NYSE/NASDAQ)',
    flag: '🇺🇸',
    description: '15-minute Opening Range Breakout on S&P 500, QQQ & NVDA with FINRA Rule 4210 limiter.',
    winRate: '—',
    maxDrawdown: '—',
    totalReturn: '—',
    sharpeRatio: '—',
    riskProfile: 'Medium',
  },
  {
    id: 'nifty-raider',
    name: 'Nifty Momentum Raider',
    assetClass: 'NSE/BSE Equity',
    flag: '🇮🇳',
    description: 'Trend-following strategy for large-cap Nifty 50 breakout impulses.',
    winRate: '—',
    maxDrawdown: '—',
    totalReturn: '—',
    sharpeRatio: '—',
    riskProfile: 'Medium',
  },
  {
    id: 'vortex-options',
    name: 'Delta Neutral Theta Decay',
    assetClass: 'F&O (Futures & Options)',
    flag: '🇮🇳',
    description: 'Delta-neutral option selling targeting Weekly Nifty/BankNifty index options.',
    winRate: '—',
    maxDrawdown: '—',
    totalReturn: '—',
    sharpeRatio: '—',
    riskProfile: 'Low',
  },
  {
    id: 'mcx-crude',
    name: 'Black Gold Mean Reversion',
    assetClass: 'Commodities (MCX)',
    flag: '🛢️',
    description: 'Intraday mean-reversion for MCX Crude Oil and Gold mini contracts.',
    winRate: '—',
    maxDrawdown: '—',
    totalReturn: '—',
    sharpeRatio: '—',
    riskProfile: 'Medium',
  },
];

/* ═══════════════════════════════════════════ */
/*  AI Strategy Builder Tab (wired up)         */
/* ═══════════════════════════════════════════ */

function AIStrategyBuilder({ onOpenPrivateTerminal }: { onOpenPrivateTerminal?: () => void }) {
  const router = useRouter();
  const { setCurrentStrategy, setBacktestResults: setGlobalBacktestResults } = useApp();
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [backtesting, setBacktesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedStrategy, setGeneratedStrategy] = useState<StrategyJSON | null>(null);

  const { mode } = useDashboard();

  // ── Generate Strategy via AI ──
  const handleGenerate = async () => {
    if (!prompt.trim() || prompt.trim().length < 10) {
      setError('Please describe your strategy in at least 10 characters.');
      return;
    }

    setLoading(true);
    setError(null);
    setGeneratedStrategy(null);

    try {
      const res = await fetch('/api/ai-builder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: prompt.trim() }),
      });

      const contentType = res.headers.get('content-type');
      let data: any = {};
      if (contentType && contentType.includes('application/json')) {
        data = await res.json();
      } else {
        const textErr = await res.text();
        console.error('[StrategyControlTower] Server returned non-JSON:', textErr.substring(0, 150));
        setError(`Server returned invalid response (Status: ${res.status}).`);
        return;
      }

      if (!res.ok) {
        setError(data.error || data.detail || 'Failed to generate strategy');
        return;
      }

      const raw = data.strategy_ir || data.data?.strategy_ir || data.data || data.strategy || {};
      const normalized = {
        ...raw,
        strategy_ir: raw.strategy_ir || raw,
        strategy_name: raw.strategyName || raw.strategy_name || raw.meta?.name || 'AI Strategy',
        symbol: raw.symbol || raw.market?.symbols?.[0] || 'NIFTY50',
        timeframe: raw.timeframe || '15m',
        indicators: Array.isArray(raw.indicators)
          ? raw.indicators.map((ind: any) => typeof ind === 'object' ? ind : { name: String(ind), period: 14 })
          : [],
        entry_rules: Array.isArray(raw.entryRules) ? raw.entryRules.join(', ') : (raw.entryRules || raw.entry_rules || 'Momentum Entry'),
        exit_rules: Array.isArray(raw.exitRules) ? raw.exitRules.join(', ') : (raw.exitRules || raw.exit_rules || 'Target/Stop Exit'),
        stop_loss_pct: raw.riskManagement?.stopLossPercent ?? raw.risk_management?.stop_loss?.value ?? raw.stop_loss_pct ?? null,
        target_pct: raw.riskManagement?.targetProfitPercent ?? raw.risk_management?.target_profit?.value ?? raw.target_pct ?? null,
        python_code: raw.pythonCode || raw.python_code || '',
        pinescript_code: raw.pinescriptCode || raw.pinescript_code || '',
      };

      setGeneratedStrategy(normalized);
      setCurrentStrategy(normalized);
    } catch (err) {
      setError('Network error. Please check your connection.');
    } finally {
      setLoading(false);
    }
  };

  // ── Run Backtest & Navigate to /chart ──
  const handleBacktest = async () => {
    if (!generatedStrategy) return;

    setBacktesting(true);
    setError(null);

    try {
      const res = await fetch('/api/backtest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          strategy_ir: generatedStrategy.strategy_ir,
          timeframe: generatedStrategy.timeframe,
          period: '1y',
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        const errorMessage = typeof data === 'string' ? data : (data?.detail || data?.error || 'Backtest failed');
        setError(errorMessage);
        return;
      }

      setGlobalBacktestResults(data);
      trackBacktestExecution(
        generatedStrategy.strategy_name || 'Strategy',
        generatedStrategy.symbol || 'NIFTY50',
        generatedStrategy.timeframe || '15m'
      );
      router.push('/chart');
    } catch (err) {
      setError('Backtest service unavailable. Make sure the Python backend is running.');
    } finally {
      setBacktesting(false);
    }
  };

  // ── Paper Trade from backtest results ──
  const handlePaperTrade = () => {
    if (!generatedStrategy) return;
    setError('Use the builder’s IR deployment flow for paper testing. Fixed-price, fixed-quantity shortcuts are disabled.');
  };

  return (
    <div className="space-y-5 p-1">
      <div className="flex items-center gap-2 mb-4">
        <div className="p-2 rounded-lg bg-zinc-800/50 border border-[var(--qp-border)]/20">
          <Brain className="w-4 h-4 text-[var(--qp-text)]" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-qp-text">AI Strategy Generator</h3>
          <p className="text-[11px] text-qp-text-dim">
            Describe your trading idea in plain English
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {/* Prompt Input */}
        <div>
          <label className="block text-xs font-medium text-qp-text-muted mb-1.5">
            Strategy Prompt
          </label>
          <PromptInput
            value={prompt}
            onChange={setPrompt}
            placeholder="e.g., Buy Nifty when 9 EMA crosses above 21 EMA and RSI is above 50 on 5-minute timeframe with 1% stop loss and 2% target..."
          />
        </div>

        {/* Error */}
        {error && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-qp-rose/5 border border-qp-rose/30">
            <AlertCircle className="w-4 h-4 text-qp-rose flex-shrink-0 mt-0.5" />
            <p className="text-xs text-qp-rose leading-relaxed">{error}</p>
          </div>
        )}

        {/* Generate Button */}
        <button
          onClick={handleGenerate}
          disabled={loading || prompt.trim().length < 10}
          className={`w-full flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-semibold transition-smooth cursor-pointer ${
            loading || prompt.trim().length < 10
              ? 'bg-qp-bg border border-qp-border text-qp-text-dim opacity-60 cursor-not-allowed'
              : 'bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] hover:bg-zinc-800/60'
          }`}
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Generating Strategy...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              Generate Strategy
            </>
          )}
        </button>

        {/* Generated Strategy Card */}
        {generatedStrategy && (
          <div className="glass-card-solid p-4 space-y-3 border-qp-emerald/30">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-qp-emerald" />
                <h4 className="text-sm font-semibold text-qp-text">
                  {generatedStrategy.strategy_name}
                </h4>
              </div>
              {mode === 'simple' && (
                <span className="px-2 py-0.5 rounded-full bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] text-[10px] font-semibold">
                  Simple Mode
                </span>
              )}
            </div>

            {/* Simple Mode Friendly Badges */}
            {mode === 'simple' ? (
              <div className="p-2.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)]/5 border border-[var(--qp-border)]/20 space-y-2 text-xs">
                <p className="text-qp-text-muted leading-relaxed">
                  <strong className="text-qp-text font-semibold">Plain English Logic:</strong> Buys {generatedStrategy.symbol} on {generatedStrategy.timeframe} candles when market momentum crosses key entry signals, exiting automatically if price reverses.
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <span className="px-2 py-1 rounded bg-qp-emerald/10 text-qp-emerald font-medium text-[11px]">
                    🛡️ Good Risk/Reward Ratio
                  </span>
                  <span className="px-2 py-1 rounded bg-zinc-800/50 text-[var(--qp-text)] font-medium text-[11px]">
                    🎯 Target: +{generatedStrategy.target_pct}% Profit
                  </span>
                  <span className="px-2 py-1 rounded bg-qp-rose/10 text-qp-rose font-medium text-[11px]">
                    🔒 Stop: -{generatedStrategy.stop_loss_pct}% Loss
                  </span>
                </div>
              </div>
            ) : (
              /* Pro Mode Technical Parameters */
              <>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2 rounded-lg bg-qp-bg/50 border border-qp-border/30">
                    <span className="text-qp-text-dim">Symbol</span>
                    <p className="font-sans font-semibold text-qp-text mt-0.5">
                      {generatedStrategy.symbol}
                    </p>
                  </div>
                  <div className="p-2 rounded-lg bg-qp-bg/50 border border-qp-border/30">
                    <span className="text-qp-text-dim">Timeframe</span>
                    <p className="font-sans font-semibold text-qp-text mt-0.5">
                      {generatedStrategy.timeframe}
                    </p>
                  </div>
                  <div className="p-2 rounded-lg bg-qp-bg/50 border border-qp-border/30">
                    <span className="text-qp-text-dim">Stop Loss</span>
                    <p className="font-sans font-semibold text-qp-rose mt-0.5">
                      {generatedStrategy.stop_loss_pct}%
                    </p>
                  </div>
                  <div className="p-2 rounded-lg bg-qp-bg/50 border border-qp-border/30">
                    <span className="text-qp-text-dim">Target</span>
                    <p className="font-sans font-semibold text-qp-emerald mt-0.5">
                      {generatedStrategy.target_pct}%
                    </p>
                  </div>
                </div>

                {/* Indicators */}
                <div className="p-2 rounded-lg bg-qp-bg/50 border border-qp-border/30">
                  <span className="text-[10px] text-qp-text-dim uppercase tracking-wide">
                    Indicators
                  </span>
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {generatedStrategy.indicators.map((ind, i) => (
                      <span
                        key={i}
                        className="px-2 py-1 rounded-md bg-zinc-800/50 border border-[var(--qp-border)]/20 text-[10px] font-sans text-[var(--qp-text)]"
                      >
                        {ind.name}({ind.period})
                      </span>
                    ))}
                  </div>
                </div>

                {/* Entry/Exit Rules */}
                <div className="space-y-2">
                  <div className="p-2 rounded-lg bg-qp-bg/50 border border-qp-border/30">
                    <span className="text-[10px] text-qp-text-dim uppercase tracking-wide">
                      Entry Rules
                    </span>
                    <p className="text-xs text-qp-emerald font-sans mt-1">
                      {generatedStrategy.entry_rules}
                    </p>
                  </div>
                  <div className="p-2 rounded-lg bg-qp-bg/50 border border-qp-border/30">
                    <span className="text-[10px] text-qp-text-dim uppercase tracking-wide">
                      Exit Rules
                    </span>
                    <p className="text-xs text-qp-rose font-sans mt-1">
                      {generatedStrategy.exit_rules}
                    </p>
                  </div>
                </div>

                {/* Pro mode: Raw JSON */}
                <details className="mt-1">
                  <summary className="text-[10px] text-qp-text-dim cursor-pointer hover:text-[var(--qp-text)] transition-colors font-sans">
                    &gt; RAW_STRATEGY_JSON
                  </summary>
                  <pre className="mt-2 p-2 bg-qp-bg rounded-lg border border-qp-border text-[10px] text-qp-text-dim font-mono overflow-x-auto">
                    {JSON.stringify(generatedStrategy, null, 2)}
                  </pre>
                </details>
              </>
            )}

            {/* Backtest Button */}
            <button
              onClick={handleBacktest}
              disabled={backtesting}
              className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-smooth cursor-pointer ${
                backtesting
                  ? 'bg-qp-bg border border-qp-border text-qp-text-dim opacity-60 cursor-not-allowed'
                  : 'bg-qp-emerald/10 border border-qp-emerald/40 text-qp-emerald hover:bg-qp-emerald/20'
              }`}
            >
              {backtesting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Running Backtest...
                </>
              ) : (
                <>
                  <BarChart3 className="w-4 h-4" />
                  Backtest This Strategy
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* AI Insights */}
      <AIInsightsCard />
    </div>
  );
}

/* ─── Visual Strategy Editor Tab ─── */
function VisualStrategyEditor() {
  const nodes = [
    { id: 1, label: 'Price Input', type: 'input', x: 20, y: 20, color: 'zinc-400' },
    { id: 2, label: 'RSI Filter', type: 'indicator', x: 20, y: 100, color: 'qp-amber' },
    { id: 3, label: 'MACD Cross', type: 'indicator', x: 20, y: 180, color: 'qp-amber' },
    { id: 4, label: 'Signal Gen', type: 'logic', x: 20, y: 260, color: 'qp-emerald' },
    { id: 5, label: 'Order Exec', type: 'output', x: 20, y: 340, color: 'qp-rose' },
  ];

  return (
    <div className="space-y-4 p-1">
      <div className="flex items-center gap-2 mb-4">
        <div className="p-2 rounded-lg bg-qp-emerald/10 border border-qp-emerald/20">
          <GitBranch className="w-4 h-4 text-qp-emerald" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-qp-text">Visual Strategy Editor</h3>
          <p className="text-[11px] text-qp-text-dim">Drag & connect strategy nodes to build logic</p>
        </div>
      </div>

      {/* Node Canvas (mock) */}
      <div className="relative bg-qp-bg rounded-xl border border-qp-border p-4 min-h-[420px] overflow-hidden">
        {/* Grid dots */}
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage: 'radial-gradient(circle, #1e293b 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        />

        {/* Connection Lines (SVG) */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ zIndex: 1 }}>
          {nodes.slice(0, -1).map((node, i) => (
            <line
              key={i}
              x1="140"
              y1={node.y + 52}
              x2="140"
              y2={nodes[i + 1].y + 28}
              stroke="#1e293b"
              strokeWidth="2"
              strokeDasharray="4,4"
            />
          ))}
        </svg>

        {/* Nodes */}
        <div className="relative" style={{ zIndex: 2 }}>
          {nodes.map((node) => (
            <div
              key={node.id}
              className="absolute w-[240px] transition-smooth"
              style={{ left: `${node.x}px`, top: `${node.y}px` }}
            >
              <div className={`glass-card-solid p-3 flex items-center gap-3 cursor-grab hover:border-${node.color}/50 group`}>
                <div className={`w-8 h-8 rounded-lg bg-${node.color}/10 border border-${node.color}/20 flex items-center justify-center flex-shrink-0`}>
                  <div className={`w-2.5 h-2.5 rounded-full bg-${node.color}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-qp-text truncate">{node.label}</p>
                  <p className="text-[10px] text-qp-text-dim capitalize">{node.type}</p>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-qp-text-dim opacity-0 group-hover:opacity-100 transition-opacity" />
              </div>
            </div>
          ))}
        </div>
      </div>

      <p className="text-[11px] text-qp-text-dim text-center">
        Visual editor is in preview. Full drag-and-drop coming soon.
      </p>
    </div>
  );
}

/* ─── Saved Strategies Tab ─── */
function SavedStrategies({ onOpenBrokerModal }: { onOpenBrokerModal?: () => void }) {
  const { mode } = useDashboard();

  return (
    <div className="space-y-3 p-1">
      <div className="flex items-center gap-2 mb-4">
        <div className="p-2 rounded-lg bg-qp-rose/10 border border-qp-rose/20">
          <BookmarkCheck className="w-4 h-4 text-qp-rose" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-qp-text">Strategy Library</h3>
          <p className="text-[11px] text-qp-text-dim">Pre-built algorithmic strategies ready to deploy</p>
        </div>
      </div>

      {STRATEGIES.map((strat) => (
        <div
          key={strat.id}
          className="glass-card-solid p-4 hover:border-qp-border-hover group cursor-pointer"
        >
          <div className="flex items-start justify-between mb-2">
            <div>
              <span className="inline-flex items-center gap-1 text-[9px] font-medium text-qp-text-dim uppercase tracking-wider bg-qp-bg px-2 py-0.5 rounded border border-qp-border/50 mb-1">
                <span>{strat.flag}</span>
                <span>{strat.assetClass}</span>
              </span>
              <h4 className="text-sm font-semibold text-qp-text group-hover:text-[var(--qp-text)] transition-colors">
                {strat.name}
              </h4>
            </div>
            <span
              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                strat.riskProfile === 'Low'
                  ? 'bg-zinc-800/50 text-[var(--qp-text)]'
                  : strat.riskProfile === 'Medium'
                  ? 'bg-qp-amber/10 text-qp-amber'
                  : 'bg-qp-rose/10 text-qp-rose'
              }`}
            >
              {strat.riskProfile} Risk
            </span>
          </div>

          <p className="text-xs text-qp-text-dim mb-3 leading-relaxed line-clamp-2">
            {strat.description}
          </p>

          {/* Stats Grid */}
          <div className="grid grid-cols-4 gap-2 p-2 rounded-lg bg-qp-bg/50 border border-qp-border/30 mb-3">
            <div>
              <p className="text-[9px] text-qp-text-dim">
                <InfoTooltip term="Win Rate" explanation="Percentage of trades that resulted in a profit. Higher is better, but should be considered alongside risk/reward ratio.">
                  <span className="text-[9px] text-qp-text-dim">Win Rate</span>
                </InfoTooltip>
              </p>
              <p className="text-xs font-semibold text-qp-text font-sans">{strat.winRate}</p>
            </div>
            <div>
              <p className="text-[9px] text-qp-text-dim">
                <InfoTooltip term="Max Drawdown" explanation="The largest peak-to-trough decline in portfolio value. Lower drawdown means the strategy preserves capital better during losing streaks.">
                  <span className="text-[9px] text-qp-text-dim">Max DD</span>
                </InfoTooltip>
              </p>
              <p className="text-xs font-semibold text-qp-rose font-sans">{strat.maxDrawdown}</p>
            </div>
            <div>
              <p className="text-[9px] text-qp-text-dim">Return</p>
              <p className="text-xs font-semibold text-qp-emerald font-sans">{strat.totalReturn}</p>
            </div>
            <div>
              <p className="text-[9px] text-qp-text-dim">
                <InfoTooltip term="Sharpe Ratio" explanation="Measures return generated per unit of risk. Scores above 1.5 indicate strong risk-adjusted performance. Higher is better.">
                  <span className="text-[9px] text-qp-text-dim">Sharpe</span>
                </InfoTooltip>
              </p>
              <p className="text-xs font-semibold text-[var(--qp-text)] font-sans">{strat.sharpeRatio}</p>
            </div>
          </div>

          {/* Pro mode: Raw JSON */}
          {mode === 'pro' && (
            <details className="mb-3">
              <summary className="text-[10px] text-qp-text-dim cursor-pointer hover:text-[var(--qp-text)] transition-colors font-sans">
                &gt; RAW_STRATEGY_JSON
              </summary>
              <pre className="mt-2 p-2 bg-qp-bg rounded-lg border border-qp-border text-[10px] text-qp-text-dim font-mono overflow-x-auto">
{JSON.stringify(strat, null, 2)}
              </pre>
            </details>
          )}

          <button
            onClick={onOpenBrokerModal}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-semibold hover:bg-zinc-800/60 transition-smooth cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Deploy Strategy Live
          </button>
        </div>
      ))}
    </div>
  );
}

/* ─── Main Export ─── */
export default function StrategyControlTower({
  onOpenBrokerModal: propOnOpenBrokerModal,
  onOpenPrivateTerminal: propOnOpenPrivateTerminal,
}: {
  onOpenBrokerModal?: () => void;
  onOpenPrivateTerminal?: () => void;
}) {
  const { openBrokerModal: contextOpenBrokerModal, openPrivateTerminal: contextOpenPrivateTerminal } = useDashboard();
  const onOpenBrokerModal = propOnOpenBrokerModal || contextOpenBrokerModal;
  const onOpenPrivateTerminal = propOnOpenPrivateTerminal || contextOpenPrivateTerminal;

  return (
    <div className="glass-card p-4 h-full flex flex-col">
      <div className="flex items-center gap-2 mb-4">
        <Zap className="w-5 h-5 text-[var(--qp-text)]" />
        <h2 className="text-base font-bold text-qp-text">Strategy Control Tower</h2>
      </div>

      <Tabs defaultValue="ai-builder" className="flex-1 flex flex-col">
        <TabsList className="w-full bg-qp-bg rounded-lg p-1 border border-qp-border mb-4 h-auto flex">
          <TabsTrigger
            value="ai-builder"
            className="flex-1 text-xs py-2 rounded-md data-[state=active]:bg-qp-card data-[state=active]:text-[var(--qp-text)] data-[state=active]:shadow-sm text-qp-text-dim cursor-pointer"
          >
            <Brain className="w-3.5 h-3.5 mr-1.5" />
            AI Builder
          </TabsTrigger>
          <TabsTrigger
            value="visual-editor"
            className="flex-1 text-xs py-2 rounded-md data-[state=active]:bg-qp-card data-[state=active]:text-[var(--qp-text)] data-[state=active]:shadow-sm text-qp-text-dim cursor-pointer"
          >
            <GitBranch className="w-3.5 h-3.5 mr-1.5" />
            Visual Editor
          </TabsTrigger>
          <TabsTrigger
            value="saved"
            className="flex-1 text-xs py-2 rounded-md data-[state=active]:bg-qp-card data-[state=active]:text-[var(--qp-text)] data-[state=active]:shadow-sm text-qp-text-dim cursor-pointer"
          >
            <BookmarkCheck className="w-3.5 h-3.5 mr-1.5" />
            Saved
          </TabsTrigger>
        </TabsList>

        <div className="flex-1 overflow-y-auto pr-1">
          <TabsContent value="ai-builder" className="mt-0">
            <AIStrategyBuilder onOpenPrivateTerminal={onOpenPrivateTerminal} />
          </TabsContent>
          <TabsContent value="visual-editor" className="mt-0">
            <VisualStrategyEditor />
          </TabsContent>
          <TabsContent value="saved" className="mt-0">
            <SavedStrategies onOpenBrokerModal={onOpenBrokerModal} />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
