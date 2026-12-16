import type { Metadata } from 'next';
import NodeCanvasPrototype from '@/components/builder/node-prototype/NodeCanvasPrototype';

export const metadata: Metadata = {
  title: 'Interactive Nodes Prototype | Crucible',
  description: 'An isolated prototype of the Crucible structured strategy canvas. Sample data only; no strategy execution.',
  robots: { index: false, follow: false },
};

export default function NodesPrototypePage() {
  return <NodeCanvasPrototype />;
}
