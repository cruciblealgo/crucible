import { createHash } from 'node:crypto';
import { z } from 'zod';
import { canonicalJson } from '@/lib/execution/canonical-json';
import { sha256Schema, timestampSchema, uuidSchema } from './contracts';
import { Decimal, decimalSchema } from './decimal';
export { Decimal, decimalSchema } from './decimal';
export type { DecimalString } from './decimal';

export const targetAllocationSchema = z.object({
  listing_id: uuidSchema,
  target_weight: decimalSchema.refine(value => new Decimal(value).gte('0') && new Decimal(value).cmp('1') <= 0, 'Target weight must be between 0 and 1'),
});
export type TargetAllocation = z.infer<typeof targetAllocationSchema>;

export const holdingEvidenceSchema = z.object({
  listing_id: uuidSchema,
  quantity: z.number().int().nonnegative(),
  sellable_quantity: z.number().int().nonnegative().nullable(),
  quote: z.object({
    bid: decimalSchema.nullable(),
    ask: decimalSchema.nullable(),
    source_event_at: timestampSchema,
    received_at: timestampSchema,
    quality_flags: z.array(z.string()).default([]),
  }),
});
export type HoldingEvidence = z.infer<typeof holdingEvidenceSchema>;

export const allocatorConstraintSchema = z.object({
  available_cash: decimalSchema.refine(value => new Decimal(value).gte('0'), 'Cash cannot be negative'),
  safety_reserve: decimalSchema.refine(value => new Decimal(value).gte('0'), 'Reserve cannot be negative'),
  min_trade_value: decimalSchema.refine(value => new Decimal(value).gte('0'), 'Minimum trade cannot be negative'),
  drift_tolerance_weight: decimalSchema.refine(value => new Decimal(value).gte('0') && new Decimal(value).cmp('1') <= 0, 'Drift must be 0–1'),
  max_order_participation_pct: decimalSchema.refine(value => new Decimal(value).gt('0') && new Decimal(value).cmp('1') <= 0, 'Participation must be 0–1'),
  median_traded_value_by_listing: z.record(uuidSchema, decimalSchema.nullable()),
  max_notional_per_order: decimalSchema.nullable().refine(value => value === null || new Decimal(value).gt('0'), 'Order notional limit must be positive'),
  fee_schedule: z.object({
    schedule_id: z.string().min(1).max(80),
    version: z.string().min(1).max(80),
    effective_from: timestampSchema,
    effective_to: timestampSchema.nullable(),
    proportional_rate: decimalSchema.refine(value => new Decimal(value).gte('0'), 'Fee rate cannot be negative'),
    per_fill_fee: decimalSchema.refine(value => new Decimal(value).gte('0'), 'Per-fill fee cannot be negative'),
    rounding_mode: z.literal('HALF_UP'),
    currency_minor_unit_scale: z.literal(2),
  }).superRefine((schedule, context) => {
    if (schedule.effective_to !== null && Date.parse(schedule.effective_to) <= Date.parse(schedule.effective_from)) {
      context.addIssue({ code: 'custom', message: 'Fee schedule validity interval is invalid' });
    }
  }),
  quote_evidence_mode: z.enum(['LIVE_FRESH', 'COMPLETED_HISTORICAL']).default('LIVE_FRESH'),
  quote_max_age_ms: z.number().int().positive().max(3_600_000),
  require_sellable_evidence: z.literal(true),
});
export type AllocatorConstraints = z.infer<typeof allocatorConstraintSchema>;

export const proposalLegSchema = z.object({
  leg_id: z.string(),
  listing_id: uuidSchema,
  exchange: z.enum(['NSE', 'BSE']),
  tradingsymbol: z.string(),
  tick_size: decimalSchema,
  board_lot: z.number().int().positive(),
  current_quantity: z.number().int().nonnegative(),
  raw_target_quantity: z.number().int().nonnegative(),
  target_quantity: z.number().int().nonnegative(),
  delta_quantity: z.number().int(),
  side: z.enum(['BUY', 'SELL']).nullable(),
  quantity: z.number().int().nonnegative(),
  limit_price: decimalSchema.nullable(),
  notional: decimalSchema.nullable(),
  estimated_fee: decimalSchema.nullable(),
  blocked_reason_codes: z.array(z.string()),
});
export type ProposalLeg = z.infer<typeof proposalLegSchema>;

