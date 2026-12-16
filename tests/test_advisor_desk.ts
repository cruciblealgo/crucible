import assert from 'node:assert/strict';
import {
  advisorSlotLimit,
  computeClientRebalancePreview,
  defaultExecutionModeForMarket,
  parseAdvisorImportCsv,
  type AdvisorClientRecord,
} from '../src/lib/advisor/advisor-desk';
import {
  decryptAdvisorClientPayload,
  encryptAdvisorClientPayload,
  maskClientLabel,
} from '../src/lib/advisor/advisor-crypto';
import {
  parseAddClientPrompt,
  parsePortfolioPromptAllocations,
} from '../src/lib/assistant/workspace-assistant';

// 1. Tier slot limits & market execution mode
assert.equal(advisorSlotLimit('starter'), 1);
assert.equal(advisorSlotLimit('pro'), 3);
assert.equal(advisorSlotLimit('institutional'), 10);
assert.equal(defaultExecutionModeForMarket('IN'), 'IN_CLIENT_CONSENT_HANDOFF');
assert.equal(defaultExecutionModeForMarket('US'), 'US_ADVISOR_DISPATCH');

// 2. Universal CSV importer (multi-client Excel / Orion / MProfit)
const sampleCsv = `client_name,market,broker,account_id,strategy_name,symbol,target_weight,quantity,price,cash
Sharma Family Office,IN,ZERODHA,ZR9912,Core Nifty + Gold,NIFTYBEES.NS,60,100,270,50000
Sharma Family Office,IN,ZERODHA,ZR9912,Core Nifty + Gold,GOLDBEES.NS,40,50,70,50000
Apex US Growth,US,SCHWAB,SW-8841,US Core ETF,SPY,70,20,580,5000
Apex US Growth,US,SCHWAB,SW-8841,US Core ETF,TLT,30,30,90,5000`;

const parsed = parseAdvisorImportCsv(sampleCsv);
assert.equal(parsed.errors.length, 0);
assert.equal(parsed.clients.length, 2);
assert.equal(parsed.clients[0].client_label, 'Sharma Family Office');
assert.equal(parsed.clients[0].market, 'IN');
assert.equal(parsed.clients[0].rebalance_policy.targetAllocations[0].symbol, 'NIFTYBEES');
assert.equal(parsed.clients[1].client_label, 'Apex US Growth');
assert.equal(parsed.clients[1].market, 'US');
assert.equal(parsed.clients[1].broker, 'SCHWAB');

// 3. Deterministic whole-share rebalance preview (SELL-first, two-stage detection, deterministic hash)
const indiaClient: AdvisorClientRecord = {
  id: '11111111-1111-1111-1111-111111111111',
  advisor_user_id: '22222222-2222-2222-2222-222222222222',
  client_label: 'Sharma Family Office',
  market: 'IN',
  broker: 'ZERODHA',
  strategy_name: 'Core Nifty + Gold',
  rebalance_policy: {
    frequency: 'DRIFT_BAND',
    driftThresholdPct: 5,
    cashBufferPct: 2,
    targetAllocations: [
      { symbol: 'NIFTYBEES', exchange: 'NSE', targetWeightPct: 50 },
      { symbol: 'GOLDBEES', exchange: 'NSE', targetWeightPct: 50 },
    ],
  },
  current_holdings: [
    { symbol: 'NIFTYBEES', quantity: 300, price: 270 },
    { symbol: 'GOLDBEES', quantity: 100, price: 70 },
  ],
  cash_available: 1000,
  execution_mode: 'IN_CLIENT_CONSENT_HANDOFF',
  source_format: 'EXCEL_CSV',
  status: 'ACTIVE',
};

const preview1 = computeClientRebalancePreview(indiaClient);
const preview2 = computeClientRebalancePreview(indiaClient);
assert.equal(preview1.planHash, preview2.planHash, 'planHash must be deterministic');
assert.ok(preview1.needsRebalance, 'drift > 5% should trigger rebalance');
assert.equal(preview1.legs[0].side, 'SELL', 'SELL legs must come before BUY legs');
assert.equal(preview1.twoStageRequired, true, 'low cash with sells should flag SEBI two-stage');

// 4. Fail-closed on missing prices (never fabricates price)
const missingPriceClient: AdvisorClientRecord = {
  ...indiaClient,
  rebalance_policy: {
    frequency: 'DRIFT_BAND',
    driftThresholdPct: 5,
    cashBufferPct: 0,
    targetAllocations: [
      { symbol: 'NIFTYBEES', exchange: 'NSE', targetWeightPct: 50 },
      { symbol: 'UNPRICED_ETF', exchange: 'NSE', targetWeightPct: 50 },
    ],
  },
};
const missingPreview = computeClientRebalancePreview(missingPriceClient);
assert.deepEqual(missingPreview.missingPriceSymbols, ['UNPRICED_ETF']);
assert.ok(!missingPreview.legs.some((l) => l.symbol === 'UNPRICED_ETF'));

// 5. AES-256-GCM envelope encryption & label masking
void (async () => {
  assert.equal(maskClientLabel('Sharma Family Office'), 'Sh***e');
  const sensitive = {
    client_label: 'Sharma Family Office',
    client_email: 'sharma@example.com',
    broker_account_id: 'ZR9912',
    current_holdings: [{ symbol: 'NIFTYBEES', quantity: 100, price: 270 }],
    cash_available: 50000,
  };
  const blob = await encryptAdvisorClientPayload(sensitive);
  assert.equal(blob.is_encrypted, true);
  assert.ok(!blob.encrypted_payload.includes('Sharma'), 'ciphertext must not contain plaintext name');
  assert.ok(!blob.encrypted_payload.includes('ZR9912'), 'ciphertext must not contain plaintext account ID');

  const decrypted = await decryptAdvisorClientPayload({
    ...blob,
    client_label: maskClientLabel(sensitive.client_label),
  });
  assert.deepEqual(decrypted, sensitive);

  // 6. Assistant prompt parsers
  const portfolioAllocs = parsePortfolioPromptAllocations('Build 60% NIFTYBEES, 25% GOLDBEES, 15% LIQUIDBEES');
  assert.equal(portfolioAllocs.length, 3);
  assert.equal(portfolioAllocs[0].symbol, 'NIFTYBEES');
  assert.equal(portfolioAllocs[0].weight, 60);

  const addClient = parseAddClientPrompt('Add client Rahul Mehta on Zerodha with 50% NIFTYBEES, 50% GOLDBEES, cash 200000');
  assert.ok(addClient);
  assert.equal(addClient.client_label, 'Rahul Mehta');
  assert.equal(addClient.market, 'IN');
  assert.equal(addClient.broker, 'ZERODHA');
  assert.equal(addClient.cash_available, 200000);
  assert.equal(addClient.allocations.length, 2);

  console.log('PASS: Advisor Desk tier limits, CSV importer, KMS envelope encryption, assistant parsers, and whole-share rebalance math.');
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
