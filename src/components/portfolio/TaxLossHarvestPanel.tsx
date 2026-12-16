'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  Landmark,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { TLH_PROXY_CATALOG } from '@/lib/rebalance/tlh-proxies';
import type { TaxLotInput, TlhPlanResult } from '@/lib/rebalance/tlh-engine';

interface TlhApiResponse {
  success: boolean;
  tier: string;
  canStageFullPreview: boolean;
  upgradeUrl: string;
  rebalanceId: string | null;
  approvalUrl: string | null;
  plan: TlhPlanResult;
  error?: string;
}

interface TaxLossHarvestPanelProps {
  market: 'US' | 'INDIA';
}

function parseCsvLots(csvText: string): TaxLotInput[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  const startIdx = lines[0].toLowerCase().includes('symbol') ? 1 : 0;
  const parsed: TaxLotInput[] = [];
  for (let i = startIdx; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim());
    if (cols.length < 4) continue;
    const symbol = cols[0].toUpperCase();
    const quantity = Number(cols[1]);
    const costBasisPerShare = Number(cols[2]);
    const currentPrice = Number(cols[3]);
    const acquiredAt = cols[4] ? cols[4] : undefined;
    if (symbol && Number.isFinite(quantity) && quantity > 0 && Number.isFinite(costBasisPerShare) && Number.isFinite(currentPrice)) {
      parsed.push({
        symbol,
        quantity,
        costBasisPerShare,
        currentPrice,
        acquiredAt,
        isExactLot: Boolean(acquiredAt),
      });
    }
  }
  return parsed;
}

