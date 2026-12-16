/**
 * Crucible Technologies — Pre-Trade Margin Verification & Buying Power Guard
 * ==========================================================================
 * Enforces SEBI Peak Margin & SPAN rules before any live or paper order dispatch.
 * Prevents broker order rejections (RMS Error 16274: Insufficient Funds)
 * and eliminates catastrophic margin shortfall penalties.
 */

import { createServiceClient } from '@/lib/supabase/service';
import { DEFAULT_LOT_SIZES } from '@/schemas/masterSchema';

export type MarketSegmentType =
  | 'EQUITY_DELIVERY'
  | 'EQUITY_INTRADAY'
  | 'OPTIONS_BUY'
  | 'OPTIONS_SELL'
  | 'OPTIONS_SPREAD'
  | 'FUTURES';

export interface PreTradeMarginCheckParams {
  userId: string;
  broker?: string;
  segment: MarketSegmentType;
  symbol: string;
  quantity: number;
  price: number;
  lotSize?: number;
  strikeSpread?: number;
  userCashAvailable?: number;
  isPaper?: boolean;
}

export interface PreTradeMarginResult {
  allowed: boolean;
  requiredMargin: number;
  availableCash: number;
  shortfall: number;
  marginUtilizationPct: number;
  segment: MarketSegmentType;
  warning?: string;
  message: string;
}

/**
 * Calculates statutory SEBI required margin for Indian exchange segments
 */
export function calculateRequiredMargin(
  segment: MarketSegmentType,
  symbol: string,
  quantity: number,
  price: number,
  strikeSpread?: number
): number {
  const normSym = symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const lotSize =
    DEFAULT_LOT_SIZES[normSym] ||
    (normSym.includes('BANKNIFTY') ? 30 :
     normSym.includes('FINNIFTY') ? 65 :
     normSym.includes('MIDCPNIFTY') ? 120 :
     normSym.includes('SENSEX') ? 20 : 65);

  const lots = Math.max(1, Math.round(quantity / lotSize));
  const turnover = Math.max(0, quantity * price);

  switch (segment) {
    case 'EQUITY_DELIVERY':
      // 100% upfront delivery payment required
      return Math.round(turnover);

    case 'EQUITY_INTRADAY':
      // SEBI mandate: Maximum 5x leverage on cash equities (20% margin)
      return Math.round(turnover * 0.20);

    case 'OPTIONS_BUY':
      // Option buying requires 100% premium paid upfront
      return Math.round(turnover);

    case 'OPTIONS_SELL': {
      // Naked option selling requires SPAN + Exposure Margin
      // Approx ₹1,20,000 - ₹1,45,000 per index lot depending on index
      const baseSpanPerLot =
        normSym.includes('BANKNIFTY') ? 135000 :
        normSym.includes('FINNIFTY') ? 110000 :
        normSym.includes('SENSEX') ? 125000 : 120000;
      return Math.round(baseSpanPerLot * lots + turnover);
    }

    case 'OPTIONS_SPREAD': {
      // Defined-risk credit spread: Margin capped at (Max Loss + Exchange buffer)
      // If strikeSpread provided (e.g. 100 points wide spread = 100 * 65 = ₹6,500 + buffer)
      const spreadWidth = strikeSpread && strikeSpread > 0 ? strikeSpread : 100;
      const maxLossPerLot = spreadWidth * lotSize;
      const exchangeBuffer = 15000 * lots; // SPAN hedged benefit buffer
      return Math.round(maxLossPerLot * lots + exchangeBuffer);
    }

    case 'FUTURES': {
      // Index futures require ~11-13% total margin (SPAN ~9% + Exposure ~2%)
      const contractValue = turnover > 0 ? turnover : (25000 * quantity);
      return Math.round(contractValue * 0.12);
    }

    default:
      return Math.round(turnover);
  }
}

/**
 * Pre-Trade Margin Guard:
 * Evaluates whether an account can safely execute the trade without margin breach.
 */
export async function validatePreTradeMargin(
  params: PreTradeMarginCheckParams
): Promise<PreTradeMarginResult> {
  const {
    userId,
    broker = 'DHAN',
    segment,
    symbol,
    quantity,
    price,
    strikeSpread,
    userCashAvailable,
    isPaper = false,
  } = params;

  const requiredMargin = calculateRequiredMargin(
    segment,
    symbol,
    quantity,
    price,
    strikeSpread
  );

  let availableCash = userCashAvailable;

  // If cash not passed explicitly, lookup user's balance from DB (fail closed in live mode)
  if (availableCash == null) {
    try {
      const sb = createServiceClient();

      // Check user's portfolio allocations capital
      const { data: pfData } = await sb
        .from('portfolio_allocations')
        .select('total_capital')
        .eq('user_id', userId)
        .maybeSingle();

      if (pfData?.total_capital && Number(pfData.total_capital) > 0) {
        availableCash = Number(pfData.total_capital);
      } else {
        // Only paper mode gets a simulated default; live mode fails closed (0)
        availableCash = isPaper ? 1000000 : 0;
      }
    } catch {
      availableCash = isPaper ? 1000000 : 0;
    }
  }

  const shortfall = Math.max(0, requiredMargin - availableCash);
  const allowed = shortfall === 0;
  const marginUtilizationPct = availableCash > 0
    ? Math.round((requiredMargin / availableCash) * 1000) / 10
    : 100;

  let warning: string | undefined;
  if (allowed && marginUtilizationPct > 80) {
    warning = `High margin utilization (${marginUtilizationPct}%). Trade leaves less than 20% cushion for intraday volatility.`;
  }

  const formatRupees = (val: number) => `₹${Math.round(val).toLocaleString('en-IN')}`;

  const message = allowed
    ? `Margin verified: Required ${formatRupees(requiredMargin)} is covered by available ${formatRupees(availableCash)} (Utilization: ${marginUtilizationPct}%).`
    : `Insufficient margin: Trade requires ${formatRupees(requiredMargin)} in your ${broker} account, but only ${formatRupees(availableCash)} is available. Margin shortfall: ${formatRupees(shortfall)}.`;

  return {
    allowed,
    requiredMargin,
    availableCash,
    shortfall,
    marginUtilizationPct,
    segment,
    warning,
    message,
  };
}

