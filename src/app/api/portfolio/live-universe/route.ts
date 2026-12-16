import { NextResponse } from 'next/server';
import { z } from 'zod';
import { queryLiveUniverse, type LiveUniverseIndex } from '@/lib/portfolio/nse-live-universe';
import { queryUsLiveUniverse, type UsUniverseIndex } from '@/lib/portfolio/us-live-universe';

export const dynamic = 'force-dynamic';

const MarketSchema = z.enum(['IN', 'US']);
const InIndexSchema = z.enum(['NIFTY50', 'NIFTY100', 'NIFTY500', 'MIDCAP150', 'ETFS', 'ALL']);
const UsIndexSchema = z.enum(['SP500', 'NASDAQ100', 'USETFS', 'ALL']);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawMarket = searchParams.get('market')?.trim().toUpperCase() || 'IN';
    const parsedMarket = MarketSchema.safeParse(rawMarket);
    if (!parsedMarket.success) {
      return NextResponse.json(
        { success: false, error: 'Invalid market parameter. Expected IN or US.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const market = parsedMarket.data;

    const rawIndex = searchParams.get('index');
    const q = searchParams.get('q')?.trim() || '';
    const rawLimit = searchParams.get('limit');
    const rawOffset = searchParams.get('offset');
    const rawSymbols = searchParams.get('symbols');

    let limit = 25;
    if (rawLimit !== null && rawLimit !== '') {
      const parsedLimit = Number(rawLimit);
      if (!Number.isFinite(parsedLimit) || parsedLimit < 1) {
        return NextResponse.json(
          { success: false, error: 'Invalid limit parameter. Must be a positive integer (max 100).' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      limit = Math.min(100, Math.floor(parsedLimit));
    }

    let offset = 0;
    if (rawOffset !== null && rawOffset !== '') {
      const parsedOffset = Number(rawOffset);
      if (!Number.isFinite(parsedOffset) || parsedOffset < 0) {
        return NextResponse.json(
          { success: false, error: 'Invalid offset parameter. Must be a non-negative integer.' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      offset = Math.floor(parsedOffset);
    }

    const symbols = rawSymbols
      ? rawSymbols
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;

    if (market === 'US') {
      let usIndex: UsUniverseIndex = q ? 'ALL' : 'SP500';
      if (rawIndex) {
        const parsedIndex = UsIndexSchema.safeParse(rawIndex.trim().toUpperCase());
        if (!parsedIndex.success) {
          return NextResponse.json(
            {
              success: false,
              error: 'Invalid index parameter for US. Expected SP500, NASDAQ100, USETFS, or ALL.',
            },
            { status: 400, headers: { 'Cache-Control': 'no-store' } }
          );
        }
        usIndex = parsedIndex.data;
      }

      const payload = await queryUsLiveUniverse({
        index: usIndex,
        q,
        limit,
        offset,
        symbols,
      });

      return NextResponse.json(payload, {
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    // Default: IN (NSE)
    let inIndex: LiveUniverseIndex = q ? 'ALL' : 'NIFTY50';
    if (rawIndex) {
      const parsedIndex = InIndexSchema.safeParse(rawIndex.trim().toUpperCase());
      if (!parsedIndex.success) {
        return NextResponse.json(
          {
            success: false,
            error: 'Invalid index parameter. Expected NIFTY50, NIFTY100, NIFTY500, MIDCAP150, ETFS, or ALL.',
          },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      inIndex = parsedIndex.data;
    }

    const payload = await queryLiveUniverse({
      index: inIndex,
      q,
      limit,
      offset,
      symbols,
    });

    return NextResponse.json(payload, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load live universe.';
    return NextResponse.json(
      { success: false, error: message },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
