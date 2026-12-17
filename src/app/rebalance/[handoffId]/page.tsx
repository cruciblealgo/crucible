import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { readBrokerHandoff } from '@/lib/portfolio/broker-basket-handoff';
import { MobileRebalanceGateway, BasketLegView } from '@/components/portfolio/MobileRebalanceGateway';
import { AlertTriangle, Lock } from 'lucide-react';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ handoffId: string }>;
}

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Authorize Rebalance | Crucible Algorithmic Trading',
    description: 'Secure non-custodial broker basket execution gateway for Indian Cash Equities and Demat ETFs.',
    robots: { index: false, follow: false },
  };
}

export default async function RebalancePage({ params }: PageProps) {
  const { handoffId } = await params;

  // 1. Authenticate user
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user?.id) {
    return (
      <div className="min-h-screen bg-[#07090e] text-[#f1f5f9] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#0d121d] border border-[#1e293b] rounded-2xl p-8 text-center shadow-xl">
          <div className="w-12 h-12 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center mx-auto mb-4">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">Authentication Required</h2>
          <p className="text-sm text-slate-400 mb-6">
            Please log in to your Crucible account to review and authorize this rebalance basket.
          </p>
          <Link
            href={`/login?next=/rebalance/${encodeURIComponent(handoffId)}`}
            className="inline-block w-full py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-sm transition-colors"
          >
            Log In to Continue
          </Link>
        </div>
      </div>
    );
  }

  // 2. Fetch Handoff
  let handoffRecord: any;
  try {
    handoffRecord = await readBrokerHandoff(user.id, handoffId);
  } catch (err) {
    return (
      <div className="min-h-screen bg-[#07090e] text-[#f1f5f9] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#0d121d] border border-[#1e293b] rounded-2xl p-8 text-center shadow-xl">
          <div className="w-12 h-12 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-rose-400 mb-2">Handoff Expired or Not Found</h2>
          <p className="text-sm text-slate-400 mb-6">
            This basket review link is either expired, already consumed, or does not belong to your account.
          </p>
          <Link
            href="/dashboard/allocator"
            className="inline-block w-full py-3 px-4 rounded-xl bg-[#1e293b] hover:bg-[#334155] text-white font-medium text-sm transition-colors"
          >
            Return to Portfolio Allocator
          </Link>
        </div>
      </div>
    );
  }

  // Fail closed if handoff was already consumed or has expired
  const isConsumed = Boolean(handoffRecord.consumed_at);
  const isExpired = Date.parse(handoffRecord.expires_at) <= Date.now();
  if (isConsumed || isExpired) {
    return (
      <div className="min-h-screen bg-[#07090e] text-[#f1f5f9] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#0d121d] border border-[#1e293b] rounded-2xl p-8 text-center shadow-xl">
          <div className="w-12 h-12 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-rose-400 mb-2">Handoff Expired or Already Used</h2>
          <p className="text-sm text-slate-400 mb-6">
            {isConsumed
              ? 'This basket proposal has already been submitted to your broker terminal.'
              : 'This basket proposal has expired. Reconcile margin and generate a fresh rebalance preview.'}
          </p>
          <Link
            href="/dashboard/allocator"
            className="inline-block w-full py-3 px-4 rounded-xl bg-[#1e293b] hover:bg-[#334155] text-white font-medium text-sm transition-colors"
          >
            Return to Portfolio Allocator
          </Link>
        </div>
      </div>
    );
  }

  // 3. Check for associated Two-Stage Rebalance record
  const { data: twoStageRow } = await supabase
    .from('india_two_stage_rebalances')
    .select('*')
    .eq('user_id', user.id)
    .or(`tranche1_handoff_id.eq.${handoffId},tranche2_handoff_id.eq.${handoffId}`)
    .maybeSingle();

  const plan = handoffRecord.plan;
  const isTwoStage = Boolean(twoStageRow && twoStageRow.mode === 'TWO_STAGE');
  const currentStage: 1 | 2 = twoStageRow?.tranche2_handoff_id === handoffId ? 2 : 1;

  const rawLegs: any[] = Array.isArray(plan?.legs) ? plan.legs : [];
  const legs: BasketLegView[] = rawLegs.map((leg) => ({
    symbol: leg.symbol,
    exchange: leg.exchange || 'NSE',
    transaction_type: leg.transaction_type,
    quantity: Number(leg.quantity),
    order_type: leg.order_type || 'LIMIT',
    price: Number(leg.price),
    product: leg.product || 'CNC',
  }));

  return (
    <MobileRebalanceGateway
      handoffId={handoffId}
      broker={plan?.broker || 'ZERODHA'}
      planId={plan?.plan_id || handoffId}
      planHash={handoffRecord.plan_hash}
      expiresAt={handoffRecord.expires_at}
      legs={legs}
      formAction={handoffRecord.form_action}
      formFields={handoffRecord.form_fields}
      isTwoStage={isTwoStage}
      currentStage={currentStage}
      projectedCredit={twoStageRow ? Number(twoStageRow.projected_credit) : 0}
      availableCash={twoStageRow ? Number(twoStageRow.available_cash) : 0}
      shortfall={
        twoStageRow
          ? Math.max(0, Number(twoStageRow.gross_buy_value) - (Number(twoStageRow.available_cash) + Number(twoStageRow.projected_credit)))
          : 0
      }
    />
  );
}
