/**
 * src/lib/execution/fee-calculator.ts
 *
 * Date-Effective Regulatory & Statutory Fee Calculator for US and Indian Markets.
 * Backed by public.market_fee_schedules in Supabase with in-memory date-aware fallback.
 *
 * Key Fee Milestones:
 * - SEC Section 31: $20.60 per $1,000,000 on sell principal (in force April 4, 2026)
 * - FINRA TAF: $0.00/share pause from Oct 1, 2026 to Dec 31, 2026;
 *   resuming at $0.000195/share (capped at $9.79 per trade) on Jan 1, 2027.
 */

import { createServiceClient } from '@/lib/supabase/service';
import type { CalculatedRegulatoryFees, MarketJurisdiction } from '@/types/rebalance-state-machine';

export interface FeeCalculationParams {
  market: MarketJurisdiction;
  grossSellNotional: number;
  grossBuyNotional: number;
  totalSellShares: number;
  tradeDate?: Date;
}

/**
 * Calculates date-effective regulatory and exchange fees.
 */
export async function calculateMarketFees(params: {
  market: MarketJurisdiction;
  grossSellNotional: number;
  grossBuyNotional: number;
  totalSellShares: number;
  tradeDate?: Date;
}): Promise<CalculatedRegulatoryFees> {
  const { market, grossSellNotional, grossBuyNotional, totalSellShares } = params;
  const date = params.tradeDate || new Date();
  const dateIso = date.toISOString();

  const breakdown: Array<{ fee_code: string; amount: number; description: string }> = [];
  let totalDeducted = 0;

  // Try fetching from database first
  let dbSchedules: any[] = [];
  try {
    const supabase = createServiceClient();
    const { data, error } = await supabase
      .from('market_fee_schedules')
      .select('*')
      .eq('market', market)
      .lte('effective_from', dateIso)
      .or(`effective_to.is.null,effective_to.gte.${dateIso}`);

    if (!error && data && data.length > 0) {
      dbSchedules = data;
    }
  } catch {
    // DB offline or in test; fallback to deterministic rules below
  }

  if (market === 'US') {
    // 1. SEC Section 31 Fee (applies to sells only)
    // Rate: $20.60 per $1,000,000
    const secSchedule = dbSchedules.find(s => s.fee_code === 'SEC_SECTION_31');
    const secRatePerMillion = secSchedule ? Number(secSchedule.rate_per_million) : 20.60;
    const secFee = Number(((grossSellNotional * secRatePerMillion) / 1_000_000).toFixed(4));

    if (secFee > 0) {
      breakdown.push({
        fee_code: 'SEC_SECTION_31',
        amount: Number(secFee.toFixed(2)),
        description: `SEC Section 31 Fee ($${secRatePerMillion}/$1M on sells)`,
      });
      totalDeducted += secFee;
    }

    // 2. FINRA Trading Activity Fee (TAF)
    // Check fee holiday (Oct 1, 2026 - Dec 31, 2026) vs Resumption ($0.000195/share, max $9.79)
    const tafSchedule = dbSchedules.find(s => s.fee_code === 'FINRA_TAF');
    let tafPerShare = 0;
    let tafMax = 9.79;

    if (tafSchedule) {
      tafPerShare = Number(tafSchedule.per_share_usd);
      tafMax = tafSchedule.max_fee_usd !== null ? Number(tafSchedule.max_fee_usd) : 9.79;
    } else {
      // Deterministic fallback based on trade date
      const timestamp = date.getTime();
      const oct2026 = new Date('2026-10-01T00:00:00Z').getTime();
      const jan2027 = new Date('2027-01-01T00:00:00Z').getTime();

      if (timestamp >= oct2026 && timestamp < jan2027) {
        tafPerShare = 0.00; // Regulatory holiday
      } else if (timestamp >= jan2027) {
        tafPerShare = 0.000195;
      } else {
        tafPerShare = 0.000166; // Historical standard prior to late 2026
      }
    }

    const rawTaf = totalSellShares * tafPerShare;
    const tafFee = Number(Math.min(tafMax, rawTaf).toFixed(4));

    breakdown.push({
      fee_code: 'FINRA_TAF',
      amount: Number(tafFee.toFixed(2)),
      description: tafPerShare === 0
        ? 'FINRA TAF (fee holiday at $0.00)'
        : `FINRA TAF ($${tafPerShare}/share, cap $${tafMax})`,
    });
    totalDeducted += tafFee;
  } else if (market === 'INDIA') {
    // 1. STT (0.1% on delivery buys and sells)
    const stt = Number(((grossSellNotional + grossBuyNotional) * 0.001).toFixed(2));
    breakdown.push({ fee_code: 'STT_DELIVERY', amount: stt, description: 'STT (0.10% delivery)' });
    totalDeducted += stt;

    // 2. Exchange turnover charge (NSE 0.00297%)
    const turnover = Number(((grossSellNotional + grossBuyNotional) * 0.0000297).toFixed(2));
    breakdown.push({ fee_code: 'EXCHANGE_TURNOVER', amount: turnover, description: 'NSE transaction charges (0.00297%)' });
    totalDeducted += turnover;

    // 3. Stamp duty (0.015% on buys only)
    const stamp = Number((grossBuyNotional * 0.00015).toFixed(2));
    breakdown.push({ fee_code: 'STAMP_DUTY', amount: stamp, description: 'Stamp duty (0.015% on buy)' });
    totalDeducted += stamp;

    // 4. GST (18% on exchange turnover & broker charges)
    const gst = Number((turnover * 0.18).toFixed(2));
    breakdown.push({ fee_code: 'GST', amount: gst, description: 'GST (18% on exchange charges)' });
    totalDeducted += gst;
  }

  return {
    market,
    gross_sell_notional: grossSellNotional,
    gross_buy_notional: grossBuyNotional,
    total_fee_deducted: Number(totalDeducted.toFixed(2)),
    breakdown,
  };
}
