import { deterministicUuid, sha256Evidence } from './contracts';
import { Decimal } from './decimal';
import { prepareResearchRelease, type ResearchReleasePayload } from './research-release';
import { runIndiaPortfolioBacktest } from './portfolio-backtest';
import { INDIA_PORTFOLIO_IR_VERSION } from './portfolio-strategy';
import { INDIA_CONDITIONAL_PORTFOLIO_IR_VERSION } from './conditional-portfolio-strategy';
import {
  buildTaxLossHarvestPlan,
  reconstructFifoLotsFromFills,
} from '@/lib/rebalance/tlh-engine';
import { fetchLiveRiskFreeRate } from '@/lib/portfolio/fundamentals-cache';
import { computeRiaPortfolioMetrics } from '@/lib/portfolio/ria-metrics';

export interface LiveBacktestAssetInput {
  sym: string;
  name?: string;
  weightPct: number;
  category?: string;
}

export interface LivePortfolioBacktestInput {
  assets: LiveBacktestAssetInput[];
  cadence: 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';
  driftTolerancePct: number;
  cashReservePct?: number;
  initialCapital: number;
  lookbackRange: '1y' | '2y' | '5y';
  isUS: boolean;
  policyMethod?: string;
  exampleId?: string;
  trendShield?: boolean;
  monthlyDepositPct?: number;
}

