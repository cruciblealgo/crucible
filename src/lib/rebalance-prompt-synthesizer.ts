/**
 * src/lib/rebalance-prompt-synthesizer.ts
 * Crucible Systematic Wealth & Portfolio Rebalancing Natural Language Synthesizer
 *
 * Converts arbitrary natural language user requests (percentages, tickers, macro conditional shifts)
 * into deterministic, institutional PORTFOLIO_REBALANCE specifications with zero hallucination.
 */

import { resolveStockFromPrompt } from '@/lib/stockDictionary';
import { resolveUsTickersFromPrompt } from '@/lib/us-market-instruments';

export interface SynthesizedRebalanceAsset {
  sym: string;
  name: string;
  category: 'EQUITY' | 'ETF' | 'GOLD' | 'DEBT';
  /** Legacy display-only value; never used as execution or backtest evidence. */
  price: number;
  weightPct: number;
}

export interface RebalanceCashPolicy {
  cash_reserve_weight: string;
  minimum_trade_value: string;
}

export interface SynthesizedRebalanceSpec {
  schema_version: string;
  strategy_id: string;
  blueprint_id?: string;
  strategy_name: string;
  strategyName: string;
  config_type: 'PORTFOLIO_REBALANCE';
  market_segment: 'etfs';
  asset_class: 'etfs';
  symbol: 'PORTFOLIO_REBALANCE';
  asset: 'PORTFOLIO_REBALANCE';
  portfolio_assets: SynthesizedRebalanceAsset[];
  rebalance_cadence: 'MONTHLY' | 'QUARTERLY' | 'SEMI_ANNUAL' | 'ANNUAL' | 'WEEKLY';
  drift_tolerance_pct: number;
  trend_shield_enabled: boolean;
  rebalance_policy: RebalanceCashPolicy;
  timeframe: string;
  timeframeDisplay: string;
  macro_trigger?: {
    indicator: string;
    threshold_pct: number;
    action: string;
    source_sector?: string;
    target_sector?: string;
    details?: string;
  };
  in_session_microstructure: {
    timezone: string;
    order_product_code: 'CNC_DELIVERY';
    rebalance_execution: '1_CLICK_BASKET_CONFIRMATION';
  };
  meta: {
    name: string;
    archetype: string;
    description: string;
    version: string;
    author: string;
    tags: string[];
  };
  market: {
    exchange: string;
    asset_class: 'etfs';
    symbol: 'PORTFOLIO_REBALANCE';
    symbols: string[];
    strike_step?: number;
  };
  execution_legs: any[];
  legs: any[];
  risk_management: {
    stop_loss_pct: null;
    take_profit_pct: null;
    stop_loss: null;
    target_profit: null;
    initial_capital: number;
    position_size_lots: number;
    position_sizing: string;
    max_daily_loss: { mode: string; value: number };
    max_trades_per_day: number;
  };
  supervisor_limits: {
    max_strategy_drawdown_pct: number;
    auto_kill_switch_drawdown_pct: number;
    max_open_positions: number;
    cooldown_after_sl_minutes: number;
  };
  plain_english_summary: string;
}

