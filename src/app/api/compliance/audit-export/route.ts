export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  getSebiAuditRecords,
  formatAuditRecordsAsCsv,
  generateInstitutionalAuditReport,
} from '@/lib/sebi-audit-exporter';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const format = searchParams.get('format') || 'csv'; // 'csv' or 'json'
    const startDate = searchParams.get('startDate') || undefined;
    const endDate = searchParams.get('endDate') || undefined;
    const action = searchParams.get('action') || undefined;
    const broker = searchParams.get('broker') || undefined;
    const limit = searchParams.get('limit') ? parseInt(searchParams.get('limit')!, 10) : 500;

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const userId = user.id;

    const records = await getSebiAuditRecords({
      startDate,
      endDate,
      action,
      broker,
      limit,
      userId,
    });

    if (format === 'json') {
      const report = generateInstitutionalAuditReport(records);
      return NextResponse.json({ success: true, report });
    }

    // Default: CSV format download
    const csvContent = formatAuditRecordsAsCsv(records);
    const filename = `crucible_sebi_compliance_audit_${new Date().toISOString().split('T')[0]}.csv`;

    return new NextResponse(csvContent, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    });
  } catch (error: any) {
    console.error('[AuditExport API] Error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to generate SEBI audit export' },
      { status: 500 }
    );
  }
}
