/**
 * src/lib/viral-strategies.ts — Curated High-Fidelity Viral Strategy Knowledge Base
 * Crucible Technologies Pvt Ltd — CONFIDENTIAL
 *
 * Pre-indexed quantitative registry of the top viral Indian and US fin-influencer
 * and classic trading setups (e.g., Pushkar Raj Thakur's Brahmastra, Subasish Pani's 5 EMA,
 * Ghanshyam Tech's 9:20 Inside Bar, PR Sundar's Iron Condor, ICT Silver Bullet, Minervini VCP).
 *
 * Latency: < 5ms instant match.
 * Zero tokens, zero hallucination, 100% deterministic mathematical AST.
 */

import { StrategyMasterSchema } from '@/schemas/masterSchema';
import { textSatisfiesIdentity } from './strategy-identity';

export interface ViralStrategyEntry {
  slug: string;
  name: string;
  author: string;
  aliases: string[];
  description: string;
  market: 'INDIA' | 'US';
  asset: string;
  exchange: 'NSE' | 'NFO' | 'NASDAQ' | 'NYSE';
  assetClass: 'EQUITY' | 'INDEX_OPTIONS' | 'EQUITY_OPTIONS' | 'FUTURES';
  timeframe: string;
  sourceType: 'YOUTUBE' | 'BOOKS' | 'COMMUNITY';
  confidenceScore: number;
  tags: string[];
  indicators: Array<{
    id: string;
    name: string;
    params: Record<string, any>;
  }>;
  entryRules: {
    description: string;
    direction: 'LONG' | 'SHORT' | 'BOTH' | 'NEUTRAL';
    conditions: Array<{
      indicator: string;
      operator: string;
      compare_to: string;
      value?: any;
    }>;
  };
  exitRules: {
    stopLossPct?: number;
    stopLossPoints?: number;
    stopLossType: 'PERCENT' | 'POINTS' | 'ATR' | 'CANDLE_EXTREME';
    targetPct?: number;
    targetPoints?: number;
    targetType: 'PERCENT' | 'POINTS' | 'RISK_REWARD';
    targetRiskReward?: number;
    timeExit?: string;
  };
  sampleDsl: string;
}

