import { z } from 'zod';

// Client-safe contract core: pure zod schema with shape/uniqueness/weight-sum
// checks only. No node: imports — safe to bundle into client components.
// The server-only registry eligibility check lives in us-portfolio-contract.ts.

export const US_PORTFOLIO_CONTRACT_VERSION = '1.0.0';

const UsPortfolioAssetSchema = z.object({
  instrument_id: z.string().regex(/^US:[A-Z][A-Z0-9.-]{0,14}$/),
  target_weight: z.number().finite().positive().max(1),
}).strict();

export const UsPortfolioContractCoreSchema = z.object({
  schema_version: z.literal(US_PORTFOLIO_CONTRACT_VERSION),
  portfolio_id: z.string().uuid(),
  strategy_id: z.string().uuid(),
  strategy_revision: z.number().int().positive(),
  strategy_ir_hash: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  currency: z.literal('USD'),
  assets: z.array(UsPortfolioAssetSchema).min(2).max(50),
  rebalance: z.object({
    cadence: z.enum(['MONTHLY', 'QUARTERLY']),
    drift_threshold_pct: z.number().finite().positive().max(100).nullable(),
    order_type: z.literal('MARKET'),
    time_in_force: z.literal('DAY'),
    fill_policy: z.literal('NEXT_SESSION_OPEN'),
    execution_approval: z.literal('EXPLICIT_PLAN_APPROVAL'),
  }).strict(),
  sizing: z.object({
    quantity: z.literal('WHOLE_SHARES'),
    cash_reserve_pct: z.number().finite().min(0).max(99),
    minimum_trade_usd: z.number().finite().positive(),
    short_selling: z.literal(false),
    leverage: z.literal(false),
    fractional_orders: z.literal(false),
  }).strict(),
  data_policy: z.object({
    adjustment: z.literal('raw'),
    missing_data: z.literal('FAIL_CLOSED'),
    corporate_actions_required: z.literal(true),
    delistings_required: z.literal(true),
    point_in_time_universe: z.literal(false),
  }).strict(),
}).strict().superRefine((contract, ctx) => {
  const symbols = new Set<string>();
  for (const [index, asset] of contract.assets.entries()) {
    if (symbols.has(asset.instrument_id)) ctx.addIssue({ code: 'custom', path: ['assets', index, 'instrument_id'], message: 'Portfolio instruments must be unique.' });
    symbols.add(asset.instrument_id);
  }
  const total = contract.assets.reduce((sum, asset) => sum + asset.target_weight, 0);
  if (Math.abs(total - 1) > 1e-9) ctx.addIssue({ code: 'custom', path: ['assets'], message: 'Target weights must sum to exactly 1 within floating-point tolerance.' });
});

export type UsPortfolioContract = z.infer<typeof UsPortfolioContractCoreSchema>;

export function parseUsPortfolioContractShape(value: unknown): UsPortfolioContract {
  const parsed = UsPortfolioContractCoreSchema.parse(value);
  return {
    ...parsed,
    assets: [...parsed.assets].sort((left, right) => left.instrument_id < right.instrument_id ? -1 : 1),
  };
}

export function usPortfolioInstrumentIds(contract: UsPortfolioContract): string[] {
  return contract.assets.map(asset => asset.instrument_id);
}
