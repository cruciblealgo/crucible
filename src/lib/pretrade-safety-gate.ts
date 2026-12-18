import { createServiceClient } from '@/lib/supabase/service';
import { AlpacaExecutionError } from '@/lib/us-execution-client';

export const ALL_TRADING_HALTED = '*ALL_TRADING_HALTED*';

export interface RiskLimitReader {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: string): {
        maybeSingle(): Promise<{ data: { blocked_symbols?: string[] } | null; error: { message: string } | null }>;
      };
    };
  };
}

/** Execution must fail closed when durable risk state cannot be verified. */
export async function assertTradingAllowed(
  userId: string,
  client: RiskLimitReader = createServiceClient(),
): Promise<void> {
  const { data, error } = await client
    .from('user_risk_limits')
    .select('blocked_symbols')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new AlpacaExecutionError('Trading halted: account risk state is unavailable. Retry after the risk service recovers.', 503);
  }
  if (data?.blocked_symbols?.includes(ALL_TRADING_HALTED)) {
    throw new AlpacaExecutionError('Trading is halted by the account kill switch. Review broker positions before resetting it.', 403);
  }
}
