import type { ConditionalNode } from '@/lib/universe/conditional-portfolio-strategy';
import { clone } from './model';

export function conditionalRootOf(strategy: any): ConditionalNode | undefined {
  return strategy?.conditional_root || (strategy?.schema_version === 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1' ? strategy.root : undefined);
}

export function withConditionalRoot(draft: any, root: ConditionalNode): any {
  if (draft.schema_version === 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1' && !draft.conditional_root) draft.root = root;
  else draft.conditional_root = root;
  return draft;
}

export function portfolioPolicy(strategy: any) {
  const canonical = strategy?.schema_version === 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1' || strategy?.schema_version === 'CRUCIBLE_PORTFOLIO_CASH_IR_V1';
  return canonical ? strategy.rebalance : strategy.rebalance_policy;
}

export function setPortfolioPolicy(draft: any, patch: Record<string, unknown>) {
  const canonical = draft.schema_version === 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1' || draft.schema_version === 'CRUCIBLE_PORTFOLIO_CASH_IR_V1';
  if (canonical) draft.rebalance = { ...(draft.rebalance || {}), ...patch };
  else draft.rebalance_policy = { ...(draft.rebalance_policy || {}), ...patch };
}

export interface ConditionalViewNode {
  id: string;
  parentId: string | null;
  branch: 'then' | 'else' | null;
  node: ConditionalNode;
}

export function conditionalView(root: ConditionalNode): ConditionalViewNode[] {
  const rows: ConditionalViewNode[] = [];
  function visit(node: ConditionalNode, parentId: string | null, branch: 'then' | 'else' | null) {
    rows.push({ id: node.id, parentId, branch, node });
    if (node.type === 'if') {
      visit(node.then, node.id, 'then');
      visit(node.else, node.id, 'else');
    }
  }
  visit(root, null, null);
  return rows;
}

export function conditionalLabel(node: ConditionalNode): string {
  if (node.type === 'allocation') return `Weight · ${node.assets.length} ${node.assets.length === 1 ? 'asset' : 'assets'}`;
  if (node.condition.type === 'quarterly_financial_metric') {
    const metricLabels: Record<string, string> = {
      YOY_NET_PROFIT_GROWTH_PCT: 'PAT YoY',
      YOY_REVENUE_GROWTH_PCT: 'Sales YoY',
      OPERATING_MARGIN_PCT: 'EBITDA Margin',
      QUARTERLY_EPS_GROWTH_PCT: 'EPS Growth',
      DEBT_TO_EQUITY_RATIO: 'Debt/Equity',
    };
    const label = metricLabels[node.condition.metric] || node.condition.metric;
    const op = node.condition.operator === 'GTE' ? '≥' : '≤';
    const isPct = node.condition.metric.endsWith('_PCT');
    return `IF ${label} ${op} ${node.condition.threshold}${isPct ? '%' : ''}`;
  }
  if (node.condition.type === 'macro_indicator') {
    const op = node.condition.operator === 'GTE' ? '≥' : '≤';
    return `IF ${node.condition.series_id} (${node.condition.transform}) ${op} ${node.condition.threshold}`;
  }
  const op = node.condition.operator === 'GTE' ? '≥' : '≤';
  return `IF price ${op} ${node.condition.lookback_sessions}-session SMA`;
}

export function findConditional(root: ConditionalNode, id: string): ConditionalNode | null {
  if (root.id === id) return root;
  if (root.type === 'if') return findConditional(root.then, id) || findConditional(root.else, id);
  return null;
}

export function updateConditionalNode(root: ConditionalNode, id: string, updater: (node: ConditionalNode) => void): ConditionalNode {
  const next = clone(root) as ConditionalNode;
  function visit(node: ConditionalNode): boolean {
    if (node.id === id) { updater(node); return true; }
    if (node.type === 'if') return visit(node.then) || visit(node.else);
    return false;
  }
  if (!visit(next)) throw new Error(`Conditional node not found: ${id}`);
  return next;
}

export function removeConditionalNode(root: ConditionalNode, id: string): ConditionalNode {
  if (root.id === id) throw new Error('The strategy root cannot be deleted.');
  if (!findConditional(root, id)) throw new Error(`Conditional node not found: ${id}`);
  function remove(node: ConditionalNode): ConditionalNode {
    if (node.type === 'allocation') return node;
    if (node.then.id === id) return remove(node.else);
    if (node.else.id === id) return remove(node.then);
    return { ...node, then: remove(node.then), else: remove(node.else) };
  }
  return remove(root);
}

export function duplicateConditionalNode(root: ConditionalNode, id: string): ConditionalNode {
  function uniqueId(base: string, used: Set<string>): string {
    let index = 1;
    let candidate = `${base}-copy-${index}`;
    while (used.has(candidate)) candidate = `${base}-copy-${++index}`;
    used.add(candidate);
    return candidate;
  }
  if (root.id === id || !findConditional(root, id)) throw new Error('Select a node inside another IF branch to duplicate it.');
  const candidate = findConditional(root, id)!;
  if (candidate.type !== 'if') throw new Error('Only nested IF branches can be duplicated.');
  const target: Extract<ConditionalNode, { type: 'if' }> = candidate;
  const used = new Set(conditionalView(root).map(row => row.id));
  function duplicate(node: ConditionalNode): ConditionalNode {
    if (node.type === 'allocation') return { ...node, id: uniqueId(node.id, used), assets: node.assets.map(asset => ({ ...asset })) };
    return { ...node, id: uniqueId(node.id, used), condition: { ...node.condition }, then: duplicate(node.then), else: duplicate(node.else) };
  }
  function insertDuplicate(node: ConditionalNode): ConditionalNode {
    if (node.type === 'allocation') return node;
    const copy = duplicate(target);
    const replacement: ConditionalNode = { type: 'if', id: uniqueId(target.id, used), condition: { ...target.condition }, then: target, else: copy };
    if (node.then.id === id) return { ...node, then: replacement };
    if (node.else.id === id) return { ...node, else: replacement };
    return { ...node, then: insertDuplicate(node.then), else: insertDuplicate(node.else) };
  }
  return insertDuplicate(root);
}

export function conditionalAssets(node: ConditionalNode): Array<{ listing_id: string; target_weight: string }> {
  return node.type === 'allocation' ? node.assets : [];
}

export function insertConditionalIf(root: ConditionalNode, allocationId: string, condition: { type: 'price_vs_sma'; listing_id: string; lookback_sessions: number; operator: 'GTE' | 'LTE' }): ConditionalNode {
  const used = new Set(conditionalView(root).map(row => row.id));
  function unique(base: string) { let index = 1; let id = `${base}-${index}`; while (used.has(id)) id = `${base}-${++index}`; used.add(id); return id; }
  function transform(node: ConditionalNode): ConditionalNode {
    if (node.id === allocationId) {
      if (node.type !== 'allocation') throw new Error('Nested conditions can only replace an allocation branch.');
      return { type: 'if', id: unique('condition'), condition, then: node, else: { ...clone(node), id: unique('allocation-fallback') } };
    }
    if (node.type === 'if') return { ...node, then: transform(node.then), else: transform(node.else) };
    return node;
  }
  return transform(root);
}

export function addConditionalAsset(root: ConditionalNode, allocationId: string, asset: { listing_id: string; target_weight: string; symbol?: string }): ConditionalNode {
  return updateConditionalNode(root, allocationId, node => {
    if (node.type !== 'allocation') throw new Error('Assets can only be added to a terminal allocation.');
    if (node.assets.some(existing => existing.listing_id === asset.listing_id) && asset.listing_id) throw new Error('This listing is already in the allocation.');
    node.assets.push(asset);
  });
}

export function removeConditionalAsset(root: ConditionalNode, allocationId: string, index: number): ConditionalNode {
  return updateConditionalNode(root, allocationId, node => {
    if (node.type !== 'allocation') return;
    node.assets.splice(index, 1);
  });
}

export function updateConditionalAsset(root: ConditionalNode, allocationId: string, index: number, patch: Record<string, any>): ConditionalNode {
  return updateConditionalNode(root, allocationId, node => {
    if (node.type !== 'allocation' || !node.assets[index]) return;
    node.assets[index] = { ...node.assets[index], ...patch };
  });
}

export function createConditionalTree(listingA: string, listingB?: string): ConditionalNode {
  return {
    type: 'if', id: 'condition-1',
    condition: { type: 'price_vs_sma', listing_id: listingA, lookback_sessions: 30, operator: 'GTE' },
    then: { type: 'allocation', id: 'allocation-then', assets: [{ listing_id: listingA, target_weight: '0.7' }, ...(listingB ? [{ listing_id: listingB, target_weight: '0.3' }] : [])] },
    else: { type: 'allocation', id: 'allocation-else', assets: [{ listing_id: listingB || listingA, target_weight: '1' }] },
  };
}
