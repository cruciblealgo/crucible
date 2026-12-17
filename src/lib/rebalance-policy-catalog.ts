import type { FurnaceMarketType } from '@/components/builder/FurnaceMarketBar';
import type { StrategyArchetypeMetadata } from '@/lib/strategy-zoo';

export type RebalanceGoal = 'MAINTAIN' | 'PROTECT' | 'CASH_FLOW' | 'TAX_AWARE' | 'HEDGE';
export type RebalanceMethod = 'SCHEDULED' | 'DRIFT' | 'CASH_FLOW' | 'RISK_BASED' | 'TACTICAL' | 'TAX_AWARE' | 'HEDGE_ROLL';

export interface RebalancePolicyExample {
  id: string;
  title: string;
  description: string;
  assets: Array<{ sym: string; name: string; category: 'ETF' | 'EQUITY' | 'GOLD' | 'DEBT'; weightPct: number }>;
  cadence: 'MONTHLY' | 'QUARTERLY' | 'SEMI_ANNUAL' | 'ANNUAL' | 'WEEKLY';
  driftPct: number;
  trendShield: boolean;
}

export interface RebalancePolicy {
  id: RebalanceMethod;
  goal: RebalanceGoal;
  title: string;
  plainEnglish: string;
  bestFor: string;
  youChoose: string[];
  example: string;
  tradeLogic: string;
  execution: string;
  complexity: 'Beginner' | 'Intermediate' | 'Advanced';
  examples: RebalancePolicyExample[];
}

const CORE_ASSETS: RebalancePolicyExample['assets'] = [
  { sym: 'NIFTYBEES', name: 'Nifty 50 ETF', category: 'ETF', weightPct: 50 },
  { sym: 'GOLDBEES', name: 'Gold ETF', category: 'GOLD', weightPct: 30 },
  { sym: 'LIQUIDBEES', name: 'Liquid Debt ETF', category: 'DEBT', weightPct: 20 },
];

