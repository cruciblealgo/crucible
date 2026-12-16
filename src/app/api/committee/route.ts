import { fetchBackend } from '@/lib/backendProxy';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type ObjectValue = Record<string, unknown>;
type Status = 'PASS' | 'FAIL' | 'NOT_EVALUATED';
type Pillar = 'execution' | 'edge' | 'friction' | 'regime';
type Cell = number | boolean | null;
type Field = 'open' | 'high' | 'low' | 'close' | 'volume';
type Op = 'field' | 'constant' | 'lag' | 'sma' | 'ema' | 'gt' | 'lt' | 'gte' | 'lte' | 'and' | 'or' | 'not' | 'add' | 'sub' | 'mul' | 'div';
type Node = { id: string; op: Op; inputs?: string[]; field?: Field; value?: number; period?: number; bars?: number };
type Dag = { nodes: Node[]; entry: string; exit: string };
type Bar = { time: string; open: number; high: number; low: number; close: number; volume: number };
type Fill = { time: string; side: 'BUY' | 'SELL'; quantity: number; price: number; reference_price?: number };
type Trade = { gross_pnl: number; cost_inr: number };
type Execution = { timing: 'next_bar_open'; side: 'LONG' | 'SHORT'; quantity: number; initial_capital: number; slippage_bps: number; stop_loss_pct?: number; target_pct?: number };
type Fees = {
  source: string; effective_from: string; effective_to: string; segment: string; exchange: string;
  brokerage_rate: number; brokerage_cap_inr: number; stt_buy_rate: number; stt_sell_rate: number;
  stamp_buy_rate: number; exchange_rate: number; sebi_rate: number; gst_rate: number;
};
type Input = {
  strategy_name?: string; symbol?: string; timeframe?: '1m' | '15m';
  dag?: Dag; execution?: Execution;
  candles?: { source: string; symbol: string; timeframe: '1m' | '15m'; bars: Bar[] };
  fee_schedule?: Fees; fills?: Fill[]; trades?: Trade[];
  statistics?: { net_returns: number[]; periods_per_year: number; risk_free_annual: number; trial_sharpes?: number[] };
  indicator_series?: { timestamps: string[]; values: Record<string, (number | null)[]>; source: string };
  deep_audit?: boolean; consent?: boolean; user_api_key?: string;
};
type Check = { id: string; pillar: Pillar; status: Status; title: string; detail: string; plain_english: string; remediation: string; evidence?: object };
type Metric = { value: number | null; unit: string; status: 'COMPUTED' | 'NOT_EVALUATED'; basis: string };
type Scenario = { scenario: string; start: string; end: string; status: 'COMPUTED' | 'NOT_EVALUATED'; basis: string; max_drawdown_pct: number | null; net_pnl_inr: number | null; cost_inr: number | null; slippage_inr: number | null; gap_breaches: number | null; trades: number | null };
type ReplayRow = { equity: number; cost: number; slippage: number; closed: number; gaps: number };
type Replay = { fills: Fill[]; trades: Trade[]; rows: ReplayRow[]; closed: number; gross: number; net: number | null; cost: number | null; slippage: number; drawdown: number | null; gaps: number };

const MAX_BODY = 2 * 1024 * 1024;
const MAX_SAMPLES = 10000;
const OPS: Record<Op, number> = { field: 0, constant: 0, lag: 1, sma: 1, ema: 1, gt: 2, lt: 2, gte: 2, lte: 2, and: 2, or: 2, not: 1, add: 2, sub: 2, mul: 2, div: 2 };

class InputError extends Error {
  constructor(message: string, readonly status = 422) { super(message); }
}

function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new InputError(message);
}
function object(value: unknown, name: string): ObjectValue {
  assert(value !== null && typeof value === 'object' && !Array.isArray(value), `${name} must be an object.`);
  return value as ObjectValue;
}
function text(value: unknown, name: string, max = 200): asserts value is string {
  assert(typeof value === 'string' && value.trim().length > 0 && value.length <= max, `${name} must be a nonempty string of at most ${max} characters.`);
}
function number(value: unknown, name: string, min = -Infinity, max = Infinity): asserts value is number {
  assert(typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max, `${name} must be a finite number within the permitted range.`);
}
function integer(value: unknown, name: string, min: number, max: number): asserts value is number {
  number(value, name, min, max);
  assert(Number.isInteger(value), `${name} must be an integer.`);
}
function array(value: unknown, name: string, max = MAX_SAMPLES): asserts value is unknown[] {
  assert(Array.isArray(value) && value.length <= max, `${name} must be an array of at most ${max} items.`);
}
function date(value: unknown, name: string): asserts value is string {
  assert(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value), `${name} must be YYYY-MM-DD.`);
  const ms = Date.parse(`${value}T00:00:00Z`);
  assert(Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value, `${name} must be a valid date.`);
}
function timestamp(value: unknown, name: string): asserts value is string {
  assert(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.test(value), `${name} must be an ISO timestamp with a timezone and seconds.`);
  date(value.slice(0, 10), name);
  assert(Number.isFinite(Date.parse(value)), `${name} must be a valid timestamp.`);
}
function indiaTime(time: string) { return new Date(Date.parse(time) + 330 * 60000).toISOString(); }
function finite(value: number): number | null { return Number.isFinite(value) ? value : null; }
function mean(xs: number[]) { return xs.reduce((sum, x) => sum + x / xs.length, 0); }
function sum(xs: number[]) { return xs.reduce((a, b) => a + b, 0); }
function sampleSD(xs: number[]) {
  if (xs.length >= 2 && xs.every(x => x === xs[0])) return 0;
  const avg = mean(xs);
  return Math.sqrt(sum(xs.map(x => (x - avg) ** 2)) / (xs.length - 1));
}

