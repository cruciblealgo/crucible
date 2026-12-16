export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { requireCronSecret } from '@/lib/cron-auth';
import { performDatabaseBackup } from '../../../../../scripts/backup_supabase_to_s3';

export async function GET(request: NextRequest) {
  const denied = await requireCronSecret(request);
  if (denied) return denied;

  try {
    const dryRun = request.nextUrl.searchParams.get('dryRun') === 'true';
    const result = await performDatabaseBackup({ dryRun });

    return NextResponse.json({
      success: true,
      message: 'Automated database snapshot completed successfully.',
      data: result,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error during DB backup' },
      { status: 500 }
    );
  }
}
