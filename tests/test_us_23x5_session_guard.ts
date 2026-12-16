import assert from 'node:assert/strict';
import {
  checkUsMarketSession,
  calculateLimitCollar,
  assertUsOrderSafety,
} from '../src/lib/execution/us-session-guard';

// Ensure production time-window checks are exercised instead of test bypass
(process.env as Record<string, string | undefined>).NODE_ENV = 'production';

function etDate(isoWithoutOffset: string): Date {
  // December 2026 is EST (UTC-05:00)
  return new Date(`${isoWithoutOffset}-05:00`);
}

// 1. Default RTH mode
{
  const core = checkUsMarketSession(etDate('2026-12-07T10:30:00'));
  assert.equal(core.allowed, true);
  assert.equal(core.sessionPhase, 'CORE');
  assert.equal(core.limitOnlyRequired, false);

  const overnightDefault = checkUsMarketSession(etDate('2026-12-07T22:00:00'));
  assert.equal(overnightDefault.allowed, false);
  assert.equal(overnightDefault.sessionPhase, 'CLOSED');
}

// 2. 23x5 Extended/Overnight mode
{
  // Sunday 20:30 ET -> CLOSED (opens 21:00 ET)
  const sunBeforeOpen = checkUsMarketSession(etDate('2026-12-06T20:30:00'), { allowExtendedHours: true });
  assert.equal(sunBeforeOpen.allowed, false);
  assert.equal(sunBeforeOpen.sessionPhase, 'CLOSED');

  // Sunday 21:30 ET -> OVERNIGHT (LIMIT-only)
  const sunOpen = checkUsMarketSession(etDate('2026-12-06T21:30:00'), { allowExtendedHours: true });
  assert.equal(sunOpen.allowed, true);
  assert.equal(sunOpen.sessionPhase, 'OVERNIGHT');
  assert.equal(sunOpen.limitOnlyRequired, true);

  // Monday 06:00 ET -> PRE_MARKET (LIMIT-only)
  const monPre = checkUsMarketSession(etDate('2026-12-07T06:00:00'), { allowExtendedHours: true });
  assert.equal(monPre.allowed, true);
  assert.equal(monPre.sessionPhase, 'PRE_MARKET');
  assert.equal(monPre.limitOnlyRequired, true);

  // Monday 09:32 ET -> Opening auction blocked
  const monOpenAuction = checkUsMarketSession(etDate('2026-12-07T09:32:00'), { allowExtendedHours: true });
  assert.equal(monOpenAuction.allowed, false);
  assert.equal(monOpenAuction.isAuctionWindow, true);

  // Monday 11:00 ET -> CORE
  const monCore = checkUsMarketSession(etDate('2026-12-07T11:00:00'), { allowExtendedHours: true });
  assert.equal(monCore.allowed, true);
  assert.equal(monCore.sessionPhase, 'CORE');
  assert.equal(monCore.limitOnlyRequired, false);

  // Monday 15:57 ET -> Closing auction blocked
  const monCloseAuction = checkUsMarketSession(etDate('2026-12-07T15:57:00'), { allowExtendedHours: true });
  assert.equal(monCloseAuction.allowed, false);
  assert.equal(monCloseAuction.isAuctionWindow, true);

  // Monday 18:00 ET -> POST_MARKET (LIMIT-only)
  const monPost = checkUsMarketSession(etDate('2026-12-07T18:00:00'), { allowExtendedHours: true });
  assert.equal(monPost.allowed, true);
  assert.equal(monPost.sessionPhase, 'POST_MARKET');
  assert.equal(monPost.limitOnlyRequired, true);

  // Monday 20:30 ET -> MAINTENANCE_PAUSE blocked
  const monMaint = checkUsMarketSession(etDate('2026-12-07T20:30:00'), { allowExtendedHours: true });
  assert.equal(monMaint.allowed, false);
  assert.equal(monMaint.sessionPhase, 'MAINTENANCE_PAUSE');

  // Friday 21:30 ET -> CLOSED for weekend
  const friNight = checkUsMarketSession(etDate('2026-12-11T21:30:00'), { allowExtendedHours: true });
  assert.equal(friNight.allowed, false);
  assert.equal(friNight.sessionPhase, 'CLOSED');

  // Saturday 12:00 ET -> CLOSED
  const sat = checkUsMarketSession(etDate('2026-12-12T12:00:00'), { allowExtendedHours: true });
  assert.equal(sat.allowed, false);
  assert.equal(sat.sessionPhase, 'CLOSED');

  // Christmas Holiday 2026-12-25 -> CLOSED
  const holiday = checkUsMarketSession(etDate('2026-12-25T12:00:00'), { allowExtendedHours: true });
  assert.equal(holiday.allowed, false);
  assert.equal(holiday.sessionPhase, 'CLOSED');
}

// 3. SEC Rule 15c3-5 Fat-Finger & 23x5 Order Safety Guard
{
  const overnightSession = checkUsMarketSession(etDate('2026-12-06T21:30:00'), { allowExtendedHours: true });

  // Reject MARKET order in overnight session
  assert.throws(
    () =>
      assertUsOrderSafety({
        symbol: 'SPY',
        side: 'BUY',
        orderType: 'MARKET',
        quantity: 10,
        decisionPrice: 500,
        session: overnightSession,
      }),
    /EXTENDED_HOURS_MARKET_ORDER_FORBIDDEN/,
  );

  // Reject fat-finger notional > $100,000
  assert.throws(
    () =>
      assertUsOrderSafety({
        symbol: 'SPY',
        side: 'BUY',
        orderType: 'LIMIT',
        quantity: 300,
        decisionPrice: 500,
        limitPrice: 501,
        session: overnightSession,
      }),
    /FAT_FINGER_NOTIONAL_EXCEEDED/,
  );

  // Reject fat-finger qty > 10,000
  assert.throws(
    () =>
      assertUsOrderSafety({
        symbol: 'F',
        side: 'BUY',
        orderType: 'LIMIT',
        quantity: 15000,
        decisionPrice: 10,
        limitPrice: 10.02,
        maxOrderNotionalUsd: 500_000,
        session: overnightSession,
      }),
    /FAT_FINGER_QTY_EXCEEDED/,
  );

  // Reject excessive collar in overnight (> 0.50%)
  assert.throws(
    () =>
      assertUsOrderSafety({
        symbol: 'SPY',
        side: 'BUY',
        orderType: 'LIMIT',
        quantity: 10,
        decisionPrice: 500,
        limitPrice: 510,
        session: overnightSession,
      }),
    /ORDER_COLLAR_BREACH/,
  );

  // Allow valid collared LIMIT order in overnight session
  const validLimit = calculateLimitCollar({ side: 'buy', decisionPrice: 500, collarPct: 0.35 });
  assertUsOrderSafety({
    symbol: 'SPY',
    side: 'BUY',
    orderType: 'LIMIT',
    quantity: 10,
    decisionPrice: 500,
    limitPrice: validLimit,
    session: overnightSession,
  });
}

console.log('✅ test_us_23x5_session_guard passed');
