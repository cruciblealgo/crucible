/**
 * Notification Dispatcher
 * Routes alerts to Telegram, WhatsApp (via Twilio/WhatsApp Business API),
 * SMS, and email — based on each user's saved preferences.
 */

import { createClient } from '@/lib/supabase/server';
import { sendViaSES, resolveSESStreamConfig, type MailType } from '@/lib/aws-ses-sender';
import { buildUnsubscribeUrl } from '@/lib/email-unsubscribe-token';

export type NotificationEvent =
  | 'SESSION_EXPIRING'
  | 'SESSION_EXPIRED'
  | 'RECONNECT_ALERT'
  | 'MISSED_TRADE'
  | 'ORDER_EXECUTED'
  | 'STRATEGY_PAUSED'
  | 'KILL_SWITCH'
  | 'LOSS_LIMIT_REACHED';

export interface NotificationPayload {
  userId: string;
  event: NotificationEvent;
  title: string;
  body: string;
  broker?: string;
  strategyName?: string;
  strategyId?: string;
  actionUrl?: string;
  mailType?: MailType;
  campaign?: string;
  extra?: Record<string, unknown>;
}

export function formatEmailSubject(title: string, mailType: MailType = 'TRANSACTIONAL'): string {
  const trimmed = String(title || '').trim();
  if (mailType === 'PROMOTIONAL') {
    return trimmed;
  }
  if (/^\[Crucible\b/i.test(trimmed)) {
    return trimmed;
  }
  return `[Crucible] ${trimmed}`;
}

interface UserNotifPrefs {
  telegram_enabled: boolean;
  telegram_chat_id: string | null;
  whatsapp_enabled: boolean;
  whatsapp_phone: string | null;
  sms_enabled: boolean;
  sms_phone: string | null;
  email_enabled: boolean;
  email_address: string | null;
  notify_session_expiring: boolean;
  notify_session_expired: boolean;
  notify_missed_trade: boolean;
  notify_order_executed: boolean;
  notify_strategy_paused: boolean;
  notify_kill_switch: boolean;
  notify_loss_limit_reached: boolean;
}

const EVENT_PREF_MAP: Record<NotificationEvent, keyof UserNotifPrefs> = {
  SESSION_EXPIRING: 'notify_session_expiring',
  RECONNECT_ALERT: 'notify_session_expiring',
  SESSION_EXPIRED: 'notify_session_expired',
  MISSED_TRADE: 'notify_missed_trade',
  ORDER_EXECUTED: 'notify_order_executed',
  STRATEGY_PAUSED: 'notify_strategy_paused',
  KILL_SWITCH: 'notify_kill_switch',
  LOSS_LIMIT_REACHED: 'notify_loss_limit_reached',
};

async function getUserPrefs(userId: string): Promise<UserNotifPrefs | null> {
  try {
    const sb = await createClient();
    const { data } = await sb
      .from('user_notification_prefs')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (data) return data;

    // Fallback: If user has not yet customized notification settings,
    // look up their email from auth or profile so bot emails work out of the box
    let userEmail: string | null = null;
    try {
      const { data: userData } = await sb.auth.getUser();
      if (userData?.user?.id === userId) {
        userEmail = userData.user.email || null;
      }
    } catch {
      // Graceful fallback
    }

    return {
      telegram_enabled: false,
      telegram_chat_id: null,
      whatsapp_enabled: false,
      whatsapp_phone: null,
      sms_enabled: false,
      sms_phone: null,
      email_enabled: true,
      email_address: userEmail,
      notify_session_expiring: true,
      notify_session_expired: true,
      notify_missed_trade: true,
      notify_order_executed: true,
      notify_strategy_paused: true,
      notify_kill_switch: true,
      notify_loss_limit_reached: true,
    };
  } catch {
    return null;
  }
}

async function saveInAppNotification(payload: NotificationPayload) {
  try {
    const sb = await createClient();
    await sb.from('in_app_notifications').insert({
      user_id: payload.userId,
      type: payload.event,
      title: payload.title,
      body: payload.body,
      broker: payload.broker || null,
      strategy_id: payload.strategyId || null,
      action_url: payload.actionUrl || '/brokers',
      is_read: false,
    });
  } catch (e) {
    console.warn('[InApp Notification Error]:', e);
  }
}

async function sendTelegram(chatId: string, message: string): Promise<boolean> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) return false;

  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });
    const data = await res.json();
    return data.ok === true;
  } catch (e) {
    console.warn('[Telegram Dispatch Error]:', e);
    return false;
  }
}

