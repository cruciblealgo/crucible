import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { computePortfolioMacroSensitivity } from '@/lib/macro/macro-sensitivity';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const rawAssets = Array.isArray(body?.assets) ? body.assets : [];
    const assets = rawAssets
      .map((a: any) => ({
        sym: String(a.sym || a.symbol || '').trim().toUpperCase(),
        weightPct: Number(a.weightPct ?? a.target_weight ?? 0),
      }))
      .filter((a: any) => a.sym && Number.isFinite(a.weightPct) && a.weightPct > 0);

    if (assets.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Provide at least one portfolio asset with weightPct > 0.' },
        { status: 400 },
      );
    }

    const lookbackParam = String(body?.lookback || '5y').toLowerCase();
    const lookback = (['3y', '5y', '10y'].includes(lookbackParam) ? lookbackParam : '5y') as '3y' | '5y' | '10y';
    const isUS = Boolean(body?.is_us);

    const report = await computePortfolioMacroSensitivity({ assets, isUS, lookback });
    return NextResponse.json({ success: true, report }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        code: 'MACRO_SENSITIVITY_UNAVAILABLE',
        error: error instanceof Error ? error.message : 'Unable to compute macro sensitivity.',
      },
      { status: 502 },
    );
  }
}
