import { createHash } from 'node:crypto';
import { z } from 'zod';
import { canonicalJson } from './canonical-json';
import { alpacaRequest, type UsExecutionCredentials } from '@/lib/us-execution-client';
import { loadUsInstrument } from '@/lib/market-data/us-registry-store';
import { usResearchInstrument } from '@/lib/market-data/us-instruments';
import type {
  UsAccountSnapshot,
  UsBrokerExecutionAdapter,
  UsBrokerOrder,
  UsExecutableBrokerId,
  UsPositionSnapshot,
} from './us-broker-adapter';
import { getUsBrokerAdapter } from './us-broker-adapter';
import { requireVerifiedUsBroker, type VerifiedUsBroker } from './us-broker-verification';
import type { UsPortfolioContract } from './us-portfolio-contract';

const finite = (value: unknown, label: string, minimum = 0) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < minimum) throw new UsRebalanceError('BROKER_EVIDENCE_INVALID', `${label} is missing or invalid.`, 502);
  return number;
};

export class UsRebalanceError extends Error {
  constructor(readonly code: string, message: string, readonly status = 409) { super(message); }
}

export const UsRebalanceQuoteSchema = z.object({
  symbol: z.string(), bid: z.number().finite().positive(), ask: z.number().finite().positive(),
  timestamp: z.string().datetime({ offset: true }), feed: z.enum(['sip', 'iex']),
}).strict();

export interface BrokerAccountSnapshot {
  account_id: string;
  equity_usd: number;
  cash_usd: number;
  non_marginable_buying_power_usd: number;
  currency: 'USD';
  positions: Array<{ symbol: string; quantity: number; side: 'long'; asset_class: 'us_equity' }>;
  open_orders: Array<{ id: string; client_order_id: string; symbol: string; side: string; qty: number | null; status: string }>;
}

/**
 * Converts broker-neutral account evidence into the persisted plan snapshot.
 *
 * The snapshot only contains numbers and identities that the broker actually
 * reported. Nothing is synthesized and no shared account is substituted.
 */
export function canonicalBrokerSnapshot(
  broker: VerifiedUsBroker,
  account: UsAccountSnapshot,
  positions: UsPositionSnapshot[],
  orders: UsBrokerOrder[],
): BrokerAccountSnapshot {
  const currency = String((account as any).currency || 'USD').toUpperCase();
  if (currency !== 'USD') throw new UsRebalanceError('BROKER_CURRENCY_MISMATCH', 'US portfolio execution requires a USD broker account.');
  if (!Array.isArray(positions) || !Array.isArray(orders)) throw new UsRebalanceError('BROKER_EVIDENCE_INVALID', 'Positions and open orders must be arrays.', 502);
  return {
    account_id: broker.accountId,
    equity_usd: finite(account.equity, 'Account equity', 0.000001),
    cash_usd: finite(account.cash, 'Cash'),
    non_marginable_buying_power_usd: finite(
      account.nonMarginableBuyingPower ?? account.cash,
      'Non-marginable buying power',
    ),
    currency: 'USD',
    positions: positions.map((position: UsPositionSnapshot) => {
      const symbol = String(position.symbol || '').toUpperCase();
      const quantity = finite(position.quantity, `${symbol} position quantity`);
      if (position.side !== 'long' || quantity < 0 || !Number.isSafeInteger(quantity)) throw new UsRebalanceError('UNSUPPORTED_ACCOUNT_POSITION', `${symbol} has an unsupported short, fractional, or non-equity position. Rebalance manually before proceeding.`);
      return { symbol, quantity, side: 'long' as const, asset_class: 'us_equity' as const };
    }).sort((left, right) => left.symbol.localeCompare(right.symbol)),
    open_orders: orders.map((order: UsBrokerOrder) => ({
      id: String(order.id || ''), client_order_id: String(order.clientOrderId || ''), symbol: String(order.symbol || '').toUpperCase(),
      side: String(order.normalizedSide || order.side || ''), qty: order.quantity == null ? null : finite(order.quantity, 'Open order quantity'), status: String(order.status || ''),
    })).sort((left, right) => left.id.localeCompare(right.id)),
  };
}