const KNOWN_TICKER_MAP: Record<string, { sym: string; name: string; category: 'EQUITY' | 'ETF' | 'GOLD' | 'DEBT'; price: number; isUS?: boolean }> = {
  // Indian ETFs
  'NIFTYBEES': { sym: 'NIFTYBEES', name: 'Nippon India Nifty 50 ETF', category: 'ETF', price: 265 },
  'GOLDBEES': { sym: 'GOLDBEES', name: 'Nippon India Gold BeES ETF', category: 'GOLD', price: 74 },
  'LIQUIDBEES': { sym: 'LIQUIDBEES', name: 'Nippon India Liquid ETF', category: 'DEBT', price: 1000 },
  'JUNIORBEES': { sym: 'JUNIORBEES', name: 'Nippon India Nifty Next 50 ETF', category: 'ETF', price: 720 },
  'BANKBEES': { sym: 'BANKBEES', name: 'Nippon India Bank BeES ETF', category: 'ETF', price: 540 },
  'ITBEES': { sym: 'ITBEES', name: 'Nippon India Nifty IT ETF', category: 'ETF', price: 42 },
  'AUTOBEES': { sym: 'AUTOBEES', name: 'Nippon India Nifty Auto ETF', category: 'ETF', price: 285 },
  'MID150BEES': { sym: 'MID150BEES', name: 'Nippon India Nifty Midcap 150 ETF', category: 'ETF', price: 210 },
  'SILVERBEES': { sym: 'SILVERBEES', name: 'Nippon India Silver ETF', category: 'GOLD', price: 95 },
  'CPSEETF': { sym: 'CPSEETF', name: 'CPSE ETF (PSU Basket)', category: 'ETF', price: 92 },

  // Indian Equities
  'RELIANCE': { sym: 'RELIANCE', name: 'Reliance Industries Ltd', category: 'EQUITY', price: 2980 },
  'ONGC': { sym: 'ONGC', name: 'Oil & Natural Gas Corp', category: 'EQUITY', price: 265 },
  'ASIANPAINT': { sym: 'ASIANPAINT', name: 'Asian Paints Ltd', category: 'EQUITY', price: 2480 },
  'BERGEPAINT': { sym: 'BERGEPAINT', name: 'Berger Paints Ltd', category: 'EQUITY', price: 510 },
  'TCS': { sym: 'TCS', name: 'Tata Consultancy Services', category: 'EQUITY', price: 3950 },
  'INFY': { sym: 'INFY', name: 'Infosys Ltd', category: 'EQUITY', price: 1820 },
  'HDFCBANK': { sym: 'HDFCBANK', name: 'HDFC Bank Ltd', category: 'EQUITY', price: 1640 },
  'ICICIBANK': { sym: 'ICICIBANK', name: 'ICICI Bank Ltd', category: 'EQUITY', price: 1250 },
  'TATAMOTORS': { sym: 'TATAMOTORS', name: 'Tata Motors Ltd', category: 'EQUITY', price: 920 },
  'BHARTIARTL': { sym: 'BHARTIARTL', name: 'Bharti Airtel Ltd', category: 'EQUITY', price: 1680 },
  'LT': { sym: 'LT', name: 'Larsen & Toubro Ltd', category: 'EQUITY', price: 3580 },
  'ITC': { sym: 'ITC', name: 'ITC Ltd', category: 'EQUITY', price: 470 },
  'SBIN': { sym: 'SBIN', name: 'State Bank of India', category: 'EQUITY', price: 815 },
  'SUNPHARMA': { sym: 'SUNPHARMA', name: 'Sun Pharmaceutical Ltd', category: 'EQUITY', price: 1780 },
  'BAJFINANCE': { sym: 'BAJFINANCE', name: 'Bajaj Finance Ltd', category: 'EQUITY', price: 6850 },

  // US ETFs
  'SPY': { sym: 'SPY', name: 'SPDR S&P 500 ETF Trust', category: 'ETF', price: 585, isUS: true },
  'QQQ': { sym: 'QQQ', name: 'Invesco QQQ Trust (Nasdaq 100)', category: 'ETF', price: 510, isUS: true },
  'TLT': { sym: 'TLT', name: 'iShares 20+ Year Treasury Bond ETF', category: 'DEBT', price: 92, isUS: true },
  'IEF': { sym: 'IEF', name: 'iShares 7-10 Year Treasury Bond ETF', category: 'DEBT', price: 95, isUS: true },
  'GLD': { sym: 'GLD', name: 'SPDR Gold Shares', category: 'GOLD', price: 245, isUS: true },
  'DBC': { sym: 'DBC', name: 'Invesco DB Commodity Index Fund', category: 'ETF', price: 23, isUS: true },
  'BIL': { sym: 'BIL', name: 'SPDR Bloomberg 1-3 Month T-Bill ETF', category: 'DEBT', price: 91, isUS: true },
  'EFA': { sym: 'EFA', name: 'iShares MSCI EAFE ETF (International)', category: 'ETF', price: 82, isUS: true },
  'IWM': { sym: 'IWM', name: 'iShares Russell 2000 ETF', category: 'ETF', price: 225, isUS: true },
  'TQQQ': { sym: 'TQQQ', name: 'ProShares UltraPro QQQ (3x)', category: 'ETF', price: 74, isUS: true },
  'SVXY': { sym: 'SVXY', name: 'ProShares Short VIX Short-Term Futures ETF', category: 'ETF', price: 105, isUS: true },

  // US Equities
  'AAPL': { sym: 'AAPL', name: 'Apple Inc', category: 'EQUITY', price: 232, isUS: true },
  'MSFT': { sym: 'MSFT', name: 'Microsoft Corp', category: 'EQUITY', price: 415, isUS: true },
  'NVDA': { sym: 'NVDA', name: 'NVIDIA Corp', category: 'EQUITY', price: 142, isUS: true },
  'AMZN': { sym: 'AMZN', name: 'Amazon.com Inc', category: 'EQUITY', price: 198, isUS: true },
  'GOOGL': { sym: 'GOOGL', name: 'Alphabet Inc', category: 'EQUITY', price: 178, isUS: true },
  'META': { sym: 'META', name: 'Meta Platforms Inc', category: 'EQUITY', price: 590, isUS: true },
  'TSLA': { sym: 'TSLA', name: 'Tesla Inc', category: 'EQUITY', price: 250, isUS: true },
};

