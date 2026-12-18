/**
 * Dynamic Strike Selection & Pre-Trade Guards
 * ===========================================
 * Resolves ATM, ATM_OFFSET, or DELTA_TARGET (e.g. 0.16Δ) strikes from live
 * option chains, validates expiry cadence (rejecting WEEKLY/0DTE on monthly-only
 * BANKNIFTY/FINNIFTY/stock F&O), and enforces spread, OI, IV-rank, and margin guards.
 */

import {
  getContractMetadata,
  validateExpiryPreference,
  type OptionsMarket,
} from '../lib/options/contract-metadata';
import {
  fetchLiveOptionChain,
  type LiveOptionChainResponse,
  type NormalizedOptionStrikeRow,
  type OptionChainCredentials,
} from '../lib/options/live-option-chain';

export interface StrikeResolutionLegInput {
  legId?: string;
  optionType: 'CE' | 'PE';
  action: 'BUY' | 'SELL';
  strikeMode: 'ATM' | 'ATM_OFFSET' | 'DELTA_TARGET';
  offsetSteps?: number;
  deltaTarget?: number;
  lots?: number;
}

export interface ResolvedOptionLeg {
  legId: string;
  optionType: 'CE' | 'PE';
  action: 'BUY' | 'SELL';
  strike: number;
  expiry: string;
  lots: number;
  lotSize: number;
  bid: number;
  ask: number;
  ltp: number;
  ivPct: number;
  oi: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
  spreadPct: number | null;
  contractSymbol: string;
  /** Broker-native instrument identifier (Dhan securityId, Upstox instrument_token, or Zerodha NFO tradingsymbol). */
  brokerInstrumentId?: string;
}

export interface StrikeResolutionResult {
  ok: boolean;
  symbol: string;
  market: OptionsMarket;
  expiry: string;
  spot: number;
  lotSize: number;
  freezeQty: number;
  pricingModel: string;
  legs: ResolvedOptionLeg[];
  guardViolations: string[];
  estimatedMargin: number;
  error_code?: string;
  error?: string;
}

export function formatOccOptionSymbol(underlying: string, expiryIso: string, optionType: 'CE' | 'PE', strike: number): string {
  const [yyyy, mm, dd] = expiryIso.split('-');
  const yy = yyyy.slice(-2);
  const cp = optionType === 'CE' ? 'C' : 'P';
  const strikeInt = String(Math.round(strike * 1000)).padStart(8, '0');
  return `${underlying.toUpperCase()}${yy}${mm}${dd}${cp}${strikeInt}`;
}

