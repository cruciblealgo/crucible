/**
 * src/lib/execution/us-session-guard.ts
 *
 * Pre-Flight US Market Session (Core RTH & 23x5 Extended/Overnight),
 * SEC Rule 15c3-5 Fat-Finger Notional/Quantity Caps, Price Collar & Staleness Guards.
 *
 * 1. Core Regular Hours (RTH): 09:30 - 16:00 ET (safe window 09:35 - 15:55 ET, skipping auctions).
 * 2. 23x5 Extended/Overnight Schedule (opt-in via `allowExtendedHours: true`):
 *    - Overnight: 21:00 - 04:00 ET (Sun 21:00 ET through Fri 04:00 ET)
 *    - Pre-Market: 04:00 - 09:30 ET
 *    - Post-Market: 16:00 - 20:00 ET
 *    - Daily Maintenance Pause: 20:00 - 21:00 ET (Mon-Thu, blocked for corporate actions & trade-date rollover)
 * 3. Enforces LIMIT-only orders in extended/overnight hours and marketable LIMIT collars (±0.35% default).
 * 4. Enforces SEC Rule 15c3-5 fat-finger single-order notional & share quantity caps.
 * 5. Fails closed on stale decision quotes (>60s RTH, >30s extended/overnight).
 */

export type UsSessionPhase =
  | 'CORE'
  | 'PRE_MARKET'
  | 'POST_MARKET'
  | 'OVERNIGHT'
  | 'MAINTENANCE_PAUSE'
  | 'CLOSED';

export interface UsSessionCheckOptions {
  allowExtendedHours?: boolean;
}

export interface UsSessionCheckResult {
  allowed: boolean;
  isRegularHours: boolean;
  isAuctionWindow: boolean;
  sessionPhase?: UsSessionPhase;
  limitOnlyRequired?: boolean;
  maxCollarPct?: number;
  maxQuoteAgeSeconds?: number;
  reason?: string;
}

// NYSE / NASDAQ full-day market holidays (2025 - 2027)
const US_MARKET_HOLIDAYS = new Set([
  // 2025
  '2025-01-01', '2025-01-20', '2025-02-17', '2025-04-18', '2025-05-26',
  '2025-06-19', '2025-07-04', '2025-09-01', '2025-11-27', '2025-12-25',
  // 2026
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25',
  '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  // 2027
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31',
  '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
]);

function getNewYorkDateParts(now: Date) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(formatter.formatToParts(now).map(p => [p.type, p.value]));
  const dateStr = `${parts.year}-${parts.month}-${parts.day}`;
  const hours = Number(parts.hour) % 24;
  const minutes = Number(parts.minute);
  return { dateStr, weekday: parts.weekday, hours, minutes };
}

/**
 * Checks whether current time falls within safe US trading hours.
 * - Default (`allowExtendedHours = false`): Core RTH excluding 5-min open/close auctions (09:35 - 15:55 ET, Mon-Fri).
 * - 23x5 Mode (`allowExtendedHours = true`): Sun 21:00 ET through Fri 20:00 ET, blocking the 20:00-21:00 ET
 *   daily maintenance pause, 09:30-09:35 / 15:55-16:00 ET auction windows, and US market holidays.
 */