function validate(raw: unknown): Input {
  const x = object(raw, 'body');
  for (const key of ['strategy_name', 'symbol'] as const) if (x[key] !== undefined) text(x[key], key);
  if (x.timeframe !== undefined) assert(x.timeframe === '1m' || x.timeframe === '15m', 'timeframe must be 1m or 15m.');
  for (const key of ['python_code', 'pythonCode', 'code', 'source_code']) {
    assert(x[key] === undefined, 'IR_MIGRATION_REQUIRED: Python/source-code payloads are not accepted or executed. Supply the validated restricted dag and execution schema instead.');
  }
  for (const key of ['deep_audit', 'consent']) if (x[key] !== undefined) assert(typeof x[key] === 'boolean', `${key} must be boolean.`);
  if (x.user_api_key !== undefined) text(x.user_api_key, 'user_api_key', 4096);
  if (x.dag !== undefined) {
    const g = object(x.dag, 'dag');
    assert(Object.keys(g).every(k => ['nodes', 'entry', 'exit'].includes(k)), 'Unsupported DAG properties cannot be approximated.');
    array(g.nodes, 'dag.nodes', 100);
    assert(g.nodes.length > 0, 'dag.nodes cannot be empty.');
    text(g.entry, 'dag.entry'); text(g.exit, 'dag.exit');
    const ids = new Set<string>();
    for (const rawNode of g.nodes) {
      const n = object(rawNode, 'dag node');
      text(n.id, 'node.id');
      assert(!ids.has(n.id), 'DAG node IDs must be unique.'); ids.add(n.id);
      assert(typeof n.op === 'string' && Object.hasOwn(OPS, n.op), 'Unsupported DAG operation.');
      const allowed = ['id', 'op', 'inputs', ...(n.op === 'field' ? ['field'] : n.op === 'constant' ? ['value'] : n.op === 'lag' ? ['bars'] : ['sma', 'ema'].includes(n.op) ? ['period'] : [])];
      assert(Object.keys(n).every(k => allowed.includes(k)), 'Unsupported node properties cannot be approximated.');
      if (n.inputs !== undefined) { array(n.inputs, 'node.inputs', 2); n.inputs.forEach(v => text(v, 'node input')); }
      assert((n.inputs as unknown[] | undefined)?.length === OPS[n.op as Op] || (n.inputs === undefined && OPS[n.op as Op] === 0), 'Invalid DAG operation arity.');
      if (n.field !== undefined) assert(['open', 'high', 'low', 'close', 'volume'].includes(n.field as string), 'Invalid node field.');
      if (n.value !== undefined) number(n.value, 'node.value');
      if (n.period !== undefined) integer(n.period, 'node.period', 1, 500);
      if (n.bars !== undefined) integer(n.bars, 'node.bars', 0, 10000);
      if (n.op === 'field') assert(n.field !== undefined, 'field nodes require field.');
      if (n.op === 'constant') number(n.value, 'constant.value');
      if (n.op === 'lag') integer(n.bars, 'lag.bars', 0, 10000);
      if (n.op === 'sma' || n.op === 'ema') integer(n.period, 'indicator.period', 1, 500);
    }
    orderedGraph(g as unknown as Dag);
  }
  if (x.execution !== undefined) {
    const e = object(x.execution, 'execution');
    assert(Object.keys(e).every(k => ['timing', 'side', 'quantity', 'initial_capital', 'slippage_bps', 'stop_loss_pct', 'target_pct'].includes(k)), 'Unsupported execution rules cannot be approximated.');
    assert(e.timing === 'next_bar_open', 'Only explicit next_bar_open execution is supported.');
    assert(e.side === 'LONG' || e.side === 'SHORT', 'execution.side must be LONG or SHORT.');
    number(e.quantity, 'execution.quantity', Number.MIN_VALUE, 1e12);
    number(e.initial_capital, 'execution.initial_capital', Number.MIN_VALUE, 1e18);
    number(e.slippage_bps, 'execution.slippage_bps', 0, 9999);
    for (const k of ['stop_loss_pct', 'target_pct']) if (e[k] !== undefined) number(e[k], k, Number.MIN_VALUE, 99.999999);
  }
  if (x.candles !== undefined) {
    const c = object(x.candles, 'candles');
    text(c.source, 'candles.source', 1000); text(c.symbol, 'candles.symbol');
    assert(c.timeframe === '1m' || c.timeframe === '15m', 'candles.timeframe must be 1m or 15m.');
    assert(x.symbol === undefined || x.symbol === c.symbol, 'Candle symbol does not match strategy symbol.');
    assert(x.timeframe === undefined || x.timeframe === c.timeframe, 'Candle timeframe does not match strategy timeframe.');
    array(c.bars, 'candles.bars');
    let previous = -Infinity;
    for (const value of c.bars) {
      const b = object(value, 'bar'); timestamp(b.time, 'bar.time');
      const time = Date.parse(b.time);
      assert(time > previous, 'Candle timestamps must be strictly increasing without duplicates.'); previous = time;
      for (const k of ['open', 'high', 'low', 'close']) number(b[k], `bar.${k}`, Number.MIN_VALUE, 1e12);
      number(b.volume, 'bar.volume', 0, 1e18);
      assert((b.low as number) <= Math.min(b.open as number, b.close as number) && (b.high as number) >= Math.max(b.open as number, b.close as number), 'OHLC prices must be coherent.');
    }
  }
  if (x.fee_schedule !== undefined) {
    const f = object(x.fee_schedule, 'fee_schedule');
    for (const k of ['source', 'segment', 'exchange']) text(f[k], `fee_schedule.${k}`, 1000);
    date(f.effective_from, 'fee_schedule.effective_from'); date(f.effective_to, 'fee_schedule.effective_to');
    assert(f.effective_from <= f.effective_to, 'Fee effective dates are reversed.');
    for (const k of ['brokerage_rate', 'stt_buy_rate', 'stt_sell_rate', 'stamp_buy_rate', 'exchange_rate', 'sebi_rate', 'gst_rate']) number(f[k], `fee_schedule.${k}`, 0, 1);
    number(f.brokerage_cap_inr, 'fee_schedule.brokerage_cap_inr', 0, 1e18);
  }
  if (x.fills !== undefined) {
    array(x.fills, 'fills');
    for (const value of x.fills) {
      const f = object(value, 'fill'); timestamp(f.time, 'fill.time');
      assert(f.side === 'BUY' || f.side === 'SELL', 'fill.side must be BUY or SELL.');
      number(f.quantity, 'fill.quantity', Number.MIN_VALUE, 1e12); number(f.price, 'fill.price', Number.MIN_VALUE, 1e12);
      if (f.reference_price !== undefined) number(f.reference_price, 'fill.reference_price', Number.MIN_VALUE, 1e12);
    }
  }
  if (x.trades !== undefined) {
    array(x.trades, 'trades');
    for (const value of x.trades) {
      const t = object(value, 'trade'); number(t.gross_pnl, 'trade.gross_pnl'); number(t.cost_inr, 'trade.cost_inr', 0);
    }
  }
  if (x.statistics !== undefined) {
    const s = object(x.statistics, 'statistics'); array(s.net_returns, 'statistics.net_returns');
    s.net_returns.forEach(v => number(v, 'net return', -1));
    number(s.periods_per_year, 'statistics.periods_per_year', Number.MIN_VALUE, 1e9);
    number(s.risk_free_annual, 'statistics.risk_free_annual'); assert(s.risk_free_annual > -1, 'risk_free_annual must exceed -1.');
    if (s.trial_sharpes !== undefined) { array(s.trial_sharpes, 'statistics.trial_sharpes', 1000); s.trial_sharpes.forEach(v => number(v, 'trial Sharpe')); }
  }
  if (x.indicator_series !== undefined) {
    const s = object(x.indicator_series, 'indicator_series'); text(s.source, 'indicator_series.source', 1000);
    array(s.timestamps, 'indicator_series.timestamps');
    let previous = -Infinity;
    for (const t of s.timestamps) { timestamp(t, 'indicator timestamp'); assert(Date.parse(t) > previous, 'Indicator timestamps must increase strictly.'); previous = Date.parse(t); }
    const values = object(s.values, 'indicator_series.values'); const labels = Object.keys(values);
    assert(labels.length >= 1 && labels.length <= 20, 'Supply 1 to 20 indicator columns.');
    for (const label of labels) {
      text(label, 'indicator label'); const column = values[label]; array(column, 'indicator column');
      assert(column.length === s.timestamps.length, 'Indicator columns and timestamps must have equal lengths.');
      column.forEach(v => { if (v !== null) number(v, 'indicator value'); });
    }
  }
  // Reconstruct the allowlist; tier claims, unknown builder fields and secrets are never forwarded implicitly.
  const clean: ObjectValue = {};
  for (const k of ['strategy_name', 'symbol', 'timeframe', 'dag', 'execution', 'candles', 'fee_schedule', 'fills', 'trades', 'statistics', 'indicator_series', 'deep_audit', 'consent', 'user_api_key']) {
    if (x[k] !== undefined) clean[k] = x[k];
  }
  return clean as Input;
}

