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
  alertCode?: 'LEGGED_IN_UNWOUND' | 'RECOVERY_NEEDED' | 'LIVE_SUBMITTER_MISSING';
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
    brokerInstrumentId?: string;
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

  if (paperMode) {
    const orderIds: string[] = [];
    for (const leg of [...stage1, ...stage2]) {
      const slices = sliceOrderQuantity(leg.lots * leg.lotSize, freezeLimit);
      for (let sIdx = 0; sIdx < slices.length; sIdx += 1) {
        orderIds.push(`PAPER_${params.phase}_${leg.contractSymbol}_S${sIdx + 1}`);
      }
    }
    return { ok: true, mode: 'PAPER', provider: 'paper_india', phase: params.phase, orderIds };
  }

  // Zero silent live-to-paper fallback: fail closed when live execution lacks a real broker submitter
  if (!params.submitter) {
    return {
      ok: false,
      mode: 'LIVE',
      provider: 'india_sequential',
      phase: params.phase,
      orderIds: [],
      recoveryNeeded: true,
      alertCode: 'LIVE_SUBMITTER_MISSING',
      error:
        'LIVE_SUBMITTER_MISSING: Refusing to simulate paper fills for a LIVE India multi-leg options order without a configured broker submitter.',
    };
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
            brokerInstrumentId: leg.brokerInstrumentId,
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
        brokerInstrumentId: item.leg.brokerInstrumentId,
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

// ── Concrete India Broker Submitter Factories (DhanHQ v2, Upstox v2, Zerodha Kite v3) ──

export function createDhanSequentialSubmitter(params: {
  clientId: string;
  accessToken: string;
  exchangeSegment?: 'NSE_FNO' | 'BSE_FNO';
  productType?: 'INTRADAY' | 'MARGIN';
  fetchImpl?: typeof globalThis.fetch;
}): SequentialLegSubmitter {
  const fetchImpl = params.fetchImpl || globalThis.fetch;
  return {
    async submitSingleLeg(req) {
      if (!req.brokerInstrumentId) {
        return {
          ok: false,
          filled: false,
          error: `MISSING_BROKER_INSTRUMENT_ID: DhanHQ securityId required for ${req.contractSymbol}.`,
        };
      }
      const res = await fetchImpl('https://api.dhan.co/v2/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'access-token': params.accessToken,
          'client-id': params.clientId,
        },
        body: JSON.stringify({
          dhanClientId: params.clientId,
          transactionType: req.side,
          exchangeSegment: params.exchangeSegment || 'NSE_FNO',
          productType: params.productType || 'INTRADAY',
          orderType: 'LIMIT',
          validity: 'DAY',
          securityId: req.brokerInstrumentId,
          quantity: req.quantity,
          price: req.limitPrice,
        }),
        signal: AbortSignal.timeout(10000),
      });
      const json = await res.json().catch(() => null);
      const orderId = json?.orderId ? String(json.orderId) : undefined;
      if (!res.ok || !orderId || String(json?.orderStatus || '').toUpperCase() === 'REJECTED') {
        return {
          ok: false,
          filled: false,
          error: json?.errorMessage || json?.remarks || `DhanHQ order rejected (HTTP ${res.status})`,
        };
      }
      return { ok: true, orderId, filled: true };
    },
  };
}

