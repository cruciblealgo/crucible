import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isSelfHosted } from '@/lib/self-hosted';
import { alpacaRequest, getAuthenticatedUserId, requireUsAutomation } from '@/lib/us-execution-client';
import { createServiceClient } from '@/lib/supabase/service';
import { createStableOrderIntentId, findOrderByClientId, isAmbiguousSubmissionError } from '@/lib/execution-idempotency';

const EquityOrderSchema = z.object({
  strategyId: z.string().min(1).max(128),
  symbol: z.string().regex(/^[A-Za-z][A-Za-z0-9.-]{0,14}$/),
  side: z.enum(['buy', 'sell']),
  type: z.enum(['market', 'limit']),
  qty: z.number().positive().optional(),
  notional: z.number().min(1).optional(),
  limitPrice: z.number().positive().optional(),
  timeInForce: z.enum(['day', 'gtc']).default('day'),
  isOptions: z.literal(false).optional(),
  optionLegs: z.undefined().optional(),
}).refine(data => data.qty !== undefined || data.notional !== undefined, {
  message: 'Either qty or notional is required.',
}).refine(data => !(data.qty !== undefined && data.notional !== undefined), {
  message: 'Use either qty or notional, not both.',
}).refine(data => data.type !== 'limit' || data.limitPrice !== undefined, {
  message: 'limitPrice is required for limit orders.',
});

const OptionsOrderSchema = z.object({
  strategyId: z.string().min(1).max(128),
  side: z.enum(['buy', 'sell']),
  type: z.enum(['market', 'limit']),
  limitPrice: z.number().positive().optional(),
  timeInForce: z.enum(['day', 'gtc']).default('day'),
  isOptions: z.literal(true),
  optionLegs: z.array(z.object({
    symbol: z.string().regex(/^[A-Z][A-Z0-9]{1,6}\d{6}[CP]\d{8}$/i, 'Must be a valid OCC option symbol'),
    ratioQty: z.number().int().positive().max(1000),
    side: z.enum(['buy', 'sell']),
  })).min(2).max(8),
}).refine(data => data.type !== 'limit' || data.limitPrice !== undefined, {
  message: 'limitPrice is required for limit orders.',
});

const OrderSchema = z.discriminatedUnion('isOptions', [EquityOrderSchema, OptionsOrderSchema]);

