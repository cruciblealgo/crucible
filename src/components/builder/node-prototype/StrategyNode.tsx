'use client';

import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import {
  ChevronDown,
  ChevronRight,
  CircleDot,
  Copy,
  GitBranch,
  GripVertical,
  Layers3,
  MoreHorizontal,
  Plus,
  Scale,
  Trash2,
} from 'lucide-react';
import { Menu } from '@base-ui/react/menu';
import type { FlowNode } from './layout';
import { allocationTotal, type PrototypeNode } from './model';
import { usePrototype } from './PrototypeContext';

function StrategyNode({ id, data }: NodeProps<FlowNode>) {
  const { tree, actions } = usePrototype();
  const node = tree.nodes[id] as PrototypeNode | undefined;
  if (!node) return null;
  const hasChildren = node.children.length > 0;
  const isAsset = node.kind === 'asset';
  const total = allocationTotal(tree, id);
  const canInsert = node.kind === 'weight' || node.kind === 'else';

  return (
    <div
      className={`strategy-node strategy-node--${node.kind}${data.isMatch ? '' : ' is-filtered'}`}
      style={{ width: data.width, height: data.height }}
      onDragOver={(event) => {
        if (!isAsset || tree.nodes[actions.draggingId ?? '']?.parentId !== node.parentId) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      }}
      onDrop={(event) => {
        event.preventDefault();
        actions.dropBefore(id);
      }}
    >
      {node.kind !== 'root' && <Handle id="child" type="target" position={Position.Left} isConnectable={false} />}
      <Handle id="parent" type="source" position={Position.Left} isConnectable={false} />
      {node.kind === 'root' && (
        <div className="root-row">
          <button className="node-icon-button subtle nodrag" aria-label={node.expanded ? 'Collapse strategy' : 'Expand strategy'} onClick={() => actions.toggle(id)}>
            {node.expanded ? <ChevronDown /> : <ChevronRight />}
          </button>
          <Layers3 className="root-icon" aria-hidden />
          <input className="root-title nodrag nowheel" aria-label="Strategy name" value={node.title ?? ''} onChange={(event) => actions.patch(id, { title: event.target.value })} onFocus={(event) => { event.stopPropagation(); actions.select(id, true); }} onBlur={actions.commit} />
          <span className="draft-badge">Interactive draft</span>
          <NodeMenu id={id} />
        </div>
      )}

      {node.kind === 'weight' && (
        <div className="weight-row">
          <Disclosure id={id} expanded={node.expanded} hasChildren={hasChildren} />
          <Scale aria-hidden />
          <span>WEIGHT</span>
          <select className="weight-select nodrag nowheel" onFocus={(event) => { event.stopPropagation(); actions.select(id, true); }} aria-label="Weighting method" value={node.mode} onChange={(event) => actions.patchAndCommit(id, { mode: event.target.value as PrototypeNode['mode'] })}>
            <option>Equal</option>
            <option>Specified</option>
          </select>
          <span className={`allocation-total${Math.abs(total - 100) > 0.001 ? ' is-invalid' : ''}`}>{total}%</span>
          <NodeMenu id={id} />
        </div>
      )}

      {node.kind === 'condition' && (
        <div className="condition-row">
          <Disclosure id={id} expanded={node.expanded} hasChildren={hasChildren} />
          <span className="condition-keyword">IF</span>
          <span>price of</span>
          <input className="symbol-input nodrag nowheel" aria-label="Condition symbol" value={node.symbol} maxLength={8} onChange={(event) => actions.patch(id, { symbol: event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} onFocus={(event) => { event.stopPropagation(); actions.select(id, true); }} onBlur={actions.commit} />
          <span>is</span>
          <select className="operator-select nodrag nowheel" onFocus={(event) => { event.stopPropagation(); actions.select(id, true); }} aria-label="Condition comparison" value={node.operator} onChange={(event) => actions.patchAndCommit(id, { operator: event.target.value as PrototypeNode['operator'] })}>
            <option>greater than or equal to</option>
            <option>less than</option>
          </select>
          <input className="period-input nodrag nowheel" aria-label="Indicator period" type="number" min="2" max="250" value={node.period} onChange={(event) => actions.patch(id, { period: Number(event.target.value) })} onFocus={(event) => { event.stopPropagation(); actions.select(id, true); }} onBlur={actions.commit} />
          <span>day</span>
          <select className="indicator-select nodrag nowheel" onFocus={(event) => { event.stopPropagation(); actions.select(id, true); }} aria-label="Indicator" value={node.indicator} onChange={(event) => actions.patchAndCommit(id, { indicator: event.target.value as PrototypeNode['indicator'] })}>
            <option value="EMA">exponential moving average</option>
            <option value="SMA">simple moving average</option>
            <option value="RSI">relative strength index</option>
          </select>
          <NodeMenu id={id} />
        </div>
      )}

      {isAsset && (
        <div className="asset-row">
          <button className="drag-handle nodrag" draggable aria-label={`Drag to reorder ${node.symbol}`} onDragStart={(event) => actions.dragStart(event, id)} onDragEnd={actions.dragEnd} title="Drag to reorder">
            <GripVertical aria-hidden />
          </button>
          <CircleDot className="asset-icon" aria-hidden />
          <input className="asset-symbol nodrag nowheel" aria-label="Asset symbol" value={node.symbol} maxLength={8} onChange={(event) => actions.patch(id, { symbol: event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} onFocus={(event) => { event.stopPropagation(); actions.select(id, true); }} onBlur={actions.commit} />
          <input className="asset-name nodrag nowheel" aria-label="Asset name" value={node.name} onChange={(event) => actions.patch(id, { name: event.target.value })} onFocus={(event) => { event.stopPropagation(); actions.select(id, true); }} onBlur={actions.commit} />
          <span className="asset-dot">·</span>
          <input className="asset-venue nodrag nowheel" aria-label="Asset venue" value={node.venue} onChange={(event) => actions.patch(id, { venue: event.target.value.toUpperCase() })} onFocus={(event) => { event.stopPropagation(); actions.select(id, true); }} onBlur={actions.commit} />
          <label className="asset-weight nodrag">
            <input className="nodrag nowheel" aria-label={`${node.symbol} allocation`} type="number" min="0" max="100" step="1" value={node.weight} onChange={(event) => actions.patch(id, { weight: Number(event.target.value) })} onFocus={(event) => { event.stopPropagation(); actions.select(id, true); }} onBlur={actions.commit} />
            <span>%</span>
          </label>
          <NodeMenu id={id} />
        </div>
      )}

      {node.kind === 'else' && (
        <div className="else-row">
          <Disclosure id={id} expanded={node.expanded} hasChildren={hasChildren} />
          <GitBranch aria-hidden />
          <span>ELSE</span>
          <NodeMenu id={id} />
        </div>
      )}

      {canInsert && node.expanded && (
        <Menu.Root>
          <Menu.Trigger className="insert-node nodrag nopan" aria-label={`Add under ${node.kind} ${id}`}><Plus aria-hidden /></Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner sideOffset={6} align="start">
              <Menu.Popup className="node-menu-popup">
                <Menu.Item className="node-menu-item" onClick={() => actions.insert(id, 'condition')}><GitBranch />Add condition</Menu.Item>
                <Menu.Item className="node-menu-item" onClick={() => actions.insert(id, 'asset')}><CircleDot />Add asset</Menu.Item>
                <Menu.Item className="node-menu-item" onClick={() => actions.insert(id, 'weight')}><Scale />Add weight group</Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      )}
    </div>
  );
}

function Disclosure({ id, expanded, hasChildren }: { id: string; expanded: boolean; hasChildren: boolean }) {
  const { actions } = usePrototype();
  if (!hasChildren) return <span className="disclosure-spacer" />;
  return <button className="disclosure nodrag" onClick={() => actions.toggle(id)} aria-label={expanded ? 'Collapse branch' : 'Expand branch'} aria-expanded={expanded}>{expanded ? <ChevronDown /> : <ChevronRight />}</button>;
}

function NodeMenu({ id }: { id: string }) {
  const { tree, actions } = usePrototype();
  const node = tree.nodes[id];
  if (!node) return null;
  return (
    <Menu.Root>
      <Menu.Trigger className="node-icon-button node-menu-trigger nodrag nopan" aria-label={`Actions for ${node.symbol || node.kind}`}><MoreHorizontal aria-hidden /></Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="end">
          <Menu.Popup className="node-menu-popup">
            {node.children.length > 0 && <Menu.Item className="node-menu-item" onClick={() => actions.toggle(id)}>{node.expanded ? <ChevronRight /> : <ChevronDown />}{node.expanded ? 'Collapse branch' : 'Expand branch'}</Menu.Item>}
            {node.kind === 'weight' && <Menu.Item className="node-menu-item" onClick={() => actions.equalize(id)}><Scale />Equalize assets</Menu.Item>}
            {id !== 'strategy' && <Menu.Item className="node-menu-item" onClick={() => actions.duplicate(id)}><Copy />Duplicate branch</Menu.Item>}
            {id !== 'strategy' && <Menu.Item className="node-menu-item danger" onClick={() => actions.remove(id)}><Trash2 />Delete branch</Menu.Item>}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

export default memo(StrategyNode);