export const portfolioProposalSchema = z.object({
  contract_version: z.literal('CRUCIBLE_PORTFOLIO_CASH_V1'),
  proposal_id: uuidSchema,
  created_at: timestampSchema,
  expires_at: timestampSchema,
  portfolio_evidence_hash: sha256Schema,
  universe_snapshot_hash: sha256Schema,
  strategy_ir_hash: sha256Schema,
  available_cash: decimalSchema,
  cash_after_estimated_orders: decimalSchema,
  fee_schedule_id: z.string(),
  fee_schedule_version: z.string(),
  estimated_fees: decimalSchema,
  legs: z.array(proposalLegSchema),
  blocked: z.boolean(),
  execution_enabled: z.literal(false),
});
export type PortfolioProposal = z.infer<typeof portfolioProposalSchema>;

export interface InstrumentTerms {
  listing_id: string;
  exchange: 'NSE' | 'BSE';
  tradingsymbol: string;
  tick_size: string;
  board_lot: number;
}

function assertDecimalTicks(price: Decimal, tick: Decimal): void {
  if (!price.isMultipleOf(tick) || !Number.isSafeInteger(Number(price.div(tick).toString()))) throw new Error('TICK_SIZE_INVALID');
}

function validateQuoteEvidence(quote: HoldingEvidence['quote'], listingId: string, decisionAtMs: number, maxAgeMs: number, mode: 'LIVE_FRESH' | 'COMPLETED_HISTORICAL'): void {
  const sourceAt = Date.parse(quote.source_event_at);
  const receivedAt = Date.parse(quote.received_at);
  if (sourceAt > receivedAt) throw new Error(`QUOTE_ARRIVAL_TIME_INVALID: ${listingId}`);
  if (receivedAt > decisionAtMs) throw new Error(`QUOTE_FUTURE_EVIDENCE_FORBIDDEN: ${listingId}`);
  if (mode === 'LIVE_FRESH' && decisionAtMs - sourceAt > maxAgeMs) throw new Error(`QUOTE_STALE: ${listingId}`);
}

function assertQuantitySafe(value: bigint, label: string): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(`QUANTITY_NOT_SAFE: ${label}`);
  return Number(value);
}

export function portfolioEvidenceHash(holdings: HoldingEvidence[], availableCash: string): string {
  const sorted = [...holdings].sort((left, right) => left.listing_id.localeCompare(right.listing_id));
  return `sha256:${createHash('sha256').update(canonicalJson({ holdings: sorted, available_cash: availableCash }), 'utf8').digest('hex')}`;
}

