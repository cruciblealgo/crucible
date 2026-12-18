import assert from 'node:assert/strict';

function cacheModule(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

let isPaper = true;
let missingCredentials = false;
let accountResponse: any = { id: 'alpaca-paper-id', account_number: 'PAPER-001', status: 'ACTIVE' };
let accountRequests = 0;
let assetResponse: any = { symbol: 'SPY', status: 'active', tradable: true, asset_class: 'us_equity', exchange: 'NYSE_ARCA' };
cacheModule('../src/lib/us-execution-client.ts', {
  getUsExecutionCredentials: async () => {
    if (missingCredentials) throw new Error('Connect an active Alpaca account.');
    return {
    isPaper,
    account: { broker_metadata: { data_entitlement: 'IEX' } },
    };
  },
  alpacaRequest: async (_credentials: unknown, path: string) => {
    if (path === '/v2/assets/SPY') return assetResponse;
    assert.equal(path, '/v2/account');
    accountRequests += 1;
    return accountResponse;
  },
});
const { requireVerifiedAlpacaPaper, requireTradablePaperAsset, BrokerPaperRequiredError } = require('../src/lib/execution/broker-paper.ts');

void (async () => {
  missingCredentials = true;
  await assert.rejects(() => requireVerifiedAlpacaPaper('user-1'), BrokerPaperRequiredError);
  assert.equal(accountRequests, 0, 'missing credentials must not trigger a broker request');
  missingCredentials = false;
  const paper = await requireVerifiedAlpacaPaper('user-1');
  assert.equal(paper.environment, 'PAPER');
  assert.equal(paper.accountNumber, 'PAPER-001');
  assert.equal(paper.dataEntitlement, 'IEX');
  assert.equal(accountRequests, 1);

  isPaper = false;
  await assert.rejects(() => requireVerifiedAlpacaPaper('user-1'), BrokerPaperRequiredError);
  assert.equal(accountRequests, 1, 'a live account must never be contacted as paper');

  isPaper = true;
  accountResponse = { id: 'alpaca-paper-id', account_number: 'PAPER-001', status: 'SUSPENDED' };
  await assert.rejects(() => requireVerifiedAlpacaPaper('user-1'), /did not confirm an active PAPER account/);
  assert.equal(accountRequests, 2);
  accountResponse = { id: 'alpaca-paper-id', account_number: 'PAPER-001', status: 'ACTIVE', trading_blocked: true };
  await assert.rejects(() => requireVerifiedAlpacaPaper('user-1'), /trading is blocked/);
  accountResponse = { id: 'alpaca-paper-id', account_number: 'PAPER-001', status: 'ACTIVE', trading_blocked: false };
  const verified = await requireVerifiedAlpacaPaper('user-1');
  const asset = await requireTradablePaperAsset(verified, 'SPY');
  assert.equal(asset.instrument.symbol, 'SPY');
  assetResponse = { ...assetResponse, tradable: false };
  await assert.rejects(() => requireTradablePaperAsset(verified, 'SPY'), /listing\/tradability/);
  console.log('PASS: verified active/unblocked PAPER account, broker asset eligibility, no simulator or live fallback.');
})().catch(error => { console.error(error); process.exitCode = 1; });
