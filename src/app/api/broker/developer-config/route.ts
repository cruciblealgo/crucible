import { NextRequest, NextResponse } from 'next/server';
import { getBrokerDeveloperCredentials } from '@/lib/broker-credentials-store';
import { createClient } from '@/lib/supabase/server';
import { isFounder } from '@/config/founder-config';
import { isSelfHosted } from '@/lib/self-hosted';

export const dynamic = 'force-dynamic';

const ENVIRONMENT_ONLY_MESSAGE =
  'Developer credentials are environment-only. Browser updates are disabled; configure credentials in the deployment secret manager and restart the service.';

async function checkAdminAuth(): Promise<boolean> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    return Boolean(user && isFounder(user.email));
  } catch {
    return false;
  }
}

const ALL_BROKERS = [
  'ZERODHA',
  'UPSTOX',
  'FYERS',
  'ANGELONE',
  'DHAN',
  'KOTAK_NEO',
  'SHOONYA',
];

function mutationsUnavailable() {
  return NextResponse.json(
    { success: false, error: ENVIRONMENT_ONLY_MESSAGE },
    { status: 501, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function GET(req: NextRequest) {
  try {
    const isAdmin = isSelfHosted() || (await checkAdminAuth());
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized: Admin access required' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const broker = searchParams.get('broker')?.toUpperCase();

    if (broker) {
      const creds = getBrokerDeveloperCredentials(broker);
      return NextResponse.json({
        broker,
        configured: Boolean(creds?.apiKey),
        source: 'environment',
      }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const status: Record<string, boolean> = {};
    for (const b of ALL_BROKERS) {
      const creds = getBrokerDeveloperCredentials(b);
      status[b] = Boolean(creds?.apiKey);
    }

    return NextResponse.json(
      { status, source: 'environment' },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json({ error: 'Developer credential status is unavailable' }, { status: 500 });
  }
}

// Environment variables cannot be updated through this endpoint. Do not parse the
// request body: submitted secrets must not be read, persisted, or acknowledged as saved.
export async function POST(_req: NextRequest) {
  return mutationsUnavailable();
}

export async function DELETE(_req: NextRequest) {
  return mutationsUnavailable();
}
