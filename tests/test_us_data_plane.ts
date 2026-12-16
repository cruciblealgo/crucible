import assert from 'node:assert/strict';
import { DATA_ENTITLEMENTS, brokerPaperDecision, dataUsageDecision } from '../src/lib/market-data/entitlement';
import { usResearchInstrument } from '../src/lib/market-data/us-instruments';
import { normalizeAlpacaBar, validateBars, createSnapshotManifest } from '../src/lib/market-data/snapshot';
import { fetchAlpacaHistoricalDailyPage, fetchAlpacaCorporateActions } from '../src/lib/market-data/alpaca';
import { normalizeUsCorporateActions, createUsResearchSnapshot } from '../src/lib/market-data/us-research-snapshot';

const spy = usResearchInstrument('spy');
assert.equal(spy?.listingVenue, 'NYSE_ARCA');
assert.equal(spy?.leanMarket, 'USA');
assert.equal(spy?.liveStatus, 'ENABLED');
assert.equal(usResearchInstrument('ES'), null);
assert.equal(dataUsageDecision(DATA_ENTITLEMENTS.ALPACA_IEX, 'BACKTEST').allowed, false);
assert.equal(dataUsageDecision(DATA_ENTITLEMENTS.ALPACA_IEX, 'LIVE').allowed, false);
assert.equal(dataUsageDecision(DATA_ENTITLEMENTS.ALPACA_IEX, 'PAPER').allowed, false);
assert.equal(dataUsageDecision(DATA_ENTITLEMENTS.USER_BROKER, 'BACKTEST').allowed, false);
assert.equal(dataUsageDecision(DATA_ENTITLEMENTS.USER_BROKER, 'LIVE').allowed, true);
assert.equal(dataUsageDecision(DATA_ENTITLEMENTS.USER_BROKER, 'PAPER').allowed, false);
assert.equal(dataUsageDecision({ ...DATA_ENTITLEMENTS.ALPACA_IEX, status: 'INTERNAL_APPROVED' }, 'PAPER').allowed, false);
assert.equal(brokerPaperDecision(null).allowed, false);
assert.equal(brokerPaperDecision({ broker: 'ALPACA', accountId: 'paper-account', environment: 'PAPER', credentialsPresent: true, accountVerified: true, dataEntitlement: 'IEX' }).allowed, true);
assert.equal(brokerPaperDecision({ broker: 'ALPACA', accountId: 'live-account', environment: 'PAPER', credentialsPresent: false, accountVerified: true, dataEntitlement: 'IEX' }).allowed, false);

const bar = normalizeAlpacaBar({ t: '2024-01-02T05:00:00Z', o: 100, h: 103, l: 99, c: 102, v: 1000, n: 10, vw: 101 });
assert.equal(validateBars([bar], { adjustment: 'raw' }).length, 1);
assert.throws(() => validateBars([bar, bar], { adjustment: 'raw' }), /strictly increasing/);
assert.throws(() => normalizeAlpacaBar({ t: 'invalid', o: 1, h: 2, l: 1, c: 1, v: 1 }));
assert.throws(() => createSnapshotManifest({ instrumentId: 'US:SPY', listingVenue: 'NYSE_ARCA', feed: 'ALPACA_SIP_HISTORICAL', timeframe: '1Day', start: '2024-01-01', end: '2024-01-03', adjustment: 'raw', bars: [bar], rawResponses: [{}], entitlement: { status: 'REVIEW_REQUIRED', reference: 'pending' } }), /ENTITLEMENT/);
const manifest = createSnapshotManifest({ instrumentId: 'US:SPY', listingVenue: 'NYSE_ARCA', feed: 'ALPACA_SIP_HISTORICAL', timeframe: '1Day', start: '2024-01-01', end: '2024-01-03', adjustment: 'raw', bars: [bar], rawResponses: [{ source: 'test' }], entitlement: { status: 'INTERNAL_APPROVED', reference: 'reviewed-terms' } });
assert.equal(manifest.coverage, 'CONSOLIDATED_US_HISTORICAL');
assert.equal(manifest.consolidated_tape, false);
assert.match(manifest.bars_sha256, /^sha256:/);
assert.equal(manifest.entitlement.reference, 'reviewed-terms');

const byokManifest = createSnapshotManifest({ instrumentId: 'US:SPY', listingVenue: 'NYSE_ARCA', feed: 'ALPACA_SIP_HISTORICAL', timeframe: '1Day', start: '2024-01-01', end: '2024-01-03', adjustment: 'raw', bars: [bar], rawResponses: [{ source: 'byok-test' }], entitlement: { status: 'BYOK_APPROVED', reference: 'byok-user-123' } });
assert.equal(byokManifest.entitlement.status, 'BYOK_APPROVED');
assert.equal(byokManifest.entitlement.reference, 'byok-user-123');
const actions = normalizeUsCorporateActions([{ id: 'div-1', symbol: 'SPY', ex_date: '2024-01-02', rate: 0.25 }], 'US:SPY', [{ source: 'offline-actions' }]);
const research = createUsResearchSnapshot({ instrumentId: 'US:SPY', listingVenue: 'NYSE_ARCA', start: '2024-01-01', end: '2024-01-03', bars: [bar], manifest, corporateActions: actions, delistings: [] });
assert.equal(research.corporate_actions[0].cash_amount, 0.25);
assert.equal(research.corporate_actions[0].instrument_id, 'US:SPY');
assert.equal(research.snapshot_id, manifest.bars_sha256.slice(7, 23));
assert.equal(research.delistings.length, 0);
assert.throws(() => normalizeUsCorporateActions([{ id: 'bad', symbol: 'SPY', ex_date: '2024-01-02', rate: -1 }], 'US:SPY', []));

