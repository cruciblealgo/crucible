/**
 * Statutory Transaction Cost Engine (India)
 * Models exact SEBI turnover fees, STT, stamp duty, exchange transaction charges,
 * brokerage, and GST down to the paisa.
 *
 * Lightweight and 100% browser-safe (zero Node.js/fs dependencies).
 */

export interface TransactionCostParams {
  turnover: number;
  premiumTurnover?: number;
  segment: 'EQUITY_INTRADAY' | 'EQUITY_DELIVERY' | 'FUTURES' | 'OPTIONS' | 'STRADDLE';
  side: 'BUY' | 'SELL' | 'ROUND_TRIP';
  tradeDate?: string;
  brokeragePerOrder?: number;
}

export interface TransactionCostBreakdown {
  totalCost: number;
  brokerage: number;
  stt: number;
  exchangeCharges: number;
  sebiFee: number;
  stampDuty: number;
  gst: number;
}

export function calculateIndianTransactionCosts(params: TransactionCostParams): TransactionCostBreakdown {
  const { turnover, premiumTurnover, segment, side, tradeDate, brokeragePerOrder = 20 } = params;
  const dateStr = tradeDate ? tradeDate.split(' ')[0] : '2026-04-01';

  // Statutory STT rates:
  // Post-April 1, 2026: Options sell = 0.15%, Futures sell = 0.05%
  // Oct 2024 - Mar 2026: Options sell = 0.10%, Futures sell = 0.02%
  // Prior to Oct 2024: Options sell = 0.0625%, Futures sell = 0.0125%
  const isPostApril2026 = dateStr >= '2026-04-01';
  const isPostOct2024 = dateStr >= '2024-10-01';

  let sttRate = 0;
  if (segment === 'EQUITY_INTRADAY') {
    sttRate = side === 'BUY' ? 0.0 : 0.00025; // 0.025% on sell side
  } else if (segment === 'EQUITY_DELIVERY') {
    sttRate = 0.001; // 0.1% buy & sell
  } else if (segment === 'FUTURES') {
    sttRate = side === 'BUY' ? 0.0 : (isPostApril2026 ? 0.0005 : (isPostOct2024 ? 0.0002 : 0.000125));
  } else if (segment === 'OPTIONS' || segment === 'STRADDLE') {
    sttRate = side === 'BUY' ? 0.0 : (isPostApril2026 ? 0.0015 : (isPostOct2024 ? 0.0010 : 0.000625));
  }

  const effectiveTurnover = (segment === 'OPTIONS' || segment === 'STRADDLE')
    ? (premiumTurnover ?? turnover)
    : turnover;

  const stt = side === 'ROUND_TRIP'
    ? (segment === 'EQUITY_DELIVERY' ? effectiveTurnover * sttRate * 2 : effectiveTurnover * sttRate)
    : effectiveTurnover * sttRate;

  // Exchange Turnover Charges
  const exRate = segment === 'OPTIONS' || segment === 'STRADDLE'
    ? 0.0003503 // 0.03503% of premium turnover
    : segment === 'FUTURES'
    ? 0.0000173 // 0.00173%
    : 0.0000297; // 0.00297% equity
  const exchangeCharges = (side === 'ROUND_TRIP' ? 2 : 1) * effectiveTurnover * exRate;

  // SEBI Turnover Fee: ₹10 per crore (0.0001%)
  const sebiFee = (side === 'ROUND_TRIP' ? 2 : 1) * effectiveTurnover * 0.000001;

  // Stamp Duty (Buy side only)
  let stampRate = 0;
  if (segment === 'EQUITY_INTRADAY') stampRate = 0.00003; // 0.003%
  else if (segment === 'EQUITY_DELIVERY') stampRate = 0.00015; // 0.015%
  else if (segment === 'FUTURES') stampRate = 0.00002; // 0.002%
  else if (segment === 'OPTIONS' || segment === 'STRADDLE') stampRate = 0.00003; // 0.003% on premium
  const stampDuty = (side === 'BUY' || side === 'ROUND_TRIP') ? effectiveTurnover * stampRate : 0;

  // Brokerage: ₹20 flat per order leg for Options/Straddles; capped at 0.03% for Equity Intraday/Futures
  const legCount = segment === 'STRADDLE' ? (side === 'ROUND_TRIP' ? 4 : 2) : (side === 'ROUND_TRIP' ? 2 : 1);
  const isOptionSegment = segment === 'OPTIONS' || segment === 'STRADDLE';
  const brokerage = isOptionSegment
    ? legCount * brokeragePerOrder
    : legCount * Math.min(brokeragePerOrder, effectiveTurnover * 0.0003);

  // GST: 18% on (Brokerage + Exchange Charges + SEBI fee)
  const gst = (brokerage + exchangeCharges + sebiFee) * 0.18;

  const totalCost = Math.round((brokerage + stt + exchangeCharges + sebiFee + stampDuty + gst) * 100) / 100;

  return {
    totalCost,
    brokerage: Math.round(brokerage * 100) / 100,
    stt: Math.round(stt * 100) / 100,
    exchangeCharges: Math.round(exchangeCharges * 100) / 100,
    sebiFee: Math.round(sebiFee * 100) / 100,
    stampDuty: Math.round(stampDuty * 100) / 100,
    gst: Math.round(gst * 100) / 100,
  };
}

