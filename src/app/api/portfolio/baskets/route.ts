import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createBrokerBasketPlan, createBrokerHandoff, brokerBasketPlanHash, brokerBasketLegInputSchema } from '@/lib/portfolio/broker-basket-contract';

export const dynamic = 'force-dynamic';
const InputSchema = z.object({
  broker: z.enum(['ZERODHA', 'UPSTOX', 'FYERS', 'DHAN', 'ANGELONE', 'KOTAK_NEO', 'SHOONYA', 'ICICI_DIRECT', 'GROWW']),
  legs: z.array(brokerBasketLegInputSchema).min(1).max(10),
});

/** Creates a short-lived review model only. No order is persisted or submitted. */
export async function POST(req: Request) {
  try {
    const origin = req.headers.get('origin');
    if (!origin || new URL(origin).origin !== new URL(req.url).origin) return NextResponse.json({ success: false, error: 'Same-origin request required.' }, { status: 403 });
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const input = InputSchema.parse(await req.json());
    const plan = createBrokerBasketPlan(input.broker, input.legs);
    return NextResponse.json({ success: true, plan, plan_hash: brokerBasketPlanHash(plan), handoff: createBrokerHandoff(plan), notice: 'Review model only. This is not a broker-derived portfolio rebalance, approval record or broker order.' }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Invalid basket.' }, { status: 422, headers: { 'Cache-Control': 'no-store' } });
  }
}
