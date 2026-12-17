/**
 * Decoupled Slow-Fundamentals & Risk-Free Rate Cache
 * =================================================
 * Strictly decoupled from live quotes (15-30s TTL) by using a 12-24h TTL
 * and short non-blocking timeouts so upstream fundamentals rate limits
 * never delay or break live quote delivery.
 *
 * Never fabricates fundamental numbers: unavailable fields remain `null`.
 */

export interface InstrumentFundamentals {
  symbol: string;
  market: 'IN' | 'US';
  peRatio: number | null;
  pbRatio: number | null;
  dividendYieldPct: number | null;
  expenseRatioPct: number | null;
  beta: number | null;
  sector: string | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  fundamentalsSource: 'YAHOO_FINANCE' | 'UNAVAILABLE';
  fundamentalsAsOf: string | null;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const FUNDAMENTALS_TTL_MS = 18 * 60 * 60 * 1000; // 18 hours
const RISK_FREE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const FUNDAMENTALS_TIMEOUT_MS = 2200;

const fundamentalsCache = new Map<string, CacheEntry<InstrumentFundamentals>>();
const inFlightFundamentals = new Map<string, Promise<InstrumentFundamentals>>();
const riskFreeCache = new Map<'IN' | 'US', CacheEntry<RiskFreeRateResult>>();

export interface RiskFreeRateResult {
  market: 'IN' | 'US';
  annualRatePct: number;
  source: 'LIVE_YAHOO_IRX' | 'LIVE_LIQUIDCASE' | 'LIVE_LIQUIDIETF' | 'REFERENCE_FALLBACK';
  label: string;
  asOf: string;
}

/**
 * Sanity guard so corrupted, zero, or flat upstream series (e.g. fixed-NAV
 * dividend-unit liquid ETFs) never silently feed 0% into Sharpe/Sortino/Alpha.
 * Bounds: IN [3.0%, 12.0%], US [0.5%, 10.0%].
 */
export function sanitizeRiskFreeRatePct(
  rawPct: number | null | undefined,
  market: 'IN' | 'US'
): number | null {
  if (typeof rawPct !== 'number' || !Number.isFinite(rawPct)) return null;
  const minPct = market === 'IN' ? 3.0 : 0.5;
  const maxPct = market === 'IN' ? 12.0 : 10.0;
  if (rawPct < minPct || rawPct > maxPct) return null;
  return Number(rawPct.toFixed(2));
}

export function computeAnnualizedRateFromCloses(
  closes: number[],
  market: 'IN' | 'US'
): number | null {
  const valid = closes.filter(
    (v) => typeof v === 'number' && Number.isFinite(v) && v > 0
  );
  if (valid.length < 60) return null;
  const first = valid[0];
  const last = valid[valid.length - 1];
  const yrs = (valid.length - 1) / 252;
  if (yrs <= 0 || first <= 0 || last <= 0) return null;
  const cagrPct = (Math.pow(last / first, 1 / yrs) - 1) * 100;
  return sanitizeRiskFreeRatePct(cagrPct, market);
}

function toFinitePositive(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
  if (val && typeof val === 'object' && 'raw' in val) {
    const raw = (val as { raw?: unknown }).raw;
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  }
  return null;
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'raw' in val) {
    const raw = (val as { raw?: unknown }).raw;
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  }
  return null;
}

function yahooSymbolFor(symbol: string, market: 'IN' | 'US'): string {
  const clean = symbol.trim().toUpperCase().replace(/^(US:|NSE:|BSE:|NASDAQ:|NYSE:)/i, '');
  if (market === 'US') return clean;
  if (clean.endsWith('.NS') || clean.endsWith('.BO') || clean.startsWith('^')) return clean;
  return `${clean}.NS`;
}

function emptyFundamentals(symbol: string, market: 'IN' | 'US'): InstrumentFundamentals {
  return {
    symbol,
    market,
    peRatio: null,
    pbRatio: null,
    dividendYieldPct: null,
    expenseRatioPct: null,
    beta: null,
    sector: null,
    fiftyTwoWeekHigh: null,
    fiftyTwoWeekLow: null,
    fundamentalsSource: 'UNAVAILABLE',
    fundamentalsAsOf: null,
  };
}

