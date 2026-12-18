/**
 * Multi-Leg Options Replay Backtester (Zero Silent Fabrication)
 * ===============================================================
 * Replays historical multi-leg options structures (straddles, strangles,
 * iron condors, iron butterflies, vertical/calendar spreads) over real
 * cached/BYOK historical option bars (or explicit MODELLED_IV_SURFACE opt-in),
 * accounting for half-spread slippage, 2026 statutory fees (India STT 0.15%,
 * GST 18%, US SEC 20.60/1M, FINRA TAF), SPAN/margin relief, and expiry settlement.
 */

import {
  getContractMetadata,
  validateExpiryPreference,
  type OptionsMarket,
} from './contract-metadata';
import {
  applyOptionExecutionSlippage,
  computeOptionsStatutoryFees,
} from './fee-model';
import {
  loadHistoricalOptionBars,
  type HistoricalOptionsLoadRequest,
} from './historical-data';
import type { CachedOptionBar } from './historical-cache';
import { computeOptionGreeks } from '../options-payoff-calculator';

export type OptionsBacktestStructure =
  | 'STRADDLE'
  | 'STRANGLE'
  | 'IRON_CONDOR'
  | 'IRON_BUTTERFLY'
  | 'BULL_CALL_SPREAD'
  | 'BEAR_PUT_SPREAD'
  | 'BULL_PUT_SPREAD'
  | 'BEAR_CALL_SPREAD'
  | 'VERTICAL'
  | 'CALENDAR';

export interface OptionsBacktestLegSpec {
  optionType: 'CE' | 'PE';
  action: 'BUY' | 'SELL';
  strikeMode: 'ATM' | 'ATM_OFFSET' | 'DELTA_TARGET';
  offsetSteps?: number; // e.g. +2 / -2 strike steps
  deltaTarget?: number; // e.g. 0.16
  lots?: number;
}

export interface OptionsBacktestInput {
  underlying: string;
  market?: OptionsMarket;
  structure: OptionsBacktestStructure;
  dteMode?: '0DTE' | '1DTE' | 'WEEKLY' | 'MONTHLY';
  startDate: string;
  endDate: string;
  timeframe?: '5Min' | '15Min' | '1Hour' | '1Day';
  initialCapital: number;
  lots?: number;
  combinedStopLossPct?: number; // e.g. 50% of credit or debit
  combinedTargetProfitPct?: number; // e.g. 60%
  maxNetDelta?: number; // triggers roll/rebalance
  legs?: OptionsBacktestLegSpec[];
  allowModelledFallback?: boolean;
  spotSeries?: Array<{ date: string; close: number }>;
  modelledIvPct?: number;
  provider?: 'alpaca' | 'dhan' | 'upstox';
  occSymbols?: string[];
  credentials?: HistoricalOptionsLoadRequest['credentials'];
  fetchImpl?: typeof globalThis.fetch;
  preloadedBars?: CachedOptionBar[];
}

export interface OptionsBacktestTrade {
  tradeId: number;
  entryTimestamp: string;
  exitTimestamp: string;
  expiry: string;
  exitReason: 'TARGET_PROFIT' | 'STOP_LOSS' | 'DELTA_BREACH_ROLL' | 'EXPIRY_SETTLEMENT' | 'END_OF_WINDOW';
  legsSummary: string;
  grossPnl: number;
  statutoryFees: number;
  slippageCost: number;
  netPnl: number;
  marginUsed: number;
  dataProvenance: 'REAL_HISTORICAL_BARS' | 'MODELLED_IV_SURFACE' | 'MIXED';
}

export interface OptionsBacktestResult {
  ok: boolean;
  symbol: string;
  market: OptionsMarket;
  currency: 'INR' | 'USD';
  structure: OptionsBacktestStructure;
  pricing_model: string;
  lot_size: number;
  dataProvenance: 'REAL_HISTORICAL_BARS' | 'MODELLED_IV_SURFACE' | 'MIXED';
  error_code?: string;
  error?: string;
  metrics: {
    initialCapital: number;
    finalEquity: number;
    netPnl: number;
    grossPnl: number;
    totalReturnPct: number;
    cagrPct: number;
    totalStatutoryFees: number;
    totalSlippage: number;
    totalTrades: number;
    winRatePct: number;
    profitFactor: number | null;
    maxDrawdownPct: number;
    sharpeRatio: number;
    calmarRatio: number;
    avgMarginUsed: number;
    marginRocPct: number;
  };
  trades: OptionsBacktestTrade[];
  equityCurve: Array<{ timestamp: string; equity: number }>;
}

