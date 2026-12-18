import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/backendProxy';

export const dynamic = 'force-dynamic';

function getFallbackMetrics(timeframe: string) {
  return {
    timeframe,
    metrics: {
      total_portfolio_pnl_inr: 0,
      total_portfolio_return_pct: 0,
      total_nifty50_return_pct: 0,
      alpha_vs_nifty50_pct: 0,
      beta_to_market: 0,
      information_ratio: 0,
      outperformance_inr: 0,
      max_aggregate_drawdown_pct: 0,
      sharpe_ratio: 0,
      win_rate_pct: 0,
    },
    time_series: [],
  };
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const timeframe = searchParams.get('timeframe') || '1Y';

  try {
    const resp = await fetchBackend(`/api/v1/analytics/benchmark-comparison?timeframe=${timeframe}`, {
      headers: { 'Content-Type': 'application/json' },
    });
    if (resp.ok) {
      const data = await resp.json();
      return NextResponse.json(data);
    }
  } catch (err: any) {
    console.warn('[Analytics Proxy] Backend unreachable, using fallback calculations:', err?.message);
  }

  return NextResponse.json(
    {
      ...getFallbackMetrics(timeframe),
      degraded: true,
      error: 'Analytics backend temporarily unavailable.',
    },
    { status: 502 }
  );
}
