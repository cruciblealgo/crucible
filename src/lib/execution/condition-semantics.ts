import type { z } from 'zod';
import type { StrategyMasterSchema } from '@/schemas/masterSchema';

type Strategy = z.infer<typeof StrategyMasterSchema>;
type Block = Strategy['entry_conditions'][number];
type Condition = Block['conditions'][number];
type Reference = Condition | Extract<Condition['compare_to'], { indicator: unknown }>;

export interface SemanticIssue { path: string; message: string }

const OPERATOR_PARAMS: Record<string, readonly string[]> = {
  GREATER_THAN: [], LESS_THAN: [], EQUALS: [], CROSSES_ABOVE: [], CROSSES_BELOW: [], PULLBACK_TOUCH: [],
  BETWEEN: ['min', 'max', 'low', 'high'], ABOVE_BY_PCT: ['pct'], BELOW_BY_PCT: ['pct'],
};
const PERIOD = { period: 'integer', fast: 'integer', slow: 'integer', signal: 'integer', multiplier: 'number', std_dev: 'number', ratio: 'number', level: 'number', lookback: 'integer', min: 'number', max: 'number', low: 'number', high: 'number', pct: 'number' } as const;
const OPERATOR_PARAM_KEYS = new Set(Object.values(OPERATOR_PARAMS).flat());
const PARAMS: Record<string, readonly string[]> = {
  PRICE: [], VWAP: [], RSI: ['period'], EMA: ['period'], SMA: ['period'], ATR: ['period'], ADX: ['period'], VOLUME: ['period'],
  SUPERTREND: ['period', 'multiplier'], MACD: ['fast', 'slow', 'signal'], BOLLINGER: ['period', 'std_dev'], FIBONACCI: ['ratio', 'level', 'lookback', 'period'],
};
const FIELDS: Record<string, readonly string[]> = {
  PRICE: ['value'], VWAP: ['value'], RSI: ['value'], EMA: ['value'], SMA: ['value'], ATR: ['value'], ADX: ['value'], VOLUME: ['value'],
  SUPERTREND: ['value'], MACD: ['value', 'signal', 'histogram'], BOLLINGER: ['upper', 'middle', 'lower'], FIBONACCI: ['value'],
};

function validateReference(reference: Reference, path: string, issues: SemanticIssue[]): void {
  const params = reference.params as Record<string, unknown>;
  const allowed = PARAMS[reference.indicator];
  if (!allowed) { issues.push({ path: `${path}/indicator`, message: `${reference.indicator} has incomplete scalar semantics.` }); return; }
  if (!FIELDS[reference.indicator].includes(reference.field)) issues.push({ path: `${path}/field`, message: `${reference.indicator}.${reference.field} is not an evaluated scalar field.` });
  for (const [key, value] of Object.entries(params)) {
    if (!allowed.includes(key) && !OPERATOR_PARAMS[(reference as Condition).operator].includes(key)) { issues.push({ path: `${path}/params/${key}`, message: 'This parameter is not consumed by the scalar evaluator.' }); continue; }
    const expected = OPERATOR_PARAM_KEYS.has(key) ? 'number' : PERIOD[key as keyof typeof PERIOD];
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || (expected === 'integer' && !Number.isInteger(value))) {
      issues.push({ path: `${path}/params/${key}`, message: `Expected a positive finite ${expected || 'number'}.` });
    }
  }
}

export function collectConditionSemanticIssues(path: string, blocks: Block[], issues: SemanticIssue[]): void {
  for (const [blockIndex, block] of blocks.entries()) for (const [conditionIndex, condition] of block.conditions.entries()) {
    const conditionPath = `${path}/${blockIndex}/conditions/${conditionIndex}`;
    validateReference(condition, conditionPath, issues);
    if (typeof condition.compare_to === 'object' && condition.compare_to !== null) validateReference(condition.compare_to, `${conditionPath}/compare_to`, issues);
    if (typeof condition.compare_to === 'string' && !['ORB_HIGH', 'ORB_LOW'].includes(condition.compare_to)) {
      const numeric = Number(condition.compare_to);
      if (!Number.isFinite(numeric) && !['RSI', 'EMA', 'SMA', 'VWAP', 'ADX', 'MACD', 'SUPERTREND', 'ATR', 'VOLUME', 'BOLLINGER', 'PRICE', 'FIBONACCI'].includes(condition.compare_to.toUpperCase()) && !/^\d+(?:\.\d+)?:\d+(?:\.\d+)?$/.test(condition.compare_to)) {
        issues.push({ path: `${conditionPath}/compare_to`, message: 'String comparisons must be numeric, a supported indicator, or an explicit numeric range.' });
      }
    }
    if (condition.operator === 'BETWEEN') {
      const params = condition.params as Record<string, unknown>;
      const hasBounds = ['min', 'low'].some(key => typeof params[key] === 'number') && ['max', 'high'].some(key => typeof params[key] === 'number');
      if (!hasBounds && !(typeof condition.compare_to === 'string' && /^\d+(?:\.\d+)?:\d+(?:\.\d+)?$/.test(condition.compare_to))) {
        issues.push({ path: `${conditionPath}/params`, message: 'BETWEEN requires explicit min/max bounds or a numeric low:high comparison; no implicit tolerance is allowed.' });
      }
    }
    if (condition.operator === 'ABOVE_BY_PCT' || condition.operator === 'BELOW_BY_PCT') {
      if (typeof condition.params.pct !== 'number' || !Number.isFinite(condition.params.pct) || condition.params.pct <= 0) {
        issues.push({ path: `${conditionPath}/params/pct`, message: 'This operator requires an explicit positive numeric pct parameter.' });
      }
    }
  }
}
