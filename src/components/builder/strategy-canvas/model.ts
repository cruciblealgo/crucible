export type CanvasNodeKind =
  | 'root' | 'market' | 'weight' | 'asset' | 'conditionGroup' | 'condition'
  | 'timeframe' | 'legs' | 'leg' | 'risk' | 'supervisor' | 'rebalance'
  | 'capital' | 'execution' | 'pairModel' | 'pairRisk' | 'unsupported'
  | 'conditionalIf' | 'conditionalElse' | 'allocationGroup';

export interface CanvasNode {
  id: string;
  parentId: string | null;
  kind: CanvasNodeKind;
  children: string[];
  expanded: boolean;
  path?: string;
  index?: number;
  conditionIndex?: number;
  conditionalParentId?: string;
  title: string;
  subtitle?: string;
  tone?: 'neutral' | 'blue' | 'green' | 'amber' | 'rose';
  unsupported?: boolean;
}

export interface StrategyCanvasDocument {
  conditionalRoot?: any;
  mode: 'portfolio' | 'strategy';
  nodes: Record<string, CanvasNode>;
  signature: string;
  selectedId?: string | null;
}

export interface HistoryEntry {
  past: any[];
  present: any;
  future: any[];
}

export const ROOT_ID = 'strategy';
export const supportedOperators = ['GREATER_THAN', 'LESS_THAN', 'EQUALS', 'CROSSES_ABOVE', 'CROSSES_BELOW', 'BETWEEN', 'ABOVE_BY_PCT', 'BELOW_BY_PCT', 'PULLBACK_TOUCH'] as const;
export const supportedIndicators = ['PRICE', 'EMA', 'SMA', 'RSI', 'VWAP', 'SUPERTREND', 'MACD', 'BOLLINGER', 'ADX', 'ATR', 'VOLUME', 'FIBONACCI'] as const;
export const indicatorDefaults: Record<string, Record<string, number>> = {
  PRICE: {}, EMA: { period: 21 }, SMA: { period: 20 }, RSI: { period: 14 }, VWAP: {},
  SUPERTREND: { period: 10, multiplier: 3 }, MACD: { fast: 12, slow: 26, signal: 9 },
  BOLLINGER: { period: 20, std_dev: 2 }, ADX: { period: 14 }, ATR: { period: 14 },
  VOLUME: { period: 20 }, FIBONACCI: { ratio: 0.618, level: 1, lookback: 20 },
};

import { conditionalRootOf, conditionalView, conditionalLabel, portfolioPolicy } from './conditional-tree';

export function resolvedStrategy(strategy: any): any {
  return strategy?.resolved_strategy || strategy?.strategy_ir || strategy || {};
}

export function strategyName(strategy: any): string {
  return resolvedStrategy(strategy)?.meta?.name || resolvedStrategy(strategy)?.strategy_name || resolvedStrategy(strategy)?.strategyName || 'Untitled strategy';
}

export function isPairsStrategy(strategy: any): boolean {
  const source = resolvedStrategy(strategy);
  const archetype = String(source?.meta?.archetype || source?.identified_archetype || '');
  return Boolean(source?.pairs_config || source?.leg_a_symbol || source?.leg_b_symbol || ['PAIRS', 'STAT_ARB', 'ARBITRAGE'].some(value => archetype.includes(value)) || (source?.market?.symbols?.length >= 2 && !Array.isArray(source?.portfolio_assets)));
}

export function conditionLabel(condition: any): string {
  if (!condition) return 'Missing condition';
  const params = Object.entries(condition.params || {}).filter(([, value]) => typeof value === 'number').map(([key, value]) => `${key} ${value}`).join(', ');
  const compare = typeof condition.compare_to === 'object' && condition.compare_to !== null
    ? `${condition.compare_to.indicator}${condition.compare_to.params?.period ? `(${condition.compare_to.params.period})` : ''}`
    : String(condition.compare_to ?? 'unset');
  return `${condition.indicator}${params ? ` (${params})` : ''} ${String(condition.operator || '').replaceAll('_', ' ').toLowerCase()} ${compare}`;
}

