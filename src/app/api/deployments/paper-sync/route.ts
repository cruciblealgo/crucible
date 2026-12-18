import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { sweepActivePaperBots } from '@/lib/execution/paper-bot-runner';

export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const result = await sweepActivePaperBots(user.id);
    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      ...result,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to sync paper bots',
      },
      { status: 500 },
    );
  }
}
