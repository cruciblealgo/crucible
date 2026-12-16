'use client';

import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Menu } from '@base-ui/react/menu';
import {
  Activity, AlertTriangle, ArrowLeftRight, CalendarClock, ChevronDown, ChevronRight,
  CircleDot, Clock3, Copy, GitBranch, Globe2, GripVertical, Layers3, MoreHorizontal,
  Plus, Scale, ShieldAlert, ShieldCheck, Trash2, WalletCards, Zap,
} from 'lucide-react';
import type { StrategyFlowNode } from './layout';
import { useStrategyCanvas } from './context';
import type { CanvasNode } from './model';
import { portfolioCashReserve, portfolioWeightTotal } from './mutations';
import { conditionalRootOf, findConditional, portfolioPolicy, setPortfolioPolicy, updateConditionalAsset, updateConditionalNode, withConditionalRoot } from './conditional-tree';

function updateRoot(draft: any, root: any) {
  withConditionalRoot(draft, root);
}

function patchPolicy(draft: any, patch: Record<string, unknown>) {
  const canonical = draft.schema_version === 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1' || draft.schema_version === 'CRUCIBLE_PORTFOLIO_CASH_IR_V1';
  setPortfolioPolicy(draft, patch);
  if (!canonical) {
    if (patch.cadence !== undefined) draft.rebalance_cadence = patch.cadence;
    if (patch.drift_tolerance_weight !== undefined) draft.drift_tolerance_pct = Number(patch.drift_tolerance_weight) * 100;
  }
}

const icons = {
  root: Layers3, market: Globe2, weight: Scale, asset: CircleDot,
  conditionGroup: GitBranch, condition: Activity, timeframe: Clock3, legs: Zap,
  leg: ArrowLeftRight, risk: ShieldAlert, supervisor: ShieldCheck, rebalance: CalendarClock,
  capital: WalletCards, execution: ShieldCheck, pairModel: Activity, pairRisk: ShieldAlert,
  unsupported: AlertTriangle,
  conditionalIf: GitBranch, conditionalElse: GitBranch, allocationGroup: Scale,
};

