/**
 * Market-Native Multi-Leg Options Router
 * =======================================
 * US Native Atomic Multi-Leg (Zero Legged-In Risk):
 *   - Alpaca:     POST /v2/orders (`order_class: "mleg"`, `legs[]`)
 *   - Tradier:    POST /v1/accounts/{id}/orders (`class=multileg`) + GET /orders/{id} verification
 *   - Public.com: POST /userapigateway/trading/{id}/order/multileg (UUID orderId + signed limitPrice)
 *
 * India Sequential-With-Rollback (DhanHQ / Upstox / Zerodha):
 *   - Entry: BUY_LEGS_FIRST (sliced via order-slice-engine.ts + marketable limit collar)
 *   - Exit:  CLOSE_SHORTS_FIRST (prevents NSE peak-margin shortfall penalties)
 *   - Deterministic Legged-In Recovery: if Stage 1 (hedges) fills and Stage 2 (shorts)
 *     rejects/times out after maxRepriceAttempts, auto-unwinds Stage 1 hedges immediately
 *     and emits `LEGGED_IN_UNWOUND` (or transitions to `RECOVERY_NEEDED` if unwind fails).
 */

import crypto from 'node:crypto';
import { getExchangeFreezeLimit, sliceOrderQuantity } from '../order-slice-engine';
import { isPaperTradingDefault } from '../self-hosted';
import type { ResolvedOptionLeg } from '../../worker/options-strike-resolver';

export interface MultiLegDispatchResult {
  ok: boolean;
  mode: 'PAPER' | 'LIVE';
  provider: string;
  phase: 'ENTRY' | 'EXIT';
  orderIds: string[];
  leggedInRecovered?: boolean;
  recoveryNeeded?: boolean;
  alertCode?: 'LEGGED_IN_UNWOUND' | 'RECOVERY_NEEDED';
  error?: string;
}

export function snapToTick(price: number, tickSize = 0.05): number {
  const safe = Math.max(tickSize, price);
  return Number((Math.round(safe / tickSize) * tickSize).toFixed(2));
}

// ── US Atomic Multi-Leg Payload Builders & Routers ───────────────────────────

export function buildAlpacaMlegPayload(params: {
  legs: ResolvedOptionLeg[];
  phase: 'ENTRY' | 'EXIT';
  limitPrice: number;
  timeInForce?: 'day' | 'gtc';
}) {
  const qtyBase = Math.max(1, Math.min(...params.legs.map((l) => l.lots)));
  return {
    order_class: 'mleg',
    type: 'limit',
    time_in_force: params.timeInForce || 'day',
    limit_price: String(Number(params.limitPrice.toFixed(2))),
    legs: params.legs.map((l) => {
      const effectiveAction: 'BUY' | 'SELL' =
        params.phase === 'ENTRY' ? l.action : l.action === 'BUY' ? 'SELL' : 'BUY';
      const side = effectiveAction === 'BUY' ? 'buy' : 'sell';
      const position_intent =
        params.phase === 'ENTRY'
          ? effectiveAction === 'BUY'
            ? 'buy_to_open'
            : 'sell_to_open'
          : effectiveAction === 'BUY'
          ? 'buy_to_close'
          : 'sell_to_close';
      return {
        symbol: l.contractSymbol,
        ratio_qty: String(Math.max(1, Math.round(l.lots / qtyBase))),
        side,
        position_intent,
      };
    }),
    qty: String(qtyBase),
  };
}

