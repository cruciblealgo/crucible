import assert from 'node:assert/strict';
import {
  clearOptionsBarsCache,
  getCachedOptionBars,
  upsertCachedOptionBars,
} from '../src/lib/options/historical-cache';
import { loadHistoricalOptionBars } from '../src/lib/options/historical-data';
import {
  applyOptionExecutionSlippage,
  computeOptionsStatutoryFees,
} from '../src/lib/options/fee-model';
import { runOptionsBacktest } from '../src/lib/options/options-backtester';
import {
  buildAlpacaMlegPayload,
  buildPublicMlegPayload,
  buildTradierMlegForm,
  createUpstoxSequentialSubmitter,
  createZerodhaSequentialSubmitter,
  dispatchMultiLegOrder,
  executeIndiaSequentialMultiLeg,
  submitTradierMultiLeg,
} from '../src/lib/options/multileg-router';
import {
  enterOptionsPosition,
  evaluateOpenOptionsTick,
  isExpiryCutoffReached,
  saveWorkerOptionsPosition,
  squareOffAllOpenOptionsPositions,
  type WorkerOptionsPosition,
} from '../src/worker/options-state-machine';
import {
  resolveOptionsStrikesWithGuards,
  type ResolvedOptionLeg,
} from '../src/worker/options-strike-resolver';
import { clearOptionChainCache, fetchLiveOptionChain } from '../src/lib/options/live-option-chain';

function sampleLegs(): ResolvedOptionLeg[] {
  return [
    {
      legId: 'L1',
      optionType: 'CE',
      action: 'BUY',
      strike: 24700,
      expiry: '2026-12-22',
      lots: 30, // 30 * 65 = 1950 > NIFTY freeze 1800 -> tests freeze slicing!
      lotSize: 65,
      bid: 40,
      ask: 42,
      ltp: 41,
      ivPct: 14,
      oi: 50000,
      delta: 0.25,
      gamma: 0.001,
      theta: -3,
      vega: 8,
      spreadPct: 4.8,
      contractSymbol: 'NIFTY_2026-12-22_24700CE',
    },
    {
      legId: 'L2',
      optionType: 'CE',
      action: 'SELL',
      strike: 24500,
      expiry: '2026-12-22',
      lots: 30,
      lotSize: 65,
      bid: 148,
      ask: 150,
      ltp: 149,
      ivPct: 15,
      oi: 120000,
      delta: 0.5,
      gamma: 0.002,
      theta: -6,
      vega: 12,
      spreadPct: 1.3,
      contractSymbol: 'NIFTY_2026-12-22_24500CE',
    },
  ];
}

