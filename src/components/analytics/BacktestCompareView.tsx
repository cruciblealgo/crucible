'use client';

import React, { useState } from 'react';
import { Plus, Play, X, BarChart3, TrendingUp, TrendingDown, RefreshCw } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';

interface VariantConfig {
  label: string;
  symbol: string;
  timeframe: string;
  stop_loss_pct: number;
  target_pct: number;
}

interface VariantResult {
  label: string;
  total_return_pct: number;
  sharpe_ratio: number;
  max_drawdown_pct: number;
  win_rate_pct: number;
  profit_factor: number;
  total_trades: number;
  equity_curve: Array<{ time: string; value: number }>;
  color: string;
  loading: boolean;
  error?: string;
}

const PALETTE = ['#A1A1AA', '#10b981', '#f59e0b'];

const DEFAULT_VARIANTS: VariantConfig[] = [
  { label: 'Variant A', symbol: 'NVDA', timeframe: '1d', stop_loss_pct: 4.0, target_pct: 10.0 },
  { label: 'Variant B', symbol: 'NVDA', timeframe: '1d', stop_loss_pct: 3.0, target_pct: 8.0 },
  { label: 'Variant C', symbol: 'SPY', timeframe: '1d', stop_loss_pct: 2.5, target_pct: 7.5 },
];

interface BacktestCompareViewProps {
  strategyId?: string;
  baseStrategyConfig?: any;
}

