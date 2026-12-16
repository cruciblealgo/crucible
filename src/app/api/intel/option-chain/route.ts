import { NextRequest, NextResponse } from 'next/server';
import { fetchLiveOptionChain } from '@/lib/options/live-option-chain';
import type { OptionsMarket } from '@/lib/options/contract-metadata';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const symbol = searchParams.get('symbol') || 'NIFTY';
  const expiry = searchParams.get('expiry') || undefined;
  const strikesCount = Number(searchParams.get('strikes_count') || 16);
  const segment = (searchParams.get('segment') || '').toUpperCase();
  const market: OptionsMarket | undefined =
    segment === 'US' || segment === 'US_EQUITIES'
      ? 'US'
      : segment === 'INDIA' || segment === 'INDICES' || segment === 'STOCKS' || segment === 'NFO'
      ? 'INDIA'
      : undefined;

  const providerParam = searchParams.get('provider') as any;
  const result = await fetchLiveOptionChain({
    symbol,
    expiry,
    strikesCount,
    market,
    provider: providerParam || undefined,
  });

  if (!result.ok) {
    const status = result.error_code === 'NO_BROKER_CONNECTED' ? 200 : 502;
    return NextResponse.json(result, { status });
  }

  return NextResponse.json(result, {
    status: 200,
    headers: { 'Cache-Control': 'private, max-age=5' },
  });
}
