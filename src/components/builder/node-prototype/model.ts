export type NodeKind = 'root' | 'weight' | 'condition' | 'asset' | 'else';
export type WeightMode = 'Equal' | 'Specified';
export type Indicator = 'EMA' | 'SMA' | 'RSI';
export type Comparison = 'greater than or equal to' | 'less than';

export interface PrototypeNode {
  id: string;
  parentId: string | null;
  kind: NodeKind;
  children: string[];
  expanded: boolean;
  title?: string;
  mode?: WeightMode;
  symbol?: string;
  name?: string;
  venue?: string;
  weight?: number;
  indicator?: Indicator;
  period?: number;
  operator?: Comparison;
}

export interface PrototypeTree {
  title: string;
  nodes: Record<string, PrototypeNode>;
}

export interface PrototypeHistory {
  past: PrototypeTree[];
  present: PrototypeTree;
  future: PrototypeTree[];
}

export const ROOT_ID = 'strategy';

export function createSampleTree(): PrototypeTree {
  const definitions: Array<Omit<PrototypeNode, 'children' | 'expanded'> & { children?: string[] }> = [
    { id: ROOT_ID, parentId: null, kind: 'root', title: 'Stock / Gold Momentum', children: ['weight-root'] },
    { id: 'weight-root', parentId: ROOT_ID, kind: 'weight', mode: 'Equal', children: ['if-vti'] },
    { id: 'if-vti', parentId: 'weight-root', kind: 'condition', symbol: 'VTI', indicator: 'EMA', period: 30, operator: 'greater than or equal to', children: ['weight-vti', 'else-vti'] },
    { id: 'weight-vti', parentId: 'if-vti', kind: 'weight', mode: 'Specified', children: ['vti-70', 'gld-30'] },
    { id: 'vti-70', parentId: 'weight-vti', kind: 'asset', symbol: 'VTI', name: 'Vanguard Total Stock Market ETF', venue: 'ARCX', weight: 70 },
    { id: 'gld-30', parentId: 'weight-vti', kind: 'asset', symbol: 'GLD', name: 'SPDR Gold Shares', venue: 'ARCX', weight: 30 },
    { id: 'else-vti', parentId: 'if-vti', kind: 'else', children: ['weight-else-vti'] },
    { id: 'weight-else-vti', parentId: 'else-vti', kind: 'weight', mode: 'Equal', children: ['if-gld'] },
    { id: 'if-gld', parentId: 'weight-else-vti', kind: 'condition', symbol: 'GLD', indicator: 'EMA', period: 30, operator: 'greater than or equal to', children: ['weight-gld', 'else-gld'] },
    { id: 'weight-gld', parentId: 'if-gld', kind: 'weight', mode: 'Specified', children: ['gld-70', 'vti-30'] },
    { id: 'gld-70', parentId: 'weight-gld', kind: 'asset', symbol: 'GLD', name: 'SPDR Gold Shares', venue: 'ARCX', weight: 70 },
    { id: 'vti-30', parentId: 'weight-gld', kind: 'asset', symbol: 'VTI', name: 'Vanguard Total Stock Market ETF', venue: 'ARCX', weight: 30 },
    { id: 'else-gld', parentId: 'if-gld', kind: 'else', children: ['weight-else-gld'] },
    { id: 'weight-else-gld', parentId: 'else-gld', kind: 'weight', mode: 'Equal', children: ['vti-fallback', 'gld-fallback'] },
    { id: 'vti-fallback', parentId: 'weight-else-gld', kind: 'asset', symbol: 'VTI', name: 'Vanguard Total Stock Market ETF', venue: 'ARCX', weight: 50 },
    { id: 'gld-fallback', parentId: 'weight-else-gld', kind: 'asset', symbol: 'GLD', name: 'SPDR Gold Shares', venue: 'ARCX', weight: 50 },
  ];

  return {
    title: 'Stock / Gold Momentum',
    nodes: Object.fromEntries(definitions.map(({ children = [], ...node }) => [node.id, { ...node, children, expanded: true }])),
  };
}

