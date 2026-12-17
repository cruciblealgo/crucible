import { z } from 'zod';
import { sha256Evidence, uuidSchema } from './contracts';
import { Decimal, decimalSchema } from './decimal';
import { INDIA_CONDITIONAL_PORTFOLIO_IR_VERSION, conditionalPortfolioStrategySchema } from './conditional-portfolio-strategy';

export const INDIA_PORTFOLIO_IR_VERSION = 'CRUCIBLE_PORTFOLIO_CASH_IR_V1';

const weight = decimalSchema.refine(value => new Decimal(value).gt('0') && new Decimal(value).lte('1'), 'Target weight must be greater than zero and at most one');
const fraction = decimalSchema.refine(value => new Decimal(value).gte('0') && new Decimal(value).lt('1'), 'Expected a decimal fraction in [0, 1)');

export const indiaPortfolioAssetSchema = z.object({
  listing_id: uuidSchema,
  target_weight: weight,
}).strict();
export type IndiaPortfolioAsset = z.infer<typeof indiaPortfolioAssetSchema>;

export const indiaPortfolioStrategySchema = z.object({
  schema_version: z.literal(INDIA_PORTFOLIO_IR_VERSION),
  portfolio_id: uuidSchema,
  strategy_id: uuidSchema,
  strategy_revision: z.number().int().positive(),
  base_currency: z.literal('INR'),
  assets: z.array(indiaPortfolioAssetSchema).min(1).max(50),
  rebalance: z.object({
    cadence: z.enum(['MONTHLY', 'QUARTERLY', 'ANNUAL']),
    drift_tolerance_weight: fraction,
    minimum_trade_value: decimalSchema.refine(value => new Decimal(value).gte('0')),
    cash_reserve_weight: fraction,
  }).strict(),
  execution: z.object({
    evidence: z.literal('DAILY_RAW_OHLC'),
    fill_policy: z.literal('NEXT_SESSION_CONSERVATIVE_LIMIT'),
    limit_buffer_weight: decimalSchema.refine(value => new Decimal(value).gte('0') && new Decimal(value).lte('0.2'), 'Limit buffer must be between 0 and 0.2'),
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
  const ids = new Set<string>();
  let total = Decimal.zero();
  for (const [index, asset] of strategy.assets.entries()) {
    if (ids.has(asset.listing_id)) context.addIssue({ code: 'custom', path: ['assets', index, 'listing_id'], message: 'Portfolio listing IDs must be unique.' });
    ids.add(asset.listing_id);
    total = total.add(asset.target_weight);
  }
  const totalWithReserve = total.add(strategy.rebalance.cash_reserve_weight);
  if (totalWithReserve.cmp('1') !== 0) context.addIssue({ code: 'custom', path: ['assets'], message: `Target weights plus cash reserve must equal exactly 1; received ${totalWithReserve.toString()}.` });
});
export type IndiaPortfolioStrategy = z.infer<typeof indiaPortfolioStrategySchema>;

export function portfolioStrategyHash(strategy: IndiaPortfolioStrategy): string {
  return sha256Evidence(indiaPortfolioStrategySchema.parse(strategy));
}

export interface LegacyPortfolioAsset {
  target_weight?: unknown;
  sym?: unknown;
  symbol?: unknown;
  weightPct?: unknown;
  weight?: unknown;
  listing_id?: unknown;
}

/** Converts only explicit fixed-allocation strategy fields. Symbols remain
 * aliases until the server resolves them through its canonical release. */
export function indiaPortfolioFromLegacy(value: unknown, identity: { strategy_id: string; strategy_revision: number; portfolio_id?: string }) {
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {};
  const input = raw.portfolio_ir && typeof raw.portfolio_ir === 'object' ? raw.portfolio_ir : raw;
  if (input.conditional_root) {
    const driftPct = Number(input.drift_tolerance_pct ?? (input.rebalance?.drift_tolerance_weight ? Number(input.rebalance.drift_tolerance_weight) * 100 : 5));
    if (!Number.isFinite(driftPct) || driftPct < 0 || driftPct >= 100) throw new Error('DRIFT_TOLERANCE_INVALID');
    const cadence = String(input.rebalance_cadence || input.rebalance?.cadence || 'MONTHLY').toUpperCase();
    if (!['MONTHLY', 'QUARTERLY', 'ANNUAL'].includes(cadence)) throw new Error(`SEMANTICS_UNSUPPORTED: ${cadence} rebalancing requires explicit calendar semantics.`);
    const conditional = conditionalPortfolioStrategySchema.parse({
      schema_version: INDIA_CONDITIONAL_PORTFOLIO_IR_VERSION,
      portfolio_id: identity.portfolio_id || crypto.randomUUID(),
      strategy_id: identity.strategy_id,
      strategy_revision: identity.strategy_revision,
      base_currency: 'INR',
      root: input.conditional_root,
      rebalance: {
        cadence,
        drift_tolerance_weight: input.rebalance?.drift_tolerance_weight ?? (driftPct / 100).toString(),
        minimum_trade_value: String(input.rebalance?.minimum_trade_value ?? input.rebalance_policy?.minimum_trade_value ?? input.minimum_trade_value ?? '100'),
        cash_reserve_weight: input.rebalance?.cash_reserve_weight ?? input.rebalance_policy?.cash_reserve_weight ?? '0',
      },
      execution: input.execution || {
        evidence: 'DAILY_RAW_OHLC', fill_policy: 'NEXT_SESSION_CONSERVATIVE_LIMIT',
        limit_buffer_weight: String(input.limit_buffer_weight ?? '0.01'), max_participation_weight: String(input.max_participation_weight ?? '0.05'),
        max_order_notional: input.max_order_notional === undefined ? null : String(input.max_order_notional), short_selling: false, leverage: false, fractional_orders: false,
      },
      data_policy: input.data_policy || { adjustment: 'RAW_WITH_VERSIONED_CORPORATE_ACTIONS', missing_data: 'FAIL_CLOSED', point_in_time_listings: true, corporate_actions_required: true },
    });
    return conditional;
  }
  if ((input as any).schema_version === INDIA_PORTFOLIO_IR_VERSION) return indiaPortfolioStrategySchema.parse(input);
  if ((input as any).schema_version === INDIA_CONDITIONAL_PORTFOLIO_IR_VERSION) {
    const conditional = conditionalPortfolioStrategySchema.parse(input);
    if (conditional.strategy_id !== identity.strategy_id || conditional.strategy_revision !== identity.strategy_revision || conditional.portfolio_id !== identity.portfolio_id) throw new Error('STRATEGY_REVISION_MISMATCH: conditional portfolio identity differs from the owned revision.');
    return conditional;
  }
  if (input.trend_shield_enabled === true || input.macro_trigger !== undefined && input.macro_trigger !== null && input.macro_trigger !== false) throw new Error('SEMANTICS_UNSUPPORTED: trend shields and macro triggers require a separately implemented conditional IR.');
  if (!Array.isArray(input.portfolio_assets) || input.portfolio_assets.length === 0) throw new Error('PORTFOLIO_ASSETS_REQUIRED: fixed target assets are required; no default portfolio is inferred.');
  const assets = input.portfolio_assets.map((asset: LegacyPortfolioAsset, index: number) => {
    if (!asset || typeof asset !== 'object') throw new Error(`PORTFOLIO_ASSET_INVALID: ${index}`);
    const listingId = String(asset.listing_id || '');
    if (!/^[0-9a-f-]{36}$/i.test(listingId)) throw new Error(`LISTING_ID_REQUIRED: ${String(asset.sym || asset.symbol || index)} must resolve to a canonical listing_id on the server; symbol-only allocation is not executable.`);
    const weightPct = Number(asset.weightPct ?? (Number(asset.weight) <= 1 ? Number(asset.weight) * 100 : asset.weight));
    if (!Number.isFinite(weightPct) || weightPct <= 0 || weightPct > 100) throw new Error(`PORTFOLIO_WEIGHT_INVALID: ${listingId}`);
    const normalized = (weightPct / 100).toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
    return { listing_id: listingId, target_weight: normalized };
  });
  const driftPct = Number(input.drift_tolerance_pct ?? 5);
  if (!Number.isFinite(driftPct) || driftPct < 0 || driftPct >= 100) throw new Error('DRIFT_TOLERANCE_INVALID');
  const cadence = String(input.rebalance_cadence || 'MONTHLY').toUpperCase();
  if (!['MONTHLY', 'QUARTERLY', 'ANNUAL'].includes(cadence)) throw new Error(`SEMANTICS_UNSUPPORTED: ${cadence} rebalancing requires explicit calendar semantics.`);
  const reserve = input.cash_reserve_weight !== undefined ? String(input.cash_reserve_weight) : '0';
  return indiaPortfolioStrategySchema.parse({
    schema_version: INDIA_PORTFOLIO_IR_VERSION,
    portfolio_id: identity.portfolio_id || crypto.randomUUID(),
    strategy_id: identity.strategy_id,
    strategy_revision: identity.strategy_revision,
    base_currency: 'INR',
    assets,
    rebalance: {
      cadence,
      drift_tolerance_weight: (driftPct / 100).toString(),
      minimum_trade_value: String(input.rebalance_policy?.minimum_trade_value ?? input.minimum_trade_value ?? '100'),
      cash_reserve_weight: input.rebalance_policy?.cash_reserve_weight ?? reserve,
    },
    execution: {
      evidence: 'DAILY_RAW_OHLC',
      fill_policy: 'NEXT_SESSION_CONSERVATIVE_LIMIT',
      limit_buffer_weight: String(input.limit_buffer_weight ?? '0.01'),
      max_participation_weight: String(input.max_participation_weight ?? '0.05'),
      max_order_notional: input.max_order_notional === undefined ? null : String(input.max_order_notional),
      short_selling: false,
      leverage: false,
      fractional_orders: false,
    },
    data_policy: { adjustment: 'RAW_WITH_VERSIONED_CORPORATE_ACTIONS', missing_data: 'FAIL_CLOSED', point_in_time_listings: true, corporate_actions_required: true },
  });
}

export interface PortfolioReleaseAlias {
  listing_id: string;
  exchange: 'NSE' | 'BSE';
  tradingsymbol: string;
  asset_type: 'CASH_EQUITY' | 'CASH_ETF';
}

function resolveListingAlias(asset: LegacyPortfolioAsset, mapped: Map<string, string>, unqualified: Map<string, string | null>): LegacyPortfolioAsset {
  const candidate = String(asset.listing_id || '').trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidate)) {
    if (!mapped.has(`@id:${candidate}`)) throw new Error(`INSTRUMENT_NOT_IN_RELEASE: ${candidate}`);
    return { ...asset, listing_id: candidate };
  }
  const ticker = String(asset.sym || asset.symbol || candidate).trim().toUpperCase();
  const symbol = ticker.replace(/\.(NS|BO)$/i, '');
  const exchange = ticker.endsWith('.BO') ? 'BSE' : 'NSE';
  const listingId = mapped.get(`${exchange}:${symbol}`) || (!/\.(NS|BO)$/i.test(ticker) ? unqualified.get(symbol) : undefined);
  if (!listingId) throw new Error(`INSTRUMENT_NOT_IN_RELEASE: ${exchange}:${symbol}`);
  return { ...asset, listing_id: listingId };
}

