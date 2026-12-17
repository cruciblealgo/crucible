import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runOptionsBacktest } from '@/lib/options/options-backtester';

export const dynamic = 'force-dynamic';

const OptionsBacktestRequestSchema = z.object({
  underlying: z.string().min(1),
  market: z.enum(['US', 'INDIA']).optional(),
  structure: z.enum([
    'STRADDLE',
    'STRANGLE',
    'IRON_CONDOR',
    'IRON_BUTTERFLY',
    'BULL_CALL_SPREAD',
    'BEAR_PUT_SPREAD',
    'BULL_PUT_SPREAD',
    'BEAR_CALL_SPREAD',
    'VERTICAL',
    'CALENDAR',
  ]),
  dteMode: z.enum(['0DTE', '1DTE', 'WEEKLY', 'MONTHLY']).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeframe: z.enum(['5Min', '15Min', '1Hour', '1Day']).optional(),
  initialCapital: z.number().positive().default(500000),
  lots: z.number().int().min(1).default(1),
  combinedStopLossPct: z.number().positive().optional(),
  combinedTargetProfitPct: z.number().positive().optional(),
  maxNetDelta: z.number().positive().optional(),
  allowModelledFallback: z.boolean().optional().default(false),
  provider: z.enum(['alpaca', 'dhan', 'upstox']).optional(),
  occSymbols: z.array(z.string()).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    const parsed = OptionsBacktestRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Invalid options backtest parameters.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const result = await runOptionsBacktest(parsed.data);
    if (!result.ok) {
      const status = result.error_code === 'INVALID_EXPIRY_CADENCE' ? 400 : 422;
      return NextResponse.json(result, { status });
    }
    return NextResponse.json(result, { status: 200 });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Options backtest execution failed.' },
      { status: 500 }
    );
  }
}
