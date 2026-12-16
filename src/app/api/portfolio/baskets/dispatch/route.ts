import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createDhanBasket, createUpstoxBasket, createBrokerBasketPlan, normalizeBrokerBasketLegs, brokerBasketPlanHash } from '@/lib/portfolio/broker-basket-contract';
import { CredentialVault } from '@/lib/credential-vault';

export const dynamic = 'force-dynamic';

const InputSchema = z.object({
  run_id: z.string(),
  broker: z.enum(['DHAN', 'UPSTOX']),
  execute: z.boolean().optional().default(false),
});

export async function POST(req: Request) {
  try {
    const origin = req.headers.get('origin');
    if (!origin || new URL(origin).origin !== new URL(req.url).origin) {
      return NextResponse.json({ success: false, error: 'Same-origin request required.' }, { status: 403 });
    }

    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const body = await req.json();
    const input = InputSchema.parse(body);

    // Verify ownership of the run_id
    const { data: run, error: runError } = await supabase
      .from('india_portfolio_backtest_runs')
      .select('result')
      .eq('run_id', input.run_id)
      .eq('user_id', user.id)
      .single();

    if (runError || !run) {
      return NextResponse.json({ success: false, code: 'RUN_NOT_FOUND', error: 'Owned backtest run not found.' }, { status: 404 });
    }

    // Extract the latest proposal and validate it
    const proposal = run.result?.proposals?.at(-1)?.proposal;
    if (!proposal || !Array.isArray(proposal.legs)) {
      return NextResponse.json({ success: false, code: 'NO_EXECUTABLE_LEGS', error: 'Proposal contains no executable rebalance legs.' }, { status: 422 });
    }

    const executableLegs = proposal.legs.filter((leg: any) =>
      Boolean(leg.side) &&
      Number(leg.quantity) > 0 &&
      Number(leg.limit_price) > 0 && // Ensure strictly positive limit prices
      (!Array.isArray(leg.blocked_reason_codes) || leg.blocked_reason_codes.length === 0)
    );

    if (executableLegs.length === 0) {
      return NextResponse.json({ success: false, code: 'NO_EXECUTABLE_LEGS', error: 'Proposal contains no executable rebalance legs with valid limit prices.' }, { status: 422 });
    }

    // Map proposal legs to basket leg inputs
    const items = executableLegs.map((leg: any) => ({
      symbol: String(leg.tradingsymbol || leg.symbol),
      exchange: (leg.exchange === 'BSE' ? 'BSE' : 'NSE') as 'NSE' | 'BSE',
      transaction_type: (leg.side === 'SELL' ? 'SELL' : 'BUY') as 'BUY' | 'SELL',
      quantity: Number(leg.quantity),
      order_type: 'LIMIT' as const,
      price: Number(leg.limit_price),
      product: 'CNC' as const,
    }));

    // Create broker-specific basket
    const plan = createBrokerBasketPlan(input.broker, items, new Date());
    (plan as any).run_id = input.run_id;
    const planHash = brokerBasketPlanHash(plan);

    // Get broker credentials
    const vault = new CredentialVault();
    const brokerAccount = await vault.getAccount(user.id, input.broker);

    if (!brokerAccount) {
      return NextResponse.json({ success: false, code: 'CREDENTIALS_NOT_FOUND', error: 'Broker credentials not found. Please connect your account first.' }, { status: 403 });
    }

    // Prepare the basket payload
    let basketPayload: unknown;
    let executionUrl = '';
    const httpMethod = 'POST';
    if (input.broker === 'DHAN') {
      const dhanBasket = createDhanBasket(plan);
      basketPayload = dhanBasket.payload;
      executionUrl = 'https://api.dhan.co/v2/orders';
    } else {
      const upstoxBasket = createUpstoxBasket(plan);
      const rawOrders = Array.isArray((upstoxBasket.payload as any)?.orders)
        ? (upstoxBasket.payload as any).orders
        : [];
      basketPayload = rawOrders.map((order: Record<string, unknown>, idx: number) => ({
        disclosed_quantity: 0,
        trigger_price: 0,
        ...order,
        correlation_id: order.correlation_id || `${planHash.slice(0, 12)}-${idx + 1}`,
      }));
      executionUrl = 'https://api.upstox.com/v2/order/multi/place';
    }

    let dispatchStatus: 'CREATED' | 'DISPATCHED' | 'FAILED' = 'CREATED';
    let brokerResponse: unknown = null;

    if (input.execute) {
      const { data: existingDispatch } = await supabase
        .from('india_basket_dispatches')
        .select('id, status, created_at')
        .eq('user_id', user.id)
        .eq('plan_hash', planHash)
        .in('status', ['PROCESSING', 'DISPATCHED'])
        .maybeSingle();

      if (existingDispatch) {
        return NextResponse.json({
          success: true,
          deduplicated: true,
          plan,
          plan_hash: planHash,
          broker: input.broker,
          status: existingDispatch.status,
          notice: `Basket ${planHash} is already ${existingDispatch.status.toLowerCase()}.`,
        }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
      }

      // Claim the execution attempt before sending any broker requests
      await supabase
        .from('india_basket_dispatches')
        .insert({
          user_id: user.id,
          run_id: input.run_id,
          broker: input.broker,
          plan_hash: planHash,
          legs: plan.legs,
          status: 'PROCESSING',
          created_at: new Date().toISOString(),
        });

      const { enforce2FAForBrokerAccess } = await import('@/lib/auth-2fa-guard');
      const twoFactorCheck = await enforce2FAForBrokerAccess(user.id);
      if (!twoFactorCheck.allowed) {
        return NextResponse.json(
          { success: false, code: '2FA_REQUIRED', error: twoFactorCheck.error || '2FA verification required.' },
          { status: 403 }
        );
      }

      const { assertSystemNotHalted } = await import('@/lib/portfolio/system-guard');
      await assertSystemNotHalted(['GLOBAL']);

      const { assertTradingAllowed } = await import('@/lib/pretrade-safety-gate');
      await assertTradingAllowed(user.id);

      const { validateOrderAgainstRiskLimits } = await import('@/lib/risk-validation');
      for (const leg of items) {
        const riskCheck = await validateOrderAgainstRiskLimits({
          userId: user.id,
          brokerName: input.broker,
          accountId: brokerAccount.account_id,
          symbol: leg.symbol,
          action: leg.transaction_type,
          orderType: leg.order_type,
          quantity: leg.quantity,
          price: leg.price,
        });
        if (!riskCheck.allowed) {
          return NextResponse.json(
            { success: false, code: 'RISK_LIMIT_BREACHED', error: riskCheck.reason || `Risk limit breached for ${leg.symbol}.` },
            { status: 422 }
          );
        }
      }

      const creds = await vault.decryptCredentials(brokerAccount);
      const token = creds.access_token || creds.api_key;
      const clientId = creds.client_id || brokerAccount.account_id;

      if (!token || (input.broker === 'DHAN' && !clientId)) {
        return NextResponse.json(
          { success: false, code: 'CREDENTIALS_INCOMPLETE', error: `${input.broker} credentials are incomplete. Please reconnect your broker.` },
          { status: 403 }
        );
      }

      if (input.broker === 'DHAN') {
        const rawOrders = (basketPayload as { orders?: Record<string, unknown>[] })?.orders;
        const legs = Array.isArray(rawOrders) ? rawOrders : [];
        if (legs.length === 0) {
          return NextResponse.json(
            { success: false, code: 'NO_EXECUTABLE_LEGS', error: 'Dhan basket contains no executable orders.' },
            { status: 422 }
          );
        }
        const headers = { 'access-token': token, 'client-id': clientId, 'Content-Type': 'application/json' };
        const legResults = await Promise.all(
          legs.map(async (leg: Record<string, unknown>, idx: number) => {
            const res = await fetch('https://api.dhan.co/v2/orders', {
              method: 'POST',
              headers,
              body: JSON.stringify({
                ...leg,
                dhanClientId: clientId,
                correlationId: `${planHash.slice(0, 12)}-${idx + 1}`,
              }),
              signal: AbortSignal.timeout(10000),
            });
            const data = await res.json().catch(() => null);
            const accepted = Boolean(res.ok && data?.orderId && data?.orderStatus !== 'REJECTED');
            return { ok: accepted, status: res.status, data };
          })
        );
        brokerResponse = legResults;
        dispatchStatus = legResults.every((r) => r.ok) ? 'DISPATCHED' : 'FAILED';
      } else {
        const brokerRes = await fetch(executionUrl, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(basketPayload),
          signal: AbortSignal.timeout(10000),
        });
        brokerResponse = await brokerRes.json().catch(() => null);
        const upstoxStatus = (brokerResponse as { status?: string } | null)?.status;
        dispatchStatus = brokerRes.ok && brokerRes.status !== 207 && upstoxStatus === 'success' ? 'DISPATCHED' : 'FAILED';
      }
    }

    // Log or update the dispatch status in the database
    if (input.execute) {
      const { error: updateErr } = await supabase
        .from('india_basket_dispatches')
        .update({ status: dispatchStatus })
        .eq('user_id', user.id)
        .eq('plan_hash', planHash)
        .eq('status', 'PROCESSING');
      if (updateErr) {
        console.error('Failed to update dispatch status:', updateErr);
      }
    } else {
      const { data: dispatchData, error: dispatchError } = await supabase
        .from('india_basket_dispatches')
        .insert({
          user_id: user.id,
          run_id: input.run_id,
          broker: input.broker,
          plan_hash: planHash,
          legs: plan.legs,
          status: dispatchStatus,
          created_at: new Date().toISOString(),
        })
        .select('*')
        .single();

      if (dispatchError || !dispatchData) {
        console.error('Failed to log dispatch:', dispatchError);
      }
    }

    if (input.execute && dispatchStatus === 'FAILED') {
      return NextResponse.json({
        success: false,
        plan,
        plan_hash: planHash,
        broker: input.broker,
        status: dispatchStatus,
        broker_response: brokerResponse,
        error: `${input.broker} rejected the basket dispatch.`,
      }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
    }

    return NextResponse.json({
      success: true,
      plan,
      plan_hash: planHash,
      broker: input.broker,
      status: dispatchStatus,
      broker_response: brokerResponse,
      execution: {
        method: httpMethod,
        url: executionUrl,
        payload: input.broker === 'DHAN' && !input.execute
          ? ((basketPayload as { orders?: unknown[] })?.orders || [])
          : basketPayload,
      },
      notice: input.execute
        ? `Basket dispatched to ${input.broker}.`
        : `Batch order payload prepared for ${input.broker}. Pass execute: true to dispatch directly.`,
    }, { status: input.execute ? 200 : 201, headers: { 'Cache-Control': 'no-store' } });

  } catch (error) {
    const message = error instanceof Error ? error.message : 'Batch dispatch failed.';
    const status = message.includes('RUN_NOT_FOUND') || message.includes('CREDENTIALS_NOT_FOUND') ? 404 :
                  message.includes('NO_EXECUTABLE_LEGS') ? 422 : 500;
    return NextResponse.json({ success: false, error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}