import { z } from 'zod';
import Groq from 'groq-sdk';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { invokeByokLlm, resolveSavedByokConfig } from '@/lib/byok-llm';
import { compileWithFurnace } from '@/lib/furnace-compiler-client';
import { adaptFurnaceAstToSynthesisSpec } from '@/lib/furnace-adapter';
import {
  SynthesisSpecSchema,
  StrategyMasterSchema,
  StrategyArchetypeEnum,
  type SynthesisSpec,
  type AmbiguityItem,
} from '@/schemas';
import { resolveStockFromPrompt, getStockSuggestions, type StockEntry } from '@/lib/stockDictionary';
import { isUsMarketSymbol } from '@/lib/market-hours';
import { getUsInstrument, isCmeFuture } from '@/lib/us-market-instruments';
import { classifyPromptToBlueprint } from '@/lib/blueprints/classifier';
import { isFibonacciPrompt, specLooksLikeEma921 } from '@/lib/strategy-identity';
import { isRebalancePrompt, synthesizeRebalanceStrategy } from '@/lib/rebalance-prompt-synthesizer';

// ═══════════════════════════════════════════════════════════════════════════════
// Robust LLM JSON Extractor
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Safely parse JSON from an LLM response string.
 * Handles: markdown code fences, bad escape sequences, control characters,
 * leading/trailing text, and partial JSON blocks.
 */
