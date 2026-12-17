import { z } from 'zod';
import { sha256Evidence, uuidSchema } from './contracts';
import { Decimal, decimalSchema } from './decimal';
import { INDIA_PORTFOLIO_IR_VERSION, type IndiaPortfolioAsset } from './portfolio-strategy';
import { MACRO_SERIES_IDS } from '@/lib/macro/macro-catalog';

export const INDIA_CONDITIONAL_PORTFOLIO_IR_VERSION = 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1';
const weight = decimalSchema.refine(value => new Decimal(value).gt('0') && new Decimal(value).lte('1'));

export const priceVsSmaConditionSchema = z.object({
  type: z.literal('price_vs_sma'),
  listing_id: uuidSchema,
  lookback_sessions: z.number().int().min(2).max(200),
  operator: z.enum(['GTE', 'LTE']),
}).strict();

export const quarterlyFinancialConditionSchema = z.object({
  type: z.literal('quarterly_financial_metric'),
  listing_id: uuidSchema,
  metric: z.enum([
    'YOY_NET_PROFIT_GROWTH_PCT',
    'YOY_REVENUE_GROWTH_PCT',
    'OPERATING_MARGIN_PCT',
    'QUARTERLY_EPS_GROWTH_PCT',
    'DEBT_TO_EQUITY_RATIO',
  ]),
  operator: z.enum(['GTE', 'LTE']),
  threshold: decimalSchema,
}).strict();

export const macroFactorConditionSchema = z.object({
  type: z.literal('macro_indicator'),
  series_id: z.enum(MACRO_SERIES_IDS),
  transform: z.enum(['LEVEL', 'CHANGE_PCT_20D', 'CHANGE_BPS_30D', 'VS_SMA_200']),
  operator: z.enum(['GTE', 'LTE']),
  threshold: decimalSchema,
}).strict();

export const conditionalComparisonSchema = z.discriminatedUnion('type', [
  priceVsSmaConditionSchema,
  quarterlyFinancialConditionSchema,
  macroFactorConditionSchema,
]);
export type ConditionalComparison = z.infer<typeof conditionalComparisonSchema>;

export const conditionalNodeSchema: z.ZodType<ConditionalNode> = z.lazy(() => z.discriminatedUnion('type', [
  z.object({ type: z.literal('if'), id: z.string().min(1).max(100), condition: conditionalComparisonSchema, then: conditionalNodeSchema, else: conditionalNodeSchema }).strict(),
  z.object({ type: z.literal('allocation'), id: z.string().min(1).max(100), assets: z.array(z.object({ listing_id: uuidSchema, target_weight: weight }).strict()).min(1).max(50) }).strict(),
]));
export type ConditionalNode =
  | { type: 'if'; id: string; condition: ConditionalComparison; then: ConditionalNode; else: ConditionalNode }
  | { type: 'allocation'; id: string; assets: IndiaPortfolioAsset[] };

export const conditionalPortfolioStrategySchema = z.object({
  schema_version: z.literal(INDIA_CONDITIONAL_PORTFOLIO_IR_VERSION),
  portfolio_id: uuidSchema,
  strategy_id: uuidSchema,
  strategy_revision: z.number().int().positive(),
  base_currency: z.literal('INR'),
  root: conditionalNodeSchema,
  rebalance: z.object({
    cadence: z.enum(['MONTHLY', 'QUARTERLY', 'ANNUAL']),
    drift_tolerance_weight: decimalSchema.refine(value => new Decimal(value).gte('0') && new Decimal(value).lt('1')),
    minimum_trade_value: decimalSchema.refine(value => new Decimal(value).gte('0')),
    cash_reserve_weight: decimalSchema.refine(value => new Decimal(value).gte('0') && new Decimal(value).lt('1')),
  }).strict(),
  execution: z.object({
    evidence: z.literal('DAILY_RAW_OHLC'),
    fill_policy: z.literal('NEXT_SESSION_CONSERVATIVE_LIMIT'),
    limit_buffer_weight: decimalSchema.refine(value => new Decimal(value).gte('0') && new Decimal(value).lte('0.2')),
    max_participation_weight: decimalSchema.refine(value => new Decimal(value).gt('0') && new Decimal(value).lte('1')),
    max_order_notional: decimalSchema.nullable().refine(value => value === null || new Decimal(value).gt('0')),
    short_selling: z.literal(false),
    leverage: z.literal(false),
    fractional_orders: z.literal(false),
  }).strict(),
  data_policy: z.object({
    adjustment: z.literal('RAW_WITH_VERSIONED_CORPORATE_ACTIONS'),
    missing_data: z.literal('FAIL_CLOSED'),
    point_in_time_listings: z.literal(true),
    corporate_actions_required: z.literal(true),
  }).strict(),
}).strict().superRefine((strategy, context) => {
  const nodeIds = new Set<string>();
  let depth = 0;
  function visit(node: ConditionalNode, level: number) {
    depth = Math.max(depth, level);
    if (level > 12) context.addIssue({ code: 'custom', path: ['root'], message: 'Conditional allocation is limited to 12 levels.' });
    if (nodeIds.has(node.id)) { context.addIssue({ code: 'custom', path: ['root'], message: `Duplicate node ID: ${node.id}` }); return; }
    nodeIds.add(node.id);
    if (node.type === 'allocation') {
      const ids = new Set<string>();
      let total = Decimal.zero();
      for (const [index, asset] of node.assets.entries()) {
        if (ids.has(asset.listing_id)) context.addIssue({ code: 'custom', path: ['root'], message: `Duplicate listing ${asset.listing_id} in allocation ${node.id}.` });
        ids.add(asset.listing_id);
        total = total.add(asset.target_weight);
      }
      if (total.add(strategy.rebalance.cash_reserve_weight).cmp('1') !== 0) context.addIssue({ code: 'custom', path: ['root'], message: `Allocation ${node.id} plus cash reserve must equal exactly 1.` });
    } else {
      visit(node.then, level + 1);
      visit(node.else, level + 1);
    }
  }
  visit(strategy.root, 0);
  if (depth > 12) context.addIssue({ code: 'custom', path: ['root'], message: 'Conditional allocation nesting exceeds the supported limit.' });
});
export type ConditionalPortfolioStrategy = z.infer<typeof conditionalPortfolioStrategySchema>;

export function conditionalPortfolioStrategyHash(strategy: ConditionalPortfolioStrategy): string {
  return sha256Evidence(conditionalPortfolioStrategySchema.parse(strategy));
}

export function conditionalListingIds(root: ConditionalNode): Set<string> {
  if (root.type === 'allocation') return new Set(root.assets.map(asset => asset.listing_id));
  const condIds = 'listing_id' in root.condition ? [root.condition.listing_id] : [];
  return new Set([...condIds, ...conditionalListingIds(root.then), ...conditionalListingIds(root.else)]);
}

export function resolveConditionalTargets(root: ConditionalNode, predicate: (condition: ConditionalComparison) => boolean): { assets: IndiaPortfolioAsset[]; path: string[]; comparisons: Array<{ nodeId: string; condition: ConditionalComparison; result: boolean }> } {
  const comparisons: Array<{ nodeId: string; condition: ConditionalComparison; result: boolean }> = [];
  const path: string[] = [];
  let current = root;
  while (current.type === 'if') {
    const result = predicate(current.condition);
    comparisons.push({ nodeId: current.id, condition: current.condition, result });
    const branch = result ? 'then' : 'else';
    path.push(`${current.id}:${branch}`);
    current = current[branch];
  }
  path.push(current.id);
  return { assets: current.assets, path, comparisons };
}
