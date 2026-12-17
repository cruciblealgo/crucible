'use client';

import { AlertTriangle, ArrowDown, ArrowUp, Copy, MousePointer2, Plus, Trash2, X } from 'lucide-react';
import { useStrategyCanvas } from './context';
import { conditionLabel, isPairsStrategy, type CanvasNode } from './model';
import { addConditionGroup, addExecutionLeg, changeCondition, duplicateExecutionLeg, equalizePortfolio, normalizePortfolio } from './mutations';
import type { ReactNode } from 'react';
import { addConditionalAsset, conditionalRootOf, findConditional, insertConditionalIf, portfolioPolicy, setPortfolioPolicy, updateConditionalAsset, updateConditionalNode, withConditionalRoot } from './conditional-tree';

function updateRoot(draft: any, root: any) { withConditionalRoot(draft, root); }
function updatePolicy(draft: any, patch: Record<string, unknown>) {
  const canonical = draft.schema_version === 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1' || draft.schema_version === 'CRUCIBLE_PORTFOLIO_CASH_IR_V1';
  setPortfolioPolicy(draft, patch);
  if (!canonical) {
    if (patch.cadence !== undefined) draft.rebalance_cadence = patch.cadence;
    if (patch.drift_tolerance_weight !== undefined) draft.drift_tolerance_pct = Number(patch.drift_tolerance_weight) * 100;
  }
}

export default function Inspector() {
  const { document, actions } = useStrategyCanvas();
  const selectedId = document.selectedId;
  const node = selectedId ? document.nodes[selectedId] : undefined;

  if (!node) {
    return <div className="inspector-empty"><MousePointer2 /><h2>Select a block</h2><p>Click any block on the canvas to inspect or adjust its rules and parameters.</p></div>;
  }

  return (
    <section className="strategy-inspector" aria-label="Selected node inspector">
      <header><div><span>{node.kind === 'condition' ? 'Condition block' : node.kind === 'asset' ? 'Portfolio holding' : node.kind === 'leg' ? 'Execution leg' : node.kind === 'supervisor' ? 'Account safeguards' : 'Strategy block'}</span><h2>{node.title}</h2></div><button className="icon-button" aria-label="Close inspector" onClick={() => actions.select(null)}><X /></button></header>
      <div className="inspector-scroll">
        {node.kind === 'root' && <RootEditor />}
        {node.kind === 'market' && <MarketEditor />}
        {node.kind === 'timeframe' && <TimeframeEditor />}
        {node.kind === 'conditionGroup' && <ConditionGroupEditor node={node} />}
        {node.kind === 'condition' && <ConditionEditor node={node} />}
        {node.kind === 'leg' && <LegEditor node={node} />}
        {node.kind === 'legs' && <ExecutionEditor />}
        {node.kind === 'risk' && <RiskEditor />}
        {node.kind === 'supervisor' && <SupervisorEditor />}
        {node.kind === 'asset' && <AssetEditor node={node} />}
        {node.kind === 'weight' && <WeightEditor />}
        {node.kind === 'rebalance' && <RebalanceEditor />}
        {node.kind === 'capital' && <CapitalEditor />}
        {node.kind === 'pairModel' && <PairModelEditor />}
        {node.kind === 'pairRisk' && <PairRiskEditor />}
        {node.kind === 'unsupported' && <div className="inspector-warning"><AlertTriangle /><p>{node.subtitle}</p></div>}
        {node.kind === 'conditionalIf' && <ConditionalIfEditor node={node} />}
        {node.kind === 'conditionalElse' && <ConditionalElseEditor node={node} />}
        {node.kind === 'allocationGroup' && <AllocationGroupEditor node={node} />}
        {node.kind === 'execution' && <p className="inspector-hint">Research configuration and proposal review are available below the canvas. A fresh revision and immutable release are required after every semantic edit.</p>}
        {node.kind !== 'root' && <div className="inspector-actions">
          <button onClick={() => actions.reorder(node, -1)}><ArrowUp />Move up</button>
          <button onClick={() => actions.reorder(node, 1)}><ArrowDown />Move down</button>
          <button onClick={() => actions.duplicate(node)}><Copy />Duplicate</button>
          <button className="danger" onClick={() => actions.remove(node)}><Trash2 />Delete</button>
        </div>}
      </div>
    </section>
  );
}

