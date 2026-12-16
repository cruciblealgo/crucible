import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { secureLog } from '@/lib/secure-logger';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { currentPassword, newPassword, confirmPassword, revokeSessions } = body;

    if (!newPassword || !confirmPassword) {
      return NextResponse.json({ error: 'New password and confirmation required' }, { status: 400 });
    }

    if (newPassword.length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 });
    }

    if (newPassword !== confirmPassword) {
      return NextResponse.json({ error: 'Passwords do not match' }, { status: 400 });
    }

    if (currentPassword) {
      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: user.email!,
        password: currentPassword,
      });

      if (verifyError) {
        return NextResponse.json({ error: 'Current password is incorrect' }, { status: 401 });
      }
    }

    const { error: updateError } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (updateError) {
      secureLog.error('Password update failed', { userId: user.id, error: updateError.message });
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }

    if (revokeSessions !== false) {
      const { error: revokeError } = await supabase.rpc('invalidate_sessions_on_password_change', {
        p_user_id: user.id,
      });

      if (revokeError) {
        secureLog.warn('Session invalidation failed', { userId: user.id, error: revokeError.message });
      } else {
        secureLog.info('All sessions invalidated after password change', { userId: user.id });
      }

      await supabase.auth.signOut({ scope: 'global' });
    }

    const service = createServiceClient();
    await service
      .from('user_security_profiles')
      .update({
        password_changed_at: new Date().toISOString(),
        failed_login_attempts: 0,
        locked_until: null,
      })
      .eq('user_id', user.id);

    secureLog.info('Password changed successfully', { userId: user.id });

    return NextResponse.json({
      success: true,
      message: 'Password updated successfully. All other sessions have been revoked.',
      revokedSessions: revokeSessions !== false,
    });
  } catch (err: any) {
    secureLog.error('Password change error', { error: err.message });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}