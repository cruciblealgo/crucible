import { BaseEdge, type EdgeProps } from '@xyflow/react';
import type { FlowEdge } from './layout';

export default function TreeEdge({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps<FlowEdge>) {
  const elbowX = Math.min(sourceX, targetX);
  const path = `M ${sourceX} ${sourceY} L ${elbowX} ${sourceY} L ${elbowX} ${targetY} L ${targetX} ${targetY}`;
  return <BaseEdge id={id} path={path} className={`tree-edge${data?.branch ? ` tree-edge--${data.branch}` : ''}`} />;
}
