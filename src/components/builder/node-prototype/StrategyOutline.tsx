'use client';

import { CircleDot, ChevronDown, ChevronRight, GitBranch, Layers3, Scale } from 'lucide-react';
import { usePrototype } from './PrototypeContext';
import { ROOT_ID, type PrototypeNode } from './model';

export default function StrategyOutline({ onSelect }: { onSelect: (id: string, inspector?: boolean) => void }) {
  const { tree, actions } = usePrototype();

  function branch(id: string, depth: number): React.ReactNode {
    const node = tree.nodes[id];
    if (!node) return null;
    return (
      <div key={id} className="outline-branch">
        <div className={`outline-row outline-row--${node.kind}`} style={{ '--depth': depth } as React.CSSProperties}>
          {node.children.length > 0 ? <button className="outline-disclosure" aria-label={node.expanded ? `Collapse ${node.symbol || node.kind}` : `Expand ${node.symbol || node.kind}`} aria-expanded={node.expanded} onClick={() => actions.toggle(id)}>{node.expanded ? <ChevronDown /> : <ChevronRight />}</button> : <span className="outline-disclosure" />}
          <button className="outline-select" onClick={() => onSelect(id, true)}>
            {node.kind === 'root' && <Layers3 />}
            {node.kind === 'weight' && <Scale />}
            {(node.kind === 'condition' || node.kind === 'else') && <GitBranch />}
            {node.kind === 'asset' && <CircleDot />}
            <span>{label(node)}</span>
          </button>
        </div>
        {node.expanded && node.children.map((childId) => branch(childId, depth + 1))}
      </div>
    );
  }

  return <div className="strategy-outline" aria-label="Readable strategy tree">{branch(ROOT_ID, 0)}</div>;
}

function label(node: PrototypeNode): string {
  if (node.kind === 'root') return node.title ?? 'Strategy';
  if (node.kind === 'weight') return `Weight · ${node.mode}`;
  if (node.kind === 'condition') return `If ${node.symbol} price ${node.operator} ${node.period}-day ${node.indicator}`;
  if (node.kind === 'asset') return `${node.symbol} · ${node.weight}% · ${node.name}`;
  return 'Else';
}