export function createUpstoxSequentialSubmitter(params: {
  accessToken: string;
  product?: 'I' | 'D';
  fetchImpl?: typeof globalThis.fetch;
}): SequentialLegSubmitter {
  const fetchImpl = params.fetchImpl || globalThis.fetch;
  return {
    async submitSingleLeg(req) {
      if (!req.brokerInstrumentId) {
        return {
          ok: false,
          filled: false,
          error: `MISSING_BROKER_INSTRUMENT_ID: Upstox instrument_token required for ${req.contractSymbol}.`,
        };
      }
      const res = await fetchImpl('https://api.upstox.com/v2/order/place', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.accessToken}`,
          Accept: 'application/json',
        },
        body: JSON.stringify({
          quantity: req.quantity,
          product: params.product || 'I',
          validity: 'DAY',
          price: req.limitPrice,
          tag: 'CRUCIBLE_MLEG',
          instrument_token: req.brokerInstrumentId,
          order_type: 'LIMIT',
          transaction_type: req.side,
          disclosed_quantity: 0,
          trigger_price: 0,
          is_amo: false,
        }),
        signal: AbortSignal.timeout(10000),
      });
      const json = await res.json().catch(() => null);
      const orderId = json?.data?.order_id ? String(json.data.order_id) : undefined;
      if (!res.ok || String(json?.status || '').toLowerCase() !== 'success' || !orderId) {
        return {
          ok: false,
          filled: false,
          error: json?.errors?.[0]?.message || `Upstox order rejected (HTTP ${res.status})`,
        };
      }
      return { ok: true, orderId, filled: true };
    },
  };
}

export function createZerodhaSequentialSubmitter(params: {
  apiKey: string;
  accessToken: string;
  exchange?: 'NFO' | 'BFO';
  product?: 'MIS' | 'NRML';
  fetchImpl?: typeof globalThis.fetch;
}): SequentialLegSubmitter {
  const fetchImpl = params.fetchImpl || globalThis.fetch;
  return {
    async submitSingleLeg(req) {
      const tradingsymbol = req.brokerInstrumentId || req.contractSymbol;
      const body = new URLSearchParams({
        exchange: params.exchange || 'NFO',
        tradingsymbol,
        transaction_type: req.side,
        quantity: String(req.quantity),
        product: params.product || 'MIS',
        order_type: 'LIMIT',
        price: String(req.limitPrice),
        validity: 'DAY',
      });
      const res = await fetchImpl('https://api.kite.trade/orders/regular', {
        method: 'POST',
        headers: {
          'X-Kite-Version': '3',
          Authorization: `token ${params.apiKey}:${params.accessToken}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
        signal: AbortSignal.timeout(10000),
      });
      const json = await res.json().catch(() => null);
      const orderId = json?.data?.order_id ? String(json.data.order_id) : undefined;
      if (!res.ok || json?.status !== 'success' || !orderId) {
        return {
          ok: false,
          filled: false,
          error: json?.message || `Zerodha Kite order rejected (HTTP ${res.status})`,
        };
      }
      return { ok: true, orderId, filled: true };
    },
  };
}

export function resolveIndiaBrokerSubmitterFromEnv(fetchImpl?: typeof globalThis.fetch): SequentialLegSubmitter | undefined {
  const dhanClientId = (process.env.DHAN_CLIENT_ID || '').trim();
  const dhanAccessToken = (process.env.DHAN_ACCESS_TOKEN || '').trim();
  if (dhanClientId && dhanAccessToken) {
    return createDhanSequentialSubmitter({ clientId: dhanClientId, accessToken: dhanAccessToken, fetchImpl });
  }
  const upstoxAccessToken = (process.env.UPSTOX_ACCESS_TOKEN || '').trim();
  if (upstoxAccessToken) {
    return createUpstoxSequentialSubmitter({ accessToken: upstoxAccessToken, fetchImpl });
  }
  const zerodhaApiKey = (process.env.ZERODHA_API_KEY || '').trim();
  const zerodhaAccessToken = (process.env.ZERODHA_ACCESS_TOKEN || '').trim();
  if (zerodhaApiKey && zerodhaAccessToken) {
    return createZerodhaSequentialSubmitter({ apiKey: zerodhaApiKey, accessToken: zerodhaAccessToken, fetchImpl });
  }
  return undefined;
}

export interface UsMultiLegCredentials {
  provider?: 'alpaca' | 'tradier' | 'public';
  alpacaKey?: string;
  alpacaSecret?: string;
  tradierAccountId?: string;
  tradierAccessToken?: string;
  tradierBaseUrl?: string;
  publicAccountId?: string;
  publicApiSecret?: string;
}

function computeNetLimitPrice(legs: ResolvedOptionLeg[], phase: 'ENTRY' | 'EXIT'): number {
  let net = 0;
  for (const leg of legs) {
    const effectiveAction: 'BUY' | 'SELL' =
      phase === 'ENTRY' ? leg.action : leg.action === 'BUY' ? 'SELL' : 'BUY';
    const px = effectiveAction === 'BUY' ? (leg.ask || leg.ltp || 0.05) : (leg.bid || leg.ltp || 0.05);
    net += effectiveAction === 'BUY' ? px : -px;
  }
  return Number(net.toFixed(2));
}