function orderedGraph(dag: Dag): Node[] {
  const nodes = new Map(dag.nodes.map(n => [n.id, n]));
  const visiting = new Set<string>(); const visited = new Set<string>(); const result: Node[] = [];
  const types = new Map<string, 'number' | 'boolean'>();
  function visit(id: string) {
    assert(nodes.has(id), 'DAG refers to an unknown node.');
    assert(!visiting.has(id), 'DAG contains a cycle.');
    if (visited.has(id)) return;
    visiting.add(id); const n = nodes.get(id)!; const inputs = n.inputs ?? [];
    inputs.forEach(visit);
    const logical = ['and', 'or', 'not'].includes(n.op);
    if (n.op !== 'lag') for (const input of inputs) assert(types.get(input) === (logical ? 'boolean' : 'number'), 'DAG input type does not match operation.');
    const type = n.op === 'lag' ? types.get(inputs[0])! : logical || ['gt', 'lt', 'gte', 'lte'].includes(n.op) ? 'boolean' : 'number';
    types.set(id, type); visiting.delete(id); visited.add(id); result.push(n);
  }
  dag.nodes.forEach(n => visit(n.id));
  assert(nodes.has(dag.entry) && nodes.has(dag.exit), 'DAG entry and exit must reference existing nodes.');
  assert(types.get(dag.entry) === 'boolean' && types.get(dag.exit) === 'boolean', 'DAG entry and exit must be boolean signals.');
  return result;
}

function evaluateGraph(dag: Dag, bars: Bar[]): Map<string, Cell[]> {
  const output = new Map<string, Cell[]>();
  for (const node of orderedGraph(dag)) {
    const a = output.get(node.inputs?.[0] ?? '') ?? [];
    const b = output.get(node.inputs?.[1] ?? '') ?? [];
    const values: Cell[] = new Array(bars.length).fill(null);
    let rolling = 0; let count = 0; let ema: number | null = null;
    for (let i = 0; i < bars.length; i++) {
      const left = a[i] ?? null; const right = b[i] ?? null;
      let value: Cell = null;
      switch (node.op) {
        case 'field': value = bars[i][node.field!]; break;
        case 'constant': value = node.value!; break;
        case 'lag': value = a[i - node.bars!] ?? null; break;
        case 'sma': {
          const period = node.period!;
          if (typeof left === 'number') { rolling += left / period; count++; }
          const old = a[i - period];
          if (typeof old === 'number') { rolling -= old / period; count--; }
          if (count === period && Number.isFinite(rolling)) {
            value = rolling;
          }
          break;
        }
        case 'ema':
          if (typeof left === 'number') {
            ema = ema === null ? left : (2 / (node.period! + 1)) * left + (1 - 2 / (node.period! + 1)) * ema;
            value = ema;
          }
          break;
        case 'and': value = typeof left === 'boolean' && typeof right === 'boolean' ? left && right : null; break;
        case 'or': value = typeof left === 'boolean' && typeof right === 'boolean' ? left || right : null; break;
        case 'not': value = typeof left === 'boolean' ? !left : null; break;
        default:
          if (typeof left !== 'number' || typeof right !== 'number') break;
          switch (node.op) {
            case 'gt': value = left > right; break;
            case 'lt': value = left < right; break;
            case 'gte': value = left >= right; break;
            case 'lte': value = left <= right; break;
            case 'add': value = left + right; break;
            case 'sub': value = left - right; break;
            case 'mul': value = left * right; break;
            case 'div': value = right === 0 ? null : left / right; break;
          }
      }
      values[i] = typeof value === 'number' ? finite(value) : value;
    }
    output.set(node.id, values);
  }
  return output;
}

function fillCost(fill: Fill, fees?: Fees): number | null {
  const day = indiaTime(fill.time).slice(0, 10);
  if (!fees || day < fees.effective_from || day > fees.effective_to) return null;
  const turnover = fill.quantity * fill.price;
  const brokerage = Math.min(turnover * fees.brokerage_rate, fees.brokerage_cap_inr);
  const exchange = turnover * fees.exchange_rate; const sebi = turnover * fees.sebi_rate;
  return finite(brokerage + exchange + sebi + (brokerage + exchange + sebi) * fees.gst_rate + turnover * (fill.side === 'BUY' ? fees.stt_buy_rate + fees.stamp_buy_rate : fees.stt_sell_rate));
}

function replay(input: Input, signals: Map<string, Cell[]>, indices: number[]): Replay {
  const bars = input.candles!.bars; const e = input.execution!; const direction = e.side === 'LONG' ? 1 : -1;
  const entries = signals.get(input.dag!.entry)!; const exits = signals.get(input.dag!.exit)!;
  const fills: Fill[] = []; const trades: Trade[] = [];
  const rows: ReplayRow[] = [];
  const state: { position: { price: number; fee: number | null } | null } = { position: null };
  let gross = 0; let cost = 0; let covered = true; let closed = 0; let slippage = 0; let gaps = 0;
  let peak = e.initial_capital; let drawdown = 0;
  function fill(reference: number, time: string, opening: boolean) {
    const side = (opening ? direction : -direction) === 1 ? 'BUY' : 'SELL';
    const price = reference * (1 + (side === 'BUY' ? 1 : -1) * e.slippage_bps / 10000);
    const item: Fill = { time, side, quantity: e.quantity, price, reference_price: reference };
    const fee = fillCost(item, input.fee_schedule);
    fills.push(item); if (fee === null) covered = false; else cost += fee;
    slippage += Math.abs(price - reference) * e.quantity;
    if (opening) state.position = { price, fee };
    else if (state.position) {
      const pnl = direction * (price - state.position.price) * e.quantity;
      gross += pnl; closed++;
      if (fee !== null && state.position.fee !== null) trades.push({ gross_pnl: pnl, cost_inr: fee + state.position.fee });
      state.position = null;
    }
  }
  function mark(price: number) {
    const equity = e.initial_capital + gross - cost + (state.position ? direction * (price - state.position.price) * e.quantity : 0);
    peak = Math.max(peak, equity); drawdown = Math.max(drawdown, (peak - equity) / peak * 100);
  }
  for (const i of indices) {
    const bar = bars[i]; let exited = false;
    const beforeCost = cost; const beforeSlippage = slippage; const beforeClosed = closed; const beforeGaps = gaps;
    if (state.position) {
      const stop = e.stop_loss_pct === undefined ? null : state.position.price * (1 - direction * e.stop_loss_pct / 100);
      const target = e.target_pct === undefined ? null : state.position.price * (1 + direction * e.target_pct / 100);
      if (stop !== null && direction * (bar.open - stop) <= 0) { if (direction * (bar.open - stop) < 0) gaps++; fill(bar.open, bar.time, false); exited = true; }
      else if (target !== null && direction * (bar.open - target) >= 0) { fill(bar.open, bar.time, false); exited = true; }
      else if (exits[i - 1] === true) { fill(bar.open, bar.time, false); exited = true; }
    }
    if (!state.position && !exited && entries[i - 1] === true && exits[i - 1] === false) fill(bar.open, bar.time, true);
    if (state.position) {
      const stop = e.stop_loss_pct === undefined ? null : state.position.price * (1 - direction * e.stop_loss_pct / 100);
      const target = e.target_pct === undefined ? null : state.position.price * (1 + direction * e.target_pct / 100);
      const stopHit = stop !== null && (direction === 1 ? bar.low <= stop : bar.high >= stop);
      const targetHit = target !== null && (direction === 1 ? bar.high >= target : bar.low <= target);
      if (stopHit) { fill(stop!, bar.time, false); }
      else if (targetHit) { fill(target!, bar.time, false); }
    }
    if (state.position && i === indices.at(-1)) {
      const closeTime = new Date(Date.parse(bar.time) + (input.candles!.timeframe === '1m' ? 1 : 15) * 60000).toISOString();
      fill(bar.close, closeTime, false);
    }
    mark(bar.close);
    rows.push({ equity: e.initial_capital + gross - cost + (state.position ? direction * (bar.close - state.position.price) * e.quantity : 0), cost: cost - beforeCost, slippage: slippage - beforeSlippage, closed: closed - beforeClosed, gaps: gaps - beforeGaps });
  }
  return { fills, trades, rows, closed, gross, net: covered ? finite(gross - cost) : null, cost: covered ? finite(cost) : null, slippage, drawdown: covered ? finite(drawdown) : null, gaps };
}

