import { resolveTlhProxy, type TlhProxyCandidate } from './tlh-proxies';

export type TlhMarket = 'US' | 'INDIA';
export type TlhLotPrecision = 'EXACT_FIFO' | 'ESTIMATED_AVG_COST';
export type TlhTaxTerm = 'SHORT_TERM' | 'LONG_TERM';

export interface TaxLotInput {
  symbol: string;
  quantity: number;
  costBasisPerShare: number;
  currentPrice: number;
  acquiredAt?: string; // ISO date string; omitted for average-cost holdings
  isExactLot?: boolean;
}

export interface BrokerFillRecord {
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  price: number;
  executedAt: string;
}

export interface TlhPlanInput {
  market: TlhMarket;
  lots: TaxLotInput[];
  recentActivity?: BrokerFillRecord[];
  asOfDate?: Date;
  stcgTaxRate?: number; // US default 0.32, India statutory 0.20
  ltcgTaxRate?: number; // US default 0.15, India statutory 0.125
  minLossThreshold?: number; // Default: $100 (US) / ₹5,000 (India)
  minBenefitMultiplier?: number; // Default: 2.0 (taxSavings > cost * 2)
  holdCashMode?: boolean;
  customProxies?: Record<string, string>;
  proxyPrices?: Record<string, number>;
}

export interface TlhHarvestCandidate {
  symbol: string;
  quantity: number;
  costBasisPerShare: number;
  currentPrice: number;
  acquiredAt: string | null;
  holdingDays: number | null;
  taxTerm: TlhTaxTerm;
  taxRateUsed: number;
  unrealizedLoss: number;
  estimatedTaxSavings: number;
  estimatedRoundTripCost: number;
  netBenefit: number;
  proxy: TlhProxyCandidate | null;
  proxyQuantity: number;
  washSaleBlocked: boolean;
  sameDayDeliveryBlocked: boolean;
  eligible: boolean;
  skipReason: string | null;
}

export interface TlhTradeLeg {
  symbol: string;
  side: 'SELL' | 'BUY';
  quantity: number;
  estimatedPrice: number;
  estimatedValue: number;
  isTlhHarvestLeg: true;
  linkedLossSymbol: string;
}

export interface TlhPlanResult {
  market: TlhMarket;
  currency: 'USD' | 'INR';
  lotPrecision: TlhLotPrecision;
  holdCashMode: boolean;
  eligibleCandidates: TlhHarvestCandidate[];
  skippedCandidates: TlhHarvestCandidate[];
  pairedTradeLegs: TlhTradeLeg[];
  totalHarvestableLoss: number;
  totalEstimatedTaxSavings: number;
  totalEstimatedRoundTripCost: number;
  netTaxAlpha: number;
  warnings: string[];
  taxDisclosure: string;
}

/**
 * Reconstructs open FIFO tax lots from chronological broker fill history.
 */
export function reconstructFifoLotsFromFills(
  fills: BrokerFillRecord[],
  currentPrices: Record<string, number>
): TaxLotInput[] {
  const sorted = [...fills].sort(
    (a, b) => new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime()
  );
  const queues = new Map<string, Array<{ qty: number; price: number; executedAt: string }>>();

  for (const fill of sorted) {
    const sym = fill.symbol.trim().toUpperCase();
    const queue = queues.get(sym) || [];
    if (fill.side === 'BUY') {
      queue.push({ qty: fill.quantity, price: fill.price, executedAt: fill.executedAt });
    } else {
      let remaining = fill.quantity;
      while (remaining > 0 && queue.length > 0) {
        const head = queue[0];
        if (head.qty <= remaining) {
          remaining -= head.qty;
          queue.shift();
        } else {
          head.qty -= remaining;
          remaining = 0;
        }
      }
    }
    queues.set(sym, queue);
  }

  const openLots: TaxLotInput[] = [];
  for (const [symbol, queue] of queues.entries()) {
    const currentPrice = currentPrices[symbol] ?? 0;
    for (const lot of queue) {
      if (lot.qty > 0) {
        openLots.push({
          symbol,
          quantity: lot.qty,
          costBasisPerShare: lot.price,
          currentPrice,
          acquiredAt: lot.executedAt,
          isExactLot: true,
        });
      }
    }
  }
  return openLots;
}

