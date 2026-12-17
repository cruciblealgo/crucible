import assert from 'node:assert/strict';
import { usLeanCandidate } from '../src/lib/execution/us-lean';
import { executionManifest, US_LEAN_ENGINE } from '../src/lib/execution/manifest';
import { StrategyMasterSchema } from '../src/schemas/masterSchema';

const raw = structuredClone(require('../pilot/us_lean/ir_fixture.json'));
delete raw.execution;
delete raw.risk_management.breakeven_lock_threshold_pct;
const strategy = StrategyMasterSchema.parse(raw);
assert.equal(usLeanCandidate(strategy).status, 'CANDIDATE');
assert.equal(executionManifest(strategy, US_LEAN_ENGINE).engine, 'US_LEAN_RESEARCH');
assert.equal(usLeanCandidate({ ...strategy, market: { ...strategy.market, symbols: ['NVDA'], exchange: 'NASDAQ' } }).status, 'CANDIDATE', 'the generic semantic adapter accepts any valid US-listed symbol without a new per-symbol fixture');
assert.equal(usLeanCandidate({ ...strategy, market: { ...strategy.market, symbols: ['MSFT'], exchange: 'NASDAQ' } }).status, 'CANDIDATE', 'generic semantics are pattern-based; unknown provider instruments are rejected by server preflight');
assert.equal(usLeanCandidate({ ...strategy, timeframe: { ...strategy.timeframe, candle_interval: '5m' } }).status, 'SEMANTICS_UNSUPPORTED');
assert.equal(usLeanCandidate({ ...strategy, market: { ...strategy.market, exchange: 'NASDAQ' } }).status, 'SEMANTICS_UNSUPPORTED');

function cacheModule(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}
cacheModule('../src/lib/supabase/server.ts', { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'us-owner' } }, error: null }) } }) });
let workerConfigured = false;
let paperVerified = false;
let paperCalls = 0;
let snapshotCalls = 0;
cacheModule('../src/lib/market-data/us-registry-store.ts', { loadUsInstrumentEligibility: (symbol: string) => ({ eligible: true, instrument: { instrumentId: `US:${symbol}`, symbol, securityType: 'ETF', listingVenue: symbol === 'SPY' ? 'NYSE_ARCA' : 'NASDAQ', currency: 'USD', timezone: 'America/New_York', leanMarket: 'USA', providerSymbol: symbol, wholeSharesOnly: true, backtestStatus: 'RESEARCH_CANDIDATE', paperStatus: 'PAPER_CANDIDATE', liveStatus: 'DISABLED' } }) });
cacheModule('../src/lib/execution/us-data-readiness.ts', {
  usWorkerConfiguration: () => workerConfigured ? { url: 'http://us-lean.offline.invalid', secret: 'secret' } : null,
  loadVerifiedUsSnapshot: async () => {
    snapshotCalls += 1;
    return { snapshotId: '0123456789abcdef', manifest: { bars_sha256: `sha256:${'a'.repeat(64)}` }, bars: [{ timestamp: '2026-01-01T13:30:00Z' }, { timestamp: '2026-04-02T13:30:00Z' }] };
  },
});
cacheModule('../src/lib/execution/broker-paper.ts', {
  BrokerPaperRequiredError: class BrokerPaperRequiredError extends Error { readonly code = 'BROKER_PAPER_REQUIRED'; },
  requireVerifiedAlpacaPaper: async () => {
    paperCalls += 1;
    if (!paperVerified) throw new Error('BROKER_PAPER_REQUIRED');
  },
});
const { usExecutionPreflight } = require('../src/lib/execution/us-preflight.ts');

void (async () => {
  const missingWorker = await usExecutionPreflight({ strategy_ir: strategy, data_snapshot_id: '0123456789abcdef', period: '3mo' }, 'us-owner', 'BACKTEST');
  assert.equal(missingWorker.ok, false);
  assert.equal(missingWorker.decisions.BACKTEST.issues[0].code, 'US_LEAN_NOT_CONFIGURED');
  assert.equal(snapshotCalls, 1);
  assert.equal(paperCalls, 0, 'backtest must not require broker paper credentials');

  workerConfigured = true;
  const backtest = await usExecutionPreflight({ strategy_ir: strategy, data_snapshot_id: '0123456789abcdef', period: '3mo' }, 'us-owner', 'BACKTEST');
  assert.equal(backtest.ok, true);
  assert.equal(backtest.snapshot.snapshotId, '0123456789abcdef');
  assert.equal(backtest.decisions.PAPER.status, 'SEMANTICS_UNSUPPORTED');
  assert.equal(backtest.decisions.LIVE.status, 'SEMANTICS_UNSUPPORTED');
  const insufficientPeriod = await usExecutionPreflight({ strategy_ir: strategy, data_snapshot_id: '0123456789abcdef', period: '1y' }, 'us-owner', 'BACKTEST');
  assert.equal(insufficientPeriod.ok, false);
  assert.equal(insufficientPeriod.decisions.BACKTEST.issues[0].code, 'US_DATA_PERIOD_NOT_COVERED');

  const paper = await usExecutionPreflight({ strategy_ir: strategy, data_snapshot_id: '0123456789abcdef', period: '3mo', mode: 'PAPER' }, 'us-owner', 'PAPER');
  assert.equal(paper.ok, false);
  assert.equal(paper.decisions.PAPER.issues[0].code, 'BROKER_PAPER_REQUIRED');
  assert.equal(paperCalls, 1);
  paperVerified = true;
  const verified = await usExecutionPreflight({ strategy_ir: strategy, data_snapshot_id: '0123456789abcdef', period: '3mo', mode: 'PAPER' }, 'us-owner', 'PAPER');
  assert.equal(verified.ok, true);
  assert.equal(verified.decisions.PAPER.engine, 'US_ALPACA_PAPER');
  assert.equal(verified.decisions.LIVE.status, 'SEMANTICS_UNSUPPORTED');
  const genericPaper = await usExecutionPreflight({ strategy_ir: { ...strategy, market: { ...strategy.market, symbols: ['NVDA'], exchange: 'NASDAQ' } }, data_snapshot_id: '0123456789abcdef', period: '3mo', mode: 'PAPER' }, 'us-owner', 'PAPER');
  assert.equal(genericPaper.ok, false);
  assert.match(genericPaper.decisions.PAPER.issues[0].message, /currently limited to SPY/);
  assert.equal(paperCalls, 2, 'generic PAPER rejection occurs before any broker dispatch');
  const live = await usExecutionPreflight({ strategy_ir: { ...strategy, market: { ...strategy.market, symbols: ['NVDA'], exchange: 'NASDAQ' } }, data_snapshot_id: '0123456789abcdef', period: '3mo', mode: 'LIVE' }, 'us-owner', 'LIVE');
  assert.equal(live.ok, false);
  assert.equal(live.decisions.LIVE.status, 'SEMANTICS_UNSUPPORTED');
  console.log('PASS: SPY US candidate, snapshot/worker readiness, broker-paper separation, and live-disabled preflight.');
})().catch(error => { console.error(error); process.exitCode = 1; });