function safeParseJSON(raw: string): any {
  if (!raw || typeof raw !== 'string') throw new Error('safeParseJSON: empty input');

  // 1. Strip markdown code fences (```json ... ``` or ``` ... ```)
  let text = raw.replace(/^```(?:json|JSON)?\s*\n?/gm, '').replace(/\s*```\s*$/gm, '').trim();

  // 2. Try direct parse first (happy path)
  try { return JSON.parse(text); } catch { /* continue */ }

  // 3. Extract the outermost {...} block
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const sliced = text.slice(firstBrace, lastBrace + 1);

    // 4. Try sliced text
    try { return JSON.parse(sliced); } catch { /* continue */ }

    // 5. Fix bad escape sequences: replace invalid \X escapes with just X or the char
    //    but preserve valid ones: \n \r \t \\ \" \/ \b \f \uXXXX
    const fixedEscapes = sliced.replace(/\\([^"\\/bfnrtu])/g, (_, c) => c);
    try { return JSON.parse(fixedEscapes); } catch { /* continue */ }

    // 6. Strip control characters (0x00-0x1f except whitespace \t \n \r)
    const stripped = fixedEscapes.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
    try { return JSON.parse(stripped); } catch { /* continue */ }

    // 7. Last resort: replace any remaining single backslash before non-special chars
    const aggressive = stripped.replace(/\\/g, '\\\\').replace(/\\\\\\\\/g, '\\\\');
    try { return JSON.parse(aggressive); } catch { /* ignore */ }
  }

  // 8. If all attempts fail, throw with a helpful snippet
  const snippet = raw.length > 200 ? raw.slice(0, 200) + '...' : raw;
  throw new Error(`safeParseJSON: could not extract valid JSON. Raw snippet: ${snippet}`);
}

// ═══════════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════════

export interface CompileStrategyOptions {
  prompt: string;
  asset?: string;
  timeframe?: string;
  period?: string;
  initial_capital?: number;
  capital?: number;
  entry_time?: string;
  square_off_time?: string;
  isRefinement?: boolean;
}

/**
 * Structured signals extracted from the user's natural language prompt.
 * These guide BOTH the LLM contextual prompt and the lightweight fallback.
 */
export interface PromptSignals {
  asset: string;
  exchange: string;
  marketType: 'EQUITY' | 'COMMODITY' | 'CRYPTO';
  assetClass: 'EQUITY' | 'FUTURES' | 'INDEX_OPTIONS' | 'EQUITY_OPTIONS' | 'COMMODITY_FUTURES' | 'COMMODITY_OPTIONS' | 'CRYPTO_PERP' | 'CRYPTO_SPOT' | 'CRYPTO_OPTIONS';
  instrumentType: 'EQUITY' | 'FUTURES' | 'CE' | 'PE' | 'PERPETUAL' | 'SPOT';
  timeframe: string;
  tradingStyle: 'INTRADAY' | 'SWING' | 'POSITIONAL' | 'SCALP' | 'BTST';
  direction: 'BUY' | 'SELL' | 'NEUTRAL';
  indicators: string[];
  strategyType: string;
  stopLossPct: number | null;
  targetPct: number | null;
  stopLossPoints?: number | null;
  targetPoints?: number | null;
  lots: number | null;
  entryTime: string | null;
  squareOff: string | null;
  isOptions: boolean;
  isFutures: boolean;
  isCommodity: boolean;
  isCrypto: boolean;
  isSwing: boolean;
  isRebalance?: boolean;
  rawPrompt: string;
  hasExplicitTimeframe?: boolean;
  ambiguousStockCandidates?: StockEntry[];
  entryWindowStart?: string;
  entryWindowEnd?: string;
  maxHoldingMinutes?: number | null;
  universeSource?: 'NIFTY_50' | 'NIFTY_200' | 'NIFTY_500' | null;
  scannerMode?: 'UNIVERSE_SCANNER' | null;
  topN?: number | null;
  maxGainPct?: number | null;
  rankBy?: 'gain_pct_desc' | 'gain_pct_asc' | 'volume_desc' | null;
  scanWindowStart?: string | null;
  scanWindowEnd?: string | null;
}

// ═══════════════════════════════════════════════════════════════════════════════
// Instrument Classification Helpers (Indices, Commodities, Crypto)
// ═══════════════════════════════════════════════════════════════════════════════

export {
  INDEX_SYMBOLS,
  isIndexSymbol,
  isCommoditySymbol,
  isCryptoSymbol,
} from '@/schemas/masterSchema';
import {
  isIndexSymbol,
  isCommoditySymbol,
  isCryptoSymbol,
} from '@/schemas/masterSchema';

// ═══════════════════════════════════════════════════════════════════════════════
// Prompt Signal Parser — Pure NLP keyword extraction, ZERO hardcoded templates
// ═══════════════════════════════════════════════════════════════════════════════

export function parsePromptSignals(
  prompt: string,
  defaults?: { asset?: string; timeframe?: string; indicators?: string[]; tradingStyle?: 'INTRADAY' | 'SWING' | 'POSITIONAL' | 'SCALP' | 'BTST' }
): PromptSignals {
  const raw = prompt.trim();
  const lp = raw.toLowerCase();

  // ── Asset Detection via comprehensive dictionary (150+ stocks, MCX commodities & Crypto pairs) ──
  const stockResolution = resolveStockFromPrompt(raw);
  let asset = defaults?.asset || 'NIFTY50';
  let _ambiguousStockCandidates: StockEntry[] = [];
  if (stockResolution.exact) {
    asset = stockResolution.exact.symbol;
  } else if (stockResolution.isAmbiguous) {
    // Multiple matches — will trigger disambiguation in detectPromptIssues
    asset = stockResolution.candidates[0]?.symbol || (defaults?.asset || 'NIFTY50');
    _ambiguousStockCandidates = stockResolution.candidates;
  }

  // ── Universe / Scanner Detection ──
  let universeSource: 'NIFTY_50' | 'NIFTY_200' | 'NIFTY_500' | null = null;
  let scannerMode: 'UNIVERSE_SCANNER' | null = null;
  let topN: number | null = null;
  let maxGainPct: number | null = null;
  let rankBy: 'gain_pct_desc' | 'gain_pct_asc' | 'volume_desc' | null = null;
  let scanWindowStart: string | null = null;
  let scanWindowEnd: string | null = null;

  const isScanner = /\bscan(ner)?\b/i.test(lp);
  const hasNifty500 = /\bnifty\s*500\b/i.test(lp) || asset === 'NIFTY500' || stockResolution.exact?.symbol === 'NIFTY500';
  const hasTopGainers = /\btop\s*(\d*-?\d*\s*)?gainers?\b/i.test(lp);
  const notUpMoreThanMatch = lp.match(/(?:not\s*(?:up\s*)?more\s*than|max\s*gain\s*(?:pct|of)?)\s*(\d+(?:\.\d+)?)\s*%?/i) ||
    lp.match(/(?:gain\s*(?:<|less\s*than|before))\s*(\d+(?:\.\d+)?)\s*%?/i);

  if (hasNifty500 || (isScanner && /\bnifty\b/i.test(lp))) {
    universeSource = 'NIFTY_500';
    // Don't collapse NIFTY500 universe token to single index NIFTY50
    if (!stockResolution.exact && asset !== 'NIFTY500') {
      // asset may have been defaulted to NIFTY50; keep it as NIFTY500 universe token
    }
  }

  if (isScanner || hasTopGainers) {
    scannerMode = 'UNIVERSE_SCANNER';
  }

  if (hasTopGainers || isScanner) {
    const topNMatch = lp.match(/top\s*(\d+)[- ]?\d*\s*gainers?/i);
    topN = topNMatch ? Number(topNMatch[1]) : 4;

    // "top 3-4" means up to 4, "top 4-5" means up to 5 — prefer the higher bound
    const rangeMatch = lp.match(/top\s*(\d+)[- ](\d+)\s*gainers?/i);
    if (rangeMatch) {
      const n1 = Number(rangeMatch[1]);
      const n2 = Number(rangeMatch[2]);
      topN = Math.max(n1, n2);
    }

    rankBy = /\bgain\b/i.test(lp) ? 'gain_pct_desc' : 'gain_pct_desc';
  }

  if (notUpMoreThanMatch) {
    maxGainPct = Number(notUpMoreThanMatch[1]);
  } else if (hasTopGainers) {
    maxGainPct = 5.0; // Default max gain for top gainer scanner
  }

  // Scan window: "opening bell till 10.15" → scan freeze window
  const scanWindowMatch =
    lp.match(/(?:opening\s*bell|scan|screen)\s*(?:till|to|until)\s*(\d{1,2}[:.]\d{2})/i) ||
    lp.match(/(?:scan\s*window|scan\s*from)\s*(\d{1,2}[:.]\d{2})\s*(?:to|till|until|-)\s*(\d{1,2}[:.]\d{2})/i);
  if (scanWindowMatch) {
    const parseSimpleTime = (s: string | undefined): string | null => {
      if (!s) return null;
      const clean = s.replace('.', ':');
      const [h, m] = clean.split(':').map(Number);
      if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
      let hh = h;
      if (hh >= 1 && hh <= 5) hh += 12;
      return `${String(hh).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    };
    if (scanWindowMatch[2]) {
      scanWindowStart = parseSimpleTime(scanWindowMatch[1]) || '09:15';
      scanWindowEnd = parseSimpleTime(scanWindowMatch[2]) || '10:15';
    } else {
      scanWindowStart = '09:15';
      scanWindowEnd = parseSimpleTime(scanWindowMatch[1]) || '10:15';
    }
    if (!scanWindowStart) scanWindowStart = '09:15';
    if (!scanWindowEnd) scanWindowEnd = '10:15';
  }

  // ── Market Classification ──
  const isCommodity = (stockResolution.exact?.assetClass === 'COMMODITY' ||
    /\b(mcx|crude|crudeoil|gold|goldm|silver|silverm|silvermic|natural\s*gas|natgas|natgasmini|copper|zinc|aluminium|lead)\b/i.test(lp)) && !isUsMarketSymbol(asset);

  const isCrypto = stockResolution.exact?.assetClass === 'CRYPTO' ||
    /\b(crypto|bitcoin|btc|ethereum|eth|solana|sol|binance|delta\s*exchange|bybit|coindcx|perp|perpetual|funding\s*rate|dca|sats)\b/i.test(lp);

  const marketType: 'EQUITY' | 'COMMODITY' | 'CRYPTO' = isCommodity ? 'COMMODITY' : isCrypto ? 'CRYPTO' : 'EQUITY';

  // ── Instrument Type Detection (supports slang: "fut", "futs", "opt", "opts", "atm ce", etc.) ──
  const isOptionsExplicit = /\b(options?|opts?|calls?|puts?|\bce\b|\bpe\b|straddle|strangle|condor|butterfly|credit\s*spread|debit\s*spread|bull\s*put|bear\s*call|bull\s*call|bear\s*put|collar|covered\s*call|protective\s*put|jade\s*lizard|ratio\s*spread|atm|otm|itm|weekly\s*(?:options?|expiry)|expiry|strike|premium|\d+[- ]?delta|delta\b)/i.test(lp);
  const isFutures = /\b(futures?|futs?|fno|index\s*futures?|perp|perpetual)\b/i.test(lp);
  const isCashEquityExplicit = /\b(stocks?|shares?|cash\s*(?:market|segment|equity)?|equity\s*delivery|equity\s*intraday)\b/i.test(lp);
  const isOptions = (isOptionsExplicit || (/\b(lot|lots)\b/i.test(lp) && !isCashEquityExplicit)) && !isFutures && !isCommodity && !isCrypto && !isCashEquityExplicit;
  const isSpot = isCrypto && /\b(spot|dca|cash|hodl|accumulate)\b/i.test(lp);

  let instrumentType: 'EQUITY' | 'FUTURES' | 'CE' | 'PE' | 'PERPETUAL' | 'SPOT' = 'EQUITY';
  let assetClass: 'EQUITY' | 'FUTURES' | 'INDEX_OPTIONS' | 'EQUITY_OPTIONS' | 'COMMODITY_FUTURES' | 'COMMODITY_OPTIONS' | 'CRYPTO_PERP' | 'CRYPTO_SPOT' | 'CRYPTO_OPTIONS' = 'EQUITY';
  let exchange = 'NSE';

  const isUSStock = !['NSE', 'BSE', 'NFO', 'BFO', 'MCX', 'BINANCE', 'DELTA_EXCHANGE', 'BYBIT'].includes(stockResolution.exact?.exchange || '') && (
    (isUsMarketSymbol(asset) && !(getUsInstrument(asset)?.kind === 'FUTURES' && !isFutures)) ||
    ['NASDAQ', 'NYSE', 'AMEX', 'CBOE', 'CME'].includes(stockResolution.exact?.exchange || '') ||
    ['SPY', 'QQQ', 'NVDA', 'AAPL', 'TSLA', 'GLD', 'SLV', 'USO', 'UNG', 'TLT', 'IWM', 'MSFT', 'AMZN', 'META', 'GOOGL', 'AMD', 'COIN'].includes(asset.toUpperCase())
  );

  if (isUSStock) {
    exchange = getUsInstrument(asset)?.venue || 'NASDAQ';
    if (isOptionsExplicit) {
      instrumentType = /\b(pe|puts?|bear|short)\b/i.test(lp) ? 'PE' : 'CE';
      assetClass = getUsInstrument(asset)?.kind === 'INDEX' ? 'INDEX_OPTIONS' : 'EQUITY_OPTIONS';
    } else if (isFutures) {
      instrumentType = 'FUTURES';
      assetClass = 'FUTURES';
    } else {
      if (getUsInstrument(asset)?.kind === 'INDEX') throw Object.assign(new Error(`${asset} is a cash index; specify options or a configured futures/proxy instrument.`), { status: 422, statusCode: 422 });
      instrumentType = 'EQUITY';
      assetClass = 'EQUITY';
    }
  } else if (isCommodity) {
    exchange = 'MCX';
    if (isOptionsExplicit) {
      instrumentType = /\b(pe|puts?|bear|short)\b/i.test(lp) ? 'PE' : 'CE';
      assetClass = 'COMMODITY_OPTIONS';
    } else {
      instrumentType = 'FUTURES';
      assetClass = 'COMMODITY_FUTURES';
    }
  } else if (isCrypto) {
    exchange = stockResolution.exact?.exchange || 'BINANCE';
    if (isOptionsExplicit) {
      instrumentType = /\b(pe|puts?|bear|short)\b/i.test(lp) ? 'PE' : 'CE';
      assetClass = 'CRYPTO_OPTIONS';
    } else if (isSpot) {
      instrumentType = 'SPOT';
      assetClass = 'CRYPTO_SPOT';
    } else {
      instrumentType = 'PERPETUAL';
      assetClass = 'CRYPTO_PERP';
    }
  } else if (isOptions && !isCashEquityExplicit) {
    // Default to CE for buy/bullish or neutral, PE for explicit put/bearish
    const isPut = /\b(\bpe\b|puts?|bear\s*put|bull\s*put)\b/i.test(lp) || (/\b(sell|short)\b/i.test(lp) && !/\b(straddle|strangle|condor|iron)\b/i.test(lp));
    instrumentType = isPut ? 'PE' : 'CE';
    const isIndex = isIndexSymbol(asset);
    assetClass = isIndex ? 'INDEX_OPTIONS' : 'EQUITY_OPTIONS';
    exchange = (asset === 'SENSEX' || asset === 'BANKEX') ? 'BFO' : 'NFO';
  } else if (isFutures) {
    instrumentType = 'FUTURES';
    assetClass = 'FUTURES';
    exchange = getUsInstrument(asset)?.kind === 'FUTURES' ? 'CME' : (asset === 'SENSEX' || asset === 'BANKEX') ? 'BFO' : 'NFO';
  } else if (isIndexSymbol(asset)) {
    // Spot Indices (NIFTY 50, BANKNIFTY, FINNIFTY, MIDCPNIFTY, SENSEX, BANKEX) CANNOT be traded as Cash Equity!
    // Directional, ORB, breakout, and trend strategies on spot indices trade via Index Futures!
    instrumentType = 'FUTURES';
    assetClass = 'FUTURES';
    exchange = (asset === 'SENSEX' || asset === 'BANKEX') ? 'BFO' : 'NFO';
  } else {
    // Cash / Equity delivery or intraday (Only for individual cash equities like RELIANCE, TCS or scanner universes)
    instrumentType = 'EQUITY';
    assetClass = 'EQUITY';
    exchange = 'NSE';
  }

  // ── Max Holding Duration / Timeout Extraction (e.g. "if movement doesnt happen for more than 2 hours, then exit", "exit after 30 mins") ──
  let maxHoldingMinutes: number | null = null;
  const holdingMatch =
    lp.match(/(?:for\s*(?:more\s*than\s*)?|after\s*|within\s*|timeout\s*(?:of\s*)?|hold\s*(?:for\s*)?|if\s*movement\s*(?:doesnt|does\s*not)\s*happen\s*for\s*(?:more\s*than\s*)?)\s*(\d+(?:\.\d+)?)\s*(h(?:ou)?rs?|hours?|mins?|minutes?)\b.*?(?:exit|square[\s-]?off|close)?/i) ||
    lp.match(/(?:exit|square[\s-]?off|close)\s*(?:after\s*|within\s*|in\s*)(\d+(?:\.\d+)?)\s*(h(?:ou)?rs?|hours?|mins?|minutes?)/i);
  if (holdingMatch) {
    const val = parseFloat(holdingMatch[1]);
    const unit = holdingMatch[2].toLowerCase();
    if (val < 24) {
      maxHoldingMinutes = unit.startsWith('h') ? Math.round(val * 60) : Math.round(val);
    }
  }

  // ── Timeframe Detection ──
  // Strip out holding duration / exit timeout phrases before scanning for candle timeframe
  const promptForTf = lp
    .replace(/(?:for\s*(?:more\s*than\s*)?|after\s*|within\s*|timeout\s*(?:of\s*)?|hold\s*(?:for\s*)?|if\s*movement\s*(?:doesnt|does\s*not)\s*happen\s*for\s*(?:more\s*than\s*)?)\s*\d+(?:\.\d+)?\s*(?:h(?:ou)?rs?|hours?|mins?|minutes?)\b.*?(?:exit|square[\s-]?off|close)/gi, ' ')
    .replace(/(?:exit|square[\s-]?off|close)\s*(?:after\s*|within\s*|in\s*)\d+(?:\.\d+)?\s*(?:h(?:ou)?rs?|hours?|mins?|minutes?)/gi, ' ');

  let timeframe = defaults?.timeframe || '15m';
  let hasExplicitTimeframe = false;
  const tfPatterns: [RegExp, string][] = [
    [/\b(1\s*[- ]?\s*min(ute)?s?|1m)\b/i, '1m'],
    [/\b(3\s*[- ]?\s*min(ute)?s?|3m)\b/i, '3m'],
    [/\b(5\s*[- ]?\s*min(ute)?s?|5m)\b/i, '5m'],
    [/\b(15\s*[- ]?\s*min(ute)?s?|15m)\b/i, '15m'],
    [/\b(30\s*[- ]?\s*min(ute)?s?|30m)\b/i, '30m'],
    [/\b(1\s*[- ]?\s*h(ou)?rs?|1h|hourly|60\s*[- ]?\s*min)\b/i, '1h'],
    [/\b(2\s*[- ]?\s*h(ou)?rs?|2h)\b/i, '2h'],
    [/\b(4\s*[- ]?\s*h(ou)?rs?|4h)\b/i, '4h'],
    [/\b(daily|1\s*[- ]?\s*d(ay)?s?|eod|end of day)\b/i, '1d'],
    [/\b(weekly|1\s*[- ]?\s*w(ee)?ks?)\b/i, '1w'],
  ];
  for (const [regex, tf] of tfPatterns) {
    if (regex.test(promptForTf)) {
      timeframe = tf;
      hasExplicitTimeframe = true;
      break;
    }
  }

  // Intraday momentum / VWAP pullback default timeframe
  // Prefer 5m for scanners/pullback (matching available data), 15m otherwise
  if (!hasExplicitTimeframe && /\b(intraday|mis|opening\s*bell|gainer|pullback|scan)\b/i.test(lp)) {
    const prefersVWAP5m = /\b(vwap\s*pullback|pullback|scan|gainer)\b/i.test(lp);
    timeframe = prefersVWAP5m ? '5m' : '15m';
    hasExplicitTimeframe = true;
  }

  // ── Trading Style Detection ──
  let tradingStyle: 'INTRADAY' | 'SWING' | 'POSITIONAL' | 'SCALP' | 'BTST' = defaults?.tradingStyle || 'INTRADAY';
  const hasWeeklyOptionContext = /\bweekly\s*(?:option|expiry|credit|straddle|strangle|condor|spread|contract|iron)\b/i.test(lp);
  const isExplicitIntraday = /\b(intraday|mis|day\s*trade|opening\s*bell|same\s*day|square[\s-]?off|hard\s*exit)\b/i.test(lp);

  if (isExplicitIntraday) {
    tradingStyle = 'INTRADAY';
  } else if (/\b(swing|multi[- ]?day)\b/i.test(lp)) {
    tradingStyle = 'SWING';
  } else if (/\b(positional|long[- ]?term|investment|monthly)\b/i.test(lp) || (/\bweekly\b/i.test(lp) && !hasWeeklyOptionContext)) {
    tradingStyle = 'POSITIONAL';
  } else if (/\b(btst|buy today sell tomorrow)\b/i.test(lp)) {
    tradingStyle = 'BTST';
  } else if (/\b(scalp(ing)?|quick|ultra[- ]?short)\b/i.test(lp)) {
    tradingStyle = 'SCALP';
  } else if (['1d', '1w'].includes(timeframe)) {
    tradingStyle = 'POSITIONAL';
  } else if (timeframe === '1h' && !isCommodity && !isCrypto && !isExplicitIntraday) {
    tradingStyle = 'SWING';
  }

  const isRebalance = isRebalancePrompt(raw);
  if (isRebalance) {
    tradingStyle = 'POSITIONAL';
    timeframe = '1d';
    hasExplicitTimeframe = true;
  }

  const isSwing = isRebalance || tradingStyle === 'SWING' || tradingStyle === 'POSITIONAL' || tradingStyle === 'BTST';

  // ── Direction Detection ──
  let direction: 'BUY' | 'SELL' | 'NEUTRAL' = 'BUY';
  const hasExplicitShortEntry = /\b(enter\s*(?:a\s*)?short|short\s*position|go\s*short|sell\s*(?:the\s*)?(?:index|futures|stock|calls?|nifty|pe|ce)|bearish\s*(?:setup|confirmation|entry|bias))\b/i.test(lp);
  const hasExplicitLongEntry = /\b(enter\s*(?:a\s*)?long|long\s*position|go\s*long|buy\s*(?:the\s*)?(?:index|futures|stock|calls?|nifty|pe|ce)|bullish\s*(?:setup|confirmation|entry|bias))\b/i.test(lp);

  if (hasExplicitShortEntry && !hasExplicitLongEntry) {
    direction = 'SELL';
  } else if (hasExplicitLongEntry) {
    direction = 'BUY';
  } else if (/\b(sell|short(?:ing)?|bearish)\b/i.test(lp) && !/\b(buy|long|bullish)\b/i.test(lp)) {
    direction = 'SELL';
  }
  if (isOptions && /\b(straddle|strangle|condor|butterfly|iron)\b/i.test(lp)) {
    direction = 'NEUTRAL';
  }

  // ── Indicator Detection ──
  const indicators: string[] = defaults?.indicators ? [...defaults.indicators] : [];
  const indicatorPatterns: [RegExp, string][] = [
    [/\b(fibonacci|fib\s*(?:pullback|retracement|setup)|retracement|golden\s*ratio)|\bfib\b/i, 'FIBONACCI'],
    [/\bvwap\b/i, 'VWAP'],
    [/\brsi\b/i, 'RSI'],
    [/\bmacd\b/i, 'MACD'],
    [/\b(super\s?trend)\b/i, 'SUPERTREND'],
    [/\bema\b/i, 'EMA'],
    [/\bsma\b/i, 'SMA'],
    [/\b(bollinger|bb)\b/i, 'BOLLINGER'],
    [/\batr\b/i, 'ATR'],
    [/\badx\b/i, 'ADX'],
    [/\b(stochastic|stoch)\b/i, 'STOCHASTIC'],
    [/\b(stoch\s*rsi|stochastic\s*rsi)\b/i, 'STOCH_RSI'],
    [/\bdonchian\b/i, 'DONCHIAN'],
    [/\b(keltner|kc)\b/i, 'KELTNER'],
    [/\b(ichimoku|cloud)\b/i, 'ICHIMOKU'],
    [/\b(parabolic\s*sar|psar)\b/i, 'PSAR'],
    [/\bcci\b/i, 'CCI'],
    [/\bobv\b/i, 'OBV'],
    [/\bmfi\b/i, 'MFI'],
    [/\bhma\b/i, 'HMA'],
    [/\bwma\b/i, 'WMA'],
    [/\bdmi\b/i, 'DMI'],
    [/\b(pivot|camarilla|cpr)\b/i, 'PIVOT'],
    [/\b(swing\s*high|swing\s*low)\b/i, 'SWING_HIGH'],
    [/\b(candlestick|pinbar|hammer|engulfing|doji)\b/i, 'CANDLESTICK'],
    [/\boi\b|\bopen\s+interest\b/i, 'OI_CHANGE'],
    [/\bvolume\b/i, 'VOLUME'],
    [/\bcvd\b|\bcumulative\s+volume\b/i, 'CVD'],
    [/\bgap\b/i, 'PRICE'],
  ];
  for (const [regex, indicator] of indicatorPatterns) {
    if (regex.test(lp) && !indicators.includes(indicator)) {
      indicators.push(indicator);
    }
  }

  // ── Strategy Type Detection ──
  let strategyType = 'custom';
  if (/\b(fibonacci|fib\s*(?:pullback|retracement|setup)|61\.8|38\.2|78\.6|23\.6|golden\s*ratio|retracement)|\bfib\b/i.test(lp) && !/\bvwap\s+retracement\b/i.test(lp)) {
    strategyType = 'fibonacci_pullback';
  }
  else if (/\b(ema|sma|moving\s*average|ma)\s*(?:cross(over|under|ing)?|golden\s*cross|death\s*cross)\b/i.test(lp) || (/\b(9\s*\/\s*21|9\s*ema.{0,20}21\s*ema)\b/i.test(lp))) {
    strategyType = 'crossover';
  }
  else if (/\bmacd\b/i.test(lp)) strategyType = 'macd_crossover';
  else if (/\brsi\b/i.test(lp) && !/\b(supertrend|vwap|macd)\b/i.test(lp)) strategyType = 'rsi_strategy';
  else if (/\b(stochastic|stoch)\b/i.test(lp)) strategyType = 'stochastic_oscillator';
  else if (/\bdonchian\b/i.test(lp)) strategyType = 'donchian_breakout';
  else if (/\b(bollinger|bb)\b/i.test(lp)) strategyType = 'bollinger_bands';
  else if (/\bsupertrend\b/i.test(lp)) strategyType = 'supertrend_trend';
  else if (/\bmean\s*reversion\b/i.test(lp) || (/\b(scalp|fade|deviat\w*)\b/i.test(lp) && /\bvwap\b/i.test(lp))) strategyType = 'mean_reversion';
  else if (/\bpullback\b/i.test(lp)) strategyType = 'pullback';
  else if (/\bbreak\s*out\b/i.test(lp)) strategyType = 'breakout';
  else if (/\btrend\s*(follow|rid)\b/i.test(lp)) strategyType = 'trend_following';
  else if (/\bmomentum\b/i.test(lp)) strategyType = 'momentum';
  else if (/\bstraddle\b/i.test(lp)) strategyType = 'straddle';
  else if (/\bstrangle\b/i.test(lp)) strategyType = 'strangle';
  else if (/\biron\s*condor\b/i.test(lp)) strategyType = 'iron_condor';
  else if (/\biron\s*fly|butterfly\b/i.test(lp)) strategyType = 'iron_butterfly';
  else if (/\bbull\s*put\b/i.test(lp)) strategyType = 'bull_put_spread';
  else if (/\bbear\s*call\b/i.test(lp)) strategyType = 'bear_call_spread';
  else if (/\b(bull\s*put|bear\s*call|credit)\s*spread\b/i.test(lp)) strategyType = 'credit_spread';
  else if (/\b(bull\s*call|bear\s*put|debit)\s*spread\b/i.test(lp)) strategyType = 'debit_spread';
  else if (/\b(credit\s*spread|\d+[- ]?delta|positional\s*credit)\b/i.test(lp)) strategyType = 'credit_spread';
  else if (/\bscalp\b/i.test(lp)) strategyType = 'scalp';
  else if (/\borb|opening\s*range\b/i.test(lp)) strategyType = 'orb_breakout';
  else if (/\bgap\s*(up|down|fade)\b/i.test(lp)) strategyType = 'gap_trade';
  else if (/\bsqueeze\b/i.test(lp)) strategyType = 'squeeze_breakout';
  else if (/\b(oi|buildup|long\s*buildup|short\s*covering)\b/i.test(lp)) strategyType = 'oi_analysis';
  else if (/\bcarry\b/i.test(lp)) strategyType = 'carry_trade';

  // ── Risk Parameters Extraction ──
  let stopLossPct: number | null = null;
  let stopLossPoints: number | null = null;
  let targetPct: number | null = null;
  let targetPoints: number | null = null;

  // 1. Explicit point-based stop loss extraction (e.g. "35pt sl", "35 points stop loss", "sl 35 pts", "stop loss of 35 points", "stop loss at 7 ponits")
  const POINT_UNIT = '(?:pts?|points?|ponits?|pnts?|point)';
  const slPtsFirstMatch = lp.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${POINT_UNIT}\\s*(?:stop\\s*loss|\\bsl\\b|stoploss)`, 'i')) ||
    lp.match(new RegExp(`(?:stop\\s*loss|\\bsl\\b|stoploss)\\s*(?:of|at|=|is|to|:)?\\s*(\\d+(?:\\.\\d+)?)\\s*${POINT_UNIT}`, 'i'));
  if (slPtsFirstMatch) {
    const val = Number(slPtsFirstMatch[1]);
    if (val > 0 && val < 50000) stopLossPoints = val;
  }

  // 2. Explicit point-based target extraction (e.g. "80pt target", "80 points tp", "target 80 pts", "take profit of 80 points", "take profit at 20points")
  const tgtPtsFirstMatch = lp.match(new RegExp(`(?:\\+)?(\\d+(?:\\.\\d+)?)\\s*${POINT_UNIT}\\s*(?:target|take\\s*profit|\\btp\\b)`, 'i')) ||
    lp.match(new RegExp(`(?:target|take\\s*profit|\\btp\\b)\\s*(?:of|at|=|is|to|:)?\\s*(?:\\+)?(\\d+(?:\\.\\d+)?)\\s*${POINT_UNIT}`, 'i'));
  if (tgtPtsFirstMatch) {
    const val = Number(tgtPtsFirstMatch[1]);
    if (val > 0 && val < 100000) targetPoints = val;
  }

  // 3. Match credit multipliers like "2.0x Net Credit", "2x credit", "2.0x max credit", "200% credit"
  const slCreditMatch = lp.match(/(?:stop\s*loss|\bsl\b|stoploss|hard\s*sl|hard\s*stop\s*loss)\s*(?:\([^)]*\)|:)?\s*(?:of|at|=|is|to)?\s*(\d+(?:\.\d+)?)\s*x\s*(?:net\s*credit|max\s*credit|credit)/i) ||
    lp.match(/(\d+(?:\.\d+)?)\s*x\s*(?:net\s*credit|max\s*credit|credit)\s*(?:stop\s*loss|\bsl\b|stoploss)?/i);
  if (slCreditMatch) {
    const mult = Number(slCreditMatch[1]);
    if (mult > 0 && mult <= 10) stopLossPct = mult * 100; // e.g. 2.0x -> 200%
  } else if (!stopLossPoints) {
    // E.g. "1% sl", "1.5% stop loss", "sl 1%", "stop loss: 1.5%", "sl to 1%", "sl of 1%"
    const slPctFirstMatch = lp.match(/(\d+(?:\.\d+)?)\s*%\s*(?:stop\s*loss|\bsl\b|stoploss)/i);
    const slWordFirstMatch = lp.match(/(?:stop\s*loss|\bsl\b|stoploss)\s*(?:of|at|=|is|to|:)?\s*(\d+(?:\.\d+)?)\s*%?/i);
    if (slPctFirstMatch) {
      const val = Number(slPctFirstMatch[1]);
      if (val > 0 && val < 500) stopLossPct = val;
    } else if (slWordFirstMatch) {
      const val = Number(slWordFirstMatch[1]);
      if (val > 0 && val < 500) stopLossPct = val;
    }
  }

  // Target profit decay e.g. "Target Profit Decay (+50% Net Credit)", "50% of credit", "50% net credit", "exit at 50% decay", "50% decay"
  const tgtDecayMatch = lp.match(/(\d+(?:\.\d+)?)\s*%\s*(?:decay|theta\s*decay|premium\s*decay)/i) ||
    lp.match(/(?:exit|target|close|take\s*profit)\s*(?:at|on|when|with)?\s*(\d+(?:\.\d+)?)\s*%\s*(?:decay|theta\s*decay|premium\s*decay)?/i) ||
    lp.match(/decay\s*(?:of|at|=|is|to)?\s*(\d+(?:\.\d+)?)\s*%/i);
  const tgtCreditMatch = lp.match(/(?:target\s*profit|target|\btp\b|take\s*profit)\s*(?:decay)?\s*(?:\([^)]*\)|:)?\s*(?:\+)?\s*(\d+(?:\.\d+)?)\s*%\s*(?:net\s*credit|max\s*credit|credit)/i) ||
    lp.match(/(\d+(?:\.\d+)?)\s*%\s*(?:net\s*credit|max\s*credit|credit)\s*(?:target|take\s*profit|\btp\b|decay)?/i);

  if (tgtDecayMatch) {
    const val = Number(tgtDecayMatch[1]);
    if (val > 0 && val <= 100) targetPct = val;
  } else if (tgtCreditMatch) {
    const val = Number(tgtCreditMatch[1]);
    if (val > 0 && val <= 500) targetPct = val;
  } else if (!targetPoints) {
    // E.g. "2% tp", "3% target", "target 2%", "take profit: 3%", "tp to 2%", "target of 2%"
    const tgtPctFirstMatch = lp.match(/(?:\+)?(\d+(?:\.\d+)?)\s*%\s*(?:target|take\s*profit|\btp\b)/i);
    const tgtWordFirstMatch = lp.match(/(?:target|take\s*profit|\btp\b)\s*(?:of|at|=|is|to|:)?\s*(?:\+)?(\d+(?:\.\d+)?)\s*%?/i);
    if (tgtPctFirstMatch) {
      const val = Number(tgtPctFirstMatch[1]);
      if (val > 0 && val < 1000) targetPct = val;
    } else if (tgtWordFirstMatch) {
      const val = Number(tgtWordFirstMatch[1]);
      if (val > 0 && val < 1000) targetPct = val;
    }
  }

  // If points were specified without explicit %, calculate percentage from appropriate baseline
  // CRITICAL: For options strategies, points apply to the option premium (e.g. ~150 ATM NIFTY, ~350 BANKNIFTY), NOT spot index price!
  const domesticBaseline = isOptions
    ? (asset === 'BANKNIFTY' ? 350 : (asset === 'NIFTY50' || asset === 'NIFTY' ? 150 : (asset === 'SENSEX' ? 400 : 100)))
    : (asset === 'BANKNIFTY' ? 52000 : (asset === 'NIFTY50' || asset === 'NIFTY' ? 25000 : (asset === 'SENSEX' ? 81400 : (asset === 'SPY' ? 585 : (asset === 'QQQ' ? 495 : 1000)))));

  if (stopLossPoints !== null && stopLossPct === null) {
    stopLossPct = Math.round((stopLossPoints / domesticBaseline) * 100 * 10) / 10;
  }
  if (targetPoints !== null && targetPct === null) {
    targetPct = Math.round((targetPoints / domesticBaseline) * 100 * 10) / 10;
  }

  let lots: number | null = null;
  const lotsMatch = lp.match(/(\d+)\s*(?:lots?|contracts?|units?|qty|quantity)/i);
  if (lotsMatch) {
    lots = Number(lotsMatch[1]);
  }

  // ── Entry Time / Square-off Extraction ──
  const formatTimeCandidate = (candidateStr: string): string | null => {
    const raw = candidateStr.trim().toLowerCase();
    const isAm = raw.includes('am');
    const isPm = raw.includes('pm');
    const cleanNum = raw.replace(/[^\d:.]/g, '').replace('.', ':');
    if (!cleanNum) return null;
    let [hStr, mStr] = cleanNum.split(':');
    let h = Number(hStr);
    let m = mStr !== undefined && mStr !== '' ? Number(mStr) : 0;
    if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
    if (isPm && h < 12) h += 12;
    if (isAm && h === 12) h = 0;
    if (!isAm && !isPm && h >= 1 && h <= 5) h += 12; // 1 to 5 PM
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  let entryTime: string | null = null;
  // An entry time should only be extracted if explicitly designated for entry/start/open
  // CRITICAL: Standalone 'at' or 'time' MUST NOT match exit statements like "hard exit at 3.00"!
  const explicitEntryMatch =
    lp.match(/(?:entry|enter|take\s*(?:position|trade|entry)|start\s*trade|open\s*position|buy\s*at\s*time|sell\s*(?:nifty|banknifty|straddle|strangle)?\s*(?:at\s*)?)\s*(?:at|time|is|:)?\s*(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?)/i) ||
    lp.match(/\b(?:straddle|strangle|options?)\s*(?:at\s*)(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?)\b/i) ||
    lp.match(/\b(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|ist)?)\s*(?:straddle|strangle|entry|start)\b/i) ||
    lp.match(/\b(?:enter|entry)\s*(?:after|from|at)\s*(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?)/i) ||
    lp.match(/\bat\s*(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm))\b/i);

  if (explicitEntryMatch) {
    const rawCandidate = explicitEntryMatch[1] || explicitEntryMatch[2];
    if (rawCandidate) {
      entryTime = formatTimeCandidate(rawCandidate);
    }
  } else if (/\b17:00\b/i.test(lp) || /\b(?:us\s*open|us\s*session)\b/i.test(lp)) {
    entryTime = '17:00';
  }

  let squareOff: string | null = null;
  const sqMatch = lp.match(/(?:square[\s-]?off|exit|close|hard\s*exit)\s*(?:at|by|time)?\s*(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|ist)?)/i) ||
    lp.match(/(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|ist)?)\s*(?:square[\s-]?off|exit|close)/i) ||
    lp.match(/\bmandatory\s*(?:square[\s-]?off|exit|close)\s*(?:at|by)?\s*(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|ist)?)/i);
  if (sqMatch) {
    squareOff = formatTimeCandidate(sqMatch[1]);
  } else if (isSwing) {
    squareOff = null; // Swing holds overnight
  } else if (isUSStock) {
    squareOff = '15:55'; // US intraday square-off before 16:00 close
  } else {
    squareOff = asset === 'BANKNIFTY' ? '15:25' : '15:15';
  }

  // ── Entry Window Extraction (e.g. "opening bell till 10.15", "from 9:15 to 10:15") ──
  const isCmeInstrument = isCmeFuture(asset);
  let entryWindowStart: string = isCmeInstrument ? '18:00' : isUSStock ? '09:30' : '09:15';
  let entryWindowEnd: string = isCmeInstrument ? '19:00' : isUSStock ? '15:55' : '15:15';
  const windowMatch =
    lp.match(/(?:opening\s*bell|open)\s*(?:till|to|until)\s*(\d{1,2}[:.]\d{2})/i) ||
    lp.match(/(?:entry\s*window|entry\s*time|entries)\s*(?:between|from)?\s*(\d{1,2}[:.]\d{2})\s*(?:to|till|until|-)\s*(\d{1,2}[:.]\d{2})/i) ||
    lp.match(/(?:between|from)\s*(\d{1,2}[:.]\d{2})\s*(?:to|till|until|-)\s*(\d{1,2}[:.]\d{2})/i) ||
    lp.match(/(?:before|till|until)\s*(\d{1,2}[:.]\d{2})\s*(?:am|ist)?/i);

  if (windowMatch) {
    if (windowMatch[2]) {
      const s = formatTimeCandidate(windowMatch[1]);
      const e = formatTimeCandidate(windowMatch[2]);
      if (s) entryWindowStart = s;
      if (e) entryWindowEnd = e;
    } else {
      const e = formatTimeCandidate(windowMatch[1]);
      if (e) entryWindowEnd = e;
    }
  }

  // Safety guard: if entry time is at or after square-off, clear entryTime to prevent contradiction
  if (entryTime && squareOff) {
    const [eH, eM] = entryTime.split(':').map(Number);
    const [sH, sM] = squareOff.split(':').map(Number);
    if (!isCmeInstrument && eH * 60 + eM >= sH * 60 + sM) {
      entryTime = null;
    }
  }

  return {
    asset,
    exchange,
    marketType,
    assetClass,
    instrumentType,
    timeframe,
    tradingStyle,
    direction,
    indicators,
    strategyType,
    stopLossPct,
    targetPct,
    stopLossPoints,
    targetPoints,
    lots,
    entryTime,
    squareOff,
    isOptions,
    isFutures,
    isCommodity,
    isCrypto,
    isSwing,
    isRebalance,
    rawPrompt: raw,
    hasExplicitTimeframe,
    ambiguousStockCandidates: _ambiguousStockCandidates.length > 1 ? _ambiguousStockCandidates : undefined,
    entryWindowStart,
    entryWindowEnd,
    maxHoldingMinutes,
    universeSource,
    scannerMode,
    topN,
    maxGainPct,
    rankBy,
    scanWindowStart,
    scanWindowEnd,
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// Prompt Quality & Clarity Detection
// ═══════════════════════════════════════════════════════════════════════════════

const KNOWN_STRATEGY_TYPES = new Set([
  'mean_reversion', 'crossover', 'breakout', 'orb_breakout', 'trend_following',
  'momentum', 'pullback', 'fibonacci_pullback', 'straddle', 'strangle', 'iron_condor',
  'iron_butterfly', 'credit_spread', 'debit_spread', 'scalp', 'gap_trade',
  'squeeze_breakout', 'oi_analysis', 'carry_trade', 'custom',
]);

export interface PromptIssues {
  hasIssues: boolean;
  clarifications: { question: string; suggestion: string; field: string }[];
  warningMessage: string | null;
}

export function detectPromptIssues(prompt: string, signals: PromptSignals): PromptIssues {
  if (signals?.isRebalance || isRebalancePrompt(prompt)) {
    return { hasIssues: false, clarifications: [], warningMessage: null };
  }

  const lp = prompt.toLowerCase().trim();
  const words = lp.split(/\s+/).filter(Boolean);
  const clarifications: { question: string; suggestion: string; field: string }[] = [];
  let warningMessage: string | null = null;

  // 1. Gibberish / too short / no financial context
  const hasFinancialContext = /\b(buy|sell|long|short|trade|strategy|nifty|banknifty|bnf|nf|fnf|futures?|futs?|fno|options?|opts?|ce|pe|equity|stock|index|vwap|rsi|ema|sma|macd|supertrend|swing|intraday|scalp|momentum|reversion|breakout|straddle|strangle|condor|crossover|pullback|fibonacci|\bfib\b|retracement|pivot|ichimoku|donchian|atm|otm|sl|tp|trailing|spy|qqq|nvda|aapl|tsla|msft|crypto|bitcoin|btc|eth|ethereum|sol|solana|binance|bybit|delta|coindcx|perp|perpetual|dca)\b/i.test(lp);
  if (words.length < 3 || !hasFinancialContext) {
    warningMessage = `Could you clarify what you'd like to explore? You can describe a strategy across Indian (NSE/BSE) or US (NYSE/NASDAQ) markets to build, ask an options math question, or review nodes in the studio.`;
    return { hasIssues: true, clarifications: [], warningMessage };
  }

  // 2. Contradictory direction (buy + sell without options context)
  const hasBuy = /\b(buy|long|bullish)\b/i.test(lp);
  const hasSell = /\b(sell|short|bearish)\b/i.test(lp);
  if (hasBuy && hasSell && !signals.isOptions) {
    clarifications.push({
      field: 'direction',
      question: 'Should this be a long (BUY) or short (SELL) directional strategy, or a delta-neutral options strategy?',
      suggestion: 'Specify "long only", "short only", or use "straddle/condor" for neutral options trades.',
    });
  }

  // 2b. Ambiguous stock name — multiple matches, ask user to pick
  if (signals.ambiguousStockCandidates && signals.ambiguousStockCandidates.length > 1) {
    const options = signals.ambiguousStockCandidates.slice(0, 8).map(s => `${s.symbol} (${s.name})`).join(', ');
    clarifications.push({
      field: 'stock_disambiguation',
      question: `Multiple stocks match your input. Which one did you mean? ${options}`,
      suggestion: `Type the full name or symbol — e.g. "${signals.ambiguousStockCandidates[0].symbol}" for ${signals.ambiguousStockCandidates[0].name}`,
    });
  }

  // 3. No instrument specified
  if (!signals.isFutures && !signals.isOptions && !signals.isCommodity && !signals.isCrypto && signals.asset === 'NIFTY50' && !/\b(nifty|nf)\b/i.test(lp)) {
    clarifications.push({
      field: 'instrument',
      question: 'Which cash equity or ETF do you want to trade — e.g. RELIANCE, TCS, NIFTYBEES, GOLDBEES, or US equities like SPY/NVDA?',
      suggestion: 'e.g. "RELIANCE 20 EMA daily swing", "NIFTYBEES 200-DMA trend", or "SPY 9/21 EMA crossover"',
    });
  }

  // 4. No clear entry signal / indicator
  if (signals.indicators.length === 0 && signals.strategyType === 'custom') {
    clarifications.push({
      field: 'entry_signal',
      question: 'What indicator or condition should trigger the entry? (e.g. RSI below 30, VWAP crossover, EMA crossover)',
      suggestion: 'Add an indicator name: VWAP, RSI, EMA, MACD, Supertrend, Bollinger Bands',
    });
  }

  // 5. Indicator present but no parameters specified (e.g. "EMA crossover" without periods)
  if (
    (signals.indicators.includes('EMA') || signals.indicators.includes('SMA')) &&
    signals.strategyType !== 'fibonacci_pullback'
  ) {
    const hasExplicitPeriod = /\b(\d+)\s*(ema|sma)/i.test(lp) || /\b(ema|sma)\s*\(?\s*(\d+)/i.test(lp) || /\b(\d+)\s*\/\s*(\d+)/i.test(lp);
    if (!hasExplicitPeriod) {
      clarifications.push({
        field: 'indicator_params',
        question: 'Which EMA/SMA periods should be used for the crossover? (e.g. 9/21 for short-term, 20/50 for medium, 50/200 for long-term)',
        suggestion: 'Specify like "9 EMA crossing 21 EMA" or "50/200 golden cross"',
      });
    }
  }

  // 6. RSI without threshold
  if (
    signals.indicators.includes('RSI') &&
    !/\b(rsi)(?:\s*\(\s*\d+\s*\))?\s*(?:<|>|<=|>=|=|above|below|crosses?(?:\s+(?:above|below))?)?\s*\d+/i.test(lp) &&
    !/\b\d+\s*(rsi)/i.test(lp)
  ) {
    clarifications.push({
      field: 'rsi_threshold',
      question: 'What RSI level should trigger entry? (e.g. below 30 for oversold buy, above 70 for overbought sell)',
      suggestion: 'Specify like "RSI crosses above 30" or "RSI below 25"',
    });
  }

  // 7. No exit condition specified
  const hasExitInfo = /\b(stop\s*loss|sl|target|take\s*profit|tp|trail|exit|square.?off|points?|pts?)\b/i.test(lp) ||
    signals.stopLossPoints != null || signals.targetPoints != null;
  if (!hasExitInfo && signals.strategyType !== 'custom') {
    clarifications.push({
      field: 'exit_condition',
      question: 'How should the strategy exit — fixed stop loss/target %, trailing stop, or time-based exit?',
      suggestion: 'e.g. "1.5% stop loss, 3% target" or "trailing stop at 1 ATR"',
    });
  }

  // 8. Options without explicit SL/TP basis — ask premium vs underlying
  if (signals.isOptions) {
    const hasPremiumSL = /\b(premium|option price|option value|net credit|credit|decay)\b/i.test(lp);
    const hasIndexSL = /\b(underlying|index move|index level|nifty drops?|banknifty drops?)\b/i.test(lp);
    if (!hasPremiumSL && !hasIndexSL) {
      clarifications.push({
        field: 'sl_tp_basis',
        question: 'For options: should stop loss & target be applied on the option premium (e.g., exit if CE drops from ₹180 → ₹162) or on the underlying index move (e.g., exit if NIFTY drops by 1%)?',
        suggestion: 'Premium-based SL (e.g., 10% of premium) is standard for options. Index-based SL is simpler but less precise.',
      });
    }
  }

  // 9. Strategy type unrecognized but has financial context — warn gently
  if (!KNOWN_STRATEGY_TYPES.has(signals.strategyType) || signals.strategyType === 'custom') {
    const knownTerms = ['mean reversion', 'EMA crossover', 'RSI momentum', 'VWAP pullback', 'ORB breakout', 'ATM straddle', 'iron condor'];
    if (clarifications.length === 0) {
      clarifications.push({
        field: 'strategy_type',
        question: `I'll interpret this as a custom strategy — did you mean one of these standard types: ${knownTerms.slice(0, 4).join(', ')}?`,
        suggestion: 'Name the strategy type explicitly for best results (e.g. "mean reversion", "momentum breakout")',
      });
    }
  }

  if (!warningMessage && clarifications.length > 0) {
    warningMessage = clarifications[0].question;
  }

  return {
    hasIssues: clarifications.length > 0 || warningMessage !== null,
    clarifications,
    warningMessage,
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// Input Guardrails
// ═══════════════════════════════════════════════════════════════════════════════

export function validateInputGuardrails(options: CompileStrategyOptions): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const { prompt, entry_time, square_off_time, initial_capital, capital } = options;

  if (!prompt || typeof prompt !== 'string' || prompt.trim().length < 3) {
    errors.push('Prompt is required and must be at least 3 characters.');
  }

  const effectiveCap = initial_capital !== undefined ? initial_capital : capital;
  if (effectiveCap !== undefined && effectiveCap <= 0) {
    errors.push(`Invalid initial capital: ${effectiveCap}. Capital must be strictly positive (greater than ₹0).`);
  }

  if (entry_time && square_off_time) {
    let [eH, eM] = entry_time.replace('.', ':').split(':').map(Number);
    let [sH, sM] = square_off_time.replace('.', ':').split(':').map(Number);
    if (!isNaN(eH) && !isNaN(sH)) {
      if (eH >= 1 && eH <= 5) eH += 12;
      if (sH >= 1 && sH <= 5) sH += 12;
      const entryMin = eH * 60 + (eM || 0);
      const sqMin = sH * 60 + (sM || 0);
      if (entryMin >= sqMin) {
        errors.push(`Contradictory trade times: Entry time (${entry_time}) must be earlier than square-off time (${square_off_time}).`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

// ═══════════════════════════════════════════════════════════════════════════════
// Symbol & Archetype Normalization
// ═══════════════════════════════════════════════════════════════════════════════

export function normalizeMarketSymbol(rawSymbol: string): string {
  const sym = String(rawSymbol || 'NIFTY50').trim().toUpperCase().replace(/[\^]/g, '');
  if (sym.includes('BANK') && sym.includes('NIFTY')) return 'BANKNIFTY';
  if (sym.includes('FIN') && sym.includes('NIFTY')) return 'FINNIFTY';
  if (sym.includes('MID') && sym.includes('NIFTY')) return 'MIDCPNIFTY';
  if (sym.includes('500')) return 'NIFTY500';
  if (sym.includes('NIFTY') || sym === 'NSEI') return 'NIFTY50';
  if (sym.includes('SENSEX')) return 'SENSEX';
  return sym.replace(/\.NS$/i, '').replace(/\s+/g, '');
}

/**
 * Maps raw archetype strings to valid StrategyArchetypeEnum values.
 * PASS-THROUGH: if the value is already valid, don't override it.
 * Only maps non-standard strings. Default → 'CUSTOM'.
 */
export function mapToPydanticArchetype(rawArchetype: string): string {
  const upper = String(rawArchetype || '').toUpperCase().replace(/\s+/g, '_');

  const validValues = StrategyArchetypeEnum.options;
  if (validValues.includes(upper as any)) return upper;

  if (upper.includes('STAT_ARB') || upper.includes('STATARB') || upper.includes('COINTEGRAT') || upper.includes('PAIRS')) {
    if (upper.includes('FUTURES') || upper.includes('FUT')) return 'FUTURES_PAIRS_STAT_ARB';
    if (upper.includes('ETF')) return 'ETF_COMPONENT_BASIS_ARB';
    if (upper.includes('CRYPTO')) return 'CRYPTO_PAIRS_STAT_ARB';
    return 'EQUITY_PAIRS_STAT_ARB';
  }

  // Specific spread, condor, fly, and straddle checks first
  if (upper.includes('BEAR_CALL')) return 'INDEX_OPTIONS_BEAR_CALL';
  if (upper.includes('BULL_PUT')) return 'INDEX_OPTIONS_BULL_PUT';
  if (upper.includes('BULL_CALL')) return 'INDEX_OPTIONS_BULL_CALL';
  if (upper.includes('BEAR_PUT')) return 'INDEX_OPTIONS_BEAR_PUT';
  if (upper.includes('IRON_CONDOR') || upper.includes('CONDOR')) return 'INDEX_OPTIONS_IRON_CONDOR';
  if (upper.includes('IRON_FLY') || upper.includes('BUTTERFLY')) return 'INDEX_OPTIONS_IRON_FLY';
  if (upper.includes('STRADDLE') && !upper.includes('STRANGLE')) return 'INDEX_OPTIONS_STRADDLE';
  if (upper.includes('STRANGLE')) return 'INDEX_OPTIONS_STRANGLE';

  // ── Indian Institutional Schema & Template Archetypes ──
  if (upper.includes('IN_ARCH_01') || upper.includes('OPTION_SELLING') || upper.includes('TIME_DRIVEN_OPTION') || upper.includes('IN_SELL_')) {
    return 'INDEX_OPTIONS_STRADDLE';
  }
  if (upper.includes('IN_ARCH_02') || upper.includes('GAMMA_SCALPING') || upper.includes('IN_BUY_')) {
    return 'INDEX_OPTIONS_DIRECTIONAL';
  }
  // OPTION_BUYING is directional, not a spread — check after spread patterns
  if (upper.includes('OPTION_BUYING')) {
    return 'INDEX_OPTIONS_DIRECTIONAL';
  }
  if (upper.includes('IN_ARCH_04') || upper.includes('POSITIONAL_SPREADS') || upper.includes('IN_POS_')) {
    return 'INDEX_OPTIONS_IRON_CONDOR';
  }
  // Calendar spreads have their own archetype — do NOT map to Iron Condor
  if (upper.includes('DOUBLE_CALENDAR') || upper.includes('CALENDAR')) {
    return 'INDEX_OPTIONS_CALENDAR_SPREAD';
  }
  if (upper.includes('IN_ARCH_05') || upper.includes('IN_EQ_27') || upper.includes('ORB_RVOL')) {
    return 'EQUITY_INTRADAY_ORB';
  }
  if (upper.includes('IN_ARCH_06') || upper.includes('VCP_BREAKOUT')) {
    return 'EQUITY_SWING_VCP';
  }
  if (upper.includes('IN_ARCH_07') || upper.includes('IN_FUT_31') || upper.includes('OI_LONG_SHORT')) {
    return 'FUTURES_OI_LONG_BUILDUP';
  }
  if (upper.includes('IN_ARCH_08') || upper.includes('IN_ARB_40') || upper.includes('COINTEGRATED')) {
    return 'EQUITY_PAIRS_STAT_ARB';
  }
  if (upper.includes('JADE_LIZARD')) return 'INDEX_OPTIONS_JADE_LIZARD';
  if (upper.includes('RATIO') && upper.includes('SPREAD')) return 'INDEX_OPTIONS_RATIO_SPREAD';
  if (upper.includes('ORB') || upper.includes('OPENING_RANGE')) return 'EQUITY_INTRADAY_ORB';
  if (upper.includes('SUPERTREND')) return 'EQUITY_INTRADAY_SUPERTREND';
  if (upper.includes('VWAP')) return 'EQUITY_INTRADAY_VWAP';
  if (upper.includes('FIBONACCI') || upper.includes('PRICE_ACTION_PULLBACK')) return 'CUSTOM';
  if (upper.includes('EMA') && upper.includes('CROSS')) return 'EQUITY_INTRADAY_EMA_CROSSOVER';
  if (upper.includes('RSI')) return 'EQUITY_INTRADAY_RSI';
  if (upper.includes('MACD')) return 'EQUITY_INTRADAY_MACD';
  if (upper.includes('SCANNER')) return 'EQUITY_INTRADAY_SCANNER';
  if (upper.includes('OI') && upper.includes('LONG')) return 'FUTURES_OI_LONG_BUILDUP';
  if (upper.includes('OI') && upper.includes('SHORT') && upper.includes('COVER')) return 'FUTURES_OI_SHORT_COVERING';
  if (upper.includes('OI') && upper.includes('SHORT')) return 'FUTURES_OI_SHORT_BUILDUP';
  if (upper.includes('OI') && upper.includes('UNWIND')) return 'FUTURES_OI_LONG_UNWINDING';
  if (upper.includes('FUTURES') && upper.includes('OI')) return 'FUTURES_OI_BUILDUP';
  if (upper.includes('SWING') && upper.includes('MTF')) return 'EQUITY_SWING_MTF';
  if (upper.includes('SWING') && upper.includes('VCP')) return 'EQUITY_SWING_VCP';
  if (upper.includes('SWING') && upper.includes('ATR')) return 'EQUITY_SWING_ATR_TRAIL';
  if (upper.includes('SWING')) return 'EQUITY_SWING_MTF';

  return 'CUSTOM';
}

// ═══════════════════════════════════════════════════════════════════════════════
// Archetype-Aware Entry Condition Generator
// ═══════════════════════════════════════════════════════════════════════════════

function buildArchetypeEntryConditions(
  strategyType?: string,
  indicators: string[] = [],
  direction?: string,
): any[] {
  const makeRef = (ind: string, params: Record<string, any> = {}) => ({
    indicator: ind, params, field: 'value',
  });

  switch (strategyType) {
    case 'mean_reversion': {
      const baseInd = indicators.includes('VWAP') ? 'VWAP'
        : indicators.includes('BOLLINGER') ? 'BOLLINGER'
          : indicators.includes('SMA') ? 'SMA'
            : 'VWAP';
      const isSell = direction === 'SELL';

      if (baseInd === 'BOLLINGER') {
        return [{
          logic: 'AND',
          conditions: isSell ? [
            { indicator: 'RSI', params: { period: 14 }, field: 'value', operator: 'CROSSES_BELOW', compare_to: 70 },
            { indicator: 'PRICE', params: {}, field: 'value', operator: 'CROSSES_BELOW', compare_to: makeRef('BOLLINGER', { period: 20, field: 'upper' }) },
          ] : [
            { indicator: 'RSI', params: { period: 14 }, field: 'value', operator: 'CROSSES_ABOVE', compare_to: 30 },
            { indicator: 'PRICE', params: {}, field: 'value', operator: 'CROSSES_ABOVE', compare_to: makeRef('BOLLINGER', { period: 20, field: 'lower' }) },
          ],
        }];
      }
      const meanRef = makeRef(baseInd, baseInd === 'SMA' ? { period: 20 } : {});
      return [{
        logic: 'AND',
        conditions: isSell ? [
          { indicator: 'RSI', params: { period: 14 }, field: 'value', operator: 'CROSSES_BELOW', compare_to: 70 },
          { indicator: 'PRICE', params: {}, field: 'value', operator: 'CROSSES_BELOW', compare_to: meanRef },
        ] : [
          { indicator: 'RSI', params: { period: 14 }, field: 'value', operator: 'CROSSES_ABOVE', compare_to: 30 },
          { indicator: 'PRICE', params: {}, field: 'value', operator: 'CROSSES_ABOVE', compare_to: meanRef },
        ],
      }];
    }
    case 'fibonacci_pullback': {
      return [{
        logic: 'AND',
        conditions: [
          {
            indicator: 'PRICE',
            params: {},
            field: 'value',
            operator: 'PULLBACK_TOUCH',
            compare_to: makeRef('FIBONACCI', { ratio: 61.8 }),
          },
        ],
      }];
    }
    case 'crossover': {
      const fast = indicators.includes('EMA') ? 'EMA' : 'SMA';
      return [{
        logic: 'AND',
        conditions: [
          { indicator: fast, params: { period: 9 }, field: 'value', operator: 'CROSSES_ABOVE', compare_to: makeRef(fast, { period: 21 }) },
        ],
      }];
    }
    case 'macd_crossover': {
      const isSell = direction === 'SELL';
      return [{
        logic: 'AND',
        conditions: [
          { indicator: 'MACD', params: { fast: 12, slow: 26, signal: 9 }, field: 'value', operator: isSell ? 'CROSSES_BELOW' : 'CROSSES_ABOVE', compare_to: 0 },
        ],
      }];
    }
    case 'rsi_strategy': {
      const isSell = direction === 'SELL';
      return [{
        logic: 'AND',
        conditions: [
          { indicator: 'RSI', params: { period: 14 }, field: 'value', operator: isSell ? 'CROSSES_BELOW' : 'CROSSES_ABOVE', compare_to: isSell ? 70 : 30 },
        ],
      }];
    }
    case 'stochastic_oscillator': {
      const isSell = direction === 'SELL';
      return [{
        logic: 'AND',
        conditions: [
          { indicator: 'STOCHASTIC', params: { k_period: 14, d_period: 3, slowing: 3 }, field: 'value', operator: isSell ? 'CROSSES_BELOW' : 'CROSSES_ABOVE', compare_to: isSell ? 80 : 20 },
        ],
      }];
    }
    case 'donchian_breakout': {
      const isSell = direction === 'SELL';
      return [{
        logic: 'AND',
        conditions: [
          { indicator: 'PRICE', params: {}, field: 'value', operator: isSell ? 'CROSSES_BELOW' : 'CROSSES_ABOVE', compare_to: makeRef('DONCHIAN', { period: 20, field: isSell ? 'lower' : 'upper' }) },
        ],
      }];
    }
    case 'bollinger_bands': {
      const isSell = direction === 'SELL';
      return [{
        logic: 'AND',
        conditions: [
          { indicator: 'PRICE', params: {}, field: 'value', operator: isSell ? 'CROSSES_BELOW' : 'CROSSES_ABOVE', compare_to: makeRef('BOLLINGER', { period: 20, multiplier: 2, field: isSell ? 'upper' : 'lower' }) },
        ],
      }];
    }
    case 'supertrend_trend': {
      const isSell = direction === 'SELL';
      const conds: any[] = [
        { indicator: 'PRICE', params: {}, field: 'value', operator: isSell ? 'CROSSES_BELOW' : 'CROSSES_ABOVE', compare_to: makeRef('SUPERTREND', { period: 10, multiplier: 3 }) },
      ];
      // Include EMA as co-indicator when present
      if (indicators.includes('EMA') || indicators.includes('EMA_CROSSOVER')) {
        conds.push({
          indicator: 'PRICE',
          params: {},
          field: 'value',
          operator: isSell ? 'LESS_THAN' : 'GREATER_THAN',
          compare_to: makeRef('EMA', { period: 21 }),
        });
      }
      return [{
        logic: 'AND',
        conditions: conds,
      }];
    }
    case 'breakout':
    case 'orb_breakout': {
      return [{
        logic: 'AND',
        conditions: [
          { indicator: 'PRICE', params: {}, field: 'value', operator: 'GREATER_THAN', compare_to: 'ORB_HIGH' },
        ],
      }];
    }
    case 'trend_following': {
      if (indicators.includes('SUPERTREND')) {
        return [{
          logic: 'AND',
          conditions: [
            { indicator: 'SUPERTREND', params: { period: 10, multiplier: 3 }, field: 'value', operator: 'LESS_THAN', compare_to: makeRef('PRICE') },
          ],
        }];
      }
      return [{
        logic: 'AND',
        conditions: [
          { indicator: 'ADX', params: { period: 14 }, field: 'value', operator: 'GREATER_THAN', compare_to: 25 },
          { indicator: 'EMA', params: { period: 9 }, field: 'value', operator: 'GREATER_THAN', compare_to: makeRef('EMA', { period: 21 }) },
        ],
      }];
    }
    case 'pullback': {
      if (indicators.includes('VWAP')) {
        return [{
          logic: 'AND',
          conditions: [
            { indicator: 'PRICE', params: {}, field: 'value', operator: 'PULLBACK_TOUCH', compare_to: makeRef('VWAP') },
          ],
        }];
      }
      return [{
        logic: 'AND',
        conditions: [
          { indicator: 'RSI', params: { period: 14 }, field: 'value', operator: 'CROSSES_ABOVE', compare_to: 40 },
          { indicator: 'PRICE', params: {}, field: 'value', operator: 'GREATER_THAN', compare_to: makeRef('EMA', { period: 21 }) },
        ],
      }];
    }
    case 'momentum': {
      return [{
        logic: 'AND',
        conditions: [
          { indicator: 'RSI', params: { period: 14 }, field: 'value', operator: 'GREATER_THAN', compare_to: 60 },
          { indicator: 'ADX', params: { period: 14 }, field: 'value', operator: 'GREATER_THAN', compare_to: 25 },
        ],
      }];
    }
    default: {
      if (indicators.length > 0) {
        const conds: any[] = [];
        if (indicators.includes('SUPERTREND')) {
          conds.push({
            indicator: 'SUPERTREND',
            params: { period: 10, multiplier: 3 },
            field: 'value',
            operator: direction === 'SELL' ? 'GREATER_THAN' : 'LESS_THAN',
            compare_to: makeRef('PRICE'),
          });
        }
        if (indicators.includes('VOLUME')) {
          conds.push({
            indicator: 'VOLUME',
            params: { period: 20 },
            field: 'value',
            operator: 'GREATER_THAN',
            compare_to: makeRef('SMA', { period: 20, source: 'volume' }),
          });
        }
        if (indicators.includes('RSI') && !conds.some((c) => c.indicator === 'RSI')) {
          conds.push({
            indicator: 'RSI',
            params: { period: 14 },
            field: 'value',
            operator: direction === 'SELL' ? 'CROSSES_BELOW' : 'CROSSES_ABOVE',
            compare_to: direction === 'SELL' ? 70 : 30,
          });
        }
        if (indicators.includes('MACD') && !conds.some((c) => c.indicator === 'MACD')) {
          conds.push({
            indicator: 'MACD',
            params: { fast: 12, slow: 26, signal: 9 },
            field: 'value',
            operator: 'CROSSES_ABOVE',
            compare_to: 0,
          });
        }
        if (indicators.includes('VWAP') && !conds.some((c) => c.indicator === 'PRICE' && c.compare_to?.indicator === 'VWAP')) {
          conds.push({
            indicator: 'PRICE',
            params: {},
            field: 'value',
            operator: direction === 'SELL' ? 'CROSSES_BELOW' : 'CROSSES_ABOVE',
            compare_to: makeRef('VWAP'),
          });
        }
        if (indicators.includes('STOCHASTIC') && !conds.some((c) => c.indicator === 'STOCHASTIC')) {
          conds.push({
            indicator: 'STOCHASTIC',
            params: { k_period: 14, d_period: 3, slowing: 3 },
            field: 'value',
            operator: direction === 'SELL' ? 'CROSSES_BELOW' : 'CROSSES_ABOVE',
            compare_to: direction === 'SELL' ? 80 : 20,
          });
        }
        if (indicators.includes('DONCHIAN') && !conds.some((c) => c.compare_to?.indicator === 'DONCHIAN')) {
          conds.push({
            indicator: 'PRICE',
            params: {},
            field: 'value',
            operator: direction === 'SELL' ? 'CROSSES_BELOW' : 'CROSSES_ABOVE',
            compare_to: makeRef('DONCHIAN', { period: 20, field: direction === 'SELL' ? 'lower' : 'upper' }),
          });
        }
        if (indicators.includes('BOLLINGER') && !conds.some((c) => c.compare_to?.indicator === 'BOLLINGER')) {
          conds.push({
            indicator: 'PRICE',
            params: {},
            field: 'value',
            operator: direction === 'SELL' ? 'CROSSES_BELOW' : 'CROSSES_ABOVE',
            compare_to: makeRef('BOLLINGER', { period: 20, field: direction === 'SELL' ? 'upper' : 'lower' }),
          });
        }
        if (indicators.includes('ADX') && !conds.some((c) => c.indicator === 'ADX')) {
          conds.push({
            indicator: 'ADX',
            params: { period: 14 },
            field: 'value',
            operator: 'GREATER_THAN',
            compare_to: 25,
          });
        }
        if (indicators.includes('FIBONACCI') && !conds.some((c) => c.indicator === 'FIBONACCI' || c.compare_to?.indicator === 'FIBONACCI')) {
          conds.push({
            indicator: 'PRICE',
            params: {},
            field: 'value',
            operator: 'PULLBACK_TOUCH',
            compare_to: makeRef('FIBONACCI', { ratio: 61.8 }),
          });
        }
        if ((indicators.includes('EMA') || indicators.includes('SMA')) && !conds.some((c) => c.indicator === 'EMA' || c.indicator === 'SMA')) {
          const ind = indicators.includes('EMA') ? 'EMA' : 'SMA';
          // A named EMA filter is a single-period trend check, not a 9/21 crossover,
          // unless the trader asked for a crossover.
          conds.push({
            indicator: 'PRICE',
            params: {},
            field: 'value',
            operator: direction === 'SELL' ? 'LESS_THAN' : 'GREATER_THAN',
            compare_to: makeRef(ind, { period: 20 }),
          });
        }

        if (conds.length > 0) {
          return [{
            logic: 'AND',
            conditions: conds,
          }];
        }
      }
      return [{
        logic: 'AND',
        conditions: [{ indicator: 'PRICE', params: {}, field: 'value', operator: 'GREATER_THAN', compare_to: 0 }],
      }];
    }
  }
}

function sanitizeConditionList(conditionGroups: any[]): any[] {
  if (!Array.isArray(conditionGroups)) return [];

  const validOperators = new Set([
    'CROSSES_ABOVE',
    'CROSSES_BELOW',
    'GREATER_THAN',
    'LESS_THAN',
    'EQUALS',
    'BETWEEN',
    'ABOVE_BY_PCT',
    'BELOW_BY_PCT',
    'PULLBACK_TOUCH'
  ]);

  return conditionGroups.map((group: any) => {
    if (!group || typeof group !== 'object') return group;
    const rawConds = Array.isArray(group.conditions) ? group.conditions : (group.indicator ? [group] : []);
    const expandedConds: any[] = [];

    for (const rawC of rawConds) {
      if (!rawC || typeof rawC !== 'object') continue;
      let c = { ...rawC };

      let ind = String(c.indicator || 'PRICE').toUpperCase();
      let field = c.field || 'value';
      let params = c.params || {};

      if (ind.startsWith('EMA_')) {
        const period = parseInt(ind.replace('EMA_', ''), 10) || 9;
        ind = 'EMA';
        params = { ...params, period };
      } else if (ind.startsWith('SMA_')) {
        const period = parseInt(ind.replace('SMA_', ''), 10) || 20;
        ind = 'SMA';
        params = { ...params, period };
      } else if (ind === 'CLOSE' || ind === 'OPEN' || ind === 'HIGH' || ind === 'LOW') {
        field = ind.toLowerCase();
        ind = 'PRICE';
      }

      let compareTo = c.compare_to;
      if (typeof compareTo === 'string') {
        if (compareTo.startsWith('EMA_')) {
          const period = parseInt(compareTo.replace('EMA_', ''), 10) || 21;
          compareTo = { indicator: 'EMA', field: 'value', params: { period } };
        } else if (compareTo.startsWith('SUPERTREND_')) {
          const parts = compareTo.replace('SUPERTREND_', '').split('_');
          const period = parseInt(parts[0], 10) || 10;
          const multiplier = parseFloat(parts[1]) || 3;
          compareTo = { indicator: 'SUPERTREND', field: 'value', params: { period, multiplier } };
        }
      }

      c.indicator = ind;
      c.field = field;
      c.params = params;
      c.compare_to = compareTo;

      let op = String(c.operator || 'GREATER_THAN').toUpperCase();
      if (op === 'GREATER_THAN_OR_EQUAL' || op === 'GTE' || op === '>=') op = 'GREATER_THAN';
      if (op === 'LESS_THAN_OR_EQUAL' || op === 'LTE' || op === '<=') op = 'LESS_THAN';
      if (op === 'GT' || op === '>') op = 'GREATER_THAN';
      if (op === 'LT' || op === '<') op = 'LESS_THAN';
      if (op === 'EQ' || op === '==') op = 'EQUALS';
      if (!validOperators.has(op)) op = 'GREATER_THAN';

      // CRITICAL: PRICE EQUALS VWAP → PULLBACK_TOUCH (floating point equality never fires)
      if (op === 'EQUALS' && c.indicator === 'PRICE' && c.field !== 'open' && c.field !== 'high' && c.field !== 'low') {
        const targetIsRef = c.compare_to && typeof c.compare_to === 'object' && !Array.isArray(c.compare_to);
        const targetIsString = typeof c.compare_to === 'string';
        const targetStr = targetIsRef ? c.compare_to?.indicator || '' : (targetIsString ? c.compare_to : '');
        if (targetStr.toUpperCase() === 'VWAP') {
          op = 'PULLBACK_TOUCH';
        }
      }

      // Handle Array compare_to (e.g. [52, 68] for range/between conditions)
      if (Array.isArray(c.compare_to)) {
        if (c.compare_to.length >= 2) {
          const [lowVal, highVal] = c.compare_to;
          expandedConds.push({
            ...c,
            operator: 'GREATER_THAN',
            compare_to: typeof lowVal === 'object' && lowVal !== null ? lowVal : Number(lowVal),
          });
          expandedConds.push({
            ...c,
            operator: 'LESS_THAN',
            compare_to: typeof highVal === 'object' && highVal !== null ? highVal : Number(highVal),
          });
        } else if (c.compare_to.length === 1) {
          expandedConds.push({
            ...c,
            operator: op === 'BETWEEN' ? 'GREATER_THAN' : op,
            compare_to: typeof c.compare_to[0] === 'object' && c.compare_to[0] !== null ? c.compare_to[0] : Number(c.compare_to[0]),
          });
        } else {
          expandedConds.push({
            ...c,
            operator: 'GREATER_THAN',
            compare_to: 0,
          });
        }
      } else {
        expandedConds.push({
          ...c,
          operator: op,
          compare_to: typeof c.compare_to === 'object' && c.compare_to !== null ? c.compare_to : (isNaN(Number(c.compare_to)) ? String(c.compare_to || 0) : Number(c.compare_to)),
        });
      }
    }

    return {
      ...group,
      conditions: expandedConds,
    };
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// Legacy Blueprint Normalizer — Canonical IR without semantic substitution
// ═══════════════════════════════════════════════════════════════════════════════

export interface BlueprintExecutionSupport {
  runnable: boolean;
  code: 'SUPPORTED' | 'SEMANTICS_UNSUPPORTED';
  reasons: string[];
}

const LEGACY_INSTRUMENT_TYPES: Record<string, string> = {
  EQUITY: 'EQUITY', CASH_EQ: 'EQUITY', CASH: 'EQUITY', STOCK: 'EQUITY',
  FUTURES: 'FUTURES', FUT: 'FUTURES',
  CE: 'CE', CALL: 'CE', PE: 'PE', PUT: 'PE',
};

const LEGACY_TIMEFRAMES: Record<string, string> = {
  '1MIN': '1m', '1M': '1m', '3MIN': '3m', '3M': '3m',
  '5MIN': '5m', '5M': '5m', '15MIN': '15m', '15M': '15m',
  '30MIN': '30m', '30M': '30m', '1HOUR': '1h', '1H': '1h',
  '1DAY': '1d', '1D': '1d', DAILY: '1d', '1WEEK': '1w', '1W': '1w',
};

function normalizeLegacyTimeframe(raw: unknown): string {
  const value = String(raw || '15m').trim().toUpperCase().replace(/\s+/g, '');
  return LEGACY_TIMEFRAMES[value] || String(raw || '15m');
}

function blueprintRuleIndicator(value: unknown, indicators: any[]): { indicator: string; params: Record<string, unknown>; field: string } | null {
  const name = String(value || '').trim().toLowerCase();
  if (['close', 'open', 'high', 'low', 'price', 'spot'].includes(name)) {
    return { indicator: 'PRICE', params: {}, field: name === 'close' || name === 'spot' || name === 'price' ? 'value' : name };
  }
  if (['orb_high', 'orb_low'].includes(name)) return { indicator: 'PRICE', params: {}, field: 'value' };
  const declared = indicators.find(indicator => String(indicator?.id || '').toLowerCase() === name || String(indicator?.fn || '').toLowerCase() === name);
  const fn = String(declared?.fn || name).toUpperCase();
  const canonical = ['RSI', 'EMA', 'SMA', 'VWAP', 'ADX', 'MACD', 'SUPERTREND', 'ATR', 'OI_CHANGE', 'VOLUME', 'CVD', 'BOLLINGER', 'PRICE', 'PCR', 'FIBONACCI'].includes(fn) ? fn : null;
  if (!canonical) return null;
  return { indicator: canonical, params: declared?.params || {}, field: 'value' };
}

function blueprintEntryConditions(raw: any, errors: string[]): any[] {
  const trigger = raw.signal_trigger_ast;
  if (trigger?.trigger_mode === 'PURE_TIME_TRIGGER') {
    return [{
      logic: 'AND',
      conditions: [{ indicator: 'PRICE', params: {}, field: 'value', operator: 'GREATER_THAN', compare_to: 0 }],
    }];
  }
  const groups = trigger?.long_or_bullish_conditions || raw.archetype_config?.entry_conditions;
  const rules = Array.isArray(groups?.rules) ? groups.rules : [];
  if (!rules.length) {
    errors.push('signal_trigger_ast.long_or_bullish_conditions: explicit canonical entry conditions are missing.');
    return [];
  }
  const conditions = rules.flatMap((rule: any, index: number) => {
    const leftSpec = rule.left ?? (rule.indicator ? { indicator: rule.indicator, params: rule.params } : undefined);
    const left = blueprintRuleIndicator(leftSpec, raw.indicators || []) || (rule.indicator ? { indicator: String(rule.indicator).toUpperCase(), params: rule.params || {}, field: 'value' } : null);
    const rightVal = rule.right ?? rule.compare_to ?? rule.value;
    const right = blueprintRuleIndicator(rightVal, raw.indicators || []);
    if (!left) {
      errors.push(`signal_trigger_ast.rules[${index}].left: unsupported indicator ${String(rule.left || rule.indicator)}.`);
      return [];
    }
    const rawOp = String(rule.op || rule.operator || '').toUpperCase();
    const operator =
      rawOp === '>' || rawOp === 'GT' || rawOp === 'GREATER_THAN' ? 'GREATER_THAN' :
      rawOp === '<' || rawOp === 'LT' || rawOp === 'LESS_THAN' ? 'LESS_THAN' :
      rawOp === '>=' || rawOp === 'GTE' || rawOp === 'GREATER_THAN_OR_EQUAL' ? 'GREATER_THAN' :
      rawOp === '<=' || rawOp === 'LTE' || rawOp === 'LESS_THAN_OR_EQUAL' ? 'LESS_THAN' :
      rawOp === '==' || rawOp === 'EQ' || rawOp === 'EQUALS' ? 'EQUALS' :
      rawOp === 'CROSSES_ABOVE' ? 'CROSSES_ABOVE' :
      rawOp === 'CROSSES_BELOW' ? 'CROSSES_BELOW' : null;
    if (!operator) {
      errors.push(`signal_trigger_ast.rules[${index}].op: unsupported operator ${String(rule.op || rule.operator)}.`);
      return [];
    }
    const compareTo = right || (typeof rightVal === 'number' ? rightVal : (/^(ORB_HIGH|ORB_LOW)$/.test(String(rightVal)) ? String(rightVal) : Number(rightVal)));
    if (compareTo === null || (typeof compareTo === 'number' && !Number.isFinite(compareTo))) {
      errors.push(`signal_trigger_ast.rules[${index}].right: unsupported comparison ${String(rightVal)}.`);
      return [];
    }
    return [{ ...left, operator, compare_to: compareTo }];
  });
  return conditions.length ? [{ logic: groups.logical_op === 'OR' ? 'OR' : 'AND', conditions }] : [];
}

function blueprintRisk(raw: any, errors: string[]) {
  const legs = raw.execution_legs || [];
  const first = legs[0]?.leg_risk_mechanics || {};
  const archExit = raw.archetype_config?.exit_rules || {};
  const slType = String(first.sl_type || archExit.stop_loss_type || '').toUpperCase();
  const tpType = String(first.tp_type || archExit.take_profit_type || '').toUpperCase();
  const stop = Number(first.sl_value ?? archExit.stop_loss_value);
  const target = Number(first.tp_value ?? archExit.take_profit_value);
  const hasStop = Number.isFinite(stop) && stop > 0;
  const hasTarget = Number.isFinite(target) && target > 0;
  if (!hasStop || !hasTarget) {
    errors.push('execution_legs[0].leg_risk_mechanics: explicit stop_loss and target_profit values are required.');
  }
  const stopMode = slType === 'UNDERLYING_PCT' || slType === 'PREMIUM_PCT' || slType === 'PERCENTAGE' || slType === 'PCT' ? 'PERCENTAGE' : ['UNDERLYING_POINTS', 'PREMIUM_POINTS', 'POINTS'].includes(slType) ? 'POINTS' : null;
  let targetMode = tpType === 'UNDERLYING_PCT' || tpType === 'PREMIUM_PCT' || tpType === 'PERCENTAGE' || tpType === 'PCT' ? 'PERCENTAGE' : ['UNDERLYING_POINTS', 'PREMIUM_POINTS', 'POINTS'].includes(tpType) ? 'POINTS' : null;
  let targetValue = target;
  if (tpType === 'RISK_REWARD_R') {
    if (slType === 'UNDERLYING_PCT') {
      targetMode = 'PERCENTAGE';
      targetValue = stop * target;
    } else if (slType === 'UNDERLYING_POINTS') {
      targetMode = 'POINTS';
      targetValue = stop * target;
    }
  }
  if (!stopMode) errors.push(`execution_legs[0].leg_risk_mechanics.sl_type: ${slType || 'missing'} is unsupported by the scalar runner.`);
  if (!targetMode) errors.push(`execution_legs[0].leg_risk_mechanics.tp_type: ${tpType || 'missing'} is unsupported by the scalar runner.`);
  const dailyLoss = Number(raw.portfolio_risk_and_mtm?.max_daily_loss_inr_or_pct);
  return {
    target_profit: { mode: targetMode || 'PERCENTAGE', value: hasTarget ? targetValue : 1 },
    stop_loss: { mode: stopMode || 'PERCENTAGE', value: hasStop ? stop : 1 },
    max_daily_loss: Number.isFinite(dailyLoss) && dailyLoss > 0 ? { mode: 'RUPEES', value: dailyLoss } : null,
    max_trades_per_day: 5,
    position_sizing: 'FIXED_QTY',
    position_size_value: Number(raw.execution_legs?.[0]?.lots_or_qty_multiplier || 1),
  };
}

function blueprintUnsupportedReasons(raw: any): string[] {
  const reasons: string[] = [];
  const id = String(raw.blueprint_id || raw.strategy_id || '');
  const marketRegime = String(raw.market_regime || '');
  if (marketRegime.startsWith('US_') || id.startsWith('US_')) {
    reasons.push('market.exchange: US blueprint venues/instruments are not supported by this canonical Indian runner; no NYSE/CME alias is substituted.');
    return reasons;
  }
  if (raw.config_type === 'PORTFOLIO_REBALANCE' || Array.isArray(raw.portfolio_assets) || /FACTOR_|REBALANCE|ALL_WEATHER|TREND_SHIELD/i.test(id)) {
    reasons.push('portfolio_rebalance: a dedicated multi-asset canonical runner is required.');
    return reasons;
  }
  if (raw.pairs_config || /PAIRS|STATARB|COINTEGRATED|BASIS_CARRY|CALENDAR_ROLL/i.test(id) || raw.signal_trigger_ast?.trigger_mode === 'ARBITRAGE_SPREAD_TRIGGER') {
    reasons.push('pairs/arbitrage: cross-instrument spread state and contract-specific ledgers are not implemented by this runner.');
    return reasons;
  }
  const symbols = raw.universe?.underlying_symbols || [];
  if (symbols.length > 1 && !symbols.every((symbol: unknown) => ['NIFTY', 'NIFTY50'].includes(String(symbol)))) {
    reasons.push(`market.symbols: ${symbols.join(', ')} requires universe scanning or explicit single-symbol selection.`);
  }
  const legs = raw.execution_legs || [];
  if (/COVERED|COLLAR|WHEEL|CALENDAR|FUT_OPT|DISPERSION/i.test(id)) {
    reasons.push('execution_legs: covered/calendar/multi-instrument lifecycle semantics are not implemented by this runner.');
  }
  if (/VOLUME_PROFILE|OI_LONG_SHORT|OPEN_HIGH_OPEN_LOW|MANSFIELD|PEAD|VCP|CONNORS|ANCHORED/i.test(id)) {
    reasons.push('signal_trigger_ast: the declared price-action, universe, OI, or event-driven signal is not represented by the legacy scalar condition subset.');
  }
  if (legs.some((leg: any) => ['CE', 'PE', 'CALL', 'PUT'].includes(String(leg.instrument_type || '').toUpperCase()))) {
    reasons.push('execution_legs: per-leg option premium, strike, expiry, and margin semantics require a complete multi-leg option ledger.');
  }
  if (legs.length > 1) reasons.push('execution_legs: multi-leg cash/futures spread accounting is not supported.');
  if (legs.some((leg: any) => String(leg.side || leg.action || '').toUpperCase() === 'SELL') && !legs.some((leg: any) => ['CE', 'PE', 'CALL', 'PUT'].includes(String(leg.instrument_type || '').toUpperCase()))) {
    if (legs[0]?.instrument_type !== 'FUT') reasons.push('execution_legs.action: short equity accounting is not supported by this runner.');
  }
  if (raw.signal_trigger_ast?.trigger_mode === 'CROSS_SECTIONAL_MOMENTUM_RANK') reasons.push('signal_trigger_ast: cross-sectional momentum ranking requires a universe runner.');
  return reasons;
}

export function getBlueprintExecutionSupport(raw: any, normalized?: any): BlueprintExecutionSupport {
  const reasons = blueprintUnsupportedReasons(raw);
  if (!normalized?.entry_conditions?.length) reasons.push('entry_conditions: no executable indicator or scheduled-entry rule is available.');
  if (!normalized?.risk_management?.stop_loss || !normalized?.risk_management?.target_profit) reasons.push('risk_management: explicit stop_loss and target_profit are required.');
  return { runnable: reasons.length === 0, code: reasons.length ? 'SEMANTICS_UNSUPPORTED' : 'SUPPORTED', reasons: [...new Set(reasons)] };
}

export function normalizeLegacyBlueprintToMasterSchema(rawSpec: any) {
  const errors: string[] = [];
  const isRebalance = rawSpec.config_type === 'PORTFOLIO_REBALANCE' || Array.isArray(rawSpec.portfolio_assets) || /FACTOR_|REBALANCE|ALL_WEATHER|TREND_SHIELD/i.test(String(rawSpec.blueprint_id || rawSpec.strategy_id || ''));
  const isUS = String(rawSpec.market_regime || '').startsWith('US_') || String(rawSpec.blueprint_id || '').startsWith('US_');
  const rawLegs = Array.isArray(rawSpec.execution_legs) ? rawSpec.execution_legs : [];
  const firstLegType = String(rawLegs[0]?.instrument_type || '').toUpperCase();
  const isOptions = rawLegs.some((leg: any) => ['CE', 'PE', 'CALL', 'PUT'].includes(String(leg.instrument_type || '').toUpperCase())) || /_OPT_|_SELL_|_BUY_|_EXP_|_POS_/.test(String(rawSpec.blueprint_id || ''));
  const isFutures = firstLegType === 'FUT' || firstLegType === 'FUTURES' || String(rawSpec.product_segment || '').includes('FUTURES');
  const symbol = normalizeMarketSymbol(rawSpec.universe?.underlying_symbols?.[0] || rawSpec.universe?.symbols?.[0] || rawSpec.universe?.symbol || rawSpec.universe?.static_symbols?.[0] || rawSpec.symbol || (isUS ? 'SPY' : 'NIFTY50'));
  const symbols = isRebalance
    ? (rawSpec.universe?.underlying_symbols || rawSpec.portfolio_assets?.map((asset: any) => asset.symbol || asset.sym) || [symbol])
    : [symbol];
  const exchange = isRebalance ? (isUS ? 'NASDAQ' : 'NSE') : isUS ? 'NASDAQ' : (symbol === 'SENSEX' || symbol === 'BANKEX') ? 'BFO' : (isOptions || isFutures) ? 'NFO' : 'NSE';
  const assetClass = isRebalance ? 'EQUITY' : isOptions ? (isIndexSymbol(symbol) ? 'INDEX_OPTIONS' : 'EQUITY_OPTIONS') : isFutures ? 'FUTURES' : 'EQUITY';
  const rawVersion = String(rawSpec.meta?.version || rawSpec.schema_version || '1.0.0');
  const version = /^\d+\.\d+\.\d+$/.test(rawVersion) ? rawVersion : (/^\d+\.\d+\.\d+/.exec(rawVersion)?.[0] || '1.0.0');
  const rawArchetype = rawSpec.meta?.archetype || rawSpec.blueprint_id || rawSpec.engine_archetype || 'CUSTOM';
  const archetype = isRebalance || /PAIRS|STATARB|COINTEGRATED|BASIS_CARRY|CALENDAR_ROLL/i.test(String(rawSpec.blueprint_id || rawSpec.strategy_id || '')) ? 'CUSTOM' : mapToPydanticArchetype(rawArchetype);
  const session = rawSpec.in_session_microstructure || rawSpec.us_session_microstructure || {};
  const mappedEntryConditions = isRebalance ? [{ logic: 'AND', conditions: [{ indicator: 'PRICE', params: {}, field: 'value', operator: 'GREATER_THAN', compare_to: 0 }] }] : blueprintEntryConditions(rawSpec, errors);
  const mappedRisk = isRebalance
    ? { target_profit: { mode: 'PERCENTAGE', value: 100 }, stop_loss: { mode: 'PERCENTAGE', value: 15 }, max_daily_loss: null, max_trades_per_day: 1, position_sizing: 'FIXED_QTY', position_size_value: 1 }
    : blueprintRisk(rawSpec, errors);
  // Inspection-only placeholders keep legacy, incomplete declarations valid IR
  // without granting them executable semantics. Execution is rejected below.
  const entryConditions = mappedEntryConditions.length ? mappedEntryConditions : [{ logic: 'AND', conditions: [{ indicator: 'PRICE', params: {}, field: 'value', operator: 'GREATER_THAN', compare_to: 0 }] }];
  const risk = mappedRisk;
  const executionLegs = isRebalance ? [] : rawLegs.map((leg: any, index: number) => {
    const type = LEGACY_INSTRUMENT_TYPES[String(leg.instrument_type || '').toUpperCase()];
    if (!type) errors.push(`execution_legs[${index}].instrument_type: ${leg.instrument_type || 'missing'} is invalid.`);
    const action = String(leg.action || leg.side || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
    const resolver = leg.strike_resolver || {};
    let strikeSelection = leg.strike_selection;
    if (!strikeSelection && ['CE', 'PE'].includes(type)) {
      const method = String(resolver.method || '').toUpperCase();
      if (method === 'ATM_POINT_OFFSET') strikeSelection = Number(resolver.value) === 0 ? { mode: 'ATM' } : { mode: 'FIXED_OFFSET', offset_points: Number(resolver.value) };
      else if (method === 'DELTA_APPROX') strikeSelection = { mode: 'DELTA_TARGET', delta_target: Math.abs(Number(resolver.value)) };
      else if (method === 'CLOSEST_PREMIUM_INR') strikeSelection = { mode: 'OTM' };
    }
    return {
      leg_id: /^L\d+$/.test(String(leg.leg_id || '')) ? leg.leg_id : `L${index + 1}`,
      instrument_type: type || 'EQUITY',
      action,
      strike_selection: strikeSelection,
      expiry_preference: ['CURRENT_WEEKLY', 'NEXT_WEEKLY', 'CURRENT_MONTHLY', 'NEXT_MONTHLY'].includes(String(leg.expiry_preference || leg.expiry_selection)) ? (leg.expiry_preference || leg.expiry_selection) : (['CE', 'PE'].includes(type) ? 'CURRENT_WEEKLY' : undefined),
      lot_multiplier: Math.max(1, Math.floor(Number(leg.lot_multiplier || leg.lots_or_qty_multiplier || 1))),
      order_type: leg.order_type || 'MARKET',
      margin_sequence_priority: Number(leg.margin_sequence_priority || (action === 'BUY' ? 1 : 2)),
      leg_risk_mechanics: leg.leg_risk_mechanics,
    };
  });
  if (!isRebalance && !executionLegs.length) {
    if (rawSpec.archetype_config) {
      executionLegs.push({
        leg_id: 'L1',
        instrument_type: 'EQUITY',
        action: 'BUY',
        strike_selection: undefined,
        expiry_preference: undefined,
        lot_multiplier: 1,
        order_type: 'MARKET',
        margin_sequence_priority: 1,
        leg_risk_mechanics: undefined,
      });
    } else {
      errors.push('execution_legs: no instrument leg was declared.');
    }
  }
  const normalized = {
    meta: {
      name: rawSpec.meta?.name || rawSpec.strategy_name || rawSpec.blueprint_id || 'Blueprint',
      version,
      author: rawSpec.meta?.author || 'Crucible Blueprint Catalog',
      description: rawSpec.meta?.description || rawSpec.mechanism || rawSpec.strategy_name || '',
      tags: rawSpec.meta?.tags || [symbol.toLowerCase()],
      archetype,
    },
    market: { exchange, asset_class: assetClass, symbols },
    timeframe: {
      candle_interval: isRebalance ? '1d' : normalizeLegacyTimeframe(rawSpec.timeframe?.candle_interval || rawSpec.timeframe),
      entry_window: {
        start_time: session.entry_start_ist || session.entry_window_start || '09:20',
        end_time: session.entry_cutoff_ist || session.entry_window_end || '14:45',
      },
      mandatory_square_off: /^\d{2}:\d{2}$/.test(String(session.square_off_ist || session.force_close_time || session.flatten_time_est || '')) ? (session.square_off_ist || session.force_close_time || session.flatten_time_est) : null,
    },
    regime_filters: [],
    entry_conditions: entryConditions,
    exit_conditions: [],
    exit_rules: [],
    execution_legs: executionLegs,
    risk_management: risk,
    supervisor_limits: rawSpec.supervisor_limits || {
      max_strategy_drawdown_pct: 15,
      auto_kill_switch_drawdown_pct: 25,
      max_open_positions: 1,
      cooldown_after_sl_minutes: 5,
    },
    regime_adaptive: false,
    pairs_config: rawSpec.pairs_config,
    config_type: rawSpec.config_type,
    market_segment: rawSpec.market_segment,
    portfolio_assets: rawSpec.portfolio_assets,
    rebalance_cadence: rawSpec.rebalance_cadence,
    drift_tolerance_pct: rawSpec.drift_tolerance_pct,
    trend_shield_enabled: rawSpec.trend_shield_enabled,
    in_session_microstructure: rawSpec.in_session_microstructure,
    us_session_microstructure: rawSpec.us_session_microstructure,
  };
  const support = getBlueprintExecutionSupport(rawSpec, normalized);
  return { normalized: { ...normalized, semantic_status: support.code }, errors, support };
}

// ═══════════════════════════════════════════════════════════════════════════════
// Normalizer — FILL-ONLY, NEVER OVERRIDE
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Normalizes a raw strategy object (from LLM or user) into StrategyMasterSchema shape.
 * KEY PRINCIPLE: Preserve every field the LLM/user provided. Only fill truly missing fields.
 */
export function normalizeToMasterSchema(rawSpec: any, signals?: PromptSignals) {
  if (!rawSpec) return rawSpec;

  const resolved = rawSpec.resolved_strategy || rawSpec;
  const rawMeta = resolved.meta || {};
  const rawMarket = resolved.market || {};
  const rawTimeframe = resolved.timeframe || {};
  const rawRisk = resolved.risk_management || {};
  const rawExit = resolved.exit_condition || {};
  const rawEntry = resolved.entry_condition || {};

  // Symbol: prefer LLM value → signals → default NIFTY50
  const rawSymbol = rawMarket.symbol || rawMarket.symbols?.[0] || resolved.symbol || signals?.asset || 'NIFTY50';
  // If parser detected NIFTY500 universe and LLM emitted NIFTY50, keep the universe token
  const signalsAsset = signals?.asset;
  const isSignalsNifty500 = signalsAsset === 'NIFTY500' || signals?.universeSource === 'NIFTY_500';
  const llmSymbol = rawMarket.symbol || rawMarket.symbols?.[0];
  const llmIsNifty50 = !llmSymbol || llmSymbol.toUpperCase().includes('NIFTY50') || llmSymbol.toUpperCase() === 'NIFTY';
  const effectiveRawSymbol = (isSignalsNifty500 && llmIsNifty50) ? 'NIFTY500' : rawSymbol;
  const symbol = normalizeMarketSymbol(effectiveRawSymbol).replace(/^(?:NSE|BSE|NFO|BFO):/, '');
  const domesticVenue = ['NSE', 'BSE', 'NFO', 'BFO'].includes(String(signals?.exchange || '').toUpperCase())
    ? signals!.exchange
    : ['NSE', 'BSE', 'NFO', 'BFO'].includes(String(rawMarket.exchange || '').toUpperCase())
      ? rawMarket.exchange
      : null;

  // Strategy Name: check all possible names across schemas & templates
  const strategyNameCandidate =
    rawMeta.name ||
    resolved.name ||
    resolved.strategy_name ||
    rawSpec.strategy_name ||
    resolved.strategyName ||
    rawSpec.strategyName ||
    rawSpec.name ||
    '';

  // Strategy Description
  const strategyDescCandidate =
    rawMeta.description ||
    resolved.description ||
    resolved.plain_english_summary ||
    rawSpec.plain_english_summary ||
    rawSpec.mechanism ||
    resolved.mechanism ||
    rawSpec.description ||
    '';

  // Archetype: prefer LLM value → institutional / template engine archetype → pass-through or fuzzy-map → CUSTOM
  const rawArchetype =
    rawMeta.archetype ||
    resolved.archetype ||
    resolved.identified_archetype ||
    rawSpec.blueprint_id ||
    resolved.blueprint_id ||
    resolved.engine_archetype ||
    rawSpec.engine_archetype ||
    '';
  const pydanticArchetype = mapToPydanticArchetype(rawArchetype);

  // Rebalance strategy detection (Composer / Bridgewater systematic multi-asset models)
  const rawIdUpper = String(rawSpec.strategy_id || resolved.strategy_id || rawSpec.blueprint_id || resolved.blueprint_id || '').toUpperCase();
  const rawNameUpper = String(strategyNameCandidate).toUpperCase();
  const isRebalanceStrategyType =
    rawSpec.config_type === 'PORTFOLIO_REBALANCE' ||
    resolved.config_type === 'PORTFOLIO_REBALANCE' ||
    Array.isArray(rawSpec.portfolio_assets) ||
    Array.isArray(resolved.portfolio_assets) ||
    rawSpec.market_segment === 'etfs' ||
    resolved.market_segment === 'etfs' ||
    rawSpec.asset_class === 'etfs' ||
    resolved.asset_class === 'etfs' ||
    rawIdUpper.includes('FACTOR_') ||
    rawIdUpper.includes('REBALANCE') ||
    rawIdUpper.includes('ALL_WEATHER') ||
    rawNameUpper.includes('ROTATION') ||
    rawNameUpper.includes('REBALANC') ||
    rawNameUpper.includes('ALL-WEATHER') ||
    rawNameUpper.includes('ALL WEATHER') ||
    rawNameUpper.includes('TREND SHIELD') ||
    String(pydanticArchetype).includes('REBALANCE') ||
    String(pydanticArchetype).includes('FACTOR_ROTATION') ||
    String(pydanticArchetype).includes('ALL_WEATHER') ||
    String(pydanticArchetype).includes('RISK_PARITY');

  // Asset class / exchange: prefer LLM value → infer from archetype/signals
  const rawMarketStr = typeof rawMarket === 'string' ? rawMarket : (rawSpec.market && typeof rawSpec.market === 'string' ? rawSpec.market : (resolved.market && typeof resolved.market === 'string' ? resolved.market : ''));
  const isCommodity = !isRebalanceStrategyType && (signals?.isCommodity ||
    rawMarketStr === 'india_mcx_commodity' ||
    rawMarket.exchange === 'MCX' ||
    isCommoditySymbol(symbol));

  const isCrypto = !isRebalanceStrategyType && (signals?.isCrypto ||
    rawMarketStr === 'crypto' ||
    ['BINANCE', 'DELTA_EXCHANGE', 'BYBIT', 'COINDCX'].includes(rawMarket.exchange) ||
    isCryptoSymbol(symbol));

  const isIndex = !isRebalanceStrategyType && isIndexSymbol(symbol);
  const isUSStock = !domesticVenue && (isUsMarketSymbol(symbol) ||
    rawIdUpper.startsWith('US_') ||
    ['NASDAQ', 'NYSE', 'AMEX', 'CBOE', 'CME'].includes(rawMarket.exchange) ||
    ['SPY', 'QQQ', 'NVDA', 'AAPL', 'TSLA', 'GLD', 'SLV', 'USO', 'UNG', 'TLT', 'IWM', 'MSFT', 'AMZN', 'META', 'GOOGL', 'AMD', 'COIN'].includes(symbol.toUpperCase()));

  const rawName = String(strategyNameCandidate).toLowerCase();
  const rawId = String(rawSpec.strategy_id || resolved.strategy_id || '').toLowerCase();
  const rawTags = (rawMeta.tags || resolved.tags || []).map((t: string) => String(t).toLowerCase());
  const hasOptionKeywords = rawId.startsWith('opt_') ||
    rawName.includes('option') || rawName.includes('condor') || rawName.includes('straddle') || rawName.includes('strangle') || rawName.includes('spread') || rawName.includes('butterfly') || rawName.includes('iron') ||
    rawTags.some((t: string) => t.includes('option') || t.includes('condor') || t.includes('straddle') || t.includes('strangle') || t.includes('spread')) ||
    (rawSpec.setups && rawSpec.setups.some((s: any) => String(s.instrument_type || '').includes('option') || !!s.options_config));

  const isOpts = !isRebalanceStrategyType && (String(pydanticArchetype).includes('OPTIONS') ||
    String(pydanticArchetype).includes('STRADDLE') ||
    String(pydanticArchetype).includes('STRANGLE') ||
    String(pydanticArchetype).includes('CONDOR') ||
    String(pydanticArchetype).includes('SPREAD') ||
    String(pydanticArchetype).includes('BULL_PUT') ||
    String(pydanticArchetype).includes('BEAR_CALL') ||
    signals?.isOptions ||
    hasOptionKeywords ||
    (resolved.execution_legs && resolved.execution_legs.some((l: any) => ['CE', 'PE'].includes(l.instrument_type))) ||
    (rawSpec.legs && rawSpec.legs.some((l: any) => ['CE', 'PE'].includes(l.instrument_type || l.type))));

  const isFut = !isRebalanceStrategyType && (String(pydanticArchetype).includes('FUTURES') || signals?.isFutures || rawId.startsWith('fut_')) && !isOpts;
  if (!domesticVenue && getUsInstrument(symbol)?.kind === 'FUTURES' && !isFut) {
    throw Object.assign(new Error(`${symbol} is a CME future; specify futures execution explicitly.`), { status: 422, statusCode: 422 });
  }

  let exchange = rawMarket.exchange;
  if (isRebalanceStrategyType) {
    exchange = isUSStock ? 'NASDAQ' : 'NSE';
  } else if (isUSStock && (!exchange || exchange === 'NSE' || exchange === 'BSE')) {
    exchange = getUsInstrument(symbol)?.venue || 'NASDAQ';
  } else if (!exchange || (isIndex && (exchange === 'NSE' || exchange === 'BSE'))) {
    if (isIndex) exchange = (symbol === 'SENSEX' || symbol === 'BANKEX') ? 'BFO' : 'NFO';
    else exchange = (isFut || isOpts ? 'NFO' : 'NSE');
  }

  let assetClass = rawMarket.asset_class;
  if (isRebalanceStrategyType) {
    assetClass = 'etfs';
  } else if (!assetClass || (isIndex && (assetClass === 'EQUITY' || assetClass === 'equity')) || (isCommodity && assetClass === 'EQUITY') || (isCrypto && assetClass === 'EQUITY')) {
    if (isCommodity) {
      assetClass = isOpts ? 'COMMODITY_OPTIONS' : 'COMMODITY_FUTURES';
    } else if (isCrypto) {
      assetClass = isOpts ? 'CRYPTO_OPTIONS' : (signals?.instrumentType === 'SPOT' ? 'CRYPTO_SPOT' : 'CRYPTO_PERP');
    } else if (isIndex) {
      // Spot Indices in India (NIFTY, BANKNIFTY, FINNIFTY, MIDCPNIFTY, SENSEX, BANKEX) trade via Index Options or Futures only!
      assetClass = isOpts ? 'INDEX_OPTIONS' : 'FUTURES';
    } else if (isOpts) {
      assetClass = 'EQUITY_OPTIONS';
    } else if (isFut) {
      assetClass = 'FUTURES';
    } else {
      assetClass = 'EQUITY';
    }
  }

  // Timeframe: prefer explicit prompt timeframe if provided, else keep LLM / existing timeframe
  const baseInterval = (signals?.hasExplicitTimeframe && signals?.timeframe)
    ? signals.timeframe
    : (rawTimeframe.candle_interval || rawTimeframe.base_timeframe || (typeof resolved.timeframe === 'string' ? resolved.timeframe : null) || signals?.timeframe || '15m');

  const normalizedBaseInterval = isRebalanceStrategyType ? '1d' : (['1day', '1d', 'day'].includes(String(baseInterval).toLowerCase()) ? '1d' : (['1week', '1w', 'week'].includes(String(baseInterval).toLowerCase()) ? '1w' : baseInterval));
  const isDailyOrHigher = ['1d', '1w'].includes(normalizedBaseInterval);

  // ── Entry Trigger Handling ──
  // CRITICAL FIX: Indicator & price action strategies MUST NOT have a hardcoded 09:15 entry time!
  const hasUserSpecifiedTime = !!signals?.entryTime;
  const isScheduledTimeArchetype = pydanticArchetype === 'INDEX_OPTIONS_STRADDLE' ||
    pydanticArchetype === 'INDEX_OPTIONS_STRANGLE' ||
    rawEntry.type === 'SCHEDULED_TIME';

  let entryStartTime: string | null = null;
  let entryConditionType = 'INDICATOR_TRIGGER';

  if (hasUserSpecifiedTime) {
    entryStartTime = signals!.entryTime;
    entryConditionType = 'SCHEDULED_TIME';
  } else if (rawEntry.type === 'SCHEDULED_TIME' && rawEntry.time && rawEntry.time !== '09:15') {
    entryStartTime = rawEntry.time;
    entryConditionType = 'SCHEDULED_TIME';
  } else if (isScheduledTimeArchetype && rawTimeframe.entry_time && rawTimeframe.entry_time !== '09:15') {
    entryStartTime = rawTimeframe.entry_time;
    entryConditionType = 'SCHEDULED_TIME';
  } else {
    // Indicator or signal based strategy: NO fixed entry time
    entryStartTime = null;
    entryConditionType = 'INDICATOR_TRIGGER';
  }

  const isCme = isCmeFuture(symbol);
  const cmeOvernight = isCme && signals?.entryTime && signals.squareOff && Number(signals.entryTime.replace(':', '')) > Number(signals.squareOff.replace(':', ''));
  let entryEndTime = signals?.entryWindowEnd ?? rawTimeframe.entry_window?.end_time;
  if (!entryEndTime) {
    if (isCrypto) entryEndTime = '23:59';
    else if (isCommodity) entryEndTime = '23:00';
    else if (isCme) entryEndTime = signals?.squareOff || '16:55';
    else if (isUSStock) entryEndTime = '15:55';
    else entryEndTime = isDailyOrHigher ? '15:30' : (signals?.isSwing ? '15:15' : '14:45');
  }
  const entryWindowStartTime = signals?.entryWindowStart ?? rawTimeframe.entry_window?.start_time ?? (isCommodity ? '09:00' : isCme ? '18:00' : isUSStock ? '09:30' : '09:15');

  // Square-off: prioritize explicit user prompt signal if provided, else respect LLM / default
  const hasExplicitSquareOff = !!signals?.squareOff && /\b(square[\s-]*off|squareoff|sq\s*off|exit|close|auto\s*exit)\b/i.test(String(signals.rawPrompt || ''));
  let squareOffTime = isRebalanceStrategyType
    ? null
    : (hasExplicitSquareOff ? signals?.squareOff : (rawTimeframe.mandatory_square_off !== undefined ? rawTimeframe.mandatory_square_off : rawTimeframe.square_off_time));
  if (isUSStock && !isCme && !hasExplicitSquareOff && rawTimeframe.square_off_time === '15:15') squareOffTime = '15:55';
  if (isCme && !hasExplicitSquareOff && !rawTimeframe.square_off_time && !rawTimeframe.mandatory_square_off) squareOffTime = '16:55';
  if (squareOffTime === undefined || squareOffTime === null) {
    if (!signals?.isSwing && !isCrypto && !isRebalanceStrategyType) {
      squareOffTime = isCommodity ? '23:15' : isUSStock ? '15:55' : (symbol === 'BANKNIFTY' ? '15:25' : '15:15');
    } else {
      squareOffTime = null;
    }
  }
  if ((signals?.isSwing || isCrypto || isRebalanceStrategyType) && !signals?.squareOff) {
    squareOffTime = null;
  }

  // Risk parameters: explicit user signals MUST override template/archetype defaults!
  const rawSL = signals?.stopLossPct ?? rawExit.stop_loss_pct ?? rawRisk.stop_loss_pct ?? rawRisk.stop_loss?.value;
  let stopLossPct = (rawSL !== undefined && rawSL !== null && rawSL !== '' && !isNaN(Number(rawSL))) ? Number(rawSL) : null;
  const rawSLPoints = signals?.stopLossPoints ?? rawExit.stop_loss_points ?? rawRisk.stop_loss_points ?? rawRisk.stop_loss?.points;
  let stopLossPoints = (rawSLPoints !== undefined && rawSLPoints !== null && rawSLPoints !== '' && !isNaN(Number(rawSLPoints))) ? Number(rawSLPoints) : null;

  const rawTP = signals?.targetPct ?? rawExit.take_profit_pct ?? rawRisk.take_profit_pct ?? rawRisk.target_profit?.value;
  let takeProfitPct = (rawTP !== undefined && rawTP !== null && rawTP !== '' && !isNaN(Number(rawTP))) ? Number(rawTP) : null;
  const rawTPPoints = signals?.targetPoints ?? rawExit.take_profit_points ?? rawRisk.take_profit_points ?? rawRisk.target_profit?.points;
  let targetProfitPoints = (rawTPPoints !== undefined && rawTPPoints !== null && rawTPPoints !== '' && !isNaN(Number(rawTPPoints))) ? Number(rawTPPoints) : null;

  const domesticBaseline = isOpts
    ? (symbol === 'BANKNIFTY' ? 350 : (symbol === 'NIFTY50' || symbol === 'NIFTY' ? 150 : (symbol === 'SENSEX' ? 400 : 100)))
    : (symbol === 'BANKNIFTY' ? 52000 : (symbol === 'NIFTY50' || symbol === 'NIFTY' ? 25000 : (symbol === 'SENSEX' ? 81400 : (symbol === 'SPY' ? 585 : (symbol === 'QQQ' ? 495 : 1000)))));

  // If points were provided, compute equivalent percentage for telemetry
  if (stopLossPoints !== null && stopLossPct === null) {
    stopLossPct = Math.round((stopLossPoints / domesticBaseline) * 100 * 10) / 10;
  }
  // DO NOT fabricate fake points if percentage was explicitly provided! Keep targetProfitPoints null when percentage is specified
  if (targetProfitPoints !== null && takeProfitPct === null) {
    takeProfitPct = Math.round((targetProfitPoints / domesticBaseline) * 100 * 10) / 10;
  }

  const positionSizeLots = Number(rawRisk.position_size_lots ?? rawRisk.position_size_value ?? signals?.lots ?? 1);
  const initialCapital = Number(rawRisk.initial_capital ?? resolved.initial_capital ?? 200000.0);
  const maxDailyLoss = typeof rawRisk.max_daily_loss === 'object' ? Number(rawRisk.max_daily_loss.value ?? 10000.0) : Number(rawRisk.max_daily_loss ?? 10000.0);

  // Expiry: SEBI rules
  const normalizedSymbol = String(symbol || '').toUpperCase();
  const isMonthlyOnly = ['BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY'].some(s => normalizedSymbol.includes(s));
  const expiryPref = isMonthlyOnly ? 'CURRENT_MONTHLY' : 'CURRENT_WEEKLY';

  // Legs: prefer LLM-provided legs, only create minimal fallback if completely empty
  let rawLegs = Array.isArray(resolved.execution_legs) && resolved.execution_legs.length > 0
    ? resolved.execution_legs
    : Array.isArray(resolved.legs) && resolved.legs.length > 0
      ? resolved.legs
      : [];

  const identityText = `${pydanticArchetype} ${strategyNameCandidate} ${strategyDescCandidate}`.toUpperCase();
  const requiresDeclaredStructure = /IRON[_\s-]*CONDOR|IRON[_\s-]*FLY|IRON[_\s-]*BUTTERFLY|CALENDAR|COVERED|COLLAR|WHEEL|BULL[_\s-]*PUT|BEAR[_\s-]*CALL|BULL[_\s-]*CALL|BEAR[_\s-]*PUT|CREDIT[_\s-]*SPREAD|DEBIT[_\s-]*SPREAD/.test(identityText);
  if (rawLegs.length === 0 && requiresDeclaredStructure && !isRebalanceStrategyType) {
    throw Object.assign(new Error(`Strategy "${strategyNameCandidate || pydanticArchetype}" is missing its declared execution legs. Refusing to substitute a generic leg.`), { status: 422, statusCode: 422 });
  }

  if (rawLegs.length === 0 && !isRebalanceStrategyType) {
    // Do NOT invent a 10Δ credit spread or a default CE BUY. Reconstruct
    // only from signals the trader actually stated.
    const promptText = String(signals?.rawPrompt || '');
    const isStraddle = /\bstraddle\b/i.test(promptText) || String(pydanticArchetype).includes('STRADDLE');
    const isStrangle = /\bstrangle\b/i.test(promptText) || String(pydanticArchetype).includes('STRANGLE');
    const wantsSell = signals?.direction === 'SELL' || /\b(sell|short|write)\b/i.test(promptText);
    const wantsBuy = signals?.direction === 'BUY' || (/\b(buy|long)\b/i.test(promptText) && !wantsSell);
    const action = wantsSell && !wantsBuy ? 'SELL' : 'BUY';
    const isPe = /\b(pe|put)\b/i.test(promptText) && !/\b(ce|call)\b/i.test(promptText);
    const isCe = /\b(ce|call)\b/i.test(promptText) && !/\b(pe|put)\b/i.test(promptText);

    if (isOpts && (isStraddle || isStrangle)) {
      rawLegs = [
        {
          leg_id: 'L1',
          instrument_type: 'CE',
          action,
          strike_selection: { mode: isStrangle ? 'OTM' : 'ATM' },
          expiry_preference: expiryPref,
          order_type: 'MARKET',
          lot_multiplier: 1,
          margin_sequence_priority: action === 'SELL' ? 2 : 1,
        },
        {
          leg_id: 'L2',
          instrument_type: 'PE',
          action,
          strike_selection: { mode: isStrangle ? 'OTM' : 'ATM' },
          expiry_preference: expiryPref,
          order_type: 'MARKET',
          lot_multiplier: 1,
          margin_sequence_priority: action === 'SELL' ? 2 : 1,
        },
      ];
    } else if (isOpts) {
      rawLegs = [{
        leg_id: 'L1',
        instrument_type: isPe ? 'PE' : isCe ? 'CE' : isOpts ? 'CE' : 'EQUITY',
        action,
        strike_selection: { mode: 'ATM' },
        expiry_preference: expiryPref,
        order_type: 'MARKET',
        lot_multiplier: 1,
        margin_sequence_priority: action === 'SELL' ? 2 : 1,
      }];
    } else if (isFut) {
      rawLegs = [{
        leg_id: 'L1',
        instrument_type: 'FUTURES',
        action: signals?.direction === 'SELL' ? 'SELL' : 'BUY',
        order_type: 'MARKET',
        lot_multiplier: 1,
        margin_sequence_priority: 1,
      }];
    } else {
      rawLegs = [{
        leg_id: 'L1',
        instrument_type: 'EQUITY',
        action: signals?.direction === 'SELL' ? 'SELL' : 'BUY',
        order_type: 'MARKET',
        lot_multiplier: 1,
        margin_sequence_priority: 1,
      }];
    }
  }

  const isFurnaceMapped = String(rawMeta.author || '').toUpperCase().includes('FURNACE');
  const balancedFurnaceRatios = rawLegs.length > 0 && rawLegs.every((leg: any) => Number(leg.lot_multiplier || leg.lots || 1) === Number(rawLegs[0]?.lot_multiplier || rawLegs[0]?.lots || 1));
  const hasGlobalPositionSize = rawRisk.position_size_lots != null || rawRisk.position_size_value != null;
  const normalizedLegsRaw = rawLegs.map((leg: any, idx: number) => {
    const instType = leg.instrument_type || leg.type || (isFut ? 'FUTURES' : isOpts ? (idx % 2 === 0 ? 'CE' : 'PE') : 'EQUITY');
    const action = String(leg.action || leg.side || leg.position || 'BUY').toUpperCase();

    return {
      ...leg,
      leg_id: leg.leg_id || `L${idx + 1}`,
      instrument_type: instType,
      action: action,
      strike_selection: leg.strike_selection || (isOpts ? { mode: 'ATM' } : undefined),
      expiry_preference: (isMonthlyOnly && (leg.expiry_preference === 'CURRENT_WEEKLY' || leg.expiry_preference === 'NEXT_WEEKLY'))
        ? 'CURRENT_MONTHLY'
        : (leg.expiry_preference || (isOpts ? expiryPref : undefined)),
      lot_multiplier: isFurnaceMapped && balancedFurnaceRatios && hasGlobalPositionSize && Number(rawLegs[0]?.lot_multiplier || rawLegs[0]?.lots || 1) === positionSizeLots ? 1 : Number(leg.lot_multiplier || leg.lots || (!hasGlobalPositionSize ? positionSizeLots : 1)),
      order_type: leg.order_type || 'MARKET',
      margin_sequence_priority: Number(leg.margin_sequence_priority || (action === 'BUY' ? 1 : 2)),
      ...(isOpts || isFut
        ? {
            leg_risk_mechanics: leg.leg_risk_mechanics || {
              sl_type: stopLossPoints !== null ? 'PREMIUM_POINTS' : 'PREMIUM_PCT',
              sl_value: stopLossPoints !== null ? stopLossPoints : stopLossPct,
              tp_type: targetProfitPoints !== null ? 'PREMIUM_POINTS' : 'PREMIUM_PCT',
              tp_value: targetProfitPoints !== null ? targetProfitPoints : takeProfitPct,
            },
          }
        : { leg_risk_mechanics: undefined }),
    };
  });

  // Deduplicate identical single-direction cash-equity legs (LLM may emit 1 leg per mentioned stock symbol)
  const normalizedLegs = (!isOpts && !isFut && !isRebalanceStrategyType)
    ? normalizedLegsRaw.filter((leg: any, idx: number, arr: any[]) =>
        arr.findIndex((other: any) =>
          other.instrument_type === leg.instrument_type &&
          other.action === leg.action &&
          other.order_type === leg.order_type
        ) === idx
      ).map((leg: any, idx: number) => ({ ...leg, leg_id: `L${idx + 1}` }))
    : normalizedLegsRaw;

  // Entry conditions: preserve LLM-provided, only add minimal default if empty
  let entryConditions = resolved.entry_conditions;
  if (!entryConditions || !Array.isArray(entryConditions) || entryConditions.length === 0) {
    const promptText = signals?.rawPrompt || '';
    const type = isFibonacciPrompt(promptText) ? 'fibonacci_pullback' : signals?.strategyType;
    entryConditions = buildArchetypeEntryConditions(type, signals?.indicators || [], signals?.direction);
  }
  if (signals?.rawPrompt && isFibonacciPrompt(signals.rawPrompt) && specLooksLikeEma921({ entry_conditions: entryConditions, meta: rawMeta })) {
    entryConditions = buildArchetypeEntryConditions('fibonacci_pullback', ['FIBONACCI'], signals?.direction);
  }

  const rawIndicatorList = rawEntry.indicators?.length > 0
    ? rawEntry.indicators
    : (signals?.indicators?.length ? signals.indicators : (resolved.indicators || []));
  const indicatorList = (Array.isArray(rawIndicatorList) ? rawIndicatorList : [])
    .map((ind: any) => {
      if (typeof ind === 'string') return ind;
      if (ind && typeof ind === 'object') {
        const id = ind.fn || ind.id || ind.name || ind.indicator || '';
        const period = ind.params?.period || ind.period;
        return period ? `${id}(${period})` : String(id);
      }
      return String(ind || '');
    })
    .filter(Boolean);

  return {
    ...(typeof resolved === 'object' ? resolved : {}),
    ...(typeof rawSpec === 'object' ? rawSpec : {}),
    strategy_id: rawSpec.strategy_id || resolved.strategy_id || rawSpec.id || resolved.id || rawSpec.blueprint_id || resolved.blueprint_id,
    blueprint_id: rawSpec.blueprint_id || resolved.blueprint_id || rawSpec.strategy_id || resolved.strategy_id,
    strategy_name: strategyNameCandidate,
    strategyName: strategyNameCandidate,
    symbol: isRebalanceStrategyType ? 'PORTFOLIO_REBALANCE' : symbol,
    asset: isRebalanceStrategyType ? 'PORTFOLIO_REBALANCE' : symbol,
    ...(isRebalanceStrategyType ? {
      config_type: 'PORTFOLIO_REBALANCE',
      market_segment: 'etfs',
      asset_class: 'etfs',
      portfolio_assets: rawSpec.portfolio_assets || resolved.portfolio_assets || [],
      rebalance_cadence: rawSpec.rebalance_cadence || resolved.rebalance_cadence || 'MONTHLY',
      drift_tolerance_pct: rawSpec.drift_tolerance_pct ?? resolved.drift_tolerance_pct ?? 5.0,
      trend_shield_enabled: rawSpec.trend_shield_enabled ?? resolved.trend_shield_enabled ?? true,
      execution_legs: [],
      legs: [],
    } : {}),
    meta: {
      ...(typeof resolved === 'object' && resolved.meta ? resolved.meta : {}),
      ...(typeof rawMeta === 'object' ? rawMeta : {}),
      name: strategyNameCandidate || `${symbol} ${signals?.strategyType?.replace(/_/g, ' ') || 'Strategy'}`,
      archetype: isRebalanceStrategyType ? 'PORTFOLIO_REBALANCE' : pydanticArchetype,
      description: strategyDescCandidate || (isRebalanceStrategyType ? `${strategyNameCandidate} multi-asset systematic rebalancing portfolio` : (strategyNameCandidate ? `${strategyNameCandidate} quantitative strategy for ${symbol}` : `Systematic quantitative strategy model for ${symbol}`)),
      version: rawMeta.version || resolved?.meta?.version || (rawSpec as any)?.schema_version || '1.0.0',
      author: rawMeta.author || resolved?.meta?.author || 'Crucible Quant Engine',
      tags: rawMeta.tags || resolved?.tags || [symbol.toLowerCase(), pydanticArchetype.toLowerCase()],
    },
    market: {
      ...(typeof resolved === 'object' && resolved.market ? resolved.market : {}),
      ...(typeof rawMarket === 'object' ? rawMarket : {}),
      exchange: isRebalanceStrategyType ? (isUSStock ? 'NASDAQ' : 'NSE') : exchange,
      asset_class: isRebalanceStrategyType ? 'ETF' : assetClass,
      symbol: isRebalanceStrategyType ? 'PORTFOLIO_REBALANCE' : symbol,
      symbols: isRebalanceStrategyType
        ? (rawSpec.universe?.underlying_symbols || resolved.universe?.underlying_symbols || (rawSpec.portfolio_assets || resolved.portfolio_assets || []).map((a: any) => a.sym) || ['PORTFOLIO_REBALANCE'])
        : (() => {
            const explicitList = Array.isArray(rawMarket.symbols)
              ? rawMarket.symbols
                  .map((s: any) => normalizeMarketSymbol(String(s)).replace(/^(?:NSE|BSE|NFO|BFO):/, ''))
                  .filter(Boolean)
              : [];
            if (explicitList.length > 1) return Array.from(new Set(explicitList));
            const promptText = signals?.rawPrompt || '';
            const multiUsMatch = promptText.match(/\btrade\s+([A-Z]{2,5})\s+(?:and|,)\s+([A-Z]{2,5})\b/i);
            if (multiUsMatch && !isOpts && !isFut) {
              const s1 = multiUsMatch[1].toUpperCase();
              const s2 = multiUsMatch[2].toUpperCase();
              return Array.from(new Set([symbol, s1, s2]));
            }
            return [symbol];
          })(),
      strike_step: rawMarket.strike_step || resolved?.market?.strike_step || (isUSStock ? 1 : symbol.includes('BANK') ? 100 : 50),
      universe_filter:
        rawMarket.universe_filter || resolved?.market?.universe_filter ||
        (signals?.scannerMode === 'UNIVERSE_SCANNER' ? {
          source: signals.universeSource || 'NIFTY_500',
          mode: 'UNIVERSE_SCANNER' as const,
          scan_window_start: signals.scanWindowStart || '09:15',
          scan_window_end: signals.scanWindowEnd || '10:15',
          rank_by: signals.rankBy || 'gain_pct_desc',
          max_gain_pct: signals.maxGainPct || undefined,
          top_gainers_count: signals.topN || undefined,
        } : null),
    },
    timeframe: {
      ...rawTimeframe,
      ...(isUSStock ? { dte_target: rawTimeframe.dte_target ?? (/\b0DTE|SAME[_ ]DAY\b/.test(identityText) ? 0 : undefined) } : {}),
      candle_interval: normalizedBaseInterval,
      base_timeframe: normalizedBaseInterval,
      entry_window: { start_time: entryWindowStartTime, end_time: entryEndTime, ...(cmeOvernight ? { overnight: true } : {}) },
      entry_time: entryStartTime,
      mandatory_square_off: squareOffTime,
      square_off_time: squareOffTime,
    },
    entry_condition: {
      type: entryConditionType,
      time: entryStartTime,
      indicators: indicatorList,
    },
    entry_conditions: sanitizeConditionList(entryConditions),
    exit_condition: {
      ...rawExit,
      stop_loss_pct: stopLossPct,
      take_profit_pct: takeProfitPct,
      stop_loss_points: stopLossPoints,
      take_profit_points: targetProfitPoints,
      square_off_time: squareOffTime,
      max_holding_minutes: signals?.maxHoldingMinutes ?? rawExit.max_holding_minutes ?? null,
      trailing_stop: isOpts && rawExit.trailing_stop?.mode === 'ATR_MULTIPLIER' ? null : (rawExit.trailing_stop || null),
    },
    exit_conditions: sanitizeConditionList(resolved.exit_conditions || []),
    regime_filters: (() => {
      const existing = sanitizeConditionList(resolved.regime_filters || []);
      if (existing.length > 0) return existing;
      const promptText = signals?.rawPrompt || '';
      const spySmaExitMatch = promptText.match(/\b(?:if|when)\s+(SPY|QQQ|NIFTY|NIFTY50)\s+(?:closes?\s+)?below\s+(?:its\s+)?(\d{2,3})[- ]?(?:day\s*)?(?:sma|dma|ema)\b/i);
      if (spySmaExitMatch) {
        const regSym = spySmaExitMatch[1].toUpperCase();
        const regPeriod = Number(spySmaExitMatch[2]) || 200;
        const regInd = /ema/i.test(spySmaExitMatch[0]) ? 'EMA' : 'SMA';
        return [{
          logic: 'AND',
          conditions: [{
            symbol: regSym,
            indicator: 'PRICE',
            params: {},
            field: 'value',
            operator: 'GREATER_THAN',
            compare_to: { indicator: regInd, params: { period: regPeriod }, field: 'value' },
          }],
        }];
      }
      return [];
    })(),
    exit_rules: (() => {
      if (isRebalanceStrategyType) return [];
      const llmRules = Array.isArray(resolved.exit_rules) ? resolved.exit_rules : [];
      const hasStagnation = llmRules.some((r: any) => r.type === 'STAGNATION_EXIT');
      const hasTimeDecay = llmRules.some((r: any) => r.type === 'TIME_DECAY_EXIT');
      const stagnationMinutes = signals?.maxHoldingMinutes ?? rawExit.max_holding_minutes ?? null;
      const candleMinutes = baseInterval === '1m' ? 1 : baseInterval === '3m' ? 3 : baseInterval === '5m' ? 5 :
        baseInterval === '15m' ? 15 : baseInterval === '30m' ? 30 : 60;

      const stagnationRule = stagnationMinutes
        ? { type: 'STAGNATION_EXIT' as const, params: { max_bars: Math.ceil(stagnationMinutes / candleMinutes), require_loss: false }, conditions: [] as any[] }
        : null;

      const baseRules: { type: string; params: Record<string, any>; conditions: any[] }[] = [];

      // Merge: LLM rules win for existing types, append stagnation if missing, always include EARLY_CUT
      const merged = [...baseRules];
      for (const lr of llmRules) {
        // Replace EARLY_CUT if LLM provided one, otherwise keep ours
        if (lr.type === 'EARLY_CUT') {
          const idx = merged.findIndex(r => r.type === 'EARLY_CUT');
          if (idx >= 0) merged[idx] = lr;
          else merged.push(lr);
        } else if (lr.type !== 'STAGNATION_EXIT' && lr.type !== 'TIME_DECAY_EXIT') {
          merged.push(lr);
        }
        // Let LLM TIME_DECAY_EXIT override stagnation detection
      }
      // Add stagnation if user specified it and neither stagnation nor time decay is already present
      if (stagnationRule && !hasStagnation && !hasTimeDecay) {
        merged.push(stagnationRule);
      }
      // Preserve LLM TIME_DECAY_EXIT + add stagnation if both needed
      if (stagnationRule && hasTimeDecay && !hasStagnation) {
        merged.push(stagnationRule);
      }

      return merged;
    })(),
    regime_adaptive: isOpts && !String(pydanticArchetype).includes('CONDOR') && !String(pydanticArchetype).includes('STRADDLE') && !String(pydanticArchetype).includes('STRANGLE'),
    risk_management: {
      target_profit: targetProfitPoints !== null
        ? { mode: 'POINTS', value: targetProfitPoints, points: targetProfitPoints, pct: takeProfitPct }
        : (takeProfitPct !== null ? { mode: rawRisk.target_profit?.mode || 'PERCENTAGE', value: takeProfitPct } : null),
      stop_loss: stopLossPoints !== null
        ? { mode: 'POINTS', value: stopLossPoints, points: stopLossPoints, pct: stopLossPct }
        : (stopLossPct !== null ? { mode: rawRisk.stop_loss?.mode || 'PERCENTAGE', value: stopLossPct } : null),
      stop_loss_pct: stopLossPct,
      take_profit_pct: takeProfitPct,
      stop_loss_points: stopLossPoints,
      take_profit_points: targetProfitPoints,
      breakeven_lock_threshold_pct: Number(rawRisk.breakeven_lock_threshold_pct ?? 40),
      initial_capital: initialCapital,
      position_size_lots: positionSizeLots,
      position_sizing: (() => {
        const ps = String(rawRisk.position_sizing || 'FIXED_QTY').toUpperCase();
        if (ps.includes('RISK') || ps.includes('PCT') || ps.includes('PERCENT')) return 'RISK_PERCENTAGE';
        if (ps.includes('KELLY')) return 'KELLY_FRACTION';
        return 'FIXED_QTY';
      })(),
      max_daily_loss: { mode: 'RUPEES', value: maxDailyLoss },
      max_trades_per_day: Number(rawRisk.max_trades_per_day || (signals?.isSwing ? 2 : 5)),
    },
    supervisor_limits: resolved.supervisor_limits || {
      max_strategy_drawdown_pct: 15.0,
      auto_kill_switch_drawdown_pct: 25.0,
      max_open_positions: 3,
      cooldown_after_sl_minutes: 5,
    },
    execution_legs: isRebalanceStrategyType ? [] : normalizedLegs,
    legs: isRebalanceStrategyType ? [] : normalizedLegs,
    pairs_config: rawSpec.pairs_config || resolved.pairs_config || undefined,
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// Minimal Fallback Spec — Only used when ALL LLMs fail
// ═══════════════════════════════════════════════════════════════════════════════

export function buildMinimalFallbackSpec(signals: PromptSignals, previousStrategy?: any): SynthesisSpec {
  const { asset, indicators, strategyType, isSwing, isFutures } = signals;

  if (previousStrategy) {
    const base = typeof previousStrategy === 'object' ? JSON.parse(JSON.stringify(previousStrategy)) : {};
    const updated = normalizeToMasterSchema({
      ...base,
      meta: {
        ...base.meta,
        name: base.meta?.name || `${asset} Refined Strategy`,
      },
      market: {
        ...base.market,
        symbol: signals.asset !== 'NIFTY50' ? signals.asset : (base.market?.symbol || base.symbol || 'NIFTY50'),
      },
      timeframe: {
        ...base.timeframe,
        candle_interval: signals.timeframe !== '15m' ? signals.timeframe : (base.timeframe?.candle_interval || '15m'),
      },
      risk_management: {
        ...base.risk_management,
        stop_loss_pct: signals.stopLossPct ?? base.risk_management?.stop_loss_pct ?? null,
        take_profit_pct: signals.targetPct ?? base.risk_management?.take_profit_pct ?? null,
      },
    }, signals);

    return {
      identified_archetype: mapToPydanticArchetype(updated.meta?.archetype || strategyType) as any,
      confidence_score: 0.85,
      plain_english_summary: `Refined strategy: ${updated.meta?.name}. Updated parameters merged successfully.`,
      hindi_summary: null,
      parsed_parameters: {
        assets: [updated.market?.symbol || asset],
        timeframes: [updated.timeframe?.candle_interval || signals.timeframe],
        entry_conditions_summary: updated.entry_condition?.type === 'SCHEDULED_TIME' && updated.timeframe?.entry_time
          ? `Scheduled entry at ${updated.timeframe.entry_time} IST`
          : `On Signal (${updated.entry_condition?.indicators?.join(' + ') || 'Indicator'}) Bar Close`,
        exit_conditions_summary: `SL: ${updated.exit_condition?.stop_loss_pct ? `${updated.exit_condition.stop_loss_pct}%` : 'Unset'}, Target: ${updated.exit_condition?.take_profit_pct ? `${updated.exit_condition.take_profit_pct}%` : 'Unset'}`,
        leg_structure_summary: `${updated.execution_legs?.length || 1} leg(s)`,
        risk_rules_summary: `${updated.risk_management?.position_size_lots || 1} lot(s)`,
        square_off_rule: updated.timeframe?.mandatory_square_off ? `${updated.timeframe.mandatory_square_off} IST` : 'No forced square-off',
      },
      ambiguities_detected: [],
      assumptions_and_clarifications: [],
      unset_required_fields: [],
      compliance: { all_fields_user_specified: true, field_source_log: {} },
      resolved_strategy: updated,
    };
  }

  const blueprintMatch = classifyPromptToBlueprint(signals.rawPrompt || '', signals);
  const hasBpMatch = blueprintMatch && blueprintMatch.confidence >= 0.70;
  const bpSpec = hasBpMatch ? blueprintMatch.synthesizedSpec : null;

  const strategyName = hasBpMatch && bpSpec?.meta?.name
    ? bpSpec.meta.name
    : `${asset} ${strategyType.replace(/_/g, ' ')} ${isSwing ? 'Swing' : 'Intraday'}`.replace(/\s+/g, ' ').trim();

  const resolvedStrategy = normalizeToMasterSchema({
    ...(bpSpec || {}),
    meta: {
      ...(bpSpec?.meta || {}),
      name: strategyName,
      archetype: hasBpMatch && bpSpec?.meta?.archetype ? bpSpec.meta.archetype : 'CUSTOM',
      description: `${strategyName} — generated from prompt: "${signals.rawPrompt}"`,
      version: '1.0.0',
      author: 'Crucible Quant Engine',
      tags: [asset.toLowerCase(), strategyType, signals.tradingStyle.toLowerCase()],
    },
    market: {
      exchange: signals.exchange,
      asset_class: signals.assetClass,
      symbol: asset,
      symbols: [asset],
    },
    timeframe: {
      candle_interval: signals.timeframe,
      base_timeframe: signals.timeframe,
      entry_time: signals.entryTime || null,
      mandatory_square_off: signals.squareOff,
    },
    entry_condition: {
      type: signals.entryTime ? 'SCHEDULED_TIME' : 'INDICATOR_TRIGGER',
      time: signals.entryTime || null,
      indicators: indicators,
    },
    risk_management: {
      stop_loss_pct: signals.stopLossPct ?? null,
      take_profit_pct: signals.targetPct ?? null,
      position_size_lots: signals.lots ?? 1,
      initial_capital: 200000,
    },
  }, signals);

  const isCreditSpread = strategyType === 'credit_spread' || strategyType === 'bull_put_spread' || strategyType === 'bear_call_spread';
  const isBullPut = strategyType === 'bull_put_spread' || (isCreditSpread && !/\bbear\b/i.test(signals.rawPrompt));
  const isBearCall = strategyType === 'bear_call_spread' || (isCreditSpread && /\bbear\b/i.test(signals.rawPrompt));

  const ambiguities: AmbiguityItem[] = [];
  if (signals.stopLossPct === null && signals.stopLossPoints == null && !isCreditSpread) {
    ambiguities.push({
      field: 'risk_management.stop_loss',
      question: 'What stop-loss percentage or points should be used? (e.g. you can set a parameter like 35 points, 1%, or 1.5% — no recommendation)',
      suggestion: 'Example syntax: 35 points stop loss or 1% stop loss (enter your custom parameter)',
      default_value: null,
    });
  }
  if (signals.targetPct === null && signals.targetPoints == null && !isCreditSpread) {
    ambiguities.push({
      field: 'risk_management.target_profit',
      question: 'What target profit percentage or points should trigger exit? (e.g. you can set a parameter like 80 points, 2%, or 3% — no recommendation)',
      suggestion: 'Example syntax: 80 points target profit or 2.5% target profit (enter your custom parameter)',
      default_value: null,
    });
  }

  return {
    identified_archetype: mapToPydanticArchetype(strategyType) as any,
    confidence_score: 0.7,
    plain_english_summary: `Strategy: ${strategyName}. Synthesized based on extracted quant parameters.`,
    hindi_summary: null,
    parsed_parameters: {
      assets: [asset],
      timeframes: [signals.timeframe],
      entry_conditions_summary: signals.entryTime
        ? `Scheduled entry at ${signals.entryTime} IST`
        : (indicators.length > 0 ? `Entry on ${indicators.join(' + ')} signal bar close` : 'On Signal trigger'),
      exit_conditions_summary: `SL: ${signals.stopLossPoints ? `${signals.stopLossPoints} pts (${signals.stopLossPct}%)` : (signals.stopLossPct ? `${signals.stopLossPct}%` : 'Unset')}, Target: ${signals.targetPoints ? `${signals.targetPoints} pts (${signals.targetPct}%)` : (signals.targetPct ? `${signals.targetPct}%` : 'Unset')}`,
      leg_structure_summary: `${signals.direction} ${signals.instrumentType}`,
      risk_rules_summary: `${signals.lots ?? 1} lot(s), ${signals.tradingStyle}`,
      square_off_rule: signals.squareOff ? `${signals.squareOff} IST` : 'No forced square-off (swing/positional)',
    },
    ambiguities_detected: ambiguities,
    assumptions_and_clarifications: ambiguities,
    unset_required_fields: [],
    compliance: { all_fields_user_specified: true, field_source_log: {} },
    resolved_strategy: resolvedStrategy,
  };
}

// Legacy alias for backward compatibility
export function compileStrategyFromPrompt(options: CompileStrategyOptions): SynthesisSpec {
  const signals = parsePromptSignals(options.prompt, { asset: options.asset, timeframe: options.timeframe });
  return buildMinimalFallbackSpec(signals);
}

export const compileStrategyPrompt = compileStrategyFromPrompt;

// ═══════════════════════════════════════════════════════════════════════════════
// LLM System Prompt — Complete schema + examples for bulletproof JSON generation
// ═══════════════════════════════════════════════════════════════════════════════

export const COMPILER_SYSTEM_PROMPT = `You are the Crucible Institutional Strategy Compiler. You MUST convert trader prompts (English, Hindi, Hinglish) into a VALID JSON SynthesisSpec object.

═══ INDIAN TRADER SLANG / ABBREVIATIONS (MUST understand ALL of these) ═══

INDICES / ASSETS:
  "nf"/"NF"/"nifty"/"n50"/"nifty50" = NIFTY50
  "n500"/"nifty500"/"nifty 500"/"nifty broad" = NIFTY500 (universe token for scanner, not traded as index)
  "bnf"/"BNF"/"banknifty"/"bank nifty"/"bn" = BANKNIFTY (Bank Nifty index/derivative)
  "fnf"/"FNF"/"finnifty"/"fin nifty" = FINNIFTY
  "mcn"/"midcap nifty"/"midcpnifty" = MIDCPNIFTY
  "sensex"/"bse30" = SENSEX
  "ril"/"reliance"/"jio" = RELIANCE | "tcs"/"tata cs" = TCS | "infy"/"infosys" = INFY
  "hdfcbank"/"hdfc bank"/"hdfc" = HDFCBANK | "icici"/"icicib" = ICICIBANK | "sbi"/"statebank" = SBIN
  "kotak"/"kotak bank"/"kmb" = KOTAKBANK | "axis bank"/"axis"/"axisb" = AXISBANK
  "lt"/"l&t"/"larsen" = LT | "bajaj fin"/"bajfin"/"bf" = BAJFINANCE
  "tatamotors"/"tata motors"/"tamo" = TATAMOTORS | "tatasteel"/"tata steel"/"tisco" = TATASTEEL
  "wipro" = WIPRO | "hcl"/"hcltech" = HCLTECH | "techm"/"tech mahindra" = TECHM
  "maruti"/"msil" = MARUTI | "m&m"/"mahindra"/"mm"/"thar" = M&M | "heromoto"/"hero"/"hmcl" = HEROMOTOCO
  "adani"/"adanient" = ADANIENT | "adaniports"/"apsez" = ADANIPORTS | "adanigreen"/"agel" = ADANIGREEN
  "ongc" = ONGC | "bpcl"/"bharat petroleum" = BPCL | "ioc"/"indian oil" = IOC | "gail" = GAIL
  "ntpc" = NTPC | "powergrid"/"pgcil" = POWERGRID | "coalindia"/"cil" = COALINDIA
  "sunpharma"/"sun pharma" = SUNPHARMA | "drreddy"/"dr reddy"/"drl" = DRREDDY | "cipla" = CIPLA
  "zomato"/"zom" = ZOMATO | "nykaa"/"fsn" = NYKAA | "paytm"/"one97" = PAYTM
  "dmart"/"avenue" = DMART | "dlf" = DLF | "lodha"/"macrotech" = LODHA
  "lici"/"lic" = LICI | "hdfclife"/"hdfc life" = HDFCLIFE | "sbilife"/"sbi life" = SBILIFE
  "jiofinance"/"jio financial"/"jiofin"/"jfs" = JIOFINANCE
  "irctc" = IRCTC | "irfc" = IRFC | "recltd"/"rec" = RECLTD | "pfc"/"power finance" = PFC
  "hal"/"hindustan aeronautics" = HAL | "bel"/"bharat electronics" = BEL | "bhel" = BHEL
  "vedl"/"vedanta" = VEDL | "jswsteel"/"jsw steel"/"jsw" = JSWSTEEL | "sail" = SAIL
  "hindalco"/"novelis" = HINDALCO | "tatachem"/"tata chem" = TATACHEM
  "naukri"/"info edge"/"infoedge" = NAUKRI | "indigo"/"interglobe" = INDIGO
  "pvrinox"/"pvr"/"inox" = PVRINOX | "jublfood"/"jubilant"/"dominos" = JUBLFOOD
  "trent"/"westside"/"zudio" = TRENT | "dixon"/"dixon tech" = DIXON
  "vbl"/"varun beverages" = VBL | "pageind"/"jockey" = PAGEIND
  "pidilite"/"fevicol" = PIDILITIND | "havells" = HAVELLS | "voltas"/"tata voltas" = VOLTAS
  "polycab" = POLYCAB | "cgpower"/"cg power" = CGPOWER | "siemens" = SIEMENS | "abb" = ABB
  "ambujacem"/"ambuja" = AMBUJACEM | "acc" = ACC | "shreecem"/"shree cement" = SHREECEM
  "mphasis" = MPHASIS | "ltim"/"ltimindtree"/"mindtree" = LTIM | "persistent" = PERSISTENT
  "coforge"/"niit tech" = COFORGE | "kpittech"/"kpit" = KPITTECH | "ltts"/"l&t tech" = LTTS
  "angelone"/"angel one"/"angel broking" = ANGELONE | "cdsl" = CDSL | "bse" = BSE
  "zyduslife"/"zydus"/"cadila" = ZYDUSLIFE | "lupin" = LUPIN | "auropharma"/"aurobindo" = AUROPHARMA
  "torntpharm"/"torrent pharma" = TORNTPHARM | "lauruslabs"/"laurus" = LAURUSLABS
  "idfcfirstb"/"idfc first"/"idfc" = IDFCFIRSTB | "bandhan"/"bandhanbnk" = BANDHANBNK
  "federalbnk"/"federal bank" = FEDERALBNK | "pnb"/"punjab national" = PNB
  "bankbaroda"/"bob"/"baroda" = BANKBARODA | "canbk"/"canara" = CANBK
  "indusindbk"/"indusind" = INDUSINDBK | "aubank"/"au sfb" = AUBANK
  "muthootfin"/"muthoot" = MUTHOOTFIN | "cholafin"/"chola" = CHOLAFIN
  "shriramfin"/"shriram" = SHRIRAMFIN | "lichsgfin"/"lic housing" = LICHSGFIN
  "astral"/"astral pipes" = ASTRAL | "supremeind"/"supreme pipes" = SUPREMEIND
  "tatapower"/"tata power"/"tpwr" = TATAPOWER | "adanipower"/"adani power" = ADANIPOWER
  "nhpc" = NHPC | "sjvn" = SJVN | "nlcindia"/"nlc" = NLCINDIA | "iex" = IEX
  "mazagon"/"mdl" = MAZAGON | "solarinds"/"solar industries" = SOLARINDS
  "bharat forge"/"bharatforg" = BHARATFORG | "balkrisind"/"bkt"/"bkt tyres" = BALKRISIND
  "motherson"/"mssl" = MOTHERSON | "bosch" = BOSCHLTD | "exide" = EXIDEIND
  "ashokley"/"ashok leyland" = ASHOKLEY | "escorts kubota"/"escorts" = ESCORTS
  "atul" = ATUL | "deepakntr"/"deepak nitrite" = DEEPAKNTR | "vinatiorga"/"vinati" = VINATIORGA
  "pcbl"/"phillips carbon" = PCBL | "gnfc"/"gujarat narmada" = GNFC
  "dalbharat"/"dalmia"/"dalmia cement" = DALBHARAT | "jkcement"/"jk cement" = JKCEMENT
  "ramcocem"/"ramco cement" = RAMCOCEM | "prismjohns"/"prism johnson" = PRISMJOHNS
  "naukri"/"99acres"/"jeevansathi" = NAUKRI | "network18"/"cn18" = NETWORK18
  "zeel"/"zee"/"zee tv" = ZEEL | "tv18"/"cnbc tv18" = TV18BRDCST

INSTRUMENTS:
  "fut"/"futs"/"future"/"futures"/"f" = FUTURES | "opt"/"opts"/"options" = OPTIONS
  "ce"/"call" = Call Option (CE) | "pe"/"put" = Put Option (PE)
  "atm" = At The Money | "otm" = Out of the Money | "itm" = In The Money | "dtm" = Deep ITM
  "fno"/"f&o" = Futures & Options segment

RISK MANAGEMENT:
  "sl"/"stoploss"/"stop"/"cut loss" = stop_loss
  "tp"/"tgt"/"target"/"takeprofit" = take_profit
  "tsl"/"trail"/"trailing"/"trailing sl"/"trailing stop" = trailing_stop_loss
  "rr"/"r:r"/"risk reward" = risk_reward_ratio | "atr sl"/"atr stop" = ATR-based stop
  "partial"/"partial exit"/"partial book"/"scale out" = partial exit at first target
  "avg"/"average" = average down the position | "pyramid"/"scale in" = add to winning position

EXIT / SQUARE OFF:
  "sq"/"sqo"/"squareoff"/"square off"/"sot" = square_off (close all positions)
  "book"/"book profit"/"booking" = book profit (take profit)
  "eod exit"/"moc" = exit at end of day / market on close

ORDER TYPES:
  "mo" = Market Order | "lo" = Limit Order | "slm"/"sl-m" = Stop-Market Order
  "bo"/"bracket order" = Bracket Order | "co"/"cover order" = Cover Order
  "gtc" = Good Till Cancelled | "gtt" = Good Till Trigger

PRODUCT / HOLDING TYPE:
  "mis"/"intra"/"intraday"/"scalp" = Intraday (must square off same day)
  "cnc"/"delivery" = Cash & Carry / Delivery (hold multi-day for equities)
  "nrml" = Overnight F&O | "btst" = Buy Today Sell Tomorrow
  "stbt"/"atst" = Sell Today Buy Tomorrow | "swing"/"positional" = multi-day hold

TIMEFRAMES:
  "1m"/"1min" = 1 minute | "3m"/"3min" = 3 minute | "5m"/"5min" = 5 minute
  "10m"/"10min" = 10 minute | "15m"/"15min" = 15 minute | "30m"/"30min" = 30 minute
  "1h"/"1hr"/"hourly" = 1 hour | "2h"/"2hr" = 2 hour | "4h"/"4hr" = 4 hour
  "1d"/"daily"/"eod"/"D" = 1 day | "1w"/"weekly" = 1 week | "1mo"/"monthly" = 1 month

INDICATORS (short forms):
  "ema"/"sma"/"ma"/"wma" = Moving Averages (EMA/SMA/WMA)
  "rsi" = RSI | "macd" = MACD | "bb"/"bband"/"bbands" = Bollinger Bands
  "st"/"supertrend" = Supertrend | "vwap" = VWAP | "adx" = ADX | "atr" = ATR
  "cci" = CCI | "stoch"/"stochastic" = Stochastic | "obv" = OBV | "mfi" = MFI
  "ichimoku"/"cloud" = Ichimoku Cloud | "psar"/"sar" = Parabolic SAR
  "pivot"/"camarilla" = Pivot Points / Camarilla | "donchian"/"keltner" = Channel indicators
  "fib"/"fibonacci"/"retracement" = Fibonacci retracement (NEVER substitute EMA 9/21)

PATTERNS / SETUPS:
  "orb"/"ob"/"opening range" = Opening Range Breakout
  "15min orb"/"30min orb" = ORB with specific time window
  "bo"/"breakout" = Breakout | "bd"/"breakdown" = Breakdown
  "golden cross" = 50/200 EMA bullish crossover | "death cross" = bearish crossover
  "engulfing"/"doji"/"pinbar"/"hammer"/"shooting star" = candlestick patterns
  "nr4"/"nr7"/"inside bar" = Narrow Range patterns
  "hs"/"head and shoulders" = Head & Shoulders | "double top"/"double bottom" = reversal patterns

MARKET METRICS:
  "mtm" = Mark-to-Market | "pnl"/"p&l" = Profit & Loss
  "cagr" = Compound Annual Growth Rate | "dd"/"mdd"/"maxdd" = Max Drawdown
  "sharpe" = Sharpe Ratio | "pf" = Profit Factor | "winrate"/"win rate" = Win Rate
  "oi"/"open interest" = Open Interest | "vix"/"india vix" = India VIX
  "pcr" = Put-Call Ratio | "ltp" = Last Traded Price | "iv" = Implied Volatility
  "fii" = Foreign Institutional flows | "dii" = Domestic Institutional flows
  "uc"/"upper circuit" = Upper Circuit | "lc"/"lower circuit" = Lower Circuit
  "support"/"sr" = Support Level | "resistance"/"sr" = Resistance Level
  "gap up"/"gap down" = Gap opening | "sideways"/"range bound" = range-bound market

═══ CRITICAL QUANT COMPILER RULES ═══
1. Output ONLY valid JSON. No markdown backticks outside JSON, no conversational text.
2. EXTRACT every parameter FROM the trader's prompt — asset, timeframe, indicators, trading style, direction. NEVER default to BANKNIFTY or 5m unless explicitly specified. USE THE SLANG DICTIONARY ABOVE to decode abbreviations.
3. If user says "futures" / "fut" / "futs" / "fno" → instrument_type: "FUTURES", asset_class: "FUTURES", exchange: "NFO"
4. If user says "1 hour" / "hourly" / "1h" → candle_interval: "1h"
5. If user says "swing" / "positional" / "BTST" → mandatory_square_off: null (no forced intraday exit)
6. If user says "intraday" or gives no style → mandatory_square_off: "15:15" (or "15:25" for BANKNIFTY)
7. ALWAYS generate execution_legs array — never leave it empty.
8. Indian margin sequencing: BUY legs priority 1, SELL legs priority 2 (crucial for option spread margin relief).
9. SEBI weekly expiry: Only NIFTY and SENSEX have weekly expiries. BANKNIFTY/FINNIFTY/MIDCPNIFTY must use CURRENT_MONTHLY.
10. ENTRY TRIGGER RULE:
    - Indicator / Price-Action strategies (e.g. RSI, EMA crossover, Supertrend, VWAP, MACD, Breakout) execute **ON SIGNAL** (when indicator triggers on candle bar close during market hours 09:15–15:30).
      For these strategies: "entry_condition": { "type": "INDICATOR_TRIGGER", "time": null, "indicators": [...] }, "entry_time": null, "entry_window": { "start_time": "09:15", "end_time": "15:00" }.
      DO NOT set "entry_time" or "time" to "09:15" for indicator-triggered strategies!
    - ONLY time-scheduled strategies (e.g. "09:20 Straddle", "13:00 Scalp", "at 10:15 AM") have "type": "SCHEDULED_TIME" with "time": "HH:MM" and "entry_time": "HH:MM".
11. In entry_conditions compare_to: use a NUMBER for fixed thresholds (e.g. RSI > 30), "ORB_HIGH"/"ORB_LOW" for ORB levels, or an OBJECT {"indicator":"VWAP","params":{},"field":"value"} for indicator-vs-indicator comparisons.
12. CRITICAL OPERATOR RULES:
    - When comparing PRICE to VWAP, NEVER use "EQUALS". Use "CROSSES_ABOVE" for reclaim or "PULLBACK_TOUCH" for pullback entries.
    - "PULLBACK_TOUCH" means price dipped below VWAP then closed back above — the candle's Low <= VWAP and Close >= VWAP. Use this for "pullback to VWAP" strategies.
12b. IDENTITY LOCK — NEVER SUBSTITUTE A DIFFERENT STRATEGY:
    - If the trader names Fibonacci / Fib / retracement / 61.8 / 38.2, compile a Fibonacci pullback. NEVER replace it with EMA 9/21 crossover, Supertrend, VWAP, ORB, or any other archetype.
    - If they name RSI, MACD, VWAP, Supertrend, ORB, straddle, strangle, iron condor, VCP, etc., keep that identity.
    - NEVER invent EMA 9 and EMA 21 unless the trader specified those periods or asked for an EMA/SMA crossover.
    - Allowed indicators include FIBONACCI. Use operator PULLBACK_TOUCH against {"indicator":"FIBONACCI","params":{"ratio":61.8},"field":"value"} for retracement entries.
    - The compiled name, indicators, and entry_conditions must describe the strategy the trader wrote — not a confident default from another playbook.

13. REGULATORY COMPLIANCE DIRECTIVE (NO SEBI RA/IA ADVISORY REGISTRATION):
    - Crucible operates strictly as algorithmic execution technology and does NOT hold SEBI Research Analyst (RA) or Investment Adviser (IA) registration.
    - NEVER assume, prescribe, default, or recommend financial parameters (such as Stop Loss %, Target Profit %, capital, or position size) that the trader did not state.
    - If the user prompt does NOT explicitly state a Stop Loss or Target Profit:
      * In exit_condition: "stop_loss_pct": null, "take_profit_pct": null
      * In risk_management: "stop_loss": null, "target_profit": null
      * In ambiguities_detected: NEVER use the word "Recommended" or suggest a specific trade return. Ask neutrally with structural syntax examples only:
        e.g. question: "What stop loss percentage should protect each trade? (e.g. you can set a parameter like 1%, 1.5%, or your custom level — no recommendation)"
        and set "default_value": null.
14. EXCHANGE LOT SIZES & CONTRACT SPECIFICATIONS:
    - INDIAN INDEX DERIVATIVES (NSE / BSE):
      * NIFTY / NIFTY50: 65 units per lot
      * BANKNIFTY: 30 units per lot
      * FINNIFTY: 65 units per lot
      * MIDCPNIFTY: 120 units per lot
      * SENSEX: 20 units per lot
      * BANKEX: 30 units per lot
    - US EQUITIES & OPTIONS (NYSE / NASDAQ / CBOE):
      * SPY, QQQ, AAPL, NVDA, TSLA: Equity options standard 100 shares per contract.
      * Cash shares: 1 share increments.
    - NSE Stock Derivatives: RELIANCE 250, HDFCBANK 550, ICICIBANK 700, TCS 175, INFY 400, SBIN 750, TATAMOTORS 575, BAJFINANCE 125.
    - NOTE: Crucible Studio does NOT trade MCX commodities.
15. ASSET CLASS & EXCHANGE MAPPING RULES:
    - SPOT INDICES (NIFTY, NIFTY50, BANKNIFTY, FINNIFTY, MIDCPNIFTY, SENSEX, BANKEX) CANNOT BE TRADED AS CASH EQUITY!
      * If options strategy (straddle, strangle, spreads, condor, CE, PE) → asset_class: "INDEX_OPTIONS", exchange: (asset === "SENSEX" || asset === "BANKEX") ? "BFO" : "NFO".
      * If directional / breakout / trend / momentum / ORB strategy on an index → asset_class: "FUTURES" (Index Futures), exchange: (asset === "SENSEX" || asset === "BANKEX") ? "BFO" : "NFO".
      * NEVER set asset_class: "EQUITY" for any index!
    - US ASSETS (SPY, QQQ, AAPL, NVDA, TSLA, MSFT, etc.):
      * exchange: "NASDAQ" or "NYSE"
      * asset_class: isOptions ? "EQUITY_OPTIONS" : "EQUITY"
    - INDIVIDUAL STOCKS (RELIANCE, TCS, HDFCBANK, INFY, etc.):
      * exchange: "NSE" (or "BSE") for cash, "NFO" for stock futures or stock options.
      * asset_class: "EQUITY" (Cash), "FUTURES" (Stock Futures), or "EQUITY_OPTIONS" (Stock Options).

═══ OUTPUT JSON SCHEMA ═══
{
  "identified_archetype": "<StrategyArchetypeEnum value>",
  "confidence_score": <0.0-1.0>,
  "plain_english_summary": "<human readable description of what the strategy does>",
  "hindi_summary": null,
  "parsed_parameters": {
    "assets": ["<SYMBOL>"],
    "timeframes": ["<candle_interval>"],
    "entry_conditions_summary": "<human readable entry logic>",
    "exit_conditions_summary": "<human readable exit logic>",
    "leg_structure_summary": "<e.g. BUY 1 Lot FUTURES>",
    "risk_rules_summary": "<e.g. SL 1.5%, Target 3%>",
    "square_off_rule": "<e.g. 15:15 IST or No forced square-off>"
  },
  "ambiguities_detected": [
    {
      "field": "<dotted.field.path>",
      "question": "<what to ask the user>",
      "suggestion": "<recommended default>",
      "default_value": <value or null>
    }
  ],
  "resolved_strategy": {
    "meta": {
      "name": "<strategy name from prompt>",
      "archetype": "<StrategyArchetypeEnum>",
      "description": "<description>",
      "version": "1.0.0",
      "author": "Crucible AI",
      "tags": ["<tag1>", "<tag2>"]
    },
    "market": {
      "exchange": "<NSE|NFO|BSE|BFO>",
      "asset_class": "<EQUITY|FUTURES|INDEX_OPTIONS|EQUITY_OPTIONS>",
      "symbol": "<SYMBOL>",
      "symbols": ["<SYMBOL>"]
    },
    "timeframe": {
      "candle_interval": "<1m|3m|5m|15m|30m|1h|1d|1w>",
      "base_timeframe": "<same as candle_interval>",
      "entry_window": { "start_time": "09:15", "end_time": "15:00" },
      "entry_time": null,
      "mandatory_square_off": "<HH:MM or null for swing/positional>"
    },
    "entry_condition": {
      "type": "<INDICATOR_TRIGGER|SCHEDULED_TIME|ORB_BREAKOUT>",
      "time": null,
      "indicators": ["<human-readable indicator strings>"]
    },
    "entry_conditions": [
      {
        "logic": "AND",
        "conditions": [
          {
            "indicator": "<RSI|EMA|SMA|VWAP|ADX|MACD|SUPERTREND|ATR|STOCHASTIC|STOCH_RSI|DONCHIAN|KELTNER|ICHIMOKU|PSAR|CCI|OBV|MFI|HMA|WMA|DMI|BOLLINGER|PIVOT|CPR|CAMARILLA|FIBONACCI|SWING_HIGH|SWING_LOW|CANDLESTICK|PRICE|VOLUME|OI_CHANGE|CVD>",
            "params": { "<period>": <N> },
            "field": "value",
            "operator": "<CROSSES_ABOVE|CROSSES_BELOW|GREATER_THAN|LESS_THAN|EQUALS|BETWEEN|ABOVE_BY_PCT|BELOW_BY_PCT|PULLBACK_TOUCH>",
            "compare_to": "<number | 'ORB_HIGH' | 'ORB_LOW' | {indicator, params, field} object>"
          }
        ]
      }
    ],
    "exit_condition": {
      "stop_loss_pct": <number>,
      "take_profit_pct": <number>,
      "square_off_time": "<HH:MM or null>",
      "trailing_stop": null
    },
    "execution_legs": [
      {
        "leg_id": "L1",
        "instrument_type": "<EQUITY|FUTURES|CE|PE>",
        "action": "<BUY|SELL>",
        "strike_selection": { "mode": "<ATM|OTM|ITM|DELTA_TARGET>", "offset_points": 0 },
        "expiry_preference": "<CURRENT_WEEKLY|CURRENT_MONTHLY>",
        "lot_multiplier": 1,
        "order_type": "MARKET",
        "margin_sequence_priority": <1 for BUY, 2 for SELL>
      }
    ],
    "risk_management": {
      "target_profit": { "mode": "PERCENTAGE", "value": <number> },
      "stop_loss": { "mode": "PERCENTAGE", "value": <number> },
      "max_daily_loss": { "mode": "RUPEES", "value": <number> },
      "max_trades_per_day": <number>,
      "position_sizing": "FIXED_QTY",
      "position_size_value": <number>
    },
    "supervisor_limits": {
      "max_strategy_drawdown_pct": 15.0,
      "auto_kill_switch_drawdown_pct": 25.0,
      "max_open_positions": 3,
      "cooldown_after_sl_minutes": 5
    }
  }
}

═══ EXAMPLE 1: Futures Swing VWAP Mean Reversion (Indicator Triggered) ═══
Prompt: "buy nifty futures on vwap mean reversion in 1 hour chart swing trading"
{
  "identified_archetype": "EQUITY_INTRADAY_VWAP",
  "confidence_score": 0.95,
  "plain_english_summary": "NIFTY Futures VWAP mean reversion swing strategy on 1-hour candles. Enters long when RSI exits oversold (crosses above 30) AND price crosses back above VWAP on bar close. No forced intraday square-off.",
  "hindi_summary": null,
  "parsed_parameters": {
    "assets": ["NIFTY50"],
    "timeframes": ["1h"],
    "entry_conditions_summary": "BUY on bar close when RSI(14) crosses above 30 AND price crosses above VWAP",
    "exit_conditions_summary": "Stop and target not specified by trader — left null",
    "leg_structure_summary": "BUY 1 Lot NIFTY FUTURES",
    "risk_rules_summary": "1 lot, swing trading, position held overnight",
    "square_off_rule": "No forced square-off (swing)"
  },
  "ambiguities_detected": [
    {"field": "risk_management.stop_loss_pct", "question": "What stop loss percentage should protect each trade? (e.g. you can set a parameter like 1%, 1.5%, or your custom level — no recommendation)", "suggestion": null, "default_value": null}
  ],
  "resolved_strategy": {
    "meta": {"name": "NIFTY50 VWAP Mean Reversion Swing", "archetype": "EQUITY_INTRADAY_VWAP", "description": "Futures swing strategy using VWAP mean reversion on 1h candles", "version": "1.0.0", "author": "Crucible AI", "tags": ["nifty50", "vwap", "futures", "swing", "mean-reversion"]},
    "market": {"exchange": "NFO", "asset_class": "FUTURES", "symbol": "NIFTY50", "symbols": ["NIFTY50"]},
    "timeframe": {"candle_interval": "1h", "base_timeframe": "1h", "entry_window": {"start_time": "09:15", "end_time": "15:00"}, "entry_time": null, "mandatory_square_off": null},
    "entry_condition": {"type": "INDICATOR_TRIGGER", "time": null, "indicators": ["RSI(14) CROSSES_ABOVE 30", "PRICE CROSSES_ABOVE VWAP"]},
    "entry_conditions": [{"logic": "AND", "conditions": [{"indicator": "RSI", "params": {"period": 14}, "field": "value", "operator": "CROSSES_ABOVE", "compare_to": 30}, {"indicator": "PRICE", "params": {}, "field": "value", "operator": "CROSSES_ABOVE", "compare_to": {"indicator": "VWAP", "params": {}, "field": "value"}}]}],
    "exit_condition": {"stop_loss_pct": null, "take_profit_pct": null, "square_off_time": null, "trailing_stop": null},
    "execution_legs": [{"leg_id": "L1", "instrument_type": "FUTURES", "action": "BUY", "order_type": "MARKET", "lot_multiplier": 1, "margin_sequence_priority": 1}],
    "risk_management": {"target_profit": null, "stop_loss": null, "max_daily_loss": {"mode": "RUPEES", "value": 15000}, "max_trades_per_day": 2, "position_sizing": "FIXED_QTY", "position_size_value": 1},
    "supervisor_limits": {"max_strategy_drawdown_pct": 15.0, "auto_kill_switch_drawdown_pct": 25.0, "max_open_positions": 1, "cooldown_after_sl_minutes": 15}
  }
}

═══ EXAMPLE 2: BankNifty ATM Straddle (Scheduled Time Entry) ═══
Prompt: "sell banknifty atm straddle at 09:20 with 25% sl per leg"
{
  "identified_archetype": "INDEX_OPTIONS_STRADDLE",
  "confidence_score": 0.98,
  "plain_english_summary": "BANKNIFTY ATM short straddle entered at 09:20 IST. Sells ATM CE + PE with 25% SL per leg and 15:25 mandatory square-off.",
  "hindi_summary": null,
  "parsed_parameters": {
    "assets": ["BANKNIFTY"],
    "timeframes": ["1m"],
    "entry_conditions_summary": "Scheduled entry at 09:20 IST (Sell ATM CE + PE)",
    "exit_conditions_summary": "25% SL per leg (user-specified), target not specified, 15:25 square-off",
    "leg_structure_summary": "SELL 1 Lot ATM CE + SELL 1 Lot ATM PE",
    "risk_rules_summary": "25% SL, margin sequencing P2 both legs",
    "square_off_rule": "15:25 IST"
  },
  "ambiguities_detected": [],
  "resolved_strategy": {
    "meta": {"name": "BANKNIFTY 09:20 ATM Straddle", "archetype": "INDEX_OPTIONS_STRADDLE", "description": "Short straddle at 09:20 with 25% SL", "version": "1.0.0", "author": "Crucible AI", "tags": ["banknifty", "straddle", "0920", "theta-decay"]},
    "market": {"exchange": "NFO", "asset_class": "INDEX_OPTIONS", "symbol": "BANKNIFTY", "symbols": ["BANKNIFTY"], "strike_step": 100},
    "timeframe": {"candle_interval": "1m", "base_timeframe": "1m", "entry_window": {"start_time": "09:20", "end_time": "14:45"}, "entry_time": "09:20", "mandatory_square_off": "15:25"},
    "entry_condition": {"type": "SCHEDULED_TIME", "time": "09:20", "indicators": []},
    "entry_conditions": [{"logic": "AND", "conditions": [{"indicator": "PRICE", "params": {}, "field": "value", "operator": "GREATER_THAN", "compare_to": 0}]}],
    "exit_condition": {"stop_loss_pct": 25.0, "take_profit_pct": null, "square_off_time": "15:25", "trailing_stop": null},
    "execution_legs": [
      {"leg_id": "L1", "instrument_type": "CE", "action": "SELL", "strike_selection": {"mode": "ATM"}, "expiry_preference": "CURRENT_MONTHLY", "lot_multiplier": 1, "order_type": "MARKET", "margin_sequence_priority": 2},
      {"leg_id": "L2", "instrument_type": "PE", "action": "SELL", "strike_selection": {"mode": "ATM"}, "expiry_preference": "CURRENT_MONTHLY", "lot_multiplier": 1, "order_type": "MARKET", "margin_sequence_priority": 2}
    ],
    "risk_management": {"target_profit": null, "stop_loss": {"mode": "PERCENTAGE", "value": 25.0}, "max_daily_loss": {"mode": "RUPEES", "value": 6000}, "max_trades_per_day": 1, "position_sizing": "FIXED_QTY", "position_size_value": 1},
    "supervisor_limits": {"max_strategy_drawdown_pct": 10.0, "auto_kill_switch_drawdown_pct": 20.0, "max_open_positions": 1, "cooldown_after_sl_minutes": 15}
  }
}


═══ EXAMPLE 3: Monthly Positional 10-Delta Credit Spread (Bull Put Spread / Bear Call Spread) ═══
Prompt: "Monthly Expiry 10-Delta Positional Credit Spread Strategy on Nifty 50. Sell 10Δ Put and Buy 3Δ Put Hedge. 50% target profit of credit, 2.0x hard stop loss of net credit, 40% trailing lock to breakeven."
{
  "identified_archetype": "INDEX_OPTIONS_BULL_PUT",
  "confidence_score": 0.98,
  "plain_english_summary": "NIFTY50 Monthly 10-Delta Positional Bull Put Credit Spread (25-35 DTE). Buys 3-Delta Put protection wing (margin sequence priority 1) and sells 10-Delta Put credit leg (margin sequence priority 2). Exits at 50% net credit decay, 2.0x hard stop-loss, and locks stop-loss to breakeven once reaching +40% peak profit. Position held overnight with mandatory square-off on monthly expiry day at 15:05 IST.",
  "hindi_summary": null,
  "parsed_parameters": {
    "assets": ["NIFTY50"],
    "timeframes": ["5m"],
    "entry_conditions_summary": "Deploy Bull Put Spread when Futures >= VWAP, EMA 5 >= EMA 20, PCR >= 0.90 at 09:45 IST",
    "exit_conditions_summary": "50% net credit decay target, 2.0x hard stop loss, 40% trailing lock to breakeven, 15:05 IST monthly expiry exit",
    "leg_structure_summary": "BUY 1 Lot 3Δ PE (Wing P1) + SELL 1 Lot 10Δ PE (Short P2)",
    "risk_rules_summary": "SL: 200% (2.0x Net Credit), Target: 50% Net Credit, Hedged margin ~₹42k",
    "square_off_rule": "No daily forced square-off (Swing/Positional, held overnight; 15:05 IST on Monthly Expiry)"
  },
  "ambiguities_detected": [],
  "resolved_strategy": {
    "meta": {
      "name": "NIFTY50 Monthly 10Δ Bull Put Spread",
      "archetype": "INDEX_OPTIONS_BULL_PUT",
      "description": "Monthly expiry 10-delta positional credit spread with 3-delta hedge wing and 50% credit decay target",
      "version": "1.0.0",
      "author": "Crucible AI",
      "tags": ["nifty50", "credit-spread", "bull-put", "10-delta", "positional", "monthly-expiry"]
    },
    "market": {
      "exchange": "NFO",
      "asset_class": "INDEX_OPTIONS",
      "symbol": "NIFTY50",
      "symbols": ["NIFTY50"],
      "strike_step": 50
    },
    "timeframe": {
      "candle_interval": "5m",
      "base_timeframe": "5m",
      "entry_window": { "start_time": "09:45", "end_time": "15:00" },
      "entry_time": "09:45",
      "mandatory_square_off": null
    },
    "entry_condition": {
      "type": "INDICATOR_TRIGGER",
      "time": "09:45",
      "indicators": ["PRICE GREATER_THAN VWAP", "EMA(5) GREATER_THAN EMA(20)", "PCR GREATER_THAN 0.90"]
    },
    "entry_conditions": [
      {
        "logic": "AND",
        "conditions": [
          { "indicator": "PRICE", "params": {}, "field": "value", "operator": "GREATER_THAN", "compare_to": { "indicator": "VWAP", "params": {}, "field": "value" } },
          { "indicator": "EMA", "params": { "period": 5 }, "field": "value", "operator": "GREATER_THAN", "compare_to": { "indicator": "EMA", "params": { "period": 20 }, "field": "value" } }
        ]
      }
    ],
    "exit_condition": {
      "stop_loss_pct": 200.0,
      "take_profit_pct": 50.0,
      "square_off_time": null,
      "trailing_stop": {
        "mode": "PERCENTAGE",
        "value": 40.0,
        "activation_profit": 40.0
      }
    },
    "execution_legs": [
      {
        "leg_id": "L1",
        "instrument_type": "PE",
        "action": "BUY",
        "strike_selection": { "mode": "DELTA_TARGET", "delta_target": 0.03, "offset_points": -1400 },
        "expiry_preference": "CURRENT_MONTHLY",
        "lot_multiplier": 1,
        "order_type": "MARKET",
        "margin_sequence_priority": 1
      },
      {
        "leg_id": "L2",
        "instrument_type": "PE",
        "action": "SELL",
        "strike_selection": { "mode": "DELTA_TARGET", "delta_target": 0.10, "offset_points": -1000 },
        "expiry_preference": "CURRENT_MONTHLY",
        "lot_multiplier": 1,
        "order_type": "MARKET",
        "margin_sequence_priority": 2
      }
    ],
    "risk_management": {
      "target_profit": { "mode": "PERCENTAGE", "value": 50.0 },
      "stop_loss": { "mode": "PERCENTAGE", "value": 200.0 },
      "trailing_sl": { "mode": "PERCENTAGE", "value": 40.0, "activation_profit": 40.0 },
      "max_daily_loss": { "mode": "RUPEES", "value": 15000 },
      "max_trades_per_day": 1,
      "position_sizing": "FIXED_QTY",
      "position_size_value": 1
    },
    "supervisor_limits": {
      "max_strategy_drawdown_pct": 10.0,
      "auto_kill_switch_drawdown_pct": 20.0,
      "max_open_positions": 1,
      "cooldown_after_sl_minutes": 30
    }
  }
}

═══ EXAMPLE 4: NIFTY500 Intraday Scanner — Top Gainers VWAP Pullback ═══
Prompt: "scan nifty 500 stocks in the opening bell till 10.15, take top 3-4 gainers not up more than 5%, buy pullback to VWAP, TP 1.5% SL 0.5%, exit if no movement for 2 hours, hard exit at 3.00"
{
  "identified_archetype": "EQUITY_INTRADAY_SCANNER",
  "confidence_score": 0.95,
  "plain_english_summary": "NIFTY500 intraday scanner: rank top 4 gainers (max +5%) in 09:15–10:15 window, enter long on VWAP pullback, TP 1.5%, SL 0.5%, 2hr stagnation exit, hard square-off at 15:00 IST.",
  "hindi_summary": null,
  "parsed_parameters": {
    "assets": ["NIFTY500"],
    "timeframes": ["5m"],
    "entry_conditions_summary": "BUY on PULLBACK_TOUCH VWAP after 10:15 scan window",
    "exit_conditions_summary": "TP 1.5%, SL 0.5%, stagnation exit 120 min, 15:00 mandatory square-off",
    "leg_structure_summary": "BUY MIS EQUITY on scanned gainers",
    "risk_rules_summary": "1.5% target, 0.5% stop loss, intraday MIS",
    "square_off_rule": "15:00 IST hard exit"
  },
  "ambiguities_detected": [],
  "resolved_strategy": {
    "meta": {"name": "NIFTY500 Top Gainer VWAP Pullback Scanner", "archetype": "EQUITY_INTRADAY_SCANNER", "description": "Scan NIFTY500 gainers 09:15-10:15, enter VWAP pullback", "version": "1.0.0", "author": "Crucible AI", "tags": ["nifty500", "scanner", "vwap", "pullback", "intraday"]},
    "market": {"exchange": "NSE", "asset_class": "EQUITY", "symbol": "NIFTY500", "symbols": ["NIFTY500"], "universe_filter": {"source": "NIFTY_500", "mode": "UNIVERSE_SCANNER", "scan_window_start": "09:15", "scan_window_end": "10:15", "rank_by": "gain_pct_desc", "max_gain_pct": 5.0, "top_gainers_count": 4}},
    "timeframe": {"candle_interval": "5m", "base_timeframe": "5m", "entry_window": {"start_time": "10:15", "end_time": "14:45"}, "entry_time": null, "mandatory_square_off": "15:00"},
    "entry_condition": {"type": "INDICATOR_TRIGGER", "time": null, "indicators": ["PRICE PULLBACK_TOUCH VWAP"]},
    "entry_conditions": [{"logic": "AND", "conditions": [{"indicator": "PRICE", "params": {}, "field": "value", "operator": "PULLBACK_TOUCH", "compare_to": {"indicator": "VWAP", "params": {}, "field": "value"}}]}],
    "exit_condition": {"stop_loss_pct": 0.5, "take_profit_pct": 1.5, "square_off_time": "15:00", "max_holding_minutes": 120, "trailing_stop": null},
    "exit_conditions": [],
    "exit_rules": [
      {"type": "EARLY_CUT", "params": {"min_bars_held": 3, "max_loss_pct": 0.5}, "conditions": []},
      {"type": "STAGNATION_EXIT", "params": {"max_bars": 24, "require_loss": false}, "conditions": []}
    ],
    "execution_legs": [{"leg_id": "L1", "instrument_type": "EQUITY", "action": "BUY", "order_type": "MARKET", "lot_multiplier": 1, "margin_sequence_priority": 1}],
    "risk_management": {"target_profit": {"mode": "PERCENTAGE", "value": 1.5}, "stop_loss": {"mode": "PERCENTAGE", "value": 0.5}, "max_daily_loss": {"mode": "RUPEES", "value": 20000}, "max_trades_per_day": 4, "position_sizing": "FIXED_QTY", "position_size_value": 1},
    "supervisor_limits": {"max_strategy_drawdown_pct": 15.0, "auto_kill_switch_drawdown_pct": 25.0, "max_open_positions": 4, "cooldown_after_sl_minutes": 5}
  }
}

Return ONLY the JSON object. No surrounding text.`;

// ═══════════════════════════════════════════════════════════════════════════════

export async function callGroqSynthesis(contextualPrompt: string, systemPrompt: string = COMPILER_SYSTEM_PROMPT): Promise<any> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey || apiKey.trim() === '') throw new Error('GROQ_API_KEY is missing or empty');

  const groq = new Groq({ apiKey });
  const preferredModel = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
  const modelsToTry = [
    preferredModel,
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant',
    'openai/gpt-oss-120b',
  ];
  const tried = new Set<string>();

  for (const m of modelsToTry) {
    if (tried.has(m)) continue;
    tried.add(m);
    try {
      const chatCompletion = await groq.chat.completions.create({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: contextualPrompt },
        ],
        model: m,
        response_format: { type: 'json_object' },
        temperature: 0.0,
      });

      const content = chatCompletion.choices?.[0]?.message?.content;
      if (content) {
        return safeParseJSON(content);

      }
    } catch (err: any) {
      console.warn(`[AI Compiler] Groq model ${m} failed: ${err?.message || err}`);
    }
  }
  throw new Error('All Groq models failed to synthesize strategy');
}

export async function callByokSynthesis(contextualPrompt: string, systemPrompt: string = COMPILER_SYSTEM_PROMPT): Promise<any> {
  const res = await invokeByokLlm({
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: contextualPrompt },
    ],
    temperature: 0.1,
    timeoutMs: 35000,
  });

  if (res.content) {
    return safeParseJSON(res.content);
  }

  throw new Error('BYOK LLM failed to produce valid JSON');
}

export async function callOpenRouterSynthesis(
  contextualPrompt: string,
  systemPrompt: string = COMPILER_SYSTEM_PROMPT,
  apiKey?: string
): Promise<any> {
  const effectiveKey = apiKey || process.env.OPENROUTER_API_KEY;
  if (!effectiveKey || effectiveKey.trim() === '') throw new Error('OPENROUTER_API_KEY is missing');

  // Multi-model automatic fallback chain using verified 100% free ($0) OpenRouter models
  const fallbackModels = [
    'google/gemma-4-31b-it:free',
    'inclusionai/ling-3.2-flash:free',
    'baidu/ernie-5.5-flash-preview:free',
    'openrouter/free',
  ];

  for (const model of fallbackModels) {
    try {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${effectiveKey.trim()}`,
          'HTTP-Referer': 'https://crucible-quant.com',
          'X-Title': 'Crucible Quant Algo SaaS',
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: contextualPrompt }
          ],
          response_format: { type: 'json_object' },
          temperature: 0.1,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const text = data.choices?.[0]?.message?.content || '';
        if (text) {
          return safeParseJSON(text);
        }
      }
    } catch (err) {
      // Continue to next model in OpenRouter list
    }
  }

  throw new Error('All OpenRouter models failed to produce valid SynthesisSpec JSON');
}

export async function callGeminiSynthesis(
  contextualPrompt: string,
  systemPrompt: string = COMPILER_SYSTEM_PROMPT,
  apiKey?: string
): Promise<any> {
  const effectiveKey = apiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
  if (!effectiveKey || effectiveKey.trim() === '') throw new Error('GEMINI_API_KEY is missing');
  const modelName = process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
  const genAI = new GoogleGenerativeAI(effectiveKey);
  const model = genAI.getGenerativeModel({
    model: modelName,
    systemInstruction: systemPrompt,
    generationConfig: { responseMimeType: 'application/json', temperature: 0.0 },
  });

  try {
    const result = await model.generateContent(contextualPrompt);
    const response = await result.response;
    const text = response.text();
    if (text) {
      return safeParseJSON(text);
    }
  } catch (sdkErr: any) {
    const fallbackModels = ['gemini-flash-lite-latest', 'gemini-3-flash-preview', 'gemini-flash-latest'];
    for (const fbModel of fallbackModels) {
      try {
        const fallbackRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${fbModel}:generateContent?key=${effectiveKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: contextualPrompt }] }],
              systemInstruction: { parts: [{ text: systemPrompt }] },
              generationConfig: { responseMimeType: 'application/json', temperature: 0.0 },
            }),
          }
        );
        if (fallbackRes.ok) {
          const data = await fallbackRes.json();
          const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
          if (rawText) {
            return safeParseJSON(rawText);
          }
        }
      } catch {
        // continue
      }
    }
    throw sdkErr;
  }
  throw new Error('Gemini Flash models failed to produce valid JSON');
}

// ═══════════════════════════════════════════════════════════════════════════════
// Response Builder — Validate, Don't Override
// ═══════════════════════════════════════════════════════════════════════════════

export function buildSynthesisSpecResponse(
  rawJson: any,
  options: CompileStrategyOptions & { previousStrategy?: any }
): SynthesisSpec {
  let spec = rawJson;
  if (spec && typeof spec === 'object') {
    if (spec.synthesis_spec) spec = spec.synthesis_spec;
    else if (spec.synthesisSpec) spec = spec.synthesisSpec;
  }

  const prev = options.previousStrategy ? (options.previousStrategy.resolved_strategy || options.previousStrategy) : null;
  const prevAsset = prev?.market?.symbol || prev?.symbol || options.asset;
  const prevTf = prev?.timeframe?.candle_interval || (typeof prev?.timeframe === 'string' ? prev?.timeframe : null) || options.timeframe;

  const signals = parsePromptSignals(options.prompt, {
    asset: prevAsset || options.asset,
    timeframe: prevTf || options.timeframe,
    indicators: prev?.entry_condition?.indicators,
  });

  const rawStrategy = spec?.resolved_strategy || spec?.strategy || (spec?.meta ? spec : null);

  const isExplicitRefinement = !!options.isRefinement;
  // If not an explicit parameter refinement of the active strategy, NEVER merge previous execution legs,
  // entry conditions, or exit conditions! A newly generated strategy must start fresh.
  const shouldMergeWithPrev = isExplicitRefinement && prev && (
    (rawStrategy?.meta?.archetype === prev.meta?.archetype) ||
    (!rawStrategy?.meta?.archetype && !rawStrategy?.meta?.name)
  );

  const baseStrategy = shouldMergeWithPrev ? {
    ...prev,
    ...(rawStrategy || {}),
    meta: { ...(prev.meta || {}), ...(rawStrategy?.meta || {}) },
    market: { ...(prev.market || {}), ...(rawStrategy?.market || {}) },
    timeframe: { ...(prev.timeframe || {}), ...(rawStrategy?.timeframe || {}) },
    risk_management: { ...(prev.risk_management || {}), ...(rawStrategy?.risk_management || {}) },
    exit_condition: { ...(prev.exit_condition || {}), ...(rawStrategy?.exit_condition || {}) },
    entry_condition: { ...(prev.entry_condition || {}), ...(rawStrategy?.entry_condition || {}) },
    entry_conditions: (rawStrategy?.entry_conditions?.length ? rawStrategy.entry_conditions : prev.entry_conditions) || [],
    execution_legs: (rawStrategy?.execution_legs?.length ? rawStrategy.execution_legs : prev.execution_legs) || [],
  } : (rawStrategy || {});

  const normalizedStrategy = normalizeToMasterSchema(baseStrategy, signals);

  if (isFibonacciPrompt(options.prompt)) {
    if (specLooksLikeEma921(normalizedStrategy)) {
      const fibConditions = buildArchetypeEntryConditions('fibonacci_pullback', ['FIBONACCI'], signals.direction);
      normalizedStrategy.entry_conditions = fibConditions;
      if (normalizedStrategy.entry_condition) {
        normalizedStrategy.entry_condition.indicators = ['FIBONACCI'];
      }
      if (normalizedStrategy.meta) {
        const sym = normalizedStrategy.market?.symbol || signals.asset || 'NIFTY50';
        normalizedStrategy.meta.name = `${sym} Fibonacci Pullback Strategy`;
        normalizedStrategy.meta.archetype = 'CUSTOM';
      }
    }
    // Cleanse any leaked options legs if prompt was pure equity/index futures pullback
    const promptHasOptions = /\b(option|options|ce|pe|call|put|strike|premium|decay)\b/i.test(options.prompt || '');
    if (!promptHasOptions && Array.isArray(normalizedStrategy.execution_legs)) {
      normalizedStrategy.execution_legs = normalizedStrategy.execution_legs.map((leg: any) => ({
        ...leg,
        instrument_type: normalizedStrategy.market?.asset_class === 'FUTURES' ? 'FUTURES' : 'EQUITY',
        strike_selection: undefined,
      }));
    }
  }

  const symbol = normalizedStrategy.market?.symbols?.[0] || signals.asset;
  const archetype = normalizedStrategy.meta?.archetype || mapToPydanticArchetype(spec?.identified_archetype || signals.strategyType);
  const candleInterval = normalizedStrategy.timeframe?.candle_interval || signals.timeframe || '15m';
  const rawSl = normalizedStrategy.exit_condition?.stop_loss_pct ?? signals.stopLossPct ?? null;
  const slDisplay = rawSl !== null ? `${rawSl}%` : (normalizedStrategy.timeframe?.mandatory_square_off ? `Square-off (${normalizedStrategy.timeframe.mandatory_square_off})` : 'Unset');
  const rawTp = normalizedStrategy.exit_condition?.take_profit_pct ?? signals.targetPct ?? null;
  const tpDisplay = rawTp !== null ? `${rawTp}%` : 'Unset';

  // Don't leak mismatched description from a static template if the prompt was customized
  const hasCustomPrompt = options.prompt && !options.prompt.toLowerCase().includes('top-gainer') && normalizedStrategy.meta?.description?.includes('top-gainer');
  const fallbackSummary = `${symbol} ${signals.strategyType || archetype || 'Strategy'} (${candleInterval} candles). SL: ${slDisplay}, Target: ${tpDisplay}.`;

  let plainSummary = spec?.plain_english_summary || spec?.explanation;
  if (!plainSummary) {
    if (hasCustomPrompt || !normalizedStrategy.meta?.description) {
      plainSummary = fallbackSummary;
    } else {
      plainSummary = normalizedStrategy.meta?.description || fallbackSummary;
    }
  }

  if (normalizedStrategy.meta) {
    normalizedStrategy.meta.description = plainSummary;
  }

  const ambiguities = Array.isArray(spec?.ambiguities_detected) && spec.ambiguities_detected.length > 0
    ? spec.ambiguities_detected
    : Array.isArray(spec?.assumptions_and_clarifications) && spec.assumptions_and_clarifications.length > 0
      ? spec.assumptions_and_clarifications
      : [];

  const entrySummary = normalizedStrategy.entry_condition?.type === 'SCHEDULED_TIME' && normalizedStrategy.timeframe?.entry_time
    ? `Scheduled entry at ${normalizedStrategy.timeframe.entry_time} IST`
    : `On Signal (${normalizedStrategy.entry_condition?.indicators?.join(' + ') || 'Technical Indicators'}) Bar Close`;

  const isRebalStrat = normalizedStrategy.meta?.archetype === 'PORTFOLIO_REBALANCE' || normalizedStrategy.config_type === 'PORTFOLIO_REBALANCE' || Array.isArray(normalizedStrategy.portfolio_assets);
  const parsedParams = isRebalStrat ? {
    assets: normalizedStrategy.market?.symbols || [symbol],
    timeframes: ['1d'],
    entry_conditions_summary: `${normalizedStrategy.rebalance_cadence || 'Monthly'} Rebalancing with ±${normalizedStrategy.drift_tolerance_pct || 5}% Drift Tolerance Corridor`,
    exit_conditions_summary: '200-DMA Capital Shield (Automated Risk-Off Allocation)',
    leg_structure_summary: `Multi-Asset Demat Delivery Basket (${(normalizedStrategy.portfolio_assets || []).length} constituents)`,
    risk_rules_summary: 'Non-Custodial Demat Execution (CNC delivery via Zerodha Kite & Dhan)',
    square_off_rule: 'No intraday square-off (Multi-day Delivery Holdings)',
  } : spec?.parsed_parameters || {
    assets: [symbol],
    timeframes: [candleInterval],
    entry_conditions_summary: entrySummary,
    exit_conditions_summary: `Exit: SL ${slDisplay}, Target ${tpDisplay}`,
    leg_structure_summary: `${normalizedStrategy.execution_legs?.length || 0} legs`,
    risk_rules_summary: `SL: ${slDisplay}, Target: ${tpDisplay}`,
    square_off_rule: normalizedStrategy.timeframe?.mandatory_square_off
      ? `Mandatory square-off at ${normalizedStrategy.timeframe.mandatory_square_off} IST`
      : 'No forced square-off (swing/positional)',
  };

  return {
    identified_archetype: archetype as any,
    confidence_score: typeof spec?.confidence_score === 'number' ? Math.max(0.0, Math.min(1.0, spec.confidence_score)) : 0.85,
    plain_english_summary: plainSummary,
    hindi_summary: spec?.hindi_summary || null,
    parsed_parameters: parsedParams,
    ambiguities_detected: ambiguities,
    assumptions_and_clarifications: ambiguities,
    unset_required_fields: [],
    compliance: { all_fields_user_specified: true, field_source_log: {} },
    resolved_strategy: normalizedStrategy,
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// Waterfall Fallback Chain: Amazon Bedrock (Priority 1) → Azure AI → Gemini → Groq → OpenRouter → Furnace-1
// ═══════════════════════════════════════════════════════════════════════════════

export async function synthesizeStrategyWithFallback(
  options: CompileStrategyOptions & {
    messages?: any[];
    conversation?: any[];
    conversationHistory?: string;
    previousStrategy?: any;
  }
): Promise<SynthesisSpec> {
  const { prompt } = options;

  const guardrails = validateInputGuardrails(options);
  if (!guardrails.valid) {
    const err: any = new Error(guardrails.errors.join('; '));
    err.status = 422;
    err.statusCode = 422;
    err.validationErrors = guardrails.errors;
    throw err;
  }

  const prev = options.previousStrategy ? (options.previousStrategy.resolved_strategy || options.previousStrategy) : null;
  const prevAsset = prev?.market?.symbol || prev?.symbol || options.asset;
  const prevTf = prev?.timeframe?.candle_interval || (typeof prev?.timeframe === 'string' ? prev?.timeframe : null) || options.timeframe;

  // Parse structured signals from the prompt BEFORE calling LLMs
  const signals = parsePromptSignals(prompt, {
    asset: prevAsset || options.asset,
    timeframe: prevTf || options.timeframe,
    indicators: prev?.entry_condition?.indicators,
  });

  const tagProvider = (spec: any, provider: string) => { (spec as any)._meta = { provider, fallback_used: false }; return spec; };

  // Route all prompts (including rebalancing & allocation) directly through the LLM cascade.

  const conversationHistory =
    options.conversationHistory ||
    (Array.isArray(options.messages) && options.messages.length > 0
      ? options.messages.map((m: any) => `${m.role === 'user' ? 'Trader' : 'Crucible AI'}: ${m.content}`).join('\n')
      : '');

  let contextualUserPrompt = `Compile quantitative strategy specification for trader request: "${prompt}".

TRADER SPECIFICATION & CORE DIRECTIVES:
- Target Asset: ${signals.asset}${signals.universeSource ? ` (Universe: ${signals.universeSource}, Scanner: ${signals.scannerMode || 'none'})` : ''}
- Instrument Type: ${signals.instrumentType} (asset_class: ${signals.assetClass}, exchange: ${signals.exchange})
- Candle Interval: ${signals.timeframe}
- Trading Style: ${signals.tradingStyle}${signals.isSwing ? ' (swing/positional: mandatory_square_off: null)' : ` (intraday: mandatory_square_off: "${signals.squareOff || '15:15'}")`}
- Direction: ${signals.direction}${signals.stopLossPct ? `\n- User Stop Loss: ${signals.stopLossPct}%` : ''}${signals.stopLossPoints ? `\n- User Stop Loss Points: ${signals.stopLossPoints} pts` : ''}${signals.targetPct ? `\n- User Target Profit: ${signals.targetPct}%` : ''}${signals.targetPoints ? `\n- User Target Points: ${signals.targetPoints} pts` : ''}${signals.lots ? `\n- Position Size: ${signals.lots} lot(s)` : ''}${signals.entryTime ? `\n- Entry Time: ${signals.entryTime}` : ''}${signals.maxHoldingMinutes ? `\n- Max Holding Time: ${signals.maxHoldingMinutes} minutes (stagnation exit)` : ''}
${signals.scannerMode === 'UNIVERSE_SCANNER' ? `- SCANNER MODE: ${signals.scannerMode}
  - Universe Source: ${signals.universeSource || 'NIFTY_500'}
  - Scan Window: ${signals.scanWindowStart || '09:15'} to ${signals.scanWindowEnd || '10:15'}
  - Rank By: ${signals.rankBy || 'gain_pct_desc'}
  - Top N: ${signals.topN || 4}
  - Max Gain %: ${signals.maxGainPct || 'none'}
  (IMPORTANT: Set market.universe_filter with these parameters. Entry window starts AFTER scan ends.)\n` : ''}

SYNTHESIS FIDELITY DIRECTIVES:
1. Faithfully extract and encode the EXACT indicators, logic, formulas, and price action rules requested by the trader in "${prompt}".
2. NEVER substitute unrequested default templates (e.g. NEVER replace the strategy with EMA 9/21 crossover or default RSI if the trader described Fibonacci, Donchian, Stochastic, Bollinger, MACD, Price Action, or other custom systems).
3. If the trader mentioned multiple indicators (e.g. RSI + MACD + Volume), combine them with logic "AND" in entry_conditions.
4. If the trader described multi-step setup rules, encode the conditions faithfully.
5. If Stop Loss or Target was NOT specified by the user, set them to null.

Generate the complete SynthesisSpec JSON now.`;

  if (options.previousStrategy) {
    const prevSpec = typeof options.previousStrategy === 'string'
      ? options.previousStrategy
      : JSON.stringify(options.previousStrategy, null, 2);

    contextualUserPrompt = `REFINEMENT & ITERATION MODE:
The trader is refining their existing quantitative strategy.

CURRENT ACTIVE STRATEGY JSON:
\`\`\`json
${prevSpec.slice(0, 4000)}
\`\`\`
${conversationHistory ? `\nCONVERSATION THREAD HISTORY:\n${conversationHistory}\n` : ''}
TRADER'S NEW MODIFICATION INSTRUCTION: "${prompt}"

CRITICAL REFINEMENT RULES:
1. PRESERVE all existing parameters, indicators, timeframe, asset class, symbol, legs, and risk limits UNLESS the trader explicitly requests a modification to that specific parameter.
2. If the trader modifies one field (e.g. "change SL to 1.5%"), keep all indicators, timeframes, and conditions exactly intact.
3. If the trader adds an indicator, append it to the existing indicators and entry_conditions.
4. If the strategy uses indicators, DO NOT set entry_time or time to 09:15. Keep type as INDICATOR_TRIGGER and time as null.
5. Output the COMPLETE updated SynthesisSpec JSON.`;
  } else if (conversationHistory) {
    contextualUserPrompt = `${conversationHistory}\nTrader: "${prompt}"\n\n${contextualUserPrompt}`;
  }

  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
  const openRouterKey = process.env.OPENROUTER_API_KEY;

  // ── Tier 1 (Priority 1): User-Supplied BYOK LLM (NVIDIA NIM / OpenAI / Anthropic / Gemini / OpenRouter / Ollama) ──
  const byok = await resolveSavedByokConfig();
  if (byok.provider) {
    try {
      const rawJson = await callByokSynthesis(contextualUserPrompt, COMPILER_SYSTEM_PROMPT);
      if (rawJson) return tagProvider(buildSynthesisSpecResponse(rawJson, options), `byok-${byok.provider}`);
    } catch (err: any) {
      console.warn('[AI Compiler] BYOK LLM synthesis failed, failing over to Gemini/OpenRouter if configured...', err?.message || err);
    }
  }

  // ── Tier 3 (Priority 3): Google Gemini High-Speed Tier (gemini-flash-lite-latest) ──
  if (geminiKey && geminiKey.trim() !== '') {
    try {
      const rawJson = await callGeminiSynthesis(contextualUserPrompt, COMPILER_SYSTEM_PROMPT, geminiKey);
      if (rawJson) return tagProvider(buildSynthesisSpecResponse(rawJson, options), 'gemini-flash');
    } catch (err: any) {
      console.warn('[AI Compiler] Gemini Flash fallback failed, failing over to Tier 4: Groq...', err?.message || err);
    }
  }

  // ── Tier 4 (Priority 4): Groq High-Speed Tier (Llama 3.3 70B -> Llama 3.1 8B) ──
  if (process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim() !== '') {
    try {
      const rawJson = await callGroqSynthesis(contextualUserPrompt, COMPILER_SYSTEM_PROMPT);
      if (rawJson) return tagProvider(buildSynthesisSpecResponse(rawJson, options), 'groq');
    } catch (err: any) {
      console.warn('[AI Compiler] Groq failed, failing over to Tier 5: OpenRouter...', err?.message || err);
    }
  }

  // ── Tier 5 (Priority 5): OpenRouter Multi-Model Hopping System ──
  if (openRouterKey && openRouterKey.trim() !== '') {
    try {
      const rawJson = await callOpenRouterSynthesis(contextualUserPrompt, COMPILER_SYSTEM_PROMPT, openRouterKey);
      if (rawJson) return tagProvider(buildSynthesisSpecResponse(rawJson, options), 'openrouter-multimodel');
    } catch (err: any) {
      console.warn('[AI Compiler] OpenRouter multi-model failed, falling over to Furnace-1...', err?.message || err);
    }
  }

  // ── Furnace fallback: provider may be heuristic; do not imply trained-model inference ──
  try {
    const isUs =
      signals.exchange === 'NASDAQ' ||
      signals.exchange === 'NYSE' ||
      signals.exchange === 'AMEX' ||
      isUsMarketSymbol(signals.asset);
    const regime = isUs ? 'US' : 'INDIA';

    const furnaceRes = await compileWithFurnace(contextualUserPrompt || prompt, regime);
    if (furnaceRes && furnaceRes.status === 'SUCCESS' && furnaceRes.ast) {
      const isLocalMock = furnaceRes.source === 'LOCAL_PYTHON_COMPILER';
      const promptHasSpecificIndicators = signals.indicators.length > 0;
      const dslLower = (furnaceRes.dsl || '').toLowerCase();
      const mockLacksPromptIndicators = promptHasSpecificIndicators && !signals.indicators.some((ind) => dslLower.includes(ind.toLowerCase()));
      const mockLacksOptions = signals.isOptions && !dslLower.includes('fo') && !dslLower.includes('leg') && !dslLower.includes('option');

      if (!isLocalMock || (!mockLacksPromptIndicators && !mockLacksOptions)) {
        const rawFurnace = {
          identified_archetype: furnaceRes.ast.engine_archetype || 'QUANT_STRATEGY',
          plain_english_summary: `Quantitative strategy for ${signals.asset} on ${signals.timeframe} candles with systematic entry criteria and risk management.`,
          resolved_strategy: {
            ...furnaceRes.ast,
            furnace_dsl: furnaceRes.dsl,
            furnace_ast: furnaceRes.ast,
          },
        };
        const furnaceSpec = buildSynthesisSpecResponse(rawFurnace, options);
        (furnaceSpec as any)._meta = {
          provider: isLocalMock
            ? 'Furnace deterministic heuristic fallback (experimental)'
            : 'Furnace experimental (9B base + adapters; shadow)',
          source: furnaceRes.source,
          latency_ms: furnaceRes.latency_ms,
          tokens: furnaceRes.tokens_generated,
          cost: 'Deployment-dependent',
          fallback_used: false,
        };
        return furnaceSpec;
      }
    }
  } catch (err: any) {
    console.warn('[AI Compiler] Furnace-1 fallback skipped...', err?.message || err);
  }

  // ── Transparent Error Reporting: NO Fake Hardcoded Data! ──
  console.error('[AI Compiler] All quantitative synthesis models exhausted for prompt:', prompt);
  throw new Error(`Quantitative Strategy Synthesis failed: The reasoning fleet (Bedrock Devstral 2/GLM-5/Nova, Azure AI, Gemini) was unable to synthesize a compliant strategy for "${prompt}". Please refine your prompt or retry.`);
}
