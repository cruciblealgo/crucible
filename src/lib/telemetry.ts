import { createClient } from '@/lib/supabase/browser';

/**
 * Telemetry logger — fire-and-forget insertion into `strategy_telemetry`.
 * Automatically attaches the current user_id from auth session.
 * Errors are logged to console but never block the UI.
 */
export async function logTelemetry(data: {
  promptText?: string;
  strategyJson?: Record<string, unknown>;
  winRate?: number;
  sharpeRatio?: number;
  convertedToLive?: boolean;
}): Promise<void> {
  try {
    const supabase = createClient();
    const { data: authData } = await supabase.auth.getUser();

    if (!authData?.user?.id) {
      console.warn('[Telemetry] No authenticated user — skipping telemetry log.');
      return;
    }

    const { error } = await supabase.from('strategy_telemetry').insert({
      user_id: authData.user.id,
      prompt_text: data.promptText ?? null,
      strategy_json: data.strategyJson ?? null,
      win_rate: data.winRate ?? null,
      sharpe_ratio: data.sharpeRatio ?? null,
      converted_to_live_flag: data.convertedToLive ?? false,
    });

    if (error) {
      console.error('[Telemetry] Insert failed:', error.message);
    }
  } catch (err) {
    console.error('[Telemetry] Unexpected error:', err);
  }
}

/**
 * Log a paper trade result to telemetry.
 */
export async function logPaperTradeResult(trade: {
  symbol: string;
  side: 'BUY' | 'SELL';
  qty: number;
  entryPrice: number;
  exitPrice?: number;
  pnl: number;
  fees: number;
}): Promise<void> {
  return logTelemetry({
    strategyJson: {
      event: 'paper_trade',
      ...trade,
    },
  });
}

/**
 * Log an AI strategy generation event.
 */
export async function logStrategyGeneration(data: {
  prompt: string;
  strategyOutput: Record<string, unknown>;
  winRate?: number;
  sharpeRatio?: number;
}): Promise<void> {
  return logTelemetry({
    promptText: data.prompt,
    strategyJson: data.strategyOutput,
    winRate: data.winRate,
    sharpeRatio: data.sharpeRatio,
  });
}
