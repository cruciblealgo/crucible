/**
 * src/lib/furnace-self-healing.ts
 * Furnace-1 Closed-Loop Self-Healing Engine
 * Crucible Technologies Pvt Ltd — CONFIDENTIAL
 *
 * Automatically detects, diagnoses, and repairs flawed strategy ASTs,
 * missing indicator definitions, timeframe mismatches, and backtest runtime errors
 * before the user ever sees a crash.
 */

import { isUsMarketSymbol } from './market-hours';

export interface HealingResult {
  repaired: boolean;
  healedStrategy: any;
  fixesApplied: string[];
  diagnosticType: string;
}

/**
 * Standard default indicator configurations when conditions reference undeclared indicators.
 */
const DEFAULT_INDICATOR_CONFIGS: Record<string, { id: string; name: string; params: Record<string, any> }> = {
  RSI: { id: 'rsi_14', name: 'RSI', params: { period: 14 } },
  EMA: { id: 'ema_20', name: 'EMA', params: { period: 20 } },
  SMA: { id: 'sma_50', name: 'SMA', params: { period: 50 } },
  VWAP: { id: 'vwap', name: 'VWAP', params: {} },
  MACD: { id: 'macd', name: 'MACD', params: { fast: 12, slow: 26, signal: 9 } },
  SUPERTREND: { id: 'supertrend', name: 'SUPERTREND', params: { period: 10, multiplier: 3 } },
  ATR: { id: 'atr_14', name: 'ATR', params: { period: 14 } },
  BOLLINGER: { id: 'bollinger', name: 'BOLLINGER', params: { period: 20, std_dev: 2 } },
  ADX: { id: 'adx_14', name: 'ADX', params: { period: 14 } },
  FIBONACCI: { id: 'fib', name: 'FIBONACCI', params: { ratio: 61.8, lookback: 50 } },
};

/**
 * Normalize and auto-repair timeframe strings
 */
function normalizeTimeframe(tf: any): { value: string; repaired: boolean } {
  if (!tf || typeof tf !== 'string') return { value: '15m', repaired: true };
  const raw = tf.trim().toLowerCase();

  if (raw === '1' || raw === '1min' || raw === '1m') return { value: '1m', repaired: raw !== '1m' };
  if (raw === '3' || raw === '3min' || raw === '3m') return { value: '3m', repaired: raw !== '3m' };
  if (raw === '5' || raw === '5min' || raw === '5m') return { value: '5m', repaired: raw !== '5m' };
  if (raw === '15' || raw === '15min' || raw === '15m') return { value: '15m', repaired: raw !== '15m' };
  if (raw === '30' || raw === '30min' || raw === '30m') return { value: '30m', repaired: raw !== '30m' };
  if (raw === '60' || raw === '1h' || raw === '1hour' || raw === 'hour') return { value: '1h', repaired: raw !== '1h' };
  if (raw === 'd' || raw === 'day' || raw === 'daily' || raw === '1d' || raw === '1day') return { value: '1d', repaired: tf !== '1d' };

  return { value: tf, repaired: false };
}

/**
 * Closed-Loop Strategy AST Healer
 */
