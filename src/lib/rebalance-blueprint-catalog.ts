import type { StrategyArchetypeMetadata } from './strategy-zoo';

export type RebalanceBlueprintType =
  | 'CALENDAR'
  | 'DRIFT_BAND'
  | 'CASH_FLOW'
  | 'RISK_BASED'
  | 'TACTICAL'
  | 'TAX_AWARE'
  | 'HEDGE_ROLL';

export interface RebalanceBlueprintPresentation {
  type: RebalanceBlueprintType;
  name: string;
  summary: string;
  bestFor: string;
  target: string;
  trigger: string;
  action: string;
  execution: string;
  complexity: 'Beginner' | 'Intermediate' | 'Advanced';
  searchTerms: string[];
}

const GENERIC: RebalanceBlueprintPresentation = {
  type: 'DRIFT_BAND',
  name: 'Restore Target Weights When Allocation Drifts',
  summary: 'Calculates trades to restore user-defined target weights only when an asset crosses the configured drift band.',
  bestFor: 'Threshold-based weight restoration without trading minor fluctuations.',
  target: 'The percentage weights you choose for each asset.',
  trigger: 'An asset moves outside your allowed drift corridor.',
  action: 'Sell part of overweight assets and buy underweight assets, after reviewing the proposed orders.',
  execution: 'You review and approve the basket in your broker. Nothing is placed without your approval.',
  complexity: 'Beginner',
  searchTerms: ['drift', 'corridor', 'rebalance', 'weights', 'target', 'etf'],
};

function getType(id: string): RebalanceBlueprintType {
  if (/(TLH|TAX_LOSS|TAX-AWARE)/.test(id)) return 'TAX_AWARE';
  if (/(ROLL|CALENDAR|HEDGE|COVERED|COLLAR|STRADDLE|STRANGLE|CONDOR)/.test(id)) return 'HEDGE_ROLL';
  if (/(RISK_PARITY|ALL_WEATHER|PERMANENT|GOLDEN_TRIANGLE)/.test(id)) return 'RISK_BASED';
  if (/(ROTATION|MOMENTUM|REGIME|TREND|SECTOR|CRUDE|MACRO)/.test(id)) return 'TACTICAL';
  if (/(CASH_FLOW|ACCUMULAT|DEPOSIT|DIVIDEND)/.test(id)) return 'CASH_FLOW';
  if (/(DRIFT|CORRIDOR|BAND|THRESHOLD)/.test(id)) return 'DRIFT_BAND';
  if (/(MONTHLY|QUARTERLY|ANNUAL|SEMI_ANNUAL|WEEKLY|CADENCE)/.test(id)) return 'CALENDAR';
  return 'DRIFT_BAND';
}

