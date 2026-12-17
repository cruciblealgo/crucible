export interface McpApiKey {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  createdAt: string;
}

export interface CreatedMcpApiKey extends McpApiKey {
  rawKey: string;
}

export interface McpToolParam {
  name: string;
  type: string;
  required?: boolean;
  description: string;
}

export interface McpToolSpec {
  name: string;
  title: string;
  category: 'Read-Only' | 'Backtesting' | 'Preview Only';
  description: string;
  params: McpToolParam[];
  examplePrompts: string[];
  safetyNote?: string;
}

export const CRUCIBLE_MCP_TOOLS: McpToolSpec[] = [
  {
    name: 'get_market_snapshot',
    title: 'Check Live Markets',
    category: 'Read-Only',
    description:
      'Get live market indices, market mood, and real-time stock quotes across India (NSE/BSE) and US (NYSE/NASDAQ) markets.',
    params: [
      {
        name: 'market',
        type: '"INDIA" | "US" | "BOTH"',
        description: 'Market region (defaults to BOTH).',
      },
      {
        name: 'symbol',
        type: 'string',
        description: 'Optional ticker symbol (e.g. RELIANCE, NIFTY50, AAPL, SPY).',
      },
    ],
    examplePrompts: [
      'Check the current market snapshot for both India and US indices using Crucible.',
      'Get the latest Crucible quote and market context for RELIANCE and AAPL.',
    ],
  },
  {
    name: 'get_portfolio_summary',
    title: 'View My Portfolio',
    category: 'Read-Only',
    description:
      'Review your connected broker holdings, cash balances, unrealized P&L, and current allocation weights across India and US accounts.',
    params: [
      {
        name: 'market',
        type: '"INDIA" | "US" | "BOTH"',
        description: 'Filter portfolio summary by market region (defaults to BOTH).',
      },
    ],
    examplePrompts: [
      'Summarize my current Crucible portfolio holdings, cash balance, and unrealized P&L.',
      'Show my US equity allocation weights from Crucible and flag any overweight positions.',
    ],
  },
  {
    name: 'run_backtest',
    title: 'Run a Backtest',
    category: 'Backtesting',
    description:
      'Test a trading strategy on historical data with realistic fees and slippage, returning Sharpe ratio, CAGR, max drawdown, and win rate.',
    params: [
      {
        name: 'symbol',
        type: 'string',
        required: true,
        description: 'Ticker symbol to backtest (e.g. NIFTYBEES, SPY, NVDA).',
      },
      {
        name: 'strategyType',
        type: 'string',
        required: true,
        description: 'Strategy template (e.g. momentum, mean_reversion, ema_crossover, rsi).',
      },
      {
        name: 'market',
        type: '"INDIA" | "US"',
        description: 'Market region (defaults to INDIA or inferred from symbol).',
      },
      {
        name: 'period',
        type: '"3mo" | "1y" | "3y" | "5y"',
        description: 'Lookback window: 3mo, 1y, 3y, or 5y.',
      },
      {
        name: 'params',
        type: 'object',
        description: 'Optional strategy settings (e.g. fastPeriod, slowPeriod, stopLossPct).',
      },
    ],
    examplePrompts: [
      'Run a 3y EMA crossover backtest on SPY in Crucible and compare its Sharpe and max drawdown.',
      'Backtest a mean reversion strategy on RELIANCE over 1y using Crucible.',
    ],
  },
  {
    name: 'preview_rebalance',
    title: 'Preview Rebalance',
    category: 'Preview Only',
    description:
      'Calculate the exact buy and sell trades needed to reach your target portfolio weights. Read-only: shows a preview and gives you a Crucible 2FA approval link.',
    params: [
      {
        name: 'targetWeights',
        type: 'object',
        required: true,
        description: 'Target allocation weights by ticker (e.g. {"SPY": 0.6, "QQQ": 0.4}).',
      },
      {
        name: 'market',
        type: '"INDIA" | "US"',
        description: 'Target broker market for the rebalance preview.',
      },
    ],
    examplePrompts: [
      'Preview a US portfolio rebalance to 50% SPY, 30% QQQ, and 20% GLD in Crucible.',
      'Stage a rebalance preview in Crucible for 40% NIFTYBEES, 40% JUNIORBEES, 20% GOLDBEES.',
    ],
    safetyNote:
      'Never places orders automatically. Shows estimated trades and a Crucible link where you review and confirm with 2FA.',
  },
];
