import { sha256Evidence, timestampSchema } from './contracts';
import type { MarketBar, QuoteEvent } from './contracts';
import { validateMarketBar, validateQuoteEvent } from './contracts';
import { Decimal } from './decimal';

export type ExecutionMode = 'BACKTEST' | 'FORWARD_PAPER';

export interface ExecutionPolicy {
  mode: ExecutionMode;
  next_event_only: true;
  max_participation_pct: Decimal;
  allow_partial_fills: true;
  require_completed_observation: true;
  fee_bps: Decimal;
  per_fill_fee: Decimal;
  fee_precision: number;
  require_quote_sequence: true;
  quote_max_age_ms: number | null;
}

export interface CashOrderIntent {
  intent_id: string;
  listing_id: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  limit_price: string;
  tick_size: string;
  board_lot?: number;
  created_at: string;
}

export interface CashFill {
  intent_id: string;
  event_id: string;
  occurred_at: string;
  price: string;
  quantity: number;
  fee: string;
  execution_kind: 'SIMULATED_HISTORICAL' | 'SIMULATED_FORWARD';
}

export interface PositionLedgerEntry {
  listing_id: string;
  quantity: number;
  cost_basis: string;
}

export interface ExecutionLedger {
  cash: string;
  positions: PositionLedgerEntry[];
  fills: CashFill[];
  reserved_buy_notional: string;
  applied_event_keys?: string[];
  remaining_quantities?: Record<string, number>;
}

export interface DecisionResult {
  ledger: ExecutionLedger;
  status: 'FILLED_SIMULATED' | 'PARTIALLY_FILLED_SIMULATED' | 'WORKING_SIMULATED' | 'REJECTED_SIMULATED';
  reason_codes: string[];
  decision_event_hash: string;
}

function assertPolicy(policy: ExecutionPolicy): void {
  if (policy.max_participation_pct.lte('0') || policy.max_participation_pct.gt('1')) throw new Error('EXECUTION_PARTICIPATION_INVALID');
  if (policy.fee_bps.lt('0') || policy.per_fill_fee.lt('0')) throw new Error('EXECUTION_FEE_INVALID');
  if (!Number.isSafeInteger(policy.fee_precision) || policy.fee_precision < 0 || policy.fee_precision > 8) throw new Error('EXECUTION_FEE_PRECISION_INVALID');
  if (policy.quote_max_age_ms !== null && (!Number.isSafeInteger(policy.quote_max_age_ms) || policy.quote_max_age_ms <= 0)) throw new Error('QUOTE_FRESHNESS_POLICY_INVALID');
}

function assertIntent(intent: CashOrderIntent): void {
  timestampSchema.parse(intent.created_at);
  if (!Number.isSafeInteger(intent.quantity) || intent.quantity <= 0 || (intent.board_lot !== undefined && (!Number.isSafeInteger(intent.board_lot) || intent.board_lot <= 0 || intent.quantity % intent.board_lot !== 0))) throw new Error('INTENT_QUANTITY_INVALID');
  const limit = new Decimal(intent.limit_price);
  if (limit.lte('0')) throw new Error('INTENT_LIMIT_INVALID');
  if (!limit.isMultipleOf(intent.tick_size)) throw new Error('INTENT_TICK_SIZE_INVALID');
}

function assertTimes(intent: CashOrderIntent, event: { source_event_at?: string; received_at?: string; bar_end_at?: string }): void {
  const eventAt = event.bar_end_at || event.source_event_at || event.received_at;
  if (!eventAt) throw new Error('EXECUTION_EVENT_TIMESTAMP_REQUIRED');
  if (Date.parse(eventAt) <= Date.parse(intent.created_at)) throw new Error('LOOKAHEAD_FILL_FORBIDDEN: execution evidence must occur after intent creation.');
  if (event.received_at && Date.parse(event.received_at) < Date.parse(eventAt)) throw new Error('EXECUTION_ARRIVAL_TIME_INVALID');
}

function exactFee(price: Decimal, quantity: number, policy: ExecutionPolicy): Decimal {
  if (policy.fee_bps.cmp('0') === 0 && policy.per_fill_fee.cmp('0') === 0) return new Decimal('0');
  return price.mul(quantity).mul(policy.fee_bps).div('10000').add(policy.per_fill_fee).div('1', policy.fee_precision);
}