export const REBALANCE_POLICY_CATALOG: RebalancePolicy[] = [
  {
    id: 'SCHEDULED',
    goal: 'MAINTAIN',
    title: 'Review on a Schedule',
    plainEnglish: 'Check your weights monthly, quarterly, or yearly and bring them back to target.',
    bestFor: 'Fixed-interval weight checks and scheduled target-restoration calculations.',
    youChoose: ['Assets and target percentages', 'Review frequency', 'Maximum acceptable drift'],
    example: 'Every quarter, compare actual weights with a user-set 50% NIFTYBEES, 30% GOLDBEES, and 20% LIQUIDBEES mix. Output only the difference trades.',
    tradeLogic: 'Current value and target value are compared for each asset. Overweight assets are trimmed and underweight assets are increased.',
    execution: 'Review the complete proposed basket in your broker before approving it.',
    complexity: 'Beginner',
    examples: [
      { id: 'scheduled-core', title: 'NIFTY + Gold + Liquid', description: 'A three-ETF allocation rule with quarterly reviews.', assets: CORE_ASSETS, cadence: 'QUARTERLY', driftPct: 5, trendShield: false },
      { id: 'scheduled-60-40', title: '60% Equity + 40% Defensive', description: 'A 60% broad equity ETF and 40% liquid debt ETF rule with an annual review.', assets: [{ sym: 'NIFTYBEES', name: 'Nifty 50 ETF', category: 'ETF', weightPct: 60 }, { sym: 'LIQUIDBEES', name: 'Liquid Debt ETF', category: 'DEBT', weightPct: 40 }], cadence: 'ANNUAL', driftPct: 5, trendShield: false },
      { id: 'scheduled-custom', title: 'Your Custom Allocation', description: 'Choose your own ETFs, target weights, and review schedule.', assets: CORE_ASSETS, cadence: 'MONTHLY', driftPct: 5, trendShield: false },
    ],
  },
  {
    id: 'DRIFT',
    goal: 'MAINTAIN',
    title: 'Rebalance When Weights Drift',
    plainEnglish: 'Only trade when a holding moves too far from its target weight.',
    bestFor: 'Threshold-based weight monitoring designed to limit turnover on minor price moves.',
    youChoose: ['Target weights', 'Drift corridor', 'How often to check'],
    example: 'If a 50% target weight reaches 56% with a ±5% corridor, the rule calculates a trim on the overweight ETF and adds to underweight ETFs.',
    tradeLogic: 'A rebalance is proposed only when current weight differs from target weight by at least your tolerance. It does not automatically trade minor fluctuations.',
    execution: 'Review overweight sells and underweight buys in your broker before approval.',
    complexity: 'Beginner',
    examples: [
      { id: 'drift-five', title: 'Balanced ±5% Corridor', description: 'Monthly checks with a moderate tolerance for market movement.', assets: CORE_ASSETS, cadence: 'MONTHLY', driftPct: 5, trendShield: false },
      { id: 'drift-two', title: 'Closer Tracking ±2%', description: 'Tighter threshold tracking with potentially more frequent trades.', assets: CORE_ASSETS, cadence: 'MONTHLY', driftPct: 2, trendShield: false },
      { id: 'drift-ten', title: 'Lower-Turnover ±10%', description: 'Wider tolerance band to filter out smaller weight moves.', assets: CORE_ASSETS, cadence: 'QUARTERLY', driftPct: 10, trendShield: false },
    ],
  },
  {
    id: 'CASH_FLOW',
    goal: 'CASH_FLOW',
    title: 'Use New Cash First',
    plainEnglish: 'Direct user-entered deposits and income into underweight assets before calculating sell orders, and fund withdrawals from overweight assets.',
    bestFor: 'Cash-first weight adjustments that prioritize deposits or withdrawals over selling existing holdings.',
    youChoose: ['Available cash', 'Underweight assets to fund', 'Whether a withdrawal is needed'],
    example: 'If a Gold ETF position is underweight by ₹20,000, the calculator directs a ₹20,000 deposit there first before calculating any equity ETF sale.',
    tradeLogic: 'Available cash is allocated to the largest underweight positions first. Only the remaining gap generates sell orders.',
    execution: 'Review any remaining trades after cash is allocated. No unnecessary sale is proposed by default.',
    complexity: 'Intermediate',
    examples: [
      { id: 'cash-deposit', title: 'Deploy New Capital', description: 'Use a new deposit to close underweight positions first.', assets: CORE_ASSETS, cadence: 'MONTHLY', driftPct: 5, trendShield: false },
      { id: 'cash-dividends', title: 'Reinvest Income', description: 'Direct dividends and interest to the most underweight asset.', assets: CORE_ASSETS, cadence: 'QUARTERLY', driftPct: 5, trendShield: false },
      { id: 'cash-withdrawal', title: 'Withdraw From Overweight', description: 'Fund a withdrawal from the largest overweight position first.', assets: CORE_ASSETS, cadence: 'QUARTERLY', driftPct: 5, trendShield: false },
    ],
  },
  {
    id: 'RISK_BASED',
    goal: 'MAINTAIN',
    title: 'Balance Risk, Not Just Capital',
    plainEnglish: 'Size holdings mathematically from historical strategy returns and volatility so one sleeve does not dominate portfolio variance.',
    bestFor: 'Volatility-scaled or covariance-based weight calculations using historical return series.',
    youChoose: ['Allocation method', 'Historical strategy returns', 'Risk constraints'],
    example: 'A 60% equity allocation can contribute much more than 60% of portfolio volatility. Risk-based formulas adjust weights for that variance difference.',
    tradeLogic: 'Optimization uses strategy equity-curve returns and covariance, not nonlinear option prices or marketing labels. The resulting target is reviewed before trading.',
    execution: 'Review the risk-based allocation and its assumptions before approving any basket.',
    complexity: 'Advanced',
    examples: [
      { id: 'risk-equal', title: 'Equal Weight (1/N)', description: 'The simplest baseline allocation with no optimization assumptions.', assets: CORE_ASSETS.map(a => ({ ...a, weightPct: Math.round(100 / 3) })), cadence: 'QUARTERLY', driftPct: 5, trendShield: false },
      { id: 'risk-inverse-vol', title: 'Inverse Volatility', description: 'Higher historical volatility receives a lower allocation.', assets: [{ sym: 'NIFTYBEES', name: 'Nifty 50 ETF', category: 'ETF', weightPct: 30 }, { sym: 'GOLDBEES', name: 'Gold ETF', category: 'GOLD', weightPct: 30 }, { sym: 'LIQUIDBEES', name: 'Liquid Debt ETF', category: 'DEBT', weightPct: 40 }], cadence: 'QUARTERLY', driftPct: 5, trendShield: false },
      { id: 'risk-parity', title: 'Risk-Parity Model', description: 'A covariance-based allocation example using historical returns.', assets: CORE_ASSETS, cadence: 'QUARTERLY', driftPct: 5, trendShield: false },
    ],
  },
  {
    id: 'TACTICAL',
    goal: 'PROTECT',
    title: 'Change Allocation When a Rule Changes',
    plainEnglish: 'Shift between user-configured growth and defensive ETF weights only when an explicit quantitative market rule changes the target.',
    bestFor: 'Rule-based regime or relative-momentum allocation switches defined by explicit user parameters.',
    youChoose: ['Market rule', 'Growth allocation', 'Defensive allocation'],
    example: 'If NIFTYBEES closes below its 200-day moving average, the rule shifts target weights toward Liquid/Gold ETFs.',
    tradeLogic: 'The rule changes the target allocation. This is different from ordinary rebalancing, which restores an unchanged target. Evaluate the rule before calculating trades.',
    execution: 'Review the new target and its proposed orders in your broker. No automatic crash protection is promised.',
    complexity: 'Intermediate',
    examples: [
      { id: 'tactical-trend', title: '200-DMA Defensive Shield', description: 'Reduce equity ETF target weight when the benchmark closes below its 200-day average.', assets: CORE_ASSETS, cadence: 'MONTHLY', driftPct: 5, trendShield: true },
      { id: 'tactical-sector', title: 'Sector Momentum Rotation', description: 'Rotate among broad sector ETFs according to a user-defined relative-momentum rule.', assets: [{ sym: 'BANKBEES', name: 'Bank ETF', category: 'ETF', weightPct: 40 }, { sym: 'ITBEES', name: 'IT ETF', category: 'ETF', weightPct: 30 }, { sym: 'GOLDBEES', name: 'Gold ETF', category: 'GOLD', weightPct: 30 }], cadence: 'MONTHLY', driftPct: 5, trendShield: false },
      { id: 'tactical-macro', title: 'Macro Regime: Equity, Gold & Liquid ETFs', description: 'Illustrative rule shifting weights among broad equity, gold, and liquid debt ETFs on a user-defined macro threshold.', assets: [{ sym: 'NIFTYBEES', name: 'Nifty 50 ETF', category: 'ETF', weightPct: 20 }, { sym: 'GOLDBEES', name: 'Gold ETF', category: 'GOLD', weightPct: 40 }, { sym: 'LIQUIDBEES', name: 'Liquid Debt ETF', category: 'DEBT', weightPct: 40 }], cadence: 'MONTHLY', driftPct: 5, trendShield: false },
    ],
  },
  {
    id: 'TAX_AWARE',
    goal: 'TAX_AWARE',
    title: 'Consider Taxes and Trading Costs',
    plainEnglish: 'Evaluate user-entered loss lots, holding periods, replacement ETFs, and transaction costs before generating a rebalance basket.',
    bestFor: 'Tax-lot and transaction-cost filtering prior to calculating portfolio rebalance orders.',
    youChoose: ['Cost basis and lots', 'Tax assumptions', 'Replacement exposure'],
    example: 'Evaluate an unrealized loss lot in one index ETF and a user-selected replacement ETF before calculating a tax-aware rebalance.',
    tradeLogic: 'Losses and costs are evaluated before a proposed trade. Tax treatment is not guaranteed and must be reviewed for the account and jurisdiction.',
    execution: 'Review all cost and tax assumptions before approving the complete trade set.',
    complexity: 'Advanced',
    examples: [
      { id: 'tax-tcs', title: 'Sector ETF A → Proxy ETF B Review', description: 'Evaluate an unrealized loss lot and a user-selected broad ETF proxy without assuming a tax outcome.', assets: [{ sym: 'NIFTYBEES', name: 'Nifty 50 ETF', category: 'ETF', weightPct: 50 }, { sym: 'JUNIORBEES', name: 'Nifty Next 50 ETF', category: 'ETF', weightPct: 50 }], cadence: 'QUARTERLY', driftPct: 5, trendShield: false },
      { id: 'tax-bank', title: 'Sector ETF → Defensive ETF Review', description: 'Assess an unrealized loss lot and user-configured sector/liquid ETF weights.', assets: [{ sym: 'BANKBEES', name: 'Bank ETF', category: 'ETF', weightPct: 50 }, { sym: 'LIQUIDBEES', name: 'Liquid Debt ETF', category: 'DEBT', weightPct: 50 }], cadence: 'QUARTERLY', driftPct: 5, trendShield: false },
      { id: 'tax-custom', title: 'Review My Tax Lots', description: 'Bring actual cost basis and holding periods into the rebalance calculation.', assets: CORE_ASSETS, cadence: 'QUARTERLY', driftPct: 5, trendShield: false },
    ],
  },
  {
    id: 'HEDGE_ROLL',
    goal: 'HEDGE',
    title: 'Maintain a Defensive Collar Reserve',
    plainEnglish: 'Pair user-selected core equity ETF exposure with Gold and Liquid Debt ETF buffers and compute rebalances when drift thresholds trigger.',
    bestFor: 'Multi-asset drawdown-buffer rules combining equity, gold, and liquid debt ETF weights.',
    youChoose: ['Core index weighting', 'Safe-haven Gold reserve', 'Liquid buffer ratio'],
    example: 'Track 60% Nifty 50 ETF alongside 20% Gold ETF and 20% Liquid Debt ETF; calculate trim orders when equity weight exceeds the drift band.',
    tradeLogic: 'Evaluates all core equity and defensive ETF legs together using real-time weights without derivatives guesswork.',
    execution: 'Review the complete hedge-weighted delivery basket in your broker before approval.',
    complexity: 'Intermediate',
    examples: [
      { id: 'hedge-core-buffer', title: '60/20/20 Defensive Buffer', description: 'Pair 60% core equity ETF with 20% Gold ETF and 20% Liquid Debt ETF shield.', assets: [{ sym: 'NIFTYBEES', name: 'Nifty 50 ETF', category: 'ETF', weightPct: 60 }, { sym: 'GOLDBEES', name: 'Gold ETF', category: 'GOLD', weightPct: 20 }, { sym: 'LIQUIDBEES', name: 'Liquid Debt ETF', category: 'DEBT', weightPct: 20 }], cadence: 'MONTHLY', driftPct: 5, trendShield: true },
      { id: 'hedge-gold-shield', title: '50/50 Equity-Gold Barbell', description: 'Split equally between broad equity ETF and Gold ETF weights under a drift-band rule.', assets: [{ sym: 'NIFTYBEES', name: 'Nifty 50 ETF', category: 'ETF', weightPct: 50 }, { sym: 'GOLDBEES', name: 'Gold ETF', category: 'GOLD', weightPct: 50 }], cadence: 'MONTHLY', driftPct: 5, trendShield: true },
      { id: 'hedge-bank-pair', title: 'Sector + Sovereign Balance', description: 'Combine Bank ETF weight with a 40% Liquid Debt ETF reserve.', assets: [{ sym: 'BANKBEES', name: 'Bank ETF', category: 'ETF', weightPct: 60 }, { sym: 'LIQUIDBEES', name: 'Liquid Debt ETF', category: 'DEBT', weightPct: 40 }], cadence: 'MONTHLY', driftPct: 5, trendShield: false },
    ],
  },
];

