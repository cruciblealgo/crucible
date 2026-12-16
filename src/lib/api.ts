export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '';

export interface StrategyGenerateResponse {
  strategy: {
    strategy_name: string;
    symbol: string;
    timeframe: string;
    indicators: Array<{ name: string; period: number; params?: Record<string, unknown> }>;
    entry_rules: string;
    exit_rules: string;
    stop_loss_pct: number;
    target_pct: number;
    python_code?: string;
  };
  python_code: string;
  prompt: string;
}

export interface BacktestTearsheetResponse {
  strategy_id?: string;
  strategy_name: string;
  symbol: string;
  total_return_pct: number;
  win_rate_pct: number;
  max_drawdown_pct: number;
  sharpe_ratio: number;
  profit_factor: number;
  total_trades: number;
  avg_trade_duration?: string;
  equity_curve: Array<{ time: string; value: number }>;
  underwater_curve?: Array<{ time: string; value: number }>;
  trades?: Array<any>;
}

export interface StrategyListItem {
  id: string;
  strategy_name: string;
  symbol: string;
  timeframe: string;
  sharpe_ratio: number;
  cagr: string;
  win_rate_pct: number;
  max_drawdown_pct: number;
  description: string;
  risk_profile: string;
}

/**
 * Generate strategy JSON and code from natural language prompt
 */
export async function generateStrategy(prompt: string): Promise<StrategyGenerateResponse> {
  if (!prompt || !prompt.trim()) {
    throw new Error('Prompt string must not be empty');
  }

  const response = await fetch('/api/ai-builder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: prompt.trim() }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.detail || data.error || `Strategy generation failed (${response.status})`);
  }

  const raw = data.data || data.strategy || {};
  const strategyName = raw.strategyName || raw.strategy_name || 'AI Generated Strategy';
  const symbol = raw.symbol || 'NIFTY50';
  const timeframe = raw.timeframe || '15m';
  const entryRules = Array.isArray(raw.entryRules) ? raw.entryRules.join(', ') : (raw.entryRules || raw.entry_rules || 'Momentum Entry');
  const exitRules = Array.isArray(raw.exitRules) ? raw.exitRules.join(', ') : (raw.exitRules || raw.exit_rules || 'Stop/Target Exit');
  const stopLoss = raw.riskManagement?.stopLossPercent ?? raw.stop_loss_pct ?? null;
  const targetProfit = raw.riskManagement?.targetProfitPercent ?? raw.target_pct ?? null;
  const pythonCode = raw.pythonCode || raw.python_code || data.python_code || '';

  return {
    strategy: {
      strategy_name: strategyName,
      symbol,
      timeframe,
      indicators: Array.isArray(raw.indicators)
        ? raw.indicators.map((ind: any) => typeof ind === 'object' ? ind : { name: String(ind), period: 14 })
        : [],
      entry_rules: entryRules,
      exit_rules: exitRules,
      stop_loss_pct: stopLoss,
      target_pct: targetProfit,
      python_code: pythonCode,
    },
    python_code: pythonCode,
    prompt: prompt.trim(),
  };
}

/**
 * Execute backtest for given strategy ID or payload
 */
export async function runBacktest(strategyId: string, payload?: any): Promise<BacktestTearsheetResponse> {
  const response = await fetch(`${API_BASE_URL}/strategies/${encodeURIComponent(strategyId)}/backtest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ strategy: payload || {} }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.detail || data.error || `Backtest execution failed (${response.status})`);
  }

  return data as BacktestTearsheetResponse;
}

/**
 * Fetch list of available strategies with timeout & abort signal support
 */
export async function fetchStrategies(signal?: AbortSignal): Promise<{ strategies: StrategyListItem[]; count: number }> {
  try {
    // 1. Primary: Query Next.js internal /api/strategies endpoint
    const response = await fetch('/api/strategies', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      signal: signal,
      cache: 'no-store',
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.success === false) {
      throw new Error(data.error || `Saved strategies could not be loaded (${response.status})`);
    }
    return {
      strategies: data.strategies || [],
      count: data.count || (data.strategies ? data.strategies.length : 0),
    };
  } catch (err: any) {
    // If user cancelled or timed out via signal, propagate the abort
    if (err.name === 'AbortError' || signal?.aborted) {
      throw err;
    }
    console.warn('[FetchStrategies internal API notice]:', err.message);
  }

  // 2. Fallback to API_BASE_URL if configured and different
  if (API_BASE_URL && !API_BASE_URL.includes('localhost:8000') && !API_BASE_URL.includes('127.0.0.1:8000')) {
    try {
      const fallbackRes = await fetch(`${API_BASE_URL}/strategies`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        signal: signal,
      });
      if (fallbackRes.ok) {
        return await fallbackRes.json();
      }
    } catch (e: any) {
      if (e.name === 'AbortError' || signal?.aborted) throw e;
    }
  }

  return { strategies: [], count: 0 };
}

const apiClient = {
  generateStrategy,
  runBacktest,
  fetchStrategies,
};

export default apiClient;
