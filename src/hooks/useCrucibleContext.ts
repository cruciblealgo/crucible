'use client';

import { useMemo } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { usePaperTrading } from '@/context/PaperTradingContext';
import { useDashboard } from '@/components/providers/DashboardContext';
import { useApp } from '@/context/AppContext';

export interface CrucibleUserContext {
  user: {
    email?: string;
    id?: string;
    isLoggedIn: boolean;
  };
  portfolio: {
    paperBalance: number;
    openPositionsCount: number;
    totalPositionsCount: number;
    totalPnl: number;
    todayPnl: number;
    totalFees: number;
    openPositions: Array<{
      id: string;
      symbol: string;
      side: string;
      qty: number;
      entryPrice: number;
      currentPrice?: number;
      pnl: number;
      status: string;
      timestamp: string;
    }>;
  };
  strategy?: {
    name?: string;
    symbol?: string;
    timeframe?: string;
    indicators?: string[];
    rulesSummary?: {
      entry?: string[];
      exit?: string[];
      stopLoss?: string | number;
      takeProfit?: string | number;
    };
    backtestMetrics?: {
      totalReturnPct?: number;
      winRatePct?: number;
      sharpeRatio?: number;
      maxDrawdownPct?: number;
      totalTrades?: number;
    };
  } | null;
  platform: {
    currentPath: string;
    timestamp: string;
  };
}

export function useCrucibleContext(): CrucibleUserContext {
  const { user } = useAuth();
  const { positions, openPositions, totalPnl, todayPnl, totalFees } = usePaperTrading();
  const { paperBalance } = useDashboard();
  const { currentStrategy, backtestResults } = useApp();

  return useMemo(() => {
    const currentPath = typeof window !== 'undefined' ? window.location.pathname : '';

    const sanitizedOpenPositions = (openPositions || []).map((p) => ({
      id: p.id,
      symbol: p.symbol,
      side: p.side,
      qty: p.qty,
      entryPrice: p.entryPrice,
      currentPrice: p.currentPrice,
      pnl: p.pnl,
      status: p.status,
      timestamp: p.timestamp,
    }));

    let strategyContext = null;
    if (currentStrategy) {
      strategyContext = {
        name: currentStrategy.strategy_name || 'Active Strategy',
        symbol: currentStrategy.symbol,
        timeframe: currentStrategy.timeframe,
        indicators: (currentStrategy.indicators || []).map((ind) => ind.name),
        rulesSummary: {
          entry: currentStrategy.rules?.entry || (currentStrategy.entry_rules ? [currentStrategy.entry_rules] : []),
          exit: currentStrategy.rules?.exit || (currentStrategy.exit_rules ? [currentStrategy.exit_rules] : []),
          stopLoss: currentStrategy.rules?.stop_loss || currentStrategy.stop_loss_pct,
          takeProfit: currentStrategy.rules?.take_profit || currentStrategy.target_pct,
        },
        backtestMetrics: backtestResults
          ? {
              totalReturnPct: backtestResults.metrics?.total_return_pct ?? backtestResults.total_return_pct,
              winRatePct: backtestResults.metrics?.win_rate_pct ?? backtestResults.win_rate_pct,
              sharpeRatio: backtestResults.metrics?.sharpe_ratio ?? backtestResults.sharpe_ratio,
              maxDrawdownPct: backtestResults.metrics?.max_drawdown_pct ?? backtestResults.max_drawdown_pct,
              totalTrades: backtestResults.metrics?.total_trades ?? backtestResults.total_trades,
            }
          : undefined,
      };
    }

    return {
      user: {
        email: user?.email,
        id: user?.id,
        isLoggedIn: !!user,
      },
      portfolio: {
        paperBalance: paperBalance || 1000000,
        openPositionsCount: openPositions?.length || 0,
        totalPositionsCount: positions?.length || 0,
        totalPnl: Math.round((totalPnl || 0) * 100) / 100,
        todayPnl: Math.round((todayPnl || 0) * 100) / 100,
        totalFees: Math.round((totalFees || 0) * 100) / 100,
        openPositions: sanitizedOpenPositions,
      },
      strategy: strategyContext,
      platform: {
        currentPath,
        timestamp: new Date().toISOString(),
      },
    };
  }, [user, positions, openPositions, totalPnl, todayPnl, totalFees, paperBalance, currentStrategy, backtestResults]);
}