export function cloneTree(tree: PrototypeTree): PrototypeTree {
  return structuredClone(tree);
}

export function descendantIds(tree: PrototypeTree, id: string): string[] {
  const node = tree.nodes[id];
  if (!node) return [];
  return [id, ...node.children.flatMap((childId) => descendantIds(tree, childId))];
}

export function removeSubtree(tree: PrototypeTree, id: string): PrototypeTree {
  if (id === ROOT_ID || !tree.nodes[id]) return tree;
  const next = cloneTree(tree);
  const parentId = next.nodes[id].parentId;
  for (const descendantId of descendantIds(next, id)) delete next.nodes[descendantId];
  if (parentId && next.nodes[parentId]) {
    next.nodes[parentId].children = next.nodes[parentId].children.filter((childId) => childId !== id);
  }
  return next;
}

export function updateNode(tree: PrototypeTree, id: string, patch: Partial<PrototypeNode>): PrototypeTree {
  const current = tree.nodes[id];
  if (!current) return tree;
  const next = cloneTree(tree);
  next.nodes[id] = { ...current, ...patch, id, parentId: current.parentId, children: current.children };
  if (patch.mode === 'Equal') equalizeGroup(next, id);
  return next;
}

export function equalizeGroup(tree: PrototypeTree, id: string): PrototypeTree {
  const next = cloneTree(tree);
  const node = next.nodes[id];
  if (!node || node.kind !== 'weight') return tree;
  const assets = node.children.filter((childId) => next.nodes[childId]?.kind === 'asset');
  if (!assets.length) return next;
  const base = Math.floor(100 / assets.length);
  assets.forEach((assetId, index) => {
    next.nodes[assetId].weight = base + (index === assets.length - 1 ? 100 - base * assets.length : 0);
  });
  return next;
}

export function reorderNode(tree: PrototypeTree, id: string, direction: -1 | 1): PrototypeTree {
  const next = cloneTree(tree);
  const node = next.nodes[id];
  if (!node?.parentId) return tree;
  const siblings = next.nodes[node.parentId].children;
  const index = siblings.indexOf(id);
  const target = index + direction;
  if (target < 0 || target >= siblings.length) return tree;
  [siblings[index], siblings[target]] = [siblings[target], siblings[index]];
  return next;
}

export function moveBeforeSibling(tree: PrototypeTree, id: string, siblingId: string): PrototypeTree {
  const next = cloneTree(tree);
  const node = next.nodes[id];
  const sibling = next.nodes[siblingId];
  if (!node?.parentId || node.parentId !== sibling?.parentId || id === siblingId) return tree;
  const siblings = next.nodes[node.parentId].children.filter((childId) => childId !== id);
  const index = siblings.indexOf(siblingId);
  if (index < 0) return tree;
  siblings.splice(index, 0, id);
  next.nodes[node.parentId].children = siblings;
  return next;
}

export function duplicateSubtree(tree: PrototypeTree, id: string, newId: () => string): { tree: PrototypeTree; id: string } {
  const original = tree.nodes[id];
  if (!original || id === ROOT_ID) return { tree, id };
  const next = cloneTree(tree);
  const idMap = new Map<string, string>();
  for (const descendantId of descendantIds(tree, id)) idMap.set(descendantId, newId());
  for (const descendantId of descendantIds(tree, id)) {
    const clone = cloneTree(tree).nodes[descendantId];
    const mappedId = idMap.get(descendantId)!;
    clone.id = mappedId;
    clone.parentId = descendantId === id ? original.parentId : idMap.get(clone.parentId!)!;
    clone.children = clone.children.map((childId) => idMap.get(childId)!);
    next.nodes[mappedId] = clone;
  }
  if (original.parentId) {
    const siblings = next.nodes[original.parentId].children;
    siblings.splice(siblings.indexOf(id) + 1, 0, idMap.get(id)!);
  }
  return { tree: next, id: idMap.get(id)! };
}

