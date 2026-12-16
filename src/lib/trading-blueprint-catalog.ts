import type { StrategyArchetypeMetadata } from './strategy-zoo';
import type { FurnaceMarketType } from '@/components/builder/FurnaceMarketBar';

export type TradingGoal = 'DIRECTIONAL' | 'INCOME' | 'HEDGE' | 'INTRADAY' | 'SIGNAL';

export interface TradingBlueprintPresentation {
  goal: TradingGoal;
  goalLabel: string;
  title: string;
  plainEnglish: string;
  youChoose: string[];
  example: string;
  execution: string;
  complexity: 'Beginner' | 'Intermediate' | 'Advanced';
  structure: string;
  searchTerms: string[];
}

function has(strat: StrategyArchetypeMetadata, terms: RegExp): boolean {
  return terms.test(`${strat.strategy_id} ${strat.name} ${strat.mechanism}`.toUpperCase());
}

function isUS(strat: StrategyArchetypeMetadata): boolean {
  return strat.market === 'us_equities';
}

export function getTradingGoal(strat: StrategyArchetypeMetadata): TradingGoal {
  if (has(strat, /INTRADAY|ORB|SCALP|OPENING|VWAP|EXHAUSTION/)) return 'INTRADAY';
  if (has(strat, /RSI|PEAD|EARNINGS|MOMENTUM|SUPERTREND|DONCHIAN|BREAKOUT|VCP|SWING|OVERNIGHT/)) return 'SIGNAL';
  return 'DIRECTIONAL';
}

export function getTradingGoalLabel(goal: TradingGoal): string {
  switch (goal) {
    case 'DIRECTIONAL': return 'Trend & momentum';
    case 'INCOME': return 'Earn premium';
    case 'HEDGE': return 'Protect a holding';
    case 'INTRADAY': return 'Intraday setups';
    case 'SIGNAL': return 'Rule-based signals';
  }
}

export function getTradingBlueprintPresentation(strat: StrategyArchetypeMetadata): TradingBlueprintPresentation {
  const goal = getTradingGoal(strat);
  const us = isUS(strat);
  const name = strat.name;
  const execution = us
    ? 'Review the complete order and approval flow in Alpaca or your US broker.'
    : 'Review the complete order in your Indian broker before authorizing execution.';

  if (goal === 'DIRECTIONAL') {
    const isPortfolioModel = /REBALANCE|FACTOR_|_ETF_|VOL_20|VOL_21/.test(strat.strategy_id.toUpperCase());
    if (isPortfolioModel) {
      return {
        goal,
        goalLabel: getTradingGoalLabel(goal),
        title: name,
        plainEnglish: 'Use a defined market or momentum rule to adjust a diversified allocation, instead of making an all-at-once discretionary switch.',
        youChoose: ['Allocation and market universe', 'Signal and review schedule', 'Defensive allocation and risk limits'],
        example: `For ${name}: choose the assets and rule that determines their target weights, then review the proposed allocation changes before acting.`,
        execution,
        complexity: 'Intermediate',
        structure: 'Systematic allocation',
        searchTerms: ['etf', 'allocation', 'momentum', 'rotation', 'risk parity', 'trend shield', 'diversified'],
      };
    }
    return {
      goal,
      goalLabel: getTradingGoalLabel(goal),
      title: name,
      plainEnglish: 'Systematic trend or momentum strategy for cash equities with defined stop loss and profit targets.',
      youChoose: ['Entry trigger and timeframe', 'Position sizing', 'Stop loss and target'],
      example: `For ${name}: define the market condition first, then review the position sizing, stop loss, and exit plan before entering.`,
      execution,
      complexity: 'Intermediate',
      structure: 'Equity momentum',
      searchTerms: ['bullish', 'trend', 'directional', 'momentum', 'swing'],
    };
  }
  if (goal === 'INTRADAY') {
    return {
      goal,
      goalLabel: getTradingGoalLabel(goal),
      title: name,
      plainEnglish: 'Trade a specific short-term cash equity setup with a clear entry trigger, invalidation, and mandatory exit plan.',
      youChoose: ['Setup and timeframe', 'Entry trigger', 'Stop and square-off time'],
      example: `For ${name}: wait for the actual setup condition. Do not enter early just because a blueprint was selected.`,
      execution,
      complexity: 'Intermediate',
      structure: 'Intraday cash equity',
      searchTerms: ['intraday', 'opening range', 'orb', 'vwap', 'scalp', 'morning', 'day trade'],
    };
  }
  return {
    goal,
    goalLabel: getTradingGoalLabel(goal),
    title: name,
    plainEnglish: 'Follow a precise rule-based signal for a stock or ETF setup, with a defined invalidation point.',
    youChoose: ['Signal and market', 'Timeframe', 'Entry and invalidation'],
    example: `For ${name}: evaluate the actual indicator or market condition, then decide whether a valid setup exists now.`,
    execution,
    complexity: 'Intermediate',
    structure: 'Rule-based equity trading',
    searchTerms: ['signal', 'momentum', 'breakout', 'rsi', 'supertrend', 'donchian', 'earnings', 'trend'],
  };
}

export const TRADING_GOAL_FILTERS: Array<{ id: TradingGoal | 'ALL'; label: string; description: string }> = [
  { id: 'ALL', label: 'All supported setups', description: 'Browse by what the strategy is meant to accomplish.' },
  { id: 'DIRECTIONAL', label: 'Trend & momentum', description: 'Systematic trend following with defined risk.' },
  { id: 'INTRADAY', label: 'Intraday setups', description: 'VWAP, opening range, or intraday momentum.' },
  { id: 'SIGNAL', label: 'Rule-based signals', description: 'Indicator, breakout, or mean reversion rules.' },
];

export function marketLabel(market: FurnaceMarketType): string {
  if (market === 'stocks') return 'India: NSE/BSE';
  return 'US: NYSE/NASDAQ/Alpaca';
}
