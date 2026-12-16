export interface TimeSeriesPoint {
  time: string;
  value: number;
  date?: string;
  equity?: number;
  drawdown_pct?: number;
}

export interface MonthlyReturnPoint {
  year: number;
  month: string;
  return_pct: number;
}

export interface TradeLogItem {
  trade_id: number;
  symbol: string;
  type: 'BUY' | 'SELL';
  entry_time: string;
  exit_time: string;
  entry_price: number;
  exit_price: number;
  pnl: number;
  net_pnl_after_fees: number;
  holding_period_bars: number;
}

export interface TearsheetMetrics {
  total_return_pct: number;
  win_rate_pct: number;
  max_drawdown_pct: number;
  sharpe_ratio: number;
  sortino_ratio: number;
  profit_factor: number;
  max_drawdown_duration: string;
  expectancy: number;
  total_trades: number;
}

export interface StandardizedBacktestResponse {
  strategy_name: string;
  symbol: string;
  metrics?: TearsheetMetrics;
  time_series?: {
    equity_curve: TimeSeriesPoint[];
    underwater_chart: TimeSeriesPoint[];
  };
  monthly_returns?: MonthlyReturnPoint[];
  trade_log?: TradeLogItem[];
  // Top-level flat fields for backwards compatibility
  total_return_pct: number;
  win_rate_pct: number;
  max_drawdown_pct: number;
  sharpe_ratio: number;
  sortino_ratio?: number;
  profit_factor: number;
  max_drawdown_duration?: string;
  expectancy?: number;
  total_trades: number;
  avg_trade_duration?: string;
  equity_curve: TimeSeriesPoint[];
  underwater_chart?: TimeSeriesPoint[];
  trades?: { type: 'BUY' | 'SELL'; date: string; pnl: number }[];
}
