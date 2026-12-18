/**
 * Prompt identity lock.
 *
 * Named systems in a trader prompt (Fibonacci, straddle, RSI, …) must survive
 * classification, viral matching, heuristic DSL, and schema normalization.
 * Substituting a different archetype (especially EMA 9/21) is a compile bug.
 */

export type NamedIdentity =
  | 'FIBONACCI'
  | 'STRADDLE'
  | 'STRANGLE'
  | 'IRON_CONDOR'
  | 'IRON_FLY'
  | 'ORB'
  | 'VCP'
  | 'EMA_CROSSOVER'
  | 'RSI'
  | 'MACD'
  | 'VWAP'
  | 'SUPERTREND'
  | 'BOLLINGER'
  | 'ADX'
  | 'ICT'
  | 'INSIDE_BAR'
  | 'PAIRS'
  | 'DONCHIAN'
  | 'ICHIMOKU'
  | 'PIVOT';

const IDENTITY_PATTERNS: Array<{ id: NamedIdentity; re: RegExp }> = [
  { id: 'FIBONACCI', re: /\b(fibonacci|fib\s*(?:pullback|retracement|extension|setup|strategy)|golden\s*ratio)\b|\bfib\b/i },
  { id: 'STRADDLE', re: /\bstraddle\b/i },
  { id: 'STRANGLE', re: /\bstrangle\b/i },
  { id: 'IRON_CONDOR', re: /\b(iron\s*condor|\bcondor\b)\b/i },
  { id: 'IRON_FLY', re: /\b(iron\s*fly|iron\s*butterfly|\bbutterfly\b)\b/i },
  { id: 'ORB', re: /\b(orb|opening\s*range|initial\s*balance)\b/i },
  { id: 'VCP', re: /\b(vcp|volatility\s*contraction|minervini)\b/i },
  { id: 'EMA_CROSSOVER', re: /\b(ema\s*cross(?:over)?|sma\s*cross(?:over)?|golden\s*cross|death\s*cross|dual\s*ema|\d+\s*\/\s*\d+\s*ema|\d+\s*ema.{0,40}\d+\s*ema)\b/i },
  { id: 'RSI', re: /\brsi\b/i },
  { id: 'MACD', re: /\bmacd\b/i },
  { id: 'VWAP', re: /\bvwap\b/i },
  { id: 'SUPERTREND', re: /\b(supertrend|super\s*trend)\b/i },
  { id: 'BOLLINGER', re: /\b(bollinger|\bbb\b)\b/i },
  { id: 'ADX', re: /\badx\b/i },
  { id: 'ICT', re: /\b(ict|fair\s*value\s*gap|\bfvg\b|silver\s*bullet|smart\s*money\s*concepts)\b/i },
  { id: 'INSIDE_BAR', re: /\b(inside\s*bar|mother\s*candle)\b/i },
  { id: 'PAIRS', re: /\b(pairs?\s*trad(?:e|ing)|stat(?:istical)?\s*arb(?:itrage)?|cointegrat)\b/i },
  { id: 'DONCHIAN', re: /\bdonchian\b/i },
  { id: 'ICHIMOKU', re: /\bichimoku\b/i },
  { id: 'PIVOT', re: /\b(pivot|camarilla|cpr)\b/i },
];

/** Named systems that must not be replaced by a different named system. */
const EXCLUSIVE: NamedIdentity[] = [
  'FIBONACCI',
  'STRADDLE',
  'STRANGLE',
  'IRON_CONDOR',
  'IRON_FLY',
  'ORB',
  'VCP',
  'ICT',
  'INSIDE_BAR',
  'PAIRS',
  'EMA_CROSSOVER',
];

const BLUEPRINT_IDENTITY: Record<string, NamedIdentity[]> = {
  PRICE_ACTION_FIBONACCI_PULLBACK: ['FIBONACCI'],
  OPTIONS_LONG_STRADDLE: ['STRADDLE'],
  OPTIONS_SHORT_STRADDLE: ['STRADDLE'],
  OPTIONS_LONG_STRANGLE: ['STRANGLE'],
  OPTIONS_SHORT_STRANGLE: ['STRANGLE'],
  OPTIONS_IRON_CONDOR: ['IRON_CONDOR'],
  US_0DTE_IRON_CONDOR: ['IRON_CONDOR'],
  OPTIONS_IRON_FLY: ['IRON_FLY'],
  US_0DTE_SPX_IRON_FLY: ['IRON_FLY'],
  SCANNER_MULTI_STOCK_ORB: ['ORB'],
  EQUITY_VCP_BREAKOUT: ['VCP'],
  INDICATOR_EMA_CROSSOVER: ['EMA_CROSSOVER'],
  INDICATOR_RSI_MOMENTUM: ['RSI'],
  INDICATOR_MACD_CROSSOVER: ['MACD'],
  INDICATOR_BOLLINGER_SQUEEZE: ['BOLLINGER'],
  INDICATOR_ADX_TREND: ['ADX'],
  SCANNER_TOP_GAINERS_VWAP_PULLBACK: ['VWAP'],
  EQUITY_VWAP_MEAN_REVERSION: ['VWAP'],
  FUTURES_SUPERTREND_EMA: ['SUPERTREND'],
  ARB_STATISTICAL_PAIRS: ['PAIRS'],
};

