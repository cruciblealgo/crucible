import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { secureLog } from '@/lib/secure-logger';
import crypto from 'crypto';

export const dynamic = 'force-dynamic';

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseUserAgent(ua: string): { deviceType: string; browser: string; os: string } {
  const uaLower = ua.toLowerCase();
  
  let deviceType = 'unknown';
  if (/mobile|android|iphone|ipad|phone/i.test(uaLower)) {
    deviceType = /ipad|tablet/i.test(uaLower) ? 'tablet' : 'mobile';
  } else if (/windows|macintosh|linux/i.test(uaLower)) {
    deviceType = 'desktop';
  }

  let browser = 'unknown';
  if (uaLower.includes('edg/')) browser = 'Edge';
  else if (uaLower.includes('chrome/') && !uaLower.includes('edg/')) browser = 'Chrome';
  else if (uaLower.includes('firefox/')) browser = 'Firefox';
  else if (uaLower.includes('safari/') && !uaLower.includes('chrome/')) browser = 'Safari';

  let os = 'unknown';
  if (uaLower.includes('windows nt 10')) os = 'Windows 10/11';
  else if (uaLower.includes('windows nt 6.3')) os = 'Windows 8.1';
  else if (uaLower.includes('mac os x')) os = 'macOS';
  else if (uaLower.includes('linux')) os = 'Linux';
  else if (uaLower.includes('android')) os = 'Android';
  else if (uaLower.includes('iphone') || uaLower.includes('ipad')) os = 'iOS';

  return { deviceType, browser, os };
}

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: sessions, error } = await supabase
      .from('user_sessions')
      .select('*')
      .eq('user_id', user.id)
      .eq('is_revoked', false)
      .gt('expires_at', new Date().toISOString())
      .order('last_activity_at', { ascending: false });

    if (error) {
      secureLog.error('Failed to fetch sessions', { userId: user.id, error: error.message });
      return NextResponse.json({ error: 'Failed to fetch sessions' }, { status: 500 });
    }

    const currentSession = await supabase.auth.getSession();
    const currentSessionId = currentSession.data.session?.access_token 
      ? hashToken(currentSession.data.session.access_token).slice(0, 32)
      : null;

    const enrichedSessions = (sessions || []).map((session: any) => ({
      id: session.id,
      deviceName: session.device_name || `${session.browser} on ${session.os}`,
      deviceType: session.device_type,
      browser: session.browser,
      os: session.os,
      ipAddress: session.ip_address,
      location: session.location_city && session.location_country 
        ? `${session.location_city}, ${session.location_country}` 
        : 'Unknown',
      isCurrent: session.session_id === currentSessionId,
      lastActivity: session.last_activity_at,
      expiresAt: session.expires_at,
      createdAt: session.created_at,
    }));

    return NextResponse.json({
      success: true,
      sessions: enrichedSessions,
    });
  } catch (err: any) {
    secureLog.error('Sessions fetch error', { error: err.message });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const sessionId = searchParams.get('session_id');
    const revokeAll = searchParams.get('revoke_all') === 'true';

    if (revokeAll) {
      const currentSession = await supabase.auth.getSession();
      const currentSessionId = currentSession.data.session?.access_token
        ? hashToken(currentSession.data.session.access_token).slice(0, 32)
        : null;

      const { error } = await supabase
        .from('user_sessions')
        .update({
          is_revoked: true,
          revoked_at: new Date().toISOString(),
          revoked_reason: 'user_revoked_all',
        })
        .eq('user_id', user.id)
        .neq('session_id', currentSessionId || '')
        .eq('is_revoked', false);

      if (error) {
        secureLog.error('Failed to revoke all sessions', { userId: user.id, error: error.message });
        return NextResponse.json({ error: 'Failed to revoke sessions' }, { status: 500 });
      }

      await supabase.auth.signOut({ scope: 'global' });

      secureLog.info('All sessions revoked', { userId: user.id });

      return NextResponse.json({
        success: true,
        message: 'All other sessions revoked. You will be logged out from other devices.',
      });
    }

    if (!sessionId) {
      return NextResponse.json({ error: 'Session ID required' }, { status: 400 });
    }

    const currentSession = await supabase.auth.getSession();
    const currentSessionId = currentSession.data.session?.access_token
      ? hashToken(currentSession.data.session.access_token).slice(0, 32)
      : null;

    if (sessionId === currentSessionId) {
      return NextResponse.json({ error: 'Cannot revoke current session' }, { status: 400 });
    }

    const { error } = await supabase
      .from('user_sessions')
      .update({
        is_revoked: true,
        revoked_at: new Date().toISOString(),
        revoked_reason: 'user_revoked',
      })
      .eq('user_id', user.id)
      .eq('id', sessionId);

    if (error) {
      secureLog.error('Failed to revoke session', { userId: user.id, sessionId, error: error.message });
      return NextResponse.json({ error: 'Failed to revoke session' }, { status: 500 });
    }

    secureLog.info('Session revoked', { userId: user.id, sessionId });

    return NextResponse.json({
      success: true,
      message: 'Session revoked successfully',
    });
  } catch (err: any) {
    secureLog.error('Session revoke error', { error: err.message });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { session }, error: authError } = await supabase.auth.getSession();

    if (authError || !session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { deviceName } = body;

    const sessionId = hashToken(session.access_token).slice(0, 32);
    const refreshTokenHash = hashToken(session.refresh_token || '');
    const userAgent = req.headers.get('user-agent') || 'unknown';
    const ipAddress = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const { deviceType, browser, os } = parseUserAgent(userAgent);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30);

    const { data: existingSession } = await supabase
      .from('user_sessions')
      .select('id')
      .eq('user_id', session.user.id)
      .eq('session_id', sessionId)
      .single();

    if (existingSession) {
      await supabase
        .from('user_sessions')
        .update({
          last_activity_at: new Date().toISOString(),
          expires_at: expiresAt.toISOString(),
          device_name: deviceName || `${browser} on ${os}`,
        })
        .eq('id', existingSession.id);
    } else {
      await supabase
        .from('user_sessions')
        .insert({
          user_id: session.user.id,
          session_id: sessionId,
          refresh_token_hash: refreshTokenHash,
          device_name: deviceName || `${browser} on ${os}`,
          device_type: deviceType,
          browser,
          os,
          ip_address: ipAddress,
          user_agent: userAgent,
          is_current: true,
          expires_at: expiresAt.toISOString(),
        });
    }

    await supabase
      .from('user_sessions')
      .update({ is_current: false })
      .eq('user_id', session.user.id)
      .neq('session_id', sessionId);

    return NextResponse.json({ success: true });
  } catch (err: any) {
    secureLog.error('Session register error', { error: err.message });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}