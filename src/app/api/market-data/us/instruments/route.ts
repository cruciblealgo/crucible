import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { searchSyncedUsInstruments } from '@/lib/market-data/us-registry-store';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
  const query = String(new URL(req.url).searchParams.get('q') || '').trim().toUpperCase();
  if (query.length < 1 || query.length > 80) return NextResponse.json({ success: false, error: 'Enter a ticker or company/fund name to search.' }, { status: 400 });
  const records = searchSyncedUsInstruments(query);
  return NextResponse.json({
    success: true,
    registry_version: records[0]?.registryVersion || null,
    instruments: records.map(item => ({
      instrument_id: item.instrumentId, symbol: item.symbol, name: item.name || item.symbol,
      security_type: item.securityType, listing_venue: item.listingVenue,
      active: item.active, tradable: item.tradable,
      backtest_status: item.backtestStatus, paper_status: item.paperStatus,
      live_status: 'DISABLED', registry_version: item.registryVersion || null,
    })),
    operational_status: 'SYNCED_PROVIDER_IDENTITY_NOT_EXECUTION_CERTIFICATION',
  });
}