const IDENTITY_NEEDLES: Record<NamedIdentity, RegExp> = {
  FIBONACCI: /fibonacci|\bfib\b|retracement|61\.8|38\.2|golden ratio/,
  STRADDLE: /straddle/,
  STRANGLE: /strangle/,
  IRON_CONDOR: /condor/,
  IRON_FLY: /fly|butterfly/,
  ORB: /orb|opening range/,
  VCP: /vcp|minervini|contraction/,
  EMA_CROSSOVER: /ema|crossover|golden cross/,
  RSI: /rsi/,
  MACD: /macd/,
  VWAP: /vwap/,
  SUPERTREND: /supertrend/,
  BOLLINGER: /bollinger/,
  ADX: /adx/,
  ICT: /ict|fvg|silver bullet|smart money/,
  INSIDE_BAR: /inside bar|mother candle|9:20|09:20/,
  PAIRS: /pairs|stat.?arb|cointegrat/,
  DONCHIAN: /donchian/,
  ICHIMOKU: /ichimoku/,
  PIVOT: /pivot|camarilla|cpr/,
};

export function extractNamedIdentities(prompt: string): NamedIdentity[] {
  const p = prompt || '';
  const found: NamedIdentity[] = [];
  for (const { id, re } of IDENTITY_PATTERNS) {
    if (re.test(p) && !found.includes(id)) found.push(id);
  }
  if (!found.includes('FIBONACCI') && /\b(61\.8|38\.2|78\.6|23\.6)\b/.test(p)) {
    found.unshift('FIBONACCI');
  }
  if (
    !found.includes('FIBONACCI') &&
    /\bretracement\b/i.test(p) &&
    !/\bvwap\b/i.test(p)
  ) {
    found.unshift('FIBONACCI');
  }
  return found;
}

export function exclusiveIdentities(prompt: string): NamedIdentity[] {
  return extractNamedIdentities(prompt).filter((id) => EXCLUSIVE.includes(id));
}

export function isFibonacciPrompt(prompt: string): boolean {
  return extractNamedIdentities(prompt).includes('FIBONACCI');
}

/**
 * A blueprint may keep extra filters (Fibonacci + EMA trend), but it must not
 * drop the exclusive named system the trader wrote.
 */
export function blueprintSatisfiesIdentity(blueprintId: string, prompt: string): boolean {
  const exclusive = exclusiveIdentities(prompt);
  if (exclusive.length === 0) return true;
  const covered = BLUEPRINT_IDENTITY[blueprintId];
  if (!covered) return true;

  const primary = exclusive.find((id) => id !== 'EMA_CROSSOVER') || exclusive[0];
  if (primary && !covered.includes(primary)) return false;

  // EMA 9/21 is a different system. Allow it as a filter on Fibonacci/Supertrend
  // only when those systems are the blueprint — never the other way around.
  if (
    exclusive.includes('FIBONACCI') &&
    covered.includes('EMA_CROSSOVER') &&
    !covered.includes('FIBONACCI')
  ) {
    return false;
  }
  return true;
}

export function specLooksLikeEma921(spec: any): boolean {
  const name = String(spec?.meta?.name || spec?.name || '');
  if (/\bema\s*\(?\s*9\s*\/\s*21/i.test(name) || /golden\s*\/\s*death\s*cross/i.test(name)) {
    return true;
  }
  const groups = spec?.entry_conditions || [];
  for (const g of groups) {
    for (const c of g?.conditions || []) {
      const period = Number(c?.params?.period);
      const cmpPeriod = Number(c?.compare_to?.params?.period);
      const ind = String(c?.indicator || '').toUpperCase();
      const op = String(c?.operator || '').toUpperCase();
      if (
        (ind === 'EMA' || ind === 'SMA') &&
        period === 9 &&
        cmpPeriod === 21 &&
        op.includes('CROSS')
      ) {
        return true;
      }
    }
  }
  return false;
}

export function textSatisfiesIdentity(prompt: string, haystack: string): boolean {
  const exclusive = exclusiveIdentities(prompt);
  if (exclusive.length === 0) return true;
  const h = (haystack || '').toLowerCase();
  const primary = exclusive.find((id) => id !== 'EMA_CROSSOVER') || exclusive[0];
  if (!primary) return true;
  return IDENTITY_NEEDLES[primary]?.test(h) ?? true;
}
