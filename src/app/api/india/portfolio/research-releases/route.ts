import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { listResearchReleases } from '@/lib/universe/portfolio-backtest-store';
import { listOfflineResearchReleases } from '@/lib/universe/research-release-store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
  try {
    return NextResponse.json({ success: true, releases: await Promise.all([listResearchReleases(), listOfflineResearchReleases()]).then(([database, offline]) => [...database, ...offline]), production_evidence_configured: process.env.INDIA_RESEARCH_RELEASE_STORE === 'supabase' }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ success: false, code: 'RESEARCH_RELEASE_LIST_UNAVAILABLE', error: error instanceof Error ? error.message : 'Research releases are unavailable.' }, { status: 503 });
  }
}
