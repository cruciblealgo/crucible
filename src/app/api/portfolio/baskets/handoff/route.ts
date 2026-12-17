import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { persistBrokerHandoff } from '@/lib/portfolio/broker-basket-handoff';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const origin = req.headers.get('origin');
    if (!origin || new URL(origin).origin !== new URL(req.url).origin) return NextResponse.json({ success: false, error: 'Same-origin request required.' }, { status: 403 });
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const body = await req.json();

    if (typeof body.run_id !== 'string' || body.run_id.length === 0) {
      return NextResponse.json({ success: false, code: 'RUN_REQUIRED', error: 'A valid run_id from an owned backtest is required.' }, { status: 400 });
    }

    const { data: run, error: runError } = await supabase
      .from('india_portfolio_backtest_runs')
      .select('result')
      .eq('run_id', body.run_id)
      .eq('user_id', user.id)
      .single();
    if (runError || !run) return NextResponse.json({ success: false, code: 'RUN_NOT_FOUND', error: 'Owned backtest run not found.' }, { status: 404 });
    
    // Basket items derive exclusively from the owned run's latest proposal; client-supplied body.items is never read or merged.
    const proposal = run.result?.proposals?.at(-1)?.proposal;
    if (!proposal || !Array.isArray(proposal.legs)) {
      return NextResponse.json({ success: false, code: 'NO_EXECUTABLE_LEGS', error: 'Proposal contains no executable rebalance legs.' }, { status: 422 });
    }

    const executableLegs = proposal.legs.filter((leg: any) => 
      Boolean(leg.side) && 
      Number(leg.quantity) > 0 && 
      (!Array.isArray(leg.blocked_reason_codes) || leg.blocked_reason_codes.length === 0)
    );
    if (executableLegs.length === 0) {
      return NextResponse.json({ success: false, code: 'NO_EXECUTABLE_LEGS', error: 'Proposal contains no executable rebalance legs.' }, { status: 422 });
    }

    const items = executableLegs.map((leg: any) => ({
      symbol: String(leg.tradingsymbol || leg.symbol),
      exchange: (leg.exchange === 'BSE' ? 'BSE' : 'NSE') as 'NSE' | 'BSE',
      transaction_type: (leg.side === 'SELL' ? 'SELL' : 'BUY') as 'BUY' | 'SELL',
      quantity: Number(leg.quantity),
      order_type: 'LIMIT' as const,
      price: Number(leg.limit_price || leg.price),
      product: 'CNC' as const,
    }));

    const result = await persistBrokerHandoff(user.id, 'ZERODHA', items, body.run_id);
    return NextResponse.json({ success: true, ...result }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Kite handoff unavailable.';
    const unavailable = /REQUIRED|UNAVAILABLE|NOT_FOUND/.test(message);
    return NextResponse.json({ success: false, error: message }, { status: unavailable ? 503 : 422, headers: { 'Cache-Control': 'no-store' } });
  }
}