export default function BacktestCompareView({ strategyId, baseStrategyConfig }: BacktestCompareViewProps) {
  const [variants, setVariants] = useState<VariantConfig[]>(DEFAULT_VARIANTS.slice(0, 2));
  const [results, setResults] = useState<VariantResult[]>([]);
  const [running, setRunning] = useState(false);

  const addVariant = () => {
    if (variants.length >= 3) return;
    const next = DEFAULT_VARIANTS[variants.length];
    setVariants(prev => [...prev, { ...next, label: `Variant ${String.fromCharCode(65 + prev.length)}` }]);
  };

  const removeVariant = (idx: number) => {
    if (variants.length <= 2) return;
    setVariants(prev => prev.filter((_, i) => i !== idx));
  };

  const updateVariant = (idx: number, field: keyof VariantConfig, value: string | number) => {
    setVariants(prev => prev.map((v, i) => i === idx ? { ...v, [field]: value } : v));
  };

  const runComparison = async () => {
    setRunning(true);
    const initialResults: VariantResult[] = variants.map((v, i) => ({
      ...v,
      total_return_pct: 0,
      sharpe_ratio: 0,
      max_drawdown_pct: 0,
      win_rate_pct: 0,
      profit_factor: 0,
      total_trades: 0,
      equity_curve: [],
      color: PALETTE[i],
      loading: true,
    }));
    setResults(initialResults);

    await Promise.allSettled(variants.map(async (variant, i) => {
      try {
        const cleanSym = variant.symbol.trim().toUpperCase();
        const isUsSym = ['SPY', 'QQQ', 'NVDA', 'AAPL', 'MSFT', 'TSLA', 'AMZN', 'META', 'GOOGL', 'IWM', 'DIA', 'GLD', 'TLT'].includes(cleanSym);
        const strategySpec = {
          ...(baseStrategyConfig || {}),
          meta: {
            ...(baseStrategyConfig?.meta || {}),
            name: variant.label,
            version: '1.0.0',
            author: 'Crucible Compare',
            archetype: 'CUSTOM',
          },
          market: {
            exchange: isUsSym ? 'NASDAQ' : 'NSE',
            asset_class: 'EQUITY',
            symbols: [cleanSym],
          },
          timeframe: {
            candle_interval: variant.timeframe,
            mandatory_square_off: null,
          },
          entry_conditions: baseStrategyConfig?.entry_conditions || [{
            logic: 'AND',
            direction: 'LONG',
            conditions: [{
              indicator: 'EMA',
              params: { period: 20 },
              field: 'value',
              operator: 'CROSSES_ABOVE',
              compare_to: { indicator: 'EMA', params: { period: 50 }, field: 'value' },
            }],
          }],
          execution_legs: [{
            leg_id: 'L1',
            instrument_type: 'EQUITY',
            action: 'BUY',
            order_type: 'MARKET',
            lot_multiplier: 1,
            margin_sequence_priority: 1,
          }],
          risk_management: {
            stop_loss: { mode: 'PERCENTAGE', value: Number(variant.stop_loss_pct) || 3 },
            target_profit: { mode: 'PERCENTAGE', value: Number(variant.target_pct) || 8 },
            position_sizing: 'RISK_PERCENTAGE',
            position_size_value: 25,
          },
        };

        const res = await fetch('/api/backtest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            strategy_spec: strategySpec,
            period: '1Y',
          }),
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson?.error || `HTTP ${res.status}`);
        }
        const json = await res.json();
        const payload = json?.data || json;
        const m = payload?.metrics || {};
        const curve = Array.isArray(payload?.equityCurve)
          ? payload.equityCurve
          : Array.isArray(payload?.equity_curve)
          ? payload.equity_curve
          : [];

        setResults(prev => prev.map((r, ri) => ri === i ? {
          ...r,
          total_return_pct: Number(m.totalReturn ?? m.total_return_pct ?? payload.total_return_pct ?? 0),
          sharpe_ratio: Number(m.sharpeRatio ?? m.sharpe_ratio ?? payload.sharpe_ratio ?? 0),
          max_drawdown_pct: Math.abs(Number(m.maxDrawdown ?? m.max_drawdown_pct ?? payload.max_drawdown_pct ?? 0)),
          win_rate_pct: Number(m.winRate ?? m.win_rate_pct ?? payload.win_rate_pct ?? 0),
          profit_factor: Number(m.profitFactor ?? m.profit_factor ?? payload.profit_factor ?? 0),
          total_trades: Number(m.totalTrades ?? m.total_trades ?? payload.total_trades ?? 0),
          equity_curve: curve.map((pt: any) => ({
            time: String(pt.date || pt.time || ''),
            value: Number(pt.equity ?? pt.value ?? 0),
          })),
          loading: false,
        } : r));
      } catch (err: any) {
        setResults(prev => prev.map((r, ri) => ri === i ? {
          ...r, loading: false, error: err.message || 'Failed'
        } : r));
      }
    }));

    setRunning(false);
  };

  // Merge equity curves onto a unified time axis for the overlay chart
  const mergedEquity = React.useMemo(() => {
    if (results.length === 0 || results.every(r => r.equity_curve.length === 0)) return [];
    const maxLen = Math.max(...results.map(r => r.equity_curve.length));
    return Array.from({ length: maxLen }, (_, i) => {
      const point: Record<string, any> = { t: i };
      results.forEach(r => {
        if (r.equity_curve[i]) {
          point[r.label] = r.equity_curve[i].value;
          if (!point.date) point.date = r.equity_curve[i].time?.slice(0, 10);
        }
      });
      return point;
    });
  }, [results]);

  const hasResults = results.some(r => !r.loading && r.total_trades > 0);

  return (
    <div className="space-y-6 font-sans select-none">
      {/* Variant Configurator */}
      <div className="bg-[var(--qp-surface)] border border-qp-border/60 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-qp-border/40 pb-3">
          <h3 className="text-sm font-bold text-qp-text flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[var(--qp-text)]" />
            Parameter Variants
          </h3>
          {variants.length < 3 && (
            <button
              type="button"
              onClick={addVariant}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-bold hover:bg-zinc-800/60 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Variant
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {variants.map((v, i) => (
            <div key={i} className="bg-[var(--qp-surface)] rounded-xl border border-qp-border/40 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold" style={{ color: PALETTE[i] }}>{v.label}</span>
                {variants.length > 2 && (
                  <button type="button" onClick={() => removeVariant(i)} className="text-qp-text-dim hover:text-qp-rose cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-qp-text-dim w-20 shrink-0">Symbol</span>
                  <select
                    value={v.symbol}
                    onChange={e => updateVariant(i, 'symbol', e.target.value)}
                    className="flex-1 bg-black/40 border border-qp-border/40 rounded-lg px-2 py-1 text-qp-text text-xs focus:outline-none focus:border-[var(--qp-border)]"
                  >
                    {['NIFTY50', 'BANKNIFTY', 'FINNIFTY', 'RELIANCE', 'TCS', 'HDFCBANK'].map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-qp-text-dim w-20 shrink-0">Timeframe</span>
                  <select
                    value={v.timeframe}
                    onChange={e => updateVariant(i, 'timeframe', e.target.value)}
                    className="flex-1 bg-black/40 border border-qp-border/40 rounded-lg px-2 py-1 text-qp-text text-xs focus:outline-none focus:border-[var(--qp-border)]"
                  >
                    {['1m', '5m', '15m', '1h', '1d'].map(tf => (
                      <option key={tf} value={tf}>{tf}</option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-qp-text-dim w-20 shrink-0">Stop Loss</span>
                  <div className="flex items-center gap-1 flex-1">
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="5"
                      value={v.stop_loss_pct}
                      onChange={e => updateVariant(i, 'stop_loss_pct', parseFloat(e.target.value))}
                      className="w-full bg-black/40 border border-qp-border/40 rounded-lg px-2 py-1 text-qp-text text-xs focus:outline-none focus:border-[var(--qp-border)]"
                    />
                    <span className="text-qp-text-dim text-[10px]">%</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-qp-text-dim w-20 shrink-0">Target</span>
                  <div className="flex items-center gap-1 flex-1">
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="10"
                      value={v.target_pct}
                      onChange={e => updateVariant(i, 'target_pct', parseFloat(e.target.value))}
                      className="w-full bg-black/40 border border-qp-border/40 rounded-lg px-2 py-1 text-qp-text text-xs focus:outline-none focus:border-[var(--qp-border)]"
                    />
                    <span className="text-qp-text-dim text-[10px]">%</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={runComparison}
          disabled={running}
          className="w-full py-2.5 rounded-xl bg-[var(--qp-text)] text-[var(--qp-surface)] text-qp-bg font-bold text-xs hover:bg-[var(--qp-text)] text-[var(--qp-surface)]/90 disabled:opacity-50 transition flex items-center justify-center gap-2 shadow-lg shadow-none cursor-pointer"
        >
          {running ? (
            <><RefreshCw className="w-4 h-4 animate-spin" /> Running {variants.length} variants...</>
          ) : (
            <><Play className="w-4 h-4" /> Run Comparison ({variants.length} variants)</>
          )}
        </button>
      </div>

      {/* Results */}
      {results.length > 0 && (
        <>
          {/* Metrics comparison table */}
          <div className="bg-[var(--qp-surface)] border border-qp-border/60 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-qp-border/40">
              <h3 className="text-sm font-bold text-qp-text">Side-by-Side Metrics</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-black/40 text-qp-text-dim uppercase text-[10px] tracking-wider border-b border-qp-border/40">
                  <tr>
                    <th className="p-3 text-left">Metric</th>
                    {results.map((r, i) => (
                      <th key={i} className="p-3 text-right" style={{ color: r.color }}>{r.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-qp-border/20">
                  {[
                    { key: 'total_return_pct', label: 'Total Return', fmt: (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`, good: (v: number) => v >= 0 },
                    { key: 'sharpe_ratio', label: 'Sharpe Ratio', fmt: (v: number) => v.toFixed(2), good: (v: number) => v >= 1 },
                    { key: 'max_drawdown_pct', label: 'Max Drawdown', fmt: (v: number) => `-${Math.abs(v).toFixed(1)}%`, good: (v: number) => Math.abs(v) <= 10 },
                    { key: 'win_rate_pct', label: 'Win Rate', fmt: (v: number) => `${v.toFixed(1)}%`, good: (v: number) => v >= 50 },
                    { key: 'profit_factor', label: 'Profit Factor', fmt: (v: number) => v.toFixed(2), good: (v: number) => v >= 1 },
                    { key: 'total_trades', label: 'Total Trades', fmt: (v: number) => String(v), good: () => true },
                  ].map(({ key, label, fmt, good }) => {
                    const vals = results.map(r => (r as any)[key] as number);
                    const best = key === 'max_drawdown_pct'
                      ? Math.min(...vals.map(v => Math.abs(v)))
                      : Math.max(...vals);
                    return (
                      <tr key={key} className="hover:bg-white/[0.02] transition">
                        <td className="p-3 text-qp-text-dim font-medium">{label}</td>
                        {results.map((r, i) => {
                          if (r.loading) return <td key={i} className="p-3 text-right text-qp-text-dim">...</td>;
                          const v = (r as any)[key] as number;
                          const isBest = key === 'max_drawdown_pct'
                            ? Math.abs(v) === best
                            : v === best;
                          return (
                            <td
                              key={i}
                              className={`p-3 text-right font-bold ${
                                good(v) ? 'text-qp-emerald' : 'text-qp-rose'
                              } ${isBest ? 'underline' : ''}`}
                            >
                              {fmt(v)}
                              {isBest && <span className="ml-1 text-[9px] text-[var(--qp-text)]">★</span>}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Equity curve overlay */}
          {hasResults && mergedEquity.length > 0 && (
            <div className="bg-[var(--qp-surface)] border border-qp-border/60 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-qp-text flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[var(--qp-text)]" />
                Equity Curve Overlay
              </h3>
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={mergedEquity} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} opacity={0.6} />
                    <XAxis dataKey="date" stroke="#64748b" fontSize={10} tickLine={false} />
                    <YAxis
                      stroke="#64748b"
                      fontSize={10}
                      tickFormatter={v => `₹${(Number(v) / 1000).toFixed(0)}k`}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#090d16', borderColor: '#334155', borderRadius: '10px', fontSize: 11 }}
                      formatter={(v: any, name: any) => [`₹${Number(v).toLocaleString('en-IN')}`, String(name ?? '')]}
                    />
                    <Legend />
                    {results.map((r, i) => (
                      <Line
                        key={r.label}
                        type="monotone"
                        dataKey={r.label}
                        stroke={r.color}
                        strokeWidth={2}
                        dot={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
