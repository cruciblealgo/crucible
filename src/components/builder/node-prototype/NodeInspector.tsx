'use client';

import { AlertCircle, ArrowDown, ArrowUp, Copy, MousePointer2, Trash2, X } from 'lucide-react';
import type { PrototypeNode } from './model';

interface NodeInspectorProps {
  node: PrototypeNode | undefined;
  onClose: () => void;
  onPatch: (id: string, patch: Partial<PrototypeNode>, commitImmediately?: boolean) => void;
  onCommit: () => void;
  onReorder: (id: string, direction: -1 | 1) => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
  total: number;
}

export default function NodeInspector({ node, onClose, onPatch, onCommit, onReorder, onDuplicate, onRemove, total }: NodeInspectorProps) {
  if (!node) {
    return (
      <div className="inspector-empty">
        <MousePointer2 aria-hidden />
        <h2>Select a block to inspect it</h2>
        <p>Edit simple values on the canvas or open a block’s inspector for branch actions.</p>
      </div>
    );
  }
  const isWeight = node.kind === 'weight';
  const invalidWeight = isWeight && Math.abs(total - 100) > 0.001;

  return (
    <section className="node-inspector" aria-label="Selected node inspector">
      <header>
        <div><span>{node.kind === 'condition' ? 'Decision block' : node.kind === 'asset' ? 'Asset block' : node.kind === 'weight' ? 'Allocation block' : node.kind === 'root' ? 'Strategy' : 'Fallback branch'}</span><h2>{node.symbol || node.title || node.kind.toUpperCase()}</h2></div>
        <button className="icon-button" aria-label="Close inspector" onClick={onClose}><X /></button>
      </header>
      <div className="inspector-body">
        {node.kind === 'root' && <label>Strategy name<input value={node.title ?? ''} onChange={(event) => onPatch(node.id, { title: event.target.value })} onBlur={onCommit} /></label>}
        {node.kind === 'condition' && <>
          <label>Symbol<input value={node.symbol ?? ''} onChange={(event) => onPatch(node.id, { symbol: event.target.value.toUpperCase() })} onBlur={onCommit} /></label>
          <label>Indicator<select aria-label="Indicator" value={node.indicator} onChange={(event) => onPatch(node.id, { indicator: event.target.value as PrototypeNode['indicator'] }, true)}><option>EMA</option><option>SMA</option><option>RSI</option></select></label>
          <label>Period (days)<input type="number" min="2" max="250" value={node.period} onChange={(event) => onPatch(node.id, { period: Number(event.target.value) })} onBlur={onCommit} /></label>
          <p className="inspector-hint">The THEN branch is used when this comparison is true. Otherwise, evaluation continues into ELSE.</p>
        </>}
        {node.kind === 'asset' && <>
          <label>Symbol<input value={node.symbol ?? ''} onChange={(event) => onPatch(node.id, { symbol: event.target.value.toUpperCase() })} onBlur={onCommit} /></label>
          <label>Instrument name<input value={node.name ?? ''} onChange={(event) => onPatch(node.id, { name: event.target.value })} onBlur={onCommit} /></label>
          <label>Venue<input value={node.venue ?? ''} onChange={(event) => onPatch(node.id, { venue: event.target.value.toUpperCase() })} onBlur={onCommit} /></label>
          <label>Target allocation<div className="inspector-number"><input type="number" min="0" max="100" value={node.weight} onChange={(event) => onPatch(node.id, { weight: Number(event.target.value) })} onBlur={onCommit} /><span>%</span></div></label>
        </>}
        {isWeight && <>
          <label>Weighting method<select value={node.mode} onChange={(event) => onPatch(node.id, { mode: event.target.value as PrototypeNode['mode'] })}><option>Equal</option><option>Specified</option></select></label>
          <div className={`allocation-check${invalidWeight ? ' is-invalid' : ''}`}><AlertCircle /><div><strong>{total}% allocated</strong><p>{invalidWeight ? 'Adjust this group’s direct assets to total exactly 100%.' : 'Direct assets in this group total 100%.'}</p></div></div>
        </>}
        {node.kind === 'else' && <p className="inspector-hint">This branch is evaluated only when its sibling IF condition is false. Its fallback should eventually produce a valid allocation.</p>}
        <div className="inspector-actions">
          {node.kind !== 'root' && <><button onClick={() => onReorder(node.id, -1)}><ArrowUp />Move up</button><button onClick={() => onReorder(node.id, 1)}><ArrowDown />Move down</button><button onClick={() => onDuplicate(node.id)}><Copy />Duplicate</button><button className="danger" onClick={() => onRemove(node.id)}><Trash2 />Delete</button></>}
        </div>
      </div>
    </section>
  );
}