export function resolveLegacyPortfolioAliases(value: unknown, aliases: PortfolioReleaseAlias[]): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const raw = value as Record<string, any>;
  const mapped = new Map<string, string>();
  const unqualified = new Map<string, string | null>();
  for (const alias of aliases) {
    const symbol = alias.tradingsymbol.toUpperCase();
    mapped.set(`${alias.exchange}:${symbol}`, alias.listing_id);
    mapped.set(`@id:${alias.listing_id}`, alias.listing_id);
    unqualified.set(symbol, unqualified.has(symbol) ? null : alias.listing_id);
  }
  const root = raw.conditional_root || raw.root;
  if (root && typeof root === 'object') {
    function resolveNode(node: any): any {
      if (node.type === 'allocation') return { type: 'allocation', id: node.id, assets: (node.assets || []).map((asset: LegacyPortfolioAsset) => {
        const resolved = resolveListingAlias(asset, mapped, unqualified);
        return { listing_id: resolved.listing_id, target_weight: String(asset.target_weight || '0') };
      }) };
      if (node.type === 'if') {
        const { symbol: _conditionSymbol, ...condition } = node.condition || {};
        const { symbol: nodeSymbol, ...rest } = node;
        const resolved = resolveListingAlias(
          { listing_id: condition.listing_id, sym: nodeSymbol || _conditionSymbol },
          mapped,
          unqualified
        );

        if (condition.type === 'quarterly_financial_metric') {
          return {
            type: 'if',
            id: rest.id,
            condition: {
              type: 'quarterly_financial_metric',
              metric: condition.metric,
              operator: condition.operator,
              threshold: condition.threshold,
              listing_id: resolved.listing_id,
            },
            then: resolveNode(node.then),
            else: resolveNode(node.else),
          };
        }

        return {
          type: 'if',
          id: rest.id,
          condition: {
            type: 'price_vs_sma',
            lookback_sessions: Number(condition.lookback_sessions),
            operator: condition.operator,
            listing_id: resolved.listing_id,
          },
          then: resolveNode(node.then),
          else: resolveNode(node.else),
        };
      }
      return node;
    }
    return { ...raw, ...(raw.conditional_root ? { conditional_root: resolveNode(root) } : { root: resolveNode(root) }) };
  }
  if (!Array.isArray(raw.portfolio_assets)) return value;
  return {
    ...raw,
    portfolio_assets: raw.portfolio_assets.map((asset: LegacyPortfolioAsset) => resolveListingAlias(asset, mapped, unqualified)),
  };
}
