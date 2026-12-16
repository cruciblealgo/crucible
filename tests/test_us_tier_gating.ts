import assert from 'node:assert/strict';
import {
  TIER_CONFIGS,
  canActivateLivePortfolio,
  normalizeTierKey,
} from '../src/lib/tier-service';

// 1. Starter tier is Free Forever and lists all supported US + India brokers
assert.equal(TIER_CONFIGS.starter.isPaid, false);
assert.equal(TIER_CONFIGS.starter.priceINR, 0);
assert.match(TIER_CONFIGS.starter.features.brokers, /Alpaca/i);
assert.match(TIER_CONFIGS.starter.features.brokers, /Tradier/i);
assert.match(TIER_CONFIGS.starter.features.brokers, /Public\.com/i);
assert.match(TIER_CONFIGS.starter.features.brokers, /Zerodha/i);
assert.match(TIER_CONFIGS.starter.features.brokers, /Dhan/i);

// 2. Starter allows 1 active live portfolio and blocks a 2nd
const firstStarter = canActivateLivePortfolio('starter', 0);
assert.equal(firstStarter.allowed, true);
assert.equal(firstStarter.limit, 1);

const secondStarter = canActivateLivePortfolio('starter', 1);
assert.equal(secondStarter.allowed, false);
assert.equal(secondStarter.limit, 1);
assert.match(secondStarter.reason || '', /Pro Trader/i);

// 3. Pro allows up to 5 live portfolios and blocks a 6th
assert.equal(canActivateLivePortfolio('pro', 4).allowed, true);
assert.equal(canActivateLivePortfolio('pro', 5).allowed, false);

// 4. Institutional allows up to 25 live portfolios
assert.equal(canActivateLivePortfolio('institutional', 24).allowed, true);
assert.equal(canActivateLivePortfolio('institutional', 25).allowed, false);

// 5. Unknown/tampered tier keys fail closed to starter
assert.equal(normalizeTierKey('enterprise_magic'), 'starter');
assert.equal(canActivateLivePortfolio('enterprise_magic', 1).allowed, false);

console.log('PASS: US BYOB free-tier limits, Pro/Institutional quotas, and fail-closed tier normalization.');
