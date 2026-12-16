/**
 * Deterministic Prompt-to-Blueprint Classifier
 *
 * Maps trader prompts to pre-certified Strategy Blueprints deterministically
 * without stochastic LLM hallucination. Supports:
 * - Standard English institutional trading prompts
 * - Indian retail trader slang (bnf, nf, CE, PE, OTM, ATM, decay, 9:20, 10am)
 * - Hinglish phrases ("straddle becho", "option kharido", "gainers dhundo")
 * - WallStreetBets & US 0DTE terminology
 */

import { BLUEPRINT_REGISTRY, StrategyBlueprint, getBlueprintById } from './registry';
import {
  blueprintSatisfiesIdentity,
  isFibonacciPrompt,
} from '../strategy-identity';
import { matchViralStrategy } from '../viral-strategies';
import { isRebalancePrompt, synthesizeRebalanceStrategy } from '../rebalance-prompt-synthesizer';
import { isUsMarketSymbol } from '../market-hours';
import { resolveUsTickersFromPrompt, resolveUsTickerFromPrompt } from '../us-market-instruments';

export interface ClassificationResult {
  blueprintId: string;
  confidence: number;
  blueprint: StrategyBlueprint;
  extractedSlots: Record<string, any>;
  synthesizedSpec: any;
}

/**
 * Extracts numeric parameters, timings, and symbols from prompt
 */