/**
 * Checks if a natural language prompt describes portfolio rebalancing,
 * multi-asset allocation, macro sector rotation, or wealth preservation.
 */
export function isRebalancePrompt(text: string): boolean {
  if (!text || typeof text !== 'string') return false;
  const lp = stripCashReserveExpression(text).toLowerCase();

  // Explicit rebalancing keywords
  const hasTechnicalIndicators = /\b(rsi|ema|sma|macd|vwap|supertrend|bollinger|crosses\s*(?:above|below))\b/i.test(lp);
  const hasPortfolioStructure = /\b(portfolio|asset\s*allocation|allocation|all[- ]?weather|dual\s*momentum|core[- ]?satellite|risk\s*parity|trend\s*shield|permanent\s*portfolio|golden\s*triangle|equal\s*weight|1\/n|drift|corridor)\b/i.test(lp) || /\d{1,3}%\s*(?:in|to|of)?\s*[a-z]+/i.test(lp);
  if (hasTechnicalIndicators && !hasPortfolioStructure) {
    return false;
  }
  if (/\b(rebalance|rebalancing|rebalanced|rebalancer|portfolio|asset\s*allocation|allocation|all[- ]?weather|dual\s*momentum|core[- ]?satellite|risk\s*parity|trend\s*shield|permanent\s*portfolio|golden\s*triangle)\b/i.test(lp)) {
    return true;
  }

  // Percentage breakdown with multi-asset keywords (e.g. "60% nifty 40% gold" or "80/20")
  if (/\b\d{1,3}%\s*(?:in|to|of)?\s*(?:nifty|gold|equity|stock|debt|bond|liquid|cash|etf|reliance|tcs|spy|qqq)/i.test(lp)) {
    return true;
  }
  if (/\b\d{2}[-/]\d{2}(?:[-/]\d{2})?\s*(?:portfolio|allocation|split|strategy)\b/i.test(lp)) {
    return true;
  }

  // Macro sector rotation phrases (e.g. "if crude goes up, shift from paints to ONGC" or "sell paints and buy ONGC")
  if (/\b(shift|rotate)\s*(?:holdings|exposure|portfolio|weight)?\s*(?:from|between|out\s*of)\b/i.test(lp)) {
    return true;
  }
  if (/\bcrude\s*(?:oil)?.*?(?:paint|ongc|reliance|energy)/i.test(lp)) {
    return true;
  }
  if (/\b(sell|cut|reduce)\s+.*?\s+and\s+(?:buy|add|increase)\b/i.test(lp) && /\b(paints?|ongc|reliance|energy|gold|liquid|it|bank|metal)\b/i.test(lp)) {
    return true;
  }

  // Equal weight portfolio
  if (/\b(equal\s*weight|1\/n)\b/i.test(lp)) {
    return true;
  }

  // Drift corridor with periodic cadence
  if (/\b(drift|corridor)\b/i.test(lp) && /\b(quarterly|monthly|annual|semi[- ]?annual|every\s*\d+\s*months?)\b/i.test(lp)) {
    return true;
  }

  return false;
}

/**
 * Parse constituents, percentages, cadence, drift corridor, and macro triggers
 */
export function parseRebalanceCashPolicy(text: string): RebalanceCashPolicy {
  const match = text.match(/(\d+(?:\.\d+)?)\s*%\s*cash\s+reserve/i) || text.match(/(?:cash\s+reserve|reserve)\s+of\s+(\d+(?:\.\d+)?)\s*%/i);(/(?:\d+(?:\.\d+)?)\s*%\s*cash\s+reserve|\bcash\s+reserve\s+of\s+(?:\d+(?:\.\d+)?)\s*%|\breserve\s+of\s+(?:\d+(?:\.\d+)?)\s*%/i);
  const reservePct = match ? Number(match[1]) : 0;
  if (!Number.isFinite(reservePct) || reservePct < 0 || reservePct >= 100) throw new Error('CASH_RESERVE_INVALID');
  return { cash_reserve_weight: (reservePct / 100).toString(), minimum_trade_value: '100' };
}