const originalFetch = globalThis.fetch;
const originalKey = process.env.APCA_API_KEY_ID;
const originalSecret = process.env.APCA_API_SECRET_KEY;
delete process.env.APCA_API_KEY_ID;
delete process.env.APCA_API_SECRET_KEY;
void (async () => {
  try {
    await assert.rejects(() => fetchAlpacaHistoricalDailyPage({ symbol: 'SPY', start: '2024-01-01', end: '2024-01-03', adjustment: 'raw' }), /CREDENTIALS/);
    process.env.APCA_API_KEY_ID = 'test';
    process.env.APCA_API_SECRET_KEY = 'test';
    let requested: URL | undefined;
    globalThis.fetch = async input => {
      requested = new URL(String(input));
      return new Response(JSON.stringify({ bars: { SPY: [{ t: '2024-01-02T05:00:00Z', o: 100, h: 103, l: 99, c: 102, v: 1000, n: 10, vw: 101 }] }, next_page_token: null }), { status: 200 });
    };
    const page = await fetchAlpacaHistoricalDailyPage({ symbol: 'SPY', start: '2024-01-01', end: '2024-01-03', adjustment: 'raw' });
    assert.equal(requested?.searchParams.get('feed'), 'sip');
    assert.equal(requested?.searchParams.get('adjustment'), 'raw');
    assert.equal(page.bars.length, 1);
    await assert.rejects(() => fetchAlpacaHistoricalDailyPage({ symbol: 'SPY', start: '2024-01-01', end: '2024-01-03', adjustment: 'raw', now: new Date('2024-01-03T00:10:00Z') }), /SIP_RECENCY_RESTRICTED/);
    globalThis.fetch = async () => new Response(JSON.stringify({ message: 'subscription required' }), { status: 403 });
    await assert.rejects(() => fetchAlpacaHistoricalDailyPage({ symbol: 'SPY', start: '2024-01-01', end: '2024-01-03', adjustment: 'raw' }), /No feed substitution/);
    const requests: URL[] = [];
    globalThis.fetch = async input => {
      const url = new URL(String(input));
      requests.push(url);
      const firstPage = requests.length === 1;
      return new Response(JSON.stringify({ corporate_actions: firstPage ? {
        cash_dividends: [{ id: 'div-1', symbol: 'SPY', ex_date: '2024-01-02', rate: 0.25 }],
        forward_splits: [{ id: 'split-1', symbol: 'SPY', ex_date: '2024-01-03', old_rate: 1, new_rate: 2 }],
      } : {
        cash_dividends: [{ id: 'div-2', symbol: 'SPY', ex_date: '2024-02-02', rate: 0.3 }],
      }, next_page_token: firstPage ? 'next-page' : null }), { status: 200 });
    };
    const corporateActions = await fetchAlpacaCorporateActions({ symbol: 'SPY', start: '2024-01-01', end: '2024-03-01' });
    assert.equal(corporateActions.dividends.length, 2);
    assert.equal(corporateActions.eventCount, 3);
    assert.equal(corporateActions.actions.forward_splits.length, 1);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].pathname, '/v1/corporate-actions');
    assert.equal(requests[0].searchParams.get('types'), null, 'all provider lifecycle types are requested');
    assert.equal(requests[0].searchParams.get('data_quality'), 'all');
    assert.equal(requests[1].searchParams.get('page_token'), 'next-page');
    assert.equal(requests.some(url => /announcements/.test(url.href)), false);
    globalThis.fetch = async () => new Response(JSON.stringify({ corporate_actions: { cash_dividends: [{ id: 'bad', symbol: 'QQQ', ex_date: '2024-01-02', rate: 0.25 }] }, next_page_token: null }), { status: 200 });
    await assert.rejects(() => fetchAlpacaCorporateActions({ symbol: 'SPY', start: '2024-01-01', end: '2024-03-01' }), /mismatched/);
    console.log('PASS: US registry, historical SIP ingestion, entitlement, snapshot provenance, paginated lifecycle evidence, and no-substitution contracts.');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.APCA_API_KEY_ID; else process.env.APCA_API_KEY_ID = originalKey;
    if (originalSecret === undefined) delete process.env.APCA_API_SECRET_KEY; else process.env.APCA_API_SECRET_KEY = originalSecret;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