export async function submitAlpacaMultiLeg(params: {
  legs: ResolvedOptionLeg[];
  phase: 'ENTRY' | 'EXIT';
  limitPrice: number;
  apiKey: string;
  apiSecret: string;
  isPaper?: boolean;
  fetchImpl?: typeof globalThis.fetch;
}): Promise<MultiLegDispatchResult> {
  const fetchImpl = params.fetchImpl || globalThis.fetch;
  const base = params.isPaper ? 'https://paper-api.alpaca.markets' : 'https://api.alpaca.markets';
  const payload = buildAlpacaMlegPayload(params);

  const res = await fetchImpl(`${base}/v2/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'APCA-API-KEY-ID': params.apiKey,
      'APCA-API-SECRET-KEY': params.apiSecret,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.id) {
    return {
      ok: false,
      mode: params.isPaper ? 'PAPER' : 'LIVE',
      provider: 'alpaca',
      phase: params.phase,
      orderIds: [],
      error: json?.message || `Alpaca mleg order failed (HTTP ${res.status})`,
    };
  }
  return {
    ok: true,
    mode: params.isPaper ? 'PAPER' : 'LIVE',
    provider: 'alpaca',
    phase: params.phase,
    orderIds: [String(json.id)],
  };
}

export function buildTradierMlegForm(params: {
  legs: ResolvedOptionLeg[];
  phase: 'ENTRY' | 'EXIT';
  orderType: 'debit' | 'credit' | 'even' | 'market';
  netPrice?: number;
  preview?: boolean;
}): URLSearchParams {
  const form = new URLSearchParams();
  form.set('class', 'multileg');
  form.set('symbol', params.legs[0]?.contractSymbol.replace(/\d.*/, '') || 'SPY');
  form.set('type', params.orderType);
  form.set('duration', 'day');
  if (params.netPrice !== undefined && params.orderType !== 'market' && params.orderType !== 'even') {
    form.set('price', String(Number(Math.abs(params.netPrice).toFixed(2))));
  }
  if (params.preview) form.set('preview', 'true');

  params.legs.forEach((l, i) => {
    const effectiveAction: 'BUY' | 'SELL' =
      params.phase === 'ENTRY' ? l.action : l.action === 'BUY' ? 'SELL' : 'BUY';
    const side =
      params.phase === 'ENTRY'
        ? effectiveAction === 'BUY'
          ? 'buy_to_open'
          : 'sell_to_open'
        : effectiveAction === 'BUY'
        ? 'buy_to_close'
        : 'sell_to_close';
    form.set(`option_symbol[${i}]`, l.contractSymbol);
    form.set(`side[${i}]`, side);
    form.set(`quantity[${i}]`, String(l.lots));
  });

  return form;
}

export async function submitTradierMultiLeg(params: {
  accountId: string;
  accessToken: string;
  baseUrl?: string;
  legs: ResolvedOptionLeg[];
  phase: 'ENTRY' | 'EXIT';
  orderType: 'debit' | 'credit' | 'even' | 'market';
  netPrice?: number;
  preview?: boolean;
  isPaper?: boolean;
  fetchImpl?: typeof globalThis.fetch;
}): Promise<MultiLegDispatchResult> {
  const fetchImpl = params.fetchImpl || globalThis.fetch;
  const base = (params.baseUrl || (params.isPaper ? 'https://sandbox.tradier.com' : 'https://api.tradier.com')).replace(/\/$/, '');
  const form = buildTradierMlegForm(params);

  const res = await fetchImpl(`${base}/v1/accounts/${encodeURIComponent(params.accountId)}/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
    signal: AbortSignal.timeout(12000),
  });
  const json = await res.json().catch(() => null);
  const orderId = json?.order?.id ? String(json.order.id) : null;
  if (!res.ok || !orderId) {
    return {
      ok: false,
      mode: params.isPaper ? 'PAPER' : 'LIVE',
      provider: 'tradier',
      phase: params.phase,
      orderIds: [],
      error: json?.errors?.error || `Tradier multileg order failed (HTTP ${res.status})`,
    };
  }

  // Mandatory GET /orders/{id} confirmation & single-object JSON normalization
  const verifyRes = await fetchImpl(
    `${base}/v1/accounts/${encodeURIComponent(params.accountId)}/orders/${encodeURIComponent(orderId)}`,
    {
      headers: { Authorization: `Bearer ${params.accessToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    }
  );
  const verifyJson = await verifyRes.json().catch(() => null);
  const rawOrder = verifyJson?.order;
  const legsArr = rawOrder?.leg ? (Array.isArray(rawOrder.leg) ? rawOrder.leg : [rawOrder.leg]) : [];
  if (!verifyRes.ok || !rawOrder || rawOrder.status === 'rejected' || legsArr.length === 0) {
    return {
      ok: false,
      mode: params.isPaper ? 'PAPER' : 'LIVE',
      provider: 'tradier',
      phase: params.phase,
      orderIds: [orderId],
      error: `Tradier order ${orderId} verification failed (status=${rawOrder?.status || 'unknown'}).`,
    };
  }

  return {
    ok: true,
    mode: params.isPaper ? 'PAPER' : 'LIVE',
    provider: 'tradier',
    phase: params.phase,
    orderIds: [orderId],
  };
}

export function buildPublicMlegPayload(params: {
  legs: ResolvedOptionLeg[];
  phase: 'ENTRY' | 'EXIT';
  netLimitPrice: number; // +debit / -credit
  orderId?: string;
}) {
  return {
    orderId: params.orderId || crypto.randomUUID(),
    orderType: 'LIMIT',
    limitPrice: Number(params.netLimitPrice.toFixed(2)),
    timeInForce: { expiration: 'DAY' },
    legs: params.legs.map((l) => {
      const effectiveAction: 'BUY' | 'SELL' =
        params.phase === 'ENTRY' ? l.action : l.action === 'BUY' ? 'SELL' : 'BUY';
      return {
        instrument: { symbol: l.contractSymbol, type: 'OPTION' },
        side: effectiveAction,
        openCloseIndicator: params.phase === 'ENTRY' ? 'OPEN' : 'CLOSE',
        ratioQuantity: l.lots,
      };
    }),
  };
}

export async function submitPublicMultiLeg(params: {
  accountId: string;
  apiSecret: string;
  legs: ResolvedOptionLeg[];
  phase: 'ENTRY' | 'EXIT';
  netLimitPrice: number;
  orderId?: string;
  fetchImpl?: typeof globalThis.fetch;
}): Promise<MultiLegDispatchResult> {
  const fetchImpl = params.fetchImpl || globalThis.fetch;
  const payload = buildPublicMlegPayload(params);
  const res = await fetchImpl(
    `https://api.public.com/userapigateway/trading/${encodeURIComponent(params.accountId)}/order/multileg`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiSecret}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000),
    }
  );
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.orderId) {
    return {
      ok: false,
      mode: 'LIVE',
      provider: 'public',
      phase: params.phase,
      orderIds: [],
      error: json?.message || `Public.com multileg failed (HTTP ${res.status})`,
    };
  }
  return {
    ok: true,
    mode: 'LIVE',
    provider: 'public',
    phase: params.phase,
    orderIds: [String(json.orderId)],
  };
}