async function fetchYahooFundamentals(
  symbol: string,
  market: 'IN' | 'US'
): Promise<InstrumentFundamentals> {
  const yahooSym = yahooSymbolFor(symbol, market);
  const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(
    yahooSym
  )}?modules=summaryDetail,defaultKeyStatistics,assetProfile,fundProfile`;

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; CruciblePortfolioEngine/1.0)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(FUNDAMENTALS_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!res.ok) {
      return emptyFundamentals(symbol, market);
    }

    const payload = await res.json();
    const result = payload?.quoteSummary?.result?.[0];
    if (!result || typeof result !== 'object') {
      return emptyFundamentals(symbol, market);
    }

    const summary = result.summaryDetail || {};
    const keyStats = result.defaultKeyStatistics || {};
    const profile = result.assetProfile || {};
    const fundProfile = result.fundProfile || {};

    const peRatio =
      toFinitePositive(summary.trailingPE) ??
      toFinitePositive(summary.forwardPE) ??
      null;
    const pbRatio = toFinitePositive(keyStats.priceToBook);

    const rawDivYield =
      toFinitePositive(summary.dividendYield) ??
      toFinitePositive(summary.trailingAnnualDividendYield) ??
      toFinitePositive(keyStats.yield);
    const dividendYieldPct =
      rawDivYield !== null ? Number((rawDivYield * 100).toFixed(2)) : null;

    const rawTer = toFinitePositive(fundProfile?.feesExpensesInvestment?.annualReportExpenseRatio);
    const expenseRatioPct = rawTer !== null ? Number((rawTer * 100).toFixed(2)) : null;

    const rawBeta = toFiniteNumber(keyStats.beta) ?? toFiniteNumber(summary.beta);
    const beta = rawBeta !== null ? Number(rawBeta.toFixed(2)) : null;

    const sector =
      typeof profile.sector === 'string' && profile.sector.trim()
        ? profile.sector.trim()
        : typeof fundProfile.categoryName === 'string' && fundProfile.categoryName.trim()
          ? fundProfile.categoryName.trim()
          : null;

    const fiftyTwoWeekHigh = toFinitePositive(summary.fiftyTwoWeekHigh);
    const fiftyTwoWeekLow = toFinitePositive(summary.fiftyTwoWeekLow);

    const hasAny =
      peRatio !== null ||
      pbRatio !== null ||
      dividendYieldPct !== null ||
      expenseRatioPct !== null ||
      beta !== null ||
      sector !== null ||
      fiftyTwoWeekHigh !== null ||
      fiftyTwoWeekLow !== null;

    return {
      symbol,
      market,
      peRatio: peRatio !== null ? Number(peRatio.toFixed(2)) : null,
      pbRatio: pbRatio !== null ? Number(pbRatio.toFixed(2)) : null,
      dividendYieldPct,
      expenseRatioPct,
      beta,
      sector,
      fiftyTwoWeekHigh: fiftyTwoWeekHigh !== null ? Number(fiftyTwoWeekHigh.toFixed(2)) : null,
      fiftyTwoWeekLow: fiftyTwoWeekLow !== null ? Number(fiftyTwoWeekLow.toFixed(2)) : null,
      fundamentalsSource: hasAny ? 'YAHOO_FINANCE' : 'UNAVAILABLE',
      fundamentalsAsOf: hasAny ? new Date().toISOString() : null,
    };
  } catch {
    return emptyFundamentals(symbol, market);
  }
}

/**
 * Returns cached slow fundamentals if present, or fetches with a short non-blocking timeout.
 * Cached for 18 hours; failures cache an UNAVAILABLE record for 15 minutes to avoid hammering.
 */
export async function getInstrumentFundamentals(
  symbol: string,
  market: 'IN' | 'US'
): Promise<InstrumentFundamentals> {
  const clean = symbol.trim().toUpperCase();
  const key = `${market}:${clean}`;
  const now = Date.now();

  const cached = fundamentalsCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const existing = inFlightFundamentals.get(key);
  if (existing) {
    return existing;
  }

  const promise = (async () => {
    const value = await fetchYahooFundamentals(clean, market);
    const ttl =
      value.fundamentalsSource === 'UNAVAILABLE' ? 15 * 60 * 1000 : FUNDAMENTALS_TTL_MS;
    fundamentalsCache.set(key, { value, expiresAt: Date.now() + ttl });
    return value;
  })().finally(() => {
    inFlightFundamentals.delete(key);
  });

  inFlightFundamentals.set(key, promise);
  return promise;
}

/**
 * Non-blocking cache lookup for slow fundamentals (returns cached value immediately or null).
 */
export function getCachedFundamentalsOnly(
  symbol: string,
  market: 'IN' | 'US'
): InstrumentFundamentals | null {
  const key = `${market}:${symbol.trim().toUpperCase()}`;
  const cached = fundamentalsCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }
  return null;
}

/**
 * Regime-aware Risk-Free Rate (Rf):
 * - US: 13-Week Treasury Bill Yield (^IRX)
 * - IN: Compounding Growth-NAV liquid ETF (LIQUIDCASE.NS -> LIQUIDIETF.NS)
 * Cached for 6 hours. Falls back to documented reference T-Bill rate if upstream fails
 * or fails the sanity guard, never silently feeding 0% into Sharpe.
 */
export async function fetchLiveRiskFreeRate(market: 'IN' | 'US'): Promise<RiskFreeRateResult> {
  const now = Date.now();
  const cached = riskFreeCache.get(market);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  if (market === 'US') {
    try {
      const res = await fetch(
        'https://query1.finance.yahoo.com/v8/finance/chart/%5EIRX?range=5d&interval=1d',
        {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CruciblePortfolioEngine/1.0)' },
          signal: AbortSignal.timeout(3500),
          cache: 'no-store',
        }
      );
      if (res.ok) {
        const payload = await res.json();
        const metaPrice = payload?.chart?.result?.[0]?.meta?.regularMarketPrice;
        const guarded = sanitizeRiskFreeRatePct(metaPrice, 'US');
        if (guarded !== null) {
          const result: RiskFreeRateResult = {
            market: 'US',
            annualRatePct: guarded,
            source: 'LIVE_YAHOO_IRX',
            label: 'US 3M T-Bill (^IRX)',
            asOf: new Date().toISOString(),
          };
          riskFreeCache.set('US', { value: result, expiresAt: now + RISK_FREE_TTL_MS });
          return result;
        }
      }
    } catch {
      // Fall through to reference fallback
    }

    const fallback: RiskFreeRateResult = {
      market: 'US',
      annualRatePct: 4.3,
      source: 'REFERENCE_FALLBACK',
      label: 'US 3M T-Bill (Reference)',
      asOf: new Date().toISOString(),
    };
    riskFreeCache.set('US', { value: fallback, expiresAt: now + 30 * 60 * 1000 });
    return fallback;
  }

  // India: try compounding Growth-NAV liquid ETFs (LIQUIDCASE.NS -> LIQUIDIETF.NS)
  const indiaCandidates: Array<{
    ticker: string;
    source: 'LIVE_LIQUIDCASE' | 'LIVE_LIQUIDIETF';
    label: string;
  }> = [
    {
      ticker: 'LIQUIDCASE.NS',
      source: 'LIVE_LIQUIDCASE',
      label: 'India Growth Liquid ETF (LIQUIDCASE)',
    },
    {
      ticker: 'LIQUIDIETF.NS',
      source: 'LIVE_LIQUIDIETF',
      label: 'India Growth Liquid ETF (LIQUIDIETF)',
    },
  ];

  for (const candidate of indiaCandidates) {
    try {
      const res = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
          candidate.ticker
        )}?range=1y&interval=1d`,
        {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CruciblePortfolioEngine/1.0)' },
          signal: AbortSignal.timeout(3500),
          cache: 'no-store',
        }
      );
      if (res.ok) {
        const payload = await res.json();
        const resultNode = payload?.chart?.result?.[0];
        const closes: number[] =
          resultNode?.indicators?.adjclose?.[0]?.adjclose ||
          resultNode?.indicators?.quote?.[0]?.close ||
          [];
        const guarded = computeAnnualizedRateFromCloses(closes, 'IN');
        if (guarded !== null) {
          const result: RiskFreeRateResult = {
            market: 'IN',
            annualRatePct: guarded,
            source: candidate.source,
            label: candidate.label,
            asOf: new Date().toISOString(),
          };
          riskFreeCache.set('IN', { value: result, expiresAt: now + RISK_FREE_TTL_MS });
          return result;
        }
      }
    } catch {
      // Try next candidate or fall back
    }
  }

  const fallback: RiskFreeRateResult = {
    market: 'IN',
    annualRatePct: 6.7,
    source: 'REFERENCE_FALLBACK',
    label: 'India 91D T-Bill (Reference)',
    asOf: new Date().toISOString(),
  };
  riskFreeCache.set('IN', { value: fallback, expiresAt: now + 30 * 60 * 1000 });
  return fallback;
}
