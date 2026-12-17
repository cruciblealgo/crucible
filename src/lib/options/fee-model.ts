/**
 * 2026 Options & Futures Statutory Fee + Half-Spread Slippage Engine
 * =====================================================================
 * India F&O (Budget 2026, eff. Apr 1, 2026):
 *   - Options sell STT:         0.15% of premium turnover
 *   - Options ITM exercise STT: 0.15% of intrinsic value
 *   - Futures sell STT:         0.05% of turnover
 *   - Buy-side stamp duty:      0.003% (options) / 0.002% (futures)
 *   - NSE exchange txn:         0.03503% (options) / 0.00173% (futures)
 *   - SEBI turnover fee:        0.0001%
 *   - Brokerage:                ₹20/order (configurable)
 *   - GST:                      18% on (brokerage + exchange txn + SEBI fee)
 *
 * US Options (FY2026):
 *   - SEC Section 31 (Apr 4, 2026): $20.60 / $1,000,000 on sales
 *   - FINRA TAF:                    $0.00279 / contract sold
 *   - OCC clearing fee:             $0.02 / contract (configurable)
 *   - Broker per-contract fee:      $0.00 Alpaca / $0.35 Tradier (configurable)
 *   - Exercise fee:                 $1.00 per exercise event
 */

export interface OptionFeeInput {
  market: 'US' | 'INDIA';
  instrumentType?: 'OPTION' | 'FUTURES';
  side: 'BUY' | 'SELL';
  price: number;
  quantity: number; // shares/units (e.g. lots * lotSize)
  lots: number;
  isExercise?: boolean;
  intrinsicValuePerUnit?: number;
  brokeragePerOrderInr?: number;
  usBrokerPerContractUsd?: number;
  usOccFeePerContractUsd?: number;
  usExerciseFeeUsd?: number;
}

export interface OptionFeeBreakdown {
  stt: number;
  stampDuty: number;
  exchangeTxn: number;
  sebiFee: number;
  gst: number;
  secFee: number;
  finraTaf: number;
  occFee: number;
  brokerage: number;
  exerciseFee: number;
  totalFee: number;
}

export function computeOptionsStatutoryFees(input: OptionFeeInput): OptionFeeBreakdown {
  const qty = Math.max(0, Number(input.quantity || 0));
  const lots = Math.max(0, Number(input.lots || 0));
  const px = Math.max(0, Number(input.price || 0));
  const turnover = px * qty;
  const inst = input.instrumentType || 'OPTION';

  if (input.market === 'INDIA') {
    const brokerage = input.brokeragePerOrderInr ?? 20;
    let stt = 0;
    if (input.isExercise && inst === 'OPTION') {
      const intrinsicTurnover = Math.max(0, Number(input.intrinsicValuePerUnit ?? px)) * qty;
      stt = intrinsicTurnover * 0.0015; // 0.15% ITM exercise STT
    } else if (input.side === 'SELL') {
      stt = turnover * (inst === 'FUTURES' ? 0.0005 : 0.0015); // 0.15% options sell / 0.05% futures sell
    }

    const stampDuty =
      input.side === 'BUY' && !input.isExercise
        ? turnover * (inst === 'FUTURES' ? 0.00002 : 0.00003) // 0.002% futures / 0.003% options
        : 0;

    const exchangeTxn = turnover * (inst === 'FUTURES' ? 0.0000173 : 0.0003503);
    const sebiFee = turnover * 0.000001; // 0.0001%
    const gst = (brokerage + exchangeTxn + sebiFee) * 0.18;

    const totalFee = stt + stampDuty + exchangeTxn + sebiFee + gst + brokerage;
    return {
      stt: Number(stt.toFixed(4)),
      stampDuty: Number(stampDuty.toFixed(4)),
      exchangeTxn: Number(exchangeTxn.toFixed(4)),
      sebiFee: Number(sebiFee.toFixed(4)),
      gst: Number(gst.toFixed(4)),
      secFee: 0,
      finraTaf: 0,
      occFee: 0,
      brokerage: Number(brokerage.toFixed(4)),
      exerciseFee: 0,
      totalFee: Number(totalFee.toFixed(4)),
    };
  }

  // US Options (FY2026)
  const secFee = input.side === 'SELL' ? turnover * (20.6 / 1_000_000) : 0;
  const finraTaf = input.side === 'SELL' ? lots * 0.00279 : 0;
  const occFee = lots * (input.usOccFeePerContractUsd ?? 0.02);
  const brokerage = lots * (input.usBrokerPerContractUsd ?? 0.0);
  const exerciseFee = input.isExercise ? (input.usExerciseFeeUsd ?? 1.0) : 0;
  const totalFee = secFee + finraTaf + occFee + brokerage + exerciseFee;

  return {
    stt: 0,
    stampDuty: 0,
    exchangeTxn: 0,
    sebiFee: 0,
    gst: 0,
    secFee: Number(secFee.toFixed(4)),
    finraTaf: Number(finraTaf.toFixed(4)),
    occFee: Number(occFee.toFixed(4)),
    brokerage: Number(brokerage.toFixed(4)),
    exerciseFee: Number(exerciseFee.toFixed(4)),
    totalFee: Number(totalFee.toFixed(4)),
  };
}

/**
 * Computes realistic execution fill price using live/bar bid/ask when present,
 * otherwise applying configurable spread-bps slippage against close.
 */
export function applyOptionExecutionSlippage(params: {
  side: 'BUY' | 'SELL';
  close: number;
  bid?: number | null;
  ask?: number | null;
  fallbackSpreadBps?: number;
}): { fillPrice: number; slippagePerUnit: number; usedBidAsk: boolean } {
  const { side, close, bid, ask, fallbackSpreadBps = 15 } = params;
  const b = Number(bid || 0);
  const a = Number(ask || 0);
  if (b > 0 && a > 0 && a >= b) {
    const mid = (b + a) / 2;
    const fillPrice = side === 'BUY' ? a : b;
    return {
      fillPrice: Number(fillPrice.toFixed(4)),
      slippagePerUnit: Number(Math.abs(fillPrice - mid).toFixed(4)),
      usedBidAsk: true,
    };
  }

  const halfSpread = (Math.max(0.01, close) * fallbackSpreadBps) / 10_000;
  const fillPrice = side === 'BUY' ? close + halfSpread : Math.max(0.01, close - halfSpread);
  return {
    fillPrice: Number(fillPrice.toFixed(4)),
    slippagePerUnit: Number(halfSpread.toFixed(4)),
    usedBidAsk: false,
  };
}
