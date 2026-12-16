/**
 * Client-safe Currency & Exchange Rate Utilities
 *
 * Lightweight module for USD/INR currency conversions across frontend dashboards,
 * tearsheets, and transaction cost analysis.
 * Contains ZERO Node.js runtime/filesystem dependencies to ensure safe Webpack client bundling.
 */

let cachedUsdInr = 86.85; // Institutional baseline for USD/INR
let lastFxFetch = 0;

/**
 * Fetch live USD/INR exchange rate with 5-minute in-memory caching
 */
export async function getLiveUsdInrRate(): Promise<number> {
  if (Date.now() - lastFxFetch < 300_000 && cachedUsdInr > 50) {
    return cachedUsdInr;
  }
  try {
    const res = await fetch('https://query1.finance.yahoo.com/v8/finance/chart/USDINR=X?interval=1d&range=1d', {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const data = await res.json();
      const rate = data.chart?.result?.[0]?.meta?.regularMarketPrice;
      if (rate && rate > 50 && rate < 200) {
        cachedUsdInr = rate;
        lastFxFetch = Date.now();
      }
    }
  } catch (err) {
    // Non-blocking fallback to institutional baseline
  }
  return cachedUsdInr;
}

/**
 * Synchronous accessor for the cached USD/INR rate
 * Triggers a non-blocking background refresh if stale.
 */
export function getCachedUsdInrRate(): number {
  if (Date.now() - lastFxFetch > 300_000) {
    getLiveUsdInrRate().catch(() => {});
  }
  return cachedUsdInr;
}

