import assert from 'node:assert/strict';
import { canonicalJson } from '../src/lib/execution/canonical-json';
import {
  normalizeUpstoxPortfolio,
  upstoxPortfolioEvidenceHash,
  upstoxQuoteTokens,
  type UpstoxRawPortfolioEvidence,
  type UpstoxEvidenceReceipts,
} from '../src/lib/portfolio/upstox-evidence';

const receipt = (second: number) => ({ started_at: `2026-11-19T06:00:0${second - 1}.000Z`, received_at: `2026-11-19T06:00:0${second}.000Z` });
const receipts: UpstoxEvidenceReceipts = { profile: receipt(1), holdings: receipt(2), positions: receipt(3), orders: receipt(4), funds: receipt(5), quotes: receipt(6) };
const profile = { status: 'success', data: { user_id: 'UCC123', broker: 'UPSTOX', is_active: true, ddpi: false } };
const holding = {
  isin: 'INE528G01035', instrument_token: 'NSE_EQ|INE528G01035', trading_symbol: 'YESBANK',
  company_name: 'YES BANK LTD.', exchange: 'NSE', product: 'D', quantity: 36,
  t1_quantity: 5, cnc_used_quantity: 3, collateral_quantity: 4, collateral_update_quantity: 2,
  average_price: 18.75, last_price: 17.05,
};
const quote = {
  instrument_token: holding.instrument_token, symbol: 'YESBANK', timestamp: '2026-11-19T11:29:59+05:30',
  last_trade_time: '1795067999000', last_price: 17.05,
  ohlc: { open: 17.1, high: 17.4, low: 16.9, close: 17.02 },
  lower_circuit_limit: 13.65, upper_circuit_limit: 20.45,
};
const raw: UpstoxRawPortfolioEvidence = {
  profile,
  holdings: { status: 'success', data: [holding] },
  positions: { status: 'success', data: [{ instrument_token: 'NSE_FO|52618', trading_symbol: 'BANKNIFTY23OCT38000PE', exchange: 'NFO', product: 'D', quantity: 15, overnight_quantity: 15, day_buy_quantity: 0, day_sell_quantity: 0, average_price: 2.65 }] },
  orders: { status: 'success', data: [{ order_id: 'ORD1', instrument_token: holding.instrument_token, trading_symbol: 'YESBANK', exchange: 'NSE', product: 'D', transaction_type: 'SELL', order_type: 'LIMIT', quantity: 3, filled_quantity: 0, pending_quantity: 3, price: 17.1, average_price: 0, status: 'open' }] },
  funds: { status: 'success', data: { available_to_trade: { total: 5379.03, cash_available_to_trade: { total: 5117.34 }, pledge_available_to_trade: { total: 261.69 } }, unavailable_to_trade: { cash_unavailable_to_trade: { unsettled_profit: { todays_profit: 2 } } } } },
  quotes: { status: 'success', data: { 'NSE_EQ:YESBANK': quote } },
};

const snapshot = normalizeUpstoxPortfolio(raw, receipts);
assert.equal(snapshot.broker_account_id, 'UCC123');
assert.equal(snapshot.holdings[0].unrestricted_quantity_estimate, null, 'No undocumented numeric sellability estimate');
assert.equal(snapshot.holdings[0].cnc_used_quantity, 3);
assert.equal(snapshot.holdings[0].collateral_quantity, 4, 'Raw collateral components are preserved separately');
assert.equal(snapshot.holdings[0].quote.last_price, 17.05);
assert.equal(snapshot.holdings[0].sellability, 'UNKNOWN_BROKER_FIELD_COMPOSITION_UNVERIFIED');
assert.equal(snapshot.positions[0].scope, 'NON_CASH_EXPOSURE_READ_ONLY');
assert.equal(snapshot.funds.available_cash_all_segments, 5117.34);
assert.notEqual(snapshot.funds.available_cash_all_segments, snapshot.funds.available_total_including_pledge);
assert.equal(snapshot.provenance.execution_enabled, false);
assert.equal(upstoxPortfolioEvidenceHash(raw, receipts), upstoxPortfolioEvidenceHash(structuredClone(raw), structuredClone(receipts)), 'Identical evidence has deterministic identity');
const changed = structuredClone(raw);
(changed.holdings as any).data[0].quantity = 35;
assert.notEqual(upstoxPortfolioEvidenceHash(raw, receipts), upstoxPortfolioEvidenceHash(changed, receipts), 'Manual broker changes create a new identity');
const laterReceipts = structuredClone(receipts);
laterReceipts.holdings.received_at = '2026-11-19T06:01:00.000Z';
assert.notEqual(upstoxPortfolioEvidenceHash(raw, receipts), upstoxPortfolioEvidenceHash(raw, laterReceipts), 'Repeated observations retain distinct identity');
assert.throws(() => normalizeUpstoxPortfolio({ ...raw, quotes: { status: 'success', data: {} } }, receipts), /UPSTOX_QUOTE_MISSING/);
assert.throws(() => normalizeUpstoxPortfolio({ ...raw, holdings: { status: 'success', data: [holding, holding] } }, receipts), /duplicate holding identity/);
assert.throws(() => normalizeUpstoxPortfolio({ ...raw, profile: { status: 'success', data: { ...profile.data, is_active: false } } }, receipts));
assert.throws(() => normalizeUpstoxPortfolio({ ...raw, holdings: { status: 'success', data: [{ ...holding, instrument_token: 'NSE_EQ|YESBANK' }] } }, receipts));

const etf = { ...holding, isin: 'INF204KB14I2', instrument_token: 'NSE_EQ|INF204KB14I2', trading_symbol: 'NIFTYBEES' };
const etfRaw = { ...raw, holdings: { status: 'success', data: [etf] }, quotes: { status: 'success', data: { 'NSE_EQ:NIFTYBEES': { ...quote, instrument_token: etf.instrument_token, symbol: 'NIFTYBEES', last_trade_time: '2026-11-19T11:29:59+05:30' } } } };
assert.equal(normalizeUpstoxPortfolio(etfRaw, receipts).holdings[0].isin, 'INF204KB14I2', 'ETF ISINs are supported');
assert.equal(normalizeUpstoxPortfolio(etfRaw, receipts).holdings[0].quote.last_trade_at, '2026-11-19T05:59:59.000Z');
const epochSeconds = structuredClone(etfRaw);
(epochSeconds.quotes as any).data['NSE_EQ:NIFTYBEES'].last_trade_time = '1795067999';
assert.equal(normalizeUpstoxPortfolio(epochSeconds, receipts).holdings[0].quote.last_trade_at, '2026-11-19T05:59:59.000Z');
assert.throws(() => normalizeUpstoxPortfolio({ ...raw, holdings: { status: 'success', data: [{ ...etf, isin: 'INE528G01035' }] } }, receipts), /identity/);
assert.deepEqual(upstoxQuoteTokens({ status: 'success', data: [] }), []);

const hostileA = JSON.parse('{"__proto__":{"unexpected":true},"a":1}');
const hostileB = JSON.parse('{"a":1}');
assert.notEqual(canonicalJson(hostileA), canonicalJson(hostileB), 'Prototype-named raw keys cannot disappear from evidence hashes');
console.log('Upstox evidence, ETF, timestamp, identity and hash tests: 23 passed');