export function executionLegLabel(leg: any): string {
  const strikeBase = leg?.strike_selection?.mode || leg?.strike_mode || (leg?.strike !== undefined ? String(leg.strike) : leg?.strike_price !== undefined ? String(leg.strike_price) : 'SPOT');
  const strike = leg?.offset_steps ? `${strikeBase} (${leg.offset_steps > 0 ? `+${leg.offset_steps}` : leg.offset_steps})` : strikeBase;
  const instrument = leg?.instrument_type || (leg?.option_type ? `${leg.option_type} OPTION` : leg?.leg_type || 'EQUITY');
  const expiry = leg?.expiry_preference || leg?.expiry;
  return `${leg?.action || 'BUY'} ${instrument} · ${strike}${expiry ? ` · ${String(expiry).replaceAll('_', ' ')}` : ''}`;
}

function addNode(nodes: Record<string, CanvasNode>, node: CanvasNode): void {
  nodes[node.id] = node;
  if (node.parentId) nodes[node.parentId]?.children.push(node.id);
}

function makeNode(id: string, parentId: string | null, kind: CanvasNodeKind, title: string, options: Partial<CanvasNode> = {}): CanvasNode {
  return { id, parentId, kind, title, children: [], expanded: true, ...options };
}

function addConditionGroups(nodes: Record<string, CanvasNode>, rootId: string, field: 'entry_conditions' | 'exit_conditions' | 'regime_filters', blocks: any[], title: string): void {
  blocks?.forEach((block, blockIndex) => {
    const groupId = `${field}-${blockIndex}`;
    addNode(nodes, makeNode(groupId, rootId, 'conditionGroup', `${title} · ${block.logic || 'AND'}`, {
      path: field, index: blockIndex, subtitle: block.direction ? `${block.direction} · ${block.conditions?.length || 0} conditions` : `${block.conditions?.length || 0} conditions`, tone: 'blue',
    }));
    block.conditions?.forEach((condition: any, conditionIndex: number) => {
      addNode(nodes, makeNode(`${groupId}-condition-${conditionIndex}`, groupId, 'condition', conditionLabel(condition), {
        path: field, index: blockIndex, conditionIndex, subtitle: `Condition ${conditionIndex + 1}`, tone: 'blue',
      }));
    });
  });
}