// Acklam inverse normal approximation, followed by one Halley refinement.
function normalCDF(x: number): number {
  if (x === Infinity) return 1; if (x === -Infinity) return 0;
  const z = Math.abs(x); const t = 1 / (1 + 0.2316419 * z);
  const tail = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return Math.max(0, Math.min(1, x >= 0 ? 1 - tail : tail));
}
function inverseNormal(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  let x: number;
  if (p < 0.02425 || p > 0.97575) {
    const q = Math.sqrt(-2 * Math.log(p < 0.02425 ? p : 1 - p));
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    if (p > 0.97575) x = -x;
  } else {
    const q = p - 0.5; const r = q * q;
    x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const error = (normalCDF(x) - p) * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
  return x - error / (1 + x * error / 2);
}

function statistics(s?: Input['statistics']) {
  let sharpe: number | null = null; let dsr: number | null = null; let hurdle: number | null = null;
  let skew: number | null = null; let kurtosis: number | null = null;
  const basis = 'User-supplied periodic net returns; sample SD; compounded periodic risk-free rate. DSR uses periodic (not annualized) Sharpe and comparable independent periodic trial Sharpes; assumes iid observations, not proof of edge.';
  if (s && s.net_returns.length >= 4) {
    const rf = Math.expm1(Math.log1p(s.risk_free_annual) / s.periods_per_year);
    const excess = s.net_returns.map(r => r - rf); const avg = mean(excess); const sd = sampleSD(excess);
    if (sd > 0 && Number.isFinite(sd) && Number.isFinite(avg)) {
      const sr = avg / sd; sharpe = finite(sr * Math.sqrt(s.periods_per_year));
      const t = excess.length;
      const standardized = excess.map(r => (r - avg) / sd);
      const m2 = mean(standardized.map(r => r * r));
      skew = finite(mean(standardized.map(r => r ** 3)) / m2 ** 1.5);
      kurtosis = finite(mean(standardized.map(r => r ** 4)) / (m2 * m2));
      const trials = s.trial_sharpes;
      if (trials?.length === 1) hurdle = 0;
      else if (trials && trials.length >= 2) {
        const gamma = 0.5772156649015329; const n = trials.length;
        hurdle = finite(sampleSD(trials) * ((1 - gamma) * inverseNormal(1 - 1 / n) + gamma * inverseNormal(1 - 1 / (n * Math.E))));
      }
      if (t >= 4 && hurdle !== null && skew !== null && kurtosis !== null) {
        const variance = 1 - skew * sr + (kurtosis - 1) / 4 * sr * sr;
        if (variance > 0 && Number.isFinite(variance)) dsr = finite(normalCDF((sr - hurdle) * Math.sqrt(t - 1) / Math.sqrt(variance)));
      }
    }
  }
  return { sharpe, dsr, hurdle, skew, kurtosis, basis, single_trial_zero_hurdle: s?.trial_sharpes?.length === 1 };
}

function ranks(values: number[]): number[] {
  const order = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const result = new Array<number>(values.length);
  for (let i = 0; i < order.length;) {
    let j = i + 1; while (j < order.length && order[j].value === order[i].value) j++;
    for (let k = i; k < j; k++) result[order[k].index] = (i + j - 1) / 2 + 1;
    i = j;
  }
  return result;
}
function correlation(a: number[], b: number[]): number | null {
  if (a.every(v => v === a[0]) || b.every(v => v === b[0])) return null;
  const scaleA = a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const scaleB = b.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  if (!scaleA || !scaleB) return null;
  const aa = a.map(v => v / scaleA); const bb = b.map(v => v / scaleB);
  const ma = mean(aa); const mb = mean(bb); let ab = 0; let av = 0; let bv = 0;
  for (let i = 0; i < a.length; i++) { const x = aa[i] - ma; const y = bb[i] - mb; ab += x * y; av += x * x; bv += y * y; }
  if (av === 0 || bv === 0) return null;
  return finite(Math.max(-1, Math.min(1, ab / Math.sqrt(av * bv))));
}
function invert(matrix: number[][]): number[][] | null {
  const n = matrix.length; const a = matrix.map((row, i) => [...row, ...row.map((_, j) => i === j ? 1 : 0)]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    if (Math.abs(a[pivot][col]) < 1e-10) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const divisor = a[col][col]; for (let j = 0; j < 2 * n; j++) a[col][j] /= divisor;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = a[row][col]; for (let j = 0; j < 2 * n; j++) a[row][j] -= factor * a[col][j];
    }
  }
  return a.map(row => row.slice(n));
}
function pc1(matrix: number[][]): number | null {
  const a = matrix.map(row => [...row]); const n = a.length;
  // Bounded Jacobi rotations avoid a power-iteration seed orthogonal to the leading eigenvector.
  for (let iteration = 0; iteration < 100 * n * n; iteration++) {
    let p = 0; let q = 0; let largest = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (Math.abs(a[i][j]) > largest) { largest = Math.abs(a[i][j]); p = i; q = j; }
    if (largest < 1e-12) break;
    const angle = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]); const c = Math.cos(angle); const s = Math.sin(angle);
    const pp = a[p][p]; const qq = a[q][q]; const pq = a[p][q];
    for (let k = 0; k < n; k++) if (k !== p && k !== q) {
      const kp = a[k][p]; const kq = a[k][q];
      a[k][p] = a[p][k] = c * kp - s * kq; a[k][q] = a[q][k] = s * kp + c * kq;
    }
    a[p][p] = c * c * pp - 2 * s * c * pq + s * s * qq;
    a[q][q] = s * s * pp + 2 * s * c * pq + c * c * qq; a[p][q] = a[q][p] = 0;
  }
  const eigenvalues = a.map((row, i) => row[i]);
  return finite(Math.max(0, Math.min(100, Math.max(...eigenvalues) / sum(eigenvalues) * 100)));
}
function collinearity(series?: Input['indicator_series']) {
  const labels = series ? Object.keys(series.values) : []; const k = labels.length;
  const rows = series ? series.timestamps.map((_, i) => labels.map(label => series.values[label][i])).filter(row => row.every(v => v !== null)) as number[][] : [];
  const basis = 'Complete-case aligned user-supplied series; Pearson, Spearman with average tie ranks, inverse standardized correlation VIF (pivot tolerance 1e-10), Jacobi PCA. Constants are undefined; singular matrices imply redundancy. Association is not causation.';
  const empty = labels.map(() => labels.map(() => null as number | null));
  if (rows.length < Math.max(20, k + 2) || k === 0) return { labels, pearson: empty, spearman: empty, vif: Object.fromEntries(labels.map(l => [l, null])), pc1_variance_pct: null, samples: rows.length, basis, redundancy: false, constant_series: [] as string[], status: 'NOT_EVALUATED' as Status };
  const columns = labels.map((_, j) => rows.map(row => row[j])); const ranked = columns.map(ranks);
  const pearson = columns.map(a => columns.map(b => correlation(a, b)));
  const spearman = ranked.map(a => ranked.map(b => correlation(a, b)));
  const constants = labels.filter((_, i) => columns[i].every(v => v === columns[i][0]));
  const usable = constants.length === 0 && pearson.every(row => row.every(v => v !== null));
  const inverse = usable ? invert(pearson as number[][]) : null;
  const variance = usable ? pc1(pearson as number[][]) : null;
  const vif = Object.fromEntries(labels.map((label, i) => [label, inverse ? finite(Math.max(1, inverse[i][i])) : null]));
  const redundancy = usable && inverse === null;
  const status: Status = k < 2 ? 'NOT_EVALUATED' : constants.length ? 'FAIL' : !usable ? 'NOT_EVALUATED' : redundancy ? 'FAIL' : variance === null || Object.values(vif).some(v => v === null) ? 'NOT_EVALUATED' : variance <= 85 && Object.values(vif).every(v => v! <= 5) ? 'PASS' : 'FAIL';
  return { labels, pearson, spearman, vif, pc1_variance_pct: variance, samples: rows.length, basis, redundancy, constant_series: constants, status };
}

