import { clone, indicatorDefaults, resolvedStrategy, type CanvasNode } from './model';
import { conditionalRootOf, conditionalView, portfolioPolicy } from './conditional-tree';

export type StrategyMutator = (updater: (draft: any) => void) => void;

export function createStrategyMutator(strategy: any, onChange: (strategy: any) => void): StrategyMutator {
  return (updater) => {
    const next = clone(resolvedStrategy(strategy));
    updater(next);
    onChange(next);
  };
}

export function changeCondition(mutate: StrategyMutator, node: CanvasNode, conditionIndex: number, patch: any): void {
  mutate(draft => {
    const condition = draft[node.path!][node.index!].conditions[conditionIndex];
    if (patch.indicator && patch.indicator !== condition.indicator) {
      condition.params = { ...(indicatorDefaults[patch.indicator] || {}) };
      condition.field = patch.indicator === 'BOLLINGER' ? 'middle' : 'value';
    }
    Object.assign(condition, patch);
    if (patch.compare_to !== undefined && typeof patch.compare_to === 'object') {
      condition.compare_to = { indicator: patch.compare_to, params: { ...(indicatorDefaults[patch.compare_to] || {}) }, field: 'value' };
    }
  });
}

export function addCondition(mutate: StrategyMutator, path: 'entry_conditions' | 'exit_conditions' | 'regime_filters', blockIndex: number): void {
  mutate(draft => {
    draft[path] = draft[path] || [];
    if (!draft[path][blockIndex]) draft[path][blockIndex] = { logic: 'AND', conditions: [] };
    draft[path][blockIndex].conditions.push({ indicator: 'EMA', params: { period: 21 }, field: 'value', operator: 'GREATER_THAN', compare_to: { indicator: 'PRICE', params: {}, field: 'value' } });
  });
}

export function removeCondition(mutate: StrategyMutator, node: CanvasNode, conditionIndex: number): void {
  mutate(draft => {
    const block = draft[node.path!]?.[node.index!];
    if (!block) return;
    block.conditions.splice(conditionIndex, 1);
    if (block.conditions.length === 0) draft[node.path!].splice(node.index!, 1);
  });
}

export function addConditionGroup(mutate: StrategyMutator, path: 'entry_conditions' | 'exit_conditions' | 'regime_filters'): void {
  mutate(draft => {
    draft[path] = draft[path] || [];
    draft[path].push({ logic: 'AND', conditions: [{ indicator: 'EMA', params: { period: 21 }, field: 'value', operator: 'GREATER_THAN', compare_to: { indicator: 'PRICE', params: {}, field: 'value' } }] });
  });
}

export function moveItem(mutate: StrategyMutator, path: string, from: number, to: number, nested?: 'conditions'): void {
  if (to < 0) return;
  mutate(draft => {
    let list = draft[path];
    if (nested && path === 'execution_legs') list = draft.execution_legs || draft.legs || [];
    if (!Array.isArray(list) || to >= list.length) return;
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
    if (path === 'execution_legs') {
      list.forEach((leg: any, index: number) => { leg.leg_id = `L${index + 1}`; });
      draft.execution_legs = list;
      draft.legs = list;
    }
  });
}

export function duplicateCondition(mutate: StrategyMutator, node: CanvasNode, conditionIndex: number): void {
  mutate(draft => {
    const conditions = draft[node.path!][node.index!].conditions;
    conditions.splice(conditionIndex + 1, 0, clone(conditions[conditionIndex]));
  });
}

export function createExecutionLeg(index: number, instrumentType: 'EQUITY' | 'CE' | 'PE' = 'EQUITY'): any {
  return {
    leg_id: `L${index + 1}`,
    instrument_type: instrumentType,
    action: instrumentType === 'EQUITY' ? 'BUY' : 'SELL',
    ...(instrumentType === 'EQUITY' ? {} : { strike_selection: { mode: 'ATM', offset_points: 0 }, expiry_preference: 'CURRENT_WEEKLY' }),
    lot_multiplier: 1,
    order_type: 'MARKET',
    margin_sequence_priority: instrumentType === 'EQUITY' ? 1 : 2,
  };
}

export function addExecutionLeg(mutate: StrategyMutator, instrumentType: 'EQUITY' | 'CE' | 'PE'): void {
  mutate(draft => {
    const legs = draft.execution_legs || draft.legs || [];
    legs.push(createExecutionLeg(legs.length, instrumentType));
    draft.execution_legs = legs;
    draft.legs = legs;
  });
}

export function removeExecutionLeg(mutate: StrategyMutator, index: number): void {
  mutate(draft => {
    const legs = draft.execution_legs || draft.legs || [];
    legs.splice(index, 1);
    legs.forEach((leg: any, legIndex: number) => { leg.leg_id = `L${legIndex + 1}`; });
    draft.execution_legs = legs;
    draft.legs = legs;
  });
}