function defaultLegsForStructure(structure: OptionsBacktestStructure, lots: number): OptionsBacktestLegSpec[] {
  switch (structure) {
    case 'STRADDLE':
      return [
        { optionType: 'CE', action: 'SELL', strikeMode: 'ATM', lots },
        { optionType: 'PE', action: 'SELL', strikeMode: 'ATM', lots },
      ];
    case 'STRANGLE':
      return [
        { optionType: 'CE', action: 'SELL', strikeMode: 'DELTA_TARGET', deltaTarget: 0.16, offsetSteps: 2, lots },
        { optionType: 'PE', action: 'SELL', strikeMode: 'DELTA_TARGET', deltaTarget: 0.16, offsetSteps: -2, lots },
      ];
    case 'IRON_CONDOR':
      return [
        { optionType: 'CE', action: 'BUY', strikeMode: 'ATM_OFFSET', offsetSteps: 4, lots },
        { optionType: 'PE', action: 'BUY', strikeMode: 'ATM_OFFSET', offsetSteps: -4, lots },
        { optionType: 'CE', action: 'SELL', strikeMode: 'ATM_OFFSET', offsetSteps: 2, lots },
        { optionType: 'PE', action: 'SELL', strikeMode: 'ATM_OFFSET', offsetSteps: -2, lots },
      ];
    case 'IRON_BUTTERFLY':
      return [
        { optionType: 'CE', action: 'BUY', strikeMode: 'ATM_OFFSET', offsetSteps: 3, lots },
        { optionType: 'PE', action: 'BUY', strikeMode: 'ATM_OFFSET', offsetSteps: -3, lots },
        { optionType: 'CE', action: 'SELL', strikeMode: 'ATM', lots },
        { optionType: 'PE', action: 'SELL', strikeMode: 'ATM', lots },
      ];
    case 'BULL_CALL_SPREAD':
    case 'VERTICAL':
      return [
        { optionType: 'CE', action: 'BUY', strikeMode: 'ATM', lots },
        { optionType: 'CE', action: 'SELL', strikeMode: 'ATM_OFFSET', offsetSteps: 2, lots },
      ];
    case 'BEAR_PUT_SPREAD':
      return [
        { optionType: 'PE', action: 'BUY', strikeMode: 'ATM', lots },
        { optionType: 'PE', action: 'SELL', strikeMode: 'ATM_OFFSET', offsetSteps: -2, lots },
      ];
    case 'BULL_PUT_SPREAD':
      return [
        { optionType: 'PE', action: 'BUY', strikeMode: 'ATM_OFFSET', offsetSteps: -3, lots },
        { optionType: 'PE', action: 'SELL', strikeMode: 'ATM_OFFSET', offsetSteps: -1, lots },
      ];
    case 'BEAR_CALL_SPREAD':
      return [
        { optionType: 'CE', action: 'BUY', strikeMode: 'ATM_OFFSET', offsetSteps: 3, lots },
        { optionType: 'CE', action: 'SELL', strikeMode: 'ATM_OFFSET', offsetSteps: 1, lots },
      ];
    case 'CALENDAR':
      return [
        { optionType: 'CE', action: 'SELL', strikeMode: 'ATM', lots },
        { optionType: 'CE', action: 'BUY', strikeMode: 'ATM', lots },
      ];
  }
}