function scenarioCoverage(input: Input, start: string, end: string) {
  const candles = input.candles;
  const basis = 'NSE regular session assumed: Asia/Kolkata bar-open timestamps 09:15 inclusive to 15:30 exclusive (375 one-minute or 25 fifteen-minute bars). December 2023 calendar is weekdays excluding Dec 25; no VIX data or low-volatility claim. Full supplied stream starts flat; windows retain prior positions and use equity deltas from the preceding close. No positions before supplied history are known.';
  if (!candles) return { complete: false, indices: [] as number[], basis: `${basis} No candles supplied.` };
  const step = candles.timeframe === '1m' ? 1 : 15; const required = new Set<number>();
  for (let day = Date.parse(`${start}T00:00:00Z`); day <= Date.parse(`${end}T00:00:00Z`); day += 86400000) {
    const d = new Date(day); const label = d.toISOString().slice(0, 10);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6 || label === '2023-12-25') continue;
    const open = Date.parse(`${label}T09:15:00+05:30`);
    for (let minute = 0; minute < 375; minute += step) required.add(open + minute * 60000);
  }
  const indices: number[] = []; let unexpected = false;
  candles.bars.forEach((b, i) => {
    const day = indiaTime(b.time).slice(0, 10);
    if (day >= start && day <= end) { indices.push(i); if (!required.delete(Date.parse(b.time))) unexpected = true; }
  });
  const complete = required.size === 0 && !unexpected && indices.length > 0;
  return { complete, indices, basis: `${basis} ${complete ? 'Full expected timestamp coverage supplied.' : `Incomplete supplied window: ${required.size} expected bars missing${unexpected ? '; unexpected session timestamps present' : ''}. No missing candles fabricated.`}` };
}