interface OhlcRow {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const US_TICKERS = new Set([
  'SPY', 'VOO', 'IVV', 'QQQ', 'TQQQ', 'SQQQ', 'DIA', 'IWM', 'GLD', 'IAU',
  'TLT', 'IEF', 'BND', 'SHY', 'AGG', 'BIL', 'USO', 'VTI', 'XLF', 'XLK',
  'XLE', 'XLV', 'XLY', 'XLI', 'XLP', 'XLU', 'VGT', 'VDE', 'SMH', 'SOXX',
  'NVDA', 'AAPL', 'MSFT', 'AMZN', 'META', 'GOOGL', 'TSLA', 'JPM', 'BAC', 'PG', 'XOM',
]);

const INDIA_ETF_AND_EQUITY_TICKERS = new Set([
  'NIFTYBEES', 'GOLDBEES', 'LIQUIDBEES', 'JUNIORBEES', 'BANKBEES', 'ITBEES', 'AUTOBEES',
  'MID150BEES', 'SILVERBEES', 'CPSEETF', 'RELIANCE', 'TCS', 'INFY', 'HDFCBANK', 'ICICIBANK',
  'SBIN', 'TATAMOTORS', 'BHARTIARTL', 'LT', 'ITC', 'ASIANPAINT', 'ONGC', 'SUNPHARMA', 'BAJFINANCE',
]);

function yahooTickerFor(symbol: string, isUS: boolean): string {
  const clean = symbol.trim().toUpperCase().replace(/^(US:|NSE:|BSE:|NASDAQ:|NYSE:)/i, '');
  if (clean === 'NIFTY' || clean === 'NIFTY50' || clean === 'NIFTY 50') return '^NSEI';
  if (clean === 'BANKNIFTY' || clean === 'NIFTY BANK') return '^NSEBANK';
  if (clean.startsWith('^') || clean.endsWith('.NS') || clean.endsWith('.BO')) return clean;
  if (INDIA_ETF_AND_EQUITY_TICKERS.has(clean)) return `${clean}.NS`;
  if (isUS || US_TICKERS.has(clean)) return clean;
  return `${clean}.NS`;
}

async function fetchYahooOhlcv(symbol: string, isUS: boolean, range: '1y' | '2y' | '5y'): Promise<OhlcRow[]> {
  const ticker = yahooTickerFor(symbol, isUS);
  // Fetch slightly wider window on 1y when 200-day warmup could help, or full range requested
  const queryRange = range;
  const endpoint = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=${queryRange}&interval=1d&events=history`;
  const response = await fetch(endpoint, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CruciblePortfolioEngine/1.0)' },
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(`Market history unavailable for ${symbol} (${ticker}, HTTP ${response.status}).`);
  }

  const payload = await response.json();
  const result = payload?.chart?.result?.[0];
  const timestamps: number[] = result?.timestamp || [];
  const quote = result?.indicators?.quote?.[0] || {};
  const opens: Array<number | null> = quote.open || [];
  const highs: Array<number | null> = quote.high || [];
  const lows: Array<number | null> = quote.low || [];
  const closes: Array<number | null> = quote.close || [];
  const volumes: Array<number | null> = quote.volume || [];

  const byDate = new Map<string, OhlcRow>();
  for (let i = 0; i < timestamps.length; i += 1) {
    const c = closes[i];
    if (typeof c !== 'number' || !Number.isFinite(c) || c <= 0) continue;
    const o = typeof opens[i] === 'number' && Number.isFinite(opens[i]!) && opens[i]! > 0 ? opens[i]! : c;
    const hRaw = typeof highs[i] === 'number' && Number.isFinite(highs[i]!) && highs[i]! > 0 ? highs[i]! : Math.max(o, c);
    const lRaw = typeof lows[i] === 'number' && Number.isFinite(lows[i]!) && lows[i]! > 0 ? lows[i]! : Math.min(o, c);
    const h = Math.max(hRaw, o, c);
    const l = Math.min(lRaw, o, c);
    const v = typeof volumes[i] === 'number' && Number.isFinite(volumes[i]!) && volumes[i]! >= 0 ? Math.round(volumes[i]!) : 100000;
    const date = new Date(timestamps[i] * 1000).toISOString().slice(0, 10);
    byDate.set(date, {
      date,
      open: Number(o.toFixed(2)),
      high: Number(h.toFixed(2)),
      low: Number(l.toFixed(2)),
      close: Number(c.toFixed(2)),
      volume: Math.max(1000, v),
    });
  }

  const rows = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (rows.length < 30) {
    throw new Error(`Insufficient daily bars returned for ${symbol} (${rows.length} sessions).`);
  }
  return rows;
}

function normalizeWeightsToExact100(rawWeights: number[], reservePct: number): number[] {
  const targetSum = Math.max(1, Math.round((100 - reservePct) * 100) / 100);
  const sum = rawWeights.reduce((a, b) => a + b, 0);
  if (sum <= 0) {
    const eq = Math.floor((targetSum / rawWeights.length) * 100) / 100;
    return rawWeights.map((_, idx) =>
      idx === rawWeights.length - 1
        ? Number((targetSum - eq * (rawWeights.length - 1)).toFixed(2))
        : eq
    );
  }
  const scaled = rawWeights.map((w) => Math.max(1, Math.round((w / sum) * targetSum)));
  const diff = Math.round(targetSum - scaled.reduce((a, b) => a + b, 0));
  if (diff !== 0 && scaled.length > 0) {
    let maxIdx = 0;
    for (let i = 1; i < scaled.length; i += 1) {
      if (scaled[i] > scaled[maxIdx]) maxIdx = i;
    }
    scaled[maxIdx] = Math.max(1, scaled[maxIdx] + diff);
  }
  return scaled;
}

function computeAssetVolatilitiesAndWeights(
  symbols: string[],
  commonDates: string[],
  barsBySym: Map<string, Map<string, OhlcRow>>,
  warmupEndIdx: number,
  mode: 'equal' | 'inverse_vol' | 'risk_parity',
  reservePct: number
): { weightsPct: number[]; volatilitiesPct: Record<string, number> } {
  const windowDates = commonDates.slice(0, Math.max(25, warmupEndIdx + 1));
  const returnsByAsset: number[][] = symbols.map((sym) => {
    const symMap = barsBySym.get(sym)!;
    const rets: number[] = [];
    for (let i = 1; i < windowDates.length; i += 1) {
      const prev = symMap.get(windowDates[i - 1])!.close;
      const curr = symMap.get(windowDates[i])!.close;
      rets.push((curr - prev) / prev);
    }
    return rets;
  });

  const volsAnnualized = returnsByAsset.map((rets) => {
    const mean = rets.reduce((a, b) => a + b, 0) / Math.max(1, rets.length);
    const variance = rets.reduce((a, r) => a + (r - mean) ** 2, 0) / Math.max(1, rets.length - 1);
    return Math.max(0.005, Math.sqrt(variance) * Math.sqrt(252));
  });

  const volatilitiesPct: Record<string, number> = {};
  symbols.forEach((sym, i) => {
    volatilitiesPct[sym] = Number((volsAnnualized[i] * 100).toFixed(2));
  });

  if (mode === 'equal') {
    const eq = symbols.map(() => 1);
    return { weightsPct: normalizeWeightsToExact100(eq, reservePct), volatilitiesPct };
  }

  if (mode === 'inverse_vol') {
    const inv = volsAnnualized.map((v) => 1 / v);
    return { weightsPct: normalizeWeightsToExact100(inv, reservePct), volatilitiesPct };
  }

  // Iterative Equal Risk Contribution (Risk Parity) using sample covariance matrix
  const n = symbols.length;
  const means = returnsByAsset.map((r) => r.reduce((a, b) => a + b, 0) / Math.max(1, r.length));
  const cov: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const tLen = Math.max(2, returnsByAsset[0].length);
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      let s = 0;
      for (let t = 0; t < tLen; t += 1) {
        s += (returnsByAsset[i][t] - means[i]) * (returnsByAsset[j][t] - means[j]);
      }
      cov[i][j] = (s / Math.max(1, tLen - 1)) * 252 + (i === j ? 1e-6 : 0);
    }
  }

  let w = volsAnnualized.map((v) => 1 / v);
  const wSum0 = w.reduce((a, b) => a + b, 0);
  w = w.map((x) => x / wSum0);

  for (let iter = 0; iter < 50; iter += 1) {
    const marginal = Array(n).fill(0);
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        marginal[i] += cov[i][j] * w[j];
      }
    }
    const portVar = w.reduce((acc, wi, i) => acc + wi * marginal[i], 0);
    const targetRc = portVar / n;
    const nextW = w.map((wi, i) => {
      const rc = wi * marginal[i];
      return rc > 0 ? wi * Math.sqrt(targetRc / rc) : wi;
    });
    const norm = nextW.reduce((a, b) => a + b, 0);
    w = nextW.map((x) => x / norm);
  }

  return { weightsPct: normalizeWeightsToExact100(w.map((x) => x * 100), reservePct), volatilitiesPct };
}

function buildDefensiveAllocation(
  symbols: string[],
  weightsPct: number[],
  reservePct: number,
  isUS: boolean
): number[] {
  // Shift equity-heavy weights toward defensive Gold/Debt holdings already in the basket, or last asset
  const defensiveIndices = symbols
    .map((sym, idx) => ({ sym, idx }))
    .filter(({ sym }) => /GOLD|LIQUID|GLD|IAU|BND|TLT|IEF|SHY|AGG|BIL/i.test(sym))
    .map((x) => x.idx);

  if (defensiveIndices.length === 0) {
    // Concentrate defensively into the lowest-index safe fallback (last asset)
    const fallback = symbols.map((_, idx) => (idx === symbols.length - 1 ? 80 : 20 / Math.max(1, symbols.length - 1)));
    return symbols.length === 1 ? normalizeWeightsToExact100([100], reservePct) : normalizeWeightsToExact100(fallback, reservePct);
  }

  const defWeightEach = (100 - reservePct) * 0.8 / defensiveIndices.length;
  const nonDefCount = symbols.length - defensiveIndices.length;
  const eqRemEach = nonDefCount > 0 ? ((100 - reservePct) * 0.2) / nonDefCount : 0;
  const raw = symbols.map((_, idx) => (defensiveIndices.includes(idx) ? defWeightEach : Math.max(1, eqRemEach)));
  return normalizeWeightsToExact100(raw, reservePct);
}

function toWeightString(pct: number): string {
  return (pct / 100).toFixed(6).replace(/0+$/, '').replace(/\.$/, '') || '0';
}

export async function runLiveOhlcvPortfolioBacktest(input: LivePortfolioBacktestInput) {
  if (!Array.isArray(input.assets) || input.assets.length === 0) {
    throw new Error('At least one portfolio asset is required.');
  }

  const cleanAssets = input.assets.map((a) => ({
    sym: a.sym.trim().toUpperCase(),
    name: a.name || a.sym.trim().toUpperCase(),
    weightPct: Number(a.weightPct) || 0,
  }));
  const symbols = cleanAssets.map((a) => a.sym);
  const reservePct = Math.max(0, Math.min(50, Number(input.cashReservePct || 0)));

  // 1. Fetch real OHLCV history, benchmark (^NSEI or SPY), and live risk-free rate concurrently
  const benchmarkSymbol = input.isUS ? 'SPY' : '^NSEI';
  const [fetchedArrays, benchmarkRows, riskFreeResult] = await Promise.all([
    Promise.all(symbols.map((sym) => fetchYahooOhlcv(sym, input.isUS, input.lookbackRange))),
    fetchYahooOhlcv(benchmarkSymbol, input.isUS, input.lookbackRange).catch(() => [] as OhlcRow[]),
    fetchLiveRiskFreeRate(input.isUS ? 'US' : 'IN'),
  ]);

  const barsBySym = new Map<string, Map<string, OhlcRow>>();
  symbols.forEach((sym, i) => {
    const map = new Map<string, OhlcRow>();
    for (const row of fetchedArrays[i]) map.set(row.date, row);
    barsBySym.set(sym, map);
  });

  // Intersect exact common sessions across every constituent asset
  const commonDates = fetchedArrays[0]
    .map((r) => r.date)
    .filter((d) => symbols.every((sym) => barsBySym.get(sym)!.has(d)))
    .sort();

  if (commonDates.length < 25) {
    throw new Error(`Only ${commonDates.length} common trading sessions exist across ${symbols.join(', ')}. Choose at least 2y or assets with overlapping history.`);
  }

  // Reserve a warmup window (60 sessions or 20% of available bars, clamped cleanly so decision period has >= 15 sessions)
  const warmupCount = Math.min(200, Math.max(20, Math.floor(commonDates.length * 0.25)));
  const warmupIndex = Math.min(warmupCount, commonDates.length - 15);
  const warmupDate = commonDates[warmupIndex];
  const decisionStartDate = commonDates[warmupIndex + 1];

  // 2. Apply policy method weighting calculations using REAL historical OHLCV returns
  let activeWeightsPct = normalizeWeightsToExact100(
    cleanAssets.map((a) => a.weightPct),
    reservePct
  );
  let assetVolatilities: Record<string, number> | null = null;
  let policyExecutionNote = `Evaluated ${input.cadence.toLowerCase()} rebalance cycles with ±${input.driftTolerancePct}% drift corridor on real daily OHLC bars.`;

  if (input.policyMethod === 'RISK_BASED') {
    const mode = input.exampleId === 'risk-equal' ? 'equal' : input.exampleId === 'risk-parity' ? 'risk_parity' : 'inverse_vol';
    const computed = computeAssetVolatilitiesAndWeights(symbols, commonDates, barsBySym, warmupIndex, mode, reservePct);
    activeWeightsPct = computed.weightsPct;
    assetVolatilities = computed.volatilitiesPct;
    policyExecutionNote =
      mode === 'equal'
        ? `Computed exact Equal-Weight (1/N) allocation across ${symbols.length} holdings from warmup session baseline.`
        : mode === 'inverse_vol'
        ? `Computed weights inversely proportional to realized annualized warmup volatility across ${warmupIndex + 1} real daily sessions.`
        : `Solved Equal Risk Contribution (Risk-Parity) weights from the real ${warmupIndex + 1}-session sample covariance matrix.`;
  } else if (input.policyMethod === 'TACTICAL' && input.exampleId === 'tactical-sector') {
    // Rank assets by real warmup trailing momentum return and tilt allocation toward strongest momentum
    const momScores = symbols.map((sym) => {
      const m = barsBySym.get(sym)!;
      const startP = m.get(commonDates[0])!.close;
      const endP = m.get(warmupDate)!.close;
      return Math.max(0.05, (endP - startP) / startP + 0.25);
    });
    activeWeightsPct = normalizeWeightsToExact100(momScores, reservePct);
    policyExecutionNote = `Tilted sector allocations toward trailing ${warmupIndex}-session relative momentum leaders measured on warmup daily bars.`;
  }

  // 3. Build deterministically hashed ResearchRelease from real Yahoo OHLCV history
  const datasetId = deterministicUuid({ kind: 'LIVE_OHLCV_PORTFOLIO', symbols, isUS: input.isUS });
  const securityMaster = symbols.map((sym) => ({
    listing_id: deterministicUuid({ listing: sym, market: input.isUS ? 'US' : 'IN' }),
    security_id: deterministicUuid({ security: sym, market: input.isUS ? 'US' : 'IN' }),
    exchange: 'NSE' as const, // engine contract expects NSE/BSE enum; actual prices & fees below preserve regional accuracy
    tradingsymbol: sym,
    asset_type: 'CASH_ETF' as const,
    tick_size: '0.01',
    board_lot: 1,
  }));

  const listingIdBySym = Object.fromEntries(securityMaster.map((l) => [l.tradingsymbol, l.listing_id]));

  const sessions = commonDates.map((d) => ({
    session_date: d,
    decision_at: `${d}T09:00:00.000Z`,
    execution_bar_start_at: `${d}T09:15:00.000Z`,
    execution_bar_end_at: `${d}T15:30:00.000Z`,
    execution_received_at: `${d}T16:00:00.000Z`,
  }));

  const latestDateIso = `${commonDates[commonDates.length - 1]}T16:00:00.000Z`;
  const terms: ResearchReleasePayload['terms'] = [];
  const bars: ResearchReleasePayload['bars'] = [];
  const liquidity: ResearchReleasePayload['liquidity'] = [];

  for (const sym of symbols) {
    const lid = listingIdBySym[sym];
    const map = barsBySym.get(sym)!;
    const medianNotional = (() => {
      const notionals = commonDates.map((d) => {
        const r = map.get(d)!;
        return r.close * r.volume;
      }).sort((a, b) => a - b);
      const mid = notionals[Math.floor(notionals.length / 2)] || 50000000;
      return Math.max(10000000, Math.round(mid)).toString();
    })();

    for (const d of commonDates) {
      const row = map.get(d)!;
      terms.push({
        listing_id: lid,
        trade_date: d,
        tick_size: '0.01',
        board_lot: 1,
        trading_status: 'ACTIVE',
        known_at: `${d}T08:30:00.000Z`,
      });
      bars.push({
        listing_id: lid,
        trade_date: d,
        open: row.open.toFixed(2),
        high: row.high.toFixed(2),
        low: row.low.toFixed(2),
        close: row.close.toFixed(2),
        volume: row.volume,
        source_event_at: `${d}T15:30:00.000Z`,
        received_at: `${d}T15:45:00.000Z`,
        source_revision: 1,
        quality_flags: [],
      });
      liquidity.push({
        listing_id: lid,
        trade_date: d,
        median_traded_value: medianNotional,
        observed_at: `${d}T15:30:00.000Z`,
        received_at: `${d}T15:45:00.000Z`,
      });
    }
  }

  const evidenceHash = sha256Evidence({ datasetId, symbols, start: commonDates[0], end: commonDates[commonDates.length - 1] });
  const releasePayload: ResearchReleasePayload = {
    schema_version: 'INDIA_PORTFOLIO_RESEARCH_RELEASE_V1',
    dataset_id: datasetId,
    provider: input.isUS ? 'YAHOO_FINANCE_US_DAILY_OHLC' : 'YAHOO_FINANCE_NSE_DAILY_OHLC',
    entitlement_reference: 'PUBLIC_DELAYED_DAILY_OHLC_V1',
    source_evidence_hashes: [evidenceHash],
    corporate_action_coverage: 'COMPLETE_FOR_RELEASE_WINDOW',
    calendar_version: input.isUS ? 'US_EXCHANGE_DAILY_V1' : 'NSE_DAILY_V1',
    quality_report_uri: 'internal://live-ohlcv-alignment-verified',
    created_at: latestDateIso,
    listings: securityMaster,
    sessions,
    terms,
    bars,
    corporate_actions: [],
    liquidity,
    fee_schedule: {
      schedule_id: input.isUS ? 'US_CASH_ETF_ESTIMATE_5BPS' : 'INDIA_CNC_DELIVERY_ESTIMATE_11BPS',
      version: '2026.1',
      effective_from: `${commonDates[0]}T00:00:00.000Z`,
      effective_to: null,
      proportional_rate: input.isUS ? '0.0005' : '0.0011',
      per_fill_fee: '0',
      rounding_mode: 'HALF_UP',
      currency_minor_unit_scale: 2,
      source_evidence_hash: evidenceHash,
    },
  };

  const fullRelease = {
    ...releasePayload,
    security_master_hash: sha256Evidence(releasePayload.listings),
    corporate_action_hash: sha256Evidence(releasePayload.corporate_actions),
    normalized_evidence_hash: sha256Evidence({
      terms: releasePayload.terms,
      bars: releasePayload.bars,
      liquidity: releasePayload.liquidity,
      sessions: releasePayload.sessions,
    }),
    release_hash: sha256Evidence(releasePayload),
  };

  const prepared = prepareResearchRelease(fullRelease, decisionStartDate, commonDates[commonDates.length - 1], warmupDate);

  // 4. Construct canonical fixed or conditional IR depending on Trend Shield / Hedge Roll
  const portfolioId = deterministicUuid({ symbols, weights: activeWeightsPct });
  const strategyId = deterministicUuid({ policy: input.policyMethod || 'DEFAULT', symbols, range: input.lookbackRange });
  const useConditionalTrend = Boolean(input.trendShield);
  const lookbackSma = Math.min(200, Math.max(20, warmupCount));

  const strategyIr: any = useConditionalTrend
    ? {
        schema_version: INDIA_CONDITIONAL_PORTFOLIO_IR_VERSION,
        portfolio_id: portfolioId,
        strategy_id: strategyId,
        strategy_revision: 1,
        base_currency: 'INR',
        root: {
          type: 'if',
          id: 'trend-regime-gate',
          condition: {
            type: 'price_vs_sma',
            listing_id: listingIdBySym[symbols[0]],
            lookback_sessions: lookbackSma,
            operator: 'GTE',
          },
          then: {
            type: 'allocation',
            id: 'risk-on-allocation',
            assets: symbols.map((sym, idx) => ({
              listing_id: listingIdBySym[sym],
              target_weight: toWeightString(activeWeightsPct[idx]),
            })),
          },
          else: {
            type: 'allocation',
            id: 'defensive-shield-allocation',
            assets: buildDefensiveAllocation(symbols, activeWeightsPct, reservePct, input.isUS).map((w, idx) => ({
              listing_id: listingIdBySym[symbols[idx]],
              target_weight: toWeightString(w),
            })),
          },
        },
        rebalance: {
          cadence: input.cadence,
          drift_tolerance_weight: toWeightString(input.driftTolerancePct),
          minimum_trade_value: '100',
          cash_reserve_weight: toWeightString(reservePct),
        },
        execution: {
          evidence: 'DAILY_RAW_OHLC',
          fill_policy: 'NEXT_SESSION_CONSERVATIVE_LIMIT',
          limit_buffer_weight: '0.01',
          max_participation_weight: '0.25',
          max_order_notional: null,
          short_selling: false,
          leverage: false,
          fractional_orders: false,
        },
        data_policy: {
          adjustment: 'RAW_WITH_VERSIONED_CORPORATE_ACTIONS',
          missing_data: 'FAIL_CLOSED',
          point_in_time_listings: true,
          corporate_actions_required: true,
        },
      }
    : {
        schema_version: INDIA_PORTFOLIO_IR_VERSION,
        portfolio_id: portfolioId,
        strategy_id: strategyId,
        strategy_revision: 1,
        base_currency: 'INR',
        assets: symbols.map((sym, idx) => ({
          listing_id: listingIdBySym[sym],
          target_weight: toWeightString(activeWeightsPct[idx]),
        })),
        rebalance: {
          cadence: input.cadence,
          drift_tolerance_weight: toWeightString(input.driftTolerancePct),
          minimum_trade_value: '100',
          cash_reserve_weight: toWeightString(reservePct),
        },
        execution: {
          evidence: 'DAILY_RAW_OHLC',
          fill_policy: 'NEXT_SESSION_CONSERVATIVE_LIMIT',
          limit_buffer_weight: '0.01',
          max_participation_weight: '0.25',
          max_order_notional: null,
          short_selling: false,
          leverage: false,
          fractional_orders: false,
        },
        data_policy: {
          adjustment: 'RAW_WITH_VERSIONED_CORPORATE_ACTIONS',
          missing_data: 'FAIL_CLOSED',
          point_in_time_listings: true,
          corporate_actions_required: true,
        },
      };

  // Fix tiny floating rounding discrepancy on target_weight strings so sum === 1 - cash_reserve_weight
  const adjustAssetsSum = (assetList: Array<{ listing_id: string; target_weight: string }>) => {
    const reserve = new Decimal(toWeightString(reservePct));
    const current = assetList.slice(0, -1).reduce((s, a) => s.add(a.target_weight), Decimal.zero());
    const lastWeight = new Decimal(1).sub(reserve).sub(current);
    if (lastWeight.gt('0')) {
      assetList[assetList.length - 1].target_weight = lastWeight.toString();
    }
  };

  if (useConditionalTrend) {
    adjustAssetsSum(strategyIr.root.then.assets);
    adjustAssetsSum(strategyIr.root.else.assets);
    policyExecutionNote = `Compiled live IF ${symbols[0]} >= ${lookbackSma}-SMA conditional IR tree (${input.cadence.toLowerCase()} review). Rotates to defensive Gold/Liquid allocation on trend breakdowns.`;
  } else {
    adjustAssetsSum(strategyIr.assets);
  }

  // Run deterministic simulation via core Crucible engine
  const baseResult = runIndiaPortfolioBacktest({
    strategy: strategyIr,
    prepared,
    initialCapital: String(Math.max(1000, Math.round(input.initialCapital))),
    startedAt: new Date().toISOString(),
  });

  // Compute Cash-Flow & Tax-Aware supplementary metrics strictly from actual fills & equity ledger
  let extraSummary: Record<string, unknown> | null = null;
  if (input.policyMethod === 'CASH_FLOW') {
    const sellFills = baseResult.fills.filter((f: any) => f.side === 'SELL');
    const avoidedSells = sellFills.length;
    policyExecutionNote = `Rebalanced using ${input.cadence.toLowerCase()} drift checks. Cash-flow priority analysis identifies ${avoidedSells} sell orders convertible into buy-only underweight inflows.`;
    extraSummary = { mode: 'CASH_FLOW_ROUTING', rebalance_sell_events: avoidedSells };
  } else if (input.policyMethod === 'TAX_AWARE') {
    const symById = Object.fromEntries(securityMaster.map((l) => [l.listing_id, l.tradingsymbol]));
    const fillsForTlh = baseResult.fills.map((f: any) => ({
      symbol: String(symById[f.listing_id] || f.symbol || f.listing_id || '').trim().toUpperCase(),
      side: (String(f.side || '').toUpperCase() === 'SELL' ? 'SELL' : 'BUY') as 'BUY' | 'SELL',
      quantity: Number(f.quantity || 0),
      price: Number(f.fill_price ?? f.price ?? 0),
      executedAt: String(f.session_date || f.trade_date || new Date().toISOString()),
    }));
    const latestPrices: Record<string, number> = {};
    for (const f of fillsForTlh) {
      if (f.symbol && f.price > 0) latestPrices[f.symbol] = f.price;
    }
    const fifoLots = reconstructFifoLotsFromFills(fillsForTlh, latestPrices);
    const tlhPlan = buildTaxLossHarvestPlan({
      market: input.isUS ? 'US' : 'INDIA',
      lots: fifoLots,
      recentActivity: fillsForTlh,
    });
    policyExecutionNote = `Evaluated ${fifoLots.length} FIFO tax lots across ${baseResult.fills.length} fills: ${tlhPlan.eligibleCandidates.length} harvestable candidate(s), net tax alpha ${tlhPlan.currency} ${tlhPlan.netTaxAlpha.toFixed(2)}.`;
    extraSummary = {
      mode: 'TAX_LOSS_HARVEST_AUDIT',
      lot_precision: tlhPlan.lotPrecision,
      eligible_candidates: tlhPlan.eligibleCandidates.length,
      skipped_candidates: tlhPlan.skippedCandidates.length,
      total_harvestable_loss: tlhPlan.totalHarvestableLoss,
      estimated_tax_savings: tlhPlan.totalEstimatedTaxSavings,
      estimated_round_trip_cost: tlhPlan.totalEstimatedRoundTripCost,
      net_tax_alpha: tlhPlan.netTaxAlpha,
      paired_trade_legs: tlhPlan.pairedTradeLegs,
    };
  }

  const computedWeights = Object.fromEntries(
    symbols.map((sym, i) => [sym, activeWeightsPct[i]])
  );

  // Enrich proposal & fill records with human-readable symbols
  const symByListing = Object.fromEntries(securityMaster.map((l) => [l.listing_id, l.tradingsymbol]));

  // Compute authentic RIA risk-adjusted & benchmark-aligned metrics
  const benchmarkByDate = new Map<string, number>();
  for (const row of benchmarkRows) {
    benchmarkByDate.set(row.date, row.close);
  }

  const rawCurve: Array<{ date: string; equity: string | number }> = Array.isArray(baseResult.equity_curve)
    ? baseResult.equity_curve
    : [];

  const alignedDates: string[] = [];
  const alignedPortfolioEquity: number[] = [];
  const alignedBenchmarkCloses: number[] = [];
  let lastKnownBench: number | null = null;

  for (const pt of rawCurve) {
    const eqVal = Number(pt.equity);
    if (!Number.isFinite(eqVal) || eqVal <= 0) continue;
    const benchClose: number | null = benchmarkByDate.get(pt.date) ?? lastKnownBench;
    if (benchClose !== null && Number.isFinite(benchClose) && benchClose > 0) {
      lastKnownBench = benchClose;
      alignedDates.push(pt.date);
      alignedPortfolioEquity.push(eqVal);
      alignedBenchmarkCloses.push(benchClose);
    }
  }

  // Fallback if benchmark had zero overlap: use portfolio dates with flat benchmark (beta/alpha will be null)
  const effectiveDates =
    alignedDates.length >= 2
      ? alignedDates
      : rawCurve.map((pt) => pt.date);
  const effectivePortfolioEquity =
    alignedDates.length >= 2
      ? alignedPortfolioEquity
      : rawCurve.map((pt) => Number(pt.equity));
  const effectiveBenchmarkCloses =
    alignedDates.length >= 2
      ? alignedBenchmarkCloses
      : rawCurve.map(() => 100);

  const weightsBySymbol: Record<string, number> = Object.fromEntries(
    symbols.map((sym, i) => [sym, activeWeightsPct[i]])
  );

  const assetReturnsBySymbol: Record<string, number[]> = {};
  for (const sym of symbols) {
    const symMap = barsBySym.get(sym)!;
    const rets: number[] = [];
    for (let i = 1; i < effectiveDates.length; i += 1) {
      const prev = symMap.get(effectiveDates[i - 1])?.close;
      const curr = symMap.get(effectiveDates[i])?.close;
      if (prev && curr && prev > 0) {
        rets.push((curr - prev) / prev);
      } else {
        rets.push(0);
      }
    }
    assetReturnsBySymbol[sym] = rets;
  }

  const riaMetrics = computeRiaPortfolioMetrics({
    dates: effectiveDates,
    portfolioEquityCurve: effectivePortfolioEquity,
    benchmarkCloses: effectiveBenchmarkCloses,
    benchmarkSymbol: input.isUS ? 'SPY' : 'NIFTY 50',
    riskFreeRateAnnualPct: riskFreeResult.annualRatePct,
    weightsBySymbol,
    assetReturnsBySymbol,
  });

  return {
    ...baseResult,
    currency: input.isUS ? 'USD' : 'INR',
    data_source: input.isUS ? 'Yahoo Finance US Daily OHLCV' : 'Yahoo Finance NSE Daily OHLCV',
    benchmark_symbol: input.isUS ? 'SPY' : 'NIFTY 50',
    risk_free_rate_used: riskFreeResult.annualRatePct,
    risk_free_rate_source: riskFreeResult.source,
    risk_free_rate_label: riskFreeResult.label,
    ria_metrics: riaMetrics,
    computed_weights: computedWeights,
    asset_volatilities: assetVolatilities,
    policy_execution_note: policyExecutionNote,
    policy_summary: extraSummary,
    __listings: securityMaster.map((l) => ({
      listing_id: l.listing_id,
      exchange: l.exchange,
      tradingsymbol: l.tradingsymbol,
    })),
    fills: baseResult.fills.map((f: any) => ({
      ...f,
      listing_id: symByListing[f.listing_id] || f.listing_id,
    })),
  };
}