export interface RebalancePlanLeg {
  instrument_id: string;
  symbol: string;
  side: 'buy' | 'sell';
  quantity: number;
  decision_price_usd: number;
  estimated_notional_usd: number;
  current_quantity: number;
  target_quantity: number;
  client_order_id: string;
}

export function planUsRebalance(options: {
  contract: UsPortfolioContract;
  account: BrokerAccountSnapshot;
  quotes: z.infer<typeof UsRebalanceQuoteSchema>[];
  planId: string;
}) {
  const { contract, account, quotes, planId } = options;
  const quoteBySymbol = new Map(quotes.map(quote => [quote.symbol, quote]));
  const holdings = new Map(account.positions.map(position => [position.symbol, position.quantity]));
  const knownSymbols = new Set([...contract.assets.map(asset => asset.instrument_id.slice(3)), ...holdings.keys()]);
  if (account.open_orders.length) throw new UsRebalanceError('OPEN_ORDERS_REQUIRE_RECONCILIATION', 'Existing open orders must be reconciled before a new rebalance plan.');
  for (const symbol of holdings.keys()) if (!usResearchInstrument(symbol)) throw new UsRebalanceError('UNSUPPORTED_ACCOUNT_POSITION', `${symbol} is not in the reviewed US stock/ETF candidate registry. Rebalance manually before proceeding.`);
  const reserve = account.equity_usd * contract.sizing.cash_reserve_pct / 100;
  const investable = account.equity_usd - reserve;
  const targets = new Map<string, number>();
  for (const symbol of knownSymbols) {
    const quote = quoteBySymbol.get(symbol);
    if (!quote || quote.ask < quote.bid) throw new UsRebalanceError('PRICE_EVIDENCE_REQUIRED', `A valid bid/ask decision quote is required for ${symbol}.`, 422);
    const targetWeight = contract.assets.find(asset => asset.instrument_id === `US:${symbol}`)?.target_weight || 0;
    // Whole-share targets are estimates. Buys use ask and sells use bid; final
    // target quantities are only proposals until actual broker fills reconcile.
    let targetQuantity = targetWeight === 0 ? 0 : Math.floor(investable * targetWeight / quote.ask);

    targets.set(symbol, targetQuantity);
    const current = holdings.get(symbol) || 0;
  }
  // Only current cash/buying power can fund this plan. If sells are required,
  // they are a separate stage; a fresh account snapshot is required afterward.
  let available = Math.min(Math.max(0, account.cash_usd - reserve), account.non_marginable_buying_power_usd);
  const requiresSellStage = [...knownSymbols].some(symbol => (targets.get(symbol) || 0) < (holdings.get(symbol) || 0));
  const legs: RebalancePlanLeg[] = [];
  const deferredBuys: string[] = [];
  for (const symbol of [...knownSymbols].sort()) {
    const quote = quoteBySymbol.get(symbol)!;
    const current = holdings.get(symbol) || 0;
    const target = targets.get(symbol)!;
    const delta = target - current;
    if (!delta) continue;
    const side = delta > 0 ? 'buy' : 'sell';
    const decisionPrice = side === 'buy' ? quote.ask : quote.bid;
    const notional = Math.abs(delta) * decisionPrice;
    if (notional < contract.sizing.minimum_trade_usd) {
      if (target === 0 && current > 0) throw new UsRebalanceError('MINIMUM_TRADE_REQUIRES_LIQUIDATION_REVIEW', `${symbol} must be removed from the portfolio but is below the minimum trade estimate. No silent residual position is allowed.`);
      continue;
    }
    if (side === 'buy') {
      if (notional > available + 1e-9) {
        deferredBuys.push(`${symbol}: current cash/buying power is insufficient; obtain a fresh broker snapshot after sell fills`);
        continue;
      }
      available -= notional;
    }
    const identity = canonicalJson({ planId, executionStage: requiresSellStage ? 'SELLS_ONLY_THEN_REPREVIEW' : 'CASH_FUNDED_BUYS', instrumentId: `US:${symbol}`, side, quantity: Math.abs(delta) });
    legs.push({
      instrument_id: `US:${symbol}`, symbol, side, quantity: Math.abs(delta), decision_price_usd: decisionPrice,
      estimated_notional_usd: notional, current_quantity: current, target_quantity: target,
      client_order_id: `us-rebalance-${createHash('sha256').update(identity, 'utf8').digest('hex').slice(0, 30)}`,
    });
  }
  if (!legs.length && deferredBuys.length) throw new UsRebalanceError('FRESH_BUYING_POWER_REQUIRED', 'No orders are safe to submit from the current broker snapshot. Add cash or reconcile existing positions before requesting another preview.');
  return {
    legs: requiresSellStage || deferredBuys.length ? legs.filter(leg => leg.side === 'sell') : legs,
    pending_target_quantities: Object.fromEntries(targets),
    execution_stage: requiresSellStage || deferredBuys.length ? 'SELLS_ONLY_THEN_REPREVIEW' : 'CASH_FUNDED_BUYS',
    residual_cash_estimate_usd: available, reserve_usd: reserve,
    deferred_buys: deferredBuys, requires_fresh_buying_power_evidence: deferredBuys.length > 0 || requiresSellStage,
    sell_proceeds_are_estimated: false, atomic_execution: false,
  };
}

