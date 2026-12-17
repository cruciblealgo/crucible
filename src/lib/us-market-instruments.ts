/** Explicit US instrument metadata shared by parsing and simulated execution. */
export type UsInstrumentVenue = 'NYSE' | 'NASDAQ' | 'AMEX' | 'CBOE' | 'CME';
export type UsInstrumentKind = 'EQUITY' | 'ETF' | 'INDEX' | 'FUTURES';

export interface UsInstrument {
  symbol: string;
  venue: UsInstrumentVenue;
  kind: UsInstrumentKind;
  /** Point/underlying multiplier for derivatives; shares remain quantity 1. */
  contractMultiplier: number;
  aliases: readonly string[];
}

const equity = (symbol: string, venue: UsInstrumentVenue, kind: 'EQUITY' | 'ETF' = 'EQUITY'): UsInstrument =>
  ({ symbol, venue, kind, contractMultiplier: 1, aliases: [] });

const US_EQUITIES: readonly UsInstrument[] = [
  equity('SPY', 'NYSE', 'ETF'), equity('QQQ', 'NASDAQ', 'ETF'),
  equity('IWM', 'NYSE', 'ETF'), equity('DIA', 'NYSE', 'ETF'),
  equity('VXX', 'CBOE', 'ETF'), equity('UVXY', 'CBOE', 'ETF'),
  ...['GLD', 'SLV', 'USO', 'UNG', 'TLT', 'SHY', 'XLK', 'XLF', 'XLE', 'XLV', 'XLI', 'XLU', 'XLP', 'XLY', 'XLB', 'XOP', 'ARKK'].map(symbol => equity(symbol, 'NYSE', 'ETF')),
  ...['SMH', 'SOXX', 'IEF', 'BIL'].map(symbol => equity(symbol, 'NASDAQ', 'ETF')),
  ...['NVDA', 'AAPL', 'MSFT', 'AMZN', 'META', 'TSLA', 'GOOGL', 'GOOG', 'AMD', 'NFLX', 'AVGO', 'INTC', 'QCOM', 'TXN', 'AMAT', 'LRCX', 'KLAC', 'MRVL', 'MU', 'ARM', 'SMCI', 'PLTR', 'COIN', 'MSTR', 'SOFI', 'HOOD', 'ROKU', 'SQ', 'PYPL', 'CRWD', 'PANW', 'SNOW', 'SHOP', 'UBER', 'ABNB', 'ORCL', 'IBM', 'NOW', 'CRM', 'ADBE'].map(symbol => equity(symbol, 'NASDAQ')),
  ...['JPM', 'GS', 'MS', 'BAC', 'C', 'WFC', 'BLK', 'V', 'MA', 'AXP', 'XOM', 'CVX', 'OXY', 'SLB', 'LLY', 'UNH', 'JNJ', 'PFE', 'ABBV', 'MRK', 'BMY', 'AMGN', 'GILD', 'ISRG', 'VRTX', 'REGN', 'CAT', 'DE', 'BA', 'LMT', 'RTX', 'GE', 'UNP', 'UPS', 'FDX', 'WMT', 'TGT', 'COST', 'HD', 'LOW', 'NKE', 'SBUX', 'MCD', 'DIS', 'KO', 'PEP', 'PG'].map(symbol => equity(symbol, 'NYSE')),
];