export function buildStrategyDocument(strategy: any): StrategyCanvasDocument {
  const source = resolvedStrategy(strategy);
  const nodes: Record<string, CanvasNode> = {};
  const isPortfolio = Array.isArray(source.portfolio_assets) || source.config_type === 'PORTFOLIO_REBALANCE' || source.market_segment === 'etfs' || source.schema_version === 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1';
  nodes[ROOT_ID] = makeNode(ROOT_ID, null, 'root', strategyName(source), {
    subtitle: isPortfolio ? conditionalRootOf(source) ? 'Conditional-allocation portfolio' : 'Fixed-allocation portfolio' : isPairsStrategy(source) ? 'Pairs strategy' : 'Trading strategy',
  });

  if (isPortfolio) {
    if (conditionalRootOf(source)) {
      const conditionalRoot = conditionalRootOf(source)!;
      const conditionalRows = conditionalView(conditionalRoot);
      for (const row of conditionalRows) {
        const conditional = row.node;
        addNode(nodes, makeNode(row.id, row.parentId || ROOT_ID, conditional.type === 'if' ? 'conditionalIf' : row.branch === 'else' ? 'conditionalElse' : 'allocationGroup', conditionalLabel(conditional), {
          path: `conditional_root/${row.id}`, subtitle: conditional.type === 'if' ? `${row.branch === 'else' ? 'ELSE · ' : ''}${'listing_id' in conditional.condition ? conditional.condition.listing_id : conditional.condition.series_id}` : `${conditional.assets.length} target assets`, tone: conditional.type === 'if' ? 'blue' : row.branch === 'else' ? 'amber' : 'green',
        }));
        if (conditional.type === 'allocation') conditional.assets.forEach((asset: any, index: number) => {
          addNode(nodes, makeNode(`${row.id}-asset-${index}`, row.id, 'asset', `${asset.symbol || asset.listing_id} · ${Number(asset.target_weight) * 100}%`, {
            path: `conditional_root/${row.id}/assets/${index}`, index, conditionalParentId: row.id, subtitle: 'Fixed target in this branch', tone: 'neutral',
          }));
        });
      }
      addNode(nodes, makeNode('rebalance', ROOT_ID, 'rebalance', `Rebalance · ${source.rebalance_cadence || portfolioPolicy(source)?.cadence || 'MONTHLY'}`, { path: 'rebalance', subtitle: `±${Number(source.drift_tolerance_pct ?? Number(portfolioPolicy(source)?.drift_tolerance_weight || 0.05) * 100)}% drift corridor`, tone: 'amber' }));
      addNode(nodes, makeNode('capital', ROOT_ID, 'capital', `Capital · ${Number(source.risk_management?.initial_capital || 500000).toLocaleString('en-IN')}`, { path: 'risk_management.initial_capital', subtitle: 'Conditional target sizing', tone: 'green' }));
      addNode(nodes, makeNode('portfolio-execution', ROOT_ID, 'execution', 'Verified conditional research', { path: 'portfolio_execution', subtitle: 'Branch evidence · saved revision · immutable release', tone: 'neutral' }));
      return { mode: 'portfolio', conditionalRoot, nodes, signature: JSON.stringify(source) };
    }
    const assets = Array.isArray(source.portfolio_assets) ? source.portfolio_assets : [];
    addNode(nodes, makeNode('weights', ROOT_ID, 'weight', 'Weight · Specified', {
      path: 'portfolio_assets', subtitle: `${assets.length} assets · target weights`, tone: 'green',
    }));
    assets.forEach((asset: any, index: number) => {
      const symbol = String(asset.sym || asset.symbol || asset.tradingsymbol || asset.listing_id || `Asset ${index + 1}`);
      addNode(nodes, makeNode(`asset-${index}`, 'weights', 'asset', `${symbol} · ${Number(asset.weightPct ?? asset.weight ?? 0)}%`, {
        path: 'portfolio_assets', index, subtitle: asset.name || asset.category || 'Portfolio holding', tone: 'neutral',
      }));
    });
    addNode(nodes, makeNode('rebalance', ROOT_ID, 'rebalance', `Rebalance · ${source.rebalance_cadence || portfolioPolicy(source)?.cadence || 'MONTHLY'}`, {
      path: 'rebalance', subtitle: `±${Number(source.drift_tolerance_pct ?? Number(portfolioPolicy(source)?.drift_tolerance_weight || 0.05) * 100)}% drift corridor`, tone: 'amber',
    }));
    addNode(nodes, makeNode('capital', ROOT_ID, 'capital', `Capital · ${Number(source.risk_management?.initial_capital || 500000).toLocaleString('en-IN')}`, {
      path: 'risk_management.initial_capital', subtitle: `Cash reserve ${Number(portfolioPolicy(source)?.cash_reserve_weight || 0) * 100}%`, tone: 'green',
    }));
    addNode(nodes, makeNode('portfolio-execution', ROOT_ID, 'execution', 'Verified research & broker handoff', {
      path: 'portfolio_execution', subtitle: 'Saved revision · immutable release · explicit review', tone: 'neutral',
    }));
    if (source.trend_shield_enabled || source.macro_trigger) {
      addNode(nodes, makeNode('unsupported-portfolio-condition', ROOT_ID, 'unsupported', 'Conditional allocation requires dedicated rule tree', {
        subtitle: 'Trend shields and macro triggers require conditional IF/ELSE portfolio rules.', tone: 'amber', unsupported: true,
      }));
    }
  } else {
    const symbols = source.market?.symbols || [source.market?.symbol || source.symbol || 'Not set'];
    addNode(nodes, makeNode('market', ROOT_ID, 'market', `Universe · ${symbols.join(' / ')}`, {
      path: 'market', subtitle: `${source.market?.exchange || 'Exchange not set'} · ${source.market?.asset_class || 'Asset class not set'}`, tone: 'neutral',
    }));
    if (isPairsStrategy(source)) {
      addNode(nodes, makeNode('pair-model', 'market', 'pairModel', `Spread · ±${Number(source.pairs_config?.entry_zscore ?? 2)}σ entry`, {
        path: 'pairs_config', subtitle: `${source.pairs_config?.hedge_ratio_mode || 'DYNAMIC_KALMAN'} · ${Number(source.pairs_config?.zscore_lookback ?? 60)}-bar lookback`, tone: 'blue',
      }));
      addNode(nodes, makeNode('pair-risk', 'pair-model', 'pairRisk', `Exit · Z → ${Number(source.pairs_config?.exit_zscore ?? 0)}σ`, {
        path: 'pairs_config', subtitle: `Structural stop |Z| ≥ ${Number(source.pairs_config?.stop_loss_zscore ?? 3.5)}σ`, tone: 'rose',
      }));
    }
    addNode(nodes, makeNode('timeframe', ROOT_ID, 'timeframe', `Timeframe · ${source.timeframe?.candle_interval || source.timeframe || '15m'}`, {
      path: 'timeframe', subtitle: source.timeframe?.mandatory_square_off ? `Intraday · square off ${source.timeframe.mandatory_square_off}` : 'Overnight holding allowed', tone: 'neutral',
    }));
    addConditionGroups(nodes, ROOT_ID, 'entry_conditions', source.entry_conditions || [], 'Entry');
    addConditionGroups(nodes, ROOT_ID, 'regime_filters', source.regime_filters || [], 'Regime');
    const legs = source.execution_legs || source.legs || source.execution?.legs || [];
    addNode(nodes, makeNode('execution-legs', ROOT_ID, 'legs', isPairsStrategy(source) ? 'Execution · synchronized pair legs' : `Execution · ${legs.length || 0} ${legs.length === 1 ? 'leg' : 'legs'}`, {
      path: 'execution_legs', subtitle: 'Order and margin sequencing', tone: 'green',
    }));
    legs.forEach((leg: any, index: number) => {
      addNode(nodes, makeNode(`leg-${index}`, 'execution-legs', 'leg', executionLegLabel(leg), {
        path: 'execution_legs', index, subtitle: `Lots ${leg.lots ?? leg.lot_multiplier ?? 1} · ${leg.order_type || 'MARKET'} · priority ${leg.margin_sequence_priority ?? 1}`, tone: leg.action === 'SELL' ? 'rose' : 'green',
      }));
    });
    addConditionGroups(nodes, 'execution-legs', 'exit_conditions', source.exit_conditions || [], 'Exit');
    const risk = source.risk_management || source.risk || {};
    const stopVal = risk.stop_loss?.value ?? risk.stop_loss_pct ?? risk.combined_stop_loss_pct ?? 'Not set';
    const targetVal = risk.target_profit?.value ?? risk.take_profit_pct ?? risk.combined_target_profit_pct ?? 'not set';
    addNode(nodes, makeNode('risk', ROOT_ID, 'risk', `Risk · ${stopVal === 'Not set' ? 'Not set' : `${stopVal}%`} stop`, {
      path: 'risk_management', subtitle: `Target ${targetVal === 'not set' ? 'not set' : `${targetVal}%`} · position ${risk.position_size_value ?? risk.position_size_lots ?? 1}`, tone: 'rose',
    }));
    if (source.exit_rules?.length) {
      addNode(nodes, makeNode('exit-rules', 'risk', 'unsupported', `${source.exit_rules.length} stateful exit ${source.exit_rules.length === 1 ? 'rule' : 'rules'}`, {
        path: 'exit_rules', subtitle: 'Saved in strategy spec; standard exit rules apply during simulation.', tone: 'amber', unsupported: true,
      }));
    }
    addNode(nodes, makeNode('supervisor', ROOT_ID, 'supervisor', `Account Safeguards · ${source.supervisor_limits?.auto_kill_switch_drawdown_pct ?? 25}% drawdown`, {
      path: 'supervisor_limits', subtitle: `${source.supervisor_limits?.max_open_positions ?? 3} open positions · ${source.supervisor_limits?.cooldown_after_sl_minutes ?? 5} min cooldown`, tone: 'amber',
    }));
  }

  return { mode: isPortfolio ? 'portfolio' : 'strategy', nodes, signature: JSON.stringify(source) };
}