function audit(input: Input) {
  const checks: Check[] = []; const metrics: Record<string, Metric> = {};
  const limitations = [
    'Deterministic restricted-DAG audit, not a Python parser, code execution environment, price forecast, or investment recommendation. No natural-language rules are inferred.',
    'All candles, indicator series, fills, trades and fee schedules are user-supplied; source labels do not verify exchange provenance, completeness, segment applicability or economic accuracy.',
    'Policy weights execution/edge/friction/regime = 30/25/25/20 and pass thresholds are disclosed heuristics, not empirically proven edge. Missing checks are not renormalized; earned points are a lower bound and overall score remains null until all ten checks are evaluated.',
    'Replay: bar-open timestamps; only prior-close DAG signals execute at next supplied bar open. Exit signal takes priority; entry requires entry=true and exit=false; unknown signals do not become false. One fixed-quantity position, no pyramiding or same-bar re-entry after an exit; no capital/margin/liquidity constraints or corporate-action adjustments.',
    'SMA uses complete rolling periods; EMA seeds its first valid observation and retains state across nulls. Boolean operations propagate unknown values. Lag zero is contemporaneous at signal close. Nonfinite arithmetic and division by zero become null.',
    'Replay stop/target percentages are percentage points relative to slipped entry. Existing stop gaps exit at worse open; simultaneous intrabar stop and target hits use stop-first. Favorable target gaps fill at the open. Adverse slippage bps are a user assumption, not observed execution.',
    'Drawdown uses initial capital high-water and bar-close marked-to-market equity including unrealized PnL and incurred fees, then terminal liquidation with fees. Intrabar equity path is unknown; terminal close execution is a disclosed administrative liquidation, not a DAG signal.',
    'Full replay bridges supplied gaps without inventing bars; scheduled regime checks demand complete NSE timestamp coverage. Windows retain prior positions in the supplied stream; no earlier positions are invented. December 2023 is a calendar month, not an asserted low-VIX regime.',
    'Brokerage cap applies per supplied/generated fill; costs are unrounded internally. No hardcoded tax rates. Missing fee coverage makes net replay results unavailable. Slippage is already embedded in execution-price PnL, not subtracted again.',
    'Trade-level gross_pnl minus explicit cost_inr drives expectancy and Kelly. User trades take precedence over replay trades; supplied fills take precedence for fee/slippage metrics. These independent datasets are not assumed reconciled. All-win or all-loss samples cannot identify the specified payoff-ratio Kelly.',
    'Sharpe/DSR assume comparable periodic independent trials and iid returns. A single explicitly supplied trial uses a zero hurdle; missing trials leave DSR unavailable. Half Kelly is a descriptive statistic, not a recommended position size.',
    'Native auditing makes no LLM requests and uses no platform keys. Deep backend auditing is opt-in; commentary requires both explicit consent and a user key. Keys are not logged, stored or included in the report.',
  ];
  function metric(id: string, value: number | null, unit: string, basis: string) {
    const safe = value === null ? null : finite(value); metrics[id] = { value: safe, unit, status: safe === null ? 'NOT_EVALUATED' : 'COMPUTED', basis };
  }
  function check(id: string, pillar: Pillar, status: Status, title: string, detail: string, plain: string, remediation: string, evidence?: object) {
    checks.push({ id, pillar, status, title, detail, plain_english: plain, remediation, ...(evidence ? { evidence } : {}) });
  }
  const causalStatus: Status = !input.dag || !input.execution ? 'NOT_EVALUATED' : 'PASS';
  const causality = { status: causalStatus, scope: 'restricted_dag_only', timing: input.execution?.timing ?? null, basis: 'Validated typed acyclic graph with nonnegative lags; prior-close signals execute at next bar open when execution is supplied. Python/source-code payloads are rejected by request validation.' };
  check('causal_timing', 'execution', causalStatus, 'Causal execution timing', causality.basis, 'A causal DAG certifies only the supplied graph.', 'Supply the exact restricted DAG and next_bar_open execution.', causality);
  check('rule_graph', 'execution', input.dag ? 'PASS' : 'NOT_EVALUATED', 'Restricted rule graph', input.dag ? 'All nodes have supported operations, unique IDs, valid arity/types, bounded periods/lags and an acyclic topological order.' : 'No executable restricted DAG supplied.', 'Only the explicit graph is replayed; prose and Python are not translated.', 'Supply a typed DAG with boolean entry and exit nodes.', input.dag ? { nodes: input.dag.nodes.length } : undefined);

  const stats = statistics(input.statistics);
  metric('sharpe_annualized', stats.sharpe, 'ratio', stats.basis);
  metric('deflated_sharpe_probability', stats.dsr, 'probability', stats.basis);
  check('deflated_sharpe', 'edge', stats.dsr === null ? 'NOT_EVALUATED' : stats.dsr >= 0.95 ? 'PASS' : 'FAIL', 'Deflated Sharpe probability', stats.basis, 'A high historical Sharpe can arise from searching many strategies; this estimate depends on honest trial coverage.', 'Supply at least four varying periodic net returns and all comparable periodic trial Sharpes; threshold 0.95 is policy.', { probability: stats.dsr, expected_max_sharpe: stats.hurdle, skew: stats.skew, raw_kurtosis: stats.kurtosis, single_trial_zero_hurdle: stats.single_trial_zero_hurdle });
  const signals = input.dag && input.candles ? evaluateGraph(input.dag, input.candles.bars) : null;
  const simulation = signals && input.execution && input.candles!.bars.length > 0 ? replay(input, signals, input.candles!.bars.map((_, i) => i)) : null;
   const trades = input.trades !== undefined ? input.trades : simulation?.cost !== null ? simulation?.trades ?? [] : [];
  const tradeBasis = input.trades?.length ? 'Explicit user-supplied trade gross_pnl minus cost_inr; not reconciled to fills or replay.' : 'Restricted-DAG replay closed trades with complete fee coverage; execution prices already include assumed slippage.';
  const netTrades = trades.map(t => t.gross_pnl - t.cost_inr); const wins = netTrades.filter(n => n > 0); const losses = netTrades.filter(n => n < 0);
  const net = trades.length ? finite(sum(netTrades)) : null; const gross = sum(trades.map(t => t.gross_pnl)); const costs = sum(trades.map(t => t.cost_inr));
  const expectancy = net === null ? null : finite(net / trades.length);
  const payoff = wins.length && losses.length ? mean(wins) / Math.abs(mean(losses)) : null;
  const kelly = payoff !== null && payoff > 0 ? finite(((wins.length / trades.length) * payoff - losses.length / trades.length) / payoff) : null;
  metric('kelly_fraction', kelly, 'fraction', `${tradeBasis} p=wins/N, q=losses/N, b=average net win/absolute average net loss; (p*b-q)/b. Breakevens remain in N.`);
  metric('half_kelly_fraction', kelly === null ? null : 0.5 * Math.max(0, kelly), 'fraction', 'Half of nonnegative raw Kelly; not a sizing recommendation.');
  metric('net_expectancy_inr', expectancy, 'INR/trade', tradeBasis);
  metric('friction_drag_pct', trades.length && gross > 0 ? finite(costs / gross * 100) : null, '%', `${tradeBasis} Total explicit costs / sum gross PnL only when gross sum is positive.`);
  const expectationStatus: Status = expectancy === null ? 'NOT_EVALUATED' : expectancy <= 0 || (kelly !== null && kelly <= 0) ? 'FAIL' : kelly === null ? 'NOT_EVALUATED' : 'PASS';
  check('net_expectancy', 'edge', expectationStatus, 'Net expectancy and payoff-ratio Kelly', tradeBasis, 'Positive average net PnL and positive raw Kelly are both required; missing wins or losses leave Kelly unidentified.', 'Supply explicit gross PnL and cost for each trade with both winning and losing outcomes; validate out of sample.', { trades: trades.length, wins: wins.length, losses: losses.length, net_expectancy_inr: expectancy, kelly_fraction: kelly });
   let indicatorEvidence = input.indicator_series;
   if (!indicatorEvidence && signals && input.dag && input.candles) {
     const selected = input.dag.nodes.filter(n => ['field', 'lag', 'sma', 'ema'].includes(n.op));
     if (selected.length <= 20) indicatorEvidence = { source: 'Derived field/lag/SMA/EMA DAG nodes from supplied candles', timestamps: input.candles.bars.map(b => b.time), values: Object.fromEntries(selected.map(n => [n.id, signals.get(n.id)!.map(v => typeof v === 'boolean' ? Number(v) : v)])) };
   }
   const collinear = collinearity(indicatorEvidence);
  check('indicator_independence', 'edge', collinear.status, 'Indicator redundancy', collinear.basis, 'Indicators may repeat the same information; correlation cannot establish independent predictive power.', 'Supply at least two aligned nonconstant series and max(20,k+2) complete rows. Policy requires every VIF <= 5 and PC1 <= 85%.', { samples: collinear.samples, redundancy: collinear.redundancy, constant_series: collinear.constant_series, pc1_variance_pct: collinear.pc1_variance_pct });

  const fills = input.fills?.length ? input.fills : simulation?.fills ?? [];
  const fillCosts = fills.map(f => fillCost(f, input.fee_schedule));
  const allCovered = fills.length > 0 && fillCosts.every(v => v !== null);
  const fillTotal = allCovered ? finite(sum(fillCosts as number[])) : null;
  const costBasis = input.fills?.length ? 'Side-specific schedule costs on actual supplied fills; schedule must cover every fill India date.' : 'Side-specific schedule costs on generated replay fills; schedule must cover every fill India date.';
  metric('total_cost_inr', fills.length ? fillTotal : trades.length ? finite(costs) : null, 'INR', fills.length ? costBasis : `${tradeBasis} Explicit trade costs; no schedule verification.`);
  const slippage = fills.length && fills.every(f => f.reference_price !== undefined) ? finite(sum(fills.map(f => Math.max(0, (f.side === 'BUY' ? 1 : -1) * (f.price - f.reference_price!)) * f.quantity))) : null;
  metric('slippage_inr', slippage, 'INR', input.fills?.length ? 'Realized adverse-only slippage relative to every supplied reference_price; favorable improvement excluded. Missing references make aggregate unavailable.' : 'Replay adverse slippage from explicit assumed bps; not measured historical slippage.');
   metric('max_drawdown_pct', simulation?.drawdown ?? null, '%', 'Full supplied-bar replay bar-close marked-to-market high-water drawdown including incurred fees and terminal liquidation; not intrabar maximum.');
  metric('replay_net_pnl_inr', simulation?.net ?? null, 'INR', 'Full supplied-window replay with force liquidation and schedule costs; gaps are not filled.');
  const costStatus: Status = !input.fee_schedule || fills.length === 0 ? 'NOT_EVALUATED' : allCovered && fillTotal !== null ? 'PASS' : 'FAIL';
  check('cost_coverage', 'friction', costStatus, 'Dated fee coverage', costBasis, 'A source label alone does not verify charges; every fill needs a valid dated fee schedule.', 'Supply the applicable segment/exchange fee schedule covering every fill date, plus actual fills or a replay that trades.', { fills: fills.length, covered_fills: fillCosts.filter(v => v !== null).length, total_cost_inr: fillTotal, schedule_source: input.fee_schedule?.source ?? null });
  check('friction_resilience', 'friction', net === null ? 'NOT_EVALUATED' : net > 0 ? 'PASS' : 'FAIL', 'Positive PnL after explicit costs', tradeBasis, 'The supplied or simulated trades must remain positive after explicit costs; costs are not assumed zero when missing.', 'Supply explicit per-trade costs or candles, DAG, execution and a dated fee schedule.', { net_pnl_inr: net, gross_pnl_inr: trades.length ? finite(gross) : null, cost_inr: trades.length ? finite(costs) : null });

  const stress_scenarios: Scenario[] = [];
  const windows = [
    { id: 'election_replay', scenario: 'June 4 2024 election session', start: '2024-06-04', end: '2024-06-04' },
    { id: 'carry_replay', scenario: 'August 5 2024 carry-unwind session', start: '2024-08-05', end: '2024-08-05' },
    { id: 'chop_replay', scenario: 'December 2023 calendar month (no VIX classification)', start: '2023-12-01', end: '2023-12-31' },
  ];
  for (const window of windows) {
    const coverage = scenarioCoverage(input, window.start, window.end);
    let run: Replay | null = null;
    if (coverage.complete && simulation && simulation.cost !== null && input.execution) {
      const rows = coverage.indices.map(i => simulation.rows[i]);
      const initial = coverage.indices[0] > 0 ? simulation.rows[coverage.indices[0] - 1].equity : input.execution.initial_capital;
      let peak = initial; let dd = 0;
      for (const row of rows) { peak = Math.max(peak, row.equity); dd = Math.max(dd, (peak - row.equity) / peak * 100); }
      const closed = sum(rows.map(r => r.closed));
      if (initial > 0 && closed > 0) run = { ...simulation, rows, closed, net: finite(rows.at(-1)!.equity - initial), cost: finite(sum(rows.map(r => r.cost))), slippage: sum(rows.map(r => r.slippage)), gaps: sum(rows.map(r => r.gaps)), drawdown: finite(dd) };
    }
    const ready = run !== null && run.net !== null && run.cost !== null;
    const basis = `${coverage.basis} ${!signals || !input.execution ? 'DAG, execution and candles are required.' : !ready ? 'Requires covered replay fees, positive opening equity and at least one closed trade in this window.' : 'Replay uses only the supplied DAG, not unverified Python.'}`;
    const drawdown = ready && run ? run.drawdown : null;
    const net = ready && run ? run.net : null;
    const cost = ready && run ? run.cost : null;
    const slippage = ready && run ? finite(run.slippage) : null;
    const gaps = ready && run ? run.gaps : null;
    const closed = ready && run ? run.closed : null;
    stress_scenarios.push({ scenario: window.scenario, start: window.start, end: window.end, status: ready ? 'COMPUTED' : 'NOT_EVALUATED', basis, max_drawdown_pct: drawdown, net_pnl_inr: net, cost_inr: cost, slippage_inr: slippage, gap_breaches: gaps, trades: closed });
    check(window.id, 'regime', !ready || !closed ? 'NOT_EVALUATED' : (net ?? 0) > 0 ? 'PASS' : 'FAIL', window.scenario, basis, 'A partial historical window cannot certify this regime; positive complete-window net PnL with at least one trade is required.', 'Supply every expected NSE session bar, prior indicator warmup, the exact graph, execution assumptions and applicable fees.', { complete_window: coverage.complete, supplied_bars: coverage.indices.length, net_pnl_inr: net, trades: closed });
  }
  const pillars = ([['execution', 'Execution', 30], ['edge', 'Edge', 25], ['friction', 'Friction', 25], ['regime', 'Regime', 20]] as const).map(([id, label, weight]) => {
    const list = checks.filter(c => c.pillar === id); const passed = list.filter(c => c.status === 'PASS').length; const evaluated = list.filter(c => c.status !== 'NOT_EVALUATED').length;
    return { id, label, weight, passed, evaluated, total: list.length, points: weight * passed / list.length };
  });
  const earned = sum(pillars.map(p => p.points)); const coverage = sum(pillars.map(p => p.weight * p.evaluated / p.total));
  const risk_flags = checks.filter(c => c.status !== 'PASS').map(c => ({ code: c.id, severity: c.status === 'NOT_EVALUATED' ? 'INFO' as const : c.pillar === 'execution' || c.pillar === 'regime' ? 'HIGH' as const : 'MEDIUM' as const, title: c.title, description: c.detail, plain_english: c.plain_english, remediation: c.remediation }));
  return { schema_version: 2 as const, engine: 'TYPESCRIPT' as const, strategy_name: input.strategy_name ?? 'Unnamed strategy', symbol: input.symbol ?? input.candles?.symbol ?? null, timeframe: input.timeframe ?? input.candles?.timeframe ?? null, audited_at: new Date().toISOString(), checks, metrics, score: { value: checks.every(c => c.status !== 'NOT_EVALUATED') ? earned : null, earned_points: earned, coverage_pct: coverage, pillars }, risk_flags, stress_scenarios, collinearity: collinear, causality, limitations, llm_commentary: null };
}