export function getRebalancePolicy(id: string): RebalancePolicy | undefined {
  return REBALANCE_POLICY_CATALOG.find(policy => policy.id === id);
}

export function getPoliciesForGoal(goal: RebalanceGoal | 'ALL'): RebalancePolicy[] {
  return goal === 'ALL' ? REBALANCE_POLICY_CATALOG : REBALANCE_POLICY_CATALOG.filter(policy => policy.goal === goal);
}

const US_ASSET_MAP: Record<string, { sym: string; name: string }> = {
  NIFTYBEES: { sym: 'VOO', name: 'Vanguard S&P 500 ETF' },
  JUNIORBEES: { sym: 'VTI', name: 'Vanguard Total Stock Market ETF' },
  GOLDBEES: { sym: 'GLD', name: 'SPDR Gold Shares' },
  LIQUIDBEES: { sym: 'BND', name: 'Vanguard Total Bond Market ETF' },
  BANKBEES: { sym: 'XLF', name: 'Financial Select Sector SPDR Fund' },
  ITBEES: { sym: 'VGT', name: 'Vanguard Information Technology ETF' },
  MOM30IETF: { sym: 'QQQ', name: 'Invesco QQQ Trust' },
  GILT5YBEES: { sym: 'IEF', name: 'iShares 7-10 Year Treasury Bond ETF' },
};

