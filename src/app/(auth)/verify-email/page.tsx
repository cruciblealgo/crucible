'use client';

export const dynamic = 'force-dynamic';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/browser';
import { MailCheck, RefreshCw, ArrowLeft, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { getCanonicalOrigin } from '@/lib/canonical-url';

function VerifyEmailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const email = searchParams.get('email') || 'your email';

  const [code, setCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendStatus, setResendStatus] = useState<{ success: boolean; message: string } | null>(null);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || email === 'your email' || !code.trim()) return;
    setVerifying(true);
    setResendStatus(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.verifyOtp({
        email,
        token: code.trim(),
        type: 'signup',
      });
      if (error) throw error;
      setResendStatus({
        success: true,
        message: 'Email verified! Redirecting to Sign In...',
      });
      setTimeout(() => router.push('/login?message=' + encodeURIComponent('Email verified. Sign in to continue.')), 900);
    } catch (err: any) {
      setResendStatus({
        success: false,
        message: err.message || 'Invalid or expired verification code.',
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    if (!email || email === 'your email') return;
    setResending(true);
    setResendStatus(null);
    try {
      const supabase = createClient();
      const origin = getCanonicalOrigin();
      const emailRedirectTo = `${origin}/api/auth/callback?next=/dashboard`;

      const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo },
      });

      if (error) throw error;

      setResendStatus({
        success: true,
        message: 'Verification code re-sent. Please check your inbox and spam folder.',
      });
    } catch (err: any) {
      setResendStatus({
        success: false,
        message: err.message || 'Failed to resend verification email.',
      });
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--qp-bg)] flex items-center justify-center p-4 relative overflow-hidden font-sans select-none">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[350px] h-[350px] bg-orange-500/4 rounded-full blur-[80px] pointer-events-none" />

      <div className="w-full max-w-md bg-[var(--qp-bg)]/90 backdrop-blur-xl border border-[var(--qp-border)] rounded-2xl p-8 shadow-2xl relative z-10 space-y-6 text-center">
        {/* Icon */}
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-orange-500/10 border border-orange-500/25 text-orange-400 mx-auto">
          <MailCheck className="w-8 h-8" />
        </div>

        {/* Title & Info */}
        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-white tracking-tight font-sans">Verify Your Email</h1>
          <p className="text-xs text-slate-300 font-sans leading-relaxed">
            We sent a 6-digit verification code to <span className="text-orange-400 font-bold">{email}</span>.
          </p>
          <p className="text-[11px] text-slate-400 font-sans">
            Enter the code below to activate your account and sign in to Crucible.
          </p>
        </div>

        <form onSubmit={handleVerify} className="space-y-3">
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Enter 6-digit code"
            className="w-full py-2.5 px-4 rounded-xl bg-[var(--qp-surface)] border border-slate-700 text-center tracking-[0.25em] text-sm font-semibold text-white placeholder:tracking-normal placeholder:font-normal placeholder:text-slate-500 focus:border-orange-500/60 focus:outline-none"
          />
          <button
            type="submit"
            disabled={verifying}
            className="w-full py-2.5 rounded-xl bg-[#ff6a00] hover:bg-[#e85d00] text-white font-semibold text-xs font-sans transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {verifying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
            {verifying ? 'Verifying...' : 'Verify Email'}
          </button>
        </form>

        {/* Status Alert */}
        {resendStatus && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-center gap-2.5 font-sans text-left ${
              resendStatus.success
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
            }`}
          >
            {resendStatus.success ? (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
            )}
            <span>{resendStatus.message}</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="space-y-3 pt-2">
          <button
            type="button"
            onClick={handleResend}
            disabled={resending}
            className="w-full py-2.5 rounded-xl bg-[var(--qp-surface)] border border-slate-700 hover:border-orange-500/40 text-white hover:text-orange-400 font-semibold text-xs font-sans transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
            {resending ? 'Resending Code...' : 'Resend Verification Code'}
          </button>

          <Link
            href="/login"
            className="w-full py-2.5 rounded-xl bg-transparent border border-slate-800 text-slate-400 hover:text-white text-xs font-sans transition-all flex items-center justify-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--qp-bg)] flex items-center justify-center text-slate-400 font-sans text-xs">
          Loading...
        </div>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