function participationQuantity(available: number, participation: Decimal): number {
  const quantity = new Decimal(available).mul(participation).floorDiv('1');
  if (quantity > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('EXECUTION_QUANTITY_NOT_SAFE');
  return Number(quantity);
}

function lotAwareParticipationQuantity(available: number, participation: Decimal, intent: CashOrderIntent, ledger: ExecutionLedger): number {
  const requested = participationQuantity(available, participation);
  const lot = intent.board_lot || 1;
  const fullLot = requested - requested % lot;
  if (fullLot > 0) return fullLot;
  const remaining = remainingQuantity(ledger, intent);
  const position = ledger.positions.find(item => item.listing_id === intent.listing_id)?.quantity || 0;
  return intent.side === 'SELL' && requested >= remaining && remaining === position ? remaining : 0;
}

function updateLedger(ledger: ExecutionLedger, intent: CashOrderIntent, price: string, quantity: number, policy: ExecutionPolicy): ExecutionLedger {
  const fillPrice = new Decimal(price);
  const notional = fillPrice.mul(quantity);
  const fee = exactFee(fillPrice, quantity, policy);
  const cash = new Decimal(ledger.cash);
  const positions = ledger.positions.map(position => ({ ...position }));
  let position = positions.find(entry => entry.listing_id === intent.listing_id);
  if (!position) { position = { listing_id: intent.listing_id, quantity: 0, cost_basis: '0' }; positions.push(position); }
  let nextCash: Decimal;
  if (intent.side === 'BUY') {
    nextCash = cash.sub(notional).sub(fee);
    if (nextCash.lt('0')) throw new Error('PAPER_CASH_INVARIANT: fill exceeds available cash.');
    position.quantity += quantity;
    position.cost_basis = new Decimal(position.cost_basis).add(notional).add(fee).toString();
  } else {
    if (position.quantity < quantity) throw new Error('PAPER_POSITION_INVARIANT: sell exceeds held quantity.');
    nextCash = cash.add(notional).sub(fee);
    if (nextCash.lt('0')) throw new Error('PAPER_CASH_INVARIANT: sale fees exceed proceeds and available cash.');
    const previousQuantity = position.quantity;
    position.quantity -= quantity;
    position.cost_basis = position.quantity === 0 ? '0' : new Decimal(position.cost_basis).mul(position.quantity).div(previousQuantity).toString();
  }
  return { ...ledger, cash: nextCash.toString(), positions: positions.filter(entry => entry.quantity > 0 || entry.cost_basis !== '0') };
}

function appliedKey(intent: CashOrderIntent, eventId: string, event: MarketBar | QuoteEvent): string {
  return `${eventId}:${intent.intent_id}:${sha256Evidence({ intent, event })}`;
}

function eventConsumption(ledger: ExecutionLedger, intent: CashOrderIntent, logicalEventId: string, event: MarketBar | QuoteEvent): 'AVAILABLE' | 'IDENTITY_CONFLICT' | 'ALREADY_CONSUMED' {
  const expected = appliedKey(intent, logicalEventId, event);
  const consumed = (ledger.applied_event_keys || []).filter(key => key.startsWith(`${logicalEventId}:`) && key !== expected);
  if (consumed.length === 0) return 'AVAILABLE';
  // A listing/sequence event may service at most one intent, regardless of the
  // caller's intent ID. Changed content for that same intent is an identity conflict.
  return consumed.some(key => key.startsWith(`${logicalEventId}:${intent.intent_id}:`)) ? 'IDENTITY_CONFLICT' : 'ALREADY_CONSUMED';
}

function assertEventAvailable(ledger: ExecutionLedger, intent: CashOrderIntent, logicalEventId: string, event: MarketBar | QuoteEvent): void {
  const consumption = eventConsumption(ledger, intent, logicalEventId, event);
  if (consumption === 'IDENTITY_CONFLICT') throw new Error('EXECUTION_EVENT_IDENTITY_CONFLICT');
  if (consumption === 'ALREADY_CONSUMED') throw new Error('EXECUTION_EVENT_ALREADY_CONSUMED: one listing/sequence event may service only one order intent.');
}

function maximumAffordableQuantity(ledger: ExecutionLedger, intent: CashOrderIntent, price: string, policy: ExecutionPolicy, requested: number): number {
  const fillPrice = new Decimal(price);
  const cash = new Decimal(ledger.cash);
  const affordable = (quantity: number): boolean => {
    const notional = fillPrice.mul(quantity);
    const fee = exactFee(fillPrice, quantity, policy);
    return (intent.side === 'BUY' ? cash.sub(notional).sub(fee) : cash.add(notional).sub(fee)).gte('0');
  };
  if (intent.side === 'SELL') {
    const held = ledger.positions.find(position => position.listing_id === intent.listing_id)?.quantity || 0;
    if (held < requested) throw new Error('PAPER_POSITION_INVARIANT: sell exceeds held quantity.');
  }
  if (affordable(requested)) return requested;
  if (intent.side === 'SELL' || !affordable(1)) return 0;
  let low = 1;
  let high = requested;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (affordable(middle)) low = middle;
    else high = middle - 1;
  }
  return low;
}