function useEditor() { return useStrategyCanvas(); }
function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="inspector-field"><span>{label}</span>{children}</label>; }
function NumberInput({ value, onChange, ...props }: { value: number; onChange: (value: number) => void; min?: number; max?: number; step?: number; 'aria-label'?: string }) {
  return <input type="number" value={Number.isFinite(value) ? value : 0} onChange={event => onChange(Number(event.target.value))} {...props} />;
}
function RootEditor() {
  const { strategy, actions } = useEditor();
  return <><Field label="Strategy name"><input value={strategy.meta?.name || strategy.strategy_name || strategy.strategyName || ''} onChange={event => actions.mutate(draft => { draft.meta = draft.meta || {}; draft.meta.name = event.target.value; })} /></Field><Field label="Description"><textarea rows={4} value={strategy.meta?.description || strategy.plain_english_summary || ''} onChange={event => actions.mutate(draft => { draft.meta = draft.meta || {}; draft.meta.description = event.target.value; })} /></Field><p className="inspector-hint">Visual blocks stay synced with your strategy draft and rules. Any AI refinement updates this flow automatically.</p></>;
}
function MarketEditor() {
  const { strategy, actions } = useEditor();
  const symbols = strategy.market?.symbols || [strategy.symbol || ''];
  const isPair = isPairsStrategy(strategy);
  return <>
    {isPair ? <><Field label="Leg A symbol"><input value={symbols[0] || ''} onChange={event => actions.mutate(draft => { const value = event.target.value.toUpperCase(); draft.market.symbols = [value, symbols[1]]; draft.market.symbol = value; draft.pairs_config = draft.pairs_config || {}; draft.pairs_config.leg_a_symbol = value; })} /></Field><Field label="Leg B symbol"><input value={symbols[1] || ''} onChange={event => actions.mutate(draft => { const value = event.target.value.toUpperCase(); draft.market.symbols = [symbols[0], value]; draft.pairs_config = draft.pairs_config || {}; draft.pairs_config.leg_b_symbol = value; })} /></Field><button className="inspector-primary" onClick={() => actions.mutate(draft => { draft.market.symbols = [symbols[1], symbols[0]]; draft.market.symbol = symbols[1]; draft.pairs_config.leg_a_symbol = symbols[1]; draft.pairs_config.leg_b_symbol = symbols[0]; })}>Swap pair legs</button></> : <Field label="Underlying symbol"><input value={symbols[0] || ''} onChange={event => actions.mutate(draft => { const value = event.target.value.toUpperCase(); draft.market = draft.market || {}; draft.market.symbols = [value]; draft.market.symbol = value; draft.symbol = value; })} /></Field>}
    <Field label="Exchange"><select value={strategy.market?.exchange || 'NSE'} onChange={event => actions.mutate(draft => { draft.market.exchange = event.target.value; })}>{['NSE', 'BSE', 'NFO', 'BFO', 'NASDAQ', 'NYSE', 'NYSE_ARCA', 'NYSE_AMERICAN', 'BATS'].map(value => <option key={value}>{value}</option>)}</select></Field>
    <Field label="Asset class"><select value={strategy.market?.asset_class || 'EQUITY'} onChange={event => actions.mutate(draft => { draft.market.asset_class = event.target.value; })}>{['EQUITY', 'INDEX_OPTIONS', 'EQUITY_OPTIONS', 'FUTURES', 'INDEX_FUTURES'].map(value => <option key={value}>{value}</option>)}</select></Field>
    <Field label="Strike step"><NumberInput min={1} value={Number(strategy.market?.strike_step || 50)} onChange={value => actions.mutate(draft => { draft.market.strike_step = value; })} /></Field>
  </>;
}
function TimeframeEditor() {
  const { strategy, actions } = useEditor();
  const timeframe = strategy.timeframe || {};
  return <><Field label="Candle interval"><select value={timeframe.candle_interval || '15m'} onChange={event => actions.mutate(draft => { draft.timeframe = draft.timeframe || {}; draft.timeframe.candle_interval = event.target.value; draft.timeframe.base_timeframe = event.target.value; })}>{['1m', '3m', '5m', '15m', '30m', '1h', '1d', '1w'].map(value => <option key={value}>{value}</option>)}</select></Field><Field label="Entry window start"><input type="time" value={timeframe.entry_window?.start_time || '09:15'} onChange={event => actions.mutate(draft => { draft.timeframe.entry_window = draft.timeframe.entry_window || {}; draft.timeframe.entry_window.start_time = event.target.value; })} /></Field><Field label="Entry window end"><input type="time" value={timeframe.entry_window?.end_time || '15:00'} onChange={event => actions.mutate(draft => { draft.timeframe.entry_window = draft.timeframe.entry_window || {}; draft.timeframe.entry_window.end_time = event.target.value; })} /></Field><Field label="Mandatory square-off"><input type="time" value={timeframe.mandatory_square_off || ''} onChange={event => actions.mutate(draft => { draft.timeframe.mandatory_square_off = event.target.value || null; draft.timeframe.square_off_time = event.target.value || null; })} /></Field></>;
}
function ConditionGroupEditor({ node }: { node: CanvasNode }) {
  const { strategy, actions } = useEditor();
  const block = strategy[node.path!]?.[node.index!];
  return <><Field label="Boolean logic"><select value={block?.logic || 'AND'} onChange={event => actions.mutate(draft => { draft[node.path!][node.index!].logic = event.target.value; })}><option>AND</option><option>OR</option></select></Field><Field label="Direction"><select value={block?.direction || 'LONG'} onChange={event => actions.mutate(draft => { draft[node.path!][node.index!].direction = event.target.value; })}><option>LONG</option><option>SHORT</option></select></Field><button className="inspector-primary" onClick={() => actions.addCondition(node)}><Plus />Add condition</button><button className="inspector-primary secondary" onClick={() => addConditionGroup(actions.mutate, node.path as any)}>Add separate group</button><p className="inspector-hint">Conditions inside this group use {block?.logic || 'AND'}. Separate groups are combined with AND by the current engine. This is not an IF/ELSE allocation tree.</p></>;
}
function ConditionEditor({ node }: { node: CanvasNode }) {
  const { strategy, actions } = useEditor();
  const block = strategy[node.path!]?.[node.index!];
  const condition = block?.conditions?.[node.conditionIndex!] || {};
  const compareIsIndicator = typeof condition.compare_to === 'object' && condition.compare_to !== null;
  const update = (patch: any) => changeCondition(actions.mutate, node, node.conditionIndex!, patch);
  return <>
    <Field label="Indicator"><select value={condition.indicator || 'EMA'} onChange={event => update({ indicator: event.target.value })}>{['PRICE', 'EMA', 'SMA', 'RSI', 'VWAP', 'SUPERTREND', 'MACD', 'BOLLINGER', 'ADX', 'ATR', 'VOLUME', 'FIBONACCI'].map(value => <option key={value}>{value}</option>)}</select></Field>
    <Field label="Evaluated field"><input value={condition.field || 'value'} onChange={event => update({ field: event.target.value })} /></Field>
    <Parameters values={condition.params || {}} onChange={params => update({ params })} />
    <Field label="Operator"><select value={condition.operator || 'GREATER_THAN'} onChange={event => update({ operator: event.target.value })}>{['GREATER_THAN', 'LESS_THAN', 'EQUALS', 'CROSSES_ABOVE', 'CROSSES_BELOW', 'BETWEEN', 'ABOVE_BY_PCT', 'BELOW_BY_PCT', 'PULLBACK_TOUCH'].map(value => <option key={value}>{value}</option>)}</select></Field>
    <Field label="Comparison type"><select value={compareIsIndicator ? 'indicator' : 'value'} onChange={event => update({ compare_to: event.target.value === 'indicator' ? 'EMA' : 0 })}><option value="value">Numeric or named value</option><option value="indicator">Another indicator</option></select></Field>
    {compareIsIndicator ? <><Field label="Compare with"><select value={condition.compare_to.indicator} onChange={event => update({ compare_to: event.target.value })}>{['PRICE', 'EMA', 'SMA', 'RSI', 'VWAP', 'SUPERTREND', 'MACD', 'BOLLINGER', 'ADX', 'ATR', 'VOLUME', 'FIBONACCI'].map(value => <option key={value}>{value}</option>)}</select></Field><Parameters values={condition.compare_to.params || {}} onChange={params => actions.mutate(draft => { draft[node.path!][node.index!].conditions[node.conditionIndex!].compare_to.params = params; })} /></> : <Field label="Comparison value"><input value={condition.compare_to ?? ''} onChange={event => { const value = event.target.value; update({ compare_to: value !== '' && !Number.isNaN(Number(value)) ? Number(value) : value }); }} /></Field>}
    <p className="condition-readout">{conditionLabel(condition)}</p>
  </>;
}
function Parameters({ values, onChange }: { values: Record<string, unknown>; onChange: (params: Record<string, number>) => void }) {
  const entries = Object.entries(values);
  const numValues = Object.fromEntries(entries.map(([k, v]) => [k, Number(v) || 0]));
  return <div className="parameter-editor"><span className="parameter-title">Parameters</span>{entries.map(([key, value]) => <Field key={key} label={key}><NumberInput value={Number(value)} onChange={next => onChange({ ...numValues, [key]: next })} /></Field>)}<button className="text-action" onClick={() => onChange({ ...numValues, period: 14 })}><Plus />Add period parameter</button></div>;
}
function ExecutionEditor() {
  const { strategy, actions } = useEditor();
  const legs = strategy.execution_legs || strategy.legs || [];
  return <><p className="inspector-hint">Configure equity execution legs, position sizing, and order routing.</p><div className="inspector-actions"><button onClick={() => addExecutionLeg(actions.mutate, 'EQUITY')}><Plus />Equity leg</button></div><Field label="Position sizing"><NumberInput min={1} value={Number(strategy.risk_management?.position_size_value ?? strategy.risk_management?.position_size_lots ?? 1)} onChange={value => actions.mutate(draft => { draft.risk_management = draft.risk_management || {}; draft.risk_management.position_size_value = value; draft.risk_management.position_size_lots = value; })} /></Field><span className="parameter-title">{legs.length} execution legs</span></>;
}
function LegEditor({ node }: { node: CanvasNode }) {
  const { strategy, actions } = useEditor();
  const leg = (strategy.execution_legs || strategy.legs || [])[node.index!] || {};
  const update = (patch: any) => actions.mutate(draft => { const legs = draft.execution_legs || draft.legs || []; Object.assign(legs[node.index!], patch); draft.execution_legs = legs; draft.legs = legs; });
  return <>
    <Field label="Instrument"><select value={leg.instrument_type || 'EQUITY'} onChange={event => update({ instrument_type: event.target.value })}>{['EQUITY', 'FUTURES', 'CE', 'PE'].map(value => <option key={value}>{value}</option>)}</select></Field>
    <Field label="Action"><select value={leg.action || 'BUY'} onChange={event => update({ action: event.target.value })}><option>BUY</option><option>SELL</option></select></Field>
    {leg.instrument_type !== 'EQUITY' && <><Field label="Strike selection"><select value={leg.strike_selection?.mode || 'ATM'} onChange={event => update({ strike_selection: { ...(leg.strike_selection || {}), mode: event.target.value } })}>{['ATM', 'OTM', 'ITM', 'DELTA_TARGET'].map(value => <option key={value}>{value}</option>)}</select></Field><Field label="Strike offset points"><NumberInput value={Number(leg.strike_selection?.offset_points || 0)} onChange={value => update({ strike_selection: { ...(leg.strike_selection || {}), offset_points: value } })} /></Field><Field label="Delta target"><NumberInput min={0} max={1} step={0.01} value={Number(leg.strike_selection?.delta_target || 0.5)} onChange={value => update({ strike_selection: { ...(leg.strike_selection || {}), delta_target: value } })} /></Field><Field label="Expiry preference"><select value={leg.expiry_preference || 'CURRENT_WEEKLY'} onChange={event => update({ expiry_preference: event.target.value })}>{['CURRENT_WEEKLY', 'NEXT_WEEKLY', 'CURRENT_MONTHLY', 'NEXT_MONTHLY'].map(value => <option key={value}>{value}</option>)}</select></Field></>}
    <Field label="Lot multiplier"><NumberInput min={1} step={1} value={Number(leg.lot_multiplier || 1)} onChange={value => update({ lot_multiplier: Math.max(1, Math.floor(value)) })} /></Field>
    <Field label="Order type"><select value={leg.order_type || 'MARKET'} onChange={event => update({ order_type: event.target.value })}>{['MARKET', 'LIMIT', 'SL', 'SL-M'].map(value => <option key={value}>{value}</option>)}</select></Field>
    <Field label="Margin sequence priority"><NumberInput min={1} step={1} value={Number(leg.margin_sequence_priority || 1)} onChange={value => update({ margin_sequence_priority: Math.max(1, Math.floor(value)) })} /></Field>
    <button className="inspector-primary secondary" onClick={() => duplicateExecutionLeg(actions.mutate, node.index!)}><Copy />Duplicate leg</button>
  </>;
}
function RiskEditor() {
  const { strategy, actions } = useEditor();
  const risk = strategy.risk_management || {};
  const update = (field: string, mode: string, value: number) => actions.mutate(draft => { draft.risk_management = draft.risk_management || {}; draft.risk_management[field] = { mode, value }; });
  return <><Field label="Stop loss mode"><select value={risk.stop_loss?.mode || 'PERCENTAGE'} onChange={event => update('stop_loss', event.target.value, Number(risk.stop_loss?.value || 1))}>{['PERCENTAGE', 'POINTS', 'RUPEES', 'ATR_MULTIPLE'].map(value => <option key={value}>{value}</option>)}</select></Field><Field label="Stop loss value"><NumberInput min={0.01} step={0.1} value={Number(risk.stop_loss?.value ?? risk.stop_loss_pct ?? 1)} onChange={value => update('stop_loss', risk.stop_loss?.mode || 'PERCENTAGE', value)} /></Field><Field label="Target profit mode"><select value={risk.target_profit?.mode || 'PERCENTAGE'} onChange={event => update('target_profit', event.target.value, Number(risk.target_profit?.value || 2))}>{['PERCENTAGE', 'POINTS', 'RUPEES', 'ATR_MULTIPLE'].map(value => <option key={value}>{value}</option>)}</select></Field><Field label="Target profit value"><NumberInput min={0.01} step={0.1} value={Number(risk.target_profit?.value ?? risk.take_profit_pct ?? 2)} onChange={value => update('target_profit', risk.target_profit?.mode || 'PERCENTAGE', value)} /></Field><Field label="Position size"><NumberInput min={0.01} value={Number(risk.position_size_value ?? risk.position_size_lots ?? 1)} onChange={value => actions.mutate(draft => { draft.risk_management.position_size_value = value; draft.risk_management.position_size_lots = value; })} /></Field><Field label="Max trades per day"><NumberInput min={1} step={1} value={Number(risk.max_trades_per_day ?? 5)} onChange={value => actions.mutate(draft => { draft.risk_management.max_trades_per_day = Math.max(1, Math.floor(value)); })} /></Field><Field label="Max daily loss"><NumberInput min={1} value={Number(risk.max_daily_loss?.value ?? 10000)} onChange={value => actions.mutate(draft => { draft.risk_management.max_daily_loss = { mode: draft.risk_management.max_daily_loss?.mode || 'RUPEES', value }; })} /></Field></>;
}
function SupervisorEditor() {
  const { strategy, actions } = useEditor();
  const limits = strategy.supervisor_limits || {};
  const update = (field: string, value: number) => actions.mutate(draft => { draft.supervisor_limits = draft.supervisor_limits || {}; draft.supervisor_limits[field] = value; });
  return <><Field label="Kill-switch drawdown %"><NumberInput min={0.1} max={100} value={Number(limits.auto_kill_switch_drawdown_pct ?? 25)} onChange={value => update('auto_kill_switch_drawdown_pct', value)} /></Field><Field label="Max strategy drawdown %"><NumberInput min={0.1} max={100} value={Number(limits.max_strategy_drawdown_pct ?? 15)} onChange={value => update('max_strategy_drawdown_pct', value)} /></Field><Field label="Max open positions"><NumberInput min={1} step={1} value={Number(limits.max_open_positions ?? 3)} onChange={value => update('max_open_positions', Math.max(1, Math.floor(value)))} /></Field><Field label="Cooldown after stop (minutes)"><NumberInput min={0} step={1} value={Number(limits.cooldown_after_sl_minutes ?? 5)} onChange={value => update('cooldown_after_sl_minutes', Math.max(0, Math.floor(value)))} /></Field><div className="inspector-warning"><AlertTriangle /><p>Account safeguards are saved with your strategy and enforced during paper and preflight checks.</p></div></>;
}
function AssetEditor({ node }: { node: CanvasNode }) {
  const { strategy, document, actions } = useEditor();
  const conditionalParent = node.conditionalParentId ? findConditional(document.conditionalRoot, node.conditionalParentId) : null;
  const asset = conditionalParent?.type === 'allocation' ? conditionalParent.assets[node.index!] || {} : strategy.portfolio_assets?.[node.index!] || {};
  if (conditionalParent?.type === 'allocation') {
    return <><Field label="Symbol or listing ID"><input value={asset.symbol || asset.listing_id || ''} onChange={event => actions.mutate(draft => { updateRoot(draft, updateConditionalAsset(conditionalRootOf(draft)!, node.conditionalParentId!, node.index!, { symbol: event.target.value.toUpperCase(), listing_id: event.target.value === asset.symbol ? asset.listing_id : '' })); })} /></Field><Field label="Target weight %"><NumberInput min={0} max={100} step={0.1} value={Number(asset.target_weight || 0) * 100} onChange={value => actions.mutate(draft => { updateRoot(draft, updateConditionalAsset(conditionalRootOf(draft)!, node.conditionalParentId!, node.index!, { target_weight: (Math.max(0, Math.min(100, value)) / 100).toString() })); })} /></Field><p className="inspector-hint">This weight applies only within the selected terminal branch. The release resolves its canonical listing identity at save time.</p></>;
  }
  return <><Field label="Symbol"><input value={asset.sym || asset.symbol || ''} onChange={event => actions.mutate(draft => { const target = draft.portfolio_assets[node.index!]; target.sym = event.target.value.toUpperCase(); target.symbol = target.sym; delete target.listing_id; })} /></Field><Field label="Instrument name"><input value={asset.name || ''} onChange={event => actions.mutate(draft => { draft.portfolio_assets[node.index!].name = event.target.value; })} /></Field><Field label="Category"><select value={asset.category || 'ETF'} onChange={event => actions.mutate(draft => { draft.portfolio_assets[node.index!].category = event.target.value; })}>{['ETF', 'EQUITY', 'GOLD', 'DEBT'].map(value => <option key={value}>{value}</option>)}</select></Field><Field label="Target weight %"><NumberInput min={0} max={100} step={0.1} value={Number(asset.weightPct || 0)} onChange={value => actions.mutate(draft => { draft.portfolio_assets[node.index!].weightPct = Math.max(0, Math.min(100, value)); })} /></Field><p className="inspector-hint">Symbol aliases resolve through the selected release. Changing a symbol clears its previous canonical listing until the server resolves it.</p></>;
}
function WeightEditor() {
  const { strategy, actions } = useEditor();
  const total = (strategy.portfolio_assets || []).reduce((sum: number, item: any) => sum + Number(item.weightPct || 0), 0);
  const reserve = Number(portfolioPolicy(strategy)?.cash_reserve_weight || 0) * 100;
  return <><div className={Math.abs(total + reserve - 100) < 0.000001 ? 'allocation-check' : 'allocation-check invalid'}><strong>{total + reserve}% allocated</strong><p>{total}% assets + {reserve}% cash reserve. Must total exactly 100%.</p></div><button className="inspector-primary" onClick={() => equalizePortfolio(actions.mutate)}>Equalize assets</button><button className="inspector-primary secondary" onClick={() => normalizePortfolio(actions.mutate)}>Normalize to 100%</button><p className="inspector-hint">Equalize distributes the investable allocation after cash reserve. Explicit weights are saved; no conditional allocation is introduced.</p></>;
}
function RebalanceEditor() {
  const { strategy, actions } = useEditor();
  const policy = portfolioPolicy(strategy) || {};
  return <><Field label="Cadence"><select value={strategy.rebalance_cadence || policy.cadence || 'MONTHLY'} onChange={event => actions.mutate(draft => { updatePolicy(draft, { cadence: event.target.value }); })}><option>MONTHLY</option><option>QUARTERLY</option><option>ANNUAL</option></select></Field><Field label="Drift tolerance %"><NumberInput min={0} max={99} step={0.5} value={Number(strategy.drift_tolerance_pct ?? Number(policy.drift_tolerance_weight || 0.05) * 100)} onChange={value => actions.mutate(draft => { updatePolicy(draft, { drift_tolerance_weight: (Math.max(0, Math.min(99, value)) / 100).toString() }); })} /></Field><Field label="Cash reserve %"><NumberInput min={0} max={99} step={0.1} value={Number(policy.cash_reserve_weight || 0) * 100} onChange={value => actions.mutate(draft => { updatePolicy(draft, { cash_reserve_weight: (Math.max(0, Math.min(99, value)) / 100).toString() }); })} /></Field><Field label="Minimum trade value"><NumberInput min={0} value={Number(policy.minimum_trade_value || 100)} onChange={value => actions.mutate(draft => { updatePolicy(draft, { minimum_trade_value: String(value) }); })} /></Field></>;
}
function CapitalEditor() {
  const { strategy, actions } = useEditor();
  return <><Field label="Target capital"><NumberInput min={1} value={Number(strategy.risk_management?.initial_capital || 500000)} onChange={value => actions.mutate(draft => { draft.risk_management = draft.risk_management || {}; draft.risk_management.initial_capital = Math.max(1, value); })} /></Field><p className="inspector-hint">This is research/run sizing. Actual whole-share quantities and conservative LIMIT prices come only from the verified backtest proposal.</p></>;
}
function PairModelEditor() {
  const { strategy, actions } = useEditor();
  const config = strategy.pairs_config || {};
  const update = (field: string, value: any) => actions.mutate(draft => { draft.pairs_config = draft.pairs_config || {}; draft.pairs_config[field] = value; });
  return <><Field label="Hedge ratio model"><select value={config.hedge_ratio_mode || 'DYNAMIC_KALMAN'} onChange={event => update('hedge_ratio_mode', event.target.value)}>{['DYNAMIC_KALMAN', 'ROLLING_OLS', 'FIXED_RATIO'].map(value => <option key={value}>{value}</option>)}</select></Field><Field label="Z-score lookback"><NumberInput min={10} max={250} step={1} value={Number(config.zscore_lookback ?? 60)} onChange={value => update('zscore_lookback', Math.floor(value))} /></Field><Field label="Entry Z-score"><NumberInput min={0.1} step={0.1} value={Number(config.entry_zscore ?? 2)} onChange={value => update('entry_zscore', value)} /></Field><Field label="Max half-life bars"><NumberInput min={1} step={1} value={Number(config.max_half_life_bars ?? 25)} onChange={value => update('max_half_life_bars', Math.floor(value))} /></Field><Field label="Execution instrument"><select value={config.execution_instrument || 'STOCK_FUTURES'} onChange={event => update('execution_instrument', event.target.value)}>{['STOCK_FUTURES', 'CASH_EQUITY', 'ETF_BASIS'].map(value => <option key={value}>{value}</option>)}</select></Field></>;
}
function ConditionalIfEditor({ node }: { node: CanvasNode }) {
  const { document, actions } = useEditor();
  const current = findConditional(document.conditionalRoot, node.id);
  if (!current || current.type !== 'if') return null;
  const isFinancial = current.condition.type === 'quarterly_financial_metric';

  return <>
    <Field label="Condition Source">
      <select
        value={current.condition.type}
        onChange={event => {
          const nextType = event.target.value as 'price_vs_sma' | 'quarterly_financial_metric';
          actions.mutate(draft => {
            updateRoot(draft, updateConditionalNode(conditionalRootOf(draft)!, node.id, (target: any) => {
              if (nextType === 'quarterly_financial_metric') {
                target.condition = {
                  type: 'quarterly_financial_metric',
                  listing_id: target.condition.listing_id || '',
                  metric: 'YOY_NET_PROFIT_GROWTH_PCT',
                  operator: 'GTE',
                  threshold: '15.0',
                };
              } else {
                target.condition = {
                  type: 'price_vs_sma',
                  listing_id: target.condition.listing_id || '',
                  lookback_sessions: 20,
                  operator: 'GTE',
                };
              }
            }));
          });
        }}
      >
        <option value="price_vs_sma">Technical Trend Shield (Price vs SMA)</option>
        <option value="quarterly_financial_metric">NSE Quarterly Financial Report (Earnings / PAT / Margin)</option>
      </select>
    </Field>

    <Field label="Ticker / Series">
      <input
        value={(current as any).symbol || ('listing_id' in current.condition ? current.condition.listing_id : current.condition.series_id)}
        onChange={event => actions.mutate(draft => {
          updateRoot(draft, updateConditionalNode(conditionalRootOf(draft)!, node.id, (target: any) => {
            if ('listing_id' in target.condition) target.condition.listing_id = '';
            target.symbol = event.target.value.toUpperCase();
          }));
        })}
      />
    </Field>

    {isFinancial ? (
      <>
        <Field label="Financial Metric">
          <select
            value={(current.condition as any).metric}
            onChange={event => actions.mutate(draft => {
              updateRoot(draft, updateConditionalNode(conditionalRootOf(draft)!, node.id, (target: any) => {
                target.condition.metric = event.target.value;
              }));
            })}
          >
            <option value="YOY_NET_PROFIT_GROWTH_PCT">YoY Net Profit (PAT) Growth %</option>
            <option value="YOY_REVENUE_GROWTH_PCT">YoY Revenue (Sales) Growth %</option>
            <option value="OPERATING_MARGIN_PCT">Operating (EBITDA) Margin %</option>
            <option value="QUARTERLY_EPS_GROWTH_PCT">Quarterly EPS Growth %</option>
            <option value="DEBT_TO_EQUITY_RATIO">Debt-to-Equity Ratio</option>
          </select>
        </Field>
        <Field label="Comparison">
          <select
            value={current.condition.operator}
            onChange={event => actions.mutate(draft => {
              updateRoot(draft, updateConditionalNode(conditionalRootOf(draft)!, node.id, (target: any) => {
                target.condition.operator = event.target.value;
              }));
            })}
          >
            <option value="GTE">Greater than or equal to (≥)</option>
            <option value="LTE">Less than or equal to (≤)</option>
          </select>
        </Field>
        <Field label="Threshold Value">
          <input
            value={(current.condition as any).threshold || ''}
            placeholder="e.g. 15.0 for 15% or 0.5 for Debt/Equity"
            onChange={event => actions.mutate(draft => {
              updateRoot(draft, updateConditionalNode(conditionalRootOf(draft)!, node.id, (target: any) => {
                target.condition.threshold = event.target.value;
              }));
            })}
          />
        </Field>
      </>
    ) : (
      <>
        <Field label="Comparison">
          <select
            value={current.condition.operator}
            onChange={event => actions.mutate(draft => {
              updateRoot(draft, updateConditionalNode(conditionalRootOf(draft)!, node.id, (target: any) => {
                target.condition.operator = event.target.value;
              }));
            })}
          >
            <option value="GTE">Close greater than or equal to SMA</option>
            <option value="LTE">Close less than or equal to SMA</option>
          </select>
        </Field>
        <Field label="Lookback (Days)">
          <NumberInput
            min={2}
            max={200}
            step={1}
            value={(current.condition as any).lookback_sessions}
            onChange={value => actions.mutate(draft => {
              updateRoot(draft, updateConditionalNode(conditionalRootOf(draft)!, node.id, (target: any) => {
                target.condition.lookback_sessions = Math.max(2, Math.min(200, Math.floor(value)));
              }));
            })}
          />
        </Field>
      </>
    )}

    <div className="inspector-hint">
      <strong>THEN:</strong> {current.then.id}<br />
      <strong>ELSE:</strong> {current.else.id}<br /><br />
      {isFinancial
        ? 'Official NSE corporate disclosures and quarterly filings (Regulation 33) broadcast before the decision timestamp are evaluated with zero look-ahead bias.'
        : 'Only completed-session bars received before the decision are used. Insufficient history blocks research; no current-price or future-bar substitution occurs.'}
    </div>
  </>;
}
function ConditionalElseEditor({ node }: { node: CanvasNode }) {
  const { document } = useEditor();
  const current = findConditional(document.conditionalRoot, node.id);
  return <p className="inspector-hint">This is the fallback branch for its parent IF. It can contain a fixed allocation or another condition. Current branch: {current?.id}.</p>;
}
function AllocationGroupEditor({ node }: { node: CanvasNode }) {
  const { strategy, document, actions } = useEditor();
  const current = findConditional(document.conditionalRoot, node.id);
  if (!current || current.type !== 'allocation') return null;
  const total = current.assets.reduce((sum, asset) => sum + Number(asset.target_weight), 0);
  const reserve = Number(portfolioPolicy(strategy)?.cash_reserve_weight || 0);
  return <>
    <div className={Math.abs(total + reserve - 1) < 0.000001 ? 'allocation-check' : 'allocation-check invalid'}><strong>{((total + reserve) * 100).toFixed(2)}% allocated including cash</strong><p>Terminal allocation targets plus the declared cash reserve must total exactly 100%.</p></div>
    <button className="inspector-primary" onClick={() => actions.mutate(draft => { updateRoot(draft, insertConditionalIf(conditionalRootOf(draft)!, node.id, { type: 'price_vs_sma', listing_id: current.assets[0]?.listing_id || '', lookback_sessions: 30, operator: 'GTE' })); })}><Plus />Replace with IF / ELSE</button>
    <button className="inspector-primary secondary" onClick={() => actions.mutate(draft => { updateRoot(draft, addConditionalAsset(conditionalRootOf(draft)!, node.id, { listing_id: '', target_weight: '0', symbol: 'NIFTYBEES' })); })}><Plus />Add asset</button>
    <p className="inspector-hint">A terminal allocation may contain up to 50 unique listings. Unresolved symbols are validated against the selected immutable release when the revision is saved.</p>
  </>;
}
function PairRiskEditor() {
  const { strategy, actions } = useEditor();
  const config = strategy.pairs_config || {};
  const update = (field: string, value: number) => actions.mutate(draft => { draft.pairs_config = draft.pairs_config || {}; draft.pairs_config[field] = value; });
  return <><Field label="Exit Z-score"><NumberInput min={0} step={0.1} value={Number(config.exit_zscore ?? 0)} onChange={value => update('exit_zscore', value)} /></Field><Field label="Structural stop Z-score"><NumberInput min={0.1} step={0.1} value={Number(config.stop_loss_zscore ?? 3.5)} onChange={value => update('stop_loss_zscore', value)} /></Field><p className="inspector-hint">Pair model and risk settings remain dedicated pair semantics; they are not converted into portfolio weights.</p></>;
}
