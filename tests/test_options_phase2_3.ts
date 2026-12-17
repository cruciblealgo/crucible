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
  executeIndiaSequentialMultiLeg,
  submitTradierMultiLeg,
} from '../src/lib/options/multileg-router';
import {
  evaluateOpenOptionsTick,
  isExpiryCutoffReached,
  saveWorkerOptionsPosition,
  squareOffAllOpenOptionsPositions,
  type WorkerOptionsPosition,
} from '../src/worker/options-state-machine';
import type { ResolvedOptionLeg } from '../src/worker/options-strike-resolver';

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

    // Kill-switch closes open positions strictly CLOSE_SHORTS_FIRST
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
    assert.equal(killOrderSeq[0], 'BUY', 'Kill-switch must close short leg (BUY_TO_CLOSE) before selling hedge');
    assert.equal(killOrderSeq[killOrderSeq.length - 1], 'SELL');
  }

  console.log('PASS: Options Phase 2, 3 & 4 (SQLite cache, Alpaca/Dhan/Upstox loaders, fail-closed vs MODELLED_IV_SURFACE, 2026 India/US statutory fees, atomic US mleg, India freeze slicing + legged-in auto-unwind, delta roll, 15:10 IST / 15:45 ET cutoff, kill-switch CLOSE_SHORTS_FIRST).');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