function NodeRow({ id, data }: NodeProps<StrategyFlowNode>) {
  const { document, strategy, actions, draggingId, setDraggingId } = useStrategyCanvas();
  const node = document.nodes[id];
  if (!node) return null;
  const Icon = (icons as any)[node.kind] || icons.unsupported;
  const hasChildren = node.children.length > 0;
  const canAdd = node.kind === 'weight' || node.kind === 'conditionGroup' || node.kind === 'legs' || node.kind === 'root';
  const total = portfolioWeightTotal(strategy) + portfolioCashReserve(strategy);

  function edit(event: React.FocusEvent<HTMLElement>) {
    event.stopPropagation();
    actions.select(id, true);
  }

  return (
    <div className={`production-node production-node--${node.kind} tone-${node.tone || 'neutral'}${node.unsupported ? ' is-unsupported' : ''}`} style={{ width: data.width, height: data.height }}
      onDragOver={event => {
        if (node.kind !== 'asset' || !draggingId) return;
        const source = document.nodes[draggingId];
        if (source?.parentId !== node.parentId) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      }}
      onDrop={event => {
        event.preventDefault();
        if (!draggingId) return;
        const source = document.nodes[draggingId];
        if (source.parentId === node.parentId) actions.moveBefore(draggingId, id);
        setDraggingId(null);
      }}>
      {node.kind !== 'root' && <Handle id="child" type="target" position={Position.Left} isConnectable={false} />}
      <Handle id="parent" type="source" position={Position.Left} isConnectable={false} />
      {node.kind === 'asset' && <button className="node-drag nodrag nopan" draggable aria-label={`Drag to reorder ${node.title}`} onDragStart={event => { setDraggingId(id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', id); }} onDragEnd={() => setDraggingId(null)}><GripVertical /></button>}
      {node.kind !== 'asset' && hasChildren ? <button className="node-disclosure nodrag nopan" onClick={() => actions.toggle(id)} aria-label={node.expanded ? `Collapse ${node.title}` : `Expand ${node.title}`} aria-expanded={node.expanded}>{node.expanded ? <ChevronDown /> : <ChevronRight />}</button> : node.kind !== 'asset' && <span className="node-disclosure-spacer" />}
      <Icon className="node-kind-icon" aria-hidden />

      {node.kind === 'root' && <input className="root-name nodrag nowheel" aria-label="Strategy name" value={strategy.meta?.name || strategy.strategy_name || strategy.strategyName || ''} onChange={event => actions.mutate(draft => { draft.meta = draft.meta || {}; draft.meta.name = event.target.value; })} onFocus={edit} />}
      {node.kind === 'weight' && <>
        <span className="node-label">WEIGHT</span><span className="node-value">Specified</span><span className={`allocation-total${Math.abs(total - 100) > 0.000001 ? ' invalid' : ''}`}>{total}%</span>
      </>}
      {node.kind === 'asset' && (() => {
        const conditionalParent = node.conditionalParentId ? findConditional(document.conditionalRoot, node.conditionalParentId) : null;
        const asset = conditionalParent?.type === 'allocation' ? conditionalParent.assets[node.index!] || {} : strategy.portfolio_assets?.[node.index!] || {};
        const symbol = asset.symbol || asset.sym || asset.listing_id || '';
        const weight = conditionalParent ? Number(asset.target_weight || 0) * 100 : Number(asset.weightPct || 0);
        return <>
          <input className="asset-symbol nodrag nowheel" aria-label={`Asset ${node.index! + 1} symbol`} value={symbol} onChange={event => actions.mutate(draft => { if (conditionalParent) { updateRoot(draft, updateConditionalAsset(conditionalRootOf(draft)!, node.conditionalParentId!, node.index!, { symbol: event.target.value.toUpperCase(), listing_id: event.target.value === symbol ? asset.listing_id : '' })); } else { const item = draft.portfolio_assets[node.index!]; item.sym = event.target.value.toUpperCase(); item.symbol = item.sym; if (item.sym !== asset.sym) delete item.listing_id; } })} onFocus={edit} />
          <span className="asset-description">{asset.name || asset.category || (conditionalParent ? 'Branch allocation' : 'Portfolio holding')}</span>
          <label className="asset-percent nodrag"><input type="number" min="0" max="100" step="0.1" aria-label={`${symbol || 'Asset'} allocation`} value={weight} onChange={event => actions.mutate(draft => { const value = Math.max(0, Math.min(100, Number(event.target.value) || 0)); if (conditionalParent) updateRoot(draft, updateConditionalAsset(conditionalRootOf(draft)!, node.conditionalParentId!, node.index!, { target_weight: (value / 100).toString() })); else draft.portfolio_assets[node.index!].weightPct = value; })} onFocus={edit} /><span>%</span></label>
        </>;
      })()}
      {node.kind === 'condition' && (() => {
        const block = strategy[node.path!]?.[node.index!];
        const conditionIndex = node.conditionIndex ?? 0;
        const condition = block?.conditions?.[conditionIndex] || {};
        return <>
          <select className="compact-select nodrag nowheel" aria-label={`${node.subtitle} indicator`} value={condition.indicator || 'EMA'} onFocus={edit} onChange={event => actions.mutate(draft => { const target = draft[node.path!][node.index!].conditions[conditionIndex]; target.indicator = event.target.value; target.params = event.target.value === 'RSI' ? { period: 14 } : { period: 21 }; target.field = 'value'; })}><option>EMA</option><option>SMA</option><option>RSI</option><option>PRICE</option><option>VWAP</option><option>SUPERTREND</option><option>MACD</option><option>BOLLINGER</option><option>ADX</option><option>ATR</option><option>VOLUME</option><option>FIBONACCI</option></select>
          <span className="condition-summary">{node.title}</span>
        </>;
      })()}
      {node.kind === 'conditionGroup' && <>
        <span className="node-label">{node.path === 'exit_conditions' ? 'EXIT' : node.path === 'regime_filters' ? 'REGIME' : 'IF'}</span>
        <select className="compact-select nodrag nowheel" aria-label={`${node.title} logic`} value={strategy[node.path!]?.[node.index!]?.logic || 'AND'} onFocus={edit} onChange={event => actions.mutate(draft => { draft[node.path!][node.index!].logic = event.target.value; })}><option>AND</option><option>OR</option></select>
        <span className="node-subtitle-inline">{node.subtitle}</span>
      </>}
      {node.kind === 'rebalance' && <>
        <select className="compact-select nodrag nowheel" aria-label="Rebalance cadence" value={strategy.rebalance_cadence || strategy.rebalance?.cadence || 'MONTHLY'} onFocus={edit} onChange={event => actions.mutate(draft => { patchPolicy(draft, { cadence: event.target.value }); })}><option>MONTHLY</option><option>QUARTERLY</option><option>ANNUAL</option></select>
        <label className="inline-number nodrag">±<input type="number" min="0" max="99" step="0.5" aria-label="Drift tolerance percentage" value={strategy.drift_tolerance_pct ?? Number(portfolioPolicy(strategy)?.drift_tolerance_weight || 0.05) * 100} onChange={event => actions.mutate(draft => { patchPolicy(draft, { drift_tolerance_weight: (Math.max(0, Math.min(99, Number(event.target.value) || 0)) / 100).toString() }); })} onFocus={edit} /><span>% drift</span></label>
      </>}
      {node.kind === 'conditionalIf' && (() => {
        const current = document.conditionalRoot && findConditional(document.conditionalRoot, id);
        const condition = current?.type === 'if' ? current.condition : null;
        return <>
          <span className="node-label">IF</span><span>price of</span>
          <input className="compact-symbol nodrag nowheel" aria-label="Conditional listing symbol" value={current?.type === 'if' ? (current as any).symbol || current.condition.listing_id : ''} onFocus={edit} onChange={event => actions.mutate(draft => { updateRoot(draft, updateConditionalNode(conditionalRootOf(draft)!, id, (target: any) => { target.condition.listing_id = ''; target.symbol = event.target.value.toUpperCase(); })); })} />
          <span>is</span><select className="compact-select nodrag nowheel" aria-label="Conditional comparison" value={condition?.operator || 'GTE'} onFocus={edit} onChange={event => actions.mutate(draft => { updateRoot(draft, updateConditionalNode(conditionalRootOf(draft)!, id, (target: any) => { target.condition.operator = event.target.value; })); })}><option value="GTE">greater than or equal to</option><option value="LTE">less than or equal to</option></select>
          <input className="compact-period nodrag nowheel" aria-label="SMA lookback sessions" type="number" min="2" max="200" value={condition?.lookback_sessions || 30} onFocus={edit} onChange={event => actions.mutate(draft => { updateRoot(draft, updateConditionalNode(conditionalRootOf(draft)!, id, (target: any) => { target.condition.lookback_sessions = Math.max(2, Math.min(200, Math.floor(Number(event.target.value) || 30))); })); })} />
          <span>session SMA</span>
        </>;
      })()}
      {node.kind === 'conditionalElse' && <><span className="node-label">ELSE</span><span className="node-subtitle-inline">Fallback branch</span></>}
      {node.kind === 'allocationGroup' && <><span className="node-label">WEIGHT</span><span className="node-value">Specified</span></>}
      {!['root', 'weight', 'asset', 'condition', 'conditionGroup', 'rebalance', 'conditionalIf', 'conditionalElse', 'allocationGroup'].includes(node.kind) && <div className="node-copy"><span className="node-title">{node.title}</span>{node.subtitle && <span className="node-subtitle">{node.subtitle}</span>}</div>}

      <Menu.Root>
        <Menu.Trigger className="node-menu-trigger nodrag nopan" aria-label={`Actions for ${node.title}`}><MoreHorizontal /></Menu.Trigger>
        <Menu.Portal><Menu.Positioner sideOffset={6} align="end"><Menu.Popup className="canvas-menu-popup">
          {hasChildren && <Menu.Item className="canvas-menu-item" onClick={() => actions.toggle(id)}>{node.expanded ? <ChevronRight /> : <ChevronDown />}{node.expanded ? 'Collapse branch' : 'Expand branch'}</Menu.Item>}
          {node.kind === 'weight' && <Menu.Item className="canvas-menu-item" onClick={actions.equalize}><Scale />Equalize assets</Menu.Item>}
          {canAdd && <AddMenu node={node} />}
          {node.kind !== 'root' && <Menu.Item className="canvas-menu-item" onClick={() => actions.duplicate(node)}><Copy />Duplicate block</Menu.Item>}
          {node.kind !== 'root' && <Menu.Item className="canvas-menu-item danger" onClick={() => actions.remove(node)}><Trash2 />Delete block</Menu.Item>}
        </Menu.Popup></Menu.Positioner></Menu.Portal>
      </Menu.Root>
    </div>
  );
}

function AddMenu({ node }: { node: CanvasNode }) {
  const { actions } = useStrategyCanvas();
  if (node.kind === 'conditionGroup') return <Menu.Item className="canvas-menu-item" onClick={() => actions.addCondition(node)}><Plus />Add condition</Menu.Item>;
  if (node.kind === 'weight') return <Menu.Item className="canvas-menu-item" onClick={() => actions.mutate(draft => { draft.portfolio_assets = draft.portfolio_assets || []; draft.portfolio_assets.push({ sym: 'NIFTYBEES', name: 'Nippon India Nifty 50 ETF', category: 'ETF', weightPct: 0 }); })}><CircleDot />Add asset</Menu.Item>;
  if (node.kind === 'legs') return <Menu.Item className="canvas-menu-item" onClick={() => actions.mutate(draft => { const legs = draft.execution_legs || draft.legs || []; legs.push({ leg_id: `L${legs.length + 1}`, instrument_type: 'EQUITY', action: 'BUY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 1 }); draft.execution_legs = legs; draft.legs = legs; })}><Plus />Add execution leg</Menu.Item>;
  return null;
}

export default memo(NodeRow);