export function mapPolicyAssetsForMarket(
  assets: RebalancePolicyExample['assets'],
  isUS: boolean
) {
  return assets.map((asset) => ({
    ...asset,
    sym: isUS ? US_ASSET_MAP[asset.sym]?.sym || asset.sym : asset.sym,
    name: isUS ? US_ASSET_MAP[asset.sym]?.name || asset.name : asset.name,
  }));
}

/** Keep policy selection and example loading on the same schema path. */
export function buildRebalancePolicyStrategy(
  policy: RebalancePolicy,
  example: RebalancePolicyExample,
  activeMarket: FurnaceMarketType | 'INDIA' | 'US',
): StrategyArchetypeMetadata {
  const isUS = activeMarket === 'US' || activeMarket === 'us_equities';
  const assets = mapPolicyAssetsForMarket(example.assets, isUS);
  // Normalize the illustrative equal-weight example to exactly 100%.
  if (example.id === 'risk-equal' && assets.length > 0) {
    const weight = Math.floor(100 / assets.length);
    assets.forEach((asset, index) => {
      asset.weightPct = index === assets.length - 1 ? 100 - weight * (assets.length - 1) : weight;
    });
  }
  const displaySuffix = isUS ? assets.map((a) => a.sym).join(' + ') : example.title;
  const name = `${policy.title}: ${displaySuffix}`;
  const strategyId = `policy-${policy.id.toLowerCase()}-${example.id}`;
  const market = isUS ? 'us_equities' as const : 'india_equity_fo' as const;
  const strategy = {
    strategy_id: strategyId,
    blueprint_id: strategyId,
    schema_version: isUS ? '3.1.0-US' : '3.1.0-IN',
    strategy_name: name,
    strategyName: name,
    config_type: 'PORTFOLIO_REBALANCE',
    market_segment: 'etfs',
    asset_class: 'etfs',
    symbol: 'PORTFOLIO_REBALANCE',
    asset: 'PORTFOLIO_REBALANCE',
    portfolio_assets: assets,
    rebalance_cadence: example.cadence === 'WEEKLY' ? 'MONTHLY' : example.cadence === 'SEMI_ANNUAL' ? 'QUARTERLY' : example.cadence,
    drift_tolerance_pct: example.driftPct,
    trend_shield_enabled: Boolean(example.trendShield),
    policy_rule: {
      method: policy.id,
      goal: policy.goal,
      exampleId: example.id,
      trendShield: example.trendShield,
      benchmarkSym: assets[0]?.sym || (isUS ? 'VOO' : 'NIFTYBEES'),
      lookbackSessions: 200,
    },
    timeframe: '1Day',
    timeframeDisplay: '1Day',
    market: {
      exchange: isUS ? 'NYSE' : 'NSE',
      asset_class: 'etfs',
      symbol: 'PORTFOLIO_REBALANCE',
      symbols: assets.map(asset => asset.sym),
    },
    execution_legs: [],
    legs: [],
    meta: {
      name,
      archetype: 'PORTFOLIO_REBALANCE',
      description: policy.plainEnglish,
      version: '1.0.0',
      author: 'Crucible Portfolio Policy Library',
      tags: ['rebalance', policy.id.toLowerCase(), example.id],
    },
    risk_management: {
      stop_loss_pct: null,
      take_profit_pct: null,
      stop_loss: null,
      target_profit: null,
      initial_capital: isUS ? 25000 : 500000,
      position_size_lots: 1,
      position_sizing: 'PERCENTAGE_WEIGHT',
      max_daily_loss: { mode: isUS ? 'USD' : 'RUPEES', value: isUS ? 2000 : 15000 },
      max_trades_per_day: 1,
    },
    supervisor_limits: {
      max_strategy_drawdown_pct: 15,
      auto_kill_switch_drawdown_pct: 25,
      max_open_positions: assets.length,
      cooldown_after_sl_minutes: 0,
    },
    plain_english_summary: `${policy.plainEnglish} Example: ${policy.example}`,
    _policy: { id: policy.id, goal: policy.goal, exampleId: example.id },
  };

  return {
    strategy_id: strategyId,
    blueprint_id: strategyId,
    name,
    market,
    style: 'positional',
    mechanism: policy.plainEnglish,
    direction: 'long',
    valid: true,
    file: 'rebalance-policy-catalog',
    empirical_edge: policy.plainEnglish,
    resolved_strategy: strategy,
  };
}

