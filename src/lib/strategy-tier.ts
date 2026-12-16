/**
 * Strategy Tier Classification & High-Conversion Frictionless Hook Funnel
 * 
 * 3-Tier Execution Policy:
 * 1. Tier 1 (Benchmark Assets on Local NVMe SSD Parquet):
 *    - NIFTY 50, BANK NIFTY, FIN NIFTY, SENSEX, and Top 15 Liquid Equities.
 *    - 100% Free, Unlimited backtests & parameter tweaks. Zero broker required.
 * 
 * 2. Tier 2 (Custom F&O Strikes & Option Baskets):
 *    - CE/PE strikes, Multi-leg Straddles/Strangles/Spreads.
 *    - Requires broker connection (BYOB) for contract resolution, or 1-click ₹10L Paper Sandbox.
 * 
 * 3. Tier 3 (Uncached Mid-Caps & Multi-Stock Strategies):
 *    - Mid-caps, small-caps, or multi-stock baskets.
 *    - First generate & backtest preview is 100% FREE.
 *    - Modifying parameters, re-tuning, or deploying prompts the in-app BYOB / Paper Sandbox modal.
 */

export type StrategyTier = 'TIER_1_BENCHMARK' | 'TIER_2_OPTIONS' | 'TIER_3_UNCACHED';

export interface StrategyTierInfo {
  tier: StrategyTier;
  tierNumber: 1 | 2 | 3;
  name: string;
  badgeText: string;
  badgeColor: 'emerald' | 'amber' | 'purple';
  description: string;
  requiresBrokerForInitialBacktest: boolean;
  requiresBrokerForTweakOrDeploy: boolean;
  hookContext: 'OPTION_EXECUTION' | 'STRATEGY_CUSTOMIZE' | 'CUSTOM_BACKTEST';
  modalTitle: string;
  modalSubtitle: string;
}

export const TIER_1_BENCHMARK_SYMBOLS = new Set([
  // Core Liquid Indices (India)
  'NIFTY',
  'NIFTY50',
  'BANKNIFTY',
  'FINNIFTY',
  'MIDCPNIFTY',
  'SENSEX',
  'BANKEX',
  // Top 15 Heavyweight NSE Equities
  'RELIANCE',
  'HDFCBANK',
  'ICICIBANK',
  'TCS',
  'INFY',
  'SBIN',
  'TATAMOTORS',
  'BAJFINANCE',
  'BHARTIARTL',
  'ITC',
  'KOTAKBANK',
  'LT',
  'AXISBANK',
  'HINDUNILVR',
  'MARUTI',
  // Core US Market Benchmarks & ETFs
  'SPY',
  'QQQ',
  'IWM',
  'DIA',
  'NVDA',
  'AAPL',
  'TSLA',
  'MSFT',
  'AMZN',
  'META',
  'GOOGL',
  'GOOG',
  'AMD',
  'GLD',
  'USO',
  'TLT',
]);

export function normalizeSymbolName(symbol?: string): string {
  if (!symbol) return 'NIFTY50';
  return symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Classifies a strategy into Tier 1, Tier 2, or Tier 3 based on instrument type and asset universe.
 */
export function classifyStrategyTier(strategy: any): StrategyTierInfo {
  if (!strategy) {
    return {
      tier: 'TIER_1_BENCHMARK',
      tierNumber: 1,
      name: 'Tier 1: Benchmark Asset',
      badgeText: 'Tier 1: NVMe Parquet Local',
      badgeColor: 'emerald',
      description: 'Zero broker required. Instant local execution.',
      requiresBrokerForInitialBacktest: false,
      requiresBrokerForTweakOrDeploy: false,
      hookContext: 'CUSTOM_BACKTEST',
      modalTitle: 'Connect Your Broker API',
      modalSubtitle: 'Direct non-custodial BYOB connectivity.',
    };
  }

  // 1. Check for Options / F&O Strike Legs (Tier 2)
  const archetype = strategy.meta?.archetype || strategy.archetype || '';
  const legs = strategy.execution_legs || strategy.legs || [];
  const hasOptionLegs =
    archetype.includes('OPTIONS') ||
    legs.some((l: any) => {
      const type = (l.instrument_type || l.type || l.option_type || '').toUpperCase();
      return type === 'CE' || type === 'PE' || type === 'CALL' || type === 'PUT' || !!l.strike;
    }) ||
    Boolean(strategy.options_config) ||
    Boolean(strategy.strike_selection);

  if (hasOptionLegs) {
    return {
      tier: 'TIER_2_OPTIONS',
      tierNumber: 2,
      name: 'Tier 2: Custom F&O & Option Spreads',
      badgeText: 'Tier 2: F&O Contract Routing',
      badgeColor: 'amber',
      description: 'Historical option backtests are 100% free. Live deployment requires broker BYOB or Paper Sandbox.',
      requiresBrokerForInitialBacktest: false,
      requiresBrokerForTweakOrDeploy: false,
      hookContext: 'OPTION_EXECUTION',
      modalTitle: 'Connect Broker for Live F&O Strike Resolution',
      modalSubtitle: 'Trade multi-leg option spreads with live exchange strikes or practice with ₹10 Lakh virtual capital.',
    };
  }

  // 2. Check for Multi-Stock Baskets or Uncached Mid-Caps (Tier 3)
  const symbols: string[] =
    strategy.market?.symbols ||
    (strategy.market?.symbol ? [strategy.market.symbol] : []) ||
    (strategy.symbol ? [strategy.symbol] : []);

  const isMultiStock = symbols.length > 1;
  const targetSymbol = normalizeSymbolName(symbols[0] || 'NIFTY50');
  const isUncached = !TIER_1_BENCHMARK_SYMBOLS.has(targetSymbol);

  if (isMultiStock || isUncached) {
    return {
      tier: 'TIER_3_UNCACHED',
      tierNumber: 3,
      name: 'Tier 3: Mid-Cap / Multi-Stock Strategy',
      badgeText: 'Tier 3: Free Backtest Available',
      badgeColor: 'purple',
      description: '100% free backtest execution. Live deployment requires broker connection or Paper Sandbox.',
      requiresBrokerForInitialBacktest: false,
      requiresBrokerForTweakOrDeploy: false,
      hookContext: 'STRATEGY_CUSTOMIZE',
      modalTitle: 'Connect Broker to Tune & Deploy Custom Strategies',
      modalSubtitle: 'Unlock parameter fine-tuning, multi-timeframe runs, and automated deployment via BYOB or ₹10L Paper Sandbox.',
    };
  }

  // 3. Default: Tier 1 Benchmark (Single Liquid Symbol on Local Parquet Cache)
  return {
    tier: 'TIER_1_BENCHMARK',
    tierNumber: 1,
    name: 'Tier 1: Benchmark Asset (NVMe SSD Parquet)',
    badgeText: 'Tier 1: Free Unlimited Backtesting',
    badgeColor: 'emerald',
    description: 'Instant local execution. No broker connection required to backtest or tweak.',
    requiresBrokerForInitialBacktest: false,
    requiresBrokerForTweakOrDeploy: false,
    hookContext: 'CUSTOM_BACKTEST',
    modalTitle: 'Connect Your Broker API',
    modalSubtitle: 'Direct non-custodial BYOB connectivity.',
  };
}

/**
 * Checks if the user is in Paper Trading sandbox mode.
 */
export function isPaperTradingActive(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem('crucible_execution_mode') === 'PAPER';
  } catch {
    return false;
  }
}
