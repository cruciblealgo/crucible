import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { credentialVault } from '@/lib/credential-vault';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { session } } = await supabase.auth.getSession();
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: 'Crucible authentication required' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const specificBroker = searchParams.get('broker')?.toUpperCase();

    // 1. Fetch user's active broker accounts
    let query = supabase
      .from('broker_accounts')
      .select('id, user_id, broker_name, account_id, is_active, token_expiry, broker_metadata')
      .eq('is_active', true)
      .eq('user_id', userId);
    if (specificBroker) {
      query = query.eq('broker_name', specificBroker);
    }

    const { data: accounts, error: accError } = await query;
    if (accError) {
      throw new Error(`Failed to fetch broker accounts: ${accError.message}`);
    }

    const now = new Date();
    const safetyBufferMs = 5 * 60 * 1000; // 5-minute safety threshold
    const report: Array<{
      broker_name: string;
      account_id: string;
      is_expired: boolean;
      token_expiry: string | null;
      time_remaining_hours: number | null;
      paused_bots_count: number;
    }> = [];

    for (const acc of accounts || []) {
      let isExpired = true;
      let hoursRemaining: number | null = null;

      if (acc.token_expiry) {
        const expiryDate = new Date(acc.token_expiry);
        const diffMs = expiryDate.getTime() - now.getTime();
        hoursRemaining = Math.max(0, parseFloat((diffMs / (1000 * 60 * 60)).toFixed(2)));
        isExpired = diffMs < safetyBufferMs;
      }

      let pausedCount = 0;

      // If expired, proactively sweep live strategies and auto-pause them
      if (isExpired) {
        // Auto-pause active bots in active_bots
        const { data: pausedBots } = await supabase
          .from('active_bots')
          .update({
            status: 'PAUSED',
            pause_reason: 'BROKER_RECONNECT_NEEDED',
            error_message: `Broker session for ${acc.broker_name} expired at ${acc.token_expiry || 'earlier session'}. Reconnect required.`,
          })
          .eq('user_id', acc.user_id)
          .eq('broker', acc.broker_name)
          .eq('mode', 'LIVE')
          .eq('status', 'ACTIVE')
          .select('id');

        // Auto-pause in deployments table
        await supabase
          .from('deployments')
          .update({
            status: 'PAUSED',
            pause_reason: 'BROKER_RECONNECT_NEEDED',
            error_message: `Broker session for ${acc.broker_name} expired. Reconnect required.`,
          })
          .eq('user_id', acc.user_id)
          .eq('broker', acc.broker_name)
          .eq('mode', 'LIVE')
          .eq('status', 'ACTIVE');

        pausedCount = pausedBots?.length || 0;

        if (pausedCount > 0) {
          // Log to trade_logs audit table
          for (const bot of pausedBots || []) {
            await supabase.from('trade_logs').insert({
              bot_id: bot.id,
              user_id: acc.user_id,
              strategy_id: bot.id,
              strategy_name: 'Live Strategy',
              symbol: 'ALL',
              action: 'AUTO_PAUSE',
              quantity: 0,
              price: 0,
              status: 'BLOCKED',
              execution_type: 'LIVE',
              message: `Auto-paused: ${acc.broker_name} access token expired. Re-authenticate via broker OAuth.`,
            });
          }
        }
      }

      report.push({
        broker_name: acc.broker_name,
        account_id: acc.account_id,
        is_expired: isExpired,
        token_expiry: acc.token_expiry,
        time_remaining_hours: hoursRemaining,
        paused_bots_count: pausedCount,
      });
    }

    return NextResponse.json({
      success: true,
      timestamp: now.toISOString(),
      accounts_checked: report.length,
      report,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Token check failed' }, { status: 500 });
  }
}
