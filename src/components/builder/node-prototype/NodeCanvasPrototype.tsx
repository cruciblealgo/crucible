'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Background,
  BackgroundVariant,
  MiniMap,
  Panel,
  PanOnScrollMode,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type NodeChangeset,
} from '@xyflow/react';
import '@xyflow/react/style.css';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  CircleDot,
  FoldVertical,
  GitBranch,
  List,
  Info,
  Maximize,
  Minus,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Redo2,
  RotateCcw,
  Scale,
  Search,
  Undo2,
  UnfoldVertical,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Menu } from '@base-ui/react/menu';
import StrategyNode from './StrategyNode';
import TreeEdge from './TreeEdge';
import NodeInspector from './NodeInspector';
import StrategyOutline from './StrategyOutline';
import { PrototypeContext, type PrototypeActions } from './PrototypeContext';
import { layoutTree } from './layout';
import {
  allocationTotal,
  createSampleTree,
  duplicateSubtree,
  equalizeGroup,
  insertNode,
  moveBeforeSibling,
  removeSubtree,
  reorderNode,
  ROOT_ID,
  searchMatches,
  setAllExpanded,
  toggleExpanded,
  updateNode,
  validateTree,
  type PrototypeHistory,
  type PrototypeNode,
  type PrototypeTree,
} from './model';
import styles from './node-prototype.module.css';

const nodeTypes = { strategy: StrategyNode };
const edgeTypes = { tree: TreeEdge };

function initialHistory(): PrototypeHistory {
  return { past: [], present: createSampleTree(), future: [] };
}

export default function NodeCanvasPrototype() {
  return <ReactFlowProvider><PrototypeWorkspace /></ReactFlowProvider>;
}

