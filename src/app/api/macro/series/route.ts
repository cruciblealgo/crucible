import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { MACRO_CATALOG, MACRO_SERIES_IDS, type MacroSeriesId } from '@/lib/macro/macro-catalog';
import { fetchMacroSeries } from '@/lib/macro/macro-feed';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const seriesId = req.nextUrl.searchParams.get('id')?.trim() as MacroSeriesId | undefined;
    const rangeParam = req.nextUrl.searchParams.get('range') || '5y';
    const range = (['1y', '2y', '3y', '5y', '10y'].includes(rangeParam) ? rangeParam : '5y') as '1y' | '2y' | '3y' | '5y' | '10y';

    if (!seriesId) {
      return NextResponse.json({
        success: true,
        catalog: Object.values(MACRO_CATALOG),
      });
    }

    if (!MACRO_SERIES_IDS.includes(seriesId)) {
      return NextResponse.json(
        { success: false, error: `Unsupported macro series_id: ${seriesId}` },
        { status: 400 },
      );
    }

    const summary = await fetchMacroSeries(seriesId, { range });
    return NextResponse.json({ success: true, ...summary }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        code: 'MACRO_DATA_UNAVAILABLE',
        error: error instanceof Error ? error.message : 'Unable to fetch macro series.',
      },
      { status: 502 },
    );
  }
}
