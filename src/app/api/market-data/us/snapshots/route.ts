import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { loadVerifiedUsSnapshot } from '@/lib/execution/us-data-readiness';
import { loadUsInstrument } from '@/lib/market-data/us-registry-store';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
  const symbol = String(new URL(req.url).searchParams.get('symbol') || '').trim().toUpperCase();
  const instrument = loadUsInstrument(symbol);
  if (!instrument) return NextResponse.json({ success: false, code: 'US_INSTRUMENT_UNSUPPORTED', error: 'Select an explicit reviewed US stock/ETF research candidate. No implicit default ticker is used.' }, { status: 422 });
  const root = path.resolve(process.env.US_DATA_SNAPSHOT_DIR || 'data/us-snapshots', instrument.instrumentId.replace(':', '-'));
  try {
    const ids = (await readdir(root, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name).filter(id => /^[a-f0-9]{16}$/.test(id)).sort().reverse();
    const snapshots = [];
    for (const id of ids.slice(0, 20)) {
      try {
        const snapshot = await loadVerifiedUsSnapshot(id, instrument.instrumentId);
        snapshots.push({ snapshot_id: id, instrument_id: snapshot.manifest.instrument_id, listing_venue: snapshot.manifest.listing_venue, feed: snapshot.manifest.feed, coverage: snapshot.manifest.coverage, timeframe: snapshot.manifest.timeframe, start: snapshot.manifest.start, end: snapshot.manifest.end, adjustment: snapshot.manifest.adjustment, bar_count: snapshot.manifest.bar_count, first_bar: snapshot.manifest.first_bar, last_bar: snapshot.manifest.last_bar, bars_sha256: snapshot.manifest.bars_sha256, entitlement: snapshot.manifest.entitlement, corporate_actions_sha256: snapshot.manifest.corporate_actions_sha256 || null, delistings_sha256: snapshot.manifest.delistings_sha256 || null });
      } catch {
        // Invalid/corrupt snapshots are never presented as usable.
      }
    }
    return NextResponse.json({ success: true, snapshots, operational_status: 'VERIFIED_STORAGE_IDENTITY_ONLY_NOT_REPLAY_CERTIFICATION' });
  } catch {
    return NextResponse.json({ success: true, snapshots: [], message: 'No verified snapshots are available for this instrument.' });
  }
}