export function healStrategyPayload(strategy: any, errorMessage?: string): HealingResult {
  if (!strategy || typeof strategy !== 'object') {
    return {
      repaired: false,
      healedStrategy: strategy,
      fixesApplied: [],
      diagnosticType: 'INVALID_OBJECT',
    };
  }

  const healed = JSON.parse(JSON.stringify(strategy));
  const fixesApplied: string[] = [];

  // 1. Timeframe Repair
  if (healed.timeframe) {
    if (typeof healed.timeframe === 'string') {
      const { value, repaired } = normalizeTimeframe(healed.timeframe);
      if (repaired) {
        healed.timeframe = value;
        fixesApplied.push(`Normalized timeframe string to '${value}'`);
      }
    } else if (typeof healed.timeframe === 'object') {
      const currentInterval = healed.timeframe.candle_interval || healed.timeframe.interval || '15m';
      const { value, repaired } = normalizeTimeframe(currentInterval);
      if (repaired || !healed.timeframe.candle_interval) {
        healed.timeframe.candle_interval = value;
        fixesApplied.push(`Normalized candle_interval to '${value}'`);
      }
      if (!healed.timeframe.period) {
        healed.timeframe.period = value === '1D' ? '1y' : '3mo';
        fixesApplied.push(`Defaulted backtesting period to '${healed.timeframe.period}'`);
      }
    }
  } else {
    healed.timeframe = { candle_interval: '15m', period: '3mo' };
    fixesApplied.push("Injected default timeframe: { candle_interval: '15m', period: '3mo' }");
  }

  // 2. Market & Symbol Harmonization
  const symbol =
    healed.market?.symbol ||
    healed.market?.symbols?.[0] ||
    healed.symbol ||
    healed.asset ||
    'NIFTY50';

  if (!healed.market) {
    healed.market = {};
  }

  const isUs = isUsMarketSymbol(symbol);
  if (isUs) {
    if (!healed.market.exchange || healed.market.exchange === 'NSE' || healed.market.exchange === 'BSE') {
      healed.market.exchange = 'NASDAQ';
      fixesApplied.push(`Calibrated US symbol '${symbol}' exchange to NASDAQ`);
    }
    if (!healed.market.market_regime) {
      healed.market.market_regime = 'US';
    }
  } else {
    if (!healed.market.exchange || healed.market.exchange === 'NASDAQ' || healed.market.exchange === 'NYSE') {
      healed.market.exchange = 'NSE';
      fixesApplied.push(`Calibrated Indian symbol '${symbol}' exchange to NSE`);
    }
    if (!healed.market.market_regime) {
      healed.market.market_regime = 'INDIA';
    }
  }

  if (!healed.market.symbols || !Array.isArray(healed.market.symbols) || healed.market.symbols.length === 0) {
    healed.market.symbols = [symbol];
    fixesApplied.push(`Ensured market.symbols array contains ['${symbol}']`);
  }

  // 3. Market Hours & Square-off Repair
  if (isUs) {
    if (healed.execution_rules?.mandatory_square_off === '15:15') {
      healed.execution_rules.mandatory_square_off = '15:55';
      fixesApplied.push('Aligned US intraday square-off to 15:55 ET');
    }
    if (healed.execution?.entry_time === '09:15') {
      healed.execution.entry_time = '09:30';
      fixesApplied.push('Aligned US session entry time from IST 09:15 to ET 09:30');
    }
  } else {
    if (healed.execution_rules?.mandatory_square_off === '15:55') {
      healed.execution_rules.mandatory_square_off = '15:15';
      fixesApplied.push('Aligned Indian session mandatory square-off to 15:15 IST');
    }
  }

  // 4. Missing Indicator Auto-Declaration Repair
  if (!Array.isArray(healed.indicators)) {
    healed.indicators = [];
  }

  const declaredIndicatorNames = new Set(
    healed.indicators.map((ind: any) => (ind.name || ind.id || '').toUpperCase())
  );

  // Scan entry conditions for referenced indicators
  const conditions =
    healed.entryConditions ||
    healed.entry_conditions ||
    healed.entry_condition?.conditions ||
    healed.entry_rules?.conditions ||
    [];

  const referencedIndicators = new Set<string>();
  const collectReferenced = (nodes: any[]) => {
    if (!Array.isArray(nodes)) return;
    for (const c of nodes) {
      if (c?.indicator) referencedIndicators.add(String(c.indicator).toUpperCase());
      if (c?.compare_to && typeof c.compare_to === 'string') {
        const match = c.compare_to.match(/^([A-Z]+)/);
        if (match && match[1] !== 'PRICE') referencedIndicators.add(match[1]);
      }
      if (c?.compare_to && typeof c.compare_to === 'object' && c.compare_to.indicator) {
        referencedIndicators.add(String(c.compare_to.indicator).toUpperCase());
      }
      if (Array.isArray(c?.conditions)) collectReferenced(c.conditions);
    }
  };
  collectReferenced(conditions);

  for (const indName of referencedIndicators) {
    if (!declaredIndicatorNames.has(indName) && DEFAULT_INDICATOR_CONFIGS[indName]) {
      const template = DEFAULT_INDICATOR_CONFIGS[indName];
      healed.indicators.push({
        id: `${template.name.toLowerCase()}_${Date.now().toString().slice(-4)}`,
        name: template.name,
        params: { ...template.params },
      });
      declaredIndicatorNames.add(indName);
      fixesApplied.push(`Auto-declared missing indicator specification for '${indName}'`);
    }
  }

  // 5. Operator Normalization in Conditions
  const operatorMap: Record<string, string> = {
    CROSS_ABOVE: 'CROSSES_ABOVE',
    CROSS_BELOW: 'CROSSES_BELOW',
    CROSSED_ABOVE: 'CROSSES_ABOVE',
    CROSSED_BELOW: 'CROSSES_BELOW',
    '>': 'GREATER_THAN',
    '>=': 'GREATER_THAN_OR_EQUAL',
    '<': 'LESS_THAN',
    '<=': 'LESS_THAN_OR_EQUAL',
    '==': 'EQUALS',
  };

  const sanitizeConditions = (conds: any[]) => {
    if (!Array.isArray(conds)) return;
    for (const c of conds) {
      if (c && c.operator && operatorMap[c.operator.toUpperCase()]) {
        const oldOp = c.operator;
        c.operator = operatorMap[c.operator.toUpperCase()];
        fixesApplied.push(`Normalized condition operator '${oldOp}' to '${c.operator}'`);
      }
      if (c && c.conditions && Array.isArray(c.conditions)) {
        sanitizeConditions(c.conditions);
      }
    }
  };
  sanitizeConditions(conditions);

  // 6. Position Sizing & Risk Collar Self-Healing
  if (!healed.risk_management) healed.risk_management = {};
  if (!healed.position_sizing) {
    healed.position_sizing = {
      mode: 'FIXED_LOTS',
      value: 1,
      max_concurrent_positions: 1,
    };
    fixesApplied.push('Injected default position sizing: 1 lot');
  }

  if (healed.position_sizing.value <= 0) {
    healed.position_sizing.value = 1;
    fixesApplied.push('Corrected invalid position size <= 0 to 1 lot');
  }

  // Do NOT fabricate a stop-loss. Missing SL is a user/compiler decision;
  // injecting 2% silently changes the strategy the trader asked for.

  // 7. Error-Specific Diagnostic Repairs
  if (errorMessage) {
    const lowerErr = errorMessage.toLowerCase();

    // Lookback data insufficient error
    if (lowerErr.includes('insufficient data') || lowerErr.includes('lookback')) {
      if (healed.timeframe && typeof healed.timeframe === 'object') {
        healed.timeframe.period = '1y';
        fixesApplied.push('Expanded historical backtest lookback window to 1y to resolve insufficient data');
      }
    }

    // Zero division in indicators
    if (lowerErr.includes('zero division') || lowerErr.includes('division by zero')) {
      for (const ind of healed.indicators) {
        if (ind.params?.period && ind.params.period < 2) {
          ind.params.period = 14;
          fixesApplied.push(`Corrected degenerate indicator period to 14 for '${ind.name}'`);
        }
      }
    }
  }

  return {
    repaired: fixesApplied.length > 0,
    healedStrategy: healed,
    fixesApplied,
    diagnosticType: fixesApplied.length > 0 ? 'AUTO_REPAIRED' : 'CLEAN',
  };
}
