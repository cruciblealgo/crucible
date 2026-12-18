/** Offline seeded analytics regressions. Run: npx tsx tests/test_strategy_ir_engine_semantics.ts */
import assert from 'node:assert/strict';
import { computeMonteCarloSimulation } from '../src/lib/analytics';

const trades = [100, -50, 75, -25, 125, 50].map((pnl, index) => ({
  id: `T-${index}`,
  pnl,
  entryDate: `2026-01-${String(index + 1).padStart(2, '0')}`,
}));

const originalRandom = Math.random;
let randomCalls = 0;
Math.random = () => {
  randomCalls++;
  throw new Error('Monte Carlo must not use the global unseeded PRNG');
};

try {
  const first = computeMonteCarloSimulation(trades, 100_000, 200);
  const second = computeMonteCarloSimulation(trades, 100_000, 200);
  assert.deepEqual(first, second, 'identical ordered inputs must produce identical analytics');
  assert.equal(randomCalls, 0);

  const reorderedKeys = trades.map((trade) => ({
    entryDate: trade.entryDate,
    pnl: trade.pnl,
    id: trade.id,
  }));
  assert.deepEqual(
    computeMonteCarloSimulation(reorderedKeys, 100_000, 200),
    first,
    'canonical object key ordering must not change the seed',
  );

  const changed = trades.map((trade, index) => index === trades.length - 1 ? { ...trade, pnl: 50.01 } : trade);
  assert.notDeepEqual(
    computeMonteCarloSimulation(changed, 100_000, 200),
    first,
    'different trade inputs must be able to produce different paths',
  );
  assert.notDeepEqual(
    computeMonteCarloSimulation(trades, 100_000, 201),
    first,
    'simulation count participates in the canonical seed',
  );
  assert.notDeepEqual(
    computeMonteCarloSimulation(trades, 100_000, 200, { costPerTrade: 10 }),
    first,
    'cost assumptions participate in the canonical seed',
  );
  assert.throws(() => computeMonteCarloSimulation(trades, 0, 200), /positive and finite/);
  assert.throws(() => computeMonteCarloSimulation(trades, 100_000, 0), /positive safe integer/);
  assert.throws(
    () => computeMonteCarloSimulation(trades, 100_000, 200, { costRate: Number.NaN }),
    /costRate must be finite/,
  );

  console.log('PASS: TypeScript Monte Carlo uses canonical, local, reproducible randomness');
} finally {
  Math.random = originalRandom;
}
