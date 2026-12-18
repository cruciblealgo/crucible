import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { revisionRepository, StrategyRevisionError } from '@/lib/execution/revisions';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ strategyId: string; revision: string }> }) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const { strategyId, revision } = await params;
    if (!z.string().uuid().safeParse(strategyId).success) return NextResponse.json({ success: false, code: 'REVISION_REFERENCE_INVALID', error: 'A valid strategy UUID is required.' }, { status: 422 });
    const parsedRevision = Number(revision);
    if (!Number.isInteger(parsedRevision) || parsedRevision < 1) {
      return NextResponse.json({ success: false, code: 'REVISION_INVALID', error: 'Revision must be a positive integer.' }, { status: 400 });
    }
    const record = await revisionRepository().getRevision(user.id, strategyId, parsedRevision);
    if (!record) return NextResponse.json({ success: false, code: 'REVISION_NOT_FOUND', error: 'Strategy revision not found.' }, { status: 404 });
    return NextResponse.json({ success: true, revision: record });
  } catch (error) {
    if (error instanceof StrategyRevisionError) return NextResponse.json({ success: false, code: error.code, error: error.message }, { status: 409 });
    return NextResponse.json({ success: false, code: 'REVISION_READ_FAILED', error: 'Strategy revision could not be loaded.' }, { status: 503 });
  }
}
