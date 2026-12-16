import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { refreshKiteInstrumentMaster, latestKiteInstrumentMaster } from '@/lib/portfolio/kite-instrument-store';
import { findKiteCashInstrument, validateKitePriceAndQuantity } from '@/lib/portfolio/kite-instrument-master';

export const dynamic = 'force-dynamic';
const Exchange = z.enum(['NSE', 'BSE']);


export async function GET(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const exchange = Exchange.parse(new URL(req.url).searchParams.get('exchange') || 'NSE');
    const snapshot = await latestKiteInstrumentMaster(exchange);
    return NextResponse.json({ success: true, exchange, source_url: snapshot.source_url, fetched_at: snapshot.fetched_at, content_hash: snapshot.content_hash, instruments: snapshot.instruments }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Instrument master unavailable.' }, { status: 503 });
  }
}

/** Authenticated operator/pilot read and persistence of the public official CSV. */
export async function POST(req: Request) {
  try {
    const origin = req.headers.get('origin');
    if (!origin || new URL(origin).origin !== new URL(req.url).origin) return NextResponse.json({ success: false, error: 'Same-origin request required.' }, { status: 403 });
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const body = await req.json();
    const exchange = Exchange.parse(body.exchange || 'NSE');
    const result = await refreshKiteInstrumentMaster(exchange);
    return NextResponse.json({ success: true, ...result.record, instrument_count: result.snapshot.instruments.length, replayed: result.replayed }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Instrument sync failed.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export async function PUT(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const body = z.object({ exchange: Exchange, symbol: z.string(), price: z.number(), quantity: z.number().int() }).parse(await req.json());
    const snapshot = await latestKiteInstrumentMaster(body.exchange);
    const instrument = findKiteCashInstrument(snapshot, body.symbol);
    validateKitePriceAndQuantity(instrument, body.price, body.quantity);
    return NextResponse.json({ success: true, instrument, master: { fetched_at: snapshot.fetched_at, content_hash: snapshot.content_hash } }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Instrument validation failed.' }, { status: 422, headers: { 'Cache-Control': 'no-store' } });
  }
}