function remainingQuantity(ledger: ExecutionLedger, intent: CashOrderIntent): number {
  return ledger.remaining_quantities?.[intent.intent_id] ?? intent.quantity;
}

function replayResult(ledger: ExecutionLedger, intent: CashOrderIntent, policy: ExecutionPolicy, sourceEventId: string, occurredAt: string): DecisionResult {
  return {
    ledger,
    status: remainingQuantity(ledger, intent) > 0 ? 'PARTIALLY_FILLED_SIMULATED' : 'FILLED_SIMULATED',
    reason_codes: ['REPLAY_NOOP'],
    decision_event_hash: sha256Evidence({ intent_id: intent.intent_id, source_event_id: sourceEventId, occurred_at: occurredAt, mode: policy.mode, replay: true }),
  };
}

function decisionEventHash(input: {
  intent_id: string;
  source_event_id: string;
  occurred_at: string;
  mode: ExecutionMode;
  price: string;
  quantity: number;
  status: DecisionResult['status'];
  reason_codes: string[];
}): string {
  return sha256Evidence(input);
}

function appendFill(ledger: ExecutionLedger, intent: CashOrderIntent, policy: ExecutionPolicy, sourceEventId: string, event: MarketBar | QuoteEvent, occurredAt: string, price: string, quantity: number): ExecutionLedger {
  if (!new Decimal(price).isMultipleOf(intent.tick_size)) throw new Error('EXECUTION_PRICE_TICK_INVALID');
  const next = updateLedger(ledger, intent, price, quantity, policy);
  const fill: CashFill = {
    intent_id: intent.intent_id,
    event_id: sha256Evidence({ intent, event, source_event_id: sourceEventId, price, quantity }),
    occurred_at: occurredAt,
    price,
    quantity,
    fee: exactFee(new Decimal(price), quantity, policy).toString(),
    execution_kind: policy.mode === 'BACKTEST' ? 'SIMULATED_HISTORICAL' : 'SIMULATED_FORWARD',
  };
  return {
    ...next,
    fills: [...next.fills, fill],
    applied_event_keys: [...(next.applied_event_keys || []), appliedKey(intent, sourceEventId, event)],
    remaining_quantities: { ...(next.remaining_quantities || {}), [intent.intent_id]: remainingQuantity(ledger, intent) - quantity },
  };
}

