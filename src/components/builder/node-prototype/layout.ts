import type { Edge, Node } from '@xyflow/react';
import { ROOT_ID, type PrototypeTree } from './model';

export const CANVAS_WIDTH = 872;
export const INDENT = 44;

export interface PrototypeNodeData extends Record<string, unknown> {
  width: number;
  height: number;
  isMatch: boolean;
  siblingCount: number;
  siblingIndex: number;
}

export interface PrototypeEdgeData extends Record<string, unknown> {
  branch?: 'then' | 'else';
}

export type FlowNode = Node<PrototypeNodeData, 'strategy'>;
export type FlowEdge = Edge<PrototypeEdgeData, 'tree'>;

export const dimensions = {
  root: { width: 816, height: 66 },
  weight: { width: 218, height: 38 },
  condition: { width: 654, height: 44 },
  asset: { width: 768, height: 68 },
  else: { width: 110, height: 40 },
} as const;

export function layoutTree(tree: PrototypeTree, matches: Set<string>): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  let cursorY = 24;

  function visit(id: string, depth: number) {
    const node = tree.nodes[id];
    if (!node || !matches.has(id)) return;
    const size = dimensions[node.kind];
    const x = 28 + depth * INDENT;
    const siblings = node.parentId ? tree.nodes[node.parentId]?.children ?? [] : [ROOT_ID];
    nodes.push({
      id,
      type: 'strategy',
      position: { x, y: cursorY },
      data: {
        width: size.width,
        height: size.height,
        isMatch: matches.has(id),
        siblingCount: siblings.length,
        siblingIndex: siblings.indexOf(id),
      },
      width: size.width,
      height: size.height,
      draggable: false,
      connectable: false,
      deletable: false,
      className: 'prototype-node',
      ariaRole: 'group',
      domAttributes: { 'aria-roledescription': 'strategy block', title: nodeLabel(tree, id), 'data-parent-id': node.parentId ?? undefined } as FlowNode['domAttributes'],
    });
    cursorY += size.height + (node.kind === 'asset' ? 20 : 16);
    if (node.expanded) {
      node.children.forEach((childId, index) => {
        if (!matches.has(childId)) return;
        edges.push({
          id: `${id}-${childId}`,
          source: id,
          target: childId,
          type: 'tree',
          sourceHandle: 'parent',
          targetHandle: 'child',
          data: { branch: node.kind === 'condition' ? (index === 0 ? 'then' : 'else') : undefined },
          selectable: false,
          focusable: false,
          deletable: false,
        });
        visit(childId, depth + 1);
      });
    }
  }

  visit(ROOT_ID, 0);
  return { nodes, edges };
}

function nodeLabel(tree: PrototypeTree, id: string): string {
  const node = tree.nodes[id];
  if (!node) return id;
  if (node.kind === 'root') return node.title ?? 'Strategy';
  if (node.kind === 'asset') return `${node.weight}% ${node.symbol}, ${node.name}`;
  if (node.kind === 'weight') return `Weight ${node.mode}`;
  if (node.kind === 'condition') return `If ${node.symbol} price ${node.operator} ${node.period} day ${node.indicator}`;
  return 'Else branch';
}