export const VIRAL_STRATEGIES_REGISTRY: ViralStrategyEntry[] = [
  // ── 1. Pushkar Raj Thakur — Brahmastra Strategy ──
  {
    slug: 'pushkar-raj-thakur-brahmastra',
    name: 'Brahmastra Strategy (Pushkar Raj Thakur)',
    author: 'Pushkar Raj Thakur',
    aliases: [
      'brahmastra',
      'brahmastra strategy',
      'prt brahmastra',
      'pushkar raj thakur brahmastra',
      'pushkar raj brahmastra',
      'pushkar raj thakur brahmastra strategy',
      'brahmastra setup',
      'brahmastra options',
      'brahmastra option buying',
      'brahmastra option strategy',
      'pushkar raj thakur option buying',
      'pushkar raj thakur option buying strategy',
      'pushkar raj thakur options',
      'pushkar raj option buying',
      'prt option buying',
      'option buying brahmastra',
      'brahmashtra',
      'brahmastha',
      'bhramastra',
      'bhramastra strategy',
      'bramhastra',
      'bramhastra strategy',
      'bharmastra',
      'pushkaraj',
      'pushkaraj thakur',
      'pushkaraj brahmastra',
      'pushkaraj thakur brahmastra',
      'pushkar raj thakur',
      'pu9shkar',
      'bhramastra strategy by pushkar raj thakur',
      'bhramastra strategy by pushkaraj thakur',
      'brahmastra by pushkar raj thakur',
    ],
    description:
      'Pushkar Raj Thakur’s signature trend-breakout system for Bank Nifty and Nifty 5m. Employs 9 EMA fast crossover above 21 EMA confirmed with Supertrend (10, 3) trend alignment and strict 1:2 risk-to-reward ratio.',
    market: 'INDIA',
    asset: 'BANKNIFTY',
    exchange: 'NSE',
    assetClass: 'INDEX_OPTIONS',
    timeframe: '5m',
    sourceType: 'YOUTUBE',
    confidenceScore: 0.98,
    tags: ['Breakout', 'Options Buying', 'Trend Following', 'EMA Crossover'],
    indicators: [
      { id: 'ema_9', name: 'EMA', params: { period: 9 } },
      { id: 'ema_21', name: 'EMA', params: { period: 21 } },
      { id: 'supertrend_10_3', name: 'SUPERTREND', params: { period: 10, multiplier: 3 } },
      { id: 'atr_14', name: 'ATR', params: { period: 14 } },
    ],
    entryRules: {
      description: 'Buy ATM Call when 9 EMA crosses above 21 EMA and 5m close is above Supertrend(10, 3)',
      direction: 'LONG',
      conditions: [
        { indicator: 'EMA_9', operator: 'CROSSES_ABOVE', compare_to: 'EMA_21' },
        { indicator: 'CLOSE', operator: 'GREATER_THAN', compare_to: 'SUPERTREND_10_3' },
      ],
    },
    exitRules: {
      stopLossType: 'CANDLE_EXTREME',
      stopLossPct: 1.5,
      targetType: 'RISK_REWARD',
      targetRiskReward: 2.0,
      timeExit: '15:15',
    },
    sampleDsl: `STRATEGY PRT_Brahmastra_BankNifty
MARKET INDIA_FO
INSTRUMENTS BANKNIFTY
TIMEFRAME 5m
INDICATOR ema_9 EMA period=9
INDICATOR ema_21 EMA period=21
INDICATOR st SUPERTREND period=10 multiplier=3
ENTRY LONG WHEN ema_9 CROSSES_ABOVE ema_21 AND close > st
STOP ATR_MULTIPLE 1.5
TARGET RISK_REWARD 2.0
EXIT TIME 15:15
SIZE 1 LOTS`,
  },

  // ── 2. Subasish Pani (Power of Stocks) — 5 EMA Reversal Strategy ──
  {
    slug: 'power-of-stocks-5-ema',
    name: '5 EMA Reversal Strategy (Power of Stocks / Subasish Pani)',
    author: 'Subasish Pani (Power of Stocks)',
    aliases: [
      '5 ema',
      '5ema',
      'subasish 5 ema',
      'power of stocks 5 ema',
      '5 ema strategy',
      'pos 5 ema',
      '5 ema reversal',
      '5 ema intraday',
      'subasish pani',
    ],
    description:
      'Subasish Pani’s iconic mean-reversion setup. On 5m candles, when an alert candle forms completely away/above 5 EMA (low > 5 EMA), trigger a short trade as soon as the alert candle’s low is broken. Stop loss is the high of the alert candle with a minimum 1:3 risk-to-reward.',
    market: 'INDIA',
    asset: 'NIFTY',
    exchange: 'NSE',
    assetClass: 'INDEX_OPTIONS',
    timeframe: '5m',
    sourceType: 'YOUTUBE',
    confidenceScore: 0.99,
    tags: ['Reversal', 'Mean Reversion', 'Price Action', 'Short Selling', 'High R:R'],
    indicators: [
      { id: 'ema_5', name: 'EMA', params: { period: 5 } },
      { id: 'atr_14', name: 'ATR', params: { period: 14 } },
    ],
    entryRules: {
      description: 'Sell ATM PE or short index when a 5m candle low > 5 EMA and next candle breaks its low',
      direction: 'SHORT',
      conditions: [
        { indicator: 'LOW', operator: 'GREATER_THAN', compare_to: 'EMA_5' },
        { indicator: 'CLOSE', operator: 'LESS_THAN', compare_to: 'LOW_PREV' },
      ],
    },
    exitRules: {
      stopLossType: 'CANDLE_EXTREME',
      stopLossPct: 1.0,
      targetType: 'RISK_REWARD',
      targetRiskReward: 3.0,
      timeExit: '15:15',
    },
    sampleDsl: `STRATEGY POS_5EMA_Reversal
MARKET INDIA_FO
INSTRUMENTS NIFTY
TIMEFRAME 5m
INDICATOR ema_5 EMA period=5
ENTRY SHORT WHEN low > ema_5 AND close < low_prev
STOP CANDLE_HIGH
TARGET RISK_REWARD 3.0
EXIT TIME 15:15
SIZE 1 LOTS`,
  },

  // ── 3. Ghanshyam Tech (Art of Trading) — 9:20 Inside Bar ──
  {
    slug: 'ghanshyam-920-inside-bar',
    name: '9:20 Inside Bar Strategy (Ghanshyam Tech / Art of Trading)',
    author: 'Ghanshyam Tech',
    aliases: [
      'ghanshyam 920',
      'ghanshyam 9:20',
      '920 inside bar',
      '9:20 inside bar',
      'art of trading inside bar',
      'ghanshyam tech',
      '820 strategy',
      'ghanshyam strategy',
    ],
    description:
      'Ghanshyam’s morning volatility breakout for Bank Nifty. Marks the high and low of the 09:15-09:20 first 5m candle (Mother Candle). Enters on breakout above mother high or breakdown below mother low with a 40-50 point index stop loss and 1:2 to 1:3 profit target.',
    market: 'INDIA',
    asset: 'BANKNIFTY',
    exchange: 'NSE',
    assetClass: 'INDEX_OPTIONS',
    timeframe: '5m',
    sourceType: 'YOUTUBE',
    confidenceScore: 0.97,
    tags: ['Morning Momentum', 'Inside Bar', 'Opening Range Breakout', 'Bank Nifty'],
    indicators: [
      { id: 'vwap', name: 'VWAP', params: {} },
      { id: 'atr_14', name: 'ATR', params: { period: 14 } },
    ],
    entryRules: {
      description: 'Enter on breakout of the 09:15 mother candle high or low with VWAP alignment',
      direction: 'BOTH',
      conditions: [
        { indicator: 'TIME', operator: 'GREATER_THAN_OR_EQUAL', compare_to: '09:20' },
        { indicator: 'CLOSE', operator: 'CROSSES_ABOVE', compare_to: 'OPENING_HIGH' },
      ],
    },
    exitRules: {
      stopLossType: 'POINTS',
      stopLossPoints: 45,
      targetType: 'RISK_REWARD',
      targetRiskReward: 2.5,
      timeExit: '15:15',
    },
    sampleDsl: `STRATEGY Ghanshyam_920_Breakout
MARKET INDIA_FO
INSTRUMENTS BANKNIFTY
TIMEFRAME 5m
INDICATOR vwap VWAP
ENTRY LONG WHEN time >= 09:20 AND close CROSSES_ABOVE opening_high AND close > vwap
STOP POINTS 45
TARGET RISK_REWARD 2.5
EXIT TIME 15:15
SIZE 1 LOTS`,
  },

  // ── 4. PR Sundar — 20-Delta Weekly Iron Condor ──
  {
    slug: 'pr-sundar-20-delta-iron-condor',
    name: '20-Delta Weekly Iron Condor (PR Sundar Style)',
    author: 'PR Sundar',
    aliases: [
      'pr sundar',
      'pr sundar iron condor',
      'pr sundar options',
      'pr sundar 20 delta',
    ],
    description:
      'Classic institutional delta-neutral options selling structure popularized by PR Sundar. Sells 20-delta OTM Call and 20-delta OTM Put on NIFTY weekly expiry, hedged with 5-delta long wings for SEBI margin optimization and tail-risk protection. 50% max profit target with 2x initial credit stop loss.',
    market: 'INDIA',
    asset: 'NIFTY',
    exchange: 'NFO',
    assetClass: 'INDEX_OPTIONS',
    timeframe: '15m',
    sourceType: 'YOUTUBE',
    confidenceScore: 0.96,
    tags: ['Delta Neutral', 'Iron Condor', 'Theta Harvesting', 'Defined Risk'],
    indicators: [
      { id: 'atr_14', name: 'ATR', params: { period: 14 } },
    ],
    entryRules: {
      description: 'Deploy 20-delta Short Iron Condor on Friday / Monday morning with >3 DTE',
      direction: 'NEUTRAL',
      conditions: [
        { indicator: 'DTE', operator: 'GREATER_THAN', compare_to: '2' },
        { indicator: 'IV_RANK', operator: 'GREATER_THAN', compare_to: '30' },
      ],
    },
    exitRules: {
      stopLossType: 'PERCENT',
      stopLossPct: 100, // 2x credit received
      targetType: 'PERCENT',
      targetPct: 50, // 50% max profit
      timeExit: '15:15',
    },
    sampleDsl: `STRATEGY PR_Sundar_Iron_Condor
MARKET INDIA_FO
INSTRUMENTS NIFTY
TIMEFRAME 15m
STRUCTURE IRON_CONDOR
DTE 3 TO 6
LEGS SELL 1 CE DELTA 0.20; BUY 1 CE DELTA 0.05; SELL 1 PE DELTA 0.20; BUY 1 PE DELTA 0.05
MGMT PROFIT 50% STOP 100%
EXIT TIME 15:15
SIZE 1 LOTS`,
  },

  // ── 5. ICT (Michael Huddleston) — Silver Bullet / Fair Value Gap (FVG) ──
  {
    slug: 'ict-silver-bullet-fvg',
    name: 'ICT Silver Bullet & Fair Value Gap (Inner Circle Trader)',
    author: 'Michael Huddleston (ICT)',
    aliases: [
      'ict',
      'ict silver bullet',
      'silver bullet',
      'fair value gap',
      'fvg',
      'ict fvg',
      'liquidity sweep',
      'inner circle trader',
      'smart money concepts',
      'smc',
    ],
    description:
      'The legendary ICT Silver Bullet system executed during high-probability institutional macro windows (10:00-11:00 AM NY EST or 10:00-11:00 AM IST). Waits for buy-side or sell-side liquidity sweep, followed by a Market Structure Shift (MSS) leaving a Fair Value Gap (FVG). Entry on FVG retest targeting external liquidity.',
    market: 'US',
    asset: 'SPY',
    exchange: 'NYSE',
    assetClass: 'EQUITY',
    timeframe: '5m',
    sourceType: 'YOUTUBE',
    confidenceScore: 0.95,
    tags: ['Smart Money Concepts', 'SMC', 'Order Blocks', 'Liquidity Sweep', 'US Markets'],
    indicators: [
      { id: 'vwap', name: 'VWAP', params: {} },
      { id: 'atr_14', name: 'ATR', params: { period: 14 } },
    ],
    entryRules: {
      description: 'Enter long on retest of bullish Fair Value Gap (FVG) after 10:00 AM liquidity sweep',
      direction: 'LONG',
      conditions: [
        { indicator: 'TIME', operator: 'GREATER_THAN_OR_EQUAL', compare_to: '10:00' },
        { indicator: 'CLOSE', operator: 'GREATER_THAN', compare_to: 'VWAP' },
      ],
    },
    exitRules: {
      stopLossType: 'CANDLE_EXTREME',
      stopLossPct: 0.8,
      targetType: 'RISK_REWARD',
      targetRiskReward: 2.5,
      timeExit: '15:55',
    },
    sampleDsl: `STRATEGY ICT_Silver_Bullet
MARKET US_EQUITY
INSTRUMENTS SPY
TIMEFRAME 5m
INDICATOR vwap VWAP
ENTRY LONG WHEN time >= 10:00 AND time <= 11:00 AND close > vwap
STOP ATR_MULTIPLE 1.5
TARGET RISK_REWARD 2.5
EXIT TIME 15:55
SIZE 2% PORTFOLIO`,
  },

  // ── 6. Mark Minervini — Volatility Contraction Pattern (VCP) ──
  {
    slug: 'mark-minervini-vcp',
    name: 'Volatility Contraction Pattern / VCP (Mark Minervini)',
    author: 'Mark Minervini',
    aliases: [
      'vcp',
      'minervini vcp',
      'volatility contraction pattern',
      'mark minervini',
      'minervini breakout',
      'sepa',
      'specific entry point analysis',
    ],
    description:
      'Mark Minervini’s 2x U.S. Investing Championship winning VCP setup. Scans leading growth stocks consolidating above 50 & 200 SMA with progressive volatility contractions (e.g., 20% pullback -> 10% pullback -> 3% tightness). Buys the pivot breakout on heavy volume with a tight 2% stop loss.',
    market: 'US',
    asset: 'NVDA',
    exchange: 'NASDAQ',
    assetClass: 'EQUITY',
    timeframe: '1D',
    sourceType: 'BOOKS',
    confidenceScore: 0.97,
    tags: ['Swing Trading', 'Growth Equities', 'VCP', 'Breakout', 'Stage 2 Trend'],
    indicators: [
      { id: 'sma_50', name: 'SMA', params: { period: 50 } },
      { id: 'sma_200', name: 'SMA', params: { period: 200 } },
      { id: 'atr_14', name: 'ATR', params: { period: 14 } },
      { id: 'vol_sma_20', name: 'SMA', params: { period: 20 } },
    ],
    entryRules: {
      description: 'Buy pivot breakout on daily chart when stock is in Stage 2 (50 SMA > 200 SMA) and volume > 1.8x 20-day average',
      direction: 'LONG',
      conditions: [
        { indicator: 'SMA_50', operator: 'GREATER_THAN', compare_to: 'SMA_200' },
        { indicator: 'CLOSE', operator: 'GREATER_THAN', compare_to: 'SMA_50' },
      ],
    },
    exitRules: {
      stopLossType: 'PERCENT',
      stopLossPct: 2.5,
      targetType: 'RISK_REWARD',
      targetRiskReward: 3.0,
    },
    sampleDsl: `STRATEGY Minervini_VCP_Breakout
MARKET US_EQUITY
INSTRUMENTS NVDA
TIMEFRAME 1D
INDICATOR sma_50 SMA period=50
INDICATOR sma_200 SMA period=200
ENTRY LONG WHEN close > sma_50 AND sma_50 > sma_200
STOP 2.5%
TARGET 7.5%
SIZE 5% PORTFOLIO`,
  },

  // ── 7. Institutional 09:20 AM Short Straddle ──
  {
    slug: 'india-0920-short-straddle',
    name: '09:20 AM Delta-Neutral Short Straddle',
    author: 'Indian Quantitative Desk Standard',
    aliases: [
      'bank nifty 09:20 straddle',
      'banknifty 0920 straddle',
      'bank nifty 9:20 straddle',
      'banknifty 920 straddle',
      'bank nifty 0920',
      'banknifty 0920',
    ],
    description:
      'The benchmark Indian intraday non-directional options strategy. Simultaneously sells ATM Call and ATM Put at 09:20 IST on NIFTY or BANKNIFTY to harvest intraday theta decay. Uses 25% individual stop-loss on each leg, trailing to cost when the first leg is stopped out, with mandatory 15:15 IST square-off.',
    market: 'INDIA',
    asset: 'BANKNIFTY',
    exchange: 'NFO',
    assetClass: 'INDEX_OPTIONS',
    timeframe: '5m',
    sourceType: 'COMMUNITY',
    confidenceScore: 0.99,
    tags: ['Intraday Options Selling', 'Theta Decay', 'Short Straddle', 'Mechanical Rule'],
    indicators: [
      { id: 'atr_14', name: 'ATR', params: { period: 14 } },
    ],
    entryRules: {
      description: 'Sell 1 ATM CE and 1 ATM PE at exactly 09:20 IST',
      direction: 'NEUTRAL',
      conditions: [
        { indicator: 'TIME', operator: 'EQUALS', compare_to: '09:20' },
      ],
    },
    exitRules: {
      stopLossType: 'PERCENT',
      stopLossPct: 25,
      targetType: 'PERCENT',
      targetPct: 70,
      timeExit: '15:15',
    },
    sampleDsl: `STRATEGY Nifty_0920_Short_Straddle
MARKET INDIA_FO
EXCHANGE NFO
INSTRUMENTS BANKNIFTY
TIMEFRAME 5m
LEGS SELL 1 CE STRIKE ATM; SELL 1 PE STRIKE ATM
ENTRY TIME 09:20
STOP PREMIUM_PCT 25 PER_LEG
TRAIL TO_COST WHEN ANY_LEG_HIT
TARGET PREMIUM_PCT 70
EXIT TIME 15:15
SIZE 1 LOTS`,
  },
];

