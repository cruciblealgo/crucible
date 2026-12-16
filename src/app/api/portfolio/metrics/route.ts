import { NextResponse } from 'next/server';
import { z } from 'zod';
import { runLiveOhlcvPortfolioBacktest } from '@/lib/universe/live-ohlcv-backtest';
import { getInstrumentFundamentals } from '@/lib/portfolio/fundamentals-cache';

export const dynamic = 'force-dynamic';

const MetricsRequestSchema = z.object({
  assets: z
    .array(
      z.object({
        sym: z.string().min(1).max(32),
        name: z.string().optional(),
        weightPct: z.number().min(0).max(100),
        category: z.string().optional(),
      })
    )
    .min(1)
    .max(20),
  cadence: z.enum(['MONTHLY', 'QUARTERLY', 'ANNUAL']).default('MONTHLY'),
  driftTolerancePct: z.number().min(0).max(50).default(5),
  cashReservePct: z.number().min(0).max(50).default(0),
  initialCapital: z.number().min(1000).max(1_000_000_000).default(500000),
  lookbackRange: z.enum(['1y', '2y', '5y']).default('5y'),
  isUS: z.boolean().default(false),
});

export async function POST(request: Request) {
  try {
    const body = MetricsRequestSchema.parse(await request.json());
    const market = body.isUS ? 'US' : 'IN';

    const [backtestResult, fundamentals] = await Promise.all([
      runLiveOhlcvPortfolioBacktest(body),
      Promise.all(
        body.assets.map((a) => getInstrumentFundamentals(a.sym, market))
      ),
    ]);

    return NextResponse.json(
      {
        success: true,
        market,
        currency: backtestResult.currency,
        benchmarkSymbol: backtestResult.benchmark_symbol,
        riskFreeRateUsed: backtestResult.risk_free_rate_used,
        riskFreeRateSource: backtestResult.risk_free_rate_source,
        riskFreeRateLabel: backtestResult.risk_free_rate_label,
        riaMetrics: backtestResult.ria_metrics,
        fundamentalsBySymbol: Object.fromEntries(
          fundamentals.map((f) => [f.symbol, f])
        ),
        equityCurve: backtestResult.equity_curve,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Failed to compute portfolio metrics.';
    return NextResponse.json(
      { success: false, error: message },
      { status: message.includes('Market history unavailable') ? 502 : 422 }
    );
  }
}
