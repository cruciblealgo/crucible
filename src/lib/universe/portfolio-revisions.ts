import { createServiceClient } from '@/lib/supabase/service';
import { INDIA_PORTFOLIO_IR_VERSION, indiaPortfolioStrategySchema, portfolioStrategyHash, type IndiaPortfolioStrategy } from './portfolio-strategy';
import { anyPortfolioStrategyHash } from './portfolio-identity';
import { conditionalPortfolioStrategyHash, conditionalPortfolioStrategySchema, type ConditionalPortfolioStrategy } from './conditional-portfolio-strategy';

export type AnyIndiaPortfolioStrategy = IndiaPortfolioStrategy | ConditionalPortfolioStrategy;

export interface IndiaPortfolioRevision {
  strategy_id: string;
  revision: number;
  portfolio_id: string;
  canonical_ir: AnyIndiaPortfolioStrategy;
  ir_hash: string;
}

/** Portfolio revisions use a separate canonical contract. Scalar revision
 * storage must not be asked to certify multi-asset semantics. */
export async function saveIndiaPortfolioRevision(userId: string, strategy: AnyIndiaPortfolioStrategy, parentRevision: number | null): Promise<IndiaPortfolioRevision> {
  const expected = parentRevision === null ? 1 : parentRevision + 1;
  if (strategy.strategy_revision !== expected) throw new Error('PORTFOLIO_REVISION_SEQUENCE_INVALID');
  if (parentRevision !== null) {
    const parent = await loadIndiaPortfolioRevision(userId, strategy.strategy_id, parentRevision);
    if (!parent) throw new Error('PORTFOLIO_REVISION_PARENT_INVALID');
    if (parent.portfolio_id !== strategy.portfolio_id) throw new Error('PORTFOLIO_REVISION_IDENTITY_INVALID');
  }
  const { data, error } = await createServiceClient().from('india_portfolio_revisions').insert({
    strategy_id: strategy.strategy_id, revision: expected, user_id: userId, portfolio_id: strategy.portfolio_id,
    canonical_ir: strategy, ir_hash: anyPortfolioStrategyHash(strategy),
  }).select('strategy_id,revision,portfolio_id,canonical_ir,ir_hash').single();
  if (error || !data) throw new Error(`PORTFOLIO_REVISION_SAVE_FAILED: ${error?.message || 'unknown error'}`);
  return { strategy_id: data.strategy_id, revision: data.revision, portfolio_id: data.portfolio_id, canonical_ir: strategy, ir_hash: data.ir_hash };
}
export async function loadIndiaPortfolioRevision(userId: string, strategyId: string, revision: number): Promise<IndiaPortfolioRevision | null> {
  const { data, error } = await createServiceClient().from('india_portfolio_revisions')
    .select('strategy_id,revision,portfolio_id,canonical_ir,ir_hash')
    .eq('user_id', userId).eq('strategy_id', strategyId).eq('revision', revision).maybeSingle();
  if (error) throw new Error('PORTFOLIO_REVISION_LOAD_FAILED');
  if (!data) return null;
  const strategy = data.canonical_ir?.schema_version === INDIA_PORTFOLIO_IR_VERSION ? indiaPortfolioStrategySchema.parse(data.canonical_ir) : conditionalPortfolioStrategySchema.parse(data.canonical_ir);
  const hash = anyPortfolioStrategyHash(strategy);
  if (strategy.strategy_id !== strategyId || strategy.strategy_revision !== revision || strategy.portfolio_id !== data.portfolio_id || hash !== data.ir_hash) throw new Error('PORTFOLIO_REVISION_INTEGRITY_FAILED');
  return { strategy_id: data.strategy_id, revision: data.revision, portfolio_id: data.portfolio_id, canonical_ir: strategy, ir_hash: data.ir_hash };
}