function estimateMarginWithHedgeRelief(
  legs: Array<{ action: 'BUY' | 'SELL'; strike: number; entryPrice: number; lots: number }>,
  spot: number,
  lotSize: number
): number {
  const hasLongHedge = legs.some((l) => l.action === 'BUY');
  const shortLegs = legs.filter((l) => l.action === 'SELL');
  if (shortLegs.length === 0) {
    // Debit spread / long option: margin is net debit paid
    return legs.reduce((s, l) => s + l.entryPrice * l.lots * lotSize, 0);
  }
  const notionalPerLot = spot * lotSize;
  const maxLots = Math.max(...shortLegs.map((l) => l.lots));
  // Approximate SPAN+Exposure: ~14% of notional naked, ~5.5% with hedge wing relief
  const marginPct = hasLongHedge ? 0.055 : 0.14;
  return Number((notionalPerLot * maxLots * marginPct).toFixed(2));
}

export async function runOptionsBacktest(input: OptionsBacktestInput): Promise<OptionsBacktestResult> {
  const dteMode = input.dteMode || (getContractMetadata(input.underlying, input.market).hasWeeklyExpiry ? 'WEEKLY' : 'MONTHLY');
  const validation = validateExpiryPreference(input.underlying, dteMode, input.market);
  const meta = validation.metadata;

  if (input.structure === 'CALENDAR') {
    return {
      ok: false,
      symbol: meta.symbol,
      market: meta.market,
      currency: meta.currency,
      structure: input.structure,
      pricing_model: meta.pricingModel,
      lot_size: meta.lotSize,
      dataProvenance: 'REAL_HISTORICAL_BARS',
      error_code: 'UNSUPPORTED_STRUCTURE',
      error:
        'UNSUPPORTED_STRUCTURE: CALENDAR spreads require paired near-month and far-month expiry chains and are not supported in single-expiry replay.',
      metrics: emptyMetrics(input.initialCapital),
      trades: [],
      equityCurve: [],
    };
  }

  if (!validation.valid) {
    return {
      ok: false,
      symbol: meta.symbol,
      market: meta.market,
      currency: meta.currency,
      structure: input.structure,
      pricing_model: meta.pricingModel,
      lot_size: meta.lotSize,
      dataProvenance: 'REAL_HISTORICAL_BARS',
      error_code: 'INVALID_EXPIRY_CADENCE',
      error: validation.reason,
      metrics: emptyMetrics(input.initialCapital),
      trades: [],
      equityCurve: [],
    };
  }

  let bars: CachedOptionBar[] = input.preloadedBars || [];
  let provenance: 'REAL_HISTORICAL_BARS' | 'MODELLED_IV_SURFACE' | 'MIXED' = 'REAL_HISTORICAL_BARS';

  if (bars.length === 0) {
    const loaded = await loadHistoricalOptionBars({
      underlying: meta.symbol,
      market: meta.market,
      startDate: input.startDate,
      endDate: input.endDate,
      timeframe: input.timeframe || '15Min',
      expiryFlag: dteMode === 'MONTHLY' ? 'MONTH' : 'WEEK',
      provider: input.provider,
      occSymbols: input.occSymbols,
      allowModelledFallback: Boolean(input.allowModelledFallback),
      spotSeries: input.spotSeries,
      modelledIvPct: input.modelledIvPct,
      credentials: input.credentials,
      fetchImpl: input.fetchImpl,
    });

    if (!loaded.ok || loaded.bars.length === 0) {
      return {
        ok: false,
        symbol: meta.symbol,
        market: meta.market,
        currency: meta.currency,
        structure: input.structure,
        pricing_model: meta.pricingModel,
        lot_size: meta.lotSize,
        dataProvenance: loaded.dataProvenance,
        error_code: loaded.error_code || 'HISTORICAL_OPTIONS_DATA_MISSING',
        error: loaded.error || 'Historical options bars unavailable.',
        metrics: emptyMetrics(input.initialCapital),
        trades: [],
        equityCurve: [],
      };
    }

    bars = loaded.bars;
    provenance = loaded.dataProvenance;
  } else {
    const provs = new Set(bars.map((b) => b.provenance || 'REAL_HISTORICAL_BARS'));
    provenance = provs.size > 1 ? 'MIXED' : (provs.values().next().value as any) || 'REAL_HISTORICAL_BARS';
  }

  // Group bars by expiry cycle, then by timestamp
  const byExpiry = new Map<string, Map<string, CachedOptionBar[]>>();
  for (const b of bars) {
    if (!byExpiry.has(b.expiry)) byExpiry.set(b.expiry, new Map());
    const tsMap = byExpiry.get(b.expiry)!;
    if (!tsMap.has(b.timestamp)) tsMap.set(b.timestamp, []);
    tsMap.get(b.timestamp)!.push(b);
  }

  const lots = Math.max(1, input.lots || 1);
  const legSpecs = input.legs && input.legs.length ? input.legs : defaultLegsForStructure(input.structure, lots);
  // Enforce symmetric BUY_LEGS_FIRST ordering
  const orderedSpecs = [
    ...legSpecs.filter((l) => l.action === 'BUY'),
    ...legSpecs.filter((l) => l.action === 'SELL'),
  ];

  let equity = input.initialCapital;
  let peakEquity = equity;
  let maxDdPct = 0;
  let totalFees = 0;
  let totalSlippage = 0;
  let totalGross = 0;
  const trades: OptionsBacktestTrade[] = [];
  const equityCurve: Array<{ timestamp: string; equity: number }> = [];
  const tradeReturns: number[] = [];

  const sortedExpiries = [...byExpiry.keys()].sort();
  let tradeId = 0;

  for (const expiry of sortedExpiries) {
    const tsMap = byExpiry.get(expiry)!;
    const timestamps = [...tsMap.keys()].sort();
    if (timestamps.length < 2) continue;

    const entryTs = timestamps[0];
    const entryChain = tsMap.get(entryTs)!;
    const entrySpot =
      entryChain.find((b) => b.spot && b.spot > 0)?.spot ||
      entryChain[Math.floor(entryChain.length / 2)].strike;

    // Resolve legs on entry chain
    const selectedLegs: Array<{
      spec: OptionsBacktestLegSpec;
      contractSymbol: string;
      strike: number;
      optionType: 'CE' | 'PE';
      action: 'BUY' | 'SELL';
      lots: number;
      entryFill: number;
      entryFee: number;
      entrySlip: number;
    }> = [];

    for (const spec of orderedSpecs) {
      const candidates = entryChain.filter((b) => b.option_type === spec.optionType);
      if (!candidates.length) continue;

      let chosen: CachedOptionBar = candidates[0];
      if (spec.strikeMode === 'ATM') {
        chosen = candidates.reduce((best, c) =>
          Math.abs(c.strike - entrySpot) < Math.abs(best.strike - entrySpot) ? c : best
        );
      } else if (spec.strikeMode === 'ATM_OFFSET') {
        const target = entrySpot + (spec.offsetSteps || 0) * meta.strikeStep;
        chosen = candidates.reduce((best, c) =>
          Math.abs(c.strike - target) < Math.abs(best.strike - target) ? c : best
        );
      } else if (spec.strikeMode === 'DELTA_TARGET') {
        const targetAbsDelta = spec.deltaTarget ?? 0.16;
        let bestScore = Infinity;
        for (const c of candidates) {
          const g = computeOptionGreeks({
            spot: entrySpot,
            strike: c.strike,
            dteMinutes: Math.max(60, Math.round(((Date.parse(`${expiry}T15:30:00Z`) - Date.parse(entryTs)) / 60000) || 4320)),
            bid: c.bid ?? undefined,
            ask: c.ask ?? undefined,
            ltp: c.close,
            brokerIvPct: c.iv ?? undefined,
            rate: meta.riskFreeRate,
            type: c.option_type === 'CE' ? 'CALL' : 'PUT',
            pricingModel: meta.pricingModel,
          });
          const score = Math.abs(Math.abs(g.delta) - targetAbsDelta);
          if (score < bestScore) {
            bestScore = score;
            chosen = c;
          }
        }
      }

      const legLots = spec.lots || lots;
      const qty = legLots * meta.lotSize;
      const slip = applyOptionExecutionSlippage({
        side: spec.action,
        close: chosen.close,
        bid: chosen.bid,
        ask: chosen.ask,
      });
      const fee = computeOptionsStatutoryFees({
        market: meta.market,
        side: spec.action,
        price: slip.fillPrice,
        quantity: qty,
        lots: legLots,
      });

      selectedLegs.push({
        spec,
        contractSymbol: chosen.contract_symbol,
        strike: chosen.strike,
        optionType: spec.optionType,
        action: spec.action,
        lots: legLots,
        entryFill: slip.fillPrice,
        entryFee: fee.totalFee,
        entrySlip: slip.slippagePerUnit * qty,
      });
    }

    // Never silently trade a naked/partial structure if any required leg is missing from the entry chain
    if (selectedLegs.length !== orderedSpecs.length) continue;

    const marginUsed = estimateMarginWithHedgeRelief(
      selectedLegs.map((l) => ({ action: l.action, strike: l.strike, entryPrice: l.entryFill, lots: l.lots })),
      entrySpot,
      meta.lotSize
    );
    // Reference notional for TP/SL is net credit received or net debit paid (not sum of gross leg premiums)
    const netEntryCashflow = selectedLegs.reduce((s, l) => {
      const legVal = l.entryFill * l.lots * meta.lotSize;
      return s + (l.action === 'SELL' ? legVal : -legVal);
    }, 0);
    const entryRefNotional = Math.max(1, Math.abs(netEntryCashflow) > 0.01 ? Math.abs(netEntryCashflow) : marginUsed * 0.1);

    const lastKnownPriceByLeg = new Map<string, number>();
    for (const leg of selectedLegs) {
      lastKnownPriceByLeg.set(leg.contractSymbol, leg.entryFill);
    }

    let exitTs = timestamps[timestamps.length - 1];
    let exitReason: OptionsBacktestTrade['exitReason'] = 'EXPIRY_SETTLEMENT';
    let lastMtmGross = 0;

    for (let tIdx = 1; tIdx < timestamps.length; tIdx += 1) {
      const ts = timestamps[tIdx];
      const chain = tsMap.get(ts)!;
      const chainSpot = chain.find((b) => b.spot && b.spot > 0)?.spot;
      let mtm = 0;
      let netDelta = 0;
      for (const leg of selectedLegs) {
        const bar =
          chain.find((b) => b.contract_symbol === leg.contractSymbol) ||
          chain.find((b) => b.strike === leg.strike && b.option_type === leg.optionType);
        const curPx = bar ? bar.close : (lastKnownPriceByLeg.get(leg.contractSymbol) ?? leg.entryFill);
        if (bar) lastKnownPriceByLeg.set(leg.contractSymbol, bar.close);
        const qty = leg.lots * meta.lotSize;
        mtm += leg.action === 'SELL' ? (leg.entryFill - curPx) * qty : (curPx - leg.entryFill) * qty;

        if (input.maxNetDelta) {
          const spotForDelta = bar?.spot || chainSpot || entrySpot;
          const g = computeOptionGreeks({
            spot: spotForDelta,
            strike: leg.strike,
            dteMinutes: Math.max(15, Math.round(((Date.parse(`${expiry}T15:30:00Z`) - Date.parse(ts)) / 60000) || 60)),
            bid: bar?.bid ?? undefined,
            ask: bar?.ask ?? undefined,
            ltp: curPx,
            brokerIvPct: bar?.iv ?? undefined,
            rate: meta.riskFreeRate,
            type: leg.optionType === 'CE' ? 'CALL' : 'PUT',
            pricingModel: meta.pricingModel,
          });
          netDelta += (leg.action === 'BUY' ? 1 : -1) * g.delta * qty;
        }
      }
      lastMtmGross = mtm;

      if (input.combinedTargetProfitPct && mtm >= entryRefNotional * (input.combinedTargetProfitPct / 100)) {
        exitTs = ts;
        exitReason = 'TARGET_PROFIT';
        break;
      }
      if (input.combinedStopLossPct && mtm <= -entryRefNotional * (input.combinedStopLossPct / 100)) {
        exitTs = ts;
        exitReason = 'STOP_LOSS';
        break;
      }
      if (input.maxNetDelta && Math.abs(netDelta) > input.maxNetDelta) {
        exitTs = ts;
        exitReason = 'DELTA_BREACH_ROLL';
        break;
      }
    }

    // Close shorts first, then hedges at exitTs
    const exitChain = tsMap.get(exitTs)!;
    const exitChainSpot = exitChain.find((b) => b.spot && b.spot > 0)?.spot;
    const exitOrdered = [
      ...selectedLegs.filter((l) => l.action === 'SELL'),
      ...selectedLegs.filter((l) => l.action === 'BUY'),
    ];
    let grossPnl = 0;
    let tradeFees = 0;
    let tradeSlip = 0;

    for (const leg of exitOrdered) {
      const bar =
        exitChain.find((b) => b.contract_symbol === leg.contractSymbol) ||
        exitChain.find((b) => b.strike === leg.strike && b.option_type === leg.optionType);
      const exitSide: 'BUY' | 'SELL' = leg.action === 'SELL' ? 'BUY' : 'SELL';
      const qty = leg.lots * meta.lotSize;
      const exitSpot = bar?.spot && bar.spot > 0 ? bar.spot : exitChainSpot;

      const intrinsicAtExpiry =
        exitSpot != null && exitSpot > 0
          ? leg.optionType === 'CE'
            ? Math.max(0, exitSpot - leg.strike)
            : Math.max(0, leg.strike - exitSpot)
          : undefined;

      // Never silently default a missing exit bar back to entryFill (zero P&L):
      // settle at intrinsic value on expiry when spot is known, otherwise last known mark price.
      const fallbackClose =
        exitReason === 'EXPIRY_SETTLEMENT' && intrinsicAtExpiry !== undefined
          ? intrinsicAtExpiry
          : (lastKnownPriceByLeg.get(leg.contractSymbol) ?? leg.entryFill);

      const slip = applyOptionExecutionSlippage({
        side: exitSide,
        close: bar ? bar.close : fallbackClose,
        bid: bar?.bid,
        ask: bar?.ask,
      });

      // Only mark ITM exercise when exitSpot is actually known (never fall back to entrySpot),
      // and apply India's 0.15% exercise STT only to exercised long options.
      const isItmAtExpiry =
        exitReason === 'EXPIRY_SETTLEMENT' &&
        intrinsicAtExpiry !== undefined &&
        intrinsicAtExpiry > 0;
      const isItmExercise = isItmAtExpiry && leg.action === 'BUY';

      const exitFee = computeOptionsStatutoryFees({
        market: meta.market,
        side: exitSide,
        price: slip.fillPrice,
        quantity: qty,
        lots: leg.lots,
        isExercise: isItmExercise,
        intrinsicValuePerUnit: isItmExercise ? intrinsicAtExpiry : slip.fillPrice,
      });

      grossPnl += leg.action === 'SELL' ? (leg.entryFill - slip.fillPrice) * qty : (slip.fillPrice - leg.entryFill) * qty;
      tradeFees += leg.entryFee + exitFee.totalFee;
      tradeSlip += leg.entrySlip + slip.slippagePerUnit * qty;
    }

    if (!Number.isFinite(grossPnl)) grossPnl = lastMtmGross;
    const netPnl = grossPnl - tradeFees;
    const equityBeforeTrade = equity;
    equity += netPnl;
    peakEquity = Math.max(peakEquity, equity);
    const dd = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
    maxDdPct = Math.max(maxDdPct, dd);

    totalGross += grossPnl;
    totalFees += tradeFees;
    totalSlippage += tradeSlip;
    tradeReturns.push(equityBeforeTrade > 0 ? netPnl / equityBeforeTrade : 0);
    equityCurve.push({ timestamp: exitTs, equity: Number(equity.toFixed(2)) });

    tradeId += 1;
    trades.push({
      tradeId,
      entryTimestamp: entryTs,
      exitTimestamp: exitTs,
      expiry,
      exitReason,
      legsSummary: selectedLegs.map((l) => `${l.action} ${l.strike}${l.optionType}`).join(' + '),
      grossPnl: Number(grossPnl.toFixed(2)),
      statutoryFees: Number(tradeFees.toFixed(2)),
      slippageCost: Number(tradeSlip.toFixed(2)),
      netPnl: Number(netPnl.toFixed(2)),
      marginUsed,
      dataProvenance: provenance,
    });
  }

  const wins = trades.filter((t) => t.netPnl > 0);
  const losses = trades.filter((t) => t.netPnl < 0);
  const grossWin = wins.reduce((s, t) => s + t.netPnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.netPnl, 0));
  const profitFactor = grossLoss > 0 ? Number((grossWin / grossLoss).toFixed(2)) : null;
  const netPnlTotal = equity - input.initialCapital;
  const totalReturnPct = input.initialCapital > 0 ? Number(((netPnlTotal / input.initialCapital) * 100).toFixed(2)) : 0;
  const startMs = Date.parse(input.startDate);
  const endMs = Date.parse(input.endDate);
  const yearsSpan =
    Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
      ? Math.max(1 / 252, (endMs - startMs) / (365.25 * 24 * 60 * 60 * 1000))
      : Math.max(1 / 252, tradeReturns.length / 52);
  const cagrPct =
    input.initialCapital > 0 && equity > 0
      ? Number((((Math.pow(equity / input.initialCapital, 1 / yearsSpan) - 1) * 100)).toFixed(2))
      : 0;
  const meanRet = tradeReturns.length ? tradeReturns.reduce((a, b) => a + b, 0) / tradeReturns.length : 0;
  const stdRet =
    tradeReturns.length > 1
      ? Math.sqrt(tradeReturns.reduce((s, r) => s + (r - meanRet) ** 2, 0) / (tradeReturns.length - 1))
      : 0;
  const cyclesPerYear = Math.min(252, Math.max(1, tradeReturns.length / yearsSpan));
  const sharpe = stdRet > 0 ? Number(((meanRet / stdRet) * Math.sqrt(cyclesPerYear)).toFixed(2)) : 0;
  const calmar = maxDdPct > 0 ? Number((cagrPct / maxDdPct).toFixed(2)) : 0;
  const avgMarginUsed = trades.length ? Number((trades.reduce((s, t) => s + t.marginUsed, 0) / trades.length).toFixed(2)) : 0;
  const marginRocPct = avgMarginUsed > 0 ? Number(((netPnlTotal / avgMarginUsed) * 100).toFixed(2)) : 0;

  return {
    ok: true,
    symbol: meta.symbol,
    market: meta.market,
    currency: meta.currency,
    structure: input.structure,
    pricing_model: meta.pricingModel,
    lot_size: meta.lotSize,
    dataProvenance: provenance,
    metrics: {
      initialCapital: input.initialCapital,
      finalEquity: Number(equity.toFixed(2)),
      netPnl: Number(netPnlTotal.toFixed(2)),
      grossPnl: Number(totalGross.toFixed(2)),
      totalReturnPct,
      cagrPct,
      totalStatutoryFees: Number(totalFees.toFixed(2)),
      totalSlippage: Number(totalSlippage.toFixed(2)),
      totalTrades: trades.length,
      winRatePct: trades.length ? Number(((wins.length / trades.length) * 100).toFixed(1)) : 0,
      profitFactor,
      maxDrawdownPct: Number(maxDdPct.toFixed(2)),
      sharpeRatio: sharpe,
      calmarRatio: calmar,
      avgMarginUsed,
      marginRocPct,
    },
    trades,
    equityCurve,
  };
}

function emptyMetrics(initialCapital: number) {
  return {
    initialCapital,
    finalEquity: initialCapital,
    netPnl: 0,
    grossPnl: 0,
    totalReturnPct: 0,
    cagrPct: 0,
    totalStatutoryFees: 0,
    totalSlippage: 0,
    totalTrades: 0,
    winRatePct: 0,
    profitFactor: null,
    maxDrawdownPct: 0,
    sharpeRatio: 0,
    calmarRatio: 0,
    avgMarginUsed: 0,
    marginRocPct: 0,
  };
}
