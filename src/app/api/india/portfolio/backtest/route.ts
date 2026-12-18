import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { loadIndiaPortfolioRevision } from '@/lib/universe/portfolio-revisions';
import { loadResearchRelease } from '@/lib/universe/research-release-store';
import { indiaPortfolioFromLegacy, resolveLegacyPortfolioAliases } from '@/lib/universe/portfolio-strategy';
import { runIndiaPortfolioBacktest } from '@/lib/universe/portfolio-backtest';
import { anyPortfolioStrategyHash } from '@/lib/universe/portfolio-identity';
import { persistIndiaPortfolioBacktest } from '@/lib/universe/portfolio-backtest-store';

export const dynamic = 'force-dynamic';

const requestSchema = z.object({
  strategy_id: z.string().uuid(),
  strategy_revision: z.number().int().positive(),
  data_release: z.object({ dataset_id: z.string().uuid(), release_hash: z.string().regex(/^sha256:[a-f0-9]{64}$/) }).strict(),
  period: z.object({ start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), warmup_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict(),
  initial_capital: z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/),
}).strict();

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const body = requestSchema.parse(await request.json());
    if (body.period.end_date <= body.period.start_date || body.period.warmup_date >= body.period.start_date) return NextResponse.json({ success: false, code: 'RESEARCH_PERIOD_INVALID', error: 'Warmup must precede start_date and end_date must follow start_date.' }, { status: 422 });
    const revision = await loadIndiaPortfolioRevision(user.id, body.strategy_id, body.strategy_revision);
    if (!revision) return NextResponse.json({ success: false, code: 'REVISION_REQUIRED', error: 'Save an owned canonical strategy revision before portfolio research.' }, { status: 422 });
    const prepared = await loadResearchRelease(body.data_release, body.period);
    const strategy = revision.canonical_ir;
    if (revision.ir_hash && revision.ir_hash !== anyPortfolioStrategyHash(strategy)) {
      return NextResponse.json({ success: false, code: 'STRATEGY_REVISION_MISMATCH', error: 'The owned portfolio revision differs from the stored hash.' }, { status: 409 });
    }
    const result = runIndiaPortfolioBacktest({ strategy, prepared, initialCapital: body.initial_capital, startedAt: new Date().toISOString() });
    await persistIndiaPortfolioBacktest(user.id, result);
    return NextResponse.json({ ...result, data_reference: body.data_release }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'A valid portfolio backtest request is required.';
    const unavailable = /NOT_CONFIGURED|NOT_FOUND|STORE_REQUIRED/.test(message);
    return NextResponse.json({ success: false, code: message.split(':')[0] || 'INDIA_PORTFOLIO_BACKTEST_INVALID', error: message }, { status: unavailable ? 503 : 422 });
  }
}