export function extractSlotsFromPrompt(prompt: string, signals?: any): Record<string, any> {
  const p = (prompt || '').toLowerCase();
  const rawP = prompt || '';
  const slots: Record<string, any> = {};

  const usInstrument = /\b(?:NSE|BSE|NFO|BFO):/i.test(rawP) || /\b(?:pairs?\s+trading|statistical\s+arbitrage)\b/i.test(rawP) ? null : resolveUsTickerFromPrompt(rawP);
  const venueQualifiedSymbol = rawP.match(/\b(?:NSE|BSE|NFO|BFO):[A-Z][A-Z0-9]*\b/);
  if (venueQualifiedSymbol) {
    slots.symbol = venueQualifiedSymbol[0].toUpperCase();
  } else if (usInstrument) {
    slots.symbol = usInstrument.symbol;
  } else if (/\b(banknifty|bnf|bank\s*nifty)\b/i.test(p)) {
    slots.symbol = 'BANKNIFTY';
  } else if (/\b(finnifty|fin\s*nifty)\b/i.test(p)) {
    slots.symbol = 'FINNIFTY';
  } else if (/\b(midcap|midcpnifty)\b/i.test(p)) {
    slots.symbol = 'MIDCPNIFTY';
  } else if (/\b(sensex)\b/i.test(p)) {
    slots.symbol = 'SENSEX';
  } else if (/\b(nifty|nf)\b/i.test(p)) {
    slots.symbol = 'NIFTY50';
  } else if (/\b(crude\s*oil|crudeoil|crude)\b/i.test(p)) {
    slots.symbol = 'CRUDEOIL';
  } else if (/\b(gold)\b/i.test(p)) {
    slots.symbol = 'GOLD';
  } else if (/\b(silver)\b/i.test(p)) {
    slots.symbol = 'SILVER';
  } else if (/\b(natural\s*gas|natgas)\b/i.test(p)) {
    slots.symbol = 'NATURALGAS';
  } else if (/\b(copper)\b/i.test(p)) {
    slots.symbol = 'COPPER';
  } else if (/\b(zinc)\b/i.test(p)) {
    slots.symbol = 'ZINC';
  } else if (/\b(spy|s&p\s*500)\b/i.test(p)) {
    slots.symbol = 'SPY';
  } else if (/\b(qqq|nasdaq)\b/i.test(p)) {
    slots.symbol = 'QQQ';
  } else if (/\b(iwm|russell)\b/i.test(p)) {
    slots.symbol = 'IWM';
  } else if (/\b(dia|dow)\b/i.test(p)) {
    slots.symbol = 'DIA';
  } else if (/\b(tsla|tesla)\b/i.test(p)) {
    slots.symbol = 'TSLA';
  } else if (/\b(aapl|apple)\b/i.test(p)) {
    slots.symbol = 'AAPL';
  } else if (/\b(nvda|nvidia)\b/i.test(p)) {
    slots.symbol = 'NVDA';
  } else if (/\b(msft|microsoft)\b/i.test(p)) {
    slots.symbol = 'MSFT';
  } else if (/\b(amzn|amazon)\b/i.test(p)) {
    slots.symbol = 'AMZN';
  } else if (/\b(meta|facebook)\b/i.test(p)) {
    slots.symbol = 'META';
  } else if (/\b(googl|google|alphabet)\b/i.test(p)) {
    slots.symbol = 'GOOGL';
  } else if (/\b(amd)\b/i.test(p)) {
    slots.symbol = 'AMD';
  } else if (/\b(btc|btcusdt|bitcoin)\b/i.test(p)) {
    slots.symbol = 'BTCUSDT';
  } else if (/\b(eth|ethusdt|ethereum)\b/i.test(p)) {
    slots.symbol = 'ETHUSDT';
  } else if (/\b(sol|solusdt|solana)\b/i.test(p)) {
    slots.symbol = 'SOLUSDT';
  } else if (/\b(reliance|ril)\b/i.test(p)) {
    slots.symbol = 'RELIANCE';
  } else if (/\b(tcs)\b/i.test(p)) {
    slots.symbol = 'TCS';
  } else if (/\b(infy|infosys)\b/i.test(p)) {
    slots.symbol = 'INFY';
  } else if (/\b(hdfc|hdfcbank)\b/i.test(p)) {
    slots.symbol = 'HDFCBANK';
  } else if (/\b(icici|icicibank)\b/i.test(p)) {
    slots.symbol = 'ICICIBANK';
  } else if (/\b(sbin|sbi)\b/i.test(p)) {
    slots.symbol = 'SBIN';
  } else if (/\b(tatamotors|tata\s*motors)\b/i.test(p)) {
    slots.symbol = 'TATAMOTORS';
  } else if (/\b(bhartiartl|airtel)\b/i.test(p)) {
    slots.symbol = 'BHARTIARTL';
  } else if (/\b(itc)\b/i.test(p)) {
    slots.symbol = 'ITC';
  } else if (/\b(maruti)\b/i.test(p)) {
    slots.symbol = 'MARUTI';
  } else if (/\b(kotak|kotakbank)\b/i.test(p)) {
    slots.symbol = 'KOTAKBANK';
  } else if (/\b(lt|l&t|larson)\b/i.test(p)) {
    slots.symbol = 'LT';
  } else if (/\b(axis|axisbank)\b/i.test(p)) {
    slots.symbol = 'AXISBANK';
  } else if (/\b(bajfinance|bajaj\s*finance)\b/i.test(p)) {
    slots.symbol = 'BAJFINANCE';
  } else if (/\b(titan)\b/i.test(p)) {
    slots.symbol = 'TITAN';
  } else if (/\b(wipro)\b/i.test(p)) {
    slots.symbol = 'WIPRO';
  } else if (/\b(adanient|adani)\b/i.test(p)) {
    slots.symbol = 'ADANIENT';
  } else if (signals?.asset) {
    slots.symbol = signals.asset;
  } else {
    // Dynamic uppercase ticker extractor (e.g. "BUY TATAPOWER CALL" -> TATAPOWER)
    // Strictly filter indicators, order keywords, and quantitative terms to prevent corruption
    const upperWordMatch = rawP.match(/\b([A-Z]{3,12})\b/);
    const ignoredWords = new Set([
      'BUY', 'SELL', 'THE', 'AND', 'WITH', 'FOR', 'USING', 'WHEN', 'CALL', 'PUT', 'STOP', 'LOSS',
      'TARGET', 'PROFIT', 'EXIT', 'ENTRY', 'POINTS', 'DECAY', 'EXPIRY', 'FIBONACCI', 'RETRACEMENT',
      'PULLBACK', 'SETUP', 'STRATEGY', 'EMA', 'SMA', 'WMA', 'DEMA', 'TEMA', 'RSI', 'VWAP', 'MACD',
      'ATR', 'SUPERTREND', 'BB', 'BOLLINGER', 'STOCH', 'STOCHASTIC', 'ADX', 'PIVOT', 'CPR', 'ORB',
      'FILTER', 'INDICATOR', 'TIMEFRAME', 'CANDLE', 'CANDLES', 'MIN', 'MINS', 'MINUTE', 'MINUTES',
      'HOUR', 'HOURS', 'DAILY', 'WEEKLY', 'MONTHLY', 'OPTION', 'OPTIONS', 'CE', 'PE', 'ATM', 'OTM',
      'ITM', 'STRIKE', 'STRIKES', 'SQUARE', 'OFF', 'SQUAREOFF', 'SL', 'TP', 'INTRADAY', 'DELIVERY',
      'PREMIUM', 'PTS', 'TRAILING', 'TRAIL', 'RULE', 'RULES', 'ALGO', 'BOT', 'SYSTEM', 'CROSS',
      'CROSSOVER', 'FIB', 'ADD', 'SET', 'UPDATE', 'CHANGE', 'MODIFY'
    ]);
    if (upperWordMatch && !ignoredWords.has(upperWordMatch[1])) {
      slots.symbol = upperWordMatch[1];
    } else if (signals?.symbol) {
      slots.symbol = signals.symbol;
    }
  }

  // 2. Mandatory Square-off time extraction (MUST extract before entry time to prevent collision)
  // Supports "square off at 15:20", "square-off at 15:00", "exit at 15:15", "exit at 3:15 pm", "sq off 15:00"
  let promptRemainingForEntry = p;
  const squareOff24Match = p.match(/(?:square[-\s]*off|squareoff|sq\s*off|exit\s*(?:time|at)?|auto\s*exit|close\s*at)\s*(?:time\s*)?(?:at|=|is|to|:)?\s*(0?[9]|1[0-5]):([0-5][0-9])/i);
  const squareOff12Match = p.match(/(?:square[-\s]*off|squareoff|sq\s*off|exit\s*(?:time|at)?|auto\s*exit|close\s*at)\s*(?:time\s*)?(?:at|=|is|to|:)?\s*(0?[1-9]|1[0-2])(?::([0-5][0-9]))?\s*(am|pm)/i);

  if (squareOff24Match) {
    slots.square_off_time = `${String(squareOff24Match[1]).padStart(2, '0')}:${squareOff24Match[2]}`;
    promptRemainingForEntry = promptRemainingForEntry.replace(squareOff24Match[0], ' ');
  } else if (squareOff12Match) {
    let hour = parseInt(squareOff12Match[1], 10);
    const min = squareOff12Match[2] ? parseInt(squareOff12Match[2], 10) : 0;
    const isPm = squareOff12Match[3].toLowerCase() === 'pm';
    if (isPm && hour < 12) hour += 12;
    if (!isPm && hour === 12) hour = 0;
    slots.square_off_time = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    promptRemainingForEntry = promptRemainingForEntry.replace(squareOff12Match[0], ' ');
  }

  // 2b. Scheduled Entry Time extraction (e.g. 10:00, 10am, 9:20, 09:30, 13:30)
  const time24Match = promptRemainingForEntry.match(/\b(?:entry\s*(?:at|time)?|enter\s*(?:at)?|start\s*(?:at)?|at\s*)?(0?[9]|1[0-5]):([0-5][0-9])\b/i);
  const time12Match = promptRemainingForEntry.match(/\b(?:entry\s*(?:at|time)?|enter\s*(?:at)?|start\s*(?:at)?|at\s*)?(0?[1-9]|1[0-2])(?::([0-5][0-9]))?\s*(am|pm)\b/i);
  const atHourMatch = promptRemainingForEntry.match(/\b(?:at\s*)?(0?[1-9]|1[0-2])\s*(am|pm)\b/i);

  if (time24Match) {
    slots.entry_time = `${String(time24Match[1]).padStart(2, '0')}:${time24Match[2]}`;
  } else if (time12Match) {
    let hour = parseInt(time12Match[1], 10);
    const min = time12Match[2] ? parseInt(time12Match[2], 10) : 0;
    const isPm = time12Match[3].toLowerCase() === 'pm';
    if (isPm && hour < 12) hour += 12;
    if (!isPm && hour === 12) hour = 0;
    slots.entry_time = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  } else if (atHourMatch) {
    let hour = parseInt(atHourMatch[1], 10);
    const isPm = atHourMatch[2].toLowerCase() === 'pm';
    if (isPm && hour < 12) hour += 12;
    if (!isPm && hour === 12) hour = 0;
    slots.entry_time = `${String(hour).padStart(2, '0')}:00`;
  }

  // 3. Target Profit / Premium Decay extraction (e.g. "tp 10 points", "target to 20 pts", "50% decay", "take profit 40%", "tp 60%")
  const tpPtsMatch = p.match(/(?:target|tp|profit|exit\s*at)\s*(?:of|at|=|is|to)?\s*(\d+(?:\.\d+)?)\s*(?:pts?|points?)/i) ||
                     p.match(/(\d+(?:\.\d+)?)\s*(?:pts?|points?)\s*(?:target|tp|profit)/i);
  const decayMatch = p.match(/(\d+(?:\.\d+)?)\s*%\s*(?:premium\s*)?(?:decay|profit|target|tp)/i) ||
                     p.match(/(?:decay|target|profit|tp|exit\s*at|book(?:\s+\w+){0,3})\s*(?:of|at|=|is|to|:|@)?\s*(\d+(?:\.\d+)?)\s*%/i);
  if (tpPtsMatch) {
    slots.target_profit_points = parseFloat(tpPtsMatch[1]);
  } else if (decayMatch) {
    slots.target_profit_pct = parseFloat(decayMatch[1]);
  } else if (signals?.targetPct != null) {
    slots.target_profit_pct = signals.targetPct;
  }

  // 4. Stop Loss extraction (e.g. "sl 5 points", "stop loss to 20 pts", "sl 25%", "stop loss 20%")
  const slPtsMatch = p.match(/(?:stop\s*loss|sl|stoploss)\s*(?:of|at|=|is|to)?\s*(\d+(?:\.\d+)?)\s*(?:pts?|points?)/i) ||
                     p.match(/(\d+(?:\.\d+)?)\s*(?:pts?|points?)\s*(?:stop\s*loss|sl|stoploss)/i);
  const slPctMatch = p.match(/(?:stop\s*loss|sl|stoploss)\s*(?:of|at|=|is|to)?\s*(\d+(?:\.\d+)?)\s*%/i) ||
                     p.match(/(\d+(?:\.\d+)?)\s*%\s*(?:stop\s*loss|sl|stoploss)/i);

  if (slPtsMatch) {
    slots.stop_loss_points = parseFloat(slPtsMatch[1]);
  } else if (slPctMatch) {
    slots.stop_loss_pct = parseFloat(slPctMatch[1]);
  } else if (signals?.stopLossPct != null) {
    slots.stop_loss_pct = signals.stopLossPct;
  }

  // 5. Position Sizing in Lots or Capital
  const lotsMatch = p.match(/(\d+)\s*(?:lots?|contracts?)\b/i);
  if (lotsMatch) {
    slots.position_size_lots = parseInt(lotsMatch[1], 10);
  }

  const capitalMatch = p.match(/(?:capital|fund|margin)\s*(?:of|is|:)?\s*(?:₹|\$|rs\.?)?\s*(\d+(?:\.\d+)?)\s*(lakhs?|lac|l|k|cr|crores?)?/i);
  if (capitalMatch) {
    const rawVal = parseFloat(capitalMatch[1]);
    const unit = (capitalMatch[2] || '').toLowerCase();
    if (unit.startsWith('l')) {
      slots.capital = rawVal * 100000;
    } else if (unit.startsWith('k')) {
      slots.capital = rawVal * 1000;
    } else if (unit.startsWith('cr')) {
      slots.capital = rawVal * 10000000;
    } else {
      slots.capital = rawVal;
    }
  }

  // 6. Indicators extraction
  const extractedInds: string[] = [];
  if (/\b(fibonacci|\bfib\b|retracement|golden\s*ratio|61\.8|38\.2|78\.6|23\.6)\b/i.test(p)) {
    extractedInds.push('FIBONACCI');
  }
  if (/\bsupertrend\b/i.test(p)) extractedInds.push('SUPERTREND');
  if (/\bvwap\b/i.test(p)) extractedInds.push('VWAP');
  if (/\brsi\b/i.test(p)) extractedInds.push('RSI');
  if (/\bema\b/i.test(p)) extractedInds.push('EMA');
  if (/\bsma\b/i.test(p)) extractedInds.push('SMA');
  if (/\bmacd\b/i.test(p)) extractedInds.push('MACD');
  if (/\bbollinger\b/i.test(p)) extractedInds.push('BOLLINGER');
  if (/\badx\b/i.test(p)) extractedInds.push('ADX');
  if (extractedInds.length > 0) {
    slots.indicators = extractedInds;
  }

  const emaPair =
    p.match(/\b(\d+)\s*[\/,]\s*(\d+)\s*(?:ema|sma)\b/i) ||
    p.match(/\b(?:ema|sma)\s*\(?\s*(\d+)\s*[\/,]\s*(\d+)/i) ||
    p.match(/\b(\d+)\s*ema\b.{0,40}?\b(\d+)\s*ema\b/i);
  if (emaPair) {
    slots.fast_period = parseInt(emaPair[1], 10);
    slots.slow_period = parseInt(emaPair[2], 10);
  }
  const rsiPeriodMatch = p.match(/\brsi\s*\(?\s*(\d+)\s*\)?/i);
  if (rsiPeriodMatch) slots.rsi_period = parseInt(rsiPeriodMatch[1], 10);

  // 7. Strike offsets (e.g. "200 points otm", "100 pts otm")
  const otmOffsetMatch = p.match(/(\d+)\s*(?:pts?|points?)\s*otm/i) ||
                         p.match(/otm\s*(?:by\s*)?(\d+)\s*(?:pts?|points?)/i);
  if (otmOffsetMatch) {
    slots.otm_offset_points = parseInt(otmOffsetMatch[1], 10);
    slots.short_call_offset = parseInt(otmOffsetMatch[1], 10);
    slots.short_put_offset = parseInt(otmOffsetMatch[1], 10);
  }

  // 8. Option expiry declarations: same-day or an explicit calendar-day target.
  const dteMatch = p.match(/\b(\d+)\s*(?:dte|days?\s+to\s+expir(?:y|ation))\b/i);
  if (dteMatch) slots.dte_target = parseInt(dteMatch[1], 10);
  else if (/\b(?:zero\s*dte|same\s*day\s*expir(?:y|ation)|today(?:'s)?\s*expir(?:y|ation))\b/i.test(p)) slots.dte_target = 0;

  // 9. Timeframe extraction
  const tfMatch = p.match(/\b(1m|3m|5m|10m|15m|30m|1h|4h|1d|daily)\b/i);
  if (tfMatch) {
    const rawTf = tfMatch[1].toLowerCase();
    slots.candle_interval = rawTf === 'daily' ? '1d' : rawTf;
  } else if (signals?.timeframe) {
    slots.candle_interval = signals.timeframe;
  }

  // 9. Entry trigger timing: Real-time intrabar cross vs. On signal bar close
  if (/\b(real\s*time|intrabar|instant|immediately|as\s*soon\s*as|at\s*the\s*moment|on\s*touch|crosses\s*directly|without\s*waiting)\b/i.test(p)) {
    slots.trigger_timing = 'INTRABAR_REALTIME';
  } else if (/\b(bar\s*close|candle\s*close|on\s*close|after\s*candle\s*closes|wait\s*for\s*close)\b/i.test(p)) {
    slots.trigger_timing = 'BAR_CLOSE';
  }

  return slots;
}

/**
 * Merge blueprint defaults with extracted slots WITHOUT re-injecting SL/TP/entry
 * times the trader never wrote. Catalog defaultSlots are templates, not orders.
 */
function mergeBlueprintSlots(
  bp: StrategyBlueprint,
  extracted: Record<string, any>,
  signals?: any
): Record<string, any> {
  const defaults = { ...(bp.defaultSlots || {}) };
  const userSpecifiedSL =
    extracted.stop_loss_pct != null ||
    extracted.stop_loss_points != null ||
    signals?.stopLossPct != null ||
    signals?.stopLossPoints != null;
  const userSpecifiedTP =
    extracted.target_profit_pct != null ||
    extracted.target_profit_points != null ||
    signals?.targetPct != null ||
    signals?.targetPoints != null;
  const userSpecifiedEntry = extracted.entry_time != null || !!signals?.entryTime;

  if (!userSpecifiedSL) {
    delete defaults.stop_loss_pct;
    delete defaults.stop_loss_points;
  }
  if (!userSpecifiedTP) {
    delete defaults.target_profit_pct;
    delete defaults.target_profit_points;
  }
  if (!userSpecifiedEntry) {
    delete defaults.entry_time;
  }

  // Catalog direction is a template, not the trader's order.
  if (extracted.direction == null && signals?.direction == null) {
    delete defaults.direction;
  }

  return { ...defaults, ...extracted };
}

function synthesizeFibonacci(extractedSlots: Record<string, any>, signals?: any, prompt?: string) {
  const bp = BLUEPRINT_REGISTRY.PRICE_ACTION_FIBONACCI_PULLBACK;
  const p = (prompt || '').toLowerCase();
  const fibMatch = p.match(/\b(61\.8|38\.2|50(?:\.0)?|78\.6|23\.6)\b/);
  if (fibMatch) {
    extractedSlots.fib_level = parseFloat(fibMatch[1]);
  }
  const emaPeriod = p.match(/\b(\d+)\s*ema\b/) || p.match(/\bema\s*\(?\s*(\d+)/);
  if (emaPeriod) {
    extractedSlots.trend_ema = parseInt(emaPeriod[1], 10);
  }
  if (/\b(short|sell|bearish|put|pe|downside)\b/i.test(p) && !/\b(long|buy|bullish|call|ce|upside)\b/i.test(p)) {
    extractedSlots.direction = 'SELL';
  } else if (/\b(long|buy|bullish|call|ce|upside)\b/i.test(p)) {
    extractedSlots.direction = 'BUY';
  }
  const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
  return {
    blueprintId: bp.id,
    confidence: 0.98,
    blueprint: bp,
    extractedSlots: merged,
    synthesizedSpec: bp.generateSpec(merged),
  };
}

function wantsLongOptionsStructure(p: string): boolean {
  return (
    /\b(buy|long|kharido|debit)\b/i.test(p) &&
    !/\b(sell|short|write|writing|credit|becho|bech)\b/i.test(p)
  );
}

export function isComplexOrCustomPrompt(prompt: string): boolean {
  if (!prompt) return false;
  const p = prompt.trim().toLowerCase();

  // If prompt has numbered steps, bullet points, or multi-step logic
  if (/\b(1\.|2\.|3\.|step\s*1|step\s*2|step\s*3|•|-|\*)\b/i.test(p)) {
    return true;
  }

  // If prompt explicitly says "follow these steps", "to model", "calculate", "formula", "cluster", "divergence"
  if (/\b(follow\s+these\s+steps|to\s+model|calculate|formula|cluster|divergence|candlestick\s+confirmation|swing\s+high|swing\s+low)\b/i.test(p)) {
    return true;
  }

  // Count distinct indicators in prompt
  const indicatorMatches = [
    /\brsi\b/i.test(p),
    /\bmacd\b/i.test(p),
    /\b(supertrend|super\s*trend)\b/i.test(p),
    /\b(bollinger|bb)\b/i.test(p),
    /\badx\b/i.test(p),
    /\bvwap\b/i.test(p),
    /\b(ema|sma|moving\s*average)\b/i.test(p),
    /\b(fibonacci|fib\b|retracement)\b/i.test(p),
    /\b(stochastic|stoch)\b/i.test(p),
    /\b(donchian|keltner|ichimoku|psar|cci|obv|mfi)\b/i.test(p),
  ].filter(Boolean).length;

  // If multiple indicators are specified and it is not a pre-certified combo
  if (indicatorMatches >= 2) {
    // Allow known certified combos: "supertrend with ema", "ema with supertrend", "vwap with rsi", etc.
    const isStandardCombo = /\b(supertrend\s*(?:with|and|\+)?\s*ema|ema\s*(?:with|and|\+)?\s*supertrend|vwap\s*(?:with|and|\+)?\s*(rsi|ema|supertrend)|rsi\s*(?:with|and|\+)?\s*(vwap|ema)|macd\s*(?:with|and|\+)?\s*(rsi|ema|supertrend))\b/i.test(p);
    if (!isStandardCombo) return true;
  }

  // If prompt is lengthy (> 80 characters) and describes custom rules/conditions
  if (p.length > 80 && /\b(when|if|and\s+then|entry:|exit:|where|pullback|reversal|breakout)\b/i.test(p)) {
    const isStandardOptionBlueprint = /^(sell|buy)\s+(?:banknifty|nifty|finnifty|sensex)?\s*(?:0?9:20|10:?00|10am)?\s*(?:atm|otm)?\s*(straddle|strangle|iron\s*condor|iron\s*fly)/i.test(p);
    if (!isStandardOptionBlueprint) {
      return true;
    }
  }

  return false;
}

/**
 * Classifies a user prompt into the most accurate certified blueprint
 */
function _classifyPromptToBlueprint(
  prompt: string,
  signals?: any
): ClassificationResult {
  const p = (prompt || '').toLowerCase().trim();
  const extractedSlots = extractSlotsFromPrompt(prompt, signals);
  if ((signals?.ambiguousStockCandidates?.length > 1 || resolveUsTickersFromPrompt(prompt).length > 1) && !isRebalancePrompt(prompt)) {
    throw Object.assign(new Error('Multiple underlying symbols require an explicitly supported multi-instrument strategy; refusing to substitute a default pair.'), { status: 422, statusCode: 422 });
  }

  // ── 0. Systematic Portfolio Rebalancing & Macro Allocation Models ──
  // Check rebalance intent FIRST before single-stock/intraday indicator fallbacks
  if (isRebalancePrompt(prompt)) {
    const isUS = ['SPY', 'QQQ', 'IWM', 'DIA', 'AAPL', 'MSFT', 'NVDA', 'TSLA', 'AMZN', 'META', 'GOOGL', 'AMD', 'TLT', 'GLD', 'IEF', 'BIL'].includes(extractedSlots.symbol?.toUpperCase()) ||
      /\b(us|nyse|nasdaq|spy|qqq|tlt|gld|bil|efa)\b/i.test(p);
    const rebalanceSpec = synthesizeRebalanceStrategy(prompt, isUS ? 'us_equities' : undefined);
    return {
      blueprintId: rebalanceSpec.blueprint_id || rebalanceSpec.strategy_id,
      confidence: 0.99,
      blueprint: {
        id: rebalanceSpec.strategy_id,
        name: rebalanceSpec.strategy_name,
        category: 'ETF_REBALANCE',
        archetype: rebalanceSpec.meta.archetype,
        generateSpec: () => rebalanceSpec,
      } as any,
      extractedSlots: {
        ...extractedSlots,
        symbol: 'PORTFOLIO_REBALANCE',
      },
      synthesizedSpec: rebalanceSpec,
    };
  }

  // If the trader provided a complex, multi-step, multi-indicator, or custom quantitative prompt:
  // DO NOT hijack it with a canned single-indicator blueprint! Let the full LLM synthesizer compile it.
  // Named Fibonacci systems and simple supported indicator forms have their own
  // deterministic synthesizers and must reach them before this generic gate.
  const isExplicitEmaCrossover = /\d+\s*ema\b.{0,40}\b\d+\s*ema\b/i.test(p) &&
    /\b(?:cross|crosses|crossed|crossing|crossover)\b/i.test(p) &&
    !/\b(fibonacci|fib\b|pullback|retracement|swing|breakout)\b/i.test(p);
  if (!isFibonacciPrompt(prompt) && !isExplicitEmaCrossover && (isComplexOrCustomPrompt(prompt) || matchViralStrategy(prompt))) {
    return {
      blueprintId: 'UNKNOWN',
      confidence: 0.0,
      blueprint: null as any,
      extractedSlots,
      synthesizedSpec: null as any,
    };
  }

  // "decay" is an EXIT condition (premium decay), not a sell instruction.
  const isSellingAction = /\b(sell|short|writing|write|becho|bech)\b/i.test(p);
  const isOptionsAsset = /\b(option|options|ce|pe|call|put|straddle|strangle|condor|butterfly|iron\s*fly)\b/i.test(p);
  const isUsSymbol = !/^(?:NSE|BSE|NFO|BFO):/i.test(String(extractedSlots.symbol || '')) && (isUsMarketSymbol(extractedSlots.symbol || '') || ['SPY', 'QQQ', 'IWM', 'DIA', 'AAPL', 'MSFT', 'NVDA', 'TSLA', 'AMZN', 'META', 'GOOGL', 'AMD', 'PLTR', 'COIN', 'ARM', 'SMCI'].includes(extractedSlots.symbol?.toUpperCase()));

  // Fibonacci is a named system. Classify it before options/indicator hijacks
  // so "buy nifty fibonacci setup" cannot become a 9/21 EMA crossover or ATM CE.
  if (isFibonacciPrompt(prompt) && !/\b(straddle|strangle|iron\s*condor|iron\s*fly|iron\s*butterfly)\b/i.test(p)) {
    return synthesizeFibonacci(extractedSlots, signals, prompt);
  }

  // ── 1. Covered Call & Wheel Strategies ──
  if (/\b(covered\s*call|cc\b|wheel\s*strategy|the\s*wheel)\b/i.test(p)) {
    const bp = isUsSymbol ? BLUEPRINT_REGISTRY.US_WHEEL_STRATEGY : BLUEPRINT_REGISTRY.OPTIONS_COVERED_CALL;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.98,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  // ── 2. Cash Secured Put ──
  if (/\b(cash\s*secured|cash\s*secured\s*put|csp)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.OPTIONS_CASH_SECURED_PUT;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.98,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  // ── 3. Calendar Spreads ──
  if (/\b(calendar\s*spread|time\s*spread|horizontal\s*spread)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.OPTIONS_CALENDAR_SPREAD;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.97,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  // ── 4. Long Straddles & Earnings Plays ──
  // "buy nifty straddle" must NOT require buy to be adjacent to straddle.
  if (
    /\bstraddle\b/i.test(p) &&
    (wantsLongOptionsStructure(p) || /\b(earnings|budget)\s*straddle\b/i.test(p))
  ) {
    const bp = BLUEPRINT_REGISTRY.OPTIONS_LONG_STRADDLE;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.98,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  // ── 5. Long Strangle ──
  if (
    (/\bstrangle\b/i.test(p) && wantsLongOptionsStructure(p)) ||
    /\b(gamma\s*blast|expiry\s*gamma)\b/i.test(p)
  ) {
    const bp = BLUEPRINT_REGISTRY.OPTIONS_LONG_STRANGLE;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.97,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  // ── 6. Hedging Strategies (Protective Collar & Protective Put) ──
  if (/\b(protective\s*collar|collar\s*strategy|collar)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.OPTIONS_PROTECTIVE_COLLAR;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.97,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (/\b(protective\s*put|portfolio\s*crash\s*hedge|put\s*protection|hedge\s*(?:my\s*)?portfolio\s*with\s*put)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.OPTIONS_PROTECTIVE_PUT;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.97,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  // ── 7. Neutral Options Selling (Iron Condor, Iron Fly, Strangle, Straddle) ──
  if (/\b(iron\s*condor|condor)\b/i.test(p)) {
    const is0Dte = /\b(0dte|zero\s*dte|same\s*day|today\s*expiry)\b/i.test(p);
    const bp = isUsSymbol
      ? (is0Dte ? BLUEPRINT_REGISTRY.US_0DTE_IRON_CONDOR : BLUEPRINT_REGISTRY.US_IRON_CONDOR)
      : BLUEPRINT_REGISTRY.OPTIONS_IRON_CONDOR;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.98,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (/\b(iron\s*fly|iron\s*butterfly|butterfly)\b/i.test(p)) {
    const is0Dte = /\b(0dte|zero\s*dte|same\s*day)\b/i.test(p);
    const bp = is0Dte ? BLUEPRINT_REGISTRY.US_0DTE_SPX_IRON_FLY : BLUEPRINT_REGISTRY.OPTIONS_IRON_FLY;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.98,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (
    (/\b(strangle)\b/i.test(p) && !wantsLongOptionsStructure(p)) ||
    (isSellingAction && /\b(otm)\b/i.test(p) && /\b(ce\s*(?:and|&|\+)?\s*pe)\b/i.test(p))
  ) {
    const bp = BLUEPRINT_REGISTRY.OPTIONS_SHORT_STRANGLE;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.96,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (
    (/\b(straddle)\b/i.test(p) && !wantsLongOptionsStructure(p)) ||
    (isSellingAction && /\b(ce\s*(?:and|&|\+)?\s*pe|both\s*legs)\b/i.test(p))
  ) {
    const bp = BLUEPRINT_REGISTRY.OPTIONS_SHORT_STRADDLE;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.98,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  // ── 8. Vertical Credit Spreads ──
  if (/\b(bull\s*put|put\s*credit|credit\s*spread\s*(?:on\s*)?put)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.OPTIONS_BULL_PUT_CREDIT;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.97,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (/\b(bear\s*call|call\s*credit|credit\s*spread\s*(?:on\s*)?call)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.OPTIONS_BEAR_CALL_CREDIT;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.97,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  // ── 9. Vertical Debit Spreads ──
  if (/\b(bull\s*call|call\s*debit|debit\s*spread\s*(?:on\s*)?call)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.OPTIONS_BULL_CALL_DEBIT;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.97,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (/\b(bear\s*put|put\s*debit|debit\s*spread\s*(?:on\s*)?put)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.OPTIONS_BEAR_PUT_DEBIT;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.97,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  // ── 10. Single-Leg Directional Option Buying / Selling ──
  if (
    /\b(buy|long|kharido|sell|short|becho)\b/i.test(p) &&
    /\b(ce|pe|call|put)\b/i.test(p) &&
    /\bsupertrend\b/i.test(p) &&
    !/\b(straddle|strangle|spread|condor|butterfly|iron)\b/i.test(p) &&
    !/\b(ema|sma|vwap|rsi|macd|bollinger|fibonacci|\bfib\b|stoch|cpr|pivot|adx)\b/i.test(p)
  ) {
    const bp = BLUEPRINT_REGISTRY.OPTIONS_DIRECTIONAL_MOMENTUM;
    const isPe = /\b(pe|put)\b/i.test(p);
    const isCe = /\b(ce|call)\b/i.test(p);
    if (isPe && !isCe) extractedSlots.instrument_type = 'PE';
    else if (isCe && !isPe) extractedSlots.instrument_type = 'CE';
    extractedSlots.action = wantsLongOptionsStructure(p) || (/\b(buy|long|kharido)\b/i.test(p) && !/\b(sell|short|becho)\b/i.test(p)) ? 'BUY' : 'SELL';
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    const spec = bp.generateSpec(merged);
    spec.entry_conditions = [{
      logic: 'AND',
      conditions: [{
        indicator: 'SUPERTREND',
        params: { period: 10, multiplier: 3 },
        operator: 'CROSSES_ABOVE',
        compare_to: { indicator: 'PRICE' },
      }],
    }];
    return { blueprintId: bp.id, confidence: 0.95, blueprint: bp, extractedSlots: merged, synthesizedSpec: spec };
  }

  // ── 10. Single-Leg Directional Option Buying / Selling ──
  const mentionsOtherIndicators = /\b(ema|sma|supertrend|vwap|rsi|macd|bollinger|fibonacci|\bfib\b|stoch|cpr|pivot|adx)\b/i.test(p);
  const mentionsCreatorOrSetup = /\b(brahmastra|pushkar|subasish|ghanshyam|pani|art\s*of\s*trading|power\s*of\s*stocks|ict|smc)\b/i.test(p);
  if (
    !mentionsOtherIndicators &&
    !mentionsCreatorOrSetup &&
    ((/\b(buy|long|kharido|sell|short|becho)\b/i.test(p) && /\b(ce|pe|call|put)\b/i.test(p) && !/\b(straddle|strangle|spread|condor|butterfly|iron)\b/i.test(p)) ||
    /\b(option\s*buying|option\s*scalp|buy\s*nifty\s*\d+\s*(?:ce|pe))\b/i.test(p))
  ) {
    const bp = BLUEPRINT_REGISTRY.OPTIONS_DIRECTIONAL_MOMENTUM;
    const isPe = /\b(pe|put)\b/i.test(p);
    const isCe = /\b(ce|call)\b/i.test(p);
    if (isPe && !isCe) extractedSlots.instrument_type = 'PE';
    else if (isCe && !isPe) extractedSlots.instrument_type = 'CE';
    extractedSlots.action = wantsLongOptionsStructure(p) || (/\b(buy|long|kharido)\b/i.test(p) && !/\b(sell|short|becho)\b/i.test(p))
      ? 'BUY'
      : (/\b(sell|short|becho)\b/i.test(p) ? 'SELL' : 'BUY');
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.95,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  // ── 11. Futures Arbitrage, Carry & Hedging ──
  if (/\b(basis\s*carry|cash\s*(?:and|&)\s*carry|cash\s*futures\s*basis)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.FUTURES_BASIS_CARRY;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.96,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (/\b(portfolio\s*beta\s*hedge|beta\s*hedge|short\s*(?:nifty|es)\s*futures?\s*hedge)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.FUTURES_PORTFOLIO_HEDGE;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.95,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (/\b(futures\s*calendar|calendar\s*roll|roll\s*spread)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.FUTURES_CALENDAR_ROLL;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.95,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (/\b(covered\s*futures)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.FUTURES_COVERED_COMBO;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.96,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (/\b(pairs?\s*trad(?:e|ing)|stat(?:istical)?\s*arb(?:itrage)?|cointegrat)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.ARB_STATISTICAL_PAIRS;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.96,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  // ── 12. Futures Open Interest (OI) & Trend ──
  if (/\b(open\s*interest|\boi\b|buildup|short\s*covering|long\s*buildup)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.FUTURES_OI_BUILDUP;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.94,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  // ── 13. Equities & Scanners (Trade Ideas 5 Quantitative Pillars) ──
  if (/\b(vcp|volatility\s*contraction|minervini)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.EQUITY_VCP_BREAKOUT;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.96,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (/\b(52\s*week|52w|all\s*time\s*high|mansfield|ath\b)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.EQUITY_52W_HIGH_BREAKOUT;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.95,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (/\b(ohl|open\s*high\s*open\s*low|open\s*=\s*low|open\s*=\s*high)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.EQUITY_OPEN_HIGH_LOW;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.95,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (/\b(vwap\s*(?:2\s*sd|mean\s*reversion|fade|reversion))\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.EQUITY_VWAP_MEAN_REVERSION;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.95,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (/\b(connors|rsi\s*2|rsi\(2\)|dip\s*buy)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.EQUITY_RSI2_PULLBACK;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.95,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (/\b(orb|opening\s*range|initial\s*balance)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.SCANNER_MULTI_STOCK_ORB;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.95,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (
    /\b(top\s*gainers?|pool\s*of\s*stocks|universe|nifty\s*100|nifty\s*500|scan\w*|scanner)\b/i.test(p) &&
    /\b(vwap|pullback|gain)\b/i.test(p)
  ) {
    const bp = BLUEPRINT_REGISTRY.SCANNER_TOP_GAINERS_VWAP_PULLBACK;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.94,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  // ── 14. ETFs & Macro Systematic Allocations ──
  if (/\b(sector\s*rotation|dual\s*momentum|momentum\s*etf)\b/i.test(p)) {
    const isUS = ['SPY', 'QQQ', 'IWM', 'DIA', 'TLT', 'GLD', 'IEF', 'BIL'].includes(extractedSlots.symbol?.toUpperCase()) ||
      /\b(us|nyse|nasdaq|spy|qqq|tlt|gld|bil|efa)\b/i.test(p);
    const rebalanceSpec = synthesizeRebalanceStrategy(prompt, isUS ? 'us_equities' : undefined);
    return {
      blueprintId: 'IN_FACTOR_38_NSE_SECTOR_ETF_DUAL_MOMENTUM',
      confidence: 0.98,
      blueprint: {
        id: 'IN_FACTOR_38_NSE_SECTOR_ETF_DUAL_MOMENTUM',
        name: rebalanceSpec.strategy_name,
        category: 'ETF_REBALANCE',
        archetype: 'IN_ARCH_07_CROSS_SECTIONAL_FACTOR_ROTATION',
        generateSpec: () => rebalanceSpec,
      } as any,
      extractedSlots: { ...extractedSlots, symbol: 'PORTFOLIO_REBALANCE' },
      synthesizedSpec: rebalanceSpec,
    };
  }

  if (/\b(all\s*weather|risk\s*parity|dalio|permanent\s*portfolio|golden\s*triangle)\b/i.test(p)) {
    const isUS = ['SPY', 'QQQ', 'IWM', 'DIA', 'TLT', 'GLD', 'IEF', 'BIL'].includes(extractedSlots.symbol?.toUpperCase()) ||
      /\b(us|nyse|nasdaq|spy|qqq|tlt|gld|bil|efa)\b/i.test(p);
    const rebalanceSpec = synthesizeRebalanceStrategy(prompt, isUS ? 'us_equities' : undefined);
    return {
      blueprintId: isUS ? 'US_FACTOR_16_ALL_WEATHER_RISK_PARITY' : 'IN_ETF_ALL_WEATHER_RISK_PARITY',
      confidence: 0.98,
      blueprint: {
        id: isUS ? 'US_FACTOR_16_ALL_WEATHER_RISK_PARITY' : 'IN_ETF_ALL_WEATHER_RISK_PARITY',
        name: rebalanceSpec.strategy_name,
        category: 'ETF_REBALANCE',
        archetype: isUS ? 'ARCHETYPE_04_CROSS_SECTIONAL_FACTOR_ROTATION' : 'IN_ARCH_07_CROSS_SECTIONAL_FACTOR_ROTATION',
        generateSpec: () => rebalanceSpec,
      } as any,
      extractedSlots: { ...extractedSlots, symbol: 'PORTFOLIO_REBALANCE' },
      synthesizedSpec: rebalanceSpec,
    };
  }

  // ── 15. US Markets Fast-Path ──
  if (isUsSymbol && /\b(iron\s*condor|condor)\b/i.test(p)) {
    const is0Dte = /\b(0dte|zero\s*dte|same\s*day|today\s*expiry)\b/i.test(p);
    const bp = is0Dte ? BLUEPRINT_REGISTRY.US_0DTE_IRON_CONDOR : BLUEPRINT_REGISTRY.US_IRON_CONDOR;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.98,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (/\b(0dte|zero\s*dte)\b/i.test(p) && /\b(iron\s*condor|condor|iron\s*fly|iron\s*butterfly|butterfly)\b/i.test(p)) {
    if (/\b(condor)\b/i.test(p)) {
      const bp = BLUEPRINT_REGISTRY.US_0DTE_IRON_CONDOR;
      const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
      return {
        blueprintId: bp.id,
        confidence: 0.98,
        blueprint: bp,
        extractedSlots: merged,
        synthesizedSpec: bp.generateSpec(merged),
      };
    }
    const bp = BLUEPRINT_REGISTRY.US_0DTE_SPX_IRON_FLY;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.98,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  if (/\b(overnight\s*edge|overnight\s*anomaly|overnight\s*drift|close\s*to\s*open|moc\s*moo)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.US_OVERNIGHT_EDGE;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.96,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  // ── 16. Technical Indicators ──
  // Check if prompt describes a multi-indicator or custom setup that should NOT be hijacked by a single indicator blueprint
  const indicatorCount = [
    /\brsi\b/i.test(p),
    /\bmacd\b/i.test(p),
    /\b(supertrend|super\s*trend)\b/i.test(p),
    /\b(bollinger|bb)\b/i.test(p),
    /\badx\b/i.test(p),
    /\bvwap\b/i.test(p),
    /\b(ema|sma|moving\s*average)\b/i.test(p),
  ].filter(Boolean).length;

  const isMultiIndicatorCustom = indicatorCount >= 2 && !/\b(supertrend\s*(?:with|and|\+)?\s*ema|ema\s*(?:with|and|\+)?\s*supertrend)\b/i.test(p);
  const isNumberedStepCustom = /\b(1\.|2\.|3\.|step\s*1|step\s*2|step\s*3)\b/i.test(p);

  if (!isMultiIndicatorCustom && !isNumberedStepCustom) {
    if (/\b(supertrend\s*(?:crossover|cross|strategy|breakout)|dual\s*supertrend)\b/i.test(p) && !/\b(fibonacci|fib\b|pullback|retracement)\b/i.test(p)) {
      const bp = BLUEPRINT_REGISTRY.FUTURES_SUPERTREND_EMA;
      const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
      return {
        blueprintId: bp.id,
        confidence: 0.95,
        blueprint: bp,
        extractedSlots: merged,
        synthesizedSpec: bp.generateSpec(merged),
      };
    }

    if (/\b(macd\s*(?:crossover|cross|strategy|signal)|dual\s*macd)\b/i.test(p) && !/\b(fibonacci|fib\b|pullback|retracement)\b/i.test(p)) {
      const bp = BLUEPRINT_REGISTRY.INDICATOR_MACD_CROSSOVER;
      const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
      return {
        blueprintId: bp.id,
        confidence: 0.95,
        blueprint: bp,
        extractedSlots: merged,
        synthesizedSpec: bp.generateSpec(merged),
      };
    }

    if (/\b(bollinger\s*(?:bands?\s*)?(?:squeeze|breakout|strategy)|bb\s*(?:squeeze|breakout))\b/i.test(p) && !/\b(fibonacci|fib\b|pullback|retracement)\b/i.test(p)) {
      const bp = BLUEPRINT_REGISTRY.INDICATOR_BOLLINGER_SQUEEZE;
      const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
      return {
        blueprintId: bp.id,
        confidence: 0.95,
        blueprint: bp,
        extractedSlots: merged,
        synthesizedSpec: bp.generateSpec(merged),
      };
    }

    if (/\b(adx\s*(?:trend|strategy|filter|breakout)|dmi\s*(?:cross|crossover))\b/i.test(p) && !/\b(fibonacci|fib\b|pullback|retracement)\b/i.test(p)) {
      const bp = BLUEPRINT_REGISTRY.INDICATOR_ADX_TREND;
      const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
      return {
        blueprintId: bp.id,
        confidence: 0.95,
        blueprint: bp,
        extractedSlots: merged,
        synthesizedSpec: bp.generateSpec(merged),
      };
    }

    if (/\b(rsi\s*(?:strategy|crossover|divergence|reversal|momentum)|trade\s*rsi|relative\s*strength\s*index\s*(?:strategy|crossover))\b/i.test(p) && !/\b(harmonic|elliott)\b/i.test(p)) {
      const bp = BLUEPRINT_REGISTRY.INDICATOR_RSI_MOMENTUM;
      const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
      return {
        blueprintId: bp.id,
        confidence: 0.95,
        blueprint: bp,
        extractedSlots: merged,
        synthesizedSpec: bp.generateSpec(merged),
      };
    }

    if (/\b(vwap\s*(?:pullback|cross|crossover|strategy|bounce|breakout))\b/i.test(p) && !/\b(fibonacci|fib\b|retracement)\b/i.test(p)) {
      const isScannerIntent = /\b(scanner|universe|top\s*gainers|watchlist|screener|all\s*stocks|nifty\s*500)\b/i.test(p);
      const bp = isScannerIntent
        ? BLUEPRINT_REGISTRY.SCANNER_TOP_GAINERS_VWAP_PULLBACK
        : BLUEPRINT_REGISTRY.EQUITY_VWAP_MEAN_REVERSION;
      const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
      return {
        blueprintId: bp.id,
        confidence: 0.94,
        blueprint: bp,
        extractedSlots: merged,
        synthesizedSpec: bp.generateSpec(merged),
      };
    }

    if (/(?:ema\s*cross(?:over)?|moving\s*average\s*cross(?:over)?|sma\s*cross(?:over)?|golden\s*cross|death\s*cross|dual\s*ema|\d+\s*ema\b.{0,40}\b\d+\s*ema|ema\s*\(\s*\d+\s*,\s*\d+\s*\)|\d+\s*\/\s*\d+\s*ema)/i.test(p) && !/\b(fibonacci|fib\b|pullback|retracement|swing|breakout)\b/i.test(p)) {
      const bp = BLUEPRINT_REGISTRY.INDICATOR_EMA_CROSSOVER;
      const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
      return {
        blueprintId: bp.id,
        confidence: 0.94,
        blueprint: bp,
        extractedSlots: merged,
        synthesizedSpec: bp.generateSpec(merged),
      };
    }
  }

  // ── 17. Intelligent Safe Defaults ──
  if (isOptionsAsset && (isSellingAction || p.includes('10am') || p.includes('9:20') || p.includes('decay')) && /\b(straddle|strangle|both\s*legs|atm\s*(?:ce\s*(?:and|&|\+|\/)\s*pe|pe\s*(?:and|&|\+|\/)\s*ce))\b/i.test(p) && !/\b(only\s+(?:ce|pe|call|put)|single\s*leg)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.OPTIONS_SHORT_STRADDLE;
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.90,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  // Final fallback for simple directional option buying — ONLY if no other indicators mentioned
  // If user mentions other indicators (RSI, MACD, etc.), let LLM handle it
  const fallbackMentionsIndicators = /\b(rsi|macd|supertrend|vwap|bollinger|fibonacci|\bfib\b|stoch|adx|ema|sma)\b/i.test(p);
  if (isOptionsAsset && !fallbackMentionsIndicators && /\b(buy\s*(?:call|put|ce|pe|atm|otm)|long\s*(?:call|put|ce|pe)|call\s*buying|put\s*buying)\b/i.test(p)) {
    const bp = BLUEPRINT_REGISTRY.OPTIONS_DIRECTIONAL_MOMENTUM;
    const isPe = /\b(pe|put)\b/i.test(p);
    const isCe = /\b(ce|call)\b/i.test(p);
    if (isPe && !isCe) extractedSlots.instrument_type = 'PE';
    else if (isCe && !isPe) extractedSlots.instrument_type = 'CE';
    extractedSlots.action = wantsLongOptionsStructure(p) || (/\b(buy|long|kharido)\b/i.test(p) && !/\b(sell|short|becho)\b/i.test(p))
      ? 'BUY'
      : (/\b(sell|short|becho)\b/i.test(p) ? 'SELL' : 'BUY');
    const merged = mergeBlueprintSlots(bp, extractedSlots, signals);
    return {
      blueprintId: bp.id,
      confidence: 0.90,
      blueprint: bp,
      extractedSlots: merged,
      synthesizedSpec: bp.generateSpec(merged),
    };
  }

  // No trading strategy pattern recognized: return confidence 0 so conversational / Q&A handlers take over
  return {
    blueprintId: 'UNKNOWN',
    confidence: 0.0,
    blueprint: null as any,
    extractedSlots,
    synthesizedSpec: null as any,
  };
}

/**
 * Classifies a user prompt into the most accurate certified blueprint
 */
export function classifyPromptToBlueprint(
  prompt: string,
  signals?: any
): ClassificationResult {
  const result = _classifyPromptToBlueprint(prompt, signals);
  if (!result || result.confidence < 0.70 || !result.blueprint) return result;

  if (result.blueprintId && !blueprintSatisfiesIdentity(result.blueprintId, prompt)) {
    if (isFibonacciPrompt(prompt)) {
      const fib = synthesizeFibonacci(extractSlotsFromPrompt(prompt, signals), signals, prompt);
      return fib;
    }
    return {
      blueprintId: 'UNKNOWN',
      confidence: 0.0,
      blueprint: null as any,
      extractedSlots: result.extractedSlots,
      synthesizedSpec: null as any,
    };
  }

  const rawExtracted = extractSlotsFromPrompt(prompt, signals);

  // STRICT SEBI/FINRA REGULATORY COMPLIANCE:
  // An algo SaaS platform must NEVER prescribe, recommend, or prepopulate financial price targets
  // or stop loss percentages if the user did NOT explicitly instruct them.
  const userSpecifiedSL = rawExtracted.stop_loss_pct != null || rawExtracted.stop_loss_points != null || signals?.stopLossPct != null;
  const userSpecifiedTP = rawExtracted.target_profit_pct != null || rawExtracted.target_profit_points != null || signals?.targetPct != null;

  if (!userSpecifiedSL) {
    result.extractedSlots.stop_loss_pct = null;
    result.extractedSlots.stop_loss_points = null;
    if (result.synthesizedSpec) {
      if (result.synthesizedSpec.risk_management) {
        result.synthesizedSpec.risk_management.stop_loss = null;
        result.synthesizedSpec.risk_management.stop_loss_pct = null;
        result.synthesizedSpec.risk_management.stop_loss_points = null;
      }
      if (result.synthesizedSpec.exit_condition) {
        result.synthesizedSpec.exit_condition.stop_loss_pct = null;
        result.synthesizedSpec.exit_condition.stop_loss_points = null;
      }
      for (const leg of result.synthesizedSpec.execution_legs || []) {
        if (leg?.leg_risk_mechanics) {
          leg.leg_risk_mechanics.sl_type = 'NONE';
          leg.leg_risk_mechanics.sl_value = null;
        }
      }
    }
  }

  if (!userSpecifiedTP) {
    result.extractedSlots.target_profit_pct = null;
    result.extractedSlots.target_profit_points = null;
    if (result.synthesizedSpec) {
      if (result.synthesizedSpec.risk_management) {
        result.synthesizedSpec.risk_management.target_profit = null;
        result.synthesizedSpec.risk_management.take_profit_pct = null;
        result.synthesizedSpec.risk_management.take_profit_points = null;
      }
      if (result.synthesizedSpec.exit_condition) {
        result.synthesizedSpec.exit_condition.take_profit_pct = null;
        result.synthesizedSpec.exit_condition.take_profit_points = null;
      }
      for (const leg of result.synthesizedSpec.execution_legs || []) {
        if (leg?.leg_risk_mechanics) {
          leg.leg_risk_mechanics.tp_type = 'NONE';
          leg.leg_risk_mechanics.tp_value = null;
        }
      }
    }
  }

  if (result.synthesizedSpec && result.extractedSlots?.trigger_timing) {
    if (!result.synthesizedSpec.entry_condition) result.synthesizedSpec.entry_condition = {};
    result.synthesizedSpec.entry_condition.trigger_timing = result.extractedSlots.trigger_timing;
    result.synthesizedSpec.entry_condition.evaluation_mode = result.extractedSlots.trigger_timing;
  }

  return result;
}

/**
 * Applies deterministic parameter refinements to an existing strategy
 * Updates SL, TP, entry time, square-off, timeframe, lots, or symbol without LLM hallucination.
 */
export function applyRefinementToStrategy(
  previousStrategy: any,
  refinementPrompt: string,
  signals?: any
): any {
  if (!previousStrategy) return null;

  const lp = (refinementPrompt || '').toLowerCase();

  // Guard 1: If prompt matches a certified blueprint with high confidence,
  // check whether it is a different strategy from previousStrategy.
  // Never hijack a new strategy (e.g. 09:20 Straddle, Iron Condor) into an old strategy (e.g. 9/21 EMA)!
  const directMatch = classifyPromptToBlueprint(refinementPrompt, signals);
  if (directMatch && directMatch.confidence >= 0.85 && directMatch.blueprint) {
    const prevArchetype = previousStrategy.meta?.archetype || previousStrategy.archetype || previousStrategy.blueprint_id;
    const isSameBlueprint = prevArchetype && (
      prevArchetype === directMatch.blueprintId ||
      prevArchetype === directMatch.blueprint.archetype ||
      String(prevArchetype).toUpperCase().includes(directMatch.blueprint.archetype)
    );

    if (!isSameBlueprint) {
      // It's a completely different strategy archetype! Do NOT refine the old strategy.
      return null;
    }
  }

  // Guard 2: If prompt is describing a new strategy, distinct indicator rules, or multi-step setup, do NOT treat as a parameter refinement!
  const isExplicitParameterRefinement = /^(change|set|update|modify|convert|switch|make|square[-\s]*off|exit)\b/i.test(lp);
  const isNewStrategyPrompt =
    (!isExplicitParameterRefinement && refinementPrompt.length > 80) ||
    /\b(trade\s+this|to\s+model|follow\s+these\s+steps|fibonacci|retracement|swing\s+high|candlestick\s+confirmation|build|create|generate|backtest|simulate)\b/i.test(lp) ||
    /\b(1\.|2\.|3\.|step\s*1|step\s*2|entry:|exit:)\b/i.test(lp) ||
    (/\b(when|if)\b/i.test(lp) && /\b(crosses|below|above|rsi|macd|supertrend|vwap|bollinger)\b/i.test(lp) && !isExplicitParameterRefinement);

  if (isNewStrategyPrompt) {
    return null;
  }

  const extractedSlots = extractSlotsFromPrompt(refinementPrompt, signals);
  let hasChanged = false;

  // Deep clone to prevent mutating original in memory
  const strat = JSON.parse(JSON.stringify(previousStrategy));

  // Check if user is asking to switch to a completely new blueprint
  const isSwitchingStrategy = /\b(switch\s*to|change\s*to|convert\s*to|make\s*it\s*a|use)\s+(?:iron\s*condor|straddle|strangle|bull\s*put|bear\s*call|covered\s*call|cash\s*secured|vcp|orb)\b/i.test(lp);
  if (isSwitchingStrategy) {
    const newMatch = classifyPromptToBlueprint(refinementPrompt, signals);
    if (newMatch && newMatch.confidence >= 0.85) {
      // Inherit symbol and timeframe from previous strategy if not explicitly overwritten
      const inheritedSlots = {
        symbol: strat.market?.symbols?.[0] || strat.market?.symbol || 'NIFTY50',
        candle_interval: strat.timeframe?.candle_interval || strat.timeframe?.base_timeframe || '15m',
        ...extractedSlots,
      };
      return newMatch.blueprint.generateSpec(inheritedSlots);
    }
  }

  // Convert strategy to Options Execution / Option Buying while preserving all custom indicators and rules
  const wantsOptionBuying = /\b(option\s*buying|option\s*scalp|long\s*options?|buy\s*options?|convert\s+to\s+(?:put\s+)?options?|switch\s+to\s+options?|make\s+it\s+options?)\b/i.test(lp) && !/\b(straddle|strangle|condor|spread)\b/i.test(lp);
  if (wantsOptionBuying) {
    const isPut = /\b(put|pe|bearish|down)\b/i.test(lp);
    const instType = isPut ? 'PE' : 'CE';
    strat.asset_class = 'INDEX_OPTIONS';
    if (strat.market) strat.market.asset_class = 'INDEX_OPTIONS';
    strat.instrument_type = 'INDEX_OPTIONS';
    strat.strategy_structure = 'Option Buying';
    strat.option_structure_type = 'LONG_CALL_OR_PUT';

    const sym = (strat.primary_symbol || (strat.market?.symbols && strat.market.symbols[0]) || '').toUpperCase();
    const isMonthlyOnly = ['BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY'].some(s => sym.includes(s));
    const defaultExpiry = isMonthlyOnly ? 'CURRENT_MONTHLY' : 'CURRENT_WEEKLY';

    // PRESERVE existing entry logic: only add option legs if none exist, keep entry_conditions/indicators intact
    if (!strat.execution_legs || strat.execution_legs.length === 0) {
      strat.execution_legs = [
        {
          leg_id: 'L1',
          instrument_type: instType,
          action: 'BUY',
          strike_selection: { mode: 'ATM', offset_points: 0 },
          lots: strat.position_sizing?.value || 1,
          expiry_preference: defaultExpiry,
          order_type: 'MARKET',
        }
      ];
      strat.legs = strat.execution_legs;
    } else {
      // Update existing legs to be option buying legs, preserve leg structure
      strat.execution_legs = strat.execution_legs.map((l: any, idx: number) => ({
        ...l,
        leg_id: l.leg_id || `L${idx + 1}`,
        instrument_type: instType,
        action: 'BUY',
        strike_selection: l.strike_selection || { mode: 'ATM', offset_points: 0 },
        expiry_preference: (isMonthlyOnly && (l.expiry_preference === 'CURRENT_WEEKLY' || l.expiry_preference === 'NEXT_WEEKLY')) ? 'CURRENT_MONTHLY' : (l.expiry_preference || defaultExpiry),
        order_type: l.order_type || 'MARKET',
      }));
      strat.legs = strat.execution_legs;
    }

    if (strat.meta?.name && !strat.meta.name.toLowerCase().includes('option')) {
      strat.meta.name = `${strat.meta.name} (Option Buying)`;
    }
    hasChanged = true;
  }

  // Update Symbol (only if explicitly specified in the refinement prompt)
  if (extractedSlots.symbol) {
    if (!strat.market) strat.market = {};
    strat.market.symbols = [extractedSlots.symbol];
    strat.market.symbol = extractedSlots.symbol;
    strat.symbol = extractedSlots.symbol;
    if (strat.meta?.name) {
      strat.meta.name = strat.meta.name.replace(/^[A-Z0-9_]+/, extractedSlots.symbol);
    }
    hasChanged = true;
  }

  // Update Timeframe / Candle Interval (preserve square-off time and all existing exit rules)
  if (extractedSlots.candle_interval) {
    if (!strat.timeframe) strat.timeframe = {};
    strat.timeframe.candle_interval = extractedSlots.candle_interval;
    strat.timeframe.base_timeframe = extractedSlots.candle_interval;
    hasChanged = true;
  }

  // Update Scheduled Entry Time
  if (extractedSlots.entry_time) {
    if (!strat.timeframe) strat.timeframe = {};
    strat.timeframe.entry_time = extractedSlots.entry_time;
    if (!strat.entry_condition) strat.entry_condition = {};
    strat.entry_condition.time = extractedSlots.entry_time;
    hasChanged = true;
  }

  // Update Square-off Time
  if (extractedSlots.square_off_time) {
    if (!strat.timeframe) strat.timeframe = {};
    strat.timeframe.square_off_time = extractedSlots.square_off_time;
    strat.timeframe.mandatory_square_off = extractedSlots.square_off_time;
    if (strat.exit_condition) {
      strat.exit_condition.square_off_time = extractedSlots.square_off_time;
    }
    hasChanged = true;
  }

  // Update Stop Loss (Points or Percentage) only when explicitly requested.
  if (extractedSlots.stop_loss_points != null || extractedSlots.stop_loss_pct != null || extractedSlots.target_profit_points != null || extractedSlots.target_profit_pct != null) {
    if (!strat.risk_management) strat.risk_management = {};
    if (!strat.exit_condition) strat.exit_condition = {};
  }

  if (extractedSlots.stop_loss_points != null) {
    strat.exit_condition.stop_loss_points = extractedSlots.stop_loss_points;
    strat.risk_management.stop_loss_points = extractedSlots.stop_loss_points;
    strat.risk_management.stop_loss = { mode: 'POINTS', value: extractedSlots.stop_loss_points };
    hasChanged = true;
  } else if (extractedSlots.stop_loss_pct != null) {
    strat.exit_condition.stop_loss_pct = extractedSlots.stop_loss_pct;
    strat.risk_management.stop_loss_pct = extractedSlots.stop_loss_pct;
    strat.risk_management.stop_loss = { mode: 'PERCENTAGE', value: extractedSlots.stop_loss_pct };
    hasChanged = true;
  }

  // Update Target Profit (Points or Percentage)
  if (extractedSlots.target_profit_points != null) {
    strat.exit_condition.take_profit_points = extractedSlots.target_profit_points;
    strat.risk_management.take_profit_points = extractedSlots.target_profit_points;
    strat.risk_management.target_profit = { mode: 'POINTS', value: extractedSlots.target_profit_points };
    hasChanged = true;
  } else if (extractedSlots.target_profit_pct != null) {
    strat.exit_condition.take_profit_pct = extractedSlots.target_profit_pct;
    strat.risk_management.take_profit_pct = extractedSlots.target_profit_pct;
    strat.risk_management.target_profit = { mode: 'PERCENTAGE', value: extractedSlots.target_profit_pct };
    hasChanged = true;
  }

  // Update Position Sizing Lots
  if (extractedSlots.position_size_lots != null) {
    strat.risk_management.position_size_lots = extractedSlots.position_size_lots;
    if (strat.position_sizing) {
      strat.position_sizing.value = extractedSlots.position_size_lots;
    }
    hasChanged = true;
  }

  // Update indicators only when explicitly requested, not as a side effect of
  // merely mentioning a different timeframe or square-off time.
  const explicitlyChangesIndicator = /\b(rsi|ema|sma|macd|supertrend|vwap|bollinger|fibonacci|indicator|crossover)\b/i.test(lp);
  if (explicitlyChangesIndicator && extractedSlots.indicators && extractedSlots.indicators.length > 0) {
    const existingInds = strat.indicators || strat.entry_condition?.indicators || [];
    const mergedInds = Array.from(new Set([...existingInds, ...extractedSlots.indicators]));
    strat.indicators = mergedInds;
    if (!strat.entry_condition) strat.entry_condition = {};
    strat.entry_condition.indicators = mergedInds;
    hasChanged = true;
  }

  if (extractedSlots.fast_period != null && extractedSlots.slow_period != null) {
    if (!strat.entry_condition) strat.entry_condition = {};
    strat.entry_condition.fast_period = extractedSlots.fast_period;
    strat.entry_condition.slow_period = extractedSlots.slow_period;
    for (const group of strat.entry_conditions || []) {
      for (const condition of group.conditions || []) {
        if (String(condition.indicator || '').toUpperCase() === 'EMA' && condition.compare_to?.indicator) {
          condition.params = { ...(condition.params || {}), period: extractedSlots.fast_period };
          condition.compare_to = {
            ...condition.compare_to,
            params: { ...(condition.compare_to.params || {}), period: extractedSlots.slow_period },
          };
        }
      }
    }
    if (strat.meta?.name) {
      strat.meta.name = strat.meta.name.replace(/EMA\s*\(\s*\d+\s*\/\s*\d+\s*\)/i, `EMA (${extractedSlots.fast_period}/${extractedSlots.slow_period})`);
    }
    if (strat.meta?.description) {
      strat.meta.description = strat.meta.description.replace(/Fast EMA \(\d+\)/i, `Fast EMA (${extractedSlots.fast_period})`).replace(/Slow EMA \(\d+\)/i, `Slow EMA (${extractedSlots.slow_period})`);
    }
    hasChanged = true;
  }

  // Update Trigger Timing (Intrabar Real-Time vs. On Bar Close)
  if (extractedSlots.trigger_timing) {
    if (!strat.entry_condition) strat.entry_condition = {};
    strat.entry_condition.trigger_timing = extractedSlots.trigger_timing;
    strat.entry_condition.evaluation_mode = extractedSlots.trigger_timing;
    hasChanged = true;
  }

  if (!hasChanged) {
    return null;
  }

  return strat;
}

