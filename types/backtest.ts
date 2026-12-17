export interface EquityPoint {
  date: string;
  equity: number;
  drawdown_pct: number;
  time?: string;
  value?: number;
}

export interface TradeItem {
  type: 'BUY' | 'SELL';
  date: string;
  pnl: number;
}

export interface BacktestMetrics {
  total_return: number;
  max_drawdown: number;
  win_rate: number;
  sharpe_ratio?: number;
  total_trades?: number;
}

export interface StandardizedBacktestResponse {
  strategy_name: string;
  symbol: string;
  metrics: BacktestMetrics;
  equity_curve: EquityPoint[];
  trades: TradeItem[];
  // Backwards compatibility fields for UI rendering
  total_return_pct?: number;
  win_rate_pct?: number;
  max_drawdown_pct?: number;
  sharpe_ratio?: number;
  profit_factor?: number;
  total_trades?: number;
  avg_trade_duration?: string;
}
