'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Check, ChevronDown, ChevronUp, ExternalLink, Loader2, Play, RefreshCw, ShieldCheck } from 'lucide-react';
import { deployIndiaPortfolioProposal, fetchIndiaResearchReleases, runIndiaPortfolioResearch, type IndiaResearchReleaseOption } from '@/lib/universe/portfolio-client';
import { IndiaPortfolioResearchResult } from '@/components/portfolio/IndiaPortfolioResearchResult';
import { conditionalRootOf, createConditionalTree, portfolioPolicy } from './conditional-tree';
import { isPortfolioBalanced } from './mutations';
import { formatMarketMoney } from '@/lib/market-currency';
import './portfolio-workspace.css';

interface PortfolioWorkspaceProps {
  strategy: any;
  onStrategyUpdated: (strategy: any) => void;
}

interface LiveQuoteEntry {
  symbol: string;
  price: number;
  changePct?: number | null;
  source?: string;
}

interface LiveSizingRow {
  sym: string;
  name: string;
  weightPct: number;
  allocatedAmount: number;
  livePrice: number | null;
  changePct: number | null;
  wholeUnits: number | null;
}

export default function PortfolioWorkspace({ strategy, onStrategyUpdated }: PortfolioWorkspaceProps) {
  const router = useRouter();
  const isUS = Boolean(['NYSE', 'NASDAQ', 'NYSE_ARCA', 'NYSE_AMERICAN', 'BATS'].includes(strategy.market?.exchange) || String(strategy.schema_version || '').includes('US'));
  const [releases, setReleases] = useState<IndiaResearchReleaseOption[]>([]);
  const [selectedReleaseId, setSelectedReleaseId] = useState('');
  const [period, setPeriod] = useState({ start_date: '', end_date: '', warmup_date: '' });
  const [lookbackRange, setLookbackRange] = useState<'1y' | '2y' | '5y'>('2y');
  const [loadingReleases, setLoadingReleases] = useState(!isUS);
  const [researchResult, setResearchResult] = useState<any>(null);
  const [deployment, setDeployment] = useState<{reviewed?: boolean; handoff?: any; selectedBroker?: string; executionResult?: any} | null>(null);
  const [deploying, setDeploying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [releaseError, setReleaseError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [revision, setRevision] = useState<{ strategy_id: string; revision: number } | null>(null);
  const [liveQuotes, setLiveQuotes] = useState<Record<string, LiveQuoteEntry>>({});
  const [quotesLoading, setQuotesLoading] = useState(false);
  const runSequence = useRef(0);
  const lastInputSignature = useRef('');
  const conditional = Boolean(conditionalRootOf(strategy));

  const portfolioAssets = useMemo(
    () => (Array.isArray(strategy.portfolio_assets) ? strategy.portfolio_assets : []),
    [strategy.portfolio_assets]
  );
  const assetsSignature = useMemo(
    () =>
      JSON.stringify(
        portfolioAssets.map((a: any) => ({
          sym: String(a.sym || a.symbol || '').trim().toUpperCase(),
          weightPct: Number(a.weightPct || 0),
        }))
      ),
    [portfolioAssets]
  );
  const [confirmedSignature, setConfirmedSignature] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const drawerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOpenBasket = () => {
      setIsExpanded(true);
      setTimeout(() => drawerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80);
    };
    window.addEventListener('crucible_open_portfolio_basket', onOpenBasket);
    return () => window.removeEventListener('crucible_open_portfolio_basket', onOpenBasket);
  }, []);
  const selfDirectedConfirmed = portfolioAssets.length > 0 && confirmedSignature === assetsSignature;
  const targetCapital = Number(strategy.risk_management?.initial_capital || (isUS ? 25000 : 500000));

  const fetchLiveMarketQuotes = useCallback(async () => {
    const syms = portfolioAssets
      .map((a: any) => String(a.sym || a.symbol || '').trim().toUpperCase())
      .filter(Boolean);
    if (syms.length === 0) return;

    setQuotesLoading(true);
    try {
      const res = await fetch(
        `/api/market/live-feed?symbols=${encodeURIComponent(syms.join(','))}&market=${isUS ? 'us' : 'india'}`,
        { cache: 'no-store' }
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        const merged: Record<string, LiveQuoteEntry> = {};
        if (json.ticks && typeof json.ticks === 'object') {
          for (const [sym, tick] of Object.entries<any>(json.ticks)) {
            if (tick?.ltp > 0) {
              merged[sym.toUpperCase()] = { symbol: sym.toUpperCase(), price: Number(tick.ltp), source: tick.broker || 'STREAM' };
            }
          }
        }
        if (json.publicQuotes && typeof json.publicQuotes === 'object') {
          for (const [sym, q] of Object.entries<any>(json.publicQuotes)) {
            if (!merged[sym.toUpperCase()] && q?.price > 0) {
              merged[sym.toUpperCase()] = {
                symbol: sym.toUpperCase(),
                price: Number(q.price),
                changePct: q.changePct ?? null,
                source: q.source || 'LIVE_QUOTE',
              };
            }
          }
        }
        setLiveQuotes(merged);
      }
    } catch {
      // Live feed unavailable — omit stale quote fallback
    } finally {
      setQuotesLoading(false);
    }
  }, [portfolioAssets, isUS]);

  useEffect(() => {
    void fetchLiveMarketQuotes();
  }, [fetchLiveMarketQuotes]);

  const signature = JSON.stringify({ strategy, selectedReleaseId, period, lookbackRange });
  const [runningSignature, setRunningSignature] = useState<string | null>(null);
  const activeResult = researchResult?.inputSignature === signature ? researchResult : null;
  const isRunning = running && runningSignature === signature;

  useEffect(() => {
    runSequence.current += 1;
    lastInputSignature.current = signature;
  }, [signature]);
  function invalidate(nextSignature = signature) {
    runSequence.current += 1;
    lastInputSignature.current = nextSignature;
    setResearchResult(null);
    setDeployment(null);
    setError(null);
    setRunning(false);
  }

  useEffect(() => {
    if (isUS) return;
    let active = true;
    void fetchIndiaResearchReleases().then(items => {
      if (!active) return;
      setReleases(items);
      if (items[0]) {
        setSelectedReleaseId(current => current || `${items[0].dataset_id}:${items[0].release_hash}`);
        setPeriod(current => ({ ...current, end_date: current.end_date || items[0].period_end }));
      }
    }).catch(reason => { if (active) setReleaseError(reason instanceof Error ? reason.message : 'Verified releases could not be loaded.'); }).finally(() => { if (active) setLoadingReleases(false); });
    return () => { active = false; };
  }, [isUS]);

  const selectedRelease = releases.find(item => `${item.dataset_id}:${item.release_hash}` === selectedReleaseId);
  const listings = useMemo(() => selectedRelease?.listing_records || [], [selectedRelease]);
  const totalWeight = (strategy.portfolio_assets || []).reduce((sum: number, asset: any) => sum + Number(asset.weightPct || 0), 0);
  const reserve = Number(portfolioPolicy(strategy)?.cash_reserve_weight || 0) * 100;
  const balanced = isPortfolioBalanced(strategy);
  const canRunLive = balanced && portfolioAssets.length > 0 && !isRunning;
  const canRunRelease = balanced && listings.length > 0 && Boolean(selectedRelease) && Boolean(period.start_date) && Boolean(period.end_date) && Boolean(period.warmup_date) && !isUS && !isRunning;

  async function runLiveBacktest() {
    if (!canRunLive) return;
    const sequence = ++runSequence.current;
    const requestSignature = signature;
    setRunning(true);
    setRunningSignature(requestSignature);
    setError(null);
    setResearchResult(null);
    setDeployment(null);
    try {
      const rawCadence = String(strategy.rebalance_cadence || portfolioPolicy(strategy)?.cadence || 'MONTHLY').toUpperCase();
      const cadence: 'MONTHLY' | 'QUARTERLY' | 'ANNUAL' =
        rawCadence === 'ANNUAL' ? 'ANNUAL' : rawCadence === 'QUARTERLY' ? 'QUARTERLY' : 'MONTHLY';
      const driftTolerancePct = Number(
        strategy.drift_tolerance_pct ??
        (portfolioPolicy(strategy)?.drift_tolerance_weight ? Number(portfolioPolicy(strategy).drift_tolerance_weight) * 100 : 5)
      );
      const policyMeta = strategy.policy_rule || strategy._policy;
      const response = await fetch('/api/portfolio/live-backtest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assets: portfolioAssets.map((a: any) => ({
            sym: String(a.sym || a.symbol || '').trim().toUpperCase(),
            name: a.name,
            weightPct: Number(a.weightPct || 0),
            category: a.category,
          })),
          cadence,
          driftTolerancePct: Number.isFinite(driftTolerancePct) ? driftTolerancePct : 5,
          cashReservePct: reserve,
          initialCapital: targetCapital,
          lookbackRange,
          isUS,
          policyMethod: policyMeta?.method || policyMeta?.id,
          exampleId: policyMeta?.exampleId,
          trendShield: Boolean(policyMeta?.trendShield || strategy.trend_shield_enabled || conditional),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result?.success) {
        throw new Error(result?.error || 'Live historical portfolio backtest failed.');
      }
      if (sequence !== runSequence.current || lastInputSignature.current !== requestSignature) return;
      setResearchResult({ ...result, inputSignature: requestSignature });
    } catch (reason) {
      if (sequence === runSequence.current) {
        setError(reason instanceof Error ? reason.message : 'Live historical portfolio backtest failed.');
      }
    } finally {
      if (sequence === runSequence.current) setRunning(false);
    }
  }


  function convertToConditional() {
    const assets = strategy.portfolio_assets || [];
    if (assets.length < 1) { setError('Add at least one fixed portfolio asset before creating a conditional tree.'); return; }
    const first = assets[0];
    const root = createConditionalTree(first.listing_id || first.sym);
    const reserve = Number(portfolioPolicy(strategy)?.cash_reserve_weight || 0);
    const fallbackWeight = (1 - reserve).toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
    if (root.type === 'if' && root.then.type === 'allocation' && root.else.type === 'allocation') {
      root.then.assets = assets.map((asset: { listing_id?: string; sym?: string; weightPct?: number }) => ({ listing_id: asset.listing_id || asset.sym || '', target_weight: String(Number(asset.weightPct || 0) / 100) }));
      root.else.assets = [{ listing_id: first.listing_id || first.sym || '', target_weight: fallbackWeight }];
    }
    onStrategyUpdated({ ...strategy, conditional_root: root });
  }

  async function runResearch() {
    if (!selectedRelease || !canRunRelease) return;
    const sequence = ++runSequence.current;
    const requestSignature = signature;
    setRunning(true);
    setRunningSignature(signature);
    setError(null);
    setResearchResult(null);
    setDeployment(null);
    try {
      const result = await runIndiaPortfolioResearch({
        strategy,
        release: selectedRelease,
        period,
        initialCapital: String(strategy.risk_management?.initial_capital || 500000),
        existingRevision: revision || undefined,
        parentRevision: revision?.revision ?? null,
      });
      if (sequence !== runSequence.current || lastInputSignature.current !== requestSignature) return;
      setResearchResult({ ...result, __listings: selectedRelease.listing_records, inputSignature: requestSignature });
      if (result.revision) setRevision({ strategy_id: result.revision.strategy_id, revision: result.revision.revision });
    } catch (reason) {
      if (sequence === runSequence.current) setError(reason instanceof Error ? reason.message : 'Portfolio research failed.');
    } finally {
      if (sequence === runSequence.current) setRunning(false);
    }
  }

  const latestProposal = activeResult?.proposals?.at(-1)?.proposal;

  const liveSizingRows = useMemo<LiveSizingRow[]>(() => {
    return portfolioAssets.map((asset: any) => {
      const sym = String(asset.sym || asset.symbol || '').trim().toUpperCase();
      const weightPct = Number(asset.weightPct || 0);
      const allocatedAmount = (targetCapital * weightPct) / 100;
      const liveQuote = liveQuotes[sym];
      const livePrice = liveQuote?.price && liveQuote.price > 0 ? liveQuote.price : null;
      const wholeUnits = livePrice ? Math.floor(allocatedAmount / livePrice) : null;
      return {
        sym,
        name: String(asset.name || sym),
        weightPct,
        allocatedAmount,
        livePrice,
        changePct: liveQuote?.changePct ?? null,
        wholeUnits,
      };
    });
  }, [portfolioAssets, targetCapital, liveQuotes]);

  const handlePrepareBrokerBasket = () => {
    if (!selfDirectedConfirmed) return;
    if (typeof window !== 'undefined' && liveSizingRows.length > 0) {
      const legs = liveSizingRows.map((row) => ({
        symbol: row.sym,
        exchange: 'NSE' as const,
        transaction_type: 'BUY' as const,
        quantity: Math.max(1, row.wholeUnits ?? 1),
        price: row.livePrice ? Number(row.livePrice.toFixed(2)) : null,
      }));
      try {
        sessionStorage.setItem('crucible_pending_broker_basket', JSON.stringify(legs));
      } catch {}
    }
    router.push('/portfolio/baskets');
  };

  return <section ref={drawerRef} className="portfolio-workspace" aria-label="Portfolio research and execution">
    <header
      onClick={() => setIsExpanded((prev) => !prev)}
      className="portfolio-workspace-header cursor-pointer hover:bg-[var(--qp-surface-hover)]/40 transition-colors"
    >
      <div>
        <h2>Live Allocation &amp; Backtest</h2>
        <p>
          {isExpanded
            ? (conditional ? 'Conditional IR evaluates on completed sessions at each decision.' : 'Live exchange LTP calculates delivery shares and simulates historical OHLC rebalancing.')
            : `${portfolioAssets.map((a: any) => `${a.sym || a.symbol} ${a.weightPct}%`).join(' · ') || 'Configure target allocation'} · Click to expand sizing & broker handoff`}
        </p>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        {balanced ? <span className="workspace-valid"><Check />{conditional ? 'Branch allocations valid' : `${totalWeight + reserve}% allocated`}</span> : <span className="workspace-invalid"><AlertTriangle />Allocation must total 100%</span>}
        <span className="p-1 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)]">
          {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
        </span>
      </div>
    </header>

    {isExpanded && (
      <>

    {liveSizingRows.length > 0 && (
      <div className="mx-4 mb-3 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)]/60 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[var(--qp-text)]">
              Live Market Sizing ({isUS ? 'US Equities / ETFs' : 'NSE Cash Delivery'})
            </span>
            <span className="text-[11px] tabular-nums text-[var(--qp-text-dim)]">
              Capital: {formatMarketMoney(targetCapital, isUS ? 'US' : 'INDIA')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void fetchLiveMarketQuotes()}
            disabled={quotesLoading}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${quotesLoading ? 'animate-spin' : ''}`} />
            <span>{quotesLoading ? 'Syncing LTP…' : 'Refresh Live LTP'}</span>
          </button>
        </div>

        <div className="overflow-x-auto rounded-md border border-[var(--qp-border)]">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="bg-[var(--qp-bg-secondary)] text-[11px] text-[var(--qp-text-muted)]">
              <tr>
                <th className="px-3 py-2 font-medium">Asset</th>
                <th className="px-3 py-2 font-medium text-right">Target %</th>
                <th className="px-3 py-2 font-medium text-right">Target Value</th>
                <th className="px-3 py-2 font-medium text-right">Live LTP</th>
                <th className="px-3 py-2 font-medium text-right">Est. Whole Shares</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--qp-border)]">
              {liveSizingRows.map((row) => (
                <tr key={row.sym} className="hover:bg-[var(--qp-surface-hover)]/40">
                  <td className="px-3 py-2 font-medium text-[var(--qp-text)]">
                    <span>{row.sym}</span>
                    {row.name !== row.sym && (
                      <span className="ml-1.5 text-[11px] font-normal text-[var(--qp-text-muted)]">· {row.name}</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right text-[var(--qp-text)]">{row.weightPct}%</td>
                  <td className="px-3 py-2 text-right text-[var(--qp-text-muted)]">
                    {formatMarketMoney(row.allocatedAmount, isUS ? 'US' : 'INDIA')}
                  </td>
                  <td className="px-3 py-2 text-right text-[var(--qp-text)]">
                    {row.livePrice ? (
                      <span>
                        {isUS ? `$${row.livePrice.toFixed(2)}` : `₹${row.livePrice.toFixed(2)}`}
                      </span>
                    ) : (
                      <span className="text-[11px] text-[var(--qp-text-dim)]">{quotesLoading ? 'Loading…' : 'Unavailable'}</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold text-[var(--qp-text)]">
                    {row.wholeUnits !== null ? `${row.wholeUnits} qty` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    )}

    <div className="mx-4 mb-3 space-y-2.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/50 p-3 text-xs">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="space-y-1 text-[11px] text-[var(--qp-text-muted)]">
            <span className="block">Backtest window</span>
            <select
              value={lookbackRange}
              onChange={(e) => setLookbackRange(e.target.value as '1y' | '2y' | '5y')}
              className="rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2.5 py-1.5 text-xs text-[var(--qp-text)]"
            >
              <option value="1y">1 Year (Daily OHLC)</option>
              <option value="2y">2 Years (Daily OHLC)</option>
              <option value="5y">5 Years (Daily OHLC)</option>
            </select>
          </label>
          <label className="space-y-1 text-[11px] text-[var(--qp-text-muted)]">
            <span className="block">Target capital ({isUS ? 'USD' : 'INR'})</span>
            <input
              type="number"
              min="1000"
              value={targetCapital}
              onChange={(event) =>
                onStrategyUpdated({
                  ...strategy,
                  risk_management: {
                    ...(strategy.risk_management || {}),
                    initial_capital: Math.max(1000, Number(event.target.value) || 1000),
                  },
                })
              }
              className="w-32 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--qp-text)]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!conditional && (
            <button
              type="button"
              onClick={convertToConditional}
              disabled={!strategy.portfolio_assets?.length}
              className="rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] px-3 py-1.5 text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] cursor-pointer disabled:opacity-40"
            >
              IF / ELSE rule tree
            </button>
          )}
          <button
            type="button"
            onClick={() => void runLiveBacktest()}
            disabled={!canRunLive}
            className="workspace-run"
          >
            {isRunning ? <Loader2 className="spin" /> : <Play />}
            {isRunning ? 'Simulating daily bars…' : 'Run portfolio backtest'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--qp-border)]/70 pt-2.5">
        <label className="flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-[var(--qp-text-muted)] select-none">
          <input
            type="checkbox"
            checked={selfDirectedConfirmed}
            disabled={!portfolioAssets.length}
            onChange={(event) => setConfirmedSignature(event.target.checked ? assetsSignature : null)}
            className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer rounded border-[var(--qp-border)] accent-[#ff6a00] disabled:cursor-not-allowed disabled:opacity-40"
          />
          <span>
            I confirm I selected and reviewed these instruments and weights myself; Crucible provides non-advisory calculation tools only.
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          {!selfDirectedConfirmed && (
            <span className="text-[10.5px] text-[var(--qp-text-dim)]">
              Confirm above to enable execution handoff
            </span>
          )}
          {isUS ? (
            selfDirectedConfirmed ? (
              <Link
                href={`/portfolio/us-rebalance?assets=${encodeURIComponent(portfolioAssets.map((a: any) => `${String(a.sym || a.symbol || '').trim().toUpperCase()}:${Number(a.weightPct || 0)}`).join(','))}&cadence=${encodeURIComponent(String(strategy.rebalance_cadence || 'MONTHLY'))}&drift=${encodeURIComponent(String(strategy.drift_tolerance_pct ?? 5))}&capital=${encodeURIComponent(String(targetCapital))}`}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] px-3 py-1.5 text-xs font-medium text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]"
              >
                US Paper Studio <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <button
                type="button"
                disabled
                aria-disabled="true"
                title="Confirm self-directed selection above to open US Paper Studio"
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] px-3 py-1.5 text-xs font-medium text-[var(--qp-text)] opacity-40 cursor-not-allowed"
              >
                US Paper Studio <ExternalLink className="h-3.5 w-3.5" />
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={handlePrepareBrokerBasket}
              disabled={!portfolioAssets.length || !selfDirectedConfirmed}
              title={!selfDirectedConfirmed ? 'Confirm self-directed selection above to prepare broker basket' : undefined}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] px-3 py-1.5 text-xs font-medium text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Prepare broker basket <ExternalLink className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>

    {error && <p role="alert" className="workspace-error">{error}</p>}
    <div className="px-4 pb-3">
      <IndiaPortfolioResearchResult result={activeResult} />
    </div>

    {activeResult && !isUS && (
      <section className="proposal-review">
        <h3>Review the latest rebalance proposal</h3>
        {!latestProposal ? (
          <p>No rebalance proposal was triggered during this window.</p>
        ) : (
          <>
            <p>Shows whole-share quantities and conservative limit prices from the final simulation cycle. Prepare a broker basket above to review or execute in Zerodha Kite.</p>
            <div className="proposal-table-wrap">
              <table>
                <thead><tr><th>Instrument</th><th>Side</th><th>Quantity</th><th>LIMIT price</th><th>Status</th></tr></thead>
                <tbody>
                  {latestProposal.legs.map((leg: any) => (
                    <tr key={leg.leg_id}>
                      <td>{leg.tradingsymbol}</td>
                      <td>{leg.side || 'HOLD'}</td>
                      <td>{leg.quantity}</td>
                      <td>{leg.limit_price ? `₹${leg.limit_price}` : '—'}</td>
                      <td>{leg.blocked_reason_codes.length ? leg.blocked_reason_codes.join(', ') : 'READY'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {releases.length > 0 && (
              <>
                <label className="review-confirmation"><input type="checkbox" checked={deployment?.reviewed || false} onChange={event => setDeployment({ reviewed: event.target.checked, handoff: null })} /> I reviewed the exact instruments, sides, quantities and LIMIT prices in the final proposal.</label>
                <button className="workspace-deploy" disabled={!selfDirectedConfirmed || !deployment?.reviewed || deploying || Boolean(deployment?.handoff)} onClick={async () => { if (!selfDirectedConfirmed) return; setDeploying(true); setError(null); try { const handoff = await deployIndiaPortfolioProposal({ proposal: latestProposal, listings: activeResult.__listings, confirmed: true, run_id: activeResult.run_id }); setDeployment({ reviewed: true, handoff, selectedBroker: 'ZERODHA' }); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Deployment failed.'); } finally { setDeploying(false); } }}>{deploying ? 'Creating Kite handoff…' : deployment?.handoff ? 'Kite handoff ready' : 'Create Zerodha review handoff'}</button>
                {deployment?.handoff?.handoff?.handoff_id && <form method="POST" action={`/api/portfolio/baskets/review/${deployment.handoff.handoff.handoff_id}`}><input type="hidden" name="plan_hash" value={deployment.handoff.plan_hash} /><input type="hidden" name="form_fields" value={JSON.stringify(deployment.handoff.handoff.form.fields)} /><button type="submit" disabled={!selfDirectedConfirmed} className="workspace-approve disabled:opacity-40 disabled:cursor-not-allowed"><ShieldCheck />Approve in Zerodha Kite <ExternalLink /></button></form>}
              </>
            )}
          </>
        )}
      </section>
    )}

    {!isUS && releases.length > 0 && (
      <details className="mx-4 mb-4 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)]/40 p-3 text-xs">
        <summary className="cursor-pointer font-medium text-[var(--qp-text-muted)]">Institutional Research Release Audit ({releases.length} verified datasets)</summary>
        <div className="workspace-controls mt-3">
          <label>Immutable research release<select value={selectedReleaseId} onChange={event => { setSelectedReleaseId(event.target.value); setRevision(null); invalidate(JSON.stringify({ strategy, selectedReleaseId: event.target.value, period, lookbackRange })); }} disabled={loadingReleases}><option value="">{loadingReleases ? 'Loading verified releases…' : 'Select a release'}</option>{releases.map(release => <option key={`${release.dataset_id}:${release.release_hash}`} value={`${release.dataset_id}:${release.release_hash}`}>{release.provider} · {release.period_start} to {release.period_end} · {release.listings} listings</option>)}</select></label>
          <label>Warmup session<input type="date" value={period.warmup_date} onChange={event => { const next = { ...period, warmup_date: event.target.value }; setPeriod(next); invalidate(JSON.stringify({ strategy, selectedReleaseId, period: next, lookbackRange })); }} /></label>
          <label>Decision start<input type="date" value={period.start_date} onChange={event => { const next = { ...period, start_date: event.target.value }; setPeriod(next); invalidate(JSON.stringify({ strategy, selectedReleaseId, period: next, lookbackRange })); }} /></label>
          <label>Final session<input type="date" value={period.end_date} onChange={event => { const next = { ...period, end_date: event.target.value }; setPeriod(next); invalidate(JSON.stringify({ strategy, selectedReleaseId, period: next, lookbackRange })); }} /></label>
        </div>
        {releaseError && <p className="text-[11px] text-[var(--qp-text-dim)]">{releaseError}</p>}
        <button type="button" className="workspace-run mt-2" onClick={() => void runResearch()} disabled={!canRunRelease}>{isRunning ? <Loader2 className="spin" /> : <Play />}Run audited release backtest</button>
      </details>
    )}
      </>
    )}
  </section>;
}

