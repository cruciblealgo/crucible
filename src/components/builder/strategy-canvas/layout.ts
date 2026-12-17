import type { Edge, Node } from '@xyflow/react';
import type { StrategyCanvasDocument } from './model';

export interface CanvasNodeData extends Record<string, unknown> {
  width: number;
  height: number;
}
export type StrategyFlowNode = Node<CanvasNodeData, 'strategyBlock'>;
export type StrategyFlowEdge = Edge<Record<string, unknown>, 'tree'>;

export const nodeSizes: Record<string, { width: number; height: number }> = {
  root: { width: 790, height: 64 },
  market: { width: 610, height: 64 },
  weight: { width: 300, height: 42 },
  asset: { width: 740, height: 64 },
  conditionGroup: { width: 390, height: 44 },
  condition: { width: 710, height: 46 },
  timeframe: { width: 550, height: 62 },
  legs: { width: 500, height: 44 },
  leg: { width: 740, height: 64 },
  risk: { width: 600, height: 62 },
  supervisor: { width: 600, height: 62 },
  rebalance: { width: 500, height: 62 },
  capital: { width: 530, height: 62 },
  execution: { width: 550, height: 62 },
  pairModel: { width: 630, height: 62 },
  pairRisk: { width: 560, height: 62 },
  unsupported: { width: 670, height: 62 },
  conditionalIf: { width: 650, height: 46 },
  conditionalElse: { width: 130, height: 42 },
  allocationGroup: { width: 290, height: 42 },
};

export function layoutDocument(document: StrategyCanvasDocument, matches: Set<string>): { nodes: StrategyFlowNode[]; edges: StrategyFlowEdge[] } {
  const nodes: StrategyFlowNode[] = [];
  const edges: StrategyFlowEdge[] = [];
  let y = 20;

  function visit(id: string, depth: number) {
    const node = document.nodes[id];
    if (!node || !matches.has(id)) return;
    const size = nodeSizes[node.kind] || nodeSizes.market;
    nodes.push({
      id,
      type: 'strategyBlock',
      position: { x: 28 + depth * 42, y },
      data: { width: size.width, height: size.height },
      width: size.width,
      height: size.height,
      draggable: false,
      connectable: false,
      deletable: false,
      ariaRole: 'group',
      domAttributes: { 'aria-roledescription': `${node.kind} block`, title: node.title, 'data-parent-id': node.parentId ?? undefined } as StrategyFlowNode['domAttributes'],
    });
    y += size.height + 18;
    if (node.expanded) {
      node.children.forEach(childId => {
        if (!matches.has(childId)) return;
        edges.push({ id: `${id}-${childId}`, source: id, target: childId, sourceHandle: 'parent', targetHandle: 'child', type: 'tree', selectable: false, focusable: false, deletable: false });
        visit(childId, depth + 1);
      });
    }
  }

  visit('strategy', 0);
  return { nodes, edges };
}