async function sendWhatsApp(phone: string, message: string): Promise<boolean> {
  // Twilio WhatsApp API
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_WHATSAPP_FROM || 'whatsapp:+14155238886';

  if (!accountSid || !authToken) return false;

  try {
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
        },
        body: new URLSearchParams({
          From: fromNumber,
          To: `whatsapp:${phone}`,
          Body: message,
        }),
      }
    );
    return res.ok;
  } catch (e) {
    console.warn('[WhatsApp Dispatch Error]:', e);
    return false;
  }
}

export async function sendSMS(phone: string, message: string): Promise<boolean> {
  const cleanPhone = phone.replace(/\D/g, '').slice(-10);

  // 1. Fast2SMS API (Popular in India for instantaneous OTPs & DLT transactional SMS)
  const fast2SmsKey = process.env.FAST2SMS_API_KEY;
  if (fast2SmsKey && cleanPhone.length === 10) {
    try {
      const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: fast2SmsKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          route: 'q',
          message,
          numbers: cleanPhone,
        }),
      });
      if (res.ok) {
        // SMS dispatched successfully - implicit success
        return true;
      }
    } catch (e) {
      console.warn('[Fast2SMS Error]:', e);
    }
  }

  // 2. Twilio SMS
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_SMS_FROM;

  if (accountSid && authToken && fromNumber) {
    try {
      const formattedPhone = phone.startsWith('+') ? phone : `+91${cleanPhone}`;
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
          },
          body: new URLSearchParams({
            From: fromNumber,
            To: formattedPhone,
            Body: message,
          }),
        }
      );
      if (res.ok) return true;
    } catch (e) {
      console.warn('[Twilio SMS Error]:', e);
    }
  }

  // 3. Fallback Dev Sandbox Simulation: Log authentic SMS to console
  // SMS is not confirmed when every configured provider fails.
  return false;
}

