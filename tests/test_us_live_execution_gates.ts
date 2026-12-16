import assert from 'node:assert/strict';

function cacheModule(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

// Keep this unit test isolated from Supabase and broker networking. The live
// gate dependencies are injected below, so these modules are never called.
cacheModule('../src/lib/supabase/service.ts', {
  createServiceClient: () => {
    throw new Error('service client must not be called by the gate unit test');
  },
});
cacheModule('../src/lib/us-execution-client.ts', {
  getUsAutomationSettings: async () => ({ enabled: false, isPaper: false }),
});
cacheModule('../src/lib/pretrade-safety-gate.ts', {
  assertTradingAllowed: async () => undefined,
});
cacheModule('../src/lib/portfolio/system-guard.ts', {
  assertSystemNotHalted: async () => undefined,
  assertCorporateActionDriftSanity: () => undefined,
  recordRebalanceAuditEvent: async () => ({}),
});
cacheModule('../src/lib/execution/us-session-guard.ts', {
  checkUsMarketSession: () => ({ allowed: true }),
  calculateLimitCollar: ({ decisionPrice }: { decisionPrice: number }) => decisionPrice,
});
cacheModule('../src/lib/execution/fee-calculator.ts', {
  calculateMarketFees: async () => ({ total_fee_deducted: 0 }),
});
cacheModule('../src/lib/execution/broker-paper.ts', {
  requireVerifiedAlpacaPaper: async () => {
    throw new Error('paper verification must not be called by the gate unit test');
  },
  requireVerifiedAlpacaLive: async () => {
    throw new Error('live verification must not be called by the gate unit test');
  },
});
cacheModule('../src/lib/execution/adapters/alpaca-adapter.ts', {
  AlpacaExecutionAdapter: class {},
});

const { assertUsLiveExecutionAllowed } = require('../src/lib/execution/us-async-rebalancer.ts');

async function main() {
  const originalFlag = process.env.ALLOW_US_LIVE_REBALANCE;
  try {
    delete process.env.ALLOW_US_LIVE_REBALANCE;
    let settingsRead = false;
    await assert.rejects(
      () => assertUsLiveExecutionAllowed('user-1', {
        getSettings: async () => {
          settingsRead = true;
          return { enabled: true, isPaper: false };
        },
        assertTradingAllowed: async () => undefined,
      }),
      (error: any) => error.code === 'LIVE_REBALANCE_DISABLED' && error.status === 403,
    );
    assert.equal(settingsRead, false, 'the deployment kill switch must fail before reading account settings');

    process.env.ALLOW_US_LIVE_REBALANCE = 'true';
    let riskGateCalled = false;
    await assert.rejects(
      () => assertUsLiveExecutionAllowed('user-1', {
        // Simulates auto_execution_enabled !== true or
        // live_execution_confirmed !== true (getUsAutomationSettings returns
        // enabled=false whenever either live prerequisite is missing).
        getSettings: async () => ({ enabled: false, isPaper: false }),
        assertTradingAllowed: async () => {
          riskGateCalled = true;
        },
      }),
      (error: any) => error.code === 'LIVE_AUTOMATION_NOT_CONFIRMED' && error.status === 403,
    );
    assert.equal(riskGateCalled, false, 'unconfirmed live automation must fail before the risk gate');

    await assert.doesNotReject(() => assertUsLiveExecutionAllowed('user-1', {
      getSettings: async () => ({ enabled: true, isPaper: false }),
      assertTradingAllowed: async () => {
        riskGateCalled = true;
      },
    }));
    assert.equal(riskGateCalled, true, 'the pre-trade risk gate must run for confirmed live automation');
  } finally {
    if (originalFlag === undefined) delete process.env.ALLOW_US_LIVE_REBALANCE;
    else process.env.ALLOW_US_LIVE_REBALANCE = originalFlag;
  }

  console.log('PASS: US LIVE rebalance deployment, confirmation, and pre-trade gates fail closed.');
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
