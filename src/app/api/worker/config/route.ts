import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateMcpRequest } from '@/lib/mcp/server-auth';
import { createServiceClient } from '@/lib/supabase/service';
import { isSelfHosted, LOCAL_USER_ID } from '@/lib/self-hosted';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Worker Config Endpoint with ETag / 304 Not Modified support.
 * Polled by `src/worker/algo-worker.ts` using `Authorization: Bearer cr_live_...`
 * and `If-None-Match` so unchanged configs return zero payload bytes.
 */
export async function GET(req: NextRequest) {
  let userId: string | null = null;
  const hasAuthHeader =
    Boolean(req.headers.get('authorization')) || Boolean(req.headers.get('x-crucible-api-key'));

  if (hasAuthHeader) {
    const auth = await authenticateMcpRequest(req).catch(() => null);
    if (!auth) {
      return NextResponse.json(
        { error: 'Unauthorized: valid Crucible API key required.' },
        { status: 401 }
      );
    }
    userId = auth.userId;
  } else if (isSelfHosted()) {
    userId = LOCAL_USER_ID;
  } else {
    return NextResponse.json(
      { error: 'Unauthorized: Authorization: Bearer <cr_live_key> required.' },
      { status: 401 }
    );
  }

  try {
    const db = createServiceClient();
    const [{ data: portfolios }, { data: deployments }] = await Promise.all([
      db.from('portfolios').select('*').eq('user_id', userId).eq('is_active', true),
      db.from('deployments').select('*').eq('user_id', userId).eq('status', 'ACTIVE'),
    ]);

    const bodyObj = {
      portfolios: Array.isArray(portfolios) ? portfolios : [],
      deployments: Array.isArray(deployments) ? deployments : [],
    };
    const json = JSON.stringify(bodyObj);
    const etag = `"sha256-${crypto.createHash('sha256').update(json).digest('hex').slice(0, 24)}"`;

    const ifNoneMatch = req.headers.get('if-none-match')?.trim();
    if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === `W/${etag}`)) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: etag,
          'Cache-Control': 'no-cache',
        },
      });
    }

    return new NextResponse(json, {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        ETag: etag,
        'Cache-Control': 'no-cache',
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load worker config' },
      { status: 500 }
    );
  }
}
