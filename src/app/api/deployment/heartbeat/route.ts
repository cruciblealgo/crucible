import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { license_key, ip_address, status } = body;

    if (!license_key) {
      return NextResponse.json(
        { error: 'Missing license_key' },
        { status: 400 }
      );
    }

    // Auth required: either valid session or shared secret
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const secretAuth = request.headers.get('x-deployment-secret');
    const expectedSecret = process.env.DEPLOYMENT_HEARTBEAT_SECRET;

    if (!user && (!expectedSecret || secretAuth !== expectedSecret)) {
      return NextResponse.json(
        { error: 'Authentication required for deployment heartbeat.' },
        { status: 401 }
      );
    }

    const serviceClient = createServiceClient();

    // Check if deployment exists
    const { data: existing } = await serviceClient
      .from('deployments')
      .select('*')
      .eq('license_key', license_key)
      .single();

    if (!existing) {
      // Create deployment record only with service_role
      const userId = user?.id || null;
      const { data: newDep, error: insertError } = await serviceClient
        .from('deployments')
        .insert({
          user_id: userId,
          payment_id: `auto_${Date.now()}`,
          license_key,
          status: status || 'OPERATIONAL',
          ip_address: ip_address || null,
          last_ping_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (insertError) {
        console.error('[Heartbeat API] Auto-insert error:', insertError.message);
        return NextResponse.json({ error: insertError.message }, { status: 500 });
      }

      return NextResponse.json({ success: true, deployment: newDep });
    }

    // Update existing deployment
    const { data: updated, error: updateError } = await serviceClient
      .from('deployments')
      .update({
        status: status || 'OPERATIONAL',
        ip_address: ip_address || existing.ip_address,
        last_ping_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('license_key', license_key)
      .select()
      .single();

    if (updateError) {
      console.error('[Heartbeat API] Update error:', updateError.message);
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, deployment: updated });
  } catch (err: unknown) {
    console.error('[Heartbeat API] Error:', err);
    const message = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const licenseKey = request.nextUrl.searchParams.get('license_key');
    const supabase = await createClient();

    if (licenseKey) {
      const { data, error } = await supabase
        .from('deployments')
        .select('*')
        .eq('license_key', licenseKey)
        .single();

      if (error || !data) {
        return NextResponse.json({ status: 'PENDING_INSTALLATION' });
      }

      return NextResponse.json({
        status: data.status,
        ip_address: data.ip_address,
        last_ping_at: data.last_ping_at,
      });
    }

    // Check by user auth session if license_key not supplied
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const { data } = await supabase
        .from('deployments')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      if (data) {
        return NextResponse.json({
          status: data.status,
          ip_address: data.ip_address,
          license_key: data.license_key,
          last_ping_at: data.last_ping_at,
        });
      }
    }

    return NextResponse.json({ status: 'PENDING_INSTALLATION' });
  } catch (err: unknown) {
    console.error('[Heartbeat API GET] Error:', err);
    return NextResponse.json({ status: 'PENDING_INSTALLATION' });
  }
}