export function checkUsMarketSession(
  now: Date = new Date(),
  options: UsSessionCheckOptions = {},
): UsSessionCheckResult {
  const allowExtendedHours = Boolean(options.allowExtendedHours);

  // Allow test bypass only outside production
  if (
    process.env.NODE_ENV === 'test' ||
    (process.env.NODE_ENV !== 'production' && process.env.ALLOW_EXTENDED_TEST === '1')
  ) {
    return {
      allowed: true,
      isRegularHours: true,
      isAuctionWindow: false,
      sessionPhase: 'CORE',
      limitOnlyRequired: false,
      maxCollarPct: 1.0,
      maxQuoteAgeSeconds: 60,
    };
  }

  const { dateStr, weekday, hours, minutes } = getNewYorkDateParts(now);
  const minuteOfDay = hours * 60 + minutes;

  const overnightStart = 21 * 60; // 21:00 ET
  const maintenanceStart = 20 * 60; // 20:00 ET
  const preMarketStart = 4 * 60; // 04:00 ET
  const sessionStart = 9 * 60 + 30; // 09:30 ET
  const safeStart = 9 * 60 + 35; // 09:35 ET (skip first 5 mins opening auction)
  const safeEnd = 15 * 60 + 55; // 15:55 ET (skip last 5 mins closing auction)
  const sessionEnd = 16 * 60; // 16:00 ET

  if (US_MARKET_HOLIDAYS.has(dateStr)) {
    return {
      allowed: false,
      isRegularHours: false,
      isAuctionWindow: false,
      sessionPhase: 'CLOSED',
      reason: `US exchanges are closed for market holiday (${dateStr}).`,
    };
  }

  if (weekday === 'Sat') {
    return {
      allowed: false,
      isRegularHours: false,
      isAuctionWindow: false,
      sessionPhase: 'CLOSED',
      reason: 'US exchanges are closed on Saturdays.',
    };
  }

  if (weekday === 'Sun') {
    if (allowExtendedHours && minuteOfDay >= overnightStart) {
      return {
        allowed: true,
        isRegularHours: false,
        isAuctionWindow: false,
        sessionPhase: 'OVERNIGHT',
        limitOnlyRequired: true,
        maxCollarPct: 0.5,
        maxQuoteAgeSeconds: 30,
      };
    }
    return {
      allowed: false,
      isRegularHours: false,
      isAuctionWindow: false,
      sessionPhase: 'CLOSED',
      reason: allowExtendedHours
        ? 'US 23x5 overnight session opens Sunday at 21:00 ET.'
        : 'US exchanges are closed on weekends.',
    };
  }

  // Auction windows (09:30-09:35 ET and 15:55-16:00 ET) are always blocked
  if (minuteOfDay >= sessionStart && minuteOfDay < safeStart) {
    return {
      allowed: false,
      isRegularHours: true,
      isAuctionWindow: true,
      sessionPhase: 'CORE',
      reason: 'Opening auction volatility window (09:30 - 09:35 ET). Rebalance paused to protect against auction slippage.',
    };
  }

  if (minuteOfDay >= safeEnd && minuteOfDay < sessionEnd) {
    return {
      allowed: false,
      isRegularHours: true,
      isAuctionWindow: true,
      sessionPhase: 'CORE',
      reason: 'Closing auction window (15:55 - 16:00 ET). Rebalance paused to avoid market-on-close imbalances.',
    };
  }

  // Core Regular Trading Hours (09:35 - 15:55 ET)
  if (minuteOfDay >= safeStart && minuteOfDay < safeEnd) {
    return {
      allowed: true,
      isRegularHours: true,
      isAuctionWindow: false,
      sessionPhase: 'CORE',
      limitOnlyRequired: false,
      maxCollarPct: 1.0,
      maxQuoteAgeSeconds: 60,
    };
  }

  if (!allowExtendedHours) {
    return {
      allowed: false,
      isRegularHours: false,
      isAuctionWindow: false,
      sessionPhase: 'CLOSED',
      reason: 'Outside US regular trading hours (09:30 - 16:00 ET).',
    };
  }

  // 23x5 Extended / Overnight Session handling (Mon-Fri)
  if (minuteOfDay >= maintenanceStart && minuteOfDay < overnightStart) {
    return {
      allowed: false,
      isRegularHours: false,
      isAuctionWindow: false,
      sessionPhase: 'MAINTENANCE_PAUSE',
      reason: weekday === 'Fri'
        ? 'US 23x5 trading closes Friday at 20:00 ET for the weekend.'
        : 'Daily US 23x5 maintenance pause (20:00 - 21:00 ET) for corporate actions and trade-date rollover.',
    };
  }

  if (weekday === 'Fri' && minuteOfDay >= overnightStart) {
    return {
      allowed: false,
      isRegularHours: false,
      isAuctionWindow: false,
      sessionPhase: 'CLOSED',
      reason: 'US 23x5 trading is closed Friday after 20:00 ET until Sunday 21:00 ET.',
    };
  }

  const sessionPhase: UsSessionPhase =
    minuteOfDay >= preMarketStart && minuteOfDay < sessionStart
      ? 'PRE_MARKET'
      : minuteOfDay >= sessionEnd && minuteOfDay < maintenanceStart
        ? 'POST_MARKET'
        : 'OVERNIGHT';

  return {
    allowed: true,
    isRegularHours: false,
    isAuctionWindow: false,
    sessionPhase,
    limitOnlyRequired: true,
    maxCollarPct: 0.5,
    maxQuoteAgeSeconds: 30,
  };
}

/**
 * Computes marketable LIMIT price with a slippage collar (default ±0.35%).
 */
export function calculateLimitCollar(options: {
  side: 'buy' | 'sell';
  decisionPrice: number;
  collarPct?: number; // default 0.35%
}): number {
  const { side, decisionPrice, collarPct = 0.35 } = options;
  if (!Number.isFinite(decisionPrice) || decisionPrice <= 0) {
    throw new Error(`INVALID_DECISION_PRICE: Price must be positive, received ${decisionPrice}`);
  }

  const multiplier = side === 'buy' ? 1 + (collarPct / 100) : 1 - (collarPct / 100);
  return Number((decisionPrice * multiplier).toFixed(2));
}