export async function POST(req: NextRequest) {
  if (!isSelfHosted()) {
    return NextResponse.json(
      {
        error:
          'Live order execution is disabled on the hosted Crucible hub for regulatory compliance. Run the Crucible worker or local MCP server on your own machine/VPS/EC2 to execute live orders.',
        code: 'SELF_HOSTED_EXECUTION_REQUIRED',
      },
      { status: 403 }
    );
  }
  try {
    const userId = await getAuthenticatedUserId();
    const parsed = OrderSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid order payload', details: parsed.error.flatten() }, { status: 400 });
    }

    // Client-provided userId is intentionally ignored. Identity comes from the session.
    const credentials = await requireUsAutomation(userId);
    const body = parsed.data;
    const idempotencyKey = req.headers.get('idempotency-key')?.trim();
    if (!idempotencyKey || idempotencyKey.length > 128) {
      return NextResponse.json({ error: 'A nonempty Idempotency-Key header of at most 128 characters is required.' }, { status: 400 });
    }
    const intentKey = createStableOrderIntentId('intent', JSON.stringify({ userId, idempotencyKey }));
    const clientOrderId = createStableOrderIntentId('order', JSON.stringify({ userId, body, intentKey }));
    const service = createServiceClient();
    const { data: existingAudit, error: existingAuditError } = await service
      .from('us_execution_orders')
      .select('*')
      .eq('user_id', userId)
      .eq('strategy_id', intentKey)
      .maybeSingle();
    if (existingAuditError) {
      return NextResponse.json({ error: 'Order intent cannot be verified. Retry after the execution store recovers.' }, { status: 503 });
    }
    if (existingAudit) {
      if (JSON.stringify(existingAudit.raw_response?.request || null) !== JSON.stringify(body)) {
        return NextResponse.json({ error: 'This idempotency key was already used with a different order payload.' }, { status: 409 });
      }
      return NextResponse.json({ success: true, order: existingAudit.raw_response?.broker || existingAudit.raw_response, isPaper: credentials.isPaper, replayed: true, notice: 'Existing order intent returned; no new broker order was submitted.' });
    }
    const { error: intentError } = await service.from('us_execution_orders').insert({
      user_id: userId,
      strategy_id: intentKey,
      client_order_id: clientOrderId,
      symbol: body.isOptions ? 'MLEG' : body.symbol.toUpperCase(),
      side: body.side,
      status: 'SUBMITTING',
      requested_notional: !body.isOptions ? body.notional ?? null : null,
      submitted_qty: !body.isOptions ? body.qty ?? null : null,
      is_paper: credentials.isPaper,
      raw_response: { request: body },
    });
    if (intentError) {
      const { data: reserved } = await service
        .from('us_execution_orders').select('*')
        .eq('user_id', userId).eq('strategy_id', intentKey).maybeSingle();
      if (reserved && JSON.stringify(reserved.raw_response?.request || null) !== JSON.stringify(body)) {
        return NextResponse.json({ error: 'This idempotency key was already used with a different order payload.' }, { status: 409 });
      }
      if (reserved) {
        if (reserved.raw_response?.broker) {
          return NextResponse.json({ success: true, order: reserved.raw_response.broker, isPaper: credentials.isPaper, replayed: true, notice: 'Existing order intent returned; no new broker order was submitted.' });
        }
        return NextResponse.json({ success: false, code: 'ORDER_INTENT_EXISTS', clientOrderId, error: 'This order intent already exists. Reconcile it before retrying; do not submit another order.' }, { status: 409 });
      }
      return NextResponse.json({ error: 'Unable to reserve this order intent. Retry with the same idempotency key; no new broker order was submitted.' }, { status: 503 });
    }

    const payload: Record<string, unknown> = {
      side: body.side,
      type: body.type,
      time_in_force: body.timeInForce,
      client_order_id: clientOrderId,
    };

    if (body.isOptions) {
      payload.order_class = 'mleg';
      payload.qty = 1;
      payload.legs = body.optionLegs.map(leg => ({
        symbol: leg.symbol.toUpperCase(),
        ratio_qty: leg.ratioQty,
        side: leg.side,
      }));
    } else {
      payload.symbol = body.symbol.toUpperCase();
      if (body.qty !== undefined) payload.qty = body.qty;
      if (body.notional !== undefined) payload.notional = body.notional;
    }
    if (body.type === 'limit') payload.limit_price = body.limitPrice;

    let result: Record<string, unknown>;
    let reconciledAfterTimeout = false;
    try {
      result = await alpacaRequest<Record<string, unknown>>(credentials, '/v2/orders', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
    } catch (error) {
      if (!isAmbiguousSubmissionError(error)) throw error;
      try {
        const reconciled = findOrderByClientId(
          await alpacaRequest<unknown>(credentials, `/v2/orders:by_client_order_id?client_order_id=${encodeURIComponent(clientOrderId)}`),
          clientOrderId,
        );
        if (!reconciled) {
          await service.from('us_execution_orders').update({ status: 'SUBMISSION_UNKNOWN', raw_response: { request: body } }).eq('user_id', userId).eq('strategy_id', intentKey);
          return NextResponse.json({ success: false, code: 'SUBMISSION_UNKNOWN', clientOrderId, error: 'No matching broker order was confirmed. Retry with the same idempotency key before submitting.' }, { status: 503 });
        }
        result = reconciled;
        reconciledAfterTimeout = true;
      } catch {
        await service.from('us_execution_orders').update({ status: 'SUBMISSION_UNKNOWN', raw_response: { request: body } }).eq('user_id', userId).eq('strategy_id', intentKey);
          return NextResponse.json({ success: false, code: 'SUBMISSION_UNKNOWN', clientOrderId, error: 'Broker order status could not be verified. Retry with the same idempotency key before submitting.' }, { status: 503 });
      }
    }

    const { error: auditError } = await service.from('us_execution_orders').update({
      user_id: userId,
      strategy_id: intentKey,
      alpaca_order_id: result.id,
      client_order_id: result.client_order_id,
      symbol: result.symbol || (body.isOptions ? 'MLEG' : body.symbol),
      side: body.side,
      status: result.status,
      submitted_qty: result.qty ? Number(result.qty) : null,
      requested_notional: !body.isOptions ? body.notional ?? null : null,
      is_paper: credentials.isPaper,
      raw_response: { broker: result, request: body },
    }).eq('user_id', userId).eq('strategy_id', intentKey);
    if (auditError) {
      return NextResponse.json({
        success: false,
        code: 'AUDIT_WRITE_FAILED',
        clientOrderId: result.client_order_id,
        order: result,
        error: 'The broker order exists, but its audit record could not be saved. Reconcile before retrying; do not resubmit.',
      }, { status: 503 });
    }

    return NextResponse.json({
      success: true,
      order: result,
      isPaper: credentials.isPaper,
      reconciledAfterTimeout,
      notice: 'Order submitted. Alpaca acceptance is not confirmation of a fill.',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'US order execution failed';
    const status = typeof error === 'object' && error !== null && 'status' in error ? Number(error.status) : 500;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}