function json(value: unknown, status = 200, secret?: string) {
  const body = JSON.stringify(value, (_key, item: unknown) => {
    if (!secret) return item;
    if (typeof item === 'string') return item.split(secret).join('[REDACTED]');
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      return Object.fromEntries(Object.entries(item).map(([key, entry]) => [key.split(secret).join('[REDACTED]'), entry]));
    }
    return item;
  });
  return new Response(body, { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store, no-cache, max-age=0', Pragma: 'no-cache', 'X-Content-Type-Options': 'nosniff' } });
}

async function boundedJSON(stream: ReadableStream<Uint8Array> | null, signal: AbortSignal): Promise<unknown> {
  if (!stream) throw new InputError('A JSON body is required.', 400);
  const reader = stream.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  const abort = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener('abort', abort, { once: true });
  try {
    signal.throwIfAborted();
    while (true) {
      const { value, done } = await reader.read(); signal.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) { void reader.cancel().catch(() => undefined); throw new InputError('JSON body exceeds 2 MB.', 413); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
    catch { throw new InputError('Malformed JSON body.', 400); }
  } finally { signal.removeEventListener('abort', abort); reader.releaseLock(); }
}

function validBackendReport(value: unknown): value is ObjectValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const a = value as ObjectValue;
  if (a.schema_version !== 2 || !['PYTHON', 'TYPESCRIPT'].includes(a.engine as string)) return false;
  if (!Array.isArray(a.checks) || a.checks.length !== 10 || !Array.isArray(a.risk_flags) || !Array.isArray(a.stress_scenarios) || !Array.isArray(a.limitations)) return false;
  if (!a.metrics || typeof a.metrics !== 'object' || !a.score || typeof a.score !== 'object') return false;
  const rubric: Record<string, Pillar> = { causal_timing: 'execution', rule_graph: 'execution', deflated_sharpe: 'edge', net_expectancy: 'edge', indicator_independence: 'edge', cost_coverage: 'friction', friction_resilience: 'friction', election_replay: 'regime', carry_replay: 'regime', chop_replay: 'regime' };
  const ids = new Set(Object.keys(rubric));
  for (const raw of a.checks) {
    if (!raw || typeof raw !== 'object') return false;
    const c = raw as ObjectValue;
    if (!ids.delete(c.id as string) || rubric[c.id as string] !== c.pillar || !['PASS', 'FAIL', 'NOT_EVALUATED'].includes(c.status as string)) return false;
    if (['title', 'detail', 'plain_english', 'remediation'].some(k => typeof c[k] !== 'string')) return false;
  }
  for (const raw of Object.values(a.metrics)) {
    if (!raw || typeof raw !== 'object') return false;
    const m = raw as ObjectValue;
    if (typeof m.unit !== 'string' || typeof m.basis !== 'string' || (m.status === 'COMPUTED' ? typeof m.value !== 'number' || !Number.isFinite(m.value) : m.status !== 'NOT_EVALUATED' || m.value !== null)) return false;
  }
  const requiredMetrics = ['kelly_fraction', 'half_kelly_fraction', 'net_expectancy_inr', 'friction_drag_pct', 'total_cost_inr', 'sharpe_annualized', 'deflated_sharpe_probability'];
  if (requiredMetrics.some(key => !Object.hasOwn(a.metrics as object, key))) return false;
  const numeric = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  for (const raw of a.risk_flags) {
    if (!raw || typeof raw !== 'object') return false;
    const flag = raw as ObjectValue;
    if (!['HIGH', 'MEDIUM', 'INFO'].includes(flag.severity as string) || ['code', 'title', 'description', 'plain_english', 'remediation'].some(k => typeof flag[k] !== 'string')) return false;
    if (flag.line !== undefined && (!numeric(flag.line) || !Number.isInteger(flag.line) || flag.line < 1)) return false;
    if (flag.snippet !== undefined && typeof flag.snippet !== 'string') return false;
  }
  if (a.stress_scenarios.length !== 3) return false;
  for (const raw of a.stress_scenarios) {
    if (!raw || typeof raw !== 'object') return false;
    const s = raw as ObjectValue;
    if (['scenario', 'start', 'end', 'basis'].some(k => typeof s[k] !== 'string') || !['COMPUTED', 'NOT_EVALUATED'].includes(s.status as string)) return false;
    if (['max_drawdown_pct', 'net_pnl_inr', 'cost_inr', 'slippage_inr', 'gap_breaches', 'trades'].some(k => s[k] !== null && !numeric(s[k]))) return false;
  }
  if (a.limitations.some(v => typeof v !== 'string') || (a.llm_commentary !== undefined && a.llm_commentary !== null && typeof a.llm_commentary !== 'string')) return false;
  const score = a.score as ObjectValue;
  if (!Array.isArray(score.pillars) || score.pillars.length !== 4) return false;
  let earned = 0; let coverage = 0;
  const weights: Record<string, number> = { execution: 30, edge: 25, friction: 25, regime: 20 }; const remaining = new Set(Object.keys(weights));
  for (const raw of score.pillars) {
    if (!raw || typeof raw !== 'object') return false;
    const p = raw as ObjectValue; const id = p.id as string;
    if (!remaining.delete(id) || typeof p.label !== 'string') return false;
    const list = (a.checks as ObjectValue[]).filter(c => c.pillar === id);
    const passed = list.filter(c => c.status === 'PASS').length; const evaluated = list.filter(c => c.status !== 'NOT_EVALUATED').length;
    const points = weights[id] * passed / list.length;
    if (p.weight !== weights[id] || p.passed !== passed || p.evaluated !== evaluated || p.total !== list.length || !numeric(p.points) || Math.abs(p.points - points) > 1e-6) return false;
    earned += points; coverage += weights[id] * evaluated / list.length;
  }
  const complete = (a.checks as ObjectValue[]).every(c => c.status !== 'NOT_EVALUATED');
  return typeof a.strategy_name === 'string' && typeof a.audited_at === 'string' && Number.isFinite(Date.parse(a.audited_at)) &&
    (a.symbol === null || typeof a.symbol === 'string') && (a.timeframe === null || a.timeframe === '1m' || a.timeframe === '15m') &&
    (complete ? numeric(score.value) && Math.abs(score.value - earned) < 1e-6 : score.value === null) &&
    numeric(score.earned_points) && Math.abs(score.earned_points - earned) < 1e-6 && numeric(score.coverage_pct) && Math.abs(score.coverage_pct - coverage) < 1e-6;
}

export async function GET(req: Request) {
  const endpoint = new URL(req.url).searchParams.get('endpoint') ?? 'audit-preview';
  if (endpoint !== 'audit-preview') return json({ error: 'Unsupported committee endpoint.' }, 400);
  return json({ status: 'AWAITING_INPUT', preview_audit: null, message: 'Supply strategy rules and measured data for a deterministic audit. No preview score or synthetic history is generated.' });
}

export async function POST(req: Request) {
  let secret: string | undefined;
  const signal = AbortSignal.any([req.signal, AbortSignal.timeout(8000)]);
  try {
    const endpoint = new URL(req.url).searchParams.get('endpoint');
    if (endpoint !== null && endpoint !== 'audit-strategy') return json({ error: 'Unsupported committee endpoint.' }, 400);
    const length = req.headers.get('content-length');
    if (length !== null && Number(length) > MAX_BODY) return json({ error: 'JSON body exceeds 2 MB.' }, 413);
    const input = validate(await boundedJSON(req.body, signal));
    secret = input.user_api_key ?? req.headers.get('x-byok-key') ?? undefined;
    if (secret !== undefined) text(secret, 'user_api_key', 4096);
    // Local QA is unrestricted. Client tiers and BYOK are not authentication credentials.
    let source: 'NATIVE_AUDIT' | 'NATIVE_FALLBACK' = 'NATIVE_AUDIT';
    if (input.deep_audit === true) {
      source = 'NATIVE_FALLBACK';
      const { user_api_key: omittedKey, ...payload } = input;
      void omittedKey;
      const consent = input.consent === true && Boolean(secret);
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      for (const key of ['authorization', 'cookie']) { const value = req.headers.get(key); if (value) headers[key] = value; }
      try {
        const backend = await fetchBackend('/api/v1/committee/audit-strategy', { method: 'POST', headers, cache: 'no-store', signal, body: JSON.stringify({ ...payload, consent, llm_consent: consent, enable_llm: consent, allow_platform_keys: false, ...(consent ? { user_api_key: secret } : {}) }) });
        if (backend.status === 401 || backend.status === 403) {
          void backend.body?.cancel().catch(() => undefined);
          return json({ error: backend.status === 401 ? 'Authentication required for deep audit.' : 'Deep audit access denied.' }, backend.status);
        }
        if (backend.ok) {
          const raw = await boundedJSON(backend.body, signal);
          const envelope = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as ObjectValue : null;
          const report = envelope?.audit ?? raw;
          if (validBackendReport(report) && report.engine === 'PYTHON') return json({ source: 'PYTHON_AUDIT', audit: { ...report, llm_commentary: consent ? report.llm_commentary ?? null : null } }, 200, secret);
        } else { void backend.body?.cancel().catch(() => undefined); }
      } catch { /* Transport failures and incompatible reports permit deterministic fallback, never auth failures. */ }
    }
    if (req.signal.aborted) return json({ error: 'Request cancelled.' }, 408);
    const report = audit(input);
    if (source === 'NATIVE_FALLBACK') report.limitations.push('The explicitly requested deep backend audit was unavailable, timed out, or returned an incompatible report. This report is the native restricted-DAG audit only.');
    return json({ source, audit: report }, 200, secret);
  } catch (error) {
    if (error instanceof InputError) return json({ error: error.message }, error.status, secret);
    if (signal.aborted) return json({ error: req.signal.aborted ? 'Request cancelled.' : 'Audit request timed out.' }, 408);
    return json({ error: 'Unable to compute the audit from the supplied input.' }, 500);
  }
}