/** Build a live plain-English one-line summary of the active strategy rules. */
export function buildPlainEnglishSummaryRibbon(strategy: any): string {
  const source = resolvedStrategy(strategy);
  const isPortfolio = Array.isArray(source.portfolio_assets) || source.config_type === 'PORTFOLIO_REBALANCE' || source.market_segment === 'etfs' || source.schema_version === 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1';

  if (isPortfolio) {
    const cadence = source.rebalance_cadence || portfolioPolicy(source)?.cadence || 'MONTHLY';
    const drift = Number(source.drift_tolerance_pct ?? Number(portfolioPolicy(source)?.drift_tolerance_weight || 0.05) * 100);
    const cond = conditionalRootOf(source);
    if (cond) {
      return `IF ${conditionalLabel(cond).replace(/^IF\s+/i, '')} -> ALLOCATE branch targets -> REBALANCE ${cadence} (±${drift}% drift)`;
    }
    const assets = Array.isArray(source.portfolio_assets) ? source.portfolio_assets : [];
    const allocText = assets.length > 0
      ? assets.slice(0, 4).map((a: any) => `${Number(a.weightPct ?? a.weight ?? 0)}% ${a.sym || a.symbol || 'ASSET'}`).join(' + ')
      : 'Target ETF weights';
    return `HOLD ${allocText}${assets.length > 4 ? ` + ${assets.length - 4} more` : ''} -> REBALANCE ${cadence} (±${drift}% drift)`;
  }

  const sym = source.market?.symbols?.[0] || source.market?.symbol || source.symbol || 'EQUITY';
  const tf = source.timeframe?.candle_interval || (typeof source.timeframe === 'string' ? source.timeframe : '15m');
  const groups = Array.isArray(source.entry_conditions) ? source.entry_conditions : [];
  const entryConditions: string[] = [];
  for (const g of groups) {
    const logic = g?.logic || 'AND';
    const parts = (g?.conditions || []).map((c: any) => conditionLabel(c));
    if (parts.length > 0) entryConditions.push(parts.join(` ${logic} `));
  }
  const ifPart = entryConditions.length > 0 ? `IF ${entryConditions.join(' AND ')}` : `IF Signal triggers on ${sym} (${tf})`;

  const firstLeg = (source.execution_legs || source.legs || source.execution?.legs || [])[0];
  const action = firstLeg?.action === 'SELL' ? 'Short' : 'Long';
  const sizeVal = source.risk_management?.position_size_value ?? source.risk_management?.position_size_lots ?? 1;
  const enterPart = `ENTER ${action} ${sym} (${tf}, size ${sizeVal})`;

  const risk = source.risk_management || {};
  const exitCond = source.exit_condition || {};
  const tp = risk.target_profit?.value ?? risk.take_profit_pct ?? exitCond.take_profit_pct;
  const sl = risk.stop_loss?.value ?? risk.stop_loss_pct ?? exitCond.stop_loss_pct;
  const exitBits: string[] = [];
  if (tp != null && Number(tp) > 0) exitBits.push(`+${tp}% Target`);
  if (sl != null && Number(sl) > 0) exitBits.push(`-${sl}% Stop`);
  if (source.timeframe?.mandatory_square_off) exitBits.push(`EOD ${source.timeframe.mandatory_square_off}`);
  const exitPart = exitBits.length > 0 ? `EXIT on ${exitBits.join(' or ')}` : 'EXIT on signal reversal';

  return `${ifPart} -> ${enterPart} -> ${exitPart}`;
}

export function clone<T>(value: T): T {
  return structuredClone(value);
}


export function setNodeExpanded(document: StrategyCanvasDocument, id: string, expanded?: boolean): StrategyCanvasDocument {
  const node = document.nodes[id];
  if (!node) return document;
  return { ...document, nodes: { ...document.nodes, [id]: { ...node, expanded: expanded ?? !node.expanded } } };
}

export function setAllExpanded(document: StrategyCanvasDocument, expanded: boolean): StrategyCanvasDocument {
  return { ...document, nodes: Object.fromEntries(Object.entries(document.nodes).map(([id, node]) => [id, { ...node, expanded }])) };
}

export function documentMatches(document: StrategyCanvasDocument, query: string): Set<string> {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return new Set(Object.keys(document.nodes));
  const matches = new Set<string>();
  for (const node of Object.values(document.nodes)) {
    if (`${node.title} ${node.subtitle || ''} ${node.kind}`.toLowerCase().includes(normalized)) {
      matches.add(node.id);
      let parentId = node.parentId;
      while (parentId) { matches.add(parentId); parentId = document.nodes[parentId]?.parentId || null; }
    }
  }
  return matches;
}
