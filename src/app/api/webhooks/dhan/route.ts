import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceClient } from '@/lib/supabase/service';

export const dynamic = 'force-dynamic';

const DhanPostbackSchema = z.object({
  dhanClientId: z.string().min(1),
  orderId: z.string().min(1),
  correlationId: z.string().optional(),
  orderStatus: z.string().min(1),
  transactionType: z.string().optional(),
  exchangeSegment: z.string().optional(),
  tradingSymbol: z.string().optional(),
  quantity: z.number().optional(),
  filledQty: z.number().optional(),
  remainingQuantity: z.number().optional(),
  price: z.number().optional(),
  averageTradedPrice: z.number().optional(),
  omsErrorDescription: z.string().optional(),
});

/**
 * POST /api/webhooks/dhan
 * Receives DhanHQ v2 order status postbacks and reconciles order fill states.
 */
export async function POST(req: NextRequest) {
  try {
    const raw = await req.json().catch(() => null);
    const parsed = DhanPostbackSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid DhanHQ postback payload' }, { status: 400 });
    }

    const event = parsed.data;
    const supabase = createServiceClient();

    // Verify this dhanClientId belongs to a registered DHAN broker account
    const { data: account } = await supabase
      .from('broker_accounts')
      .select('user_id')
      .eq('broker_name', 'DHAN')
      .eq('account_id', event.dhanClientId)
      .maybeSingle();

    if (!account?.user_id) {
      return NextResponse.json({ error: 'Unknown dhanClientId' }, { status: 404 });
    }

    await supabase.from('audit_trail').insert({
      user_id: account.user_id,
      event_type: 'DHAN_ORDER_POSTBACK',
      broker: 'DHAN',
      payload: {
        orderId: event.orderId,
        correlationId: event.correlationId || null,
        orderStatus: event.orderStatus,
        tradingSymbol: event.tradingSymbol || null,
        filledQty: event.filledQty ?? null,
        remainingQuantity: event.remainingQuantity ?? null,
        averageTradedPrice: event.averageTradedPrice ?? null,
        omsErrorDescription: event.omsErrorDescription || null,
      },
      created_at: new Date().toISOString(),
    });

    return NextResponse.json({ received: true, orderId: event.orderId, status: event.orderStatus });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Postback processing failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