export function executeNextBar(ledger: ExecutionLedger, intent: CashOrderIntent, bar: MarketBar, policy: ExecutionPolicy): DecisionResult {
  assertPolicy(policy);
  assertIntent(intent);
  const validBar = validateMarketBar(bar);
  if (validBar.listing_id !== intent.listing_id) throw new Error('INTENT_INSTRUMENT_MISMATCH');
  if (intent.side === 'SELL' && (ledger.positions.find(position => position.listing_id === intent.listing_id)?.quantity || 0) < remainingQuantity(ledger, intent)) throw new Error('PAPER_POSITION_INVARIANT: sell exceeds held quantity.');
  const sourceEventId = `bar:${validBar.listing_id}:${validBar.interval}:${validBar.bar_start_at}`;
  if (ledger.applied_event_keys?.includes(appliedKey(intent, sourceEventId, validBar))) {
    return replayResult(ledger, intent, policy, sourceEventId, validBar.bar_end_at);
  }
  assertEventAvailable(ledger, intent, sourceEventId, validBar);
  if (Date.parse(validBar.bar_start_at) < Date.parse(intent.created_at)) throw new Error('PRE_INTENT_BAR_CONTENT_FORBIDDEN: next-bar execution cannot use prices or volume formed before intent creation.');
  assertTimes(intent, validBar);
  if (validBar.quality_flags.length > 0) throw new Error('BAR_QUALITY_BLOCKED');
  if (validBar.volume === 0) {
    const status = 'WORKING_SIMULATED';
    const reasonCodes = ['NO_VOLUME_NO_FILL'];
    return { ledger, status, reason_codes: reasonCodes, decision_event_hash: decisionEventHash({ intent_id: intent.intent_id, source_event_id: sourceEventId, occurred_at: validBar.bar_end_at, mode: policy.mode, price: '0', quantity: 0, status, reason_codes: reasonCodes }) };
  }
  const limit = new Decimal(intent.limit_price);
  const open = new Decimal(validBar.open_raw);
  const high = new Decimal(validBar.high_raw);
  const low = new Decimal(validBar.low_raw);
  const openMarketable = intent.side === 'BUY' ? open.lte(limit) : open.gte(limit);
  // Without tick order, an OHLC bar proves a non-open limit fill only when its
  // full range is marketable after the open. Do not invent a low/high path.
  const limitMarketable = intent.side === 'BUY' ? high.lte(limit) : low.gte(limit);
  if (!openMarketable && !limitMarketable) {
    const status = 'WORKING_SIMULATED';
    const reasonCodes = ['LIMIT_NOT_MARKETABLE'];
    return { ledger, status, reason_codes: reasonCodes, decision_event_hash: decisionEventHash({ intent_id: intent.intent_id, source_event_id: sourceEventId, occurred_at: validBar.bar_end_at, mode: policy.mode, price: limit.toString(), quantity: 0, status, reason_codes: reasonCodes }) };
  }
  const executionPrice = intent.side === 'BUY'
    ? (open.lte(limit) ? open : limit)
    : (open.gte(limit) ? open : limit);
  const requested = remainingQuantity(ledger, intent);
  const requestedQuantity = Math.min(requested, lotAwareParticipationQuantity(validBar.volume, policy.max_participation_pct, intent, ledger));
  const quantity = maximumAffordableQuantity(ledger, intent, executionPrice.toString(), policy, requestedQuantity);
  if (quantity < 1) {
    const status = 'WORKING_SIMULATED';
    const reasonCodes = [requested === 0 ? 'ORDER_ALREADY_COMPLETE' : requestedQuantity > 0 ? 'INSUFFICIENT_CASH_FOR_FILL_AND_FEES' : 'VOLUME_PARTICIPATION_BELOW_ONE_UNIT'];
    return { ledger, status, reason_codes: reasonCodes, decision_event_hash: decisionEventHash({ intent_id: intent.intent_id, source_event_id: sourceEventId, occurred_at: validBar.bar_end_at, mode: policy.mode, price: executionPrice.toString(), quantity: 0, status, reason_codes: reasonCodes }) };
  }
  const resultLedger = appendFill(ledger, intent, policy, sourceEventId, validBar, validBar.bar_end_at, executionPrice.toString(), quantity);
  const status = quantity < requested ? 'PARTIALLY_FILLED_SIMULATED' : 'FILLED_SIMULATED';
  const reasonCodes = ['MODELED_NEXT_BAR_NOT_BROKER_EVIDENCE'];
  return { ledger: resultLedger, status, reason_codes: reasonCodes, decision_event_hash: decisionEventHash({ intent_id: intent.intent_id, source_event_id: sourceEventId, occurred_at: validBar.bar_end_at, mode: policy.mode, price: executionPrice.toString(), quantity, status, reason_codes: reasonCodes }) };
}