export function parseRebalancePrompt(text: string, marketHint?: string): {
  strategyName: string;
  assets: SynthesizedRebalanceAsset[];
  cadence: 'MONTHLY' | 'QUARTERLY' | 'SEMI_ANNUAL' | 'ANNUAL' | 'WEEKLY';
  driftPct: number;
  trendShield: boolean;
  macroTrigger?: any;
  isUS: boolean;
} {
  const lp = stripCashReserveExpression(text).toLowerCase();
  const isUS = marketHint === 'us_equities' || /\b(us|nyse|nasdaq|spy|qqq|tlt|gld|bil|efa|apple|nvda|microsoft)\b/i.test(lp);

  // 1. Cadence Extraction
  let cadence: 'MONTHLY' | 'QUARTERLY' | 'SEMI_ANNUAL' | 'ANNUAL' | 'WEEKLY' = 'MONTHLY';
  if (/\bquarterly\b/i.test(lp) || /\bevery\s*3\s*months\b/i.test(lp)) {
    cadence = 'QUARTERLY';
  } else if (/\b(semi[- ]?annual|half[- ]?yearly|every\s*6\s*months)\b/i.test(lp)) {
    cadence = 'SEMI_ANNUAL';
  } else if (/\b(annual|yearly|every\s*year)\b/i.test(lp)) {
    cadence = 'ANNUAL';
  } else if (/\bweekly\b/i.test(lp)) {
    cadence = 'WEEKLY';
  }

  // Validate cadence - fail closed on unsupported values
  if (cadence === 'WEEKLY' || cadence === 'SEMI_ANNUAL') {
    throw new Error('PORTFOLIO_CADENCE_UNSUPPORTED: Supported cadences are MONTHLY, QUARTERLY, and ANNUAL.');
  }

  // 2. Drift Tolerance Corridor Extraction
  let driftPct = 5.0;
  const driftMatch = lp.match(/(?:drift\s*(?:corridor|tolerance)?|tolerance|corridor)\s*(?:of)?\s*(?:±|\+\/-)?\s*(\d+(?:\.\d+)?)\s*%?/i) ||
                     lp.match(/(\d+(?:\.\d+)?)\s*%\s*(?:drift|corridor)/i);
  if (driftMatch && driftMatch[1]) {
    const val = parseFloat(driftMatch[1]);
    if (!isNaN(val) && val > 0 && val <= 30) {
      driftPct = val;
    }
  }

  // 3. Trend Shield Filter
  const trendShield = /\b(enable\s*(?:the\s*)?(?:trend\s*)?shield|200\s*[- ]?dma\s*(?:trend\s*)?shield|with\s*(?:a\s*)?trend\s*shield)\b/i.test(lp) && !/\b(no\s*shield|disable\s*shield|without\s*trend\s*filter)\b/i.test(lp);

  // 4. Macro Trigger Extraction (e.g. Crude Oil Price Shocks)
  let macroTrigger: any = undefined;
  if (/\bcrude\b/i.test(lp) || /\boil\b/i.test(lp)) {
    const rocMatch = lp.match(/(?:crude|oil).*?(\d+)\s*%/i);
    const roc = rocMatch ? parseFloat(rocMatch[1]) : 15.0;
    macroTrigger = {
      indicator: 'CRUDE_OIL_20D_ROC',
      threshold_pct: roc,
      action: 'SHIFT_SECTOR_HOLDINGS',
      source_sector: 'CONSUMER_PAINTS',
      target_sector: 'UPSTREAM_ENERGY',
      details: `When Brent/MCX Crude Oil surges >${roc}% over 20 sessions, reallocate from paint manufacturers to upstream energy producers.`,
    };
  }

  // Check for unsupported macro triggers
  if (macroTrigger) {
    throw new Error('PORTFOLIO_RULE_UNSUPPORTED: Macro rotation triggers are unsupported in portfolio rebalance.');
  }

  // 5. Constituents & Weight Extraction
  const extractedAssets: SynthesizedRebalanceAsset[] = [];
  const foundSymbols = new Set<string>();

  // A. Percentage-based extraction (e.g. "60% NIFTYBEES, 20% GOLDBEES, 20% LIQUIDBEES")
  const pctRegex = /(\d{1,3}(?:\.\d+)?)\s*%\s*(?:in|to|of)?\s*([a-zA-Z0-9_]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = pctRegex.exec(stripCashReserveExpression(text))) !== null) {
    const weight = parseFloat(match[1]);
    const rawTarget = match[2].toUpperCase().trim();
    const resolved = /\b(cash|reserve)\b/i.test(rawTarget) ? null : resolveAssetToken(rawTarget, isUS);
    if (resolved && !foundSymbols.has(resolved.sym)) {
      foundSymbols.add(resolved.sym);
      extractedAssets.push({
        ...resolved,
        weightPct: weight,
      });
    }
  }

  // Also check reverse syntax (e.g. "NIFTY: 60%, GOLD: 20%, LIQUID: 20%")
  const revPctRegex = /([a-zA-Z0-9_]+)\s*[:=-]?\s*(\d{1,3}(?:\.\d+)?)\s*%/gi;
  while ((match = revPctRegex.exec(stripCashReserveExpression(text))) !== null) {
    const rawTarget = match[1].toUpperCase().trim();
    const weight = parseFloat(match[2]);
    const resolved = /\b(cash|reserve)\b/i.test(rawTarget) ? null : resolveAssetToken(rawTarget, isUS);
    if (resolved && !foundSymbols.has(resolved.sym)) {
      foundSymbols.add(resolved.sym);
      extractedAssets.push({
        ...resolved,
        weightPct: weight,
      });
    }
  }

  // A2. Multi-word and named company scanner (e.g. "Asian Paints", "Reliance", "ONGC")
  const textUpper = stripCashReserveExpression(text).toUpperCase();
  const knownPhrases: Array<{ match: RegExp; sym: string }> = [
    { match: /\bASIAN\s*PAINTS?\b/i, sym: 'ASIANPAINT' },
    { match: /\bBERGER\s*PAINTS?\b/i, sym: 'BERGEPAINT' },
    { match: /\bRELIANCE(?:\s*IND(?:USTRIES)?)?\b/i, sym: 'RELIANCE' },
    { match: /\bONGC\b/i, sym: 'ONGC' },
    { match: /\bTATA\s*MOTORS?\b/i, sym: 'TATAMOTORS' },
    { match: /\bBAJAJ\s*FINANCE\b/i, sym: 'BAJFINANCE' },
    { match: /\bSUN\s*PHARMA\b/i, sym: 'SUNPHARMA' },
    { match: /\bBHARTI\s*AIRTEL\b|\bAIRTEL\b/i, sym: 'BHARTIARTL' },
    { match: /\bL\s*&\s*T\b|\bLARSEN\b/i, sym: 'LT' },
    { match: /\bTCS\b|\bTATA\s*CONSULTANCY\b/i, sym: 'TCS' },
    { match: /\bINFOSYS\b|\bINFY\b/i, sym: 'INFY' },
    { match: /\bHDFC(?:\s*BANK)?\b/i, sym: 'HDFCBANK' },
    { match: /\bICICI(?:\s*BANK)?\b/i, sym: 'ICICIBANK' },
    { match: /\bSBI(?:\s*BANK)?\b|\bSTATE\s*BANK\b/i, sym: 'SBIN' },
    { match: /\bNIFTY(?:\s*50)?\b|\bNIFTYBEES\b/i, sym: 'NIFTYBEES' },
    { match: /\bBANKBEES\b|\bBANK\s*NIFTY\b|\bBANKING\s*ETF\b/i, sym: 'BANKBEES' },
    { match: /\bIT(?:\s*BEES)?\b|\bNIFTY\s*IT\b/i, sym: isUS ? 'QQQ' : 'ITBEES' },
    { match: /\bAUTO(?:\s*BEES)?\b/i, sym: 'AUTOBEES' },
    { match: /\bGOLD(?:\s*BEES)?\b/i, sym: isUS ? 'GLD' : 'GOLDBEES' },
    { match: /\bLIQUID(?:\s*BEES)?\b/i, sym: isUS ? 'BIL' : 'LIQUIDBEES' },
    { match: /\bAPPLE\b|\bAAPL\b/i, sym: 'AAPL' },
    { match: /\bNVIDIA\b|\bNVDA\b/i, sym: 'NVDA' },
    { match: /\bMICROSOFT\b|\bMSFT\b/i, sym: 'MSFT' },
    { match: /\bAMAZON\b|\bAMZN\b/i, sym: 'AMZN' },
    { match: /\bGOOGLE\b|\bALPHABET\b|\bGOOGL\b/i, sym: 'GOOGL' },
    { match: /\bTESLA\b|\bTSLA\b/i, sym: 'TSLA' },
    { match: /\bSPY\b|\bS&P\s*500\b/i, sym: 'SPY' },
    { match: /\bQQQ\b|\bNASDAQ\b/i, sym: 'QQQ' },
    { match: /\bTLT\b|\bBONDS\b|\bTREASURIES\b/i, sym: 'TLT' },
  ];

  for (const item of knownPhrases) {
    if (item.match.test(textUpper) && !foundSymbols.has(item.sym)) {
      const assetInfo = KNOWN_TICKER_MAP[item.sym];
      if (assetInfo) {
        foundSymbols.add(item.sym);
        // If this is macro rotation (e.g. shift from source to target)
        let weight = 0;
        if (macroTrigger) {
          if (item.sym === 'RELIANCE' || item.sym === 'ONGC') weight = 35;
          else if (item.sym === 'ASIANPAINT' || item.sym === 'BERGEPAINT') weight = 10;
          else if (item.sym === 'GOLDBEES' || item.sym === 'LIQUIDBEES') weight = 10;
        }
        extractedAssets.push({
          ...assetInfo,
          weightPct: weight,
        });
      }
    }
  }

  // Always ensure defensive ballast (Gold & Liquid) for macro sector rotators if not already present
  if (macroTrigger && extractedAssets.length >= 2) {
    if (!foundSymbols.has('GOLDBEES') && !foundSymbols.has('GLD')) {
      const g = isUS ? KNOWN_TICKER_MAP['GLD'] : KNOWN_TICKER_MAP['GOLDBEES'];
      extractedAssets.push({ ...g, weightPct: 10 });
      foundSymbols.add(g.sym);
    }
    if (!foundSymbols.has('LIQUIDBEES') && !foundSymbols.has('BIL')) {
      const l = isUS ? KNOWN_TICKER_MAP['BIL'] : KNOWN_TICKER_MAP['LIQUIDBEES'];
      extractedAssets.push({ ...l, weightPct: 10 });
      foundSymbols.add(l.sym);
    }
  }

  // B. Token-based extraction without explicit weights (e.g. "shift from Asian Paints to Reliance and ONGC")
  if (extractedAssets.length === 0) {
    const words = text.split(/[\s,;+&/]+/).map(w => w.toUpperCase().trim());
    for (const w of words) {
      const resolved = resolveAssetToken(w, isUS);
      if (resolved && !foundSymbols.has(resolved.sym)) {
        foundSymbols.add(resolved.sym);
        extractedAssets.push({
          ...resolved,
          weightPct: 0,
        });
      }
    }
  }

  // C. Fail closed: require explicit assets
  if (extractedAssets.length === 0) {
    throw new Error('PORTFOLIO_ASSETS_REQUIRED: Please specify explicit assets and allocation percentages (e.g., 60% NIFTYBEES and 40% GOLDBEES).');
  }

  // D. Preserve explicit user weights, or distribute equally when equal-weight / 1/N is requested.
  const cashReservePct = Number(parseRebalanceCashPolicy(text).cash_reserve_weight) * 100;
  const targetInvestedPct = Math.max(1, 100 - cashReservePct);
  const isEqualWeightReq = /\b(equal\s*weight|equally\s*weighted|1\/n)\b/i.test(lp);
  if (extractedAssets.some(a => a.weightPct <= 0) && isEqualWeightReq) {
    const n = extractedAssets.length;
    const baseWeight = Math.floor((targetInvestedPct / n) * 100) / 100;
    let running = 0;
    for (let i = 0; i < n; i++) {
      const w = i === n - 1 ? Number((targetInvestedPct - running).toFixed(2)) : baseWeight;
      extractedAssets[i].weightPct = w;
      running += w;
    }
  }

  const totalWeight = extractedAssets.reduce((acc, a) => acc + (a.weightPct || 0), 0);
  
  // Check for missing weights
  const hasZeroWeights = extractedAssets.some(a => a.weightPct <= 0);
  if (hasZeroWeights || totalWeight <= 0) {
    throw new Error('PORTFOLIO_WEIGHTS_REQUIRED: Every asset must have an explicit percentage weight.');
  }
  if (Math.abs(totalWeight + cashReservePct - 100) > 0.01) {
    throw new Error(`PORTFOLIO_WEIGHT_SUM_INVALID: target weights (${totalWeight}%) plus cash reserve (${cashReservePct}%) must equal exactly 100%.`);
  }

  // E. Derive Title
  let derivedName = 'Personalized Systematic Rebalancer';
  if (extractedAssets.length === 2) {
    derivedName = `${extractedAssets[0].sym} & ${extractedAssets[1].sym} (${extractedAssets[0].weightPct}/${extractedAssets[1].weightPct}) Rebalancer`;
  } else if (extractedAssets.length === 3) {
    derivedName = `${extractedAssets[0].sym} + ${extractedAssets[1].sym} + ${extractedAssets[2].sym} Multi-Asset Rebalancer`;
  } else if (extractedAssets.length > 3) {
    derivedName = `${extractedAssets.length}-Asset Systematic Wealth Compounder`;
  }

  return {
    strategyName: derivedName,
    assets: extractedAssets,
    cadence,
    driftPct,
    trendShield,
    macroTrigger,
    isUS,
  };
}