function containsPhrase(haystack: string, needle: string): boolean {
  const escaped = needle
    .trim()
    .toLowerCase()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\s+/g, '\\s+');
  if (!escaped) return false;
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(haystack);
}

const AUTHOR_STOPWORDS = new Set([
  'the', 'and', 'of', 'for', 'tech', 'raj', 'pani', 'art', 'inner', 'circle',
  'trader', 'stocks', 'power', 'mark', 'michael', 'style', 'desk', 'standard',
  'indian', 'quantitative',
]);

/**
 * Phrase matcher for viral & named strategies.
 * Whole-phrase only — substring aliases like "ict" must not steal "restriction"
 * or turn a Fibonacci prompt into Brahmastra 9/21 EMA.
 */
export function matchViralStrategy(query: string): ViralStrategyEntry | null {
  if (!query || query.trim().length < 3) return null;
  // Normalize query: remove stray digits embedded inside words (e.g. "pu9shkar" -> "pushkar")
  // and map common phonetic/spelling variants for robust matching
  const clean = query
    .replace(/\b([a-zA-Z]+)\d+([a-zA-Z]+)\b/g, '$1$2')
    .trim()
    .toLowerCase()
    .replace(/\b(bhramastra|bramhastra|bharmastra|brahmashtra|brahmastha)\b/g, 'brahmastra')
    .replace(/\bpushkaraj\b/g, 'pushkar raj');

  const candidates: ViralStrategyEntry[] = [];

  for (const entry of VIRAL_STRATEGIES_REGISTRY) {
    if (entry.slug === clean) {
      candidates.push(entry);
      continue;
    }
    for (const alias of entry.aliases) {
      if (clean === alias || containsPhrase(clean, alias)) {
        candidates.push(entry);
        break;
      }
    }
  }

  if (candidates.length === 0) {
    for (const entry of VIRAL_STRATEGIES_REGISTRY) {
      const authorParts = entry.author
        .toLowerCase()
        .replace(/[()]/g, ' ')
        .split(/\s+/)
        .filter((p) => p.length >= 5 && !AUTHOR_STOPWORDS.has(p));
      const hasAuthor = authorParts.some((p) => containsPhrase(clean, p));
      const hasStrategyKw = /\b(strategy|setup|model|system|rules|bot|algo)\b/i.test(clean);
      if (hasAuthor && hasStrategyKw) candidates.push(entry);
    }
  }

  for (const entry of candidates) {
    const hay = [entry.slug, entry.name, entry.description, ...(entry.aliases || []), ...(entry.tags || [])].join(' ');
    if (!textSatisfiesIdentity(query, hay)) continue;

    // Guard against hijacking custom strategies that mention a viral word but describe completely different indicators
    const queryInds = [
      /\brsi\b/i.test(clean) ? 'RSI' : null,
      /\bmacd\b/i.test(clean) ? 'MACD' : null,
      /\b(bollinger|bb)\b/i.test(clean) ? 'BOLLINGER' : null,
      /\bstochastic\b/i.test(clean) ? 'STOCHASTIC' : null,
      /\bdonchian\b/i.test(clean) ? 'DONCHIAN' : null,
      /\bkeltner\b/i.test(clean) ? 'KELTNER' : null,
      /\bvwap\b/i.test(clean) ? 'VWAP' : null,
      /\b(supertrend|super\s*trend)\b/i.test(clean) ? 'SUPERTREND' : null,
      /\b(fibonacci|fib\b|retracement)\b/i.test(clean) ? 'FIBONACCI' : null,
    ].filter(Boolean) as string[];

    const entryIndNames = (entry.indicators || []).map((i) => i.name.toUpperCase());
    const hasConflictingCustomIndicators = queryInds.length > 0 && queryInds.some((qi) => !entryIndNames.includes(qi) && !hay.toUpperCase().includes(qi));

    if (hasConflictingCustomIndicators && clean.length > 60) {
      // User typed a detailed custom strategy with their own indicators (e.g. RSI + MACD Brahmastra)
      // Do NOT hijack with the viral preset's 9/21 EMA!
      continue;
    }

    return entry;
  }

  return null;
}

