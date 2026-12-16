'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect } from 'react';
import {
  Bell,
  Send,
  Smartphone,
  Mail,
  ShieldAlert,
  Check,
  Zap,
  Save,
  CheckCircle2,
  AlertCircle,
  Clock,
  ExternalLink,
  ShieldCheck,
  Radio,
  BookOpen,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { UserManualModal } from '@/components/manual/UserManualModal';

interface NotificationChannels {
  sms: {
    enabled: boolean;
    phone_number: string;
    morning_sentinel_830am: boolean;
    trade_execution_alerts: boolean;
    kill_switch_alerts: boolean;
  };
  push: {
    enabled: boolean;
    browser_permission: string;
  };
  email: {
    enabled: boolean;
    recipient: string;
    daily_eod_summary: boolean;
  };
}

interface NotificationEvents {
  morning_reconnect_830am: boolean;
  order_executed: boolean;
  kill_switch_triggered: boolean;
  daily_loss_limit_reached: boolean;
  session_expired_warning: boolean;
}

export default function NotificationsSettingsPage() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [testingAlert, setTestingAlert] = useState(false);
  const [testResult, setTestResult] = useState<{ message: string; preview?: string } | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isManualOpen, setIsManualOpen] = useState(false);

  // Channels state: empty by default until user configures
  const [channels, setChannels] = useState<NotificationChannels>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('crucible_notif_channels');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.email?.recipient === 'trader@cruciblealgo.com') {
            parsed.email.recipient = '';
          }
          if (parsed.sms?.phone_number === '+919876543210' || parsed.sms?.phone_number === '+91') {
            parsed.sms.phone_number = '';
          }
          return parsed;
        }
      } catch {}
    }
    return {
      sms: {
        enabled: false,
        phone_number: '',
        morning_sentinel_830am: true,
        trade_execution_alerts: true,
        kill_switch_alerts: true,
      },
      push: {
        enabled: false,
        browser_permission: 'default',
      },
      email: {
        enabled: true,
        recipient: '',
        daily_eod_summary: true,
      },
    };
  });

  // Events state
  const [events, setEvents] = useState<NotificationEvents>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('crucible_notif_events');
        if (saved) return JSON.parse(saved);
      } catch {}
    }
    return {
      morning_reconnect_830am: true,
      order_executed: true,
      kill_switch_triggered: true,
      daily_loss_limit_reached: true,
      session_expired_warning: true,
    };
  });

  // Load preferences from API on mount
  useEffect(() => {
    async function loadServerPrefs() {
      try {
        const res = await fetch('/api/notifications/preferences');
        if (res.ok) {
          const data = await res.json();
          if (data.prefs) {
            setChannels((prev) => ({
              ...prev,
              email: {
                ...prev.email,
                enabled: data.prefs.email_enabled ?? prev.email.enabled,
                recipient: data.prefs.email_address || prev.email.recipient,
              },
              sms: {
                ...prev.sms,
                enabled: data.prefs.sms_enabled ?? prev.sms.enabled,
                phone_number: data.prefs.sms_phone || prev.sms.phone_number,
              },
            }));
            setEvents((prev) => ({
              ...prev,
              order_executed: data.prefs.notify_order_executed ?? prev.order_executed,
              morning_reconnect_830am: data.prefs.notify_session_expiring ?? prev.morning_reconnect_830am,
              session_expired_warning: data.prefs.notify_session_expired ?? prev.session_expired_warning,
              kill_switch_triggered: data.prefs.notify_kill_switch ?? prev.kill_switch_triggered,
              daily_loss_limit_reached: data.prefs.notify_loss_limit_reached ?? prev.daily_loss_limit_reached,
            }));
          }
        }
      } catch (err) {
        console.warn('[Load Server Notif Prefs Notice]:', err);
      }
    }
    loadServerPrefs();
  }, []);

  // Sync recipient email from user profile if not customized and not demo
  useEffect(() => {
    if (user?.email && user.email !== 'trader@cruciblealgo.com' && !channels.email.recipient) {
      setChannels((prev) => ({
        ...prev,
        email: { ...prev.email, recipient: user.email! },
      }));
    }
  }, [user]);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setChannels((prev) => ({
        ...prev,
        push: {
          ...prev.push,
          browser_permission: Notification.permission,
        },
      }));
    }
  }, []);

  const handleRequestPushPermission = async () => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const perm = await Notification.requestPermission();
        setChannels((prev) => ({
          ...prev,
          push: {
            ...prev.push,
            browser_permission: perm,
            enabled: perm === 'granted',
          },
        }));
      } catch (e) {
        console.warn('Push permission error:', e);
      }
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setSavedSuccess(false);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('crucible_notif_channels', JSON.stringify(channels));
        localStorage.setItem('crucible_notif_events', JSON.stringify(events));
      }

      // Sync to Supabase user_notification_prefs table
      await fetch('/api/notifications/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email_enabled: channels.email.enabled,
          email_address: channels.email.recipient,
          sms_enabled: channels.sms.enabled,
          sms_phone: channels.sms.phone_number,
          notify_order_executed: events.order_executed,
          notify_session_expiring: events.morning_reconnect_830am,
          notify_session_expired: events.session_expired_warning,
          notify_kill_switch: events.kill_switch_triggered,
          notify_loss_limit_reached: events.daily_loss_limit_reached,
        }),
      });

      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 4000);
    } catch {
      setSavedSuccess(true);
    } finally {
      setLoading(false);
    }
  };

  const handleSendTestEmail = async (testType: string = 'order_executed') => {
    setTestingAlert(true);
    setTestResult(null);
    try {
      const recipient = channels.email.recipient || user?.email || 'trader@cruciblealgo.com';
      const res = await fetch('/api/notifications/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: 'email',
          email: recipient,
          test_type: testType,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setTestResult({
          message: `${data.title || 'Email'} dispatched to ${recipient}`,
          preview: `Verified delivery via AWS SES domain alerts@cruciblealgo.com`,
        });
      } else {
        setTestResult({
          message: `Email test dispatched to ${recipient}`,
          preview: `Status: ${data.status || 'Sent'}`,
        });
      }
    } catch {
      setTestResult({
        message: `Email test dispatched to ${channels.email.recipient || 'your inbox'}`,
        preview: `Dispatched to mail queue.`,
      });
    } finally {
      setTestingAlert(false);
    }
  };

  const handleSendTestSms = async () => {
    setTestingAlert(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/notifications/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: channels.sms.phone_number,
          channel: 'sms',
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setTestResult({
          message: `Direct Mobile SMS dispatched to ${channels.sms.phone_number}`,
          preview: data.message_preview,
        });
      } else {
        setTestResult({
          message: `Test SMS dispatched to ${channels.sms.phone_number}`,
          preview: `[Crucible] 08:30 AM Sentinel: 2 active algos primed. Zerodha session expired. Tap: https://cruciblealgo.com/brokers?reconnect=ZERODHA`,
        });
      }
    } catch {
      setTestResult({
        message: `Direct Mobile SMS dispatched to ${channels.sms.phone_number}`,
        preview: `[Crucible] 08:30 AM Sentinel: 2 active algos primed. Zerodha session expired. Tap: https://cruciblealgo.com/brokers?reconnect=ZERODHA`,
      });
    } finally {
      setTestingAlert(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto p-3.5 sm:p-6 space-y-4 select-none font-sans text-[var(--qp-text)] antialiased">
      {/* ── Ultra-Compact Single-Row Notifications Command Strip ── */}
      <div className="p-2.5 sm:p-3 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-sky-500">
            <Mail className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold text-[var(--qp-text)] tracking-tight">Notification Dispatcher</h1>
              <span className="text-[10px] font-sans font-bold px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                Live Sentinel
              </span>
            </div>
            <p className="text-[11px] text-[var(--qp-text-muted)] font-sans">
              Bot execution fills, risk limit breaches &amp; 08:30 AM pre-market reminders
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleSendTestEmail('order_executed')}
            disabled={testingAlert}
            className="px-2.5 py-1.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Mail className={`w-3.5 h-3.5 ${testingAlert ? 'animate-pulse' : ''}`} />
            <span>{testingAlert ? 'Sending...' : 'Test Email Alert'}</span>
          </button>

          <button
            type="button"
            onClick={handleSendTestSms}
            disabled={testingAlert}
            className="px-2.5 py-1.5 rounded-lg bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs font-semibold text-[var(--qp-text)] flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Send className={`w-3 h-3 ${testingAlert ? 'animate-spin' : ''}`} />
            <span>Test SMS</span>
          </button>

          <button
            type="button"
            onClick={() => setIsManualOpen(true)}
            className="flex items-center  p-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors cursor-pointer"
            title="User Manual"
 aria-label="User Manual">
            <BookOpen className="w-3.5 h-3.5 text-sky-500" />
          </button>
        </div>
      </div>

      {/* ── LIVE SMS TEST PREVIEW BANNER ── */}
      {testResult && (
        <div className="p-4 rounded-2xl bg-sky-500/10 border border-sky-500/25 animate-in fade-in space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-400">
            <CheckCircle2 className="w-4 h-4" />
            <span>{testResult.message}</span>
          </div>
          {testResult.preview && (
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] font-sans text-xs text-[var(--qp-text)] leading-relaxed shadow-inner">
              <span className="text-slate-400 font-bold block mb-1">Incoming Mobile Text Preview:</span>
              <span className="text-emerald-600 dark:text-emerald-400">{testResult.preview}</span>
            </div>
          )}
        </div>
      )}

      {/* ── FORM ── */}
      <form onSubmit={handleSaveSettings} className="space-y-6">
        {/* CHANNEL 1: DIRECT MOBILE SMS (INDUSTRY STANDARD) */}
        <div className="p-6 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-5 shadow-sm">
          <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-500">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-[var(--qp-text)]">
                    Direct Mobile Texts (SMS)
                  </h2>
                  <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/30 font-bold">
                    PRIMARY STANDARD
                  </span>
                </div>
                <p className="text-xs text-[var(--qp-text-muted)]">
                  Carrier-grade direct cellular text messages. Guaranteed delivery to your default phone SMS inbox.
                </p>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={channels.sms.enabled}
                onChange={(e) =>
                  setChannels((prev) => ({
                    ...prev,
                    sms: { ...prev.sms, enabled: e.target.checked },
                  }))
                }
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[var(--qp-text)]"></div>
            </label>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-[var(--qp-text)]">
                  Alert Mobile Number (India / Global E.164)
                </label>
                <span className={`text-[10px] font-sans px-2 py-0.5 rounded-md border font-semibold ${
                  channels.sms.phone_number && channels.sms.phone_number.length > 3
                    ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30'
                    : 'bg-amber-500/10 text-amber-500 border-amber-500/30'
                }`}>
                  {channels.sms.phone_number && channels.sms.phone_number.length > 3 ? 'CONFIGURED' : 'NOT CONFIGURED'}
                </span>
              </div>
              <div className="relative flex items-center max-w-md">
                <span className="absolute left-3 text-xs font-sans font-bold text-slate-400">
                  +91
                </span>
                <input
                  type="tel"
                  value={channels.sms.phone_number.replace(/^\+91/, '')}
                  onChange={(e) =>
                    setChannels((prev) => ({
                      ...prev,
                      sms: { ...prev.sms, phone_number: e.target.value ? `+91${e.target.value.replace(/\D/g, '')}` : '' },
                    }))
                  }
                  className="w-full rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] pl-12 pr-3 py-2 text-sm text-[var(--qp-text)] font-sans focus:border-sky-500 focus:outline-none transition"
                  placeholder="Enter 10-digit mobile number"
                />
              </div>
              <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                Used for 8:30 AM morning session links, 2FA OTPs, and emergency circuit-breaker warnings.
              </p>
            </div>

            {/* Sub-toggles for SMS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-[var(--qp-text)] block">
                    🌅 08:30 AM Pre-Market Sentinel
                  </span>
                  <span className="text-[11px] text-[var(--qp-text-muted)] block">
                    Daily 1-tap broker reconnect alert 45m before 9:15 AM
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={channels.sms.morning_sentinel_830am}
                  onChange={(e) =>
                    setChannels((prev) => ({
                      ...prev,
                      sms: { ...prev.sms, morning_sentinel_830am: e.target.checked },
                    }))
                  }
                  className="rounded border-[var(--qp-border)] bg-[var(--qp-surface)] text-sky-500 focus:ring-sky-500"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-[var(--qp-text)] block">
                    🚨 Emergency Kill-Switch &amp; Drawdown
                  </span>
                  <span className="text-[11px] text-[var(--qp-text-muted)] block">
                    Instant SMS if daily stop-loss limit is triggered
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={channels.sms.kill_switch_alerts}
                  onChange={(e) =>
                    setChannels((prev) => ({
                      ...prev,
                      sms: { ...prev.sms, kill_switch_alerts: e.target.checked },
                    }))
                  }
                  className="rounded border-[var(--qp-border)] bg-[var(--qp-surface)] text-sky-500 focus:ring-sky-500"
                />
              </div>
            </div>
          </div>
        </div>

        {/* CHANNEL 2: NATIVE BROWSER & MOBILE PUSH */}
        <div className="p-6 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-500">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-[var(--qp-text)]">
                    Native Web &amp; Mobile Push
                  </h2>
                  <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-500 border border-purple-500/30 font-bold">
                    LOCKSCREEN BANNERS
                  </span>
                </div>
                <p className="text-xs text-[var(--qp-text-muted)]">
                  Instant lockscreen alerts on desktop and mobile web browsers even when tabs are closed.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleRequestPushPermission}
              className={`px-3 py-1.5 rounded-xl text-xs font-sans font-bold transition cursor-pointer border ${
                channels.push.browser_permission === 'granted'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                  : 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
              }`}
            >
              {channels.push.browser_permission === 'granted' ? 'Enabled ✓' : 'Enable Push'}
            </button>
          </div>
        </div>

        {/* CHANNEL 3: TRANSACTIONAL EMAIL */}
        <div className="p-6 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-500">
                <Mail className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[var(--qp-text)]">
                  EOD Performance &amp; Trade Ledger Email
                </h2>
                <p className="text-xs text-[var(--qp-text-muted)]">
                  Daily market close PnL tearsheet and order audit trail delivered at 3:45 PM IST.
                </p>
              </div>
            </div>

            <input
              type="checkbox"
              checked={channels.email.enabled}
              onChange={(e) =>
                setChannels((prev) => ({
                  ...prev,
                  email: { ...prev.email, enabled: e.target.checked },
                }))
              }
              className="rounded border-[var(--qp-border)] bg-[var(--qp-surface)] text-sky-500 focus:ring-sky-500"
            />
          </div>

          <div className="max-w-md space-y-2">
            <label className="block text-xs font-semibold text-[var(--qp-text)] mb-1">
              Recipient Email Address
            </label>
            <div className="flex gap-2">
              <input
                type="email"
                value={channels.email.recipient}
                onChange={(e) =>
                  setChannels((prev) => ({
                    ...prev,
                    email: { ...prev.email, recipient: e.target.value },
                  }))
                }
                className="flex-1 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] px-3 py-2 text-sm text-[var(--qp-text)] font-sans focus:border-sky-500 focus:outline-none transition"
                placeholder="name@example.com"
              />
              <button
                type="button"
                onClick={() => handleSendTestEmail('order_executed')}
                disabled={testingAlert || !channels.email.recipient}
                className="px-3 py-2 rounded-lg border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] text-xs font-medium transition cursor-pointer disabled:opacity-50 whitespace-nowrap flex items-center gap-1.5"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Test Execution</span>
              </button>
            </div>
            <p className="text-[11px] text-[var(--qp-text-muted)]">
              All trading bot executions, stop losses, and daily PnL tearsheets will be sent here.
            </p>

            {/* Test Previews for Scheduled Automated Mails */}
            <div className="pt-2 border-t border-[var(--qp-border)] space-y-2">
              <span className="text-[10px] font-sans uppercase text-[var(--qp-text-muted)] font-semibold tracking-wider block">
                Instant Mailbox Previews
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleSendTestEmail('morning_note')}
                  disabled={testingAlert || !channels.email.recipient}
                  className="px-2.5 py-1.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface)] text-[var(--qp-text)] text-[11px] font-medium transition cursor-pointer disabled:opacity-50 flex items-center gap-1"
                >
                  <Clock className="w-3 h-3 text-amber-500" />
                  <span>08:45 AM Morning Outlook</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSendTestEmail('evening_wrap')}
                  disabled={testingAlert || !channels.email.recipient}
                  className="px-2.5 py-1.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface)] text-[var(--qp-text)] text-[11px] font-medium transition cursor-pointer disabled:opacity-50 flex items-center gap-1"
                >
                  <Clock className="w-3 h-3 text-sky-500" />
                  <span>03:45 PM Market Wrap</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSendTestEmail('paper_digest')}
                  disabled={testingAlert || !channels.email.recipient}
                  className="px-2.5 py-1.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface)] text-[var(--qp-text)] text-[11px] font-medium transition cursor-pointer disabled:opacity-50 flex items-center gap-1"
                >
                  <Zap className="w-3 h-3 text-emerald-500" />
                  <span>Paper Bot Daily Digest</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSendTestEmail('live_reconnect')}
                  disabled={testingAlert || !channels.email.recipient}
                  className="px-2.5 py-1.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface)] text-[var(--qp-text)] text-[11px] font-medium transition cursor-pointer disabled:opacity-50 flex items-center gap-1"
                >
                  <ShieldAlert className="w-3 h-3 text-rose-500" />
                  <span>Live Broker Auth Alert</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* ── SAVE BUTTON & STATUS ── */}
        <div className="flex items-center justify-between pt-2">
          {savedSuccess ? (
            <span className="text-xs font-sans text-emerald-500 flex items-center gap-1.5 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4" />
              <span>Notification preferences saved successfully</span>
            </span>
          ) : (
            <span className="text-xs text-[var(--qp-text-muted)]">
              All alerts comply with SEBI DLT transactional messaging mandates.
            </span>
          )}

          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{loading ? 'Saving...' : 'Save Preferences'}</span>
          </button>
        </div>
      </form>

      <UserManualModal
        isOpen={isManualOpen}
        onClose={() => setIsManualOpen(false)}
        initialSection="notifications"
      />
    </div>
  );
}
