import { createHash } from 'node:crypto';
import type { StrategyIR } from './contract';
import { canonicalizeJson, canonicalJson } from './canonical-json';

export const EXECUTION_CONTRACT_VERSION = '1.2.0';
export const SCALAR_ENGINE = 'CRUCIBLE_SCALAR_V1' as const;
export const US_LEAN_ENGINE = 'US_LEAN_RESEARCH' as const;
export const US_ALPACA_PAPER_ENGINE = 'US_ALPACA_PAPER' as const;
export type ExecutionEngine = typeof SCALAR_ENGINE | typeof US_LEAN_ENGINE | typeof US_ALPACA_PAPER_ENGINE;

export interface ExecutionManifest {
  contract_version: typeof EXECUTION_CONTRACT_VERSION;
  engine: ExecutionEngine;
  ir_hash: string;
  strategy_ir: Record<string, unknown>;
}

function stripNullProperties(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripNullProperties);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === null || v === undefined) continue;
      out[k] = stripNullProperties(v);
    }
    return out;
  }
  return value;
}

/** Execution identity preserves every validated IR field. Unsupported fields
 * are rejected by preflight, never deleted to make a strategy executable. */
export function canonicalExecutionIR(strategyIR: StrategyIR): Record<string, unknown> {
  const ir = canonicalizeJson(strategyIR) as Record<string, any>;
  delete ir.legacy_blueprint;
  return stripNullProperties(ir) as Record<string, unknown>;
}

export function executionManifest(strategyIR: StrategyIR, engine: ExecutionEngine = SCALAR_ENGINE): ExecutionManifest {
  const strategy = canonicalExecutionIR(strategyIR);
  const serialized = canonicalJson(strategy);
  return {
    contract_version: EXECUTION_CONTRACT_VERSION,
    engine,
    ir_hash: `sha256:${createHash('sha256').update(serialized, 'utf8').digest('hex')}`,
    strategy_ir: strategy,
  };
}