export function TaxLossHarvestPanel({ market }: TaxLossHarvestPanelProps) {
  const [loading, setLoading] = useState(false);
  const [staging, setStaging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<TlhApiResponse | null>(null);
  const [uploadedLots, setUploadedLots] = useState<TaxLotInput[] | null>(null);
  const [customProxies, setCustomProxies] = useState<Record<string, string>>({});
  const [holdCashMode, setHoldCashMode] = useState(false);
  const [stagedApprovalUrl, setStagedApprovalUrl] = useState<string | null>(null);

  const isUS = market === 'US';
  const cur = isUS ? '$' : 'INR ';
  const locale = isUS ? 'en-US' : 'en-IN';
  const fmtMoney = (v: number) =>
    `${cur}${Number(v || 0).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const runScan = useCallback(
    async (stageForApproval = false) => {
      if (stageForApproval) setStaging(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/rebalance/tlh-preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            market,
            lots: uploadedLots ?? undefined,
            customProxies,
            holdCashMode,
            stageForApproval,
          }),
        });
        const json: TlhApiResponse = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.error || `Request failed (${res.status})`);
        }
        setData(json);
        if (json.approvalUrl) {
          setStagedApprovalUrl(json.approvalUrl);
        }
      } catch (err: any) {
        setError(err?.message || 'Unable to run Tax-Loss Harvesting scan.');
      } finally {
        setLoading(false);
        setStaging(false);
      }
    },
    [market, uploadedLots, customProxies, holdCashMode]
  );

  useEffect(() => {
    void runScan(false);
  }, [market, runScan]);

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseCsvLots(text);
    if (parsed.length === 0) {
      setError('No valid tax lots found. Expected CSV columns: symbol,quantity,costBasisPerShare,currentPrice,acquiredAt');
      return;
    }
    setUploadedLots(parsed);
    setStagedApprovalUrl(null);
  };

  const plan = data?.plan;
  const allCandidates = [
    ...(plan?.eligibleCandidates || []),
    ...(plan?.skippedCandidates || []),
  ];

  return (
    <div className="space-y-4 font-sans">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Landmark className="h-4 w-4 text-[var(--qp-text-muted)]" />
            <h2 className="text-sm font-semibold text-[var(--qp-text)]">
              Tax-Loss Harvesting Scanner ({isUS ? 'US Markets' : 'India NSE/BSE'})
            </h2>
            {plan && (
              <span className="rounded border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] px-2 py-0.5 text-[10px] font-medium text-[var(--qp-text-muted)]">
                Lot Precision: {plan.lotPrecision}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--qp-text-muted)]">
            Scans verified broker positions (Alpaca, Tradier, Public.com, Zerodha, Dhan) or imported FIFO tax lots for net-positive harvest opportunities.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] px-3 py-1.5 text-xs font-medium text-[var(--qp-text)] hover:border-[var(--qp-border-hover)] cursor-pointer transition-colors">
            <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--qp-text-muted)]" />
            <span>{uploadedLots ? `CSV Lots (${uploadedLots.length})` : 'Upload Lots CSV'}</span>
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleCsvUpload} />
          </label>

          {uploadedLots && (
            <button
              type="button"
              onClick={() => {
                setUploadedLots(null);
                setStagedApprovalUrl(null);
              }}
              className="rounded-lg border border-[var(--qp-border)] px-2.5 py-1.5 text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] cursor-pointer"
            >
              Clear CSV
            </button>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => void runScan(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] px-3 py-1.5 text-xs font-semibold text-[var(--qp-text)] hover:border-[var(--qp-border-hover)] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Scanning...' : 'Scan Connected Broker'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500">
          {error}
        </div>
      )}

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3.5">
          <div className="text-[11px] font-medium text-[var(--qp-text-muted)]">Harvestable Loss</div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-[var(--qp-text)]">
            {fmtMoney(plan?.totalHarvestableLoss || 0)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3.5">
          <div className="text-[11px] font-medium text-[var(--qp-text-muted)]">Est. Tax Savings</div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {fmtMoney(plan?.totalEstimatedTaxSavings || 0)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3.5">
          <div className="text-[11px] font-medium text-[var(--qp-text-muted)]">Est. Statutory Costs</div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-[var(--qp-text)]">
            {fmtMoney(plan?.totalEstimatedRoundTripCost || 0)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3.5">
          <div className="text-[11px] font-medium text-[var(--qp-text-muted)]">Net Tax Benefit</div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {fmtMoney(plan?.netTaxAlpha || 0)}
          </div>
        </div>
      </div>

      {/* Candidates Table */}
      <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--qp-border)] px-4 py-3">
          <h3 className="text-xs font-semibold text-[var(--qp-text)]">
            Evaluated Lots ({allCandidates.length})
          </h3>
          <label className="inline-flex items-center gap-2 text-xs text-[var(--qp-text-muted)] cursor-pointer">
            <input
              type="checkbox"
              checked={holdCashMode}
              onChange={(e) => setHoldCashMode(e.target.checked)}
              className="rounded border-[var(--qp-border)]"
            />
            <span>Hold Cash Mode (skip proxy buyback)</span>
          </label>
        </div>

        {allCandidates.length === 0 ? (
          <div className="p-6 text-center text-xs text-[var(--qp-text-muted)]">
            No unrealized loss lots detected in the current scan. Connect a verified broker or upload a CSV of open tax lots to evaluate candidates.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/50 text-[11px] font-medium text-[var(--qp-text-muted)]">
                <tr>
                  <th className="px-4 py-2.5">Holding</th>
                  <th className="px-4 py-2.5">Proxy Swap</th>
                  <th className="px-4 py-2.5 text-right">Unrealized Loss</th>
                  <th className="px-4 py-2.5">Guard Status</th>
                  <th className="px-4 py-2.5 text-right">Net Benefit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qp-border)] tabular-nums">
                {allCandidates.map((cand) => {
                  const proxyOptions = TLH_PROXY_CATALOG[cand.symbol] || [];
                  const selectedProxy = holdCashMode
                    ? 'CASH'
                    : customProxies[cand.symbol] || cand.proxy?.proxySymbol || 'CASH';

                  return (
                    <tr key={`${cand.symbol}-${cand.acquiredAt || 'avg'}`} className="hover:bg-[var(--qp-bg-secondary)]/25">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[var(--qp-text)]">{cand.symbol}</div>
                        <div className="text-[11px] text-[var(--qp-text-muted)]">
                          {cand.quantity} sh · {cand.taxTerm === 'LONG_TERM' ? 'LTCG' : 'STCG'} ({(cand.taxRateUsed * 100).toFixed(1)}%)
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`Proxy swap for ${cand.symbol}`}
                          disabled={holdCashMode}
                          value={selectedProxy}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === 'CASH') {
                              setHoldCashMode(true);
                            } else {
                              setCustomProxies((prev) => ({ ...prev, [cand.symbol]: val }));
                            }
                          }}
                          className="rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2 py-1 text-xs text-[var(--qp-text)]"
                        >
                          {proxyOptions.map((opt) => (
                            <option key={opt.proxySymbol} value={opt.proxySymbol}>
                              {opt.proxySymbol} ({Math.round(opt.correlation * 100)}% corr)
                            </option>
                          ))}
                          <option value="CASH">Hold Cash</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-[var(--qp-text)]">
                        {fmtMoney(cand.unrealizedLoss)}
                      </td>
                      <td className="px-4 py-3">
                        {cand.washSaleBlocked ? (
                          <span className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-500">
                            <AlertTriangle className="h-3 w-3" />
                            Wash-Sale Blocked
                          </span>
                        ) : cand.sameDayDeliveryBlocked ? (
                          <span className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-500">
                            <AlertTriangle className="h-3 w-3" />
                            Same-Day Delivery Blocked
                          </span>
                        ) : !cand.eligible ? (
                          <span className="inline-flex items-center gap-1 rounded border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] px-2 py-0.5 text-[11px] text-[var(--qp-text-muted)]" title={cand.skipReason || ''}>
                            Below Hurdle
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" />
                            {isUS ? 'Wash-Sale Clear' : 'Same-Day Delivery Clear'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                        {cand.eligible ? fmtMoney(cand.netBenefit) : 'Skipped'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Tier Gating: Starter Upgrade CTA vs Pro/Institutional Paired Legs & 2FA Staging */}
      {data && !data.canStageFullPreview ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--qp-text)]">
              <Sparkles className="h-4 w-4 text-amber-500" />
              <span>Upgrade to Pro Trader for Paired SELL/BUY Legs &amp; 1-Click 2FA Staging</span>
            </div>
            <p className="text-xs text-[var(--qp-text-muted)]">
              Starter accounts include read-only TLH opportunity scans. Pro Trader unlocks paired proxy trade generation and non-custodial 2FA execution staging.
            </p>
          </div>
          <Link
            href="/billing"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--qp-text)] px-4 py-2 text-xs font-semibold text-[var(--qp-surface)] transition hover:opacity-90"
          >
            <span>Upgrade to Pro</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : (
        plan &&
        plan.pairedTradeLegs.length > 0 && (
          <div className="space-y-3 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[var(--qp-text)]">
                Paired Harvest Trade Legs ({plan.pairedTradeLegs.length})
              </h3>
              <button
                type="button"
                disabled={staging}
                onClick={() => void runScan(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{staging ? 'Staging...' : 'Stage for 2FA Approval'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {plan.pairedTradeLegs.map((leg, idx) => (
                <div
                  key={`${leg.symbol}-${leg.side}-${idx}`}
                  className="flex items-center justify-between rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] px-3 py-2 text-xs tabular-nums"
                >
                  <div>
                    <span className={`font-semibold ${leg.side === 'SELL' ? 'text-rose-500' : 'text-emerald-500'}`}>
                      {leg.side}
                    </span>{' '}
                    <span className="font-semibold text-[var(--qp-text)]">{leg.symbol}</span>
                  </div>
                  <div className="text-[var(--qp-text-muted)]">
                    {leg.quantity} sh · {fmtMoney(leg.estimatedValue)}
                  </div>
                </div>
              ))}
            </div>

            {stagedApprovalUrl && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                <span className="font-medium text-emerald-700 dark:text-emerald-300">
                  Harvest basket staged. Complete 1-click 2FA confirmation to execute.
                </span>
                <a
                  href={stagedApprovalUrl}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300 underline"
                >
                  <span>Open 2FA Approval</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </a>
              </div>
            )}
          </div>
        )
      )}

      {/* Warnings & Software-Only Disclosure */}
      <div className="space-y-1.5 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/40 p-3.5 text-[11px] text-[var(--qp-text-muted)]">
        {plan?.warnings?.map((w) => (
          <p key={w}>{w}</p>
        ))}
        <p>{plan?.taxDisclosure || 'Software-Only & Non-Tax-Advice Disclosure: Crucible provides automated quantitative calculations for informational purposes only and is not a CPA, tax advisor, SEBI-registered advisor, or SEC RIA.'}</p>
      </div>
    </div>
  );
}
