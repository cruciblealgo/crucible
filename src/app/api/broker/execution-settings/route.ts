import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUserId, getUsExecutionCredentials, getUsAutomationSettings } from '@/lib/us-execution-client';
import { createServiceClient } from '@/lib/supabase/service';

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    const credentials = await getUsExecutionCredentials(userId);
    const settings = await getUsAutomationSettings(userId);
    return NextResponse.json({ ...settings, liveExecutionConfirmed: credentials.account.broker_metadata?.live_execution_confirmed === true });
  } catch {
    return NextResponse.json({ enabled: false, isPaper: true }, { status: 200 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId();
    const body = await req.json() as { enabled?: boolean; liveExecutionConfirmed?: boolean };
    if (typeof body.enabled !== 'boolean') return NextResponse.json({ error: 'enabled must be a boolean.' }, { status: 400 });

    const credentials = await getUsExecutionCredentials(userId);
    const liveConfirmation = body.liveExecutionConfirmed === true;
    if (body.enabled && !credentials.isPaper && !liveConfirmation && credentials.account.broker_metadata?.live_execution_confirmed !== true) {
      return NextResponse.json({ error: 'Explicit live-trading risk confirmation is required before enabling live automation.' }, { status: 403 });
    }

    const metadata = {
      ...(credentials.account.broker_metadata || {}),
      auto_execution_enabled: body.enabled,
      live_execution_confirmed: liveConfirmation || credentials.account.broker_metadata?.live_execution_confirmed === true,
      auto_execution_updated_at: new Date().toISOString(),
    };

    await createServiceClient().from('broker_accounts').update({ broker_metadata: metadata })
      .eq('user_id', userId).eq('broker_name', 'ALPACA');
    return NextResponse.json({ success: true, enabled: body.enabled, isPaper: credentials.isPaper });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to update execution settings';
    const status = typeof error === 'object' && error !== null && 'status' in error ? Number(error.status) : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
