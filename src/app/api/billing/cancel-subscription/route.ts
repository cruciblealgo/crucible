import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { isFounder } from '@/config/founder-config';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const userId = user.id;

    const body = await req.json().catch(() => ({}));
    const reason = body.reason || 'User requested cancellation';
    const feedback = body.feedback || '';

    // Update active subscriptions to 'inactive' via service client
    try {
      const serviceClient = createServiceClient();
      await serviceClient
        .from('subscriptions')
        .update({
          status: 'inactive',
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', userId);

      await serviceClient
        .from('subscriptions')
        .upsert({
          user_id: userId,
          strategy_id: 'plan_starter',
          status: 'active',
          execution_mode: 'PAPER',
          multiplier: 1.0,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id,strategy_id' });
    } catch (e) {
      console.warn('[Cancel Subscription DB Notice]:', e);
    }

    return NextResponse.json({
      success: true,
      message: 'Subscription cancelled successfully. You will remain on the Starter plan at the end of your billing cycle.',
      new_plan: 'STARTER',
      reason,
      cancelled_at: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error('[Cancel Subscription Error]:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to process cancellation' },
      { status: 500 }
    );
  }
}