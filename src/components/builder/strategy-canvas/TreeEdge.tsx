import { BaseEdge, type EdgeProps } from '@xyflow/react';
import type { StrategyFlowEdge } from './layout';

export default function TreeEdge({ id, sourceX, sourceY, targetX, targetY }: EdgeProps<StrategyFlowEdge>) {
  const elbowX = Math.min(sourceX, targetX);
  return <BaseEdge id={id} path={`M ${sourceX} ${sourceY} L ${elbowX} ${sourceY} L ${elbowX} ${targetY} L ${targetX} ${targetY}`} className="strategy-tree-edge" />;
}
