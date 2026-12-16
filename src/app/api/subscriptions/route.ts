export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data, error } = await supabase
      .from('subscriptions')
      .select('id, strategy_id, status, execution_mode, multiplier, max_daily_loss, updated_at')
      .eq('user_id', user.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

// POST /api/subscriptions is now restricted to service_role only.
// Users CANNOT self-grant subscriptions. Subscription rows are created
// exclusively by payment settlement (Razorpay webhook, admin CONFIRM).
// 
// Frontend callers that POST to this endpoint will receive a 403.
export async function POST() {
  return NextResponse.json(
    { error: 'Subscription creation requires payment settlement. Please complete checkout at /billing.' },
    { status: 403 }
  );
}

// DELETE /api/subscriptions is restricted to service_role only.
export async function DELETE() {
  return NextResponse.json(
    { error: 'Subscription cancellation requires admin approval or payment webhook processing.' },
    { status: 403 }
  );
}