export function insertNode(tree: PrototypeTree, parentId: string, kind: Exclude<NodeKind, 'root'>, newId: () => string): { tree: PrototypeTree; id: string } {
  const parent = tree.nodes[parentId];
  if (!parent || (parent.kind !== 'weight' && parent.kind !== 'else')) return { tree, id: parentId };
  const next = cloneTree(tree);
  const id = newId();
  let node: PrototypeNode;
  if (kind === 'asset') {
    node = { id, parentId, kind, children: [], expanded: true, symbol: 'QQQ', name: 'Invesco QQQ Trust', venue: 'NASDAQ', weight: 0 };
  } else if (kind === 'weight') {
    node = { id, parentId, kind, children: [], expanded: true, mode: 'Equal' };
  } else if (kind === 'condition') {
    const weightId = newId();
    const elseId = newId();
    const fallbackId = newId();
    const assetId = newId();
    node = { id, parentId, kind, children: [weightId, elseId], expanded: true, symbol: 'QQQ', indicator: 'EMA', period: 30, operator: 'greater than or equal to' };
    next.nodes[weightId] = { id: weightId, parentId: id, kind: 'weight', children: [], expanded: true, mode: 'Specified' };
    next.nodes[elseId] = { id: elseId, parentId: id, kind: 'else', children: [fallbackId], expanded: true };
    next.nodes[fallbackId] = { id: fallbackId, parentId: elseId, kind: 'weight', children: [assetId], expanded: true, mode: 'Equal' };
    next.nodes[assetId] = { id: assetId, parentId: fallbackId, kind: 'asset', children: [], expanded: true, symbol: 'VTI', name: 'Vanguard Total Stock Market ETF', venue: 'ARCX', weight: 100 };
  } else {
    node = { id, parentId, kind, children: [], expanded: true };
  }
  next.nodes[id] = node;
  next.nodes[parentId].children.push(id);
  next.nodes[parentId].expanded = true;
  return { tree: next, id };
}

export function allocationTotal(tree: PrototypeTree, id: string): number {
  const node = tree.nodes[id];
  if (!node || node.kind !== 'weight') return 100;
  const assets = node.children.filter((childId) => tree.nodes[childId]?.kind === 'asset');
  if (!assets.length) return 100;
  return assets.reduce((sum, assetId) => sum + (Number(tree.nodes[assetId].weight) || 0), 0);
}

export function validateTree(tree: PrototypeTree): string[] {
  return Object.values(tree.nodes).flatMap((node) => {
    if (node.kind === 'weight' && Math.abs(allocationTotal(tree, node.id) - 100) > 0.001) {
      return [`${node.id}: assets total ${allocationTotal(tree, node.id)}%, expected 100%.`];
    }
    if (node.kind === 'weight' && node.children.length === 0) return [`${node.id}: add an asset or condition.`];
    return [];
  });
}

export function toggleExpanded(tree: PrototypeTree, id: string): PrototypeTree {
  return updateNode(tree, id, { expanded: !tree.nodes[id]?.expanded });
}

export function setAllExpanded(tree: PrototypeTree, expanded: boolean): PrototypeTree {
  const next = cloneTree(tree);
  Object.values(next.nodes).forEach((node) => { node.expanded = expanded; });
  return next;
}

export function searchMatches(tree: PrototypeTree, query: string): Set<string> {
  const matches = new Set<string>();
  const normalized = query.trim().toLowerCase();
  if (!normalized) return new Set(Object.keys(tree.nodes));
  for (const node of Object.values(tree.nodes)) {
    if ([node.title, node.symbol, node.name, node.kind, node.indicator].some((value) => value?.toLowerCase().includes(normalized))) {
      matches.add(node.id);
      let parentId = node.parentId;
      while (parentId) {
        matches.add(parentId);
        parentId = tree.nodes[parentId]?.parentId ?? null;
      }
    }
  }
  return matches;
}
