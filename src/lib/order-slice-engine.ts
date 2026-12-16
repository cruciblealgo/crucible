/**
 * Crucible Technologies — SEBI Exchange Freeze-Limit Order Slicing Engine
 * =======================================================================
 * Prevents National Stock Exchange (NSE) RMS rejection Error 16273:
 * "Quantity exceeds maximum permissible order freeze limit".
 *
 * Statutory Exchange Order Quantity Freeze Limits (NSE/BSE Master Circular):
 * - NIFTY Options: 1,800 contracts
 * - BANKNIFTY Options: 900 contracts
 * - FINNIFTY Options: 1,800 contracts
 * - MIDCPNIFTY Options: 4,200 contracts
 * - SENSEX / BANKEX: 1,000 contracts
 * - Top Stock Options (RELIANCE: 2,500, HDFCBANK: 3,300, etc.)
 * - Cash Equity Delivery/Intraday: 50,000 shares per single order
 */

export const OFFICIAL_NSE_FREEZE_LIMITS: Record<string, number> = {
  NIFTY: 1800,
  NIFTY50: 1800,
  'NIFTY 50': 1800,
  BANKNIFTY: 900,
  'NIFTY BANK': 900,
  FINNIFTY: 1800,
  MIDCPNIFTY: 4200,
  SENSEX: 1000,
  BANKEX: 1000,
  RELIANCE: 2500,
  HDFCBANK: 3300,
  ICICIBANK: 4200,
  INFY: 2400,
  TCS: 1750,
  SBIN: 4500,
  TATAMOTORS: 3800,
  BAJFINANCE: 1250,
  DEFAULT_INDEX: 1800,
  DEFAULT_EQUITY: 50000,
};

/**
 * Normalizes an instrument symbol and returns its statutory SEBI freeze limit.
 */
export function getExchangeFreezeLimit(symbol: string): number {
  if (!symbol) return OFFICIAL_NSE_FREEZE_LIMITS.DEFAULT_EQUITY;

  const upper = symbol.toUpperCase().replace(/^(NSE:|BSE:|NFO:|BFO:)/i, '').trim();

  // 1. Check direct match
  if (OFFICIAL_NSE_FREEZE_LIMITS[upper]) {
    return OFFICIAL_NSE_FREEZE_LIMITS[upper];
  }

  // 2. Check prefix / derivative underlying match (e.g. NIFTY24NOV25000CE -> NIFTY)
  for (const [key, limit] of Object.entries(OFFICIAL_NSE_FREEZE_LIMITS)) {
    if (key.startsWith('DEFAULT_')) continue;
    if (upper.startsWith(key) || upper.includes(key)) {
      return limit;
    }
  }

  // 3. Fallback for generic derivatives vs cash
  if (upper.endsWith('CE') || upper.endsWith('PE') || upper.includes('FUT')) {
    return OFFICIAL_NSE_FREEZE_LIMITS.DEFAULT_INDEX;
  }

  return OFFICIAL_NSE_FREEZE_LIMITS.DEFAULT_EQUITY;
}

// Statutory exchange derivative lot sizes (NSE/BSE)
export const STATUTORY_LOT_SIZES: Record<string, number> = {
  NIFTY: 65,
  BANKNIFTY: 30,
  FINNIFTY: 40,
  MIDCPNIFTY: 75,
  SENSEX: 10,
  BANKEX: 15,
};

/**
 * Resolves the statutory trading lot size for a security.
 * Applies strictly to F&O derivatives (Options/Futures).
 * Cash equities & CNC ETF deliveries default to lot size 1.
 */
export function resolveDerivativeLotSize(symbol: string, product?: string): number {
  if (product === 'CNC' || product === 'DELIVERY') {
    return 1;
  }
  const upper = (symbol || '').toUpperCase().trim();
  const isDerivative = upper.endsWith('CE') || upper.endsWith('PE') || upper.includes('FUT') || product === 'NRML';
  if (!isDerivative) {
    return 1;
  }
  for (const [key, lot] of Object.entries(STATUTORY_LOT_SIZES)) {
    if (upper.includes(key) || upper.startsWith(key)) {
      return lot;
    }
  }
  return 1;
}

/**
 * Slices an order quantity into an array of compliant batch quantities under the freeze limit.
 * Crucially floors each batch to the statutory lot size multiple so exchange RMS does not reject.
 */
export function sliceOrderQuantity(totalQty: number, freezeLimit: number, lotSize: number = 1): number[] {
  const safeTotal = Math.max(1, Math.round(totalQty));
  const safeLimit = Math.max(1, Math.round(freezeLimit));
  const safeLot = Math.max(1, Math.round(lotSize));

  if (safeTotal <= safeLimit) {
    return [safeTotal];
  }

  // Floor slice limit to statutory lot size multiple
  let effectiveLimit = safeLimit;
  if (safeLot > 1) {
    effectiveLimit = Math.floor(safeLimit / safeLot) * safeLot;
    if (effectiveLimit === 0) effectiveLimit = safeLot;
  }

  const batches: number[] = [];
  let remaining = safeTotal;

  while (remaining > 0) {
    const currentBatch = Math.min(remaining, effectiveLimit);
    batches.push(currentBatch);
    remaining -= currentBatch;
  }

  return batches;
}

/**
 * Universal basket slicer:
 * Inspects every order in a basket. If quantity > freeze limit,
 * slices it into multiple compliant child orders while preserving all order metadata and lot multiples.
 */
export function sliceBasketOrders<T extends { symbol: string; quantity: number; product?: string }>(
  items: T[]
): { slicedOrders: T[]; wasSliced: boolean; originalCount: number; slicedCount: number } {
  let wasSliced = false;
  const slicedOrders: T[] = [];

  for (const item of items) {
    const limit = getExchangeFreezeLimit(item.symbol);
    const lotSize = resolveDerivativeLotSize(item.symbol, item.product);

    if (item.quantity > limit) {
      wasSliced = true;
      const batches = sliceOrderQuantity(item.quantity, limit, lotSize);
      for (const batchQty of batches) {
        slicedOrders.push({
          ...item,
          quantity: batchQty,
        });
      }
    } else {
      slicedOrders.push(item);
    }
  }

  return {
    slicedOrders,
    wasSliced,
    originalCount: items.length,
    slicedCount: slicedOrders.length,
  };
}

