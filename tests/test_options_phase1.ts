import assert from 'node:assert/strict';
import {
  black76,
  blackScholes,
  solveImpliedVolatility,
  computeOptionGreeks,
  aggregatePortfolioGreeks,
  getUpcomingOptionExpiries,
} from '../src/lib/options-payoff-calculator';
import {
  getContractMetadata,
  validateExpiryPreference,
} from '../src/lib/options/contract-metadata';
import {
  clearOptionChainCache,
  fetchLiveOptionChain,
} from '../src/lib/options/live-option-chain';
import { StraddleStrangleConfigSchema } from '../src/schemas/archetypes/optionsStraddleStrangleSchema';
import { OptionsSpreadConfigSchema } from '../src/schemas/archetypes/optionsSpreadSchema';

async function main() {
  // 1. Brent IV solver round-trip accuracy (< 1e-5 error)
  {
    const spot = 24500;
    const rate = 0.065;
    const t = 14 / 365;
    const forward = spot * Math.exp(rate * t);
    const trueVol = 0.184;

    for (const type of ['CALL', 'PUT'] as const) {
      const bsmPx = blackScholes(spot, 24600, t, trueVol, rate, type).price;
      const solvedBsm = solveImpliedVolatility({
        marketPrice: bsmPx,
        spotOrForward: spot,
        strike: 24600,
        timeYears: t,
        rate,
        type,
        model: 'BSM',
      });
      assert.ok(solvedBsm !== null, `BSM IV should solve for ${type}`);
      assert.ok(Math.abs(solvedBsm - trueVol) < 1e-5, `BSM IV error too high: ${solvedBsm} vs ${trueVol}`);

      const b76Px = black76(forward, 24600, t, trueVol, rate, type).price;
      const solvedB76 = solveImpliedVolatility({
        marketPrice: b76Px,
        spotOrForward: forward,
        strike: 24600,
        timeYears: t,
        rate,
        type,
        model: 'BLACK_76',
      });
      assert.ok(solvedB76 !== null, `Black-76 IV should solve for ${type}`);
      assert.ok(Math.abs(solvedB76 - trueVol) < 1e-5, `Black-76 IV error too high: ${solvedB76} vs ${trueVol}`);
    }
  }

  // 2. Black-76 & BSM Put-Call Parity
  {
    const spot = 580;
    const strike = 585;
    const t = 30 / 365;
    const rate = 0.045;
    const vol = 0.22;
    const disc = Math.exp(-rate * t);

    const bsmC = blackScholes(spot, strike, t, vol, rate, 'CALL').price;
    const bsmP = blackScholes(spot, strike, t, vol, rate, 'PUT').price;
    assert.ok(Math.abs((bsmC - bsmP) - (spot - strike * disc)) < 1e-6, 'BSM put-call parity failed');

    const fwd = spot * Math.exp(rate * t);
    const b76C = black76(fwd, strike, t, vol, rate, 'CALL').price;
    const b76P = black76(fwd, strike, t, vol, rate, 'PUT').price;
    assert.ok(Math.abs((b76C - b76P) - disc * (fwd - strike)) < 1e-6, 'Black-76 put-call parity failed');
  }

  // 3. Dynamic Contract Metadata: NIFTY (65, Tuesday weekly) vs BANKNIFTY (30, monthly-only) vs US
  {
    const nifty = getContractMetadata('NIFTY', 'INDIA');
    assert.equal(nifty.lotSize, 65);
    assert.equal(nifty.hasWeeklyExpiry, true);
    assert.equal(nifty.weeklyExpiryDay, 2);
    assert.equal(nifty.pricingModel, 'BLACK_76');
    assert.equal(validateExpiryPreference('NIFTY', 'WEEKLY', 'INDIA').valid, true);

    const banknifty = getContractMetadata('BANKNIFTY', 'INDIA');
    assert.equal(banknifty.lotSize, 30);
    assert.equal(banknifty.hasWeeklyExpiry, false);
    assert.equal(banknifty.pricingModel, 'BLACK_76');
    const bnfWeekly = validateExpiryPreference('BANKNIFTY', 'WEEKLY', 'INDIA');
    assert.equal(bnfWeekly.valid, false);
    assert.match(bnfWeekly.reason || '', /MONTHLY/i);
    assert.equal(validateExpiryPreference('BANKNIFTY', '0DTE', 'INDIA').valid, false);
    assert.equal(validateExpiryPreference('BANKNIFTY', 'MONTHLY', 'INDIA').valid, true);

    const bnfExpiries = getUpcomingOptionExpiries('BANKNIFTY');
    assert.ok(bnfExpiries.length > 0 && bnfExpiries.every((e) => !e.isWeekly), 'BANKNIFTY must emit monthly expiries only');

    const spy = getContractMetadata('SPY', 'US');
    assert.equal(spy.lotSize, 100);
    assert.equal(spy.pricingModel, 'BSM_AMERICAN_APPROX');
  }

  // 4. Portfolio Greeks + Liquidity Warnings
  {
    const g = computeOptionGreeks({
      spot: 24500,
      strike: 24500,
      dteMinutes: 7 * 24 * 60,
      bid: 180,
      ask: 205, // ~13% wide spread
      rate: 0.065,
      type: 'CALL',
      pricingModel: 'BLACK_76',
    });
    assert.equal(g.ivSource, 'BID_ASK_MID');
    assert.ok(g.bidAskSpreadPct !== null && g.bidAskSpreadPct > 5);

    const port = aggregatePortfolioGreeks(
      [{ action: 'SELL', lots: 1, lotSize: 65, delta: g.delta, gamma: g.gamma, theta: g.theta, vega: g.vega, bidAskSpreadPct: g.bidAskSpreadPct, oi: 200, label: '24500 CE' }],
      { maxBidAskSpreadPct: 5, minOi: 500 }
    );
    assert.equal(port.liquidityWarnings.length, 2);
  }

  // 5. Zero silent fallback when no broker keys are present
  {
    clearOptionChainCache();
    const res = await fetchLiveOptionChain({
      symbol: 'NIFTY',
      market: 'INDIA',
      credentials: { dhanAccessToken: '', dhanClientId: '', upstoxAccessToken: '' },
    });
    assert.equal(res.ok, false);
    assert.equal(res.error_code, 'NO_BROKER_CONNECTED');
    assert.equal(res.strikes.length, 0);
  }

  // 6. DhanHQ 5-second rate-limit cache
  {
    clearOptionChainCache();
    let fetchCalls = 0;
    const mockFetch: typeof globalThis.fetch = async (input: any) => {
      fetchCalls += 1;
      const url = String(input);
      if (url.includes('expirylist')) {
        return new Response(JSON.stringify({ data: ['2026-12-22'] }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          data: {
            last_price: 24500,
            oc: {
              '24500': {
                ce: { top_bid_price: 180, top_ask_price: 182, last_price: 181, oi: 50000, previous_oi: 48000, volume: 12000 },
                pe: { top_bid_price: 170, top_ask_price: 172, last_price: 171, oi: 52000, previous_oi: 50000, volume: 11000 },
              },
            },
          },
        }),
        { status: 200 }
      );
    };

    const creds = { dhanAccessToken: 'tok', dhanClientId: 'cid' };
    const r1 = await fetchLiveOptionChain({ symbol: 'NIFTY', market: 'INDIA', provider: 'dhan', credentials: creds, fetchImpl: mockFetch });
    assert.equal(r1.ok, true);
    assert.equal(r1.cached, undefined);
    assert.equal(fetchCalls, 2);

    const r2 = await fetchLiveOptionChain({ symbol: 'NIFTY', market: 'INDIA', provider: 'dhan', credentials: creds, fetchImpl: mockFetch });
    assert.equal(r2.ok, true);
    assert.equal(r2.cached, true);
    assert.equal(fetchCalls, 2, '2nd call within 5s must hit cache without calling DhanHQ');
  }

  // 7. Symmetric leg execution policy in Zod schemas
  {
    const straddle = StraddleStrangleConfigSchema.parse({});
    assert.equal(straddle.leg_execution_policy.entry_order, 'BUY_LEGS_FIRST');
    assert.equal(straddle.leg_execution_policy.exit_order, 'CLOSE_SHORTS_FIRST');

    const spread = OptionsSpreadConfigSchema.parse({
      spread_structure: {
        spread_type: 'BULL_CALL_SPREAD',
        legs: [
          { leg_id: 'L1', option_type: 'CE', action: 'BUY', strike_mode: 'ATM' },
          { leg_id: 'L2', option_type: 'CE', action: 'SELL', strike_mode: 'FIXED_OFFSET', offset_points: 200 },
        ],
      },
    });
    assert.equal(spread.leg_execution_policy.entry_order, 'BUY_LEGS_FIRST');
    assert.equal(spread.leg_execution_policy.exit_order, 'CLOSE_SHORTS_FIRST');
  }

  console.log('PASS: Options Phase 1 (Brent IV < 1e-5, Black-76/BSM parity, NIFTY=65/Tue vs BANKNIFTY monthly-only, 5s Dhan cache, zero silent fallback, symmetric leg policy).');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
