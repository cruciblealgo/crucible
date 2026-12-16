'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Send,
  Mail,
} from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';

interface RiskAlertItem {
  id: string;
  severity: 'warning' | 'positive' | 'info';
  category: string;
  title: string;
  detail: string;
  metric: string;
}

interface MacroScenarioRow {
  sym: string;
  driver: string;
  beta: string;
  direction: string;
  shock: string;
  positive: boolean;
}

const RISK_ALERTS: RiskAlertItem[] = [
  {
    id: 'hhi-concentration',
    severity: 'warning',
    category: 'HHI Concentration',
    title: '2.6 effective independent bets across 11 holdings',
    detail: '4 banking holdings (HDFCBANK, ICICIBANK, SBIN, KOTAKBANK) share 0.88 pairwise correlation.',
    metric: '0.88 corr',
  },
  {
    id: 'gold-decorrelator',
    severity: 'positive',
    category: 'Hedge Cushion',
    title: 'GOLDBEES offsets equity drawdown variance',
    detail: 'Maintains -0.12 correlation to domestic equity beta, absorbing historical shock drawdowns.',
    metric: '-0.12 corr',
  },
  {
    id: 'sec-111a-harvest',
    severity: 'info',
    category: 'Sec 111A Ledger',
    title: 'Tax-loss harvesting offset available (TCS, HDFCBANK, TATAMOTORS)',
    detail: 'Statistical proxies (INFY 92%, ICICIBANK 89%, M&M 86%) preserve factor exposure at 20% STCG.',
    metric: '+₹4,820',
  },
];

const MACRO_SCENARIOS: MacroScenarioRow[] = [
  { sym: 'RELIANCE', driver: 'Brent Crude ($84.20, +3.8%)', beta: '+0.38', direction: 'Tailwind', shock: '+₹2,400 (+0.8%)', positive: true },
  { sym: 'INFY', driver: 'US 10Y Yield (4.38%, +6 bps)', beta: '-0.42', direction: 'Valuation Drag', shock: '-₹1,650 (-0.9%)', positive: false },
  { sym: 'TCS', driver: 'US Tech Spending', beta: '-0.35', direction: 'Mild Pressure', shock: '-₹1,200 (-0.6%)', positive: false },
  { sym: 'HDFCBANK', driver: 'Domestic Liquidity', beta: '+0.95', direction: 'Neutral', shock: '+₹850 (+0.2%)', positive: true },
  { sym: 'GOLDBEES', driver: 'DXY (104.25, +0.2%)', beta: '-0.18', direction: 'Safe-Haven', shock: '+₹450 (+0.3%)', positive: true },
];