export function buildPortfolioProposal(input: {
  targets: TargetAllocation[];
  holdings: HoldingEvidence[];
  instruments: InstrumentTerms[];
  constraints: AllocatorConstraints;
  universeSnapshotHash: string;
  strategyIrHash: string;
  proposalId: string;
  createdAt: string;
  expiresAt: string;
}): PortfolioProposal {
  const constraints = allocatorConstraintSchema.parse(input.constraints);
  const targets = z.array(targetAllocationSchema).parse(input.targets);
  const targetIds = new Set(targets.map(target => target.listing_id));
  if (targetIds.size !== targets.length) throw new Error('DUPLICATE_TARGET_LISTING_ID');
  const instrumentSchema = z.object({ listing_id: uuidSchema, exchange: z.enum(['NSE', 'BSE']), tradingsymbol: z.string().min(1), tick_size: decimalSchema.refine(value => new Decimal(value).gt('0')), board_lot: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) });
  const validatedInstruments = z.array(instrumentSchema).parse(input.instruments);
  const instruments = new Map(validatedInstruments.map(instrument => [instrument.listing_id, instrument]));
  if (instruments.size !== input.instruments.length) throw new Error('DUPLICATE_INSTRUMENT_LISTING_ID');
  const holdings = new Map(z.array(holdingEvidenceSchema).parse(input.holdings).map(holding => [holding.listing_id, holding]));
  if (holdings.size !== input.holdings.length) throw new Error('DUPLICATE_HOLDING_LISTING_ID');
  const targetWeight = targets.reduce((sum, target) => sum.add(target.target_weight), Decimal.zero());
  if (targetWeight.cmp('1') > 0) throw new Error('TARGET_WEIGHT_SUM_EXCEEDS_ONE');
  const unknownHoldings = [...holdings.keys()].filter(listingId => !targets.some(target => target.listing_id === listingId));
  if (unknownHoldings.length > 0) throw new Error(`UNMAPPED_HOLDINGS: ${unknownHoldings.join(',')}`);

  let portfolioValue = new Decimal(constraints.available_cash);
  if (portfolioValue.lt('0')) throw new Error('INSUFFICIENT_CASH_FOR_RESERVE');
  for (const target of targets) {
    const holding = holdings.get(target.listing_id);
    if (!holding) throw new Error(`HOLDING_EVIDENCE_REQUIRED: ${target.listing_id}`);
    const instrument = instruments.get(target.listing_id);
    if (!instrument) throw new Error(`INSTRUMENT_TERMS_REQUIRED: ${target.listing_id}`);
    const markPrice = holding.quote.ask || holding.quote.bid;
    if (!markPrice) throw new Error(`QUOTE_REQUIRED: ${target.listing_id}`);
    if (holding.quote.quality_flags.length > 0) throw new Error(`QUOTE_QUALITY_BLOCKED: ${target.listing_id}`);
    portfolioValue = portfolioValue.add(new Decimal(holding.quantity).mul(markPrice));
  }

  if (portfolioValue.cmp('0') <= 0) throw new Error(`INSUFFICIENT_PORTFOLIO_VALUE: cash=${constraints.available_cash} targets=${targets.map(target => `${target.listing_id}:${target.target_weight}`).join(',')} holdings=${input.holdings.map(holding => `${holding.listing_id}:${holding.quantity}`).join(',')} at=${input.createdAt}`);

  const createdAtMs = Date.parse(input.createdAt);
  const expiryMs = Date.parse(input.expiresAt);
  if (!Number.isFinite(createdAtMs) || !Number.isFinite(expiryMs) || expiryMs <= createdAtMs) throw new Error('PROPOSAL_EXPIRY_INVALID');
  if (Date.parse(constraints.fee_schedule.effective_from) > createdAtMs
    || (constraints.fee_schedule.effective_to !== null && createdAtMs >= Date.parse(constraints.fee_schedule.effective_to))) {
    throw new Error('FEE_SCHEDULE_NOT_EFFECTIVE_AT_PROPOSAL');
  }
  for (const target of targets) {
    validateQuoteEvidence(holdings.get(target.listing_id)!.quote, target.listing_id, createdAtMs, constraints.quote_max_age_ms, constraints.quote_evidence_mode);
  }

  const legs: ProposalLeg[] = [];
  for (const target of targets) {
    const holding = holdings.get(target.listing_id)!;
    const instrument = instruments.get(target.listing_id)!;
    if (holding.sellable_quantity !== null && holding.sellable_quantity > holding.quantity) throw new Error(`SELLABLE_EXCEEDS_POSITION: ${target.listing_id}`);
    const markPrice = holding.quote.ask || holding.quote.bid!;
    const rawTargetQuantity = portfolioValue.mul(target.target_weight).floorDiv(markPrice);
    const lot = BigInt(instrument.board_lot);
    const targetQuantity = rawTargetQuantity - rawTargetQuantity % lot;
    assertQuantitySafe(rawTargetQuantity, target.listing_id);
    const delta = targetQuantity - BigInt(holding.quantity);
    const side = delta > BigInt(0) ? 'BUY' as const : delta < BigInt(0) ? 'SELL' as const : null;
    const roundedQuantity = delta < BigInt(0) ? -delta : delta;
    const roundedTarget = targetQuantity;
    const blocked: string[] = [];
    const fullLiquidation = side === 'SELL' && targetQuantity === BigInt(0);
    if (side && roundedQuantity % lot !== BigInt(0) && !fullLiquidation) blocked.push('ORDER_DELTA_NOT_BOARD_LOT_MULTIPLE');
    const quantity = assertQuantitySafe(roundedQuantity, target.listing_id);
    const adjustedTargetQuantity = assertQuantitySafe(roundedTarget, target.listing_id);
    const proposedSide = quantity > 0 ? side : null;
    const limitPrice = side === 'BUY' ? holding.quote.ask : side === 'SELL' ? holding.quote.bid : null;
    if (side && !limitPrice) blocked.push('EXECUTABLE_PRICE_UNAVAILABLE');
    if (side && limitPrice) {
      const price = new Decimal(limitPrice);
      assertDecimalTicks(price, new Decimal(instrument.tick_size));
    }
    const currentValue = new Decimal(holding.quantity).mul(markPrice);
    if (side && targetWeight.cmp('0') > 0 && currentValue.sub(portfolioValue.mul(target.target_weight)).abs().lt(portfolioValue.mul(constraints.drift_tolerance_weight))) {
      blocked.push('WITHIN_DRIFT_TOLERANCE');
    }
    const notional = side && limitPrice ? new Decimal(limitPrice).mul(quantity) : null;
    if (side && notional && notional.lt(constraints.min_trade_value)) blocked.push('BELOW_MIN_TRADE_VALUE');
    if (side === 'SELL') {
      if (holding.sellable_quantity === null) blocked.push('SELLABLE_EVIDENCE_UNAVAILABLE');
      else if (quantity > holding.sellable_quantity) blocked.push('SELL_QUANTITY_EXCEEDS_SELLABLE');
    }
    if (side && notional) {
      const median = constraints.median_traded_value_by_listing[target.listing_id];
      if (median === null || median === undefined) blocked.push('ADV_EVIDENCE_UNAVAILABLE');
      else if (notional.gt(new Decimal(median).mul(constraints.max_order_participation_pct))) blocked.push('EXCEEDS_ADV_PARTICIPATION');
      if (constraints.max_notional_per_order && notional.gt(constraints.max_notional_per_order)) blocked.push('EXCEEDS_ORDER_NOTIONAL_LIMIT');
    }
    legs.push(proposalLegSchema.parse({
      leg_id: `L${legs.length + 1}`, listing_id: target.listing_id,
      exchange: instrument.exchange, tradingsymbol: instrument.tradingsymbol,
      tick_size: instrument.tick_size, board_lot: instrument.board_lot,
      current_quantity: holding.quantity, raw_target_quantity: Number(rawTargetQuantity), target_quantity: adjustedTargetQuantity,
      delta_quantity: proposedSide === 'BUY' ? quantity : proposedSide === 'SELL' ? -quantity : 0,
      side: proposedSide, quantity, limit_price: limitPrice, notional: notional?.toString() || null,
      estimated_fee: side && limitPrice ? new Decimal(limitPrice).mul(quantity).mul(constraints.fee_schedule.proportional_rate).add(constraints.fee_schedule.per_fill_fee).div('1', 2).toString() : null,
      blocked_reason_codes: blocked,
    }));
  }

  function resizeBuysToCash(candidates: ProposalLeg[]): void {
    const sells = candidates.filter(leg => leg.side === 'SELL' && leg.blocked_reason_codes.length === 0);
    const proceeds = sells.reduce((sum, leg) => sum.add(leg.notional!).sub(leg.estimated_fee!), Decimal.zero());
    const buys = candidates.filter(leg => leg.side === 'BUY' && leg.blocked_reason_codes.length === 0);
    while (true) {
      const active = buys.filter(leg => leg.blocked_reason_codes.length === 0 && leg.quantity > 0);
      if (active.length === 0) return;
      const total = active.reduce((sum, leg) => sum.add(leg.notional!).add(leg.estimated_fee!), Decimal.zero());
      if (new Decimal(constraints.available_cash).add(proceeds).sub(total).gte(constraints.safety_reserve)) return;
      const leg = active.reduce((largest, current) => new Decimal(current.notional!).gt(largest.notional!) ? current : largest, active[0]);
            if (leg.quantity <= leg.board_lot) {
        leg.blocked_reason_codes.push('INSUFFICIENT_CASH_OR_RESERVE');
        break;
      }
      leg.quantity -= leg.board_lot;
      if (new Decimal(leg.limit_price!).mul(leg.quantity).lt(constraints.min_trade_value)) {
        leg.blocked_reason_codes.push('BELOW_MIN_TRADE_VALUE');
        break;
      }
      leg.delta_quantity = leg.side === 'BUY' ? leg.quantity : -leg.quantity;
      leg.target_quantity = leg.side === 'BUY' ? leg.current_quantity + leg.quantity : leg.current_quantity - leg.quantity;
      leg.notional = new Decimal(leg.limit_price!).mul(leg.quantity).toString();
      leg.estimated_fee = new Decimal(leg.notional).mul(constraints.fee_schedule.proportional_rate).add(constraints.fee_schedule.per_fill_fee).div('1', 2).toString();
    }
  }
  resizeBuysToCash(legs);
  const finalFinancials = summarizeProposalFinancials(legs, constraints);
  const finalLegs = finalFinancials.legs;

  return portfolioProposalSchema.parse({
    contract_version: 'CRUCIBLE_PORTFOLIO_CASH_V1', proposal_id: input.proposalId,
    created_at: input.createdAt, expires_at: input.expiresAt,
    portfolio_evidence_hash: portfolioEvidenceHash(input.holdings, constraints.available_cash),
    universe_snapshot_hash: input.universeSnapshotHash,
    strategy_ir_hash: input.strategyIrHash,
    available_cash: constraints.available_cash,
    cash_after_estimated_orders: finalFinancials.cashAfter.toString(),
    fee_schedule_id: constraints.fee_schedule.schedule_id,
    fee_schedule_version: constraints.fee_schedule.version,
    estimated_fees: finalFinancials.estimatedFees.toString(),
    legs: finalLegs,
    blocked: finalLegs.some(leg => leg.blocked_reason_codes.length > 0),
    execution_enabled: false,
  });
}

