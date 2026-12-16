import { NextResponse } from 'next/server';
import { z } from 'zod';
import { runLiveOhlcvPortfolioBacktest } from '@/lib/universe/live-ohlcv-backtest';

export const dynamic = 'force-dynamic';

const RequestSchema = z.object({
  assets: z.array(z.object({
    sym: z.string().min(1).max(32),
    name: z.string().optional(),
    weightPct: z.number().min(0).max(100),
    category: z.string().optional(),
  })).min(1).max(20),
  cadence: z.enum(['MONTHLY', 'QUARTERLY', 'ANNUAL']).default('MONTHLY'),
  driftTolerancePct: z.number().min(0).max(50).default(5),
  cashReservePct: z.number().min(0).max(50).default(0),
  initialCapital: z.number().min(1000).max(1_000_000_000).default(500000),
  lookbackRange: z.enum(['1y', '2y', '5y', '10y']).default('2y'),
  isUS: z.boolean().default(false),
  policyMethod: z.string().optional(),
  exampleId: z.string().optional(),
  trendShield: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const body = RequestSchema.parse(await request.json());
    const result = await runLiveOhlcvPortfolioBacktest(body);
    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Live portfolio backtest failed.';
    return NextResponse.json(
      { success: false, error: message },
      { status: message.includes('Market history unavailable') ? 502 : 422 }
    );
  }
}
