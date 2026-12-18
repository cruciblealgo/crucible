'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background, BackgroundVariant, MiniMap, Panel, PanOnScrollMode, ReactFlow,
  ReactFlowProvider, useReactFlow, type NodeChangeset,
} from '@xyflow/react';
import '@xyflow/react/style.css';
import {
  Check, ChevronDown, ChevronRight, CircleDot, FileJson, FoldVertical, GitBranch, Info, List,
  Maximize, Minus, PanelRightClose, PanelRightOpen, Plus, Redo2, Search,
  ShieldAlert, Undo2, UnfoldVertical, X, ZoomIn, ZoomOut,
} from 'lucide-react';
import { Menu } from '@base-ui/react/menu';
import NodeRow from './NodeRow';
import TreeEdge from './TreeEdge';
import Inspector from './Inspector';
import { StrategyCanvasContext, useStrategyCanvas, type CanvasActions } from './context';
import { buildPlainEnglishSummaryRibbon, buildStrategyDocument, documentMatches, resolvedStrategy, type CanvasNode, type HistoryEntry } from './model';
import { layoutDocument } from './layout';
import { addCondition, addConditionGroup, addExecutionLeg, createStrategyMutator, duplicateCondition, duplicateExecutionLeg, duplicatePortfolioAsset, equalizePortfolio, isPortfolioBalanced, moveItem, removeCondition, removeExecutionLeg, removePortfolioAsset } from './mutations';
import { conditionalRootOf, conditionalView, duplicateConditionalNode, findConditional, insertConditionalIf, removeConditionalAsset, removeConditionalNode, withConditionalRoot, portfolioPolicy } from './conditional-tree';
import PortfolioWorkspace from './PortfolioWorkspace';
import styles from './strategy-canvas.module.css';

const nodeTypes = { strategyBlock: NodeRow };
const edgeTypes = { tree: TreeEdge };

export interface StrategyCanvasProps {
  strategy: any;
  onStrategyUpdated: (strategy: any) => void;
  executionCapabilities?: any;
  onRunBacktest?: (strategy: any) => void;
  isRunningBacktest?: boolean;
  unsetFields?: string[];
  portfolioWorkspace?: React.ReactNode;
  onCreateConditional?: () => void;
}

export default function StrategyCanvas(props: StrategyCanvasProps) {
  return <ReactFlowProvider><CanvasWorkspace {...props} /></ReactFlowProvider>;
}

