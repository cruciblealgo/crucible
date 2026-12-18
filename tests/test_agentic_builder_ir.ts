/** Offline IR-only agentic-builder route regressions. Run: npx tsx tests/test_agentic_builder_ir.ts */
import assert from 'node:assert/strict';

let providerResponse: unknown;
let providerCalls = 0;
let providerPrompt = '';

function cacheModule(modulePath: string, exports: unknown) {
  const resolved = require.resolve(modulePath);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

cacheModule('../src/lib/rate-limiter.ts', {
  checkRateLimit: () => ({ success: true }),
  RATE_LIMIT_PRESETS: { AI_BUILDER: {} },
});
cacheModule('../src/lib/llm-defense-guard.ts', {
  verifyTurnstile: async () => ({ success: true }),
  checkGuestCap: async () => ({ allowed: true }),
  runWithLLMConcurrencyLimit: async <T,>(work: () => Promise<T>) => work(),
});
cacheModule('../src/lib/bedrock.ts', {
  isBedrockConfigured: () => true,
  invokeBedrockWithHopping: async (request: { systemPrompt: string }) => {
    providerCalls += 1;
    providerPrompt = request.systemPrompt;
    return JSON.stringify(providerResponse);
  },
});
cacheModule('../src/lib/azure-ai-client.ts', { isAzureAIConfigured: () => false });

function validIR() {
  return {
    meta: {
      name: 'IR Momentum', version: '1.0.0', author: 'offline-test',
      description: 'Schema-driven momentum.', tags: [], archetype: 'EQUITY_INTRADAY_EMA_CROSSOVER',
    },
    market: { exchange: 'NSE', asset_class: 'EQUITY', symbols: ['NIFTY50'] },
    timeframe: { candle_interval: '15m', mandatory_square_off: '15:15' },
    entry_conditions: [{
      logic: 'AND',
      conditions: [{
        indicator: 'EMA', params: { period: 20 }, field: 'value', operator: 'CROSSES_ABOVE',
        compare_to: { indicator: 'EMA', params: { period: 50 }, field: 'value' },
      }],
    }],
    execution_legs: [{ leg_id: 'L1', instrument_type: 'EQUITY', action: 'BUY', margin_sequence_priority: 1 }],
    risk_management: {
      target_profit: { mode: 'PERCENTAGE', value: 2 },
      stop_loss: { mode: 'PERCENTAGE', value: 1 },
      position_sizing: 'RISK_PERCENTAGE', position_size_value: 1,
    },
  };
}

function hasSourcePayload(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasSourcePayload);
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value as Record<string, unknown>).some(([key, nested]) => {
    const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    return ['pythoncode', 'signalcode', 'generatedcode', 'sourcecode', 'wrapperpythoncode', 'pinescriptcode'].includes(normalized)
      || hasSourcePayload(nested);
  });
}

function request() {
  return new Request('http://local/api/agentic-builder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'Compile a momentum strategy', timeframe: '15m' }),
  });
}

async function run() {
  const route = await import('../src/app/api/agentic-builder/route');

  providerResponse = { resolved_strategy: validIR() };
  let response = await route.POST(request());
  const validBody = await response.json();
  assert.equal(response.status, 200);
  assert.equal(validBody.success, true);
  assert.deepEqual(validBody.strategy_ir.meta, validIR().meta);
  assert.deepEqual(validBody.strategy_ir.entry_conditions, validIR().entry_conditions);
  assert.equal(validBody.strategy_name, 'IR Momentum');
  assert.equal(validBody.backtest_metrics, null);
  assert.equal('python_code' in validBody, false);
  assert.equal('saved_path' in validBody, false);
  assert.equal(hasSourcePayload(validBody), false);
  assert.match(providerPrompt, /StrategyMasterSchema/);
  assert.doesNotMatch(providerPrompt, /win rates between|def backtest_strategy|simulate_credit_spread_pnl/);

  providerResponse = { strategy_ir: validIR() };
  response = await route.POST(request());
  assert.equal(response.status, 200);
  assert.equal((await response.json()).strategy_ir.meta.name, 'IR Momentum');

  providerResponse = validIR();
  response = await route.POST(request());
  assert.equal(response.status, 200);
  assert.equal((await response.json()).strategy_ir.market.symbols[0], 'NIFTY50');

  providerResponse = { strategy_ir: { ...validIR(), entry_conditions: [] } };
  response = await route.POST(request());
  assert.equal(response.status, 422);
  assert.equal((await response.json()).success, false);

  providerResponse = { strategy_ir: validIR(), pythonCode: 'raise RuntimeError("never execute")' };
  response = await route.POST(request());
  assert.equal(response.status, 422);
  assert.match((await response.json()).error, /forbidden generated source payload/);

  providerResponse = { pythonCode: 'print("not IR")' };
  response = await route.POST(request());
  assert.equal(response.status, 422);

  const callsBeforeFailure = providerCalls;
  providerResponse = null;
  response = await route.POST(request());
  assert.equal(response.status, 500);
  assert.ok(providerCalls > callsBeforeFailure);

  console.log('PASS: agentic-builder emits validated IR, rejects invalid/source payloads, and reports honest failures');
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