export function PortfolioHealthGuardian() {
  const [digestWindow, setDigestWindow] = useState<'morning' | 'evening'>('morning');
  const [testEmailSending, setTestEmailSending] = useState(false);
  const [testEmailSent, setTestEmailSent] = useState(false);
  const [testEmailError, setTestEmailError] = useState<string | null>(null);

  const handleSendTestBriefing = async () => {
    triggerHaptic('heavy');
    setTestEmailSending(true);
    setTestEmailSent(false);
    setTestEmailError(null);
    try {
      const res = await fetch('/api/portfolio/guardian-briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: digestWindow }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          res.status === 401
            ? 'Sign in required to dispatch a test briefing.'
            : res.status === 403
              ? 'Superadmin access required for test briefing dispatch.'
              : data.error || `Dispatch failed (${res.status})`;
        setTestEmailError(msg);
        return;
      }
      setTestEmailSent(true);
      setTimeout(() => setTestEmailSent(false), 5000);
    } catch (err: any) {
      setTestEmailError(err?.message || 'Network error while dispatching briefing.');
    } finally {
      setTestEmailSending(false);
    }
  };

  return (
    <div className="space-y-6 font-sans select-none w-full">
      {/* ── PART 1: Daily Digest Settings & Test Send Row ── */}
      <div className="rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] divide-y divide-[var(--qp-border)]">
        <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Mail className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
              <h2 className="text-sm font-semibold text-[var(--qp-text)] tracking-tight">
                Daily Digest Briefing
              </h2>
              <span className="text-[10px] font-sans px-1.5 py-0.5 rounded border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text-dim)]">
                Illustrative · Non-Advisory
              </span>
            </div>
            <p className="text-xs text-[var(--qp-text-muted)]">
              Automated pre-market macro sensitivity (08:15 IST) and post-market Brinson attribution (16:00 IST).
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <div className="flex items-center rounded border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] p-0.5">
              <button
                type="button"
                onClick={() => setDigestWindow('morning')}
                className={`px-2.5 py-1 rounded text-xs font-sans transition-colors cursor-pointer ${
                  digestWindow === 'morning'
                    ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold border border-[var(--qp-border)]'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
                }`}
              >
                08:15 Pre-Market
              </button>
              <button
                type="button"
                onClick={() => setDigestWindow('evening')}
                className={`px-2.5 py-1 rounded text-xs font-sans transition-colors cursor-pointer ${
                  digestWindow === 'evening'
                    ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold border border-[var(--qp-border)]'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
                }`}
              >
                16:00 EOD
              </button>
            </div>

            <button
              type="button"
              onClick={handleSendTestBriefing}
              disabled={testEmailSending}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:border-[var(--qp-border-hover)] text-[var(--qp-text)] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {testEmailSending
                  ? 'Sending...'
                  : testEmailSent
                    ? 'Briefing Sent'
                    : 'Send Test'}
              </span>
            </button>
          </div>
        </div>

        {testEmailError && (
          <div className="px-4 py-2.5 bg-rose-500/5 text-xs text-rose-500 flex items-center justify-between gap-2">
            <span>{testEmailError}</span>
            <button
              type="button"
              onClick={() => setTestEmailError(null)}
              className="opacity-70 hover:opacity-100 cursor-pointer"
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}
      </div>

      {/* ── PART 2: Active Risk Alerts & Scenarios List ── */}
      <div className="space-y-4">
        {/* Active Risk Alerts */}
        <div className="rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/60 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--qp-text)] tracking-tight">
              Active Risk Alerts
            </h3>
            <span className="text-[11px] font-sans text-[var(--qp-text-dim)] tabular-nums">
              {RISK_ALERTS.length} signals
            </span>
          </div>

          <div className="divide-y divide-[var(--qp-border)]">
            {RISK_ALERTS.map((alert) => (
              <div
                key={alert.id}
                className="px-4 py-3 flex items-start justify-between gap-4 hover:bg-[var(--qp-surface-hover)] transition-colors"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  {alert.severity === 'warning' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-sans uppercase tracking-wider px-1.5 py-0.5 rounded border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)]">
                        {alert.category}
                      </span>
                      <span className="text-xs font-medium text-[var(--qp-text)]">
                        {alert.title}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--qp-text-muted)]">
                      {alert.detail}
                    </p>
                  </div>
                </div>

                <span
                  className={`text-xs font-sans font-semibold tabular-nums shrink-0 ${
                    alert.severity === 'warning' ? 'text-amber-500' : 'text-emerald-500'
                  }`}
                >
                  {alert.metric}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Overnight Macro Sensitivity Scenarios */}
        <div className="rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/60 flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[var(--qp-text)] tracking-tight">
              Overnight Macro Scenarios (3Y Rolling OLS)
            </h3>
            <span className="text-xs font-sans font-semibold tabular-nums text-emerald-500">
              Net Est. +₹850 (+0.17%)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--qp-border)] text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)]">
                  <th className="py-2 pl-4 pr-2 font-medium">Holding</th>
                  <th className="py-2 px-2 font-medium">Macro Driver</th>
                  <th className="py-2 px-2 font-medium text-right">Beta (β)</th>
                  <th className="py-2 px-2 font-medium hidden sm:table-cell">Regime</th>
                  <th className="py-2 pl-2 pr-4 font-medium text-right">Est. Shock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qp-border)]">
                {MACRO_SCENARIOS.map((row) => (
                  <tr
                    key={row.sym}
                    className="hover:bg-[var(--qp-surface-hover)] transition-colors text-xs"
                  >
                    <td className="py-2.5 pl-4 pr-2 font-sans font-semibold text-[var(--qp-text)]">
                      {row.sym}
                    </td>
                    <td className="py-2.5 px-2 text-[var(--qp-text-muted)]">
                      {row.driver}
                    </td>
                    <td className="py-2.5 px-2 text-right font-sans tabular-nums text-[var(--qp-text)]">
                      {row.beta}
                    </td>
                    <td className="py-2.5 px-2 hidden sm:table-cell">
                      <span className="px-1.5 py-0.5 rounded border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[10px] font-sans text-[var(--qp-text-muted)]">
                        {row.direction}
                      </span>
                    </td>
                    <td
                      className={`py-2.5 pl-2 pr-4 text-right font-sans font-semibold tabular-nums ${
                        row.positive ? 'text-emerald-500' : 'text-amber-500'
                      }`}
                    >
                      {row.shock}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ── Statutory Disclaimer ── */}
      <p className="text-[11px] text-[var(--qp-text-dim)] leading-relaxed">
        <strong>SEBI Regulatory Disclaimer:</strong> Crucible Technologies Private Limited provides self-directed quantitative computing software and statistical scenario modeling. Crucible is not a SEBI-registered Investment Adviser (RIA) or Research Analyst (RA). Order execution is non-custodial and initiated solely by the user.
      </p>
    </div>
  );
}

export default PortfolioHealthGuardian;
