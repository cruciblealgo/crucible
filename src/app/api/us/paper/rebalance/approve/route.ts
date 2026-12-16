import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { approveUsPaperRebalance } from '@/lib/execution/us-rebalance-store';

export const dynamic = 'force-dynamic';

const ApprovalSchema = z.object({
  plan_id: z.string().regex(/^plan-[a-f0-9]{32}$/),
  plan_hash: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  state_version: z.number().int().nonnegative(),
});

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const input = ApprovalSchema.parse(await req.json());
    const batch = await approveUsPaperRebalance(user.id, input.plan_id, input.plan_hash, input.state_version);
    return NextResponse.json({ success: true, batch, notice: 'Exact PAPER plan approved. No broker order has been dispatched by this approval endpoint.' });
  } catch (error) {
    return NextResponse.json({ success: false, code: (error as any)?.code || 'APPROVAL_INVALID', error: error instanceof Error ? error.message : 'The exact plan could not be approved.' }, { status: (error as any)?.status || 422 });
  }
}
