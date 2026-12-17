import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * GET: Fetch the current user's notification preferences from Supabase
 */
export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data, error } = await supabase
      .from('user_notification_prefs')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) {
      console.warn('[Fetch Notification Prefs Warning]:', error.message);
    }

    // If record exists, return it; otherwise return sensible defaults with user's email
    if (data) {
      return NextResponse.json({ success: true, prefs: data });
    }

    const defaultPrefs = {
      user_id: user.id,
      email_enabled: true,
      email_address: user.email || '',
      telegram_enabled: false,
      telegram_chat_id: '',
      whatsapp_enabled: false,
      whatsapp_phone: '',
      sms_enabled: false,
      sms_phone: '',
      notify_order_executed: true,
      notify_session_expiring: true,
      notify_session_expired: true,
      notify_missed_trade: true,
      notify_kill_switch: true,
      notify_strategy_paused: true,
      notify_loss_limit_reached: true,
    };

    return NextResponse.json({ success: true, prefs: defaultPrefs });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Failed to fetch notification preferences' },
      { status: 500 }
    );
  }
}

/**
 * POST: Upsert the user's notification preferences
 */
export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();

    const payload = {
      user_id: user.id,
      email_enabled: body.email_enabled ?? true,
      email_address: (body.email_address || user.email || '').trim(),
      telegram_enabled: body.telegram_enabled ?? false,
      telegram_chat_id: body.telegram_chat_id ? String(body.telegram_chat_id).trim() : null,
      whatsapp_enabled: body.whatsapp_enabled ?? false,
      whatsapp_phone: body.whatsapp_phone ? String(body.whatsapp_phone).trim() : null,
      sms_enabled: body.sms_enabled ?? false,
      sms_phone: body.sms_phone ? String(body.sms_phone).trim() : null,
      notify_order_executed: body.notify_order_executed ?? true,
      notify_session_expiring: body.notify_session_expiring ?? true,
      notify_session_expired: body.notify_session_expired ?? true,
      notify_missed_trade: body.notify_missed_trade ?? true,
      notify_kill_switch: body.notify_kill_switch ?? true,
      notify_strategy_paused: body.notify_strategy_paused ?? true,
      notify_loss_limit_reached: body.notify_loss_limit_reached ?? true,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('user_notification_prefs')
      .upsert(payload, { onConflict: 'user_id' })
      .select()
      .single();

    if (error) {
      console.error('[Upsert Notification Prefs Error]:', error.message);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: 'Notification preferences synchronized successfully',
      prefs: data,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Failed to update notification preferences' },
      { status: 500 }
    );
  }
}