export function rebalancePlanHash(plan: unknown): string {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) throw new UsRebalanceError('PLAN_IDENTITY_INVALID', 'A plan object is required.', 422);
  const unsigned = { ...(plan as Record<string, unknown>) };
  delete unsigned.plan_hash;
  return `sha256:${createHash('sha256').update(canonicalJson(unsigned), 'utf8').digest('hex')}`;
}

/**
 * Confirms that a symbol is an approved US execution candidate.
 *
 * Alpaca additionally exposes a per-asset tradability contract on the
 * connected account. Schwab's Trader API has no equivalent endpoint, so the
 * reviewed instrument registry plus Schwab's own order acceptance/rejection
 * is the authority for Schwab.
 */
export async function requireTradableUsAsset(broker: VerifiedUsBroker, symbol: string) {
  const instrument = loadUsInstrument(symbol);
  if (!instrument) throw new UsRebalanceError('UNSUPPORTED_BROKER_ASSET', `${symbol} is not a reviewed US execution candidate. No order was dispatched.`, 422);

  if (broker.broker !== 'ALPACA') {
    return { instrument };
  }

  const credentials = broker.credentials as UsExecutionCredentials;
  let asset: Record<string, any>;
  try {
    asset = await alpacaRequest<Record<string, any>>(
      credentials,
      `/v2/assets/${encodeURIComponent(instrument.providerSymbol)}`,
    );
  } catch {
    throw new UsRebalanceError(
      'BROKER_ASSET_UNAVAILABLE',
      `${symbol} could not be verified as an Alpaca ${broker.environment} asset. No order was dispatched.`,
      502,
    );
  }
  if (String(asset.symbol || '').toUpperCase() !== instrument.symbol || asset.status !== 'active' || asset.tradable !== true || asset.asset_class !== 'us_equity' || asset.exchange !== instrument.listingVenue) {
    throw new UsRebalanceError(
      'BROKER_ASSET_UNTRADABLE',
      `${symbol} does not satisfy its reviewed Alpaca listing/tradability contract. No order was dispatched.`,
      422,
    );
  }
  return { instrument, asset };
}

/**
 * Fetches the decision quotes used to size a plan.
 *
 * The quotes always come from the user's own broker data entitlement. No
 * shared feed, cached price, or fallback quote is used.
 */
export async function fetchUsDecisionQuotes(
  adapter: UsBrokerExecutionAdapter<any>,
  broker: VerifiedUsBroker,
  symbols: string[],
  feed: 'sip' | 'iex',
) {
  const uniqueSymbols = [...new Set(symbols.map(symbol => symbol.trim().toUpperCase()).filter(Boolean))].sort();
  const quotes: z.infer<typeof UsRebalanceQuoteSchema>[] = [];

  for (const symbol of uniqueSymbols) {
    let quote;
    try {
      quote = await adapter.getDecisionQuote(broker.credentials, symbol, feed);
    } catch (error: any) {
      if (error?.status === 422 || /PRICE_EVIDENCE_REQUIRED/.test(String(error?.message || ''))) {
        throw new UsRebalanceError(
          'PRICE_EVIDENCE_REQUIRED',
          `A valid bid/ask decision quote is required for ${symbol}.`,
          422,
        );
      }
      throw new UsRebalanceError(
        'PRICE_EVIDENCE_UNAVAILABLE',
        `The requested ${feed} decision quotes are unavailable. No feed/provider substitution is allowed.`,
        503,
      );
    }
    quotes.push(UsRebalanceQuoteSchema.parse({
      symbol: quote.symbol,
      bid: quote.bid,
      ask: quote.ask,
      timestamp: quote.timestamp,
      feed: quote.feed,
    }));
  }

  return quotes;
}