export async function sendEmail(toEmail: string, payload: NotificationPayload): Promise<boolean> {
  const resendApiKey = process.env.RESEND_API_KEY;
  const mailType: MailType = payload.mailType || 'TRANSACTIONAL';
  const streamConfig = resolveSESStreamConfig(mailType);
  const fromEmail = streamConfig.from;
  const replyTo = streamConfig.replyTo;

  const subject = formatEmailSubject(payload.title, mailType);

  const eventBadgeColors: Record<NotificationEvent, { bg: string; text: string; border: string }> = {
    ORDER_EXECUTED: { bg: 'rgba(16, 185, 129, 0.15)', text: '#34d399', border: 'rgba(16, 185, 129, 0.3)' },
    STRATEGY_PAUSED: { bg: 'rgba(245, 158, 11, 0.15)', text: '#fbbf24', border: 'rgba(245, 158, 11, 0.3)' },
    KILL_SWITCH: { bg: 'rgba(239, 68, 68, 0.15)', text: '#f87171', border: 'rgba(239, 68, 68, 0.3)' },
    LOSS_LIMIT_REACHED: { bg: 'rgba(239, 68, 68, 0.15)', text: '#f87171', border: 'rgba(239, 68, 68, 0.3)' },
    MISSED_TRADE: { bg: 'rgba(239, 68, 68, 0.15)', text: '#f87171', border: 'rgba(239, 68, 68, 0.3)' },
    SESSION_EXPIRING: { bg: 'rgba(245, 158, 11, 0.15)', text: '#fbbf24', border: 'rgba(245, 158, 11, 0.3)' },
    SESSION_EXPIRED: { bg: 'rgba(239, 68, 68, 0.15)', text: '#f87171', border: 'rgba(239, 68, 68, 0.3)' },
    RECONNECT_ALERT: { bg: 'rgba(56, 189, 248, 0.15)', text: '#38bdf8', border: 'rgba(56, 189, 248, 0.3)' },
  };

  const badge = eventBadgeColors[payload.event] || { bg: 'rgba(56, 189, 248, 0.15)', text: '#38bdf8', border: 'rgba(56, 189, 248, 0.3)' };

  const htmlContent = (payload.extra?.htmlOverride as string) || `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${payload.title}</title>
      <style>
        body { margin: 0; padding: 24px; background-color: #0b0f19; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #f1f5f9; }
        .wrapper { max-width: 580px; margin: 0 auto; background: #111827; border: 1px solid #1e293b; border-radius: 16px; overflow: hidden; }
        .header { background: linear-gradient(135deg, #090d16 0%, #1e1b4b 100%); padding: 28px 24px; border-bottom: 1px solid #1e293b; }
        .logo-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
        .brand { font-size: 15px; font-weight: 800; letter-spacing: 0.05em; color: #38bdf8; text-transform: uppercase; }
        .badge { display: inline-block; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; background-color: ${badge.bg}; color: ${badge.text}; border: 1px solid ${badge.border}; padding: 3px 8px; border-radius: 6px; }
        .title { margin: 0; font-size: 20px; font-weight: 700; color: #ffffff; line-height: 1.3; }
        .content { padding: 24px; }
        .body-p { margin: 0 0 18px 0; font-size: 14px; line-height: 1.6; color: #cbd5e1; }
        .meta-table { width: 100%; border-collapse: collapse; background: #0b0f19; border: 1px solid #1e293b; border-radius: 8px; overflow: hidden; margin-bottom: 24px; font-size: 12px; }
        .meta-table td { padding: 10px 14px; border-bottom: 1px solid #1e293b; }
        .meta-table tr:last-child td { border-bottom: none; }
        .meta-key { color: #64748b; font-weight: 500; width: 35%; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
        .meta-val { color: #38bdf8; font-weight: 600; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
        .btn-container { text-align: center; margin: 20px 0; }
        .btn { display: inline-block; background-color: #0284c7; color: #ffffff !important; padding: 12px 24px; font-size: 13px; font-weight: 600; border-radius: 8px; text-decoration: none; }
        .footer { padding: 18px 24px; background: #080c14; border-top: 1px solid #1e293b; text-align: center; font-size: 11px; color: #64748b; }
      </style>
    </head>
    <body>
      <div class="wrapper">
        <div class="header">
          <div class="logo-row">
            <span class="brand">CRUCIBLE QUANT ENGINE</span>
            <span class="badge">${payload.event}</span>
          </div>
          <h1 class="title">${payload.title}</h1>
        </div>
        <div class="content">
          <p class="body-p">${payload.body}</p>
          <table class="meta-table">
            ${payload.broker ? `<tr><td class="meta-key">BROKER ROUTE</td><td class="meta-val">${payload.broker}</td></tr>` : ''}
            ${payload.strategyName ? `<tr><td class="meta-key">QUANT STRATEGY</td><td class="meta-val">${payload.strategyName}</td></tr>` : ''}
            <tr><td class="meta-key">EVENT TYPE</td><td class="meta-val">${payload.event}</td></tr>
            <tr><td class="meta-key">TIMESTAMP</td><td class="meta-val">${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</td></tr>
          </table>
          ${payload.actionUrl ? `
            <div class="btn-container">
              <a href="https://www.cruciblealgo.com${payload.actionUrl}" class="btn">View Strategy Terminal &rarr;</a>
            </div>
          ` : ''}
        </div>
        <div class="footer">
          Crucible Quantitative Trading Fleet • Automated Execution &amp; Risk Sentinel<br/>
          SEBI Algorithmic Mandate &amp; IT Act 2000 Deterministic Routing
        </div>
      </div>
    </body>
    </html>
  `;

  // 1. Primary Strategy: Try AWS SES first (Covered by $10,000 AWS Activate Credits)
  try {
    const sesResult = await sendViaSES({
      to: toEmail,
      subject,
      html: htmlContent,
      from: fromEmail,
      replyTo,
      mailType,
      campaign: payload.campaign,
    });
    if (sesResult.success) {
      // AWS SES email dispatched successfully
      return true;
    }
    if (sesResult.suppressed) {
      return false;
    }
  } catch (sesErr: any) {
    console.warn('[AWS SES Fallback Notice]:', sesErr?.message || sesErr);
  }

  // 2. Secondary Strategy: Fallback to Resend API
  if (resendApiKey) {
    try {
      const unsubscribeUrl = buildUnsubscribeUrl(toEmail, mailType);
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [toEmail],
          reply_to: replyTo,
          subject,
          html: htmlContent,
          headers: mailType !== 'TRANSACTIONAL' ? {
            'List-Unsubscribe': `<${unsubscribeUrl}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          } : undefined,
        }),
      });

      if (res.ok) {
        // Resend email dispatched successfully
        return true;
      } else {
        const errText = await res.text();
        console.warn(`[Resend Email Warning]: HTTP ${res.status}: ${errText}`);
      }
    } catch (err: any) {
      console.warn('[Resend Email Error]:', err.message);
    }
  }

  // No provider accepted the message. Do not create a false delivery receipt;
  // provisioning will retain/retry the one-time welcome claim.
  return false;
}

function formatTelegramMessage(payload: NotificationPayload): string {
  const icons: Record<NotificationEvent, string> = {
    SESSION_EXPIRING: '⚠️',
    RECONNECT_ALERT: '🔔',
    SESSION_EXPIRED: '🔴',
    MISSED_TRADE: '❌',
    ORDER_EXECUTED: '✅',
    STRATEGY_PAUSED: '⏸️',
    KILL_SWITCH: '🚨',
    LOSS_LIMIT_REACHED: '🛑',
  };

  const icon = icons[payload.event] || '📊';
  let msg = `${icon} <b>Crucible Alert</b>\n\n`;
  msg += `<b>${payload.title}</b>\n`;
  msg += `${payload.body}\n`;
  if (payload.broker) msg += `\n🏦 Broker: <code>${payload.broker}</code>`;
  if (payload.strategyName) msg += `\n📈 Strategy: <code>${payload.strategyName}</code>`;
  if (payload.actionUrl) msg += `\n\n🔗 <a href="https://www.cruciblealgo.com${payload.actionUrl}">Open Dashboard</a>`;
  msg += `\n\n<i>${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</i>`;
  return msg;
}

function formatPlainMessage(payload: NotificationPayload): string {
  let msg = `Crucible: ${payload.title}\n${payload.body}`;
  if (payload.broker) msg += `\nBroker: ${payload.broker}`;
  if (payload.strategyName) msg += `\nStrategy: ${payload.strategyName}`;
  msg += `\n${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`;
  return msg;
}

/**
 * Main dispatch function — call this from anywhere in the app.
 * Automatically respects user notification preferences.
 */
export async function dispatchNotification(payload: NotificationPayload): Promise<void> {
  // Always save in-app notification
  await saveInAppNotification(payload);

  // Get user preferences
  const prefs = await getUserPrefs(payload.userId);
  if (!prefs) return;

  // Check if user wants this event type
  const prefKey = EVENT_PREF_MAP[payload.event];
  if (!prefs[prefKey]) return;

  const telegramMsg = formatTelegramMessage(payload);
  const plainMsg = formatPlainMessage(payload);

  const dispatches: Promise<boolean>[] = [];

  // Email Notification
  if (prefs.email_enabled) {
    const targetEmail = prefs.email_address || (payload.extra?.email as string | undefined);
    if (targetEmail) {
      dispatches.push(sendEmail(targetEmail, payload));
    }
  }

  if (prefs.telegram_enabled && prefs.telegram_chat_id) {
    dispatches.push(sendTelegram(prefs.telegram_chat_id, telegramMsg));
  }

  if (prefs.whatsapp_enabled && prefs.whatsapp_phone) {
    dispatches.push(sendWhatsApp(prefs.whatsapp_phone, plainMsg));
  }

  if (prefs.sms_enabled && prefs.sms_phone) {
    dispatches.push(sendSMS(prefs.sms_phone, plainMsg));
  }

  // Fire and forget — don't block the caller
  Promise.allSettled(dispatches).then((results) => {
    results.forEach((r, i) => {
      if (r.status === 'rejected') {
        console.warn(`[Notification Channel ${i} Error]:`, r.reason);
      }
    });
  });
}

/**
 * Send morning reconnect alert to all users with active live strategies
 * but expired broker sessions. Called by the 8:30 AM cron.
 */
export async function dispatchMorningReconnectAlerts(): Promise<{ sent: number }> {
  try {
    const sb = await createClient();

    // Find all users with EXPIRED sessions who have at least one active live strategy
    const { data: expiredSessions } = await sb
      .from('user_broker_sessions')
      .select('user_id, broker, broker_user_id')
      .eq('status', 'EXPIRED');

    if (!expiredSessions || expiredSessions.length === 0) return { sent: 0 };

    let sent = 0;

    for (const session of expiredSessions) {
      await dispatchNotification({
        userId: session.user_id,
        event: 'RECONNECT_ALERT',
        title: `${session.broker}: Reconnect Today's Session`,
        body: `Your ${session.broker} broker session expired at 3:30 AM IST. Tap to authenticate today's session before 9:15 AM so your live strategies can execute orders.`,
        broker: session.broker,
        actionUrl: `/brokers?reconnect=${session.broker}`,
      });
      sent++;
    }

    return { sent };
  } catch (e) {
    console.error('[Morning Alert Error]:', e);
    return { sent: 0 };
  }
}

/**
 * Log a MISSED_DUE_TO_AUTH trade event and notify the user.
 */
export async function logMissedTrade(params: {
  userId: string;
  broker: string;
  strategyId?: string;
  strategyName?: string;
  symbol: string;
  signalType: string;
  quantity?: number;
  price?: number;
  sessionExpiredAt?: Date;
}): Promise<void> {
  try {
    const sb = await createClient();
    await sb.from('missed_trades').insert({
      user_id: params.userId,
      strategy_id: params.strategyId || null,
      strategy_name: params.strategyName || null,
      broker: params.broker,
      symbol: params.symbol,
      signal_type: params.signalType,
      quantity: params.quantity || null,
      price: params.price || null,
      reason: 'MISSED_DUE_TO_AUTH',
      session_expired_at: params.sessionExpiredAt?.toISOString() || null,
    });
  } catch (e) {
    console.warn('[Missed Trade Log Error]:', e);
  }

  await dispatchNotification({
    userId: params.userId,
    event: 'MISSED_TRADE',
    title: `⚠️ Order Not Placed — Broker Session Expired`,
    body: `${params.strategyName || 'A strategy'} triggered a ${params.signalType} signal for ${params.symbol}, but no live orders were placed because your ${params.broker} session is expired. Reconnect your broker to resume live execution.`,
    broker: params.broker,
    strategyName: params.strategyName,
    strategyId: params.strategyId,
    actionUrl: `/brokers?reconnect=${params.broker}`,
  });
}
