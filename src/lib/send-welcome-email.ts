import { createServiceClient } from '@/lib/supabase/service';
import { sendEmail } from '@/lib/notification-dispatcher';
import { renderWelcomeEmail } from '@/lib/email-templates/executive-templates';

/**
 * Dispatches a high-end welcome briefing to newly registered users
 * and initializes their notification preferences in Supabase so they are active from Day 1.
 */
export async function sendWelcomeEmailToUser(user: { id: string; email: string; user_metadata?: any }): Promise<boolean> {
  if (!user.email) return false;

  const sb = createServiceClient();

  // 1. Initialize user_notification_prefs default record if not already created
  try {
    await sb
      .from('user_notification_prefs')
      .upsert(
        {
          user_id: user.id,
          email_address: user.email,
          email_enabled: true,
          notify_session_expiring: true,
          notify_session_expired: true,
          notify_missed_trade: true,
          notify_order_executed: true,
          notify_strategy_paused: true,
          notify_kill_switch: true,
          notify_loss_limit_reached: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
  } catch (err: any) {
    console.warn('[Welcome Prefs Seed Notice]:', err?.message);
  }

  // 2. Dispatch Welcome & Activation Briefing Email via AWS SES
  try {
    const html = renderWelcomeEmail({
      userEmail: user.email,
      userName: user.user_metadata?.full_name || user.user_metadata?.name,
    });

    return await sendEmail(user.email, {
      userId: user.id,
      event: 'ORDER_EXECUTED',
      title: 'Welcome to Crucible Quantitative Fleet — Strategy Engine Active',
      body: 'Your institutional strategy engine and paper sandbox are primed.',
      extra: { htmlOverride: html },
    });
  } catch (e: any) {
    console.warn('[Welcome Email Dispatch Notice]:', e?.message);
    return false;
  }
}