/**
 * Resolves fuzzy names and slang into clean ticker specs
 */

const STOP_WORDS = new Set([
  'BY', 'IN', 'TO', 'OF', 'THE', 'AND', 'OR', 'IF', 'UP', 'DOWN', 'ON', 'AT', 'FOR', 'FROM', 'OUT',
  'GOES', 'GO', 'WENT', 'SHIFT', 'ROTATE', 'REBALANCE', 'HOLDINGS', 'PORTFOLIO', 'STOCKS', 'EQUITY',
  'ALLOCATION', 'WEIGHT', 'WEIGHTS', 'CORRIDOR', 'DRIFT', 'TOLERANCE', 'CRUDE', 'OIL', 'WHEN',
  'PRICE', 'PERCENT', 'PERCENTAGE', 'CADENCE', 'MONTHLY', 'QUARTERLY', 'ANNUAL', 'WEEKLY',
  'IS', 'ARE', 'WAS', 'WERE', 'WITH', 'THAN', 'MORE', 'LESS', 'ABOVE', 'BELOW', 'SURGES', 'RISES',
  'DROPS', 'FALLS', 'MAKE', 'KEEP', 'HAVE', 'WANT', 'LIKE', 'SOME', 'THAT', 'THIS', 'BETWEEN',
  'EACH', 'ACROSS', 'BOTH', 'ALL', 'OVER', 'UNDER', 'INTO', 'MY', 'OUR', 'USER', 'TRADING',
  'RAY', 'DALIO', 'WEATHER', 'ALLWEATHER', 'RISK', 'PARITY', 'GROWTH', 'VALUE', 'DIVIDEND',
  'MOMENTUM', 'STRATEGY', 'INVEST', 'INVESTING', 'SYSTEMATIC', 'BASKET', 'MODEL', 'MODELS',
]);

