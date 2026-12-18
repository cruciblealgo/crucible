'use client';

import React, { useMemo } from 'react';
import { CheckCircle2, Database, FileClock, ShieldCheck } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

function numeric(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function IndiaPortfolioResearchResult({ result }: { result: any }) {
  if (!result) return null;
  const metrics = result.metrics || {};
  const chart = useMemo(() => {
    const points = (result.equity_curve || []).map((point: any) => ({ date: point.date, equity: numeric(point.equity) }));
    const initial = points[0]?.equity || 0;
    let peak = initial;
    return points.map((point: any) => {
      peak = Math.max(peak, point.equity);
      return { ...point, drawdown: peak > 0 ? (point.equity / peak - 1) * 100 : 0 };
    });
  }, [result.equity_curve]);
  const proposals = result.proposals || [];
  const isUS = result.currency === 'USD';
  const cur = isUS ? '$' : '₹';
  const locale = isUS ? 'en-US' : 'en-IN';
  const fmtMoney = (v: unknown) => `${cur}${Number(v || 0).toLocaleString(locale, { maximumFractionDigits: 2 })}`;

  return (
    <section aria-label="Portfolio backtest result" className="space-y-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-500" /><h3 className="font-bold text-[var(--qp-text)]">Portfolio Backtest Result</h3></div>
        <span className="text-[10px] font-medium text-[var(--qp-text-muted)]">{result.data_source || result.engine}</span>
      </div>
      <p className="text-[11px] leading-5 text-[var(--qp-text-muted)]">
        {result.policy_execution_note || 'Deterministic historical simulation using daily OHLC bars, next-session conservative limits, whole-share fills, and estimated transaction costs. Not broker evidence or live performance.'}
      </p>
      {result.policy_summary?.mode === 'TAX_LOSS_HARVEST_AUDIT' && (
        <div className="grid grid-cols-3 gap-2 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/60 p-2.5 text-[11px]">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--qp-text-dim)]">Harvested Legs</div>
            <div className="font-semibold tabular-nums text-[var(--qp-text)]">
              {Number(result.policy_summary.eligible_candidates ?? 0)}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--qp-text-dim)]">Harvestable Loss</div>
            <div className="font-semibold tabular-nums text-[var(--qp-text)]">
              {Number(result.policy_summary.total_harvestable_loss ?? 0).toLocaleString(undefined, {
                maximumFractionDigits: 2,
              })}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--qp-text-dim)]">Net Tax Alpha</div>
            <div className="font-semibold tabular-nums text-emerald-600">
              {Number(result.policy_summary.net_tax_alpha ?? 0).toLocaleString(undefined, {
                maximumFractionDigits: 2,
              })}
            </div>
          </div>
        </div>
      )}
      {result.computed_weights && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/60 p-2.5 text-[11px]">
          <span className="font-semibold text-[var(--qp-text)] mr-1">Simulated Allocation:</span>
          {Object.entries<number>(result.computed_weights).map(([sym, pct]) => (
            <span key={sym} className="rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] px-2 py-0.5 tabular-nums text-[var(--qp-text)]">
              {sym} {pct}%{result.asset_volatilities?.[sym] ? ` (Vol ${result.asset_volatilities[sym]}%)` : ''}
            </span>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        <Metric label="Final equity" value={fmtMoney(result.final_equity)} />
        <Metric label="Total return" value={`${metrics.total_return_pct ?? '—'}%`} />
        <Metric label="CAGR" value={metrics.annualized_return_pct == null ? '—' : `${metrics.annualized_return_pct}%`} />
        <Metric label="Sharpe (0% RF)" value={metrics.sharpe_zero_risk_free == null ? '—' : String(metrics.sharpe_zero_risk_free)} />
        <Metric label="Volatility" value={`${metrics.annualized_volatility_pct ?? '—'}%`} />
        <Metric label="Max drawdown" value={`${metrics.max_drawdown_pct ?? '—'}%`} />
        <Metric label="Total fees" value={fmtMoney(result.total_fees)} />
      </div>
      <div className="h-64 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chart} margin={{ top: 8, right: 12, left: 8, bottom: 0 }}>
            <defs><linearGradient id="portfolioEquity" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#10b981" stopOpacity={0.35} /><stop offset="100%" stopColor="#10b981" stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.15} />
            <XAxis dataKey="date" minTickGap={40} tick={{ fontSize: 10 }} />
            <YAxis domain={['auto', 'auto']} tick={{ fontSize: 10 }} tickFormatter={(value: number) => `${cur}${Math.round(value).toLocaleString(locale)}`} width={80} />
            <Tooltip formatter={(value: any, name: any) => name === 'equity' ? [fmtMoney(value), 'Equity'] : [`${Number(value).toFixed(3)}%`, 'Drawdown']} />
            <Area type="monotone" dataKey="equity" stroke="#10b981" fill="url(#portfolioEquity)" strokeWidth={2} isAnimationActive={false} />
            <Line type="monotone" dataKey="drawdown" stroke="#f43f5e" strokeWidth={1} dot={false} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="max-h-56 overflow-y-auto rounded-lg border border-[var(--qp-border)]">
        <table className="w-full text-left text-[10px] tabular-nums"><thead className="bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)]"><tr><th className="p-2">Session</th><th className="p-2">Equity</th><th className="p-2">Cash</th><th className="p-2">Drawdown</th></tr></thead>
          <tbody>{chart.map((point: any) => <tr key={point.date} className="border-t border-[var(--qp-border)]"><td className="p-2">{point.date}</td><td className="p-2">{fmtMoney(point.equity)}</td><td className="p-2">{result.daily.find((day: any) => day.session_date === point.date)?.cash != null ? fmtMoney(result.daily.find((day: any) => day.session_date === point.date)?.cash) : '—'}</td><td className="p-2">{point.drawdown.toFixed(3)}%</td></tr>)}</tbody>
        </table>
      </div>
      <div className="space-y-1 text-[10px] text-[var(--qp-text-muted)]">
        <p className="flex items-center gap-1.5"><Database className="h-3 w-3" /> {result.period.sessions} sessions · warmup {result.period.warmup}</p>
        <p className="flex items-center gap-1.5"><ShieldCheck className="h-3 w-3" /> Coverage {result.coverage.covered}/{result.coverage.expected} listing-session checks</p>
        <p className="flex items-center gap-1.5 break-all"><FileClock className="h-3 w-3 shrink-0" /> Result {result.result_hash}</p>
      </div>
      <details open={proposals.length > 0}><summary className="cursor-pointer font-semibold text-[var(--qp-text)]">Rebalance schedule ({proposals.length}) and fills ({result.fills.length})</summary>
        <div className="mt-2 space-y-3">
          {proposals.map((entry: any) => <div key={entry.proposal_id} className="rounded border border-[var(--qp-border)] p-2">
            <p className="text-[10px] tabular-nums text-[var(--qp-text-muted)]">{entry.decision_at} · {entry.reason}</p>
            <div className="mt-1 overflow-x-auto"><table className="w-full text-[10px] tabular-nums"><tbody>{entry.proposal.legs.map((leg: any) => <tr key={leg.leg_id} className="border-t border-[var(--qp-border)]"><td className="p-1.5">{leg.tradingsymbol}</td><td className="p-1.5">{leg.side || 'HOLD'}</td><td className="p-1.5">{leg.quantity}</td><td className="p-1.5">{leg.limit_price ? fmtMoney(leg.limit_price) : '—'}</td><td className="p-1.5">{leg.blocked_reason_codes.join(', ') || 'READY'}</td></tr>)}</tbody></table></div>
          </div>)}
          <div className="overflow-x-auto"><table className="w-full text-[10px] tabular-nums"><thead className="bg-[var(--qp-bg-secondary)]"><tr><th className="p-2">Time</th><th className="p-2">Asset</th><th className="p-2">Side</th><th className="p-2">Qty</th><th className="p-2">Fill price</th><th className="p-2">Fee</th></tr></thead><tbody>{result.fills.map((fill: any) => <tr key={fill.fill_id} className="border-t border-[var(--qp-border)]"><td className="p-2">{fill.filled_at}</td><td className="p-2">{fill.listing_id}</td><td className="p-2">{fill.side}</td><td className="p-2">{fill.quantity}</td><td className="p-2">{fmtMoney(fill.fill_price)}</td><td className="p-2">{fmtMoney(fill.fee)}</td></tr>)}</tbody></table></div>
        </div>
      </details>
      <details><summary className="cursor-pointer font-semibold text-[var(--qp-text)]">Final positions and evidence</summary>
        <pre className="mt-2 max-h-56 overflow-auto rounded bg-[var(--qp-bg-secondary)] p-2 text-[10px]">{JSON.stringify({ positions: result.positions, open_intents: result.open_intents, dormant_intents: result.dormant_intents }, null, 2)}</pre>
      </details>
    </section>
  );
}
function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] p-2"><span className="block text-[10px] text-[var(--qp-text-muted)]">{label}</span><strong className="mt-1 block font-sans text-[var(--qp-text)]">{value}</strong></div>;
}
