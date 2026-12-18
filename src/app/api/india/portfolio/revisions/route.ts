import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { loadResearchRelease } from '@/lib/universe/research-release-store';
import { indiaPortfolioFromLegacy, resolveLegacyPortfolioAliases } from '@/lib/universe/portfolio-strategy';
import { loadIndiaPortfolioRevision, saveIndiaPortfolioRevision } from '@/lib/universe/portfolio-revisions';

export const dynamic = 'force-dynamic';
const schema = z.object({
  strategy_ir: z.unknown(), strategy_id: z.string().uuid().optional(), parent_revision: z.number().int().positive().nullable(),
  data_release: z.object({ dataset_id: z.string().uuid(), release_hash: z.string().regex(/^sha256:[a-f0-9]{64}$/) }).strict(),
  period: z.object({ start_date: z.string(), end_date: z.string(), warmup_date: z.string() }).strict(),
}).strict();

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const body = schema.parse(await request.json());
    const prepared = await loadResearchRelease(body.data_release, body.period);
    const parent = body.parent_revision !== null
      ? await loadIndiaPortfolioRevision(user.id, body.strategy_id || '', body.parent_revision)
      : null;
    if (body.parent_revision !== null && !parent) return NextResponse.json({ success: false, code: 'PORTFOLIO_REVISION_PARENT_INVALID', error: 'The parent portfolio revision is unavailable.' }, { status: 409 });
    if (!body.strategy_id && body.parent_revision !== null) return NextResponse.json({ success: false, code: 'PORTFOLIO_REVISION_PARENT_INVALID', error: 'A strategy ID is required for a child revision.' }, { status: 422 });
    const strategy = indiaPortfolioFromLegacy(resolveLegacyPortfolioAliases(body.strategy_ir, prepared.release.listings), {
      strategy_id: body.strategy_id || crypto.randomUUID(),
      strategy_revision: (body.parent_revision || 0) + 1,
      portfolio_id: parent?.portfolio_id,
    });
    const revision = await saveIndiaPortfolioRevision(user.id, strategy, body.parent_revision);
    return NextResponse.json({ success: true, revision, portfolio_ir: strategy }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ success: false, code: 'PORTFOLIO_REVISION_SAVE_FAILED', error: error instanceof Error ? error.message : 'Portfolio revision could not be saved.' }, { status: 422 });
  }
}
