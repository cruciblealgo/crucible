import assert from 'node:assert/strict';

const {
  buildTaxLossHarvestPlan,
  reconstructFifoLotsFromFills,
} = require('../src/lib/rebalance/tlh-engine.ts');
const { resolveTlhProxy } = require('../src/lib/rebalance/tlh-proxies.ts');
const { TIER_QUOTAS } = require('../src/lib/tier-service.ts');
const { callMcpTool } = require('../src/lib/mcp/server-tools.ts');

void (async () => {
  const asOf = new Date('2026-12-14T10:00:00Z');

  // 1. Distinct-index proxy selection: SPY must NEVER map to VOO
  const spyProxy = resolveTlhProxy('SPY', 'US');
  assert.ok(spyProxy, 'Expected proxy for SPY');
  assert.notEqual(spyProxy.proxySymbol, 'VOO', 'SPY must not map to VOO (same S&P 500 index)');
  assert.ok(['VTI', 'ITOT', 'SCHB'].includes(spyProxy.proxySymbol));

  const niftyProxy = resolveTlhProxy('NIFTYBEES', 'INDIA');
  assert.ok(niftyProxy, 'Expected proxy for NIFTYBEES');
  assert.ok(['NIFTYIETF', 'SETFNIF50', 'JUNIORBEES'].includes(niftyProxy.proxySymbol));

  // 2. US 30-day wash-sale block & IRS external-account warning
  const usWashPlan = buildTaxLossHarvestPlan({
    market: 'US',
    asOfDate: asOf,
    lots: [
      {
        symbol: 'SPY',
        quantity: 10,
        costBasisPerShare: 580,
        currentPrice: 540,
        acquiredAt: '2026-11-25T10:00:00Z',
        isExactLot: true,
      },
      {
        symbol: 'QQQ',
        quantity: 10,
        costBasisPerShare: 520,
        currentPrice: 480,
        acquiredAt: '2026-06-01T10:00:00Z',
        isExactLot: true,
      },
    ],
    recentActivity: [
      {
        symbol: 'SPY',
        side: 'BUY',
        quantity: 2,
        price: 560,
        executedAt: '2026-11-25T10:00:00Z',
      },
    ],
  });

  assert.equal(usWashPlan.lotPrecision, 'EXACT_FIFO');
  assert.equal(usWashPlan.skippedCandidates.length, 1);
  assert.equal(usWashPlan.skippedCandidates[0].symbol, 'SPY');
  assert.equal(usWashPlan.skippedCandidates[0].washSaleBlocked, true);
  assert.equal(usWashPlan.eligibleCandidates.length, 1);
  assert.equal(usWashPlan.eligibleCandidates[0].symbol, 'QQQ');
  assert.equal(usWashPlan.eligibleCandidates[0].taxRateUsed, 0.32); // US STCG default
  assert.ok(usWashPlan.warnings.some((w: string) => /external, spousal, or IRA/i.test(w)));

  // 3. India STCG 20% vs LTCG 12.5% + same-day delivery guard (NO 30-day US wash-sale block)
  const indiaPlan = buildTaxLossHarvestPlan({
    market: 'INDIA',
    asOfDate: asOf,
    lots: [
      {
        symbol: 'TCS',
        quantity: 50,
        costBasisPerShare: 4100,
        currentPrice: 3800,
        acquiredAt: '2026-09-01T10:00:00Z', // <= 365d -> STCG 20%
        isExactLot: true,
      },
      {
        symbol: 'HDFCBANK',
        quantity: 100,
        costBasisPerShare: 1800,
        currentPrice: 1650,
        acquiredAt: '2024-01-10T10:00:00Z', // > 365d -> LTCG 12.5%
        isExactLot: true,
      },
      {
        symbol: 'INFY',
        quantity: 40,
        costBasisPerShare: 1900,
        currentPrice: 1700,
        acquiredAt: '2026-12-14T04:30:00Z', // Same-day activity -> blocked
        isExactLot: true,
      },
    ],
    recentActivity: [
      {
        symbol: 'TCS',
        side: 'BUY',
        quantity: 10,
        price: 3900,
        executedAt: '2026-12-01T10:00:00Z', // 13 days ago: allowed in India!
      },
      {
        symbol: 'INFY',
        side: 'BUY',
        quantity: 40,
        price: 1900,
        executedAt: '2026-12-14T04:30:00Z', // Same day -> blocked
      },
    ],
  });

  const tcsCand = indiaPlan.eligibleCandidates.find((c: any) => c.symbol === 'TCS');
  const hdfcCand = indiaPlan.eligibleCandidates.find((c: any) => c.symbol === 'HDFCBANK');
  const infySkipped = indiaPlan.skippedCandidates.find((c: any) => c.symbol === 'INFY');

  assert.ok(tcsCand, 'TCS should be eligible (India does not apply US 30-day wash-sale block)');
  assert.equal(tcsCand.taxTerm, 'SHORT_TERM');
  assert.equal(tcsCand.taxRateUsed, 0.2);
  assert.ok(hdfcCand, 'HDFCBANK should be eligible');
  assert.equal(hdfcCand.taxTerm, 'LONG_TERM');
  assert.equal(hdfcCand.taxRateUsed, 0.125);
  assert.ok(infySkipped && infySkipped.sameDayDeliveryBlocked === true);

  // 4. Fee-hurdle rejection of tiny losses
  const tinyPlan = buildTaxLossHarvestPlan({
    market: 'US',
    asOfDate: asOf,
    minLossThreshold: 10,
    minBenefitMultiplier: 2.0,
    lots: [
      {
        symbol: 'GLD',
        quantity: 100,
        costBasisPerShare: 240.15,
        currentPrice: 240.0, // $15 loss -> $4.80 tax savings vs ~$24.08 round-trip cost -> rejected!
        acquiredAt: '2026-08-01T10:00:00Z',
        isExactLot: true,
      },
    ],
  });
  assert.equal(tinyPlan.eligibleCandidates.length, 0);
  assert.equal(tinyPlan.skippedCandidates.length, 1);
  assert.match(tinyPlan.skippedCandidates[0].skipReason || '', /cost hurdle/i);

  // 5. FIFO lot reconstruction + Average-cost fallback tagging
  const fifoLots = reconstructFifoLotsFromFills(
    [
      { symbol: 'SPY', side: 'BUY', quantity: 5, price: 500, executedAt: '2026-01-01T10:00:00Z' },
      { symbol: 'SPY', side: 'BUY', quantity: 5, price: 600, executedAt: '2026-05-01T10:00:00Z' },
      { symbol: 'SPY', side: 'SELL', quantity: 5, price: 550, executedAt: '2026-06-01T10:00:00Z' },
    ],
    { SPY: 540 }
  );
  assert.equal(fifoLots.length, 1);
  assert.equal(fifoLots[0].costBasisPerShare, 600); // First lot sold via FIFO, second lot (600) remains

  const avgCostPlan = buildTaxLossHarvestPlan({
    market: 'US',
    lots: [{ symbol: 'SPY', quantity: 5, costBasisPerShare: 580, currentPrice: 540, isExactLot: false }],
  });
  assert.equal(avgCostPlan.lotPrecision, 'ESTIMATED_AVG_COST');

  // 6. Tier gating: Starter gets read-only scan, Pro gets full paired legs + approvalUrl
  assert.equal(TIER_QUOTAS.starter.tlhFullPreview, false);
  assert.equal(TIER_QUOTAS.pro.tlhFullPreview, true);
  assert.equal(TIER_QUOTAS.institutional.tlhFullPreview, true);

  // Mocked MCP call (without Supabase dependency by passing explicit lots? Note executePreviewTaxLossHarvest queries recentOrders via Supabase, so verify tier flags & schema via listMcpTools/callMcpTool validation)
  const badRes = await callMcpTool(
    'preview_tax_loss_harvest',
    { market: 'CRYPTO' },
    { userId: 'u1', keyId: 'k1', scopes: ['mcp:tools'], tier: 'starter', origin: 'https://www.cruciblealgo.com' }
  );
  assert.equal(badRes.isError, true);

  console.log('PASS: TLH engine US 30-day wash-sale guard, distinct-index proxies (no SPY<->VOO), India STCG/LTCG + same-day delivery guard, fee hurdle, FIFO reconstruction, and tier gating.');
})();