async function main() {
  process.env.SQLITE_DB_PATH = ':memory:';
  clearOptionsBarsCache();

  // 1. SQLite Options Bar Cache + Historical Loaders (Alpaca, Dhan, Upstox)
  {
    let alpacaCalls = 0;
    const mockAlpacaFetch: typeof globalThis.fetch = async () => {
      alpacaCalls += 1;
      return new Response(
        JSON.stringify({
          bars: {
            SPY261224C00580000: [
              { t: '2026-12-10T14:30:00Z', o: 5.1, h: 5.4, l: 5.0, c: 5.3, v: 200 },
              { t: '2026-12-10T15:00:00Z', o: 5.3, h: 5.6, l: 5.2, c: 5.5, v: 300 },
            ],
          },
          next_page_token: null,
        }),
        { status: 200 }
      );
    };

    const r1 = await loadHistoricalOptionBars({
      underlying: 'SPY',
      market: 'US',
      provider: 'alpaca',
      occSymbols: ['SPY261224C00580000'],
      startDate: '2026-12-10',
      endDate: '2026-12-11',
      timeframe: '15Min',
      credentials: { alpacaKey: 'k', alpacaSecret: 's' },
      fetchImpl: mockAlpacaFetch,
    });
    assert.equal(r1.ok, true);
    assert.equal(r1.dataProvenance, 'REAL_HISTORICAL_BARS');
    assert.equal(r1.bars.length, 2);
    assert.equal(alpacaCalls, 1);

    // Repeat call hits SQLite cache without calling Alpaca
    const r2 = await loadHistoricalOptionBars({
      underlying: 'SPY',
      market: 'US',
      provider: 'alpaca',
      occSymbols: ['SPY261224C00580000'],
      startDate: '2026-12-10',
      endDate: '2026-12-11',
      timeframe: '15Min',
      credentials: { alpacaKey: 'k', alpacaSecret: 's' },
      fetchImpl: mockAlpacaFetch,
    });
    assert.equal(r2.ok, true);
    assert.equal(r2.bars.length, 2);
    assert.equal(alpacaCalls, 1, 'Cached bars must not re-fetch Alpaca');

    // Mocked Dhan rollingoption
    const mockDhanFetch: typeof globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          data: {
            timestamp: [1765359000, 1765362600],
            open: [140, 138],
            high: [145, 142],
            low: [135, 130],
            close: [139, 132],
            iv: [14.5, 14.2],
            oi: [50000, 51000],
            volume: [10000, 12000],
            spot: [24500, 24510],
            strike: [24500, 24500],
          },
        }),
        { status: 200 }
      );
    const dhanRes = await loadHistoricalOptionBars({
      underlying: 'NIFTY',
      market: 'INDIA',
      provider: 'dhan',
      startDate: '2025-12-10',
      endDate: '2025-12-10',
      timeframe: '15Min',
      credentials: { dhanClientId: 'cid', dhanAccessToken: 'tok' },
      fetchImpl: mockDhanFetch,
    });
    assert.equal(dhanRes.ok, true);
    assert.equal(dhanRes.dataProvenance, 'REAL_HISTORICAL_BARS');
    assert.ok(dhanRes.bars.length >= 2);
    assert.ok(getCachedOptionBars({ provider: 'dhan', market: 'INDIA', timeframe: '15Min' }).length >= 2);

    // Mocked Upstox expired candles
    const mockUpstoxFetch: typeof globalThis.fetch = async (url: any) => {
      const s = String(url);
      if (s.includes('expiries')) return new Response(JSON.stringify({ data: ['2026-12-08'] }), { status: 200 });
      if (s.includes('option/contract')) {
        return new Response(
          JSON.stringify({
            data: [{ instrument_key: 'NSE_FO|12345', trading_symbol: 'NIFTY26DEC24500CE', strike_price: 24500, instrument_type: 'CE' }],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({ data: { candles: [['2026-12-08T09:15:00+05:30', 120, 125, 118, 122, 5000, 90000]] } }),
        { status: 200 }
      );
    };
    const upstoxRes = await loadHistoricalOptionBars({
      underlying: 'NIFTY',
      market: 'INDIA',
      provider: 'upstox',
      startDate: '2026-12-08',
      endDate: '2026-12-08',
      timeframe: '15Min',
      credentials: { upstoxAccessToken: 'utok' },
      fetchImpl: mockUpstoxFetch,
    });
    assert.equal(upstoxRes.ok, true);
    assert.equal(upstoxRes.bars.length, 1);
  }

  // 2. Fail-closed vs Explicit MODELLED_IV_SURFACE opt-in
  {
    clearOptionsBarsCache();
    const failClosed = await runOptionsBacktest({
      underlying: 'NIFTY',
      market: 'INDIA',
      structure: 'STRADDLE',
      startDate: '2026-01-01',
      endDate: '2026-01-10',
      initialCapital: 500000,
      allowModelledFallback: false,
      credentials: { dhanClientId: '', dhanAccessToken: '', upstoxAccessToken: '' },
    });
    assert.equal(failClosed.ok, false);
    assert.equal(failClosed.error_code, 'HISTORICAL_OPTIONS_DATA_MISSING');

    const modelled = await runOptionsBacktest({
      underlying: 'NIFTY',
      market: 'INDIA',
      structure: 'STRADDLE',
      startDate: '2026-01-01',
      endDate: '2026-01-05',
      initialCapital: 500000,
      allowModelledFallback: true,
      spotSeries: [
        { date: '2026-01-01', close: 24500 },
        { date: '2026-01-02', close: 24540 },
        { date: '2026-01-05', close: 24510 },
      ],
    });
    assert.equal(modelled.ok, true);
    assert.equal(modelled.dataProvenance, 'MODELLED_IV_SURFACE');
  }

  // 3. Budget 2026 India STT (0.15% options, 0.05% futures, 18% GST) & FY2026 US SEC ($20.60/1M) + FINRA TAF
  {
    const inSell = computeOptionsStatutoryFees({
      market: 'INDIA',
      instrumentType: 'OPTION',
      side: 'SELL',
      price: 100,
      quantity: 1000,
      lots: 10,
    });
    // Turnover = 100,000; STT 0.15% = 150; Exch 0.03503% = 35.03; SEBI 0.0001% = 0.1; Brok = 20; GST = 18% of 55.13 = 9.9234
    assert.equal(inSell.stt, 150);
    assert.ok(Math.abs(inSell.gst - 9.9234) < 0.01);

    const futSell = computeOptionsStatutoryFees({
      market: 'INDIA',
      instrumentType: 'FUTURES',
      side: 'SELL',
      price: 1000,
      quantity: 100,
      lots: 1,
    });
    assert.equal(futSell.stt, 50); // 0.05% of 100,000

    const usSell = computeOptionsStatutoryFees({
      market: 'US',
      side: 'SELL',
      price: 10,
      quantity: 1000, // $10,000 turnover, 10 contracts
      lots: 10,
    });
    assert.ok(Math.abs(usSell.secFee - 0.206) < 1e-4);
    assert.ok(Math.abs(usSell.finraTaf - 0.0279) < 1e-5);

    const slip = applyOptionExecutionSlippage({ side: 'BUY', close: 100, bid: 99, ask: 101 });
    assert.equal(slip.fillPrice, 101);
    assert.equal(slip.usedBidAsk, true);
  }

  // 4. US Native Atomic Multi-Leg Payloads (Alpaca, Tradier + single-object normalization, Public.com UUID)
  {
    const usLegs = sampleLegs().map((l) => ({ ...l, contractSymbol: `SPY261224C00580000`, lots: 1, lotSize: 100 }));
    const alpacaPayload = buildAlpacaMlegPayload({ legs: usLegs, phase: 'ENTRY', limitPrice: -1.25 });
    assert.equal(alpacaPayload.order_class, 'mleg');
    assert.equal(alpacaPayload.legs.length, 2);

    const tradierForm = buildTradierMlegForm({ legs: usLegs, phase: 'ENTRY', orderType: 'credit', netPrice: 1.25 });
    assert.equal(tradierForm.get('class'), 'multileg');

    let tradierStep = 0;
    const mockTradierFetch: typeof globalThis.fetch = async () => {
      tradierStep += 1;
      if (tradierStep === 1) return new Response(JSON.stringify({ order: { id: 9911 } }), { status: 200 });
      // Single-object leg response (not array) -> must normalize cleanly
      return new Response(JSON.stringify({ order: { id: 9911, status: 'filled', leg: { symbol: 'SPY261224C00580000' } } }), { status: 200 });
    };
    const tRes = await submitTradierMultiLeg({
      accountId: 'acc1',
      accessToken: 'tok',
      legs: usLegs,
      phase: 'ENTRY',
      orderType: 'credit',
      netPrice: 1.25,
      fetchImpl: mockTradierFetch,
    });
    assert.equal(tRes.ok, true);
    assert.equal(tRes.orderIds[0], '9911');

    const pubPayload = buildPublicMlegPayload({ legs: usLegs, phase: 'ENTRY', netLimitPrice: -1.25 });
    assert.match(pubPayload.orderId, /^[0-9a-f-]{36}$/i);
  }

  // 5. India BUY_LEGS_FIRST entry, CLOSE_SHORTS_FIRST exit, Freeze Slicing (NIFTY 1800) & Legged-In Auto-Unwind
  {
    const legs = sampleLegs(); // 30 lots * 65 = 1950 qty -> sliced into [1800, 150]
    const submittedSides: Array<{ side: string; qty: number }> = [];
    const okRes = await executeIndiaSequentialMultiLeg({
      symbol: 'NIFTY',
      legs,
      phase: 'ENTRY',
      paperMode: false,
      submitter: {
        async submitSingleLeg(req) {
          submittedSides.push({ side: req.side, qty: req.quantity });
          return { ok: true, orderId: `OID_${submittedSides.length}`, filled: true };
        },
      },
    });
    assert.equal(okRes.ok, true);
    assert.equal(submittedSides[0].side, 'BUY');
    assert.equal(submittedSides[0].qty, 1800);
    assert.equal(submittedSides[1].qty, 150);
    assert.equal(submittedSides[2].side, 'SELL');

    // Legged-in recovery: Stage 1 BUY succeeds, Stage 2 SELL rejects -> auto-unwind Stage 1
    const recoveryCalls: string[] = [];
    const leggedRes = await executeIndiaSequentialMultiLeg({
      symbol: 'NIFTY',
      legs,
      phase: 'ENTRY',
      paperMode: false,
      maxRepriceAttempts: 1,
      submitter: {
        async submitSingleLeg(req) {
          recoveryCalls.push(`${req.side}_${req.contractSymbol}_${req.quantity}`);
          if (req.side === 'SELL' && req.contractSymbol.includes('24500')) {
            return { ok: false, filled: false, error: 'MARGIN_SHORTFALL' };
          }
          return { ok: true, orderId: `REC_${recoveryCalls.length}`, filled: true };
        },
      },
    });
    assert.equal(leggedRes.ok, false);
    assert.equal(leggedRes.leggedInRecovered, true);
    assert.equal(leggedRes.alertCode, 'LEGGED_IN_UNWOUND');
  }

  // 6. State Machine: ROLL_UNTESTED_SIDE, 15:10 IST / 15:45 ET Expiry Cutoff & Kill-Switch CLOSE_SHORTS_FIRST
  {
    assert.equal(isExpiryCutoffReached('INDIA', '2026-12-22', new Date('2026-12-22T09:40:00Z')), true); // 15:10 IST
    assert.equal(isExpiryCutoffReached('INDIA', '2026-12-22', new Date('2026-12-22T09:30:00Z')), false); // 15:00 IST
    assert.equal(isExpiryCutoffReached('US', '2026-12-18', new Date('2026-12-18T20:45:00Z')), true); // 15:45 EST

    const pos: WorkerOptionsPosition = {
      positionId: 'POS_1',
      symbol: 'NIFTY',
      market: 'INDIA',
      expiry: '2026-12-22',
      state: 'OPEN',
      mode: 'PAPER',
      legs: sampleLegs(),
      orderIds: [],
      maxNetDelta: 200,
      updatedAt: new Date().toISOString(),
    };
    saveWorkerOptionsPosition(pos);

    const tickRes = await evaluateOpenOptionsTick({
      position: pos,
      now: new Date('2026-12-22T06:00:00Z'), // 11:30 IST (before cutoff)
      paperMode: true,
      liveQuotesByContract: {
        'NIFTY_2026-12-22_24700CE': { bid: 40, ask: 42, ltp: 41, delta: 0.25, gamma: 0.001, theta: -3, vega: 8 },
        'NIFTY_2026-12-22_24500CE': { bid: 148, ask: 150, ltp: 149, delta: 0.5, gamma: 0.002, theta: -6, vega: 12 },
      },
    });
    assert.equal(tickRes.action, 'ROLL_UNTESTED_SIDE');
    assert.equal(pos.legs.length, 1, 'Closed untested short leg must be removed from position.legs to prevent double-closing');

    // Kill-switch closes fresh open multi-leg position strictly CLOSE_SHORTS_FIRST
    const posKs: WorkerOptionsPosition = {
      positionId: 'POS_KS_1',
      symbol: 'NIFTY',
      market: 'INDIA',
      expiry: '2026-12-22',
      state: 'OPEN',
      mode: 'LIVE',
      legs: sampleLegs(),
      orderIds: [],
      updatedAt: new Date().toISOString(),
    };
    saveWorkerOptionsPosition(posKs);

    // Zero silent live-to-paper fallback: LIVE India/US without submitter/credentials MUST fail closed
    const liveNoSub = await executeIndiaSequentialMultiLeg({
      symbol: 'NIFTY',
      legs: sampleLegs(),
      phase: 'EXIT',
      paperMode: false,
    });
    assert.equal(liveNoSub.ok, false);
    assert.equal(liveNoSub.alertCode, 'LIVE_SUBMITTER_MISSING');

    const usLiveNoCreds = await dispatchMultiLegOrder({
      market: 'US',
      symbol: 'SPY',
      legs: sampleLegs().map((l) => ({ ...l, contractSymbol: 'SPY261224C00580000', lots: 1, lotSize: 100 })),
      phase: 'EXIT',
      paperMode: false,
      usCredentials: { alpacaKey: '', alpacaSecret: '', tradierAccessToken: '', tradierAccountId: '', publicApiSecret: '', publicAccountId: '' },
    });
    assert.equal(usLiveNoCreds.ok, false);
    assert.equal(usLiveNoCreds.alertCode, 'LIVE_SUBMITTER_MISSING');

    // Close POS_1 first so only POS_KS_1 is tested for exact BUY->SELL order sequence
    pos.state = 'CLOSED';
    saveWorkerOptionsPosition(pos);

    const killOrderSeq: string[] = [];
    const ksRes = await squareOffAllOpenOptionsPositions('KILL_SWITCH_TEST', {
      paperMode: false,
      submitter: {
        async submitSingleLeg(req) {
          killOrderSeq.push(req.side); // SELL leg closed with BUY first, BUY hedge closed with SELL second
          return { ok: true, orderId: `KS_${killOrderSeq.length}`, filled: true };
        },
      },
    });
    assert.equal(ksRes.closedCount, 1);
    assert.equal(ksRes.failedCount, 0);
    assert.equal(killOrderSeq[0], 'BUY', 'Kill-switch must close short leg (BUY_TO_CLOSE) before selling hedge');
    assert.equal(killOrderSeq[killOrderSeq.length - 1], 'SELL');
  }

  // 7. Audit Regressions: CALENDAR rejection, Dhan rolling expiry cycle, missing-leg guard, Alpaca pagination + real spot
  {
    const calRes = await runOptionsBacktest({
      underlying: 'NIFTY',
      market: 'INDIA',
      structure: 'CALENDAR',
      startDate: '2026-01-01',
      endDate: '2026-01-10',
      initialCapital: 500000,
    });
    assert.equal(calRes.ok, false);
    assert.equal(calRes.error_code, 'UNSUPPORTED_STRUCTURE');

    // Missing PE leg in STRADDLE must skip cycle instead of trading a naked CE
    const partialCycleRes = await runOptionsBacktest({
      underlying: 'NIFTY',
      market: 'INDIA',
      structure: 'STRADDLE',
      startDate: '2026-12-15',
      endDate: '2026-12-22',
      initialCapital: 500000,
      preloadedBars: [
        { provider: 'dhan', market: 'INDIA', contract_symbol: 'NIFTY_24500_CE', underlying: 'NIFTY', timeframe: '15Min', timestamp: '2026-12-16T04:00:00Z', open: 150, high: 155, low: 145, close: 150, spot: 24500, strike: 24500, expiry: '2026-12-22', option_type: 'CE', provenance: 'REAL_HISTORICAL_BARS' },
        { provider: 'dhan', market: 'INDIA', contract_symbol: 'NIFTY_24500_CE', underlying: 'NIFTY', timeframe: '15Min', timestamp: '2026-12-22T09:00:00Z', open: 10, high: 12, low: 5, close: 8, spot: 24500, strike: 24500, expiry: '2026-12-22', option_type: 'CE', provenance: 'REAL_HISTORICAL_BARS' },
      ],
    });
    assert.equal(partialCycleRes.ok, true);
    assert.equal(partialCycleRes.trades.length, 0, 'Incomplete entry chain must skip cycle rather than open a naked position');

    // Alpaca live option chain: pagination + live stock trade spot fetch
    clearOptionChainCache();
    let alpacaPages = 0;
    const mockAlpacaPagedFetch: typeof globalThis.fetch = async (url: any) => {
      const s = String(url);
      if (s.includes('/v2/stocks/SPY/trades/latest')) {
        return new Response(JSON.stringify({ trade: { p: 582.45 } }), { status: 200 });
      }
      alpacaPages += 1;
      if (alpacaPages === 1) {
        return new Response(
          JSON.stringify({
            snapshots: {
              SPY261224C00580000: { latestQuote: { bp: 5.0, ap: 5.2 }, latestTrade: { p: 5.1 }, openInterest: 1200 },
            },
            next_page_token: 'PAGE_2',
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          snapshots: {
            SPY261224P00580000: { latestQuote: { bp: 3.1, ap: 3.3 }, latestTrade: { p: 3.2 }, openInterest: 1500 },
          },
          next_page_token: null,
        }),
        { status: 200 }
      );
    };
    const alpChain = await fetchLiveOptionChain({
      symbol: 'SPY',
      market: 'US',
      provider: 'alpaca',
      credentials: { alpacaKey: 'k', alpacaSecret: 's' },
      fetchImpl: mockAlpacaPagedFetch,
    });
    assert.equal(alpChain.ok, true);
    assert.equal(alpChain.spot_price, 582.45, 'Alpaca spot_price must come from live underlying trade');
    assert.equal(alpacaPages, 2, 'Alpaca snapshots must follow next_page_token');
    assert.ok(alpChain.strikes[0].ce_ltp > 0 && alpChain.strikes[0].pe_ltp > 0);
    assert.equal(alpChain.strikes[0].ce_instrument_id, 'SPY261224C00580000');

    // End-to-end India pipeline: Upstox live chain -> auto brokerInstrumentId -> enterOptionsPosition -> kill-switch exit
    clearOptionChainCache();
    const upstoxOrdersPlaced: any[] = [];
    const mockUpstoxE2eFetch: typeof globalThis.fetch = async (url: any, init?: any) => {
      const s = String(url);
      if (s.includes('/v2/option/contract')) {
        return new Response(
          JSON.stringify({ data: [{ expiry: '2026-12-22', lot_size: 65, tick_size: 0.05 }] }),
          { status: 200 }
        );
      }
      if (s.includes('/v2/option/chain')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                strike_price: 24500,
                underlying_spot_price: 24500,
                call_options: {
                  instrument_key: 'NSE_FO|55001',
                  market_data: { bid_price: 148, ask_price: 150, ltp: 149, oi: 120000, prev_oi: 110000, volume: 25000 },
                  option_greeks: { iv: 15.2 },
                },
                put_options: {
                  instrument_key: 'NSE_FO|55002',
                  market_data: { bid_price: 142, ask_price: 144, ltp: 143, oi: 115000, prev_oi: 108000, volume: 24000 },
                  option_greeks: { iv: 15.4 },
                },
              },
              {
                strike_price: 24700,
                underlying_spot_price: 24500,
                call_options: {
                  instrument_key: 'NSE_FO|55003',
                  market_data: { bid_price: 40, ask_price: 41.5, ltp: 40.8, oi: 85000, prev_oi: 80000, volume: 18000 },
                  option_greeks: { iv: 14.8 },
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (s.includes('/v2/order/place')) {
        const body = JSON.parse(String(init?.body || '{}'));
        upstoxOrdersPlaced.push(body);
        return new Response(JSON.stringify({ status: 'success', data: { order_id: `UPX_${upstoxOrdersPlaced.length}` } }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    };

    const upxChain = await fetchLiveOptionChain({
      symbol: 'NIFTY',
      market: 'INDIA',
      provider: 'upstox',
      credentials: { upstoxAccessToken: 'utok' },
      fetchImpl: mockUpstoxE2eFetch,
    });
    assert.equal(upxChain.ok, true);
    const upxPlan = await resolveOptionsStrikesWithGuards({
      symbol: 'NIFTY',
      market: 'INDIA',
      dteMode: 'WEEKLY',
      preloadedChain: upxChain,
      legs: [
        { optionType: 'CE', action: 'BUY', strikeMode: 'ATM_OFFSET', offsetSteps: 4, lots: 1 },
        { optionType: 'CE', action: 'SELL', strikeMode: 'ATM', lots: 1 },
      ],
    });
    assert.equal(upxPlan.ok, true);
    assert.equal(upxPlan.legs[0].brokerInstrumentId, 'NSE_FO|55003', 'BUY hedge must carry Upstox instrument_key');
    assert.equal(upxPlan.legs[1].brokerInstrumentId, 'NSE_FO|55001', 'SELL leg must carry Upstox instrument_key');

    const upxSubmitter = createUpstoxSequentialSubmitter({ accessToken: 'utok', fetchImpl: mockUpstoxE2eFetch });
    const entered = await enterOptionsPosition({
      positionId: 'POS_UPX_E2E',
      symbol: 'NIFTY',
      market: 'INDIA',
      expiry: upxPlan.expiry,
      legs: upxPlan.legs,
      options: { paperMode: false, submitter: upxSubmitter },
    });
    assert.equal(entered.dispatchResult.ok, true);
    assert.equal(entered.position.state, 'OPEN');
    assert.equal(upstoxOrdersPlaced[0].transaction_type, 'BUY');
    assert.equal(upstoxOrdersPlaced[0].instrument_token, 'NSE_FO|55003');
    assert.equal(upstoxOrdersPlaced[1].transaction_type, 'SELL');
    assert.equal(upstoxOrdersPlaced[1].instrument_token, 'NSE_FO|55001');

    const ksUpx = await squareOffAllOpenOptionsPositions('E2E_EXIT', { paperMode: false, submitter: upxSubmitter });
    assert.equal(ksUpx.closedCount, 1);
    assert.equal(upstoxOrdersPlaced[2].transaction_type, 'BUY', 'Exit must close short leg first');
    assert.equal(upstoxOrdersPlaced[3].transaction_type, 'SELL', 'Exit must close long hedge second');

    // Zerodha Kite live option chain (NFO CSV + /quote) -> auto-selected -> tradingsymbol -> Kite order
    clearOptionChainCache();
    const kiteOrders: string[] = [];
    const mockKiteFetch: typeof globalThis.fetch = async (url: any, init?: any) => {
      const s = String(url);
      if (s.includes('/instruments/NFO')) {
        const csv = [
          'instrument_token,exchange_token,tradingsymbol,name,last_price,expiry,strike,tick_size,lot_size,instrument_type,segment,exchange',
          '1001,1,NIFTY26DEC24500CE,NIFTY,0,2026-12-22,24500,0.05,65,CE,NFO-OPT,NFO',
          '1002,2,NIFTY26DEC24500PE,NIFTY,0,2026-12-22,24500,0.05,65,PE,NFO-OPT,NFO',
        ].join('\n');
        return new Response(csv, { status: 200 });
      }
      if (s.includes('/quote?i=NSE%3ANIFTY')) {
        return new Response(JSON.stringify({ data: { 'NSE:NIFTY 50': { last_price: 24505 } } }), { status: 200 });
      }
      if (s.includes('/quote?')) {
        return new Response(
          JSON.stringify({
            data: {
              'NFO:NIFTY26DEC24500CE': { last_price: 152, oi: 90000, volume: 15000, depth: { buy: [{ price: 151 }], sell: [{ price: 153 }] } },
              'NFO:NIFTY26DEC24500PE': { last_price: 146, oi: 95000, volume: 14000, depth: { buy: [{ price: 145 }], sell: [{ price: 147 }] } },
            },
          }),
          { status: 200 }
        );
      }
      if (s.includes('/orders/regular')) {
        kiteOrders.push(String(init?.body || ''));
        return new Response(JSON.stringify({ status: 'success', data: { order_id: `KITE_${kiteOrders.length}` } }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    };

    const zChain = await fetchLiveOptionChain({
      symbol: 'NIFTY',
      market: 'INDIA',
      credentials: { dhanClientId: '', dhanAccessToken: '', upstoxAccessToken: '', zerodhaApiKey: 'zkey', zerodhaAccessToken: 'ztok' },
      fetchImpl: mockKiteFetch,
    });
    assert.equal(zChain.ok, true);
    assert.equal(zChain.provider, 'zerodha');
    assert.equal(zChain.strikes[0].ce_instrument_id, 'NIFTY26DEC24500CE');
    const zPlan = await resolveOptionsStrikesWithGuards({
      symbol: 'NIFTY',
      market: 'INDIA',
      dteMode: 'WEEKLY',
      preloadedChain: zChain,
      legs: [{ optionType: 'CE', action: 'BUY', strikeMode: 'ATM', lots: 1 }],
    });
    assert.equal(zPlan.ok, true);
    const zSub = createZerodhaSequentialSubmitter({ apiKey: 'zkey', accessToken: 'ztok', fetchImpl: mockKiteFetch });
    const zEntered = await enterOptionsPosition({
      positionId: 'POS_KITE_E2E',
      symbol: 'NIFTY',
      market: 'INDIA',
      expiry: zPlan.expiry,
      legs: zPlan.legs,
      options: { paperMode: false, submitter: zSub },
    });
    assert.equal(zEntered.dispatchResult.ok, true);
    assert.match(kiteOrders[0], /tradingsymbol=NIFTY26DEC24500CE/);
  }

  console.log('PASS: Options Phase 2, 3 & 4 (SQLite cache, Alpaca/Dhan/Upstox/Zerodha E2E, fail-closed vs MODELLED_IV_SURFACE, 2026 India/US statutory fees, atomic US mleg, India freeze slicing + legged-in auto-unwind, delta roll, 15:10 IST / 15:45 ET cutoff, kill-switch CLOSE_SHORTS_FIRST, audit regressions).');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