export function estimateRoundTripCost(market: TlhMarket, sellNotional: number, buyNotional: number): number {
  if (market === 'INDIA') {
    // Delivery equity: STT 0.1% each side, Stamp Duty 0.015% buy, Exchange+SEBI ~0.00335% each side + 18% GST, DP ₹15.93
    const stt = (sellNotional + buyNotional) * 0.001;
    const stamp = buyNotional * 0.00015;
    const exchAndSebi = (sellNotional + buyNotional) * 0.0000335;
    const gst = exchAndSebi * 0.18;
    const dp = sellNotional > 0 ? 15.93 : 0;
    return Number((stt + stamp + exchAndSebi + gst + dp).toFixed(2));
  }

  // US: Zero-commission broker assumption + SEC/FINRA sell fee + ~5 bps spread/slippage per leg
  const regulatory = sellNotional * 0.0000278;
  const spreadSlippage = (sellNotional + buyNotional) * 0.0005;
  return Number((regulatory + spreadSlippage).toFixed(2));
}

function isSameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

export function buildTaxLossHarvestPlan(input: TlhPlanInput): TlhPlanResult {
  const asOf = input.asOfDate ?? new Date();
  const isUS = input.market === 'US';
  const currency: 'USD' | 'INR' = isUS ? 'USD' : 'INR';
  const stcgRate = input.stcgTaxRate ?? (isUS ? 0.32 : 0.20);
  const ltcgRate = input.ltcgTaxRate ?? (isUS ? 0.15 : 0.125);
  const minLoss = input.minLossThreshold ?? (isUS ? 100 : 5000);
  const minMultiplier = input.minBenefitMultiplier ?? 2.0;
  const holdCashMode = Boolean(input.holdCashMode);
  const recent = input.recentActivity || [];

  const hasExactLots =
    input.lots.length > 0 && input.lots.every((l) => l.isExactLot === true || Boolean(l.acquiredAt));
  const lotPrecision: TlhLotPrecision = hasExactLots ? 'EXACT_FIFO' : 'ESTIMATED_AVG_COST';

  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  const washBlockedSymbols = new Set<string>();
  const sameDaySymbols = new Set<string>();

  for (const act of recent) {
    const sym = act.symbol.trim().toUpperCase();
    const dt = new Date(act.executedAt);
    if (Number.isNaN(dt.getTime())) continue;
    if (isUS && act.side === 'BUY' && asOf.getTime() - dt.getTime() <= thirtyDaysMs && dt <= asOf) {
      washBlockedSymbols.add(sym);
    }
    if (!isUS && isSameCalendarDay(dt, asOf)) {
      sameDaySymbols.add(sym);
    }
  }

  const eligibleCandidates: TlhHarvestCandidate[] = [];
  const skippedCandidates: TlhHarvestCandidate[] = [];
  const pairedTradeLegs: TlhTradeLeg[] = [];

  for (const lot of input.lots) {
    const sym = lot.symbol.trim().toUpperCase();
    if (lot.quantity <= 0 || lot.currentPrice <= 0 || lot.costBasisPerShare <= lot.currentPrice) {
      continue;
    }

    const unrealizedLoss = Number(((lot.costBasisPerShare - lot.currentPrice) * lot.quantity).toFixed(2));
    let holdingDays: number | null = null;
    if (lot.acquiredAt) {
      const acq = new Date(lot.acquiredAt);
      if (!Number.isNaN(acq.getTime())) {
        holdingDays = Math.max(0, Math.floor((asOf.getTime() - acq.getTime()) / (24 * 60 * 60 * 1000)));
      }
    }

    const taxTerm: TlhTaxTerm = holdingDays !== null && holdingDays > 365 ? 'LONG_TERM' : 'SHORT_TERM';
    const taxRateUsed = taxTerm === 'LONG_TERM' ? ltcgRate : stcgRate;
    const estimatedTaxSavings = Number((unrealizedLoss * taxRateUsed).toFixed(2));

    const sellNotional = lot.currentPrice * lot.quantity;
    const washSaleBlocked = isUS && washBlockedSymbols.has(sym);
    const sameDayDeliveryBlocked = !isUS && sameDaySymbols.has(sym);

    const proxy = holdCashMode
      ? null
      : resolveTlhProxy(sym, input.market, input.customProxies, isUS ? washBlockedSymbols : undefined);
    const proxyPrice = proxy ? (input.proxyPrices?.[proxy.proxySymbol] ?? lot.currentPrice) : 0;
    const proxyQuantity =
      proxy && proxyPrice > 0
        ? isUS
          ? Number((sellNotional / proxyPrice).toFixed(4))
          : Math.max(1, Math.floor(sellNotional / proxyPrice))
        : 0;
    const buyNotional = proxy && proxyQuantity > 0 ? proxyQuantity * proxyPrice : 0;
    const estimatedRoundTripCost = estimateRoundTripCost(input.market, sellNotional, buyNotional);
    const netBenefit = Number((estimatedTaxSavings - estimatedRoundTripCost).toFixed(2));

    let skipReason: string | null = null;
    if (washSaleBlocked) {
      skipReason = `US 30-day wash-sale guard: ${sym} was purchased within the past 30 days in Crucible history.`;
    } else if (sameDayDeliveryBlocked) {
      skipReason = `India same-day delivery guard: ${sym} has same-day activity today; defer to next trading session to preserve delivery capital loss treatment.`;
    } else if (unrealizedLoss < minLoss) {
      skipReason = `Unrealized loss (${currency} ${unrealizedLoss.toFixed(2)}) is below minimum threshold (${currency} ${minLoss}).`;
    } else if (estimatedTaxSavings <= estimatedRoundTripCost * minMultiplier) {
      skipReason = `Estimated tax savings (${currency} ${estimatedTaxSavings.toFixed(2)}) do not clear ${minMultiplier}x round-trip cost hurdle (${currency} ${(estimatedRoundTripCost * minMultiplier).toFixed(2)}).`;
    } else if (!holdCashMode && !proxy) {
      skipReason = `No eligible non-identical proxy found for ${sym}; enable holdCashMode or supply a custom proxy.`;
    }

    const candidate: TlhHarvestCandidate = {
      symbol: sym,
      quantity: lot.quantity,
      costBasisPerShare: lot.costBasisPerShare,
      currentPrice: lot.currentPrice,
      acquiredAt: lot.acquiredAt ?? null,
      holdingDays,
      taxTerm,
      taxRateUsed,
      unrealizedLoss,
      estimatedTaxSavings,
      estimatedRoundTripCost,
      netBenefit,
      proxy,
      proxyQuantity,
      washSaleBlocked,
      sameDayDeliveryBlocked,
      eligible: skipReason === null,
      skipReason,
    };

    if (candidate.eligible) {
      eligibleCandidates.push(candidate);
      pairedTradeLegs.push({
        symbol: sym,
        side: 'SELL',
        quantity: lot.quantity,
        estimatedPrice: lot.currentPrice,
        estimatedValue: Number(sellNotional.toFixed(2)),
        isTlhHarvestLeg: true,
        linkedLossSymbol: sym,
      });
      if (proxy && proxyQuantity > 0) {
        pairedTradeLegs.push({
          symbol: proxy.proxySymbol,
          side: 'BUY',
          quantity: proxyQuantity,
          estimatedPrice: proxyPrice,
          estimatedValue: Number(buyNotional.toFixed(2)),
          isTlhHarvestLeg: true,
          linkedLossSymbol: sym,
        });
      }
    } else {
      skippedCandidates.push(candidate);
    }
  }

  const totalHarvestableLoss = Number(
    eligibleCandidates.reduce((s, c) => s + c.unrealizedLoss, 0).toFixed(2)
  );
  const totalEstimatedTaxSavings = Number(
    eligibleCandidates.reduce((s, c) => s + c.estimatedTaxSavings, 0).toFixed(2)
  );
  const totalEstimatedRoundTripCost = Number(
    eligibleCandidates.reduce((s, c) => s + c.estimatedRoundTripCost, 0).toFixed(2)
  );
  const netTaxAlpha = Number((totalEstimatedTaxSavings - totalEstimatedRoundTripCost).toFixed(2));

  const warnings: string[] = [];
  if (isUS) {
    warnings.push(
      'IRS Wash-Sale Scope Notice: Crucible checks your Crucible order history only and cannot inspect external, spousal, or IRA accounts.'
    );
  }
  if (lotPrecision === 'ESTIMATED_AVG_COST') {
    warnings.push(
      'Lot Precision Notice: Using broker average-cost holdings fallback (ESTIMATED_AVG_COST). Import exact FIFO tax lots for lot-level STCG/LTCG precision.'
    );
  }

  return {
    market: input.market,
    currency,
    lotPrecision,
    holdCashMode,
    eligibleCandidates,
    skippedCandidates,
    pairedTradeLegs,
    totalHarvestableLoss,
    totalEstimatedTaxSavings,
    totalEstimatedRoundTripCost,
    netTaxAlpha,
    warnings,
    taxDisclosure:
      'Software-Only & Non-Tax-Advice Disclosure: Crucible provides automated quantitative calculations for informational purposes only and is not a CPA, tax advisor, SEBI-registered advisor, or SEC RIA. Verify all tax-lot, wash-sale, and capital-gains implications with a qualified tax professional before approving orders.',
  };
}