/**
 * Builds a broker-derived rebalance preview.
 *
 * Every value in the plan comes from the user's own broker: the account
 * snapshot, the open orders and the decision quotes. The preview creates no
 * broker order.
 */
export async function buildUsPaperRebalancePreview(
  contract: UsPortfolioContract,
  userId: string,
  feed: 'sip' | 'iex',
  approvalExpiresAt: string,
  mode: 'PAPER' | 'LIVE' = 'PAPER',
  broker: UsExecutableBrokerId = 'ALPACA',
) {
  if (!Number.isFinite(Date.parse(approvalExpiresAt)) || Date.parse(approvalExpiresAt) <= Date.now()) throw new UsRebalanceError('PLAN_EXPIRY_INVALID', 'A future approval expiry is required before hashing a preview.', 422);

  const verified = await requireVerifiedUsBroker(userId, broker, mode);
  const adapter = getUsBrokerAdapter(broker);

  const [accountState, positions, openOrders] = await Promise.all([
    adapter.getAccountState(verified.credentials),
    adapter.getPositions(verified.credentials),
    adapter.getOpenOrders(verified.credentials),
  ]);

  const snapshot = canonicalBrokerSnapshot(verified, accountState, positions, openOrders);
  const symbols = [...new Set([...contract.assets.map(asset => asset.instrument_id.slice(3)), ...snapshot.positions.map(position => position.symbol)])].sort();
  for (const symbol of symbols) await requireTradableUsAsset(verified, symbol);
  const quotes = await fetchUsDecisionQuotes(adapter, verified, symbols, feed);
  const retrievedAt = new Date().toISOString();
  if (quotes.length !== symbols.length) throw new UsRebalanceError('PRICE_EVIDENCE_REQUIRED', 'Every portfolio/holding symbol needs a decision quote.', 503);
  for (const quote of quotes) {
    if (!symbols.includes(quote.symbol) || !Number.isFinite(Date.parse(quote.timestamp)) || Date.parse(quote.timestamp) > Date.parse(retrievedAt) || Date.parse(retrievedAt) - Date.parse(quote.timestamp) > 120_000) throw new UsRebalanceError('STALE_DECISION_QUOTE', `${quote.symbol} has missing, future-dated, or stale decision evidence (>120 seconds). No fallback price is used.`, 503);
  }
  const planId = `plan-${createHash('sha256').update(canonicalJson({ userId, mode, broker, account: snapshot, contract, quotes }), 'utf8').digest('hex').slice(0, 32)}`;
  const plan = {
    schema_version: '1.0.0', plan_id: planId, user_id: userId, environment: mode, broker,
    account_snapshot: snapshot, portfolio_contract: contract, decision_quotes: quotes, decision_data_retrieved_at: retrievedAt,
    ...planUsRebalance({ contract, account: snapshot, quotes, planId }),
    approval: { required: true, status: 'PENDING', expires_at: approvalExpiresAt, plan_ttl_seconds: 60 },
    limitations: [
      'Decision bid/ask estimates are not fills.',
      'Sell proceeds require actual broker reconciliation before dependent buys.',
      'Rebalance is not atomic; residual drift and rejected/partial orders are possible.',
      mode === 'PAPER'
        ? 'Alpaca PAPER fills are broker-simulated, not exchange executions.'
        : `${broker} LIVE fills are real exchange executions and can lose capital.`,
    ],
  };
  return { ...plan, plan_hash: rebalancePlanHash(plan) };
}