export function executeNextQuote(ledger: ExecutionLedger, intent: CashOrderIntent, quote: QuoteEvent, policy: ExecutionPolicy): DecisionResult {
  assertPolicy(policy);
  assertIntent(intent);
  const validQuote = validateQuoteEvent(quote);
  if (policy.require_quote_sequence && validQuote.sequence === null) throw new Error('QUOTE_SEQUENCE_REQUIRED_FOR_REPLAY_IDENTITY');
  const sourceEventId = validQuote.sequence === null
    ? `quote:${validQuote.listing_id}:${sha256Evidence(validQuote)}`
    : `quote:${validQuote.listing_id}:${validQuote.source_event_at}:${validQuote.sequence}`;
  if (validQuote.listing_id !== intent.listing_id) throw new Error('INTENT_INSTRUMENT_MISMATCH');
  if (intent.side === 'SELL' && (ledger.positions.find(position => position.listing_id === intent.listing_id)?.quantity || 0) < remainingQuantity(ledger, intent)) throw new Error('PAPER_POSITION_INVARIANT: sell exceeds held quantity.');
  assertEventAvailable(ledger, intent, sourceEventId, validQuote);
  if (ledger.applied_event_keys?.includes(appliedKey(intent, sourceEventId, validQuote))) {
    return replayResult(ledger, intent, policy, sourceEventId, validQuote.received_at);
  }
  assertTimes(intent, validQuote);
  if (policy.quote_max_age_ms !== null && Date.parse(validQuote.received_at) - Date.parse(validQuote.source_event_at) > policy.quote_max_age_ms) throw new Error('QUOTE_STALE');
  if (validQuote.quality_flags.length > 0) throw new Error('QUOTE_QUALITY_BLOCKED');
  const limit = new Decimal(intent.limit_price);
  const marketPrice = intent.side === 'BUY' ? validQuote.ask : validQuote.bid;
  if (!marketPrice) {
    const status = 'WORKING_SIMULATED';
    const reasonCodes = ['EXECUTABLE_SIDE_UNAVAILABLE'];
    return { ledger, status, reason_codes: reasonCodes, decision_event_hash: decisionEventHash({ intent_id: intent.intent_id, source_event_id: sourceEventId, occurred_at: validQuote.received_at, mode: policy.mode, price: limit.toString(), quantity: 0, status, reason_codes: reasonCodes }) };
  }
  const executable = intent.side === 'BUY' ? new Decimal(marketPrice).lte(limit) : new Decimal(marketPrice).gte(limit);
  if (!executable) {
    const status = 'WORKING_SIMULATED';
    const reasonCodes = ['LIMIT_NOT_MARKETABLE'];
    return { ledger, status, reason_codes: reasonCodes, decision_event_hash: decisionEventHash({ intent_id: intent.intent_id, source_event_id: sourceEventId, occurred_at: validQuote.received_at, mode: policy.mode, price: marketPrice.toString(), quantity: 0, status, reason_codes: reasonCodes }) };
  }
  const available = intent.side === 'BUY' ? validQuote.ask_qty : validQuote.bid_qty;
  if (available === null) throw new Error('QUOTE_DEPTH_REQUIRED_FOR_PARTIAL_FILL');
  const requested = remainingQuantity(ledger, intent);
  const requestedQuantity = Math.min(requested, lotAwareParticipationQuantity(available, policy.max_participation_pct, intent, ledger));
  const quantity = maximumAffordableQuantity(ledger, intent, marketPrice.toString(), policy, requestedQuantity);
  if (quantity < 1) {
    const status = 'WORKING_SIMULATED';
    const reasonCodes = [requested === 0 ? 'ORDER_ALREADY_COMPLETE' : requestedQuantity > 0 ? 'INSUFFICIENT_CASH_FOR_FILL_AND_FEES' : 'DEPTH_PARTICIPATION_BELOW_ONE_UNIT'];
    return { ledger, status, reason_codes: reasonCodes, decision_event_hash: decisionEventHash({ intent_id: intent.intent_id, source_event_id: sourceEventId, occurred_at: validQuote.received_at, mode: policy.mode, price: marketPrice.toString(), quantity: 0, status, reason_codes: reasonCodes }) };
  }
  const resultLedger = appendFill(ledger, intent, policy, sourceEventId, validQuote, validQuote.received_at, marketPrice.toString(), quantity);
  const status = quantity < requested ? 'PARTIALLY_FILLED_SIMULATED' : 'FILLED_SIMULATED';
  const reasonCodes = ['MODELED_QUOTE_FILL_NOT_BROKER_EVIDENCE'];
  return { ledger: resultLedger, status, reason_codes: reasonCodes, decision_event_hash: decisionEventHash({ intent_id: intent.intent_id, source_event_id: sourceEventId, occurred_at: validQuote.received_at, mode: policy.mode, price: marketPrice.toString(), quantity, status, reason_codes: reasonCodes }) };
}

export function emptyExecutionLedger(cash: string): ExecutionLedger {
  new Decimal(cash);
  return { cash, positions: [], fills: [], reserved_buy_notional: '0', applied_event_keys: [], remaining_quantities: {} };
}

export function executionLedgerHash(ledger: ExecutionLedger): string {
  return sha256Evidence(ledger);
}