/**
 * Verifies that a quote timestamp is strictly fresh (<60 seconds old).
 */
export function assertQuoteFreshness(timestampIso: string, maxAgeSeconds = 60, now: Date = new Date()): void {
  const quoteTime = Date.parse(timestampIso);
  if (!Number.isFinite(quoteTime)) {
    throw new Error('INVALID_QUOTE_TIMESTAMP: Quote timestamp is not a valid date.');
  }

  const ageMs = now.getTime() - quoteTime;
  if (ageMs < 0) {
    throw new Error('FUTURE_DATED_QUOTE: Quote timestamp cannot be in the future.');
  }

  if (ageMs > maxAgeSeconds * 1000) {
    throw new Error(
      `STALE_DECISION_QUOTE: Quote is ${(ageMs / 1000).toFixed(1)}s old, exceeding maximum allowable age of ${maxAgeSeconds}s.`
    );
  }
}

export interface UsOrderSafetyInput {
  symbol: string;
  side: 'BUY' | 'SELL';
  orderType: 'LIMIT' | 'MARKET';
  quantity: number;
  decisionPrice: number;
  limitPrice?: number;
  session?: UsSessionCheckResult;
  maxOrderNotionalUsd?: number;
  maxOrderQty?: number;
}

/**
 * SEC Rule 15c3-5 Pre-Trade Fat-Finger & 23x5 Extended-Hours Order Guard.
 * Rejects market orders in extended/overnight hours, enforces single-order
 * notional & quantity caps, and verifies limit price collars against decisionPrice.
 */
export function assertUsOrderSafety(input: UsOrderSafetyInput): void {
  const {
    symbol,
    orderType,
    quantity,
    decisionPrice,
    limitPrice,
    session,
    maxOrderNotionalUsd = Number(process.env.US_MAX_ORDER_NOTIONAL_USD || 100_000),
    maxOrderQty = Number(process.env.US_MAX_ORDER_QTY || 10_000),
  } = input;

  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error(`INVALID_ORDER_QTY: Quantity for ${symbol} must be positive, received ${quantity}.`);
  }
  if (!Number.isFinite(decisionPrice) || decisionPrice <= 0) {
    throw new Error(`INVALID_DECISION_PRICE: Price for ${symbol} must be positive, received ${decisionPrice}.`);
  }
  if (session?.limitOnlyRequired && orderType !== 'LIMIT') {
    throw new Error(
      `EXTENDED_HOURS_MARKET_ORDER_FORBIDDEN: ${symbol} cannot use ${orderType} during ${session.sessionPhase || 'extended'} hours; LIMIT orders are mandatory.`
    );
  }
  if (quantity > maxOrderQty) {
    throw new Error(
      `FAT_FINGER_QTY_EXCEEDED: ${symbol} quantity ${quantity} exceeds single-order cap of ${maxOrderQty} shares.`
    );
  }
  const referencePrice = orderType === 'LIMIT' && Number.isFinite(limitPrice) && (limitPrice as number) > 0
    ? (limitPrice as number)
    : decisionPrice;
  const orderNotional = quantity * referencePrice;
  if (orderNotional > maxOrderNotionalUsd) {
    throw new Error(
      `FAT_FINGER_NOTIONAL_EXCEEDED: ${symbol} order notional $${orderNotional.toFixed(2)} exceeds SEC 15c3-5 single-order cap of $${maxOrderNotionalUsd.toFixed(2)}.`
    );
  }
  if (orderType === 'LIMIT') {
    if (!Number.isFinite(limitPrice) || (limitPrice as number) <= 0) {
      throw new Error(`INVALID_LIMIT_PRICE: ${symbol} LIMIT order requires a positive limitPrice.`);
    }
    const maxAllowedDeviationPct = session?.maxCollarPct ?? (session?.limitOnlyRequired ? 0.5 : 2.0);
    const deviationPct = (Math.abs((limitPrice as number) - decisionPrice) / decisionPrice) * 100;
    if (deviationPct > maxAllowedDeviationPct + 0.01) {
      throw new Error(
        `ORDER_COLLAR_BREACH: ${symbol} limitPrice $${(limitPrice as number).toFixed(2)} deviates ${deviationPct.toFixed(2)}% from decisionPrice $${decisionPrice.toFixed(2)} (max ${maxAllowedDeviationPct}%).`
      );
    }
  }
}
