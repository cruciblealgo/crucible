export interface TlhProxyCandidate {
  proxySymbol: string;
  proxyName: string;
  correlation: number;
  indexFamily: string;
  rationale: string;
  market: 'US' | 'INDIA';
}

/**
 * Distinct-index, high-correlation proxy catalog for Tax-Loss Harvesting.
 * Intentionally avoids mapping two funds tracking the exact same index
 * (e.g. SPY is mapped to VTI/ITOT/SCHB, never VOO) to reduce IRS
 * substantially-identical wash-sale risk.
 */
export const TLH_PROXY_CATALOG: Record<string, TlhProxyCandidate[]> = {
  // ── US ETFs (Distinct Indices) ───────────────────────────────────────────
  SPY: [
    { proxySymbol: 'VTI', proxyName: 'Vanguard Total Stock Market ETF', correlation: 0.99, indexFamily: 'CRSP US Total Market', rationale: 'Broad US total market exposure (distinct index from S&P 500)', market: 'US' },
    { proxySymbol: 'ITOT', proxyName: 'iShares Core S&P Total US Stock Market ETF', correlation: 0.99, indexFamily: 'S&P Total Market', rationale: 'All-cap US market exposure', market: 'US' },
    { proxySymbol: 'SCHB', proxyName: 'Schwab U.S. Broad Market ETF', correlation: 0.99, indexFamily: 'Dow Jones US Broad Market', rationale: 'Broad US equity exposure', market: 'US' },
  ],
  VOO: [
    { proxySymbol: 'ITOT', proxyName: 'iShares Core S&P Total US Stock Market ETF', correlation: 0.99, indexFamily: 'S&P Total Market', rationale: 'All-cap US market exposure (distinct from S&P 500)', market: 'US' },
    { proxySymbol: 'SCHB', proxyName: 'Schwab U.S. Broad Market ETF', correlation: 0.99, indexFamily: 'Dow Jones US Broad Market', rationale: 'Broad US equity exposure', market: 'US' },
    { proxySymbol: 'VTI', proxyName: 'Vanguard Total Stock Market ETF', correlation: 0.99, indexFamily: 'CRSP US Total Market', rationale: 'Total US equity exposure', market: 'US' },
  ],
  IVV: [
    { proxySymbol: 'VTI', proxyName: 'Vanguard Total Stock Market ETF', correlation: 0.99, indexFamily: 'CRSP US Total Market', rationale: 'Total US equity exposure (distinct from S&P 500)', market: 'US' },
    { proxySymbol: 'ITOT', proxyName: 'iShares Core S&P Total US Stock Market ETF', correlation: 0.99, indexFamily: 'S&P Total Market', rationale: 'All-cap US market exposure', market: 'US' },
  ],
  QQQ: [
    { proxySymbol: 'SCHG', proxyName: 'Schwab U.S. Large-Cap Growth ETF', correlation: 0.96, indexFamily: 'Dow Jones US Large-Cap Growth', rationale: 'Large-cap growth exposure (distinct from Nasdaq-100)', market: 'US' },
    { proxySymbol: 'VUG', proxyName: 'Vanguard Growth ETF', correlation: 0.96, indexFamily: 'CRSP US Large Cap Growth', rationale: 'US large-cap growth peer', market: 'US' },
    { proxySymbol: 'VGT', proxyName: 'Vanguard Information Technology ETF', correlation: 0.94, indexFamily: 'MSCI US IMI Info Tech', rationale: 'US technology sector exposure', market: 'US' },
  ],
  IWM: [
    { proxySymbol: 'VB', proxyName: 'Vanguard Small-Cap ETF', correlation: 0.97, indexFamily: 'CRSP US Small Cap', rationale: 'Small-cap exposure (distinct from Russell 2000)', market: 'US' },
    { proxySymbol: 'SCHA', proxyName: 'Schwab U.S. Small-Cap ETF', correlation: 0.97, indexFamily: 'Dow Jones US Small-Cap', rationale: 'Small-cap market peer', market: 'US' },
  ],
  AGG: [
    { proxySymbol: 'BND', proxyName: 'Vanguard Total Bond Market ETF', correlation: 0.99, indexFamily: 'Bloomberg US Aggregate Float Adjusted', rationale: 'Investment-grade US bond proxy', market: 'US' },
  ],
  BND: [
    { proxySymbol: 'AGG', proxyName: 'iShares Core U.S. Aggregate Bond ETF', correlation: 0.99, indexFamily: 'Bloomberg US Aggregate', rationale: 'Investment-grade US bond proxy', market: 'US' },
  ],
  TLT: [
    { proxySymbol: 'VGLT', proxyName: 'Vanguard Long-Term Treasury ETF', correlation: 0.98, indexFamily: 'Bloomberg US Long Treasury', rationale: 'Long-duration US Treasury proxy', market: 'US' },
  ],
  GLD: [
    { proxySymbol: 'IAU', proxyName: 'iShares Gold Trust', correlation: 0.99, indexFamily: 'LBMA Gold', rationale: 'Physical gold bullion proxy', market: 'US' },
    { proxySymbol: 'GLDM', proxyName: 'SPDR Gold MiniShares Trust', correlation: 0.99, indexFamily: 'LBMA Gold', rationale: 'Low-fee physical gold proxy', market: 'US' },
  ],

  // ── India ETFs & Bluechips ───────────────────────────────────────────────
  NIFTYBEES: [
    { proxySymbol: 'NIFTYIETF', proxyName: 'ICICI Prudential Nifty 50 ETF', correlation: 0.99, indexFamily: 'NIFTY 50', rationale: 'NIFTY 50 ETF peer', market: 'INDIA' },
    { proxySymbol: 'SETFNIF50', proxyName: 'SBI Nifty 50 ETF', correlation: 0.99, indexFamily: 'NIFTY 50', rationale: 'NIFTY 50 ETF peer', market: 'INDIA' },
    { proxySymbol: 'JUNIORBEES', proxyName: 'Nippon India Nifty Next 50 ETF', correlation: 0.88, indexFamily: 'NIFTY NEXT 50', rationale: 'Large-cap Next 50 index proxy', market: 'INDIA' },
  ],
  NIFTYIETF: [
    { proxySymbol: 'NIFTYBEES', proxyName: 'Nippon India Nifty 50 ETF', correlation: 0.99, indexFamily: 'NIFTY 50', rationale: 'NIFTY 50 ETF peer', market: 'INDIA' },
    { proxySymbol: 'SETFNIF50', proxyName: 'SBI Nifty 50 ETF', correlation: 0.99, indexFamily: 'NIFTY 50', rationale: 'NIFTY 50 ETF peer', market: 'INDIA' },
  ],
  SETFNIF50: [
    { proxySymbol: 'NIFTYBEES', proxyName: 'Nippon India Nifty 50 ETF', correlation: 0.99, indexFamily: 'NIFTY 50', rationale: 'NIFTY 50 ETF peer', market: 'INDIA' },
    { proxySymbol: 'NIFTYIETF', proxyName: 'ICICI Prudential Nifty 50 ETF', correlation: 0.99, indexFamily: 'NIFTY 50', rationale: 'NIFTY 50 ETF peer', market: 'INDIA' },
  ],
  BANKBEES: [
    { proxySymbol: 'SETFNIFBK', proxyName: 'SBI Nifty Bank ETF', correlation: 0.99, indexFamily: 'NIFTY BANK', rationale: 'NIFTY Bank ETF peer', market: 'INDIA' },
  ],
  GOLDBEES: [
    { proxySymbol: 'GOLDIETF', proxyName: 'ICICI Prudential Gold ETF', correlation: 0.99, indexFamily: 'Domestic Gold', rationale: 'Gold ETF peer', market: 'INDIA' },
  ],
  TCS: [
    { proxySymbol: 'INFY', proxyName: 'Infosys Ltd', correlation: 0.92, indexFamily: 'NIFTY IT', rationale: 'Tier-1 Indian IT services peer', market: 'INDIA' },
    { proxySymbol: 'HCLTECH', proxyName: 'HCL Technologies Ltd', correlation: 0.87, indexFamily: 'NIFTY IT', rationale: 'Tier-1 Indian IT services peer', market: 'INDIA' },
  ],
  INFY: [
    { proxySymbol: 'TCS', proxyName: 'Tata Consultancy Services Ltd', correlation: 0.92, indexFamily: 'NIFTY IT', rationale: 'Tier-1 Indian IT services peer', market: 'INDIA' },
  ],
  HDFCBANK: [
    { proxySymbol: 'ICICIBANK', proxyName: 'ICICI Bank Ltd', correlation: 0.89, indexFamily: 'NIFTY BANK', rationale: 'Private sector banking peer', market: 'INDIA' },
  ],
  ICICIBANK: [
    { proxySymbol: 'HDFCBANK', proxyName: 'HDFC Bank Ltd', correlation: 0.89, indexFamily: 'NIFTY BANK', rationale: 'Private sector banking peer', market: 'INDIA' },
  ],
  RELIANCE: [
    { proxySymbol: 'ONGC', proxyName: 'Oil and Natural Gas Corporation Ltd', correlation: 0.78, indexFamily: 'NIFTY ENERGY', rationale: 'Energy & refining peer', market: 'INDIA' },
  ],
  TATAMOTORS: [
    { proxySymbol: 'M&M', proxyName: 'Mahindra & Mahindra Ltd', correlation: 0.86, indexFamily: 'NIFTY AUTO', rationale: 'Indian OEM auto peer', market: 'INDIA' },
  ],
};

export function resolveTlhProxy(
  symbol: string,
  market: 'US' | 'INDIA',
  customOverrides?: Record<string, string>,
  blockedSymbols?: Set<string>
): TlhProxyCandidate | null {
  const clean = symbol.trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
  const override = customOverrides?.[clean];
  if (override) {
    const cleanOverride = override.trim().toUpperCase();
    if (cleanOverride !== clean && !blockedSymbols?.has(cleanOverride)) {
      return {
        proxySymbol: cleanOverride,
        proxyName: `${cleanOverride} (User Override)`,
        correlation: 0.9,
        indexFamily: 'Custom Proxy',
        rationale: 'User-configured TLH proxy override',
        market,
      };
    }
  }

  const candidates = TLH_PROXY_CATALOG[clean] || [];
  for (const cand of candidates) {
    if (cand.market === market && cand.proxySymbol !== clean && !blockedSymbols?.has(cand.proxySymbol)) {
      return cand;
    }
  }
  return null;
}