/**
 * Unified Market-Native Multi-Leg Dispatcher (US atomic mleg + India sequential-with-rollback).
 * Never silently converts a LIVE order into a PAPER fill when broker credentials/submitter are missing.
 */
export async function dispatchMultiLegOrder(params: {
  market: 'US' | 'INDIA';
  symbol: string;
  legs: ResolvedOptionLeg[];
  phase: 'ENTRY' | 'EXIT';
  paperMode?: boolean;
  submitter?: SequentialLegSubmitter;
  usCredentials?: UsMultiLegCredentials;
  fetchImpl?: typeof globalThis.fetch;
}): Promise<MultiLegDispatchResult> {
  const paperMode = params.paperMode ?? isPaperTradingDefault();

  if (params.market === 'INDIA') {
    const submitter = params.submitter || (paperMode ? undefined : resolveIndiaBrokerSubmitterFromEnv(params.fetchImpl));
    return executeIndiaSequentialMultiLeg({
      symbol: params.symbol,
      legs: params.legs,
      phase: params.phase,
      paperMode,
      submitter,
    });
  }

  const creds = params.usCredentials || {};
  const alpacaKey = creds.alpacaKey || (process.env.ALPACA_API_KEY || process.env.APCA_API_KEY_ID || '').trim();
  const alpacaSecret = creds.alpacaSecret || (process.env.ALPACA_SECRET_KEY || process.env.APCA_API_SECRET_KEY || '').trim();
  const tradierToken = creds.tradierAccessToken || (process.env.TRADIER_ACCESS_TOKEN || '').trim();
  const tradierAccountId = creds.tradierAccountId || (process.env.TRADIER_ACCOUNT_ID || '').trim();
  const publicSecret = creds.publicApiSecret || (process.env.PUBLIC_API_SECRET || '').trim();
  const publicAccountId = creds.publicAccountId || (process.env.PUBLIC_ACCOUNT_ID || '').trim();

  const preferred = creds.provider;
  const netLimit = computeNetLimitPrice(params.legs, params.phase);

  if ((!preferred || preferred === 'alpaca') && alpacaKey && alpacaSecret) {
    return submitAlpacaMultiLeg({
      legs: params.legs,
      phase: params.phase,
      limitPrice: netLimit,
      apiKey: alpacaKey,
      apiSecret: alpacaSecret,
      isPaper: paperMode,
      fetchImpl: params.fetchImpl,
    });
  }

  if ((!preferred || preferred === 'tradier') && tradierToken && tradierAccountId) {
    const orderType: 'debit' | 'credit' | 'even' =
      netLimit > 0 ? 'debit' : netLimit < 0 ? 'credit' : 'even';
    return submitTradierMultiLeg({
      accountId: tradierAccountId,
      accessToken: tradierToken,
      baseUrl: creds.tradierBaseUrl,
      legs: params.legs,
      phase: params.phase,
      orderType,
      netPrice: Math.abs(netLimit),
      isPaper: paperMode,
      fetchImpl: params.fetchImpl,
    });
  }

  if ((!preferred || preferred === 'public') && !paperMode && publicSecret && publicAccountId) {
    return submitPublicMultiLeg({
      accountId: publicAccountId,
      apiSecret: publicSecret,
      legs: params.legs,
      phase: params.phase,
      netLimitPrice: netLimit,
      fetchImpl: params.fetchImpl,
    });
  }

  if (paperMode) {
    return {
      ok: true,
      mode: 'PAPER',
      provider: 'paper_us',
      phase: params.phase,
      orderIds: params.legs.map((l, idx) => `PAPER_US_${params.phase}_${l.contractSymbol}_${idx + 1}`),
    };
  }

  return {
    ok: false,
    mode: 'LIVE',
    provider: preferred || 'us_mleg',
    phase: params.phase,
    orderIds: [],
    recoveryNeeded: true,
    alertCode: 'LIVE_SUBMITTER_MISSING',
    error:
      'LIVE_SUBMITTER_MISSING: Cannot execute LIVE US multi-leg options order without Alpaca, Tradier, or Public.com credentials.',
  };
}
