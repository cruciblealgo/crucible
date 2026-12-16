/**
 * Crucible Systematic Investing Engine Types & Models
 * Dual-Market (India & US) 10-Year Systematic Investment Studio
 * Crucible Technologies Pvt Ltd - CONFIDENTIAL
 */

export type MarketRegion = 'IN' | 'US';

export type UniverseId =
  | 'NIFTY_50'
  | 'NIFTY_200'
  | 'NIFTY_500'
  | 'ALL_WEATHER_IN'
  | 'SP_500'
  | 'NASDAQ_100'
  | 'MAG_7'
  | 'ALL_WEATHER_US'
  | 'PERMANENT_US';

export type FactorId =
  | 'MOMENTUM_12M'
  | 'LOW_VOLATILITY'
  | 'QUALITY_ROE'
  | 'TREND_200_DMA'
  | 'MULTI_ASSET_BALANCED'
  | 'EQUAL_WEIGHT';

export type WeightingMethod =
  | 'EQUAL_WEIGHT'
  | 'MARKET_CAP'
  | 'RISK_PARITY'
  | 'CUSTOM_ALLOCATION';

export type RebalanceFrequency =
  | 'MONTHLY'
  | 'QUARTERLY'
  | 'SEMI_ANNUAL'
  | 'ANNUAL'
  | 'DRIFT_5PCT';

export interface AssetHolding {
  symbol: string;
  name: string;
  weightPct: number;
  assetClass: 'EQUITY' | 'DEBT_BOND' | 'GOLD' | 'COMMODITY' | 'CASH';
  currentPrice: number;
  sharesToTrade?: number;
}

export interface StressTestPeriod {
  name: string;
  periodLabel: string;
  portfolioReturnPct: number;
  benchmarkReturnPct: number;
  recoveryMonths: number;
  description: string;
}

export interface YearPerformance {
  year: number;
  portfolioReturnPct: number;
  benchmarkReturnPct: number;
}

export interface MonthlyEquityPoint {
  date: string; // YYYY-MM
  portfolioValue: number;
  benchmarkValue: number;
}

export interface InvestorTearsheetMetrics {
  market: MarketRegion;
  currency: '₹' | '$';
  startCapital: number;
  finalCapital: number;
  wealthMultiplier: number; // e.g. 5.89x
  cagrPct: number; // e.g. +19.4%
  benchmarkCagrPct: number; // e.g. +14.1%
  alphaPct: number; // e.g. +5.3%
  maxDrawdownPct: number; // e.g. -16.8%
  benchmarkMaxDrawdownPct: number; // e.g. -38.4%
  drawdownSavedPct: number; // e.g. +21.6% cushion
  volatilityAnnualPct: number; // e.g. 13.8% vs 19.2%
  sharpeRatio: number; // e.g. 1.28
  taxEfficiencyPct: number; // % eligible for Long-Term Capital Gains
  totalRebalances: number;
  monthlyPoints: MonthlyEquityPoint[];
  yearlyReturns: YearPerformance[];
  stressTests: StressTestPeriod[];
  topHoldings: AssetHolding[];
}

export interface InvestingPipelineNode {
  id: string;
  type: 'UNIVERSE' | 'FACTOR' | 'WEIGHTING' | 'REBALANCE' | 'EXECUTION';
  title: string;
  subtitle: string;
  icon: string;
  config: Record<string, any>;
}

export interface SystematicInvestingStrategy {
  id: string;
  name: string;
  market: MarketRegion;
  universe: UniverseId;
  factor: FactorId;
  weighting: WeightingMethod;
  rebalance: RebalanceFrequency;
  maxStockCapPct: number; // e.g. 5% max in any one stock
  trendFilterEnabled: boolean; // 200 DMA cash hedge
  description: string;
  nodes: InvestingPipelineNode[];
}