export const US_INSTRUMENTS: Readonly<Record<string, UsInstrument>> = Object.freeze({
  ...Object.fromEntries(US_EQUITIES.map(instrument => [instrument.symbol, instrument])),
  SPX: { symbol: 'SPX', venue: 'CBOE', kind: 'INDEX', contractMultiplier: 100, aliases: ['spx', 'spx500'] },
  SPXW: { symbol: 'SPXW', venue: 'CBOE', kind: 'INDEX', contractMultiplier: 100, aliases: ['spxw'] },
  NDX: { symbol: 'NDX', venue: 'CBOE', kind: 'INDEX', contractMultiplier: 100, aliases: ['ndx', 'nasdaq 100 index'] },
  XSP: { symbol: 'XSP', venue: 'CBOE', kind: 'INDEX', contractMultiplier: 100, aliases: ['xsp'] },
  RUT: { symbol: 'RUT', venue: 'CBOE', kind: 'INDEX', contractMultiplier: 100, aliases: ['rut', 'russell 2000 index'] },
  ES: { symbol: 'ES', venue: 'CME', kind: 'FUTURES', contractMultiplier: 50, aliases: ['es', 'e-mini s&p', 'e mini s&p'] },
  MES: { symbol: 'MES', venue: 'CME', kind: 'FUTURES', contractMultiplier: 5, aliases: ['mes', 'micro e-mini s&p', 'micro e mini s&p'] },
  NQ: { symbol: 'NQ', venue: 'CME', kind: 'FUTURES', contractMultiplier: 20, aliases: ['nq', 'e-mini nasdaq', 'e mini nasdaq'] },
  MNQ: { symbol: 'MNQ', venue: 'CME', kind: 'FUTURES', contractMultiplier: 2, aliases: ['mnq', 'micro e-mini nasdaq', 'micro e mini nasdaq'] },
  YM: { symbol: 'YM', venue: 'CME', kind: 'FUTURES', contractMultiplier: 5, aliases: ['ym', 'e-mini dow', 'e mini dow'] },
  MYM: { symbol: 'MYM', venue: 'CME', kind: 'FUTURES', contractMultiplier: 0.5, aliases: ['mym', 'micro e-mini dow', 'micro e mini dow'] },
  RTY: { symbol: 'RTY', venue: 'CME', kind: 'FUTURES', contractMultiplier: 50, aliases: ['rty', 'e-mini russell', 'e mini russell'] },
  M2K: { symbol: 'M2K', venue: 'CME', kind: 'FUTURES', contractMultiplier: 5, aliases: ['m2k', 'micro e-mini russell', 'micro e mini russell'] },
});

export function normalizeUsInstrumentSymbol(symbol: string): string {
  return String(symbol || '').trim().toUpperCase().replace(/^(?:US|NASDAQ|NYSE|AMEX|CBOE|BATS|ARCA|IEX|CME):/, '');
}

export function getUsInstrument(symbol: string): UsInstrument | null {
  return US_INSTRUMENTS[normalizeUsInstrumentSymbol(symbol)] || null;
}

export function isUsInstrumentSymbol(symbol: string): boolean {
  const raw = String(symbol || '').trim().toUpperCase();
  return /^(?:US|NASDAQ|NYSE|AMEX|CBOE|BATS|ARCA|IEX|CME):/.test(raw) || !!getUsInstrument(raw);
}

export function isUsDerivativeVenue(exchange: unknown): boolean {
  return ['CBOE', 'CME'].includes(String(exchange || '').toUpperCase());
}

export function resolveUsTickersFromPrompt(prompt: string): UsInstrument[] {
  const matches = new Map<string, { instrument: UsInstrument; length: number }>();
  for (const instrument of Object.values(US_INSTRUMENTS)) {
    // Short tickers such as LOW, MS, C and DE must be uppercase or explicitly
    // venue-prefixed; otherwise ordinary English can become a stock order.
    const bare = new RegExp(`\\b${instrument.symbol}\\b`).test(prompt);
    const prefixed = new RegExp(`\\b(?:US|NYSE|NASDAQ|AMEX|CBOE|CME):${instrument.symbol}\\b`, 'i').test(prompt);
    if (bare || prefixed) matches.set(instrument.symbol, { instrument, length: instrument.symbol.length });
    for (const alias of instrument.aliases) {
      if (new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s/g, '\\s+')}\\b`, 'i').test(prompt)) {
        matches.set(instrument.symbol, { instrument, length: alias.length });
      }
    }
  }
  return [...matches.values()].sort((a, b) => b.length - a.length).map(match => match.instrument);
}

export function resolveUsTickerFromPrompt(prompt: string): UsInstrument | null {
  return resolveUsTickersFromPrompt(prompt)[0] || null;
}

/** Standard listed US equity/index options are generally 100-share contracts. */
export function getUsOptionContractMultiplier(symbol: string): number {
  const instrument = getUsInstrument(symbol);
  if (instrument?.kind === 'FUTURES') throw new Error(`${instrument.symbol} futures do not use the listed equity-option multiplier.`);
  return 100;
}

export function isUsRegularSessionInstrument(symbol: string): boolean {
  return isUsInstrumentSymbol(symbol) && getUsInstrument(symbol)?.kind !== 'FUTURES';
}

export function isCmeFuture(symbol: string): boolean {
  return getUsInstrument(symbol)?.kind === 'FUTURES';
}

export function getUsFuturesMultiplier(symbol: string): number | null {
  const instrument = getUsInstrument(symbol);
  return instrument?.kind === 'FUTURES' ? instrument.contractMultiplier : null;
}