function humanize(value: string): string {
  return value.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

/**
 * Converts the underlying strategy identifier into understandable rebalance mechanics.
 * Presentation is intentionally independent of marketing/archetype names.
 */
export function getRebalanceBlueprintPresentation(strat: StrategyArchetypeMetadata): RebalanceBlueprintPresentation {
  const id = `${strat.strategy_id} ${strat.name} ${strat.mechanism}`.toUpperCase();
  const type = getType(id);
  const name = strat.name || humanize(strat.strategy_id);

  switch (type) {
    case 'CALENDAR':
      return {
        ...GENERIC,
        type,
        name: `Rebalance on a Schedule: ${name}`,
        summary: 'Evaluates user-configured asset weights on a fixed calendar schedule instead of reacting to intraday moves.',
        bestFor: 'Fixed-interval monthly, quarterly, or annual weight-check calculations.',
        target: 'Your chosen weights stay fixed; the review schedule determines when they are checked.',
        trigger: 'The next scheduled monthly, quarterly, or annual review arrives.',
        action: 'Calculate the difference between current and target values, then trade only the required amounts.',
        execution: 'Review the scheduled basket and approve it in your broker.',
        complexity: 'Beginner',
        searchTerms: ['calendar', 'monthly', 'quarterly', 'annual', 'schedule', 'rebalance'],
      };
    case 'RISK_BASED':
      return {
        ...GENERIC,
        type,
        name: `Balance Risk, Not Just Capital: ${name}`,
        summary: 'Computes allocation weights from historical strategy returns and volatility constraints configured by the user.',
        bestFor: 'Volatility-weighted or covariance-based sizing where equal capital is not equal statistical variance.',
        target: 'A chosen allocation or risk budget across growth, defensive, and other assets.',
        trigger: 'Weights or risk exposure move outside the selected allocation policy.',
        action: 'Recalculate weights using actual strategy returns and volatility, then review the proposed trades.',
        execution: 'Review the risk-based basket and approve it in your broker.',
        complexity: 'Advanced',
        searchTerms: ['risk', 'parity', 'volatility', 'all weather', 'balanced', 'risk based'],
      };
    case 'TACTICAL':
      return {
        ...GENERIC,
        type,
        name: `Change Allocation When a Rule Changes: ${name}`,
        summary: 'Adjusts target weights between user-chosen sleeves only when an explicit quantitative market rule triggers.',
        bestFor: 'Rule-based trend, momentum, or macro regime weight transitions configured by the user.',
        target: 'A growth, defensive, or sector allocation chosen by your strategy rule.',
        trigger: 'A trend, momentum, or macro condition changes the target allocation.',
        action: 'Evaluate the rule first, then rebalance into the new target rather than blindly buying what fell.',
        execution: 'Review the new target allocation and approve the resulting broker basket.',
        complexity: 'Intermediate',
        searchTerms: ['trend', 'momentum', 'sector', 'rotation', 'regime', 'macro', 'tactical'],
      };
    case 'CASH_FLOW':
      return {
        ...GENERIC,
        type,
        name: `Rebalance With New Cash: ${name}`,
        summary: 'Applies user-entered deposits, income, or withdrawals to close weight gaps before calculating any sell orders.',
        bestFor: 'Cash-flow-first allocation updates aimed at reducing unnecessary turnover.',
        target: 'Your existing target allocation, funded first with available cash.',
        trigger: 'New cash is available, or an allocation needs funding or a withdrawal.',
        action: 'Buy underweight assets with new money first; sell only if cash cannot close the gap.',
        execution: 'Review any remaining trade requirement and approve it in your broker.',
        complexity: 'Intermediate',
        searchTerms: ['cash', 'deposit', 'dividend', 'cash flow', 'contribution', 'rebalance'],
      };
    case 'TAX_AWARE':
      return {
        ...GENERIC,
        type,
        name: `Rebalance While Considering Taxes: ${name}`,
        summary: 'Evaluates user-supplied tax lots, holding periods, costs, and proxy ETF inputs before calculating rebalance trades.',
        bestFor: 'Tax-lot and transaction-cost filtering prior to generating a rebalance basket.',
        target: 'Your target allocation while accounting for eligible unrealized losses and transaction costs.',
        trigger: 'An allocation change is needed and an eligible tax-aware adjustment is available.',
        action: 'Evaluate eligible loss lots and alternatives, then calculate the proposed trades. Tax treatment requires review.',
        execution: 'Review the cost and tax assumptions before approving anything in your broker.',
        complexity: 'Advanced',
        searchTerms: ['tax', 'loss', 'harvest', 'cost', 'tax aware', 'rebalance'],
      };
    case 'HEDGE_ROLL':
      return {
        ...GENERIC,
        type,
        name: `Maintain or Roll a Hedge: ${name}`,
        summary: 'Tracks user-defined option or futures hedge legs and computes roll or adjustment quantities as market parameters change.',
        bestFor: 'Multi-leg hedge maintenance and expiry-roll calculations for user-configured derivatives structures.',
        target: 'The option/futures exposure defined by your strategy—not a simple ETF allocation.',
        trigger: 'A delta, price, expiry, or strategy-specific adjustment condition is met.',
        action: 'Evaluate all legs together, then close, roll, or adjust the complete structure.',
        execution: 'Review every leg and its risk before approving the complete order in your broker.',
        complexity: 'Advanced',
        searchTerms: ['options', 'hedge', 'roll', 'expiry', 'covered call', 'collar', 'delta'],
      };
    default:
      return { ...GENERIC, name: `Rebalance When Weights Drift: ${name}` };
  }
}

export function isRebalanceBlueprint(strat: StrategyArchetypeMetadata): boolean {
  return getStrategyType(strat) !== null;
}

function getStrategyType(strat: StrategyArchetypeMetadata): RebalanceBlueprintType | null {
  const id = `${strat.strategy_id} ${strat.name} ${strat.mechanism}`.toUpperCase();
  if (/(REBALANCE|ALLOCATION|ALL_WEATHER|RISK_PARITY|PORTFOLIO|FACTOR|ROTATION|WEALTH|ETF)/.test(id)) {
    return getType(id);
  }
  return null;
}
