import assert from 'node:assert/strict';

const originalFetch = globalThis.fetch;
const requests: Array<{ url: string; init?: RequestInit }> = [];
const quote = {
  instrument_token: 'NSE_EQ|INE528G01035', symbol: 'YESBANK', timestamp: '2026-11-19T11:29:59+05:30',
  last_trade_time: '1795067999000', last_price: 17.05,
  ohlc: { open: 17.1, high: 17.4, low: 16.9, close: 17.02 },
};
const success = (data: any, wrap = true) => new Response(JSON.stringify(wrap ? { status: 'success', data } : data), { status: 200, headers: { 'Content-Type': 'application/json' } });

function mockBroker(failPath?: string) {
  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    const url = String(input);
    requests.push({ url, init });
    const path = new URL(url).pathname;
    if (path === failPath) return new Response(JSON.stringify({ status: 'error' }), { status: 500 });
    if (path === '/v2/user/profile') return success({ user_id: 'UCC123', broker: 'UPSTOX', is_active: true });
    if (path === '/v2/portfolio/long-term-holdings') return success([{ isin: 'INE528G01035', instrument_token: 'NSE_EQ|INE528G01035', trading_symbol: 'YESBANK', exchange: 'NSE', product: 'D', quantity: 36, t1_quantity: 5, cnc_used_quantity: 3, collateral_quantity: 4, collateral_update_quantity: 2, average_price: 18.75 }]);
    if (path === '/v2/portfolio/short-term-positions') return success([]);
    if (path === '/v2/order/retrieve-all') return success([]);
    if (path === '/v3/user/get-funds-and-margin') return success({ available_to_trade: { total: 5000, cash_available_to_trade: { total: 4800 }, pledge_available_to_trade: { total: 200 } }, unavailable_to_trade: {} });
    if (path === '/v2/market-quote/quotes') return success({ 'NSE_EQ:YESBANK': quote });
    throw new Error(`Unexpected network request ${url}`);
  }) as typeof fetch;
}

async function main() {
  try {
    mockBroker();
    const { readUpstoxPortfolio } = await import('../src/lib/portfolio/upstox-readonly');
    const result = await readUpstoxPortfolio('x'.repeat(32), 'UCC123');
    assert.equal(result.accountId, 'UCC123');
    assert.equal(result.normalized.holdings[0].unrestricted_quantity_estimate, null);
    assert.equal(requests.length, 6);
    assert.ok(requests.every(request => request.init?.method === 'GET'), 'Only GET operations are permitted');
    assert.ok(requests.every(request => (request.init?.headers as any).Authorization === `Bearer ${'x'.repeat(32)}`));
    assert.ok(requests.every(request => !request.url.includes('xxxx')), 'Token is never placed in the URL');
    assert.equal(requests[3].init?.cache, 'no-store');
    assert.ok(requests[5].url.includes('NSE_EQ%7CINE528G01035'));
    requests.length = 0;
    await assert.rejects(readUpstoxPortfolio('x'.repeat(32), 'OTHER_ACCOUNT'), /different Upstox account/);
    assert.equal(requests.length, 1, 'Mismatched account stops before other reads');

    requests.length = 0;
    mockBroker('/v3/user/get-funds-and-margin');
    await assert.rejects(readUpstoxPortfolio('x'.repeat(32)), /No partial snapshot/);
    assert.equal(requests.some(request => request.url.includes('/v2/market-quote')), false, 'Failed required evidence cannot become a successful quoted snapshot');

    mockBroker();
    await assert.rejects(readUpstoxPortfolio('', 'UCC123'), /decrypted Upstox Analytics Token/);
    console.log('Upstox GET-only, failure and expiry tests: 16 passed');
  } finally { globalThis.fetch = originalFetch; }
}
void main();
