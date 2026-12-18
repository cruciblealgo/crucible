import { NextRequest, NextResponse } from 'next/server';
import { isSelfHosted } from '@/lib/self-hosted';
import {
  buildRebalancePayload,
  dispatchRebalanceEmail,
  GenerateRebalanceParams,
} from '@/lib/rebalance-email-dispatcher';
import { createClient } from '@/lib/supabase/server';
import { getAuthenticatedUserId, getUsAutomationSettings } from '@/lib/us-execution-client';
import { createStableOrderIntentId } from '@/lib/execution-idempotency';
import { UsExecutionModeAdapter } from '@/lib/execution/us-execution-mode-adapter';
import type { UsExecutableBrokerId } from '@/lib/execution/us-broker-adapter';

export const dynamic = 'force-dynamic';

/** US brokers with a reviewed execution adapter that can execute a rebalance. */
const EXECUTABLE_US_BROKERS: ReadonlySet<string> = new Set(['ALPACA', 'SCHWAB', 'TRADIER', 'PUBLIC']);

function requestedUsBroker(value: unknown): UsExecutableBrokerId | null {
  const normalized = String(value || '').trim().toUpperCase();
  return EXECUTABLE_US_BROKERS.has(normalized) ? (normalized as UsExecutableBrokerId) : null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const isUS = Boolean(body.isUS);
    const usBroker = isUS ? requestedUsBroker(body.broker) : null;
    const isAutomatic = Boolean(usBroker) && body.dryRun !== true;
    if (isAutomatic && !isSelfHosted()) {
      return NextResponse.json(
        {
          success: false,
          code: 'SELF_HOSTED_EXECUTION_REQUIRED',
          error:
            'Live broker rebalance execution is disabled on the hosted Crucible hub. Use dryRun=true for preview, or run the Crucible worker on your own machine/VPS/EC2.',
        },
        { status: 403 }
      );
    }
    let userId: string | null = null;
    let userEmail = body.userEmail || body.email;

    if (isAutomatic) {
      userId = await getAuthenticatedUserId();
      const sb = await createClient();
      const { data: authData } = await sb.auth.getUser();
      userEmail = authData.user?.email;
      if (!userEmail) return NextResponse.json({ success: false, error: 'A verified account email is required for automated execution.' }, { status: 403 });
    } else {
      const sb = await createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user?.email) {
        return NextResponse.json({ success: false, error: 'An authenticated account email is required.' }, { status: 401 });
      }
      userId = user.id;
      userEmail = userEmail || user.email;
    }

    if (!userEmail) {
      return NextResponse.json({ success: false, error: 'An authenticated account email is required to dispatch rebalance notifications.' }, { status: 401 });
    }

    const origin = req.nextUrl.origin || 'https://www.cruciblealgo.com';

    const params: GenerateRebalanceParams = {
      portfolioId: body.portfolioId,
      portfolioName: body.portfolioName || 'All-Weather Momentum Portfolio',
      userId: userId || 'authenticated_user',
      userEmail,
      broker: body.broker || 'ZERODHA',
      totalCapital: Number(body.totalCapital || 500000),
      slots: body.slots,
      triggerReason: body.triggerReason || 'DRIFT_BREACH',
      triggerDescription: body.triggerDescription,
      appBaseUrl: origin,
      isUS: Boolean(body.isUS),
    };

    const rebalanceData = buildRebalancePayload(params);
    const planId = isAutomatic
      ? createStableOrderIntentId('rebalance', JSON.stringify({
        userId,
        portfolioId: body.portfolioId || 'default',
        orders: rebalanceData.orders.map(order => ({ symbol: order.symbol, action: order.action, target: order.targetWeightPct, current: order.currentWeightPct, notional: body.totalCapital * order.deltaWeightPct / 100 })),
      }))
      : rebalanceData.rebalanceId;

    if (body.dryRun === true) {
      return NextResponse.json({
        success: true,
        dryRun: true,
        rebalanceId: rebalanceData.rebalanceId,
        data: rebalanceData,
      });
    }

    if (isUS && userId && usBroker) {
      const settings = await getUsAutomationSettings(userId, usBroker);
      if (!settings.enabled) {
        return NextResponse.json(
          { success: false, error: 'US automated execution is disabled or has not been explicitly confirmed for live capital.' },
          { status: 403 },
        );
      }

      // Schwab has no broker-hosted paper environment, so a Schwab request is
      // always a LIVE request.
      const mode = usBroker === 'SCHWAB' ? 'LIVE' : (settings.isPaper ? 'PAPER' : 'LIVE');
      const executionPlanId = body.plan_id || body.planId;
      const executionPlanHash = body.plan_hash || body.planHash;
      const executionStateVersion = Number(body.state_version ?? body.stateVersion ?? 0);
      if (!executionPlanId || !executionPlanHash) {
        return NextResponse.json(
          {
            success: false,
            error: 'US automated execution requires an approved broker-derived plan_id and plan_hash for async reservation.',
          },
          { status: 422 },
        );
      }

      const adapter = new UsExecutionModeAdapter(mode, usBroker);
      const executionResult = await adapter.executeRebalance({
        userId,
        planId: String(executionPlanId),
        planHash: String(executionPlanHash),
        stateVersion: executionStateVersion,
      });

      // HTTP semantics follow the durable execution state:
      //  - the batch is still working (SELL_IN_FLIGHT / BUY_IN_FLIGHT): the
      //    request was accepted and continues in the reconciler (202);
      //  - the batch completed: the orders are done (200);
      //  - the batch needs recovery: the outcome is uncertain and an operator
      //    must reconcile it, so the caller is told the request did not
      //    complete successfully (409).
      if (executionResult.asyncHandoff) {
        return NextResponse.json(
          {
            success: true,
            status: 'ACCEPTED_FOR_RECONCILIATION',
            executionMode: mode,
            broker: usBroker,
            executionResult,
            rebalanceId: executionPlanId,
          },
          { status: 202 },
        );
      }

      if (executionResult.status === 'NEEDS_RECOVERY') {
        return NextResponse.json(
          {
            success: false,
            status: 'NEEDS_RECOVERY',
            executionMode: mode,
            broker: usBroker,
            executionResult,
            rebalanceId: executionPlanId,
            error: 'The rebalance could not be completed automatically. The batch requires broker reconciliation before any further order is placed.',
          },
          { status: 409 },
        );
      }

      return NextResponse.json(
        {
          success: true,
          status: executionResult.status,
          executionMode: mode,
          broker: usBroker,
          executionResult,
          rebalanceId: executionPlanId,
        },
        { status: 200 },
      );
    }

    const dispatchResult = await dispatchRebalanceEmail(rebalanceData);

    return NextResponse.json({
      success: dispatchResult.success,
      provider: dispatchResult.provider,
      messageId: dispatchResult.messageId,
      rebalanceId: rebalanceData.rebalanceId,
      data: rebalanceData,
    });
  } catch (err: unknown) {
    console.error('[Rebalance Dispatch API Error]:', err);
    const candidateStatus = Number((err as any)?.status);
    const status = Number.isInteger(candidateStatus) && candidateStatus >= 400 && candidateStatus < 600
      ? candidateStatus
      : 500;
    return NextResponse.json(
      {
        success: false,
        code: (err as any)?.code,
        error: (err as Error)?.message || 'Failed to dispatch rebalance',
      },
      { status }
    );
  }
}

