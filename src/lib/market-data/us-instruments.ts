/** Browser-safe shared US instrument types and generic semantic candidates. */
export type UsSecurityType = 'COMMON_STOCK' | 'ETF';
export type UsListingVenue = 'NYSE_ARCA' | 'NASDAQ' | 'NYSE' | 'NYSE_AMERICAN' | 'BATS';
export type UsFundClassification = 'BROAD_EQUITY' | 'SECTOR_EQUITY' | 'STYLE_EQUITY' | 'INTERNATIONAL_EQUITY' | 'FIXED_INCOME' | 'REIT';

export interface UsInstrument {
  instrumentId: string;
  symbol: string;
  name?: string;
  securityType: UsSecurityType;
  fundClassification?: UsFundClassification;
  listingVenue: UsListingVenue;
  providerExchange?: string;
  currency: 'USD';
  timezone: 'America/New_York';
  leanMarket: 'USA';
  providerSymbol: string;
  providerAssetId?: string;
  active?: boolean;
  tradable?: boolean;
  fractionable?: boolean;
  shortable?: boolean;
  attributes?: string[];
  registryVersion?: string;
  wholeSharesOnly: true;
  backtestStatus: 'RESEARCH_CANDIDATE';
  paperStatus: 'PAPER_CANDIDATE';
  liveStatus: 'ENABLED' | 'DISABLED';
}

const instrument = (symbol: string, securityType: UsSecurityType, listingVenue: UsListingVenue, fundClassification?: UsFundClassification): UsInstrument => ({
  instrumentId: `US:${symbol}`, symbol, securityType, fundClassification, listingVenue,
  currency: 'USD', timezone: 'America/New_York', leanMarket: 'USA', providerSymbol: symbol,
  wholeSharesOnly: true, backtestStatus: 'RESEARCH_CANDIDATE', paperStatus: 'PAPER_CANDIDATE', liveStatus: 'ENABLED',
});

/** Compatibility fixtures for existing portfolio UI; not a universe allow-list. */
export const US_RESEARCH_INSTRUMENTS = [
  instrument('SPY', 'ETF', 'NYSE_ARCA', 'BROAD_EQUITY'), instrument('QQQ', 'ETF', 'NASDAQ', 'BROAD_EQUITY'),
  instrument('DIA', 'ETF', 'NYSE_ARCA', 'BROAD_EQUITY'), instrument('IWM', 'ETF', 'NYSE_ARCA', 'BROAD_EQUITY'),
  instrument('VTI', 'ETF', 'NYSE_ARCA', 'BROAD_EQUITY'), instrument('ITOT', 'ETF', 'NYSE_ARCA', 'BROAD_EQUITY'),
  instrument('XLK', 'ETF', 'NYSE_ARCA', 'SECTOR_EQUITY'), instrument('XLF', 'ETF', 'NYSE_ARCA', 'SECTOR_EQUITY'),
  instrument('XLV', 'ETF', 'NYSE_ARCA', 'SECTOR_EQUITY'), instrument('XLE', 'ETF', 'NYSE_ARCA', 'SECTOR_EQUITY'),
  instrument('XLP', 'ETF', 'NYSE_ARCA', 'SECTOR_EQUITY'), instrument('VUG', 'ETF', 'NYSE_ARCA', 'STYLE_EQUITY'),
  instrument('VTV', 'ETF', 'NYSE_ARCA', 'STYLE_EQUITY'), instrument('SCHD', 'ETF', 'NYSE_ARCA', 'STYLE_EQUITY'),
  instrument('EFA', 'ETF', 'NYSE_ARCA', 'INTERNATIONAL_EQUITY'), instrument('EEM', 'ETF', 'NYSE_ARCA', 'INTERNATIONAL_EQUITY'),
  instrument('VEA', 'ETF', 'NYSE_ARCA', 'INTERNATIONAL_EQUITY'), instrument('VWO', 'ETF', 'NYSE_ARCA', 'INTERNATIONAL_EQUITY'),
  instrument('AGG', 'ETF', 'NYSE_ARCA', 'FIXED_INCOME'), instrument('BND', 'ETF', 'NASDAQ', 'FIXED_INCOME'),
  instrument('SHY', 'ETF', 'NASDAQ', 'FIXED_INCOME'), instrument('IEF', 'ETF', 'NASDAQ', 'FIXED_INCOME'),
  instrument('TLT', 'ETF', 'NASDAQ', 'FIXED_INCOME'), instrument('LQD', 'ETF', 'NYSE_ARCA', 'FIXED_INCOME'),
  instrument('HYG', 'ETF', 'NYSE_ARCA', 'FIXED_INCOME'), instrument('AAPL', 'COMMON_STOCK', 'NASDAQ'),
  instrument('MSFT', 'COMMON_STOCK', 'NASDAQ'), instrument('NVDA', 'COMMON_STOCK', 'NASDAQ'),
  instrument('AMZN', 'COMMON_STOCK', 'NASDAQ'), instrument('GOOGL', 'COMMON_STOCK', 'NASDAQ'),
  instrument('META', 'COMMON_STOCK', 'NASDAQ'), instrument('JPM', 'COMMON_STOCK', 'NYSE'),
  instrument('XOM', 'COMMON_STOCK', 'NYSE'), instrument('JNJ', 'COMMON_STOCK', 'NYSE'),
  instrument('WMT', 'COMMON_STOCK', 'NYSE'), instrument('KO', 'COMMON_STOCK', 'NYSE'),
  instrument('PLD', 'COMMON_STOCK', 'NYSE', 'REIT'), instrument('AMT', 'COMMON_STOCK', 'NYSE', 'REIT'),
  instrument('O', 'COMMON_STOCK', 'NYSE', 'REIT'),
] as const satisfies readonly UsInstrument[];

export function usResearchInstrument(symbol: unknown): UsInstrument | null {
  const normalized = String(symbol || '').trim().toUpperCase();
  return US_RESEARCH_INSTRUMENTS.find(item => item.symbol === normalized) || null;
}

/** Semantic candidate only; provider eligibility is enforced on the server. */
export function usLeanControlledCandidate(symbol: unknown): boolean {
  return /^[A-Z][A-Z0-9.-]{0,14}$/.test(String(symbol || '').trim().toUpperCase());
}

export function isUsEquityVenue(exchange: unknown): boolean {
  return ['NYSE', 'NASDAQ', 'NYSE_ARCA', 'NYSE_AMERICAN', 'BATS'].includes(String(exchange || '').toUpperCase());
}

export function searchUsInstruments(query: string, limit = 25): UsInstrument[] {
  const normalized = query.trim().toUpperCase();
  return [...US_RESEARCH_INSTRUMENTS].filter(item => item.symbol.includes(normalized) || String(item.name || '').toUpperCase().includes(normalized)).slice(0, limit);
}

export function usInstrumentEligibility(symbol: unknown, instrument = usResearchInstrument(symbol)) {
  if (!instrument) return { eligible: false as const, reason: 'INSTRUMENT_NOT_SYNCED', message: 'No immutable Alpaca registry record exists for this symbol. Run the approved instrument sync; no ticker substitution is allowed.' };
  if (instrument.active !== true || instrument.tradable !== true) return { eligible: false as const, reason: 'NOT_CURRENTLY_TRADABLE', message: `${instrument.symbol} is not currently active/tradable in the provider registry.` };
  return { eligible: true as const, instrument };
}