function stripCashReserveExpression(text: string): string {
  return text.replace(/(?:\d+(?:\.\d+)?\s*%\s*cash\s+reserve|\bcash\s+reserve\s+of\s+\d+(?:\.\d+)?\s*%|\breserve\s+of\s+\d+(?:\.\d+)?\s*%)/ig, '');
}

function resolveAssetToken(token: string, preferUS = false, allowUnknown = false): SynthesizedRebalanceAsset | null {
  const clean = token.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean || clean.length < 2) return null;
  if (STOP_WORDS.has(clean)) return null;

  // Direct Match
  if (KNOWN_TICKER_MAP[clean]) {
    return { ...KNOWN_TICKER_MAP[clean], weightPct: 0 };
  }

  // Fuzzy Aliases
  if (clean === 'NIFTY' || clean === 'NIFTY50' || clean === 'LARGECAP') {
    return { ...KNOWN_TICKER_MAP['NIFTYBEES'], weightPct: 0 };
  }
  if (clean === 'GOLD' || clean === 'SONA') {
    return preferUS ? { ...KNOWN_TICKER_MAP['GLD'], weightPct: 0 } : { ...KNOWN_TICKER_MAP['GOLDBEES'], weightPct: 0 };
  }
  if (clean === 'CASH' || clean === 'LIQUID' || clean === 'DEBT') {
    return preferUS ? { ...KNOWN_TICKER_MAP['BIL'], weightPct: 0 } : { ...KNOWN_TICKER_MAP['LIQUIDBEES'], weightPct: 0 };
  }
  if (clean === 'MIDCAP' || clean === 'JUNIOR') {
    return { ...KNOWN_TICKER_MAP['JUNIORBEES'], weightPct: 0 };
  }
  if (clean === 'BANK' || clean === 'BANKING') {
    return { ...KNOWN_TICKER_MAP['BANKBEES'], weightPct: 0 };
  }
  if (clean === 'IT' || clean === 'TECH') {
    return preferUS ? { ...KNOWN_TICKER_MAP['QQQ'], weightPct: 0 } : { ...KNOWN_TICKER_MAP['ITBEES'], weightPct: 0 };
  }
  if (clean === 'PAINT' || clean === 'PAINTS' || clean === 'ASIAN') {
    return { ...KNOWN_TICKER_MAP['ASIANPAINT'], weightPct: 0 };
  }
  if (clean === 'BONDS' || clean === 'TREASURIES') {
    return { ...KNOWN_TICKER_MAP['TLT'], weightPct: 0 };
  }

  // Dynamic lookup via stockDictionary (India) or us-market-instruments (US)
  if (preferUS) {
    const usMatches = resolveUsTickersFromPrompt(clean);
    if (usMatches.length > 0) {
      const instrument = usMatches[0];
      return {
        sym: instrument.symbol,
        name: instrument.symbol,
        category: instrument.kind === 'ETF' ? 'ETF' : instrument.kind === 'INDEX' ? 'ETF' : 'EQUITY',
        price: 100,
        weightPct: 0,
      };
    }
  } else {
    const resolution = resolveStockFromPrompt(clean);
    if (resolution.exact) {
      const entry = resolution.exact;
      let category: 'EQUITY' | 'ETF' | 'GOLD' | 'DEBT' = 'EQUITY';
      if (entry.assetClass === 'ETF') category = 'ETF';
      else if (entry.assetClass === 'INDEX') category = 'ETF';
      else if (entry.assetClass === 'COMMODITY') category = 'GOLD';
      return {
        sym: entry.symbol,
        name: entry.name,
        category,
        price: 500,
        weightPct: 0,
      };
    }
  }

  // Only allow custom unknown tickers if explicitly specified with a weight or ticker format
  if (allowUnknown && clean.length >= 2 && clean.length <= 6 && !STOP_WORDS.has(clean)) {
    return {
      sym: clean,
      name: `${clean} Holdings`,
      category: preferUS ? 'ETF' : 'EQUITY',
      price: preferUS ? 100 : 500,
      weightPct: 0,
    };
  }
  return null;
}