function PrototypeWorkspace() {
  const flow = useReactFlow();
  const [history, setHistory] = useState<PrototypeHistory>(initialHistory);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'canvas' | 'outline'>('canvas');
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [zoom, setZoom] = useState(85);
  const [notice, setNotice] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const idCounter = useRef(0);
  const draftBeforeEdit = useRef<PrototypeTree | null>(null);
  const tree = history.present;
  const matches = useMemo(() => searchMatches(tree, query), [tree, query]);
  const graph = useMemo(() => layoutTree(tree, matches), [tree, matches]);
  const nodes = useMemo(() => graph.nodes.map((node) => ({ ...node, selected: node.id === selectedId })), [graph, selectedId]);
  const edges = graph.edges;
  const selectedNode = selectedId ? tree.nodes[selectedId] : undefined;
  const issues = useMemo(() => validateTree(tree), [tree]);
  const nextId = useCallback(() => `draft-${++idCounter.current}`, []);

  const commitTree = useCallback((mutate: (tree: PrototypeTree) => PrototypeTree) => {
    setHistory((current) => {
      const next = mutate(current.present);
      if (next === current.present) return current;
      return { past: [...current.past.slice(-49), current.present], present: next, future: [] };
    });
  }, []);

  const patch = useCallback((id: string, value: Partial<PrototypeNode>) => {
    setHistory((current) => {
      if (!draftBeforeEdit.current) draftBeforeEdit.current = current.present;
      return { ...current, present: updateNode(current.present, id, value) };
    });
  }, []);

  const commit = useCallback(() => {
    const before = draftBeforeEdit.current;
    draftBeforeEdit.current = null;
    if (!before) return;
    setHistory((current) => {
      if (JSON.stringify(before) === JSON.stringify(current.present)) return current;
      return { past: [...current.past.slice(-49), before], present: current.present, future: [] };
    });
  }, []);

  const patchAndCommit = useCallback((id: string, value: Partial<PrototypeNode>) => {
    draftBeforeEdit.current = null;
    commitTree((current) => updateNode(current, id, value));
  }, [commitTree]);

  const undo = useCallback(() => {
    draftBeforeEdit.current = null;
    setHistory((current) => {
      const previous = current.past.at(-1);
      if (!previous) return current;
      return { past: current.past.slice(0, -1), present: previous, future: [current.present, ...current.future] };
    });
  }, []);

  const redo = useCallback(() => {
    draftBeforeEdit.current = null;
    setHistory((current) => {
      const next = current.future[0];
      if (!next) return current;
      return { past: [...current.past, current.present], present: next, future: current.future.slice(1) };
    });
  }, []);

  const select = useCallback((id: string | null, showInspector = false) => {
    setSelectedId(id);
    if (showInspector && id) setInspectorOpen(true);
  }, []);

  const insert = useCallback((parentId: string, kind: 'condition' | 'asset' | 'weight') => {
    let createdId = parentId;
    commitTree((current) => {
      const result = insertNode(current, parentId, kind, nextId);
      createdId = result.id;
      return result.tree;
    });
    select(createdId, true);
    setNotice(`${kind === 'condition' ? 'Condition' : kind === 'asset' ? 'Asset' : 'Weight group'} added to the local draft.`);
  }, [commitTree, nextId, select]);

  const remove = useCallback((id: string) => {
    if (id === ROOT_ID) return;
    commitTree((current) => removeSubtree(current, id));
    setSelectedId(null);
    setNotice('Branch removed. Undo is available.');
  }, [commitTree]);

  const duplicate = useCallback((id: string) => {
    let createdId = id;
    commitTree((current) => {
      const result = duplicateSubtree(current, id, nextId);
      createdId = result.id;
      return result.tree;
    });
    select(createdId, true);
    setNotice('Branch duplicated with new local node IDs.');
  }, [commitTree, nextId, select]);

  const actions = useMemo<PrototypeActions>(() => ({
    patch,
    patchAndCommit,
    commit,
    toggle: (id) => setHistory((current) => ({ ...current, present: toggleExpanded(current.present, id) })),
    insert,
    remove,
    duplicate,
    equalize: (id) => commitTree((current) => equalizeGroup(current, id)),
    dragStart: (event, id) => {
      setDraggingId(id);
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', id);
    },
    dragEnd: () => setDraggingId(null),
    dropBefore: (siblingId) => {
      if (draggingId) commitTree((current) => moveBeforeSibling(current, draggingId, siblingId));
      setDraggingId(null);
    },
    draggingId,
    select,
  }), [patch, patchAndCommit, commit, insert, remove, duplicate, commitTree, draggingId, select]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const modifier = event.ctrlKey || event.metaKey;
      const isTyping = (target?.matches('input, textarea, [contenteditable="true"]') && !modifier) || Boolean(target?.closest('[role="menu"], [role="dialog"]'));
      if (isTyping) return;
      if (modifier && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo(); else undo();
      } else if (modifier && event.key.toLowerCase() === 'y') {
        event.preventDefault(); redo();
      } else if (modifier && event.key.toLowerCase() === 'k') {
        event.preventDefault(); searchRef.current?.focus();
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId) {
        event.preventDefault(); remove(selectedId);
      } else if (event.key === 'Escape') {
        setSelectedId(null); setInspectorOpen(false); setQuery('');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo, remove, selectedId]);

  useEffect(() => {
    const compact = window.innerWidth < 760;
    void flow.setViewport({ x: compact ? 10 : 24, y: 16, zoom: compact ? 0.52 : 0.85 });
  }, [flow]);

  const onNodesChange = useCallback((changes: NodeChangeset<(typeof nodes)[number]>) => {
    const selection = changes.toArray().find((change) => change.type === 'select' && change.selected);
    if (selection && selection.type === 'select') select(selection.id, false);
  }, [select]);

  const defaultParent = selectedNode?.kind === 'weight' || selectedNode?.kind === 'else' ? selectedNode.id : 'weight-root';
  const counts = useMemo(() => ({
    conditions: Object.values(tree.nodes).filter((node) => node.kind === 'condition').length,
    assets: Object.values(tree.nodes).filter((node) => node.kind === 'asset').length,
  }), [tree.nodes]);

  return (
    <div className={styles.prototype}>
      <header className={styles.header}>
        <div className={styles.headerTitle}>
          <Link href="/builder" className={styles.backButton} aria-label="Back to Strategy Studio"><ArrowLeft /></Link>
          <div><div className={styles.breadcrumb}>Strategy Studio <span>/</span> Nodes prototype</div><h1>Strategy canvas</h1></div>
          <span className={styles.prototypeBadge}>Prototype</span>
        </div>
        <div className={styles.headerActions}>
          <button className={styles.secondaryButton} onClick={() => { setHistory({ past: [...history.past, tree], present: createSampleTree(), future: [] }); setSelectedId(null); setNotice('Sample strategy restored. Your previous local draft can be recovered with Undo.'); }}><RotateCcw />Reset example</button>
          <Link href="/builder" className={styles.primaryButton}>Back to Studio</Link>
        </div>
      </header>

      <div className={styles.toolbar}>
        <div className={styles.historyControls}>
          <button className={styles.toolButton} onClick={undo} disabled={!history.past.length} title="Undo (Ctrl/⌘ Z)" aria-label="Undo"><Undo2 /></button>
          <button className={styles.toolButton} onClick={redo} disabled={!history.future.length} title="Redo (Ctrl/⌘ Shift Z)" aria-label="Redo"><Redo2 /></button>
          <span className={styles.toolbarDivider} />
          <Menu.Root>
            <Menu.Trigger className={styles.addButton}><Plus />Add block<ChevronDown /></Menu.Trigger>
            <Menu.Portal><Menu.Positioner sideOffset={6} align="start"><Menu.Popup className="node-menu-popup">
              <Menu.Item className="node-menu-item" onClick={() => insert(defaultParent, 'condition')}><GitBranch />Condition</Menu.Item>
              <Menu.Item className="node-menu-item" onClick={() => insert(defaultParent, 'asset')}><CircleDot />Asset</Menu.Item>
              <Menu.Item className="node-menu-item" onClick={() => insert(defaultParent, 'weight')}><Scale />Weight group</Menu.Item>
            </Menu.Popup></Menu.Positioner></Menu.Portal>
          </Menu.Root>
        </div>
        <label className={styles.search}><Search /><input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a block…" aria-label="Find a block" />{query && <button onClick={() => setQuery('')} aria-label="Clear search"><X /></button>}<kbd>Ctrl K</kbd></label>
        <div className={styles.treeControls}>
          <button className={`${styles.secondaryButton} ${styles.viewToggle}`} onClick={() => setView((current) => current === 'canvas' ? 'outline' : 'canvas')} title={view === 'canvas' ? 'Open readable outline' : 'Open diagram'} aria-label={view === 'canvas' ? 'Outline' : 'Diagram'}>{view === 'canvas' ? <List /> : <GitBranch />}<span>{view === 'canvas' ? 'Outline' : 'Diagram'}</span></button>
          <button className={styles.secondaryButton} onClick={() => setHistory((current) => ({ ...current, present: setAllExpanded(current.present, true) }))} title="Expand all branches"><UnfoldVertical /><span>Expand</span></button>
          <button className={styles.secondaryButton} onClick={() => setHistory((current) => ({ ...current, present: setAllExpanded(current.present, false) }))} title="Collapse all branches"><FoldVertical /><span>Collapse</span></button>
          <button className={styles.toolButton} onClick={() => setInspectorOpen((open) => !open)} aria-label={inspectorOpen ? 'Close inspector' : 'Open inspector'} title="Inspector">{inspectorOpen ? <PanelRightClose /> : <PanelRightOpen />}</button>
        </div>
      </div>

      <div className={styles.notice}><Info /><span>Local sample data only. Edits do not change saved strategies, backtests, or deployment. Conditional US portfolios are not executable in the current engine.</span></div>

      <div className={styles.workspace}>
        <div className={`${styles.canvas} ${view === 'outline' ? styles.outlineView : ''}`} aria-label={view === 'canvas' ? 'Interactive strategy diagram' : 'Strategy outline'}>
          <PrototypeContext.Provider value={{ tree, actions }}>
          {view === 'outline' ? (
            <StrategyOutline onSelect={select} />
          ) : (
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              onNodesChange={onNodesChange}
              onNodeClick={(_, node) => select(node.id, true)}
              onPaneClick={() => { setSelectedId(null); }}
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
              <MiniMap className={styles.minimap} pannable zoomable nodeStrokeWidth={3} />
              <Panel position="bottom-left" className={styles.canvasControls}>
                <button aria-label="Zoom out" onClick={() => void flow.zoomOut({ duration: 180 })}><ZoomOut /></button>
                <button className={styles.zoomValue} onClick={() => void flow.zoomTo(1, { duration: 180 })} title="Reset zoom to 100%">{zoom}%</button>
                <button aria-label="Zoom in" onClick={() => void flow.zoomIn({ duration: 180 })}><ZoomIn /></button>
                <span />
                <button aria-label="Fit entire strategy" title="Fit entire strategy" onClick={() => void flow.fitView({ padding: 0.08, duration: 220, maxZoom: 1 })}><Maximize /></button>
              </Panel>
            </ReactFlow>
          )}
          </PrototypeContext.Provider>
          {query && matches.size === 0 && <div className={styles.noResults}><Search /><strong>No matching blocks</strong><span>Try a symbol, “weight”, “if”, or “asset”.</span><button onClick={() => setQuery('')}>Clear search</button></div>}
        </div>

        {inspectorOpen && <aside className={styles.inspector}>
          <NodeInspector node={selectedNode} onClose={() => setInspectorOpen(false)} onPatch={(id, value, immediate) => immediate ? patchAndCommit(id, value) : patch(id, value)} onCommit={commit} total={selectedId ? allocationTotal(tree, selectedId) : 100} onReorder={(id, direction) => commitTree((current) => reorderNode(current, id, direction))} onDuplicate={duplicate} onRemove={remove} />
        </aside>}
      </div>

      <footer className={styles.footer}>
        <div className={styles.statusSummary}>
          {issues.length ? <button onClick={() => setNotice(issues.join(' '))} className={styles.validationWarning}><Info />{issues.length} allocation {issues.length === 1 ? 'issue' : 'issues'}</button> : <span className={styles.validationGood}><Check />Draft structure valid</span>}
          <span>{counts.conditions} conditions</span><span>{counts.assets} asset blocks</span>
        </div>
        <div className={styles.canvasHint}><Minus />Drag to pan · Scroll to move · Pinch to zoom</div>
      </footer>
      {notice && <div className={styles.toast} role="status"><Info /><span>{notice}</span><button onClick={() => setNotice(null)} aria-label="Dismiss notification"><X /></button></div>}
    </div>
  );
}