function CanvasWorkspace({ strategy: inputStrategy, onStrategyUpdated, executionCapabilities, onRunBacktest, isRunningBacktest = false, unsetFields = [], portfolioWorkspace, onCreateConditional }: StrategyCanvasProps) {
  const flow = useReactFlow();
  const source = resolvedStrategy(inputStrategy);
  const sourceSignature = JSON.stringify(source);
  const [history, setHistory] = useState<HistoryEntry>({ past: [], present: source, future: [] });
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'canvas' | 'outline' | 'json'>('canvas');
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isNoticeDismissed, setIsNoticeDismissed] = useState(true);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(85);
  const [ruleFlowOpen, setRuleFlowOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const lastExternalSignature = useRef(sourceSignature);
  const historyRef = useRef(history);



  useEffect(() => {
    if (sourceSignature === lastExternalSignature.current) return;
    lastExternalSignature.current = sourceSignature;
    historyRef.current = { past: [], present: source, future: [] };
    setHistory(historyRef.current);
    setSelectedId(null);
  }, [sourceSignature, source]);

  const strategy = history.present;
  const document = useMemo(() => {
    const projected = buildStrategyDocument(strategy);
    projected.selectedId = selectedId;
    for (const node of Object.values(projected.nodes)) {
      if (expanded[node.id] !== undefined) node.expanded = expanded[node.id];
    }
    return projected;
  }, [strategy, selectedId, expanded]);
  const matches = useMemo(() => documentMatches(document, query), [document, query]);
  const graph = useMemo(() => layoutDocument(document, matches), [document, matches]);
  const nodes = useMemo(() => graph.nodes.map(node => ({ ...node, selected: node.id === selectedId })), [graph, selectedId]);
  const selectedNode = selectedId ? document.nodes[selectedId] : undefined;
  const isConditional = Boolean(conditionalRootOf(strategy));
  const isPortfolio = document.mode === 'portfolio';

  const commit = useCallback((updater: (draft: any) => void | any) => {
    const currentHistory = historyRef.current;
    const current = currentHistory.present;
    let next = structuredClone(current);
    const result = updater(next);
    if (result && typeof result === 'object') {
      next = result;
    }
    const currentSignature = JSON.stringify(next);
    if (currentSignature === JSON.stringify(current)) return;
    lastExternalSignature.current = currentSignature;
    historyRef.current = { past: [...currentHistory.past.slice(-49), currentHistory.present], present: next, future: [] };
    setHistory(historyRef.current);
    onStrategyUpdated(next);
  }, [onStrategyUpdated]);
  const mutate = useCallback((updater: (draft: any) => void) => {
    const mutateLatest = createStrategyMutator(historyRef.current.present, next => commit(() => next));
    mutateLatest(updater);
  }, [commit]);

  const undo = useCallback(() => {
    const current = historyRef.current;
    const previous = current.past.at(-1);
    if (!previous) return;
    lastExternalSignature.current = JSON.stringify(previous);
    historyRef.current = { past: current.past.slice(0, -1), present: previous, future: [current.present, ...current.future] };
    setHistory(historyRef.current);
    onStrategyUpdated(previous);
  }, [onStrategyUpdated]);
  const redo = useCallback(() => {
    const current = historyRef.current;
    const next = current.future[0];
    if (!next) return;
    lastExternalSignature.current = JSON.stringify(next);
    historyRef.current = { past: [...current.past, current.present], present: next, future: current.future.slice(1) };
    setHistory(historyRef.current);
    onStrategyUpdated(next);
  }, [onStrategyUpdated]);

  const select = useCallback((id: string | null, showInspector = false) => {
    setSelectedId(id);
    if (showInspector && id) setInspectorOpen(true);
    if (!id) setInspectorOpen(false);
  }, []);

  function remove(node: CanvasNode) {
    if (node.kind === 'root') return;
    if (node.conditionalParentId) {
      commit(draft => { withConditionalRoot(draft, removeConditionalAsset(conditionalRootOf(draft)!, node.conditionalParentId!, node.index!)); });
    } else if (node.kind === 'conditionalIf' || node.kind === 'conditionalElse' || node.kind === 'allocationGroup') {
      try { commit(draft => { withConditionalRoot(draft, removeConditionalNode(conditionalRootOf(draft)!, node.id)); }); }
      catch (error) { setNotice(error instanceof Error ? error.message : 'This branch cannot be removed.'); }
    } else if (node.kind === 'condition') removeCondition(mutate, node, node.conditionIndex!);
    else if (node.kind === 'conditionGroup') commit(draft => { draft[node.path!].splice(node.index!, 1); });
    else if (node.kind === 'leg') removeExecutionLeg(mutate, node.index!);
    else if (node.kind === 'asset') removePortfolioAsset(mutate, node.index!);
    else if (node.kind === 'unsupported' && node.path === 'exit_rules') commit(draft => { draft.exit_rules = []; });
    else setNotice('This block contains strategy identity and cannot be deleted.');
    select(null);
  }

  function duplicate(node: CanvasNode) {
    if (node.conditionalParentId) {
      commit(draft => { const parent = findAllocation(conditionalRootOf(draft), node.conditionalParentId!); const asset = parent.assets[node.index!]; parent.assets.splice(node.index! + 1, 0, { ...asset, target_weight: '0', listing_id: '', symbol: `${asset.symbol || 'ASSET'}_COPY` }); });
    } else if (node.kind === 'conditionalIf' || node.kind === 'conditionalElse' || node.kind === 'allocationGroup') {
      try { commit(draft => { withConditionalRoot(draft, duplicateConditionalNode(conditionalRootOf(draft)!, node.id)); }); }
      catch (error) { setNotice(error instanceof Error ? error.message : 'This branch cannot be duplicated.'); }
    } else if (node.kind === 'condition') duplicateCondition(mutate, node, node.conditionIndex!);
    else if (node.kind === 'leg') duplicateExecutionLeg(mutate, node.index!);
    else if (node.kind === 'asset') duplicatePortfolioAsset(mutate, node.index!);
    else setNotice('Only condition, leg, asset, and conditional branches can be duplicated.');
  }

  function reorder(node: CanvasNode, direction: -1 | 1) {
    if (node.index === undefined) return;
    if (node.conditionalParentId) {
      commit(draft => {
        const parent = findAllocation(conditionalRootOf(draft), node.conditionalParentId!);
        const to = node.index! + direction;
        if (to < 0 || to >= parent.assets.length) return;
        const [item] = parent.assets.splice(node.index!, 1);
        parent.assets.splice(to, 0, item);
      });
    } else if (node.kind === 'conditionGroup') moveItem(mutate, node.path!, node.index, node.index + direction);
    else if (node.kind === 'condition') commit(draft => { const list = draft[node.path!][node.index!].conditions; const to = node.conditionIndex! + direction; if (to < 0 || to >= list.length) return; const [item] = list.splice(node.conditionIndex!, 1); list.splice(to, 0, item); });
    else if (node.kind === 'leg') moveItem(mutate, 'execution_legs', node.index, node.index + direction, 'conditions');
    else if (node.kind === 'asset') moveItem(mutate, 'portfolio_assets', node.index, node.index + direction);
  }

  const actions: CanvasActions = {
    mutate,
    select,
    toggle: id => setExpanded(current => ({ ...current, [id]: !(current[id] ?? document.nodes[id]?.expanded ?? true) })),
    remove,
    duplicate,
    reorder,
    addCondition: node => addCondition(mutate, node.path as any, node.index!),
    patchCondition: (node, patch) => commit(draft => { Object.assign(draft[node.path!][node.index!].conditions[node.conditionIndex!], patch); }),
    moveBefore: (sourceId, targetId) => {
      const sourceNode = document.nodes[sourceId];
      const targetNode = document.nodes[targetId];
      if (!sourceNode || !targetNode || sourceNode.parentId !== targetNode.parentId || sourceNode.index === undefined || targetNode.index === undefined || sourceId === targetId) return;
      const to = sourceNode.index < targetNode.index ? targetNode.index - 1 : targetNode.index;
      if (sourceNode.conditionalParentId) {
        commit(draft => { const assets = findAllocation(conditionalRootOf(draft), sourceNode.conditionalParentId!).assets; const [item] = assets.splice(sourceNode.index!, 1); assets.splice(to, 0, item); });
      } else if (sourceNode.kind === 'asset') moveItem(mutate, 'portfolio_assets', sourceNode.index, to);
      else if (sourceNode.kind === 'leg') moveItem(mutate, 'execution_legs', sourceNode.index, to, 'conditions');
    },
    equalize: () => equalizePortfolio(mutate),
  };

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const modifier = event.ctrlKey || event.metaKey;
      const typing = (target?.matches('input, textarea, [contenteditable="true"]') && !modifier) || Boolean(target?.closest('[role="menu"], [role="dialog"]'));
      if (typing) return;
      if (modifier && event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
      else if (modifier && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
      else if (modifier && event.key.toLowerCase() === 'k') { event.preventDefault(); searchRef.current?.focus(); }
      else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedNode) { event.preventDefault(); remove(selectedNode); }
      else if (event.key === 'Escape') { select(null); setQuery(''); setView('canvas'); }
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  });

  useEffect(() => {
    const compact = window.innerWidth < 760;
    const timer = window.setTimeout(() => {
      void flow.fitView({ padding: compact ? 0.08 : 0.14, minZoom: 0.55, maxZoom: compact ? 0.8 : 0.95, duration: 180 });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [flow, sourceSignature]);

  const onNodesChange = useCallback((changes: NodeChangeset<(typeof nodes)[number]>) => {
    const selection = changes.toArray().find(change => change.type === 'select' && change.selected);
    if (selection && selection.type === 'select') select(selection.id, true);
  }, [select]);

  const support = executionCapabilities?.BACKTEST;
  const validationMessage = getValidationMessage(strategy, isConditional, isPortfolio);
  const conditionalCount = isConditional ? conditionalView(conditionalRootOf(strategy)!).length : 0;
  const plainEnglishSummary = useMemo(() => buildPlainEnglishSummaryRibbon(strategy), [strategy]);

  function handleQuickAddRule() {
    if (isPortfolio) {
      if (isConditional) {
        const allocation = conditionalView(conditionalRootOf(strategy)!).find(row => row.node.type === 'allocation');
        if (allocation && allocation.node.type === 'allocation') {
          const firstListing = allocation.node.assets[0]?.listing_id || '';
          commit(draft => {
            withConditionalRoot(draft, insertConditionalIf(conditionalRootOf(draft)!, allocation.id, { type: 'price_vs_sma', listing_id: firstListing, lookback_sessions: 30, operator: 'GTE' }));
          });
          return;
        }
      }
      commit(draft => {
        draft.portfolio_assets = draft.portfolio_assets || [];
        draft.portfolio_assets.push({ sym: 'NIFTYBEES', name: 'Nippon India Nifty 50 ETF', category: 'ETF', weightPct: 0 });
      });
      return;
    }
    const existingEntries = strategy.entry_conditions || [];
    if (existingEntries.length > 0) {
      addCondition(mutate, 'entry_conditions', 0);
      setInspectorOpen(true);
    } else {
      addConditionGroup(mutate, 'entry_conditions');
      setInspectorOpen(true);
    }
  }

  return (
    <div className={styles.productionCanvas}>
      <div className={styles.toolbar}>
        <div className={styles.historyControls}>
          <button className={styles.toolButton} onClick={undo} disabled={!history.past.length} aria-label="Undo" title="Undo (Ctrl/⌘ Z)"><Undo2 /></button>
          <button className={styles.toolButton} onClick={redo} disabled={!history.future.length} aria-label="Redo" title="Redo (Ctrl/⌘ Shift Z)"><Redo2 /></button>
          <span className={styles.toolbarDivider} />
          <button type="button" className={styles.quickAddButton} onClick={handleQuickAddRule} title={isPortfolio ? 'Add asset or branch rule' : 'Add entry rule or condition'}>
            <Plus />
            <span>{isPortfolio ? 'Add Asset / Rule' : 'Add Rule / Condition'}</span>
          </button>
          <Menu.Root>
            <Menu.Trigger className={styles.addButton}><Plus />Add block<ChevronDown /></Menu.Trigger>
            <Menu.Portal><Menu.Positioner sideOffset={6} align="start"><Menu.Popup className="canvas-menu-popup">
              {isPortfolio ? <>
                {isConditional ? <Menu.Item className="canvas-menu-item" onClick={() => {
                  const allocation = conditionalView(conditionalRootOf(strategy)!).find(row => row.node.type === 'allocation');
                  if (allocation && allocation.node.type === 'allocation') {
                    const firstListing = allocation.node.type === 'allocation' ? allocation.node.assets[0]?.listing_id || '' : '';
                    commit(draft => { withConditionalRoot(draft, insertConditionalIf(conditionalRootOf(draft)!, allocation.id, { type: 'price_vs_sma', listing_id: firstListing, lookback_sessions: 30, operator: 'GTE' })); });
                  }
                }}><GitBranch />Nested condition</Menu.Item> : <Menu.Item className="canvas-menu-item" onClick={() => commit(draft => { draft.portfolio_assets = draft.portfolio_assets || []; draft.portfolio_assets.push({ sym: 'NIFTYBEES', name: 'Nippon India Nifty 50 ETF', category: 'ETF', weightPct: 0 }); })}><CircleDot />Portfolio asset</Menu.Item>}
                {onCreateConditional && !isConditional && <Menu.Item className="canvas-menu-item" onClick={onCreateConditional}><GitBranch />Convert to conditional tree</Menu.Item>}
              </> : <>
                <Menu.Item className="canvas-menu-item" onClick={() => addConditionGroup(mutate, 'entry_conditions')}><GitBranch />Entry condition group</Menu.Item>
                <Menu.Item className="canvas-menu-item" onClick={() => addConditionGroup(mutate, 'exit_conditions')}><GitBranch />Exit condition group</Menu.Item>
                <Menu.Item className="canvas-menu-item" onClick={() => addConditionGroup(mutate, 'regime_filters')}><GitBranch />Regime filter group</Menu.Item>
                <Menu.Item className="canvas-menu-item" onClick={() => addExecutionLeg(mutate, 'EQUITY')}><CircleDot />Equity leg</Menu.Item>
              </>}
            </Menu.Popup></Menu.Positioner></Menu.Portal>
          </Menu.Root>
        </div>
        <label className={styles.search} htmlFor="canvas-block-search"><Search /><input id="canvas-block-search" name="canvas_block_search" ref={searchRef} value={query} onChange={event => setQuery(event.target.value)} placeholder="Find a block…" aria-label="Find a block" />{query && <button onClick={() => setQuery('')} aria-label="Clear search"><X /></button>}<kbd>Ctrl K</kbd></label>
        <div className={styles.treeControls}>
          <button className={`${styles.secondaryButton} ${styles.viewToggle}`} onClick={() => setView(current => current === 'canvas' ? 'outline' : 'canvas')} aria-label={view === 'canvas' ? 'Outline' : 'Diagram'}>{view === 'canvas' ? <List /> : <GitBranch />}<span>{view === 'canvas' ? 'Outline' : 'Diagram'}</span></button>
          <button className={styles.secondaryButton} onClick={() => setExpanded(Object.fromEntries(Object.keys(document.nodes).map(id => [id, true])))} title="Expand all"><UnfoldVertical /><span>Expand</span></button>
          <button className={styles.secondaryButton} onClick={() => setExpanded(Object.fromEntries(Object.keys(document.nodes).map(id => [id, false])))} title="Collapse all"><FoldVertical /><span>Collapse</span></button>
          <button className={styles.secondaryButton} onClick={() => setView(current => current === 'json' ? 'canvas' : 'json')} aria-label={view === 'json' ? 'Close JSON Spec' : 'View JSON Spec'} title="JSON Spec"><FileJson /></button>
          <button className={styles.toolButton} onClick={() => setInspectorOpen(open => !open)} aria-label={inspectorOpen ? 'Close inspector' : 'Open inspector'} title="Inspector">{inspectorOpen ? <PanelRightClose /> : <PanelRightOpen />}</button>
        </div>
      </div>

      {!isNoticeDismissed && (
        <div className={styles.semanticNotice}>
          <Info />
          <span>{isConditional ? 'Conditional allocation rules · evaluated on completed daily sessions.' : isPortfolio ? 'Target portfolio weights and cash reserve must total 100%.' : 'Live Strategy Flow — Click any block to inspect or adjust parameters.'}</span>
          <button
            type="button"
            onClick={() => setIsNoticeDismissed(true)}
            className={styles.noticeClose}
            aria-label="Dismiss notice"
            title="Dismiss notice"
          >
            <X />
          </button>
        </div>
      )}

      <StrategyCanvasContext.Provider value={{ strategy, document, actions, draggingId, setDraggingId }}>
      <div className={styles.workspace}>
        <div className={`${styles.canvas} ${view !== 'canvas' ? styles.alternateView : ''}`} aria-label={view === 'canvas' ? 'Interactive strategy diagram' : view === 'outline' ? 'Strategy outline' : 'JSON Spec'}>
            {view === 'json' ? <pre className={styles.irView}>{JSON.stringify(strategy, null, 2)}</pre> : view === 'outline' ? <OutlineTree onSelect={select} /> : <ReactFlow
              nodes={nodes}
              edges={graph.edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              onNodesChange={onNodesChange}
              onNodeClick={(_, node) => select(node.id, true)}
              onPaneClick={() => select(null)}
              nodesDraggable={false}
              nodesConnectable={false}
              nodesFocusable
              edgesFocusable={false}
              deleteKeyCode={null}
              minZoom={0.25}
              maxZoom={1.5}
              panOnDrag
              panOnScroll
              panOnScrollMode={PanOnScrollMode.Free}
              zoomOnScroll={false}
              zoomOnPinch
              zoomOnDoubleClick={false}
              onMoveEnd={(_, viewport) => setZoom(Math.round(viewport.zoom * 100))}
              attributionPosition="bottom-right"
            >
              <Background variant={BackgroundVariant.Dots} gap={18} size={1.25} className={styles.dots} />
              {nodes.length > 14 && <MiniMap className={styles.minimap} pannable zoomable nodeStrokeWidth={3} />}
              <Panel position="bottom-left" className={styles.canvasControls}>
                <button aria-label="Zoom out" onClick={() => void flow.zoomOut({ duration: 180 })}><ZoomOut /></button>
                <button className={styles.zoomValue} onClick={() => void flow.zoomTo(1, { duration: 180 })}>{zoom}%</button>
                <button aria-label="Zoom in" onClick={() => void flow.zoomIn({ duration: 180 })}><ZoomIn /></button><span />
                <button aria-label="Fit entire strategy" onClick={() => void flow.fitView({ padding: 0.08, duration: 220, maxZoom: 1 })}><Maximize /></button>
              </Panel>
            </ReactFlow>}
          {query && matches.size === 0 && <div className={styles.noResults}><Search /><strong>No matching blocks</strong><button onClick={() => setQuery('')}>Clear search</button></div>}
        </div>
        {inspectorOpen && <aside className={styles.inspector}><Inspector /></aside>}
      </div>
      </StrategyCanvasContext.Provider>

      {portfolioWorkspace ?? (isPortfolio ? <PortfolioWorkspace strategy={strategy} onStrategyUpdated={next => commit(() => next)} /> : null)}

      {/* Plain-English Strategy Summary — collapsible panel toggled from the footer */}
      {ruleFlowOpen && (
        <div className={`${styles.summaryRibbon} ${styles.ruleFlowPanel}`}>
          <div className={styles.summaryRibbonText}>
            <span className={styles.summaryBadge}>Rule Flow</span>
            <span className={styles.summarySentence} title={plainEnglishSummary}>
              {plainEnglishSummary}
            </span>
          </div>
          <span className={styles.summaryHint}>Click any block to inspect or adjust</span>
        </div>
      )}

      <footer className={styles.footer}>
        <div className={styles.statusSummary}>
          <button
            type="button"
            className={styles.ruleFlowToggle}
            onClick={() => setRuleFlowOpen((open) => !open)}
            aria-expanded={ruleFlowOpen}
            title="Show plain-english rule flow summary"
          >
            <ChevronDown style={{ transform: ruleFlowOpen ? 'rotate(180deg)' : undefined }} />
            Rule Flow
          </button>
          {validationMessage ? <span className={styles.validationWarning}><ShieldAlert />{validationMessage}</span> : <span className={styles.validationGood}><Check />Rules synced</span>}
          {isConditional && <span>{conditionalCount} conditional blocks</span>}
          {support && <span className={support.status === 'SUPPORTED' ? styles.validationGood : styles.validationWarning}>{support.status === 'SUPPORTED' ? <Check /> : <ShieldAlert />}{support.status === 'SUPPORTED' ? 'Backtest ready' : 'Check required rules'}</span>}
        </div>
        <div className={styles.canvasHint}><Minus />Click block to edit · Drag to pan · Pinch to zoom</div>
      </footer>
      {notice && <div className={styles.toast} role="status"><Info /><span>{notice}</span><button onClick={() => setNotice(null)} aria-label="Dismiss notification"><X /></button></div>}
    </div>
  );
}

function findAllocation(root: any, id: string): any {
  const node = findConditional(root, id);
  if (!node || node.type !== 'allocation') throw new Error(`Allocation not found: ${id}`);
  return node;
}

function getValidationMessage(strategy: any, conditional: boolean, portfolio: boolean): string | null {
  if (conditional) {
    const rows = conditionalView(conditionalRootOf(strategy)!);
    for (const row of rows) {
      if (row.node.type === 'allocation') {
        if (row.node.assets.length === 0) return `Allocation ${row.id} needs at least one asset.`;
        const total = row.node.assets.reduce((sum, asset) => sum + Number(asset.target_weight), 0);
        const reserve = Number(portfolioPolicy(strategy)?.cash_reserve_weight || 0);
        if (Math.abs(total + reserve - 1) > 0.000001) return `Allocation ${row.id} plus cash reserve totals ${((total + reserve) * 100).toFixed(2)}%, expected 100%.`;
      }
    }
    return null;
  }
  if (portfolio && !isPortfolioBalanced(strategy)) return 'Asset weights and cash reserve must total 100%.';
  const isOptionsStrategy = Boolean(
    strategy?.market?.asset_class === 'OPTIONS' ||
      (Array.isArray(strategy?.execution?.legs) && strategy.execution.legs.length > 0)
  );
  if (!portfolio && !isOptionsStrategy && !(strategy.entry_conditions || []).length) {
    return 'At least one entry condition is required for scalar execution.';
  }
  return null;
}

function OutlineTree({ onSelect }: { onSelect: (id: string, inspector?: boolean) => void }) {
  const { document, actions } = useStrategyCanvas();
  function branch(id: string, depth: number): React.ReactNode {
    const node = document.nodes[id];
    if (!node) return null;
    return <div key={id}><div className={`outline-row outline-row--${node.kind}`} style={{ '--depth': depth } as React.CSSProperties}>
      {node.children.length ? <button className="outline-disclosure" aria-label={node.expanded ? `Collapse ${node.title}` : `Expand ${node.title}`} onClick={() => actions.toggle(id)}>{node.expanded ? <ChevronDown /> : <ChevronRight />}</button> : <span className="outline-disclosure" />}
      <button className="outline-select" onClick={() => onSelect(id, true)}><GitBranch /><span>{node.title}<small>{node.subtitle}</small></span></button>
    </div>{node.expanded && node.children.map((child: string) => branch(child, depth + 1))}</div>;
  }
  return <div className="strategy-outline" aria-label="Readable strategy tree">{branch('strategy', 0)}</div>;
}