export interface PolicyBlueprintLibraryItem {
  kind: 'policy_rebalance';
  strategy_id: string;
  name: string;
  policyMethod: RebalanceMethod;
  policyGoal: RebalanceGoal;
  policyTitle: string;
  exampleTitle: string;
  description: string;
  complexity: RebalancePolicy['complexity'];
  cadence: RebalancePolicyExample['cadence'];
  driftPct: number;
  trendShield: boolean;
  assets: RebalancePolicyExample['assets'];
  searchTerms: string[];
  archetype: StrategyArchetypeMetadata;
}

/** Returns all concrete goal-based rebalancing blueprints adapted to India NSE/BSE or US NYSE/NASDAQ. */
export function getAllRebalancePolicyBlueprints(
  activeMarket: FurnaceMarketType | 'INDIA' | 'US',
): PolicyBlueprintLibraryItem[] {
  const isUS = activeMarket === 'US' || activeMarket === 'us_equities';
  const items: PolicyBlueprintLibraryItem[] = [];

  for (const policy of REBALANCE_POLICY_CATALOG) {
    for (const example of policy.examples) {
      const assets = mapPolicyAssetsForMarket(example.assets, isUS);
      if (example.id === 'risk-equal' && assets.length > 0) {
        const weight = Math.floor(100 / assets.length);
        assets.forEach((asset, index) => {
          asset.weightPct = index === assets.length - 1 ? 100 - weight * (assets.length - 1) : weight;
        });
      }
      const archetype = buildRebalancePolicyStrategy(policy, example, activeMarket);
      items.push({
        kind: 'policy_rebalance',
        strategy_id: archetype.strategy_id,
        name: example.title,
        policyMethod: policy.id,
        policyGoal: policy.goal,
        policyTitle: policy.title,
        exampleTitle: example.title,
        description: example.description,
        complexity: policy.complexity,
        cadence: example.cadence,
        driftPct: example.driftPct,
        trendShield: example.trendShield,
        assets,
        searchTerms: [
          policy.id,
          policy.title,
          policy.goal,
          example.title,
          example.description,
          ...assets.map(a => `${a.sym} ${a.name}`),
        ],
        archetype,
      });
    }
  }

  return items;
}

/** Resolves a policy blueprint ID (e.g. policy-scheduled-scheduled-core) to its executable archetype. */
export function findRebalancePolicyBlueprintById(
  id: string,
  activeMarket: FurnaceMarketType | 'INDIA' | 'US' = 'INDIA',
): StrategyArchetypeMetadata | undefined {
  const normalized = id.trim().toLowerCase();
  for (const policy of REBALANCE_POLICY_CATALOG) {
    for (const example of policy.examples) {
      const candidateId = `policy-${policy.id.toLowerCase()}-${example.id}`.toLowerCase();
      if (candidateId === normalized) {
        return buildRebalancePolicyStrategy(policy, example, activeMarket);
      }
    }
  }
  return undefined;
}