/**
 * Synthesizes a master SynthesisSpec for any natural language rebalance prompt
 */
export function synthesizeRebalanceStrategy(prompt: string, marketHint?: string): SynthesizedRebalanceSpec {
  const parsed = parseRebalancePrompt(prompt, marketHint);
  const isUS = parsed.isUS;
  const assetSymbols = parsed.assets.map(a => a.sym);
  const assetBreakdown = parsed.assets.map(a => `${a.weightPct}% ${a.sym} (${a.name})`).join(', ');

  const summary = `${parsed.strategyName}: Allocates across ${parsed.assets.length} constituent assets [${assetBreakdown}]. Rebalances on a ${parsed.cadence.toLowerCase()} schedule with a ±${parsed.driftPct}% drift corridor. ${parsed.trendShield ? 'Includes 200-DMA Trend Shield for capital preservation during market downturns.' : ''}${parsed.macroTrigger ? ` Includes conditional macro rotation: ${parsed.macroTrigger.details}` : ''}`;

  const specId = `rebalance-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 7)}`;

  return {
    schema_version: isUS ? '3.1.0-US' : '3.1.0-IN',
    strategy_id: specId,
    strategy_name: parsed.strategyName,
    strategyName: parsed.strategyName,
    config_type: 'PORTFOLIO_REBALANCE',
    market_segment: 'etfs',
    asset_class: 'etfs',
    symbol: 'PORTFOLIO_REBALANCE',
    asset: 'PORTFOLIO_REBALANCE',
    portfolio_assets: parsed.assets,
    rebalance_cadence: parsed.cadence,
    drift_tolerance_pct: parsed.driftPct,
    trend_shield_enabled: parsed.trendShield,
    rebalance_policy: parseRebalanceCashPolicy(prompt),
    macro_trigger: parsed.macroTrigger,
    timeframe: '1Day',
    timeframeDisplay: '1Day',
    in_session_microstructure: {
      timezone: isUS ? 'America/New_York' : 'Asia/Kolkata',
      order_product_code: 'CNC_DELIVERY',
      rebalance_execution: '1_CLICK_BASKET_CONFIRMATION',
    },
    meta: {
      name: parsed.strategyName,
      archetype: 'PORTFOLIO_REBALANCE',
      description: summary,
      version: '3.1.0',
      author: 'Crucible Systematic Rebalancer',
      tags: ['rebalance', 'etf', 'systematic-investing', isUS ? 'us-market' : 'nse-demat'],
    },
    market: {
      exchange: isUS ? 'NYSE' : 'NSE',
      asset_class: 'etfs',
      symbol: 'PORTFOLIO_REBALANCE',
      symbols: assetSymbols,
    },
    execution_legs: [],
    legs: [],
    risk_management: {
      stop_loss_pct: null,
      take_profit_pct: null,
      stop_loss: null,
      target_profit: null,
      initial_capital: isUS ? 25000 : 200000,
      position_size_lots: 1,
      position_sizing: 'PERCENTAGE_WEIGHT',
      max_daily_loss: { mode: isUS ? 'USD' : 'RUPEES', value: isUS ? 2000 : 15000 },
      max_trades_per_day: 1,
    },
    supervisor_limits: {
      max_strategy_drawdown_pct: 15.0,
      auto_kill_switch_drawdown_pct: 25.0,
      max_open_positions: parsed.assets.length,
      cooldown_after_sl_minutes: 0,
    },
    plain_english_summary: summary,
  };
}
