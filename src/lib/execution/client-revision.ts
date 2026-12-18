export interface CanonicalRevisionReference {
  strategy_id: string;
  strategy_revision: number;
  ir_hash: string;
}

import { StrategyMasterSchema } from '@/schemas/masterSchema';

const DISPLAY_FIELDS = new Set([
  'strategy_id', 'strategy_revision', 'ir_hash',
  'blueprint_support', 'blueprint_normalization_errors',
  'strategyName', 'strategy_name', 'symbol', 'asset', 'timeframeDisplay',
  'description', 'metrics', 'equityCurve', 'drawdownCurve', 'trades',
  'pythonCode', 'python_code', 'pinescriptCode', 'generatedCode', 'sourceCode',
  'entryRules', 'exitRules', 'riskManagement', 'isDeployed',
  'us_session_microstructure', 'in_session_microstructure',
]);

/**
 * Persistence uses only the canonical IR. Display/tearsheet/source fields and
 * legacy blueprint inspection envelopes are not executable revision content.
 */
export function canonicalRevisionIR(strategy: Record<string, any>): Record<string, any> {
  const candidate = strategy?.strategy_ir ?? strategy?.resolved_strategy ?? strategy;
  if (Array.isArray(candidate?.portfolio_assets) || candidate?.config_type === 'PORTFOLIO_REBALANCE' || candidate?.conditional_root || candidate?.schema_version === 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1') {
    return candidate;
  }
  const assetClass = String(candidate?.market?.asset_class || candidate?.asset_class || '').toUpperCase();
  if ((assetClass === 'OPTIONS' || assetClass === 'FUTURES') && candidate?.meta && candidate?.market && candidate?.timeframe) {
    return candidate;
  }
  const ir = { ...candidate };
  for (const field of DISPLAY_FIELDS) delete ir[field];
  if (!ir.meta || !ir.market || !ir.timeframe || !ir.risk_management) {
    throw new Error('A compiled StrategyMasterSchema IR is required before saving or deployment.');
  }
  return StrategyMasterSchema.parse(ir);
}

export function revisionFromSaveResponse(body: any): CanonicalRevisionReference {
  if (body?.success !== true || typeof body.strategy_id !== 'string' || !Number.isSafeInteger(Number(body.strategy_revision)) || Number(body.strategy_revision) < 1 || typeof body.ir_hash !== 'string') {
    throw new Error('The server did not confirm a canonical strategy revision.');
  }
  return { strategy_id: body.strategy_id, strategy_revision: Number(body.strategy_revision), ir_hash: body.ir_hash };
}

export function revisionExecutionFields(revision: CanonicalRevisionReference | null) {
  return revision ? { strategy_id: revision.strategy_id, strategy_revision: revision.strategy_revision } : {};
}

export function revisionParentFields(revision: CanonicalRevisionReference | null) {
  return revision ? { strategy_id: revision.strategy_id, parent_revision: revision.strategy_revision } : {};
}

export function canonicalBlueprintEnvelope(strategy: Record<string, any>, ir: Record<string, any>) {
  const candidate = strategy?.strategy_ir ?? strategy?.resolved_strategy ?? strategy;
  return candidate.blueprint_id ? {
    blueprint_id: candidate.blueprint_id,
    legacy_blueprint: candidate.legacy_blueprint,
    blueprint_normalization_errors: Array.isArray(strategy.blueprint_normalization_errors) ? strategy.blueprint_normalization_errors : [],
    blueprint_support: strategy.blueprint_support,
  } : {};
}