export async function resolveOptionsStrikesWithGuards(options: {
  symbol: string;
  market?: OptionsMarket;
  dteMode: '0DTE' | '1DTE' | 'WEEKLY' | 'MONTHLY';
  expiry?: string;
  lots?: number;
  maxBidAskSpreadPct?: number;
  minOi?: number;
  ivRankMin?: number;
  ivRankMax?: number;
  currentIvRank?: number;
  legs: StrikeResolutionLegInput[];
  credentials?: OptionChainCredentials;
  preloadedChain?: LiveOptionChainResponse;
}): Promise<StrikeResolutionResult> {
  const validation = validateExpiryPreference(options.symbol, options.dteMode, options.market);
  const meta = validation.metadata;

  if (!validation.valid) {
    return {
      ok: false,
      symbol: meta.symbol,
      market: meta.market,
      expiry: options.expiry || '',
      spot: 0,
      lotSize: meta.lotSize,
      freezeQty: meta.freezeQty,
      pricingModel: meta.pricingModel,
      legs: [],
      guardViolations: [validation.reason || 'INVALID_EXPIRY_CADENCE'],
      estimatedMargin: 0,
      error_code: 'INVALID_EXPIRY_CADENCE',
      error: validation.reason,
    };
  }

  const chain =
    options.preloadedChain ||
    (await fetchLiveOptionChain({
      symbol: meta.symbol,
      market: meta.market,
      expiry: options.expiry,
      strikesCount: 24,
      credentials: options.credentials,
    }));

  if (!chain.ok || chain.strikes.length === 0) {
    return {
      ok: false,
      symbol: meta.symbol,
      market: meta.market,
      expiry: options.expiry || '',
      spot: 0,
      lotSize: meta.lotSize,
      freezeQty: meta.freezeQty,
      pricingModel: meta.pricingModel,
      legs: [],
      guardViolations: [chain.error || 'Option chain unavailable'],
      estimatedMargin: 0,
      error_code: chain.error_code || 'API_ERROR',
      error: chain.error || 'Failed to fetch live option chain for strike resolution.',
    };
  }

  const guardViolations: string[] = [];
  if (
    options.currentIvRank !== undefined &&
    ((options.ivRankMin !== undefined && options.currentIvRank < options.ivRankMin) ||
      (options.ivRankMax !== undefined && options.currentIvRank > options.ivRankMax))
  ) {
    guardViolations.push(`IV Rank ${options.currentIvRank} outside allowed [${options.ivRankMin ?? 0}, ${options.ivRankMax ?? 100}].`);
  }

  const maxSpread = options.maxBidAskSpreadPct ?? 5.0;
  const minOi = options.minOi ?? 500;
  const defaultLots = Math.max(1, options.lots || 1);

  const resolved: ResolvedOptionLeg[] = [];
  for (let i = 0; i < options.legs.length; i += 1) {
    const spec = options.legs[i];
    const row = selectStrikeRow(chain.strikes, chain.atm_strike, meta.strikeStep, spec);
    if (!row) {
      guardViolations.push(`Unable to resolve strike for leg ${i + 1} (${spec.optionType}).`);
      continue;
    }

    const isCall = spec.optionType === 'CE';
    const bid = isCall ? row.ce_bid : row.pe_bid;
    const ask = isCall ? row.ce_ask : row.pe_ask;
    const ltp = isCall ? row.ce_ltp : row.pe_ltp;
    const oi = isCall ? row.ce_oi : row.pe_oi;
    const ivPct = isCall ? row.ce_iv : row.pe_iv;
    const delta = isCall ? row.ce_delta : row.pe_delta;
    const gamma = isCall ? row.ce_gamma : row.pe_gamma;
    const theta = isCall ? row.ce_theta : row.pe_theta;
    const vega = isCall ? row.ce_vega : row.pe_vega;
    const spreadPct = isCall ? row.ce_spread_pct : row.pe_spread_pct;

    if (spreadPct !== null && spreadPct > maxSpread) {
      guardViolations.push(`${spec.action} ${row.strike} ${spec.optionType}: spread ${spreadPct}% > ${maxSpread}%.`);
    }
    if (oi < minOi) {
      guardViolations.push(`${spec.action} ${row.strike} ${spec.optionType}: OI ${oi} < ${minOi}.`);
    }

    const legLots = Math.max(1, spec.lots || defaultLots);
    const contractSymbol =
      meta.market === 'US'
        ? formatOccOptionSymbol(meta.symbol, chain.selected_expiry, spec.optionType, row.strike)
        : `${meta.symbol}_${chain.selected_expiry}_${row.strike}${spec.optionType}`;
    const brokerInstrumentId =
      (isCall ? row.ce_instrument_id : row.pe_instrument_id) ||
      (meta.market === 'US' ? contractSymbol : undefined);

    resolved.push({
      legId: spec.legId || `L${i + 1}`,
      optionType: spec.optionType,
      action: spec.action,
      strike: row.strike,
      expiry: chain.selected_expiry,
      lots: legLots,
      lotSize: chain.lot_size || meta.lotSize,
      bid,
      ask,
      ltp,
      ivPct,
      oi,
      delta,
      gamma,
      theta,
      vega,
      spreadPct,
      contractSymbol,
      ...(brokerInstrumentId ? { brokerInstrumentId } : {}),
    });
  }

  // Symmetric ordering: BUY_LEGS_FIRST
  const ordered = [
    ...resolved.filter((l) => l.action === 'BUY'),
    ...resolved.filter((l) => l.action === 'SELL'),
  ];

  const hasHedge = ordered.some((l) => l.action === 'BUY');
  const shortLegs = ordered.filter((l) => l.action === 'SELL');
  const estimatedMargin =
    shortLegs.length === 0
      ? ordered.reduce((s, l) => s + (l.ask || l.ltp) * l.lots * l.lotSize, 0)
      : Number((chain.spot_price * (chain.lot_size || meta.lotSize) * Math.max(...shortLegs.map((l) => l.lots)) * (hasHedge ? 0.055 : 0.14)).toFixed(2));

  return {
    ok: guardViolations.length === 0 && ordered.length === options.legs.length,
    symbol: meta.symbol,
    market: meta.market,
    expiry: chain.selected_expiry,
    spot: chain.spot_price,
    lotSize: chain.lot_size || meta.lotSize,
    freezeQty: chain.freeze_qty || meta.freezeQty,
    pricingModel: chain.pricing_model,
    legs: ordered,
    guardViolations,
    estimatedMargin,
    error_code: guardViolations.length > 0 ? 'PRETRADE_GUARD_FAILED' : undefined,
    error: guardViolations.length > 0 ? guardViolations.join(' ') : undefined,
  };
}

function selectStrikeRow(
  strikes: NormalizedOptionStrikeRow[],
  atmStrike: number,
  strikeStep: number,
  spec: StrikeResolutionLegInput
): NormalizedOptionStrikeRow | null {
  if (!strikes.length) return null;
  if (spec.strikeMode === 'ATM') {
    return strikes.reduce((b, r) => (Math.abs(r.strike - atmStrike) < Math.abs(b.strike - atmStrike) ? r : b));
  }
  if (spec.strikeMode === 'ATM_OFFSET') {
    const target = atmStrike + (spec.offsetSteps || 0) * strikeStep;
    return strikes.reduce((b, r) => (Math.abs(r.strike - target) < Math.abs(b.strike - target) ? r : b));
  }
  // DELTA_TARGET
  const targetDelta = Math.abs(spec.deltaTarget ?? 0.16);
  let best: NormalizedOptionStrikeRow | null = null;
  let bestErr = Infinity;
  for (const r of strikes) {
    const d = spec.optionType === 'CE' ? Math.abs(r.ce_delta) : Math.abs(r.pe_delta);
    const err = Math.abs(d - targetDelta);
    if (err < bestErr) {
      bestErr = err;
      best = r;
    }
  }
  return best;
}