// ── India Sequential-With-Rollback Multi-Leg Router ──────────────────────────

export interface SequentialLegSubmitter {
  submitSingleLeg(req: {
    contractSymbol: string;
    side: 'BUY' | 'SELL';
    quantity: number;
    limitPrice: number;
    attempt: number;
  }): Promise<{ ok: boolean; orderId?: string; filled?: boolean; error?: string }>;
}

export async function executeIndiaSequentialMultiLeg(params: {
  symbol: string;
  legs: ResolvedOptionLeg[];
  phase: 'ENTRY' | 'EXIT';
  collarPct?: number;
  tickSize?: number;
  maxRepriceAttempts?: number;
  paperMode?: boolean;
  submitter?: SequentialLegSubmitter;
}): Promise<MultiLegDispatchResult> {
  const paperMode = params.paperMode ?? isPaperTradingDefault();
  const collarPct = params.collarPct ?? 0.015;
  const tickSize = params.tickSize ?? 0.05;
  const maxRepriceAttempts = params.maxRepriceAttempts ?? 2;
  const freezeLimit = getExchangeFreezeLimit(params.symbol);

  // Enforce symmetric leg ordering:
  // ENTRY: BUY_LEGS_FIRST (hedges first for margin relief)
  // EXIT:  CLOSE_SHORTS_FIRST (BUY_TO_CLOSE short legs before selling hedges)
  const stage1 =
    params.phase === 'ENTRY'
      ? params.legs.filter((l) => l.action === 'BUY')
      : params.legs.filter((l) => l.action === 'SELL');
  const stage2 =
    params.phase === 'ENTRY'
      ? params.legs.filter((l) => l.action === 'SELL')
      : params.legs.filter((l) => l.action === 'BUY');

  if (paperMode || !params.submitter) {
    const orderIds: string[] = [];
    for (const leg of [...stage1, ...stage2]) {
      const slices = sliceOrderQuantity(leg.lots * leg.lotSize, freezeLimit);
      for (let sIdx = 0; sIdx < slices.length; sIdx += 1) {
        orderIds.push(`PAPER_${params.phase}_${leg.contractSymbol}_S${sIdx + 1}`);
      }
    }
    return { ok: true, mode: 'PAPER', provider: 'paper_india', phase: params.phase, orderIds };
  }

  const orderIds: string[] = [];
  const filledStage1: Array<{ leg: ResolvedOptionLeg; qty: number; closeSide: 'BUY' | 'SELL'; exitPrice: number }> = [];

  const submitStage = async (legs: ResolvedOptionLeg[], isStage1: boolean) => {
    for (const leg of legs) {
      const execSide: 'BUY' | 'SELL' =
        params.phase === 'ENTRY' ? leg.action : leg.action === 'SELL' ? 'BUY' : 'SELL';
      const basePx = execSide === 'BUY' ? (leg.ask || leg.ltp || 1) : (leg.bid || leg.ltp || 1);
      const slices = sliceOrderQuantity(leg.lots * leg.lotSize, freezeLimit);

      for (const sliceQty of slices) {
        let filled = false;
        let lastErr = '';
        for (let attempt = 1; attempt <= maxRepriceAttempts; attempt += 1) {
          const bump = collarPct * attempt;
          const rawLimit = execSide === 'BUY' ? basePx * (1 + bump) : Math.max(tickSize, basePx * (1 - bump));
          const limitPrice = snapToTick(rawLimit, tickSize);
          const res = await params.submitter!.submitSingleLeg({
            contractSymbol: leg.contractSymbol,
            side: execSide,
            quantity: sliceQty,
            limitPrice,
            attempt,
          });
          if (res.ok && res.filled !== false) {
            if (res.orderId) orderIds.push(res.orderId);
            filled = true;
            if (isStage1) {
              filledStage1.push({
                leg,
                qty: sliceQty,
                closeSide: execSide === 'BUY' ? 'SELL' : 'BUY',
                exitPrice: snapToTick(execSide === 'BUY' ? basePx * (1 - collarPct) : basePx * (1 + collarPct), tickSize),
              });
            }
            break;
          }
          lastErr = res.error || 'Leg order rejected/timeout';
        }
        if (!filled) {
          return { ok: false, error: lastErr };
        }
      }
    }
    return { ok: true };
  };

  const s1Res = await submitStage(stage1, true);
  if (!s1Res.ok) {
    return {
      ok: false,
      mode: 'LIVE',
      provider: 'india_sequential',
      phase: params.phase,
      orderIds,
      error: s1Res.error,
    };
  }

  const s2Res = await submitStage(stage2, false);
  if (!s2Res.ok) {
    // Deterministic Legged-In Recovery: unwind all Stage 1 filled legs immediately
    let unwindOk = true;
    for (const item of filledStage1) {
      const unwind = await params.submitter.submitSingleLeg({
        contractSymbol: item.leg.contractSymbol,
        side: item.closeSide,
        quantity: item.qty,
        limitPrice: item.exitPrice,
        attempt: 1,
      });
      if (!unwind.ok) unwindOk = false;
      else if (unwind.orderId) orderIds.push(unwind.orderId);
    }

    return {
      ok: false,
      mode: 'LIVE',
      provider: 'india_sequential',
      phase: params.phase,
      orderIds,
      leggedInRecovered: unwindOk,
      recoveryNeeded: !unwindOk,
      alertCode: unwindOk ? 'LEGGED_IN_UNWOUND' : 'RECOVERY_NEEDED',
      error: `Stage 2 leg failed (${s2Res.error}). Stage 1 hedges ${unwindOk ? 'auto-unwound cleanly (LEGGED_IN_UNWOUND)' : 'FAILED unwind (RECOVERY_NEEDED)'}.`,
    };
  }

  return {
    ok: true,
    mode: 'LIVE',
    provider: 'india_sequential',
    phase: params.phase,
    orderIds,
  };
}
