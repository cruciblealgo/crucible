'use client';

import React, { useState } from 'react';
import { Mail, Send } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';

export function DailyDigestBriefingCard() {
  const [digestWindow, setDigestWindow] = useState<'morning' | 'evening'>('morning');
  const [testEmailSending, setTestEmailSending] = useState(false);
  const [testEmailSent, setTestEmailSent] = useState(false);
  const [testEmailError, setTestEmailError] = useState<string | null>(null);

  const handleSendTestBriefing = async () => {
    triggerHaptic('heavy');
    setTestEmailSending(true);
    setTestEmailSent(false);
    setTestEmailError(null);
    try {
      const res = await fetch('/api/portfolio/guardian-briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: digestWindow }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          res.status === 401
            ? 'Sign in required to dispatch a test briefing.'
            : res.status === 403
              ? 'Superadmin access required for test briefing dispatch.'
              : data.error || `Dispatch failed (${res.status})`;
        setTestEmailError(msg);
        return;
      }
      setTestEmailSent(true);
      setTimeout(() => setTestEmailSent(false), 5000);
    } catch (err: any) {
      setTestEmailError(err?.message || 'Network error while dispatching briefing.');
    } finally {
      setTestEmailSending(false);
    }
  };

  return (
    <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h3 className="text-sm font-bold text-[var(--qp-text)]">Daily Digest Briefing</h3>
          </div>
          <p className="text-xs text-[var(--qp-text-muted)]">
            Automated pre-market macro sensitivity (08:15 IST) and post-market Brinson attribution (16:00 IST).
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <div className="grid grid-cols-2 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] p-0.5 min-w-[210px]">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setDigestWindow('morning');
              }}
              className={`px-2.5 py-1.5 rounded-[10px] text-xs font-sans transition-all cursor-pointer active:scale-[0.97] text-center ${
                digestWindow === 'morning'
                  ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold border border-[var(--qp-border)] shadow-xs'
                  : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
              }`}
            >
              08:15 Pre-Market
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setDigestWindow('evening');
              }}
              className={`px-2.5 py-1.5 rounded-[10px] text-xs font-sans transition-all cursor-pointer active:scale-[0.97] text-center ${
                digestWindow === 'evening'
                  ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold border border-[var(--qp-border)] shadow-xs'
                  : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
              }`}
            >
              16:00 EOD
            </button>
          </div>

          <button
            type="button"
            onClick={handleSendTestBriefing}
            disabled={testEmailSending}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:border-[var(--qp-border-hover)] text-[var(--qp-text)] text-xs font-semibold transition-all active:scale-[0.97] cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>
              {testEmailSending ? 'Sending...' : testEmailSent ? 'Briefing Sent' : 'Send Test'}
            </span>
          </button>
        </div>
      </div>

      {testEmailError && (
        <div className="px-3.5 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-500 flex items-center justify-between gap-2">
          <span>{testEmailError}</span>
          <button
            type="button"
            onClick={() => setTestEmailError(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
