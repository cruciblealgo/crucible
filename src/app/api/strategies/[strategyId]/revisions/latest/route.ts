import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { revisionRepository, StrategyRevisionError } from '@/lib/execution/revisions';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ strategyId: string }> }) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const { strategyId } = await params;
    if (!z.string().uuid().safeParse(strategyId).success) return NextResponse.json({ success: false, code: 'REVISION_REFERENCE_INVALID', error: 'A valid strategy UUID is required.' }, { status: 422 });
    const repository = revisionRepository();
    if (!repository.getLatestRevision) return NextResponse.json({ success: false, code: 'REVISION_HISTORY_UNAVAILABLE', error: 'Latest revisions are not configured.' }, { status: 503 });
    const revision = await repository.getLatestRevision(user.id, strategyId);
    if (!revision) return NextResponse.json({ success: false, code: 'REVISION_NOT_FOUND', error: 'No canonical revision exists for this strategy.' }, { status: 404 });
    return NextResponse.json({ success: true, revision });
  } catch (error) {
    if (error instanceof StrategyRevisionError) return NextResponse.json({ success: false, code: error.code, error: error.message }, { status: 409 });
    return NextResponse.json({ success: false, code: 'REVISION_READ_FAILED', error: 'Latest strategy revision could not be loaded.' }, { status: 503 });
  }
}