interface ProposalFinancials {
  estimatedFees: Decimal;
  cashAfter: Decimal;
  legs: ProposalLeg[];
}

function summarizeProposalFinancials(legs: ProposalLeg[], constraints: AllocatorConstraints): ProposalFinancials {
  const feeForLeg = (leg: ProposalLeg) => new Decimal(leg.notional!).mul(constraints.fee_schedule.proportional_rate)
    .add(constraints.fee_schedule.per_fill_fee).div('1', constraints.fee_schedule.currency_minor_unit_scale);
  const executableAfterBuyCheck = legs.map(leg => ({ ...leg, blocked_reason_codes: [...leg.blocked_reason_codes] }));
  const buys = executableAfterBuyCheck.filter(leg => leg.side === 'BUY' && leg.blocked_reason_codes.length === 0);
  const buyNotional = buys.reduce((sum, leg) => sum.add(leg.notional!), Decimal.zero());
  const buyFees = buys.reduce((sum, leg) => sum.add(feeForLeg(leg)), Decimal.zero());
  const eligibleSaleProceeds = executableAfterBuyCheck.filter(leg => leg.side === 'SELL' && leg.blocked_reason_codes.length === 0).reduce((sum, leg) => sum.add(leg.notional!).sub(feeForLeg(leg)), Decimal.zero());
  if (new Decimal(constraints.available_cash).add(eligibleSaleProceeds).sub(buyNotional).sub(buyFees).lt(constraints.safety_reserve)) {
    for (const leg of buys) leg.blocked_reason_codes.push('INSUFFICIENT_CASH_OR_RESERVE');
  }
  const executable = executableAfterBuyCheck.filter(leg => leg.side !== null && leg.blocked_reason_codes.length === 0);
  const sellNotional = executable.filter(leg => leg.side === 'SELL').reduce((sum, leg) => sum.add(leg.notional!), Decimal.zero());
  const sellFees = executable.filter(leg => leg.side === 'SELL').reduce((sum, leg) => sum.add(feeForLeg(leg)), Decimal.zero());
  const remainingBuyNotional = executable.filter(leg => leg.side === 'BUY').reduce((sum, leg) => sum.add(leg.notional!), Decimal.zero());
  const remainingBuyFees = executable.filter(leg => leg.side === 'BUY').reduce((sum, leg) => sum.add(feeForLeg(leg)), Decimal.zero());
  const cashAfter = new Decimal(constraints.available_cash).sub(remainingBuyNotional).sub(remainingBuyFees).add(sellNotional).sub(sellFees);
  const reserveDeficitLegs = cashAfter.lt(constraints.safety_reserve) ? executable.filter(leg => leg.side === 'SELL') : [];
  if (reserveDeficitLegs.length > 0) {
    for (const leg of executableAfterBuyCheck) if (reserveDeficitLegs.includes(leg)) leg.blocked_reason_codes.push('FEES_EXCEED_AVAILABLE_CASH_OR_RESERVE');
  }
  const finalExecutable = executableAfterBuyCheck.filter(leg => leg.side !== null && leg.blocked_reason_codes.length === 0);
  const finalFees = finalExecutable.reduce((sum, leg) => sum.add(feeForLeg(leg)), Decimal.zero());
  const finalCash = finalExecutable.reduce((cash, leg) => leg.side === 'BUY' ? cash.sub(leg.notional!) : cash.add(leg.notional!), new Decimal(constraints.available_cash)).sub(finalFees);
  return { estimatedFees: finalFees, cashAfter: finalCash, legs: executableAfterBuyCheck };
}

export function portfolioProposalHash(proposal: PortfolioProposal): string {
  return `sha256:${createHash('sha256').update(canonicalJson(proposal), 'utf8').digest('hex')}`;
}

export function splitPortfolioProposal(proposal: PortfolioProposal, maxLegs = 10): PortfolioProposal[] {
  if (!Number.isSafeInteger(maxLegs) || maxLegs <= 0) throw new Error('PROPOSAL_CHUNK_SIZE_INVALID');
  if (proposal.legs.length > maxLegs) {
    throw new Error('PROPOSAL_SPLIT_REQUIRES_REALLOCATION: rebuild each independently reviewed proposal from the original portfolio, evidence, fee schedule and cash policy. Parent totals cannot be copied to subsets.');
  }
  return [portfolioProposalSchema.parse(proposal)];
}