export function duplicateExecutionLeg(mutate: StrategyMutator, index: number): void {
  mutate(draft => {
    const legs = draft.execution_legs || draft.legs || [];
    const copy = clone(legs[index]);
    legs.splice(index + 1, 0, copy);
    legs.forEach((leg: any, legIndex: number) => { leg.leg_id = `L${legIndex + 1}`; });
    draft.execution_legs = legs;
    draft.legs = legs;
  });
}

export function portfolioWeightTotal(strategy: any): number {
  return (resolvedStrategy(strategy).portfolio_assets || []).reduce((total: number, asset: any) => total + (Number(asset.weightPct) || 0), 0);
}

export function portfolioCashReserve(strategy: any): number {
  return Number(portfolioPolicy(resolvedStrategy(strategy))?.cash_reserve_weight || 0) * 100;
}

export function isPortfolioBalanced(strategy: any): boolean {
  const source = resolvedStrategy(strategy);
  if (conditionalRootOf(source)) {
    try {
      for (const row of conditionalView(conditionalRootOf(source)!)) {
        if (row.node.type !== 'allocation') continue;
        if (row.node.assets.length === 0 || row.node.assets.length > 50) return false;
        const ids = new Set<string>();
        for (const asset of row.node.assets) {
          if (asset.listing_id && ids.has(asset.listing_id)) return false;
          if (asset.listing_id) ids.add(asset.listing_id);
          if (!Number.isFinite(Number(asset.target_weight)) || Number(asset.target_weight) <= 0 || Number(asset.target_weight) > 1) return false;
        }
        const total = row.node.assets.reduce((sum, asset) => sum + Number(asset.target_weight), 0);
        if (Math.abs(total + Number(portfolioPolicy(source)?.cash_reserve_weight || 0) - 1) > 0.000001) return false;
      }
      return true;
    } catch { return false; }
  }
  const assets = source.portfolio_assets || [];
  if (!Array.isArray(assets) || assets.length === 0 || assets.length > 50) return false;
  const listings = new Set<string>();
  for (const asset of assets) {
    const weight = Number(asset?.weightPct);
    const symbol = String(asset?.sym || asset?.symbol || '').trim().toUpperCase();
    const identity = String(asset?.listing_id || symbol);
    if (!identity || listings.has(identity) || !Number.isFinite(weight) || weight <= 0 || weight > 100) return false;
    listings.add(identity);
  }
  return Math.abs(portfolioWeightTotal(source) + portfolioCashReserve(source) - 100) < 0.000001;
}

export function equalizePortfolio(mutate: StrategyMutator): void {
  mutate(draft => {
    const assets = draft.portfolio_assets || [];
    const count = assets.length;
    if (!count) return;
    const reserve = Number(draft.rebalance_policy?.cash_reserve_weight || 0) * 100;
    const base = Math.floor((100 - reserve) / count);
    assets.forEach((asset: any, index: number) => {
      asset.weightPct = index === count - 1 ? Math.round((100 - reserve - base * (count - 1)) * 100) / 100 : base;
    });
  });
}

export function normalizePortfolio(mutate: StrategyMutator): void {
  mutate(draft => {
    const assets = draft.portfolio_assets || [];
    const reserve = Number(draft.rebalance_policy?.cash_reserve_weight || 0) * 100;
    const target = 100 - reserve;
    const total = assets.reduce((sum: number, asset: any) => sum + (Number(asset.weightPct) || 0), 0);
    if (!assets.length) return;
    if (total <= 0) {
      const base = Math.floor(target / assets.length);
      assets.forEach((asset: any, index: number) => { asset.weightPct = index === assets.length - 1 ? target - base * (assets.length - 1) : base; });
      return;
    }
    let allocated = 0;
    assets.forEach((asset: any, index: number) => {
      if (index === assets.length - 1) {
        asset.weightPct = Math.max(0, Math.round((target - allocated) * 100) / 100);
      } else {
        asset.weightPct = Math.round(((Number(asset.weightPct) || 0) / total) * target * 100) / 100;
        allocated += asset.weightPct;
      }
    });
  });
}

export function duplicatePortfolioAsset(mutate: StrategyMutator, index: number): void {
  mutate(draft => {
    const source = draft.portfolio_assets?.[index];
    if (!source) return;
    draft.portfolio_assets.splice(index + 1, 0, { ...clone(source), sym: `${source.sym || source.symbol}_COPY`, listing_id: undefined, weightPct: 0 });
  });
}

export function removePortfolioAsset(mutate: StrategyMutator, index: number): void {
  mutate(draft => { draft.portfolio_assets?.splice(index, 1); });
}
