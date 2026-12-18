'use client';

export const dynamic = 'force-dynamic';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/browser';
import { KeyRound, Mail, AlertCircle, ArrowRight, ArrowLeft, Loader2, CheckCircle2 } from 'lucide-react';
import { getCanonicalOrigin } from '@/lib/canonical-url';

function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const supabase = createClient();
      const origin = getCanonicalOrigin();
      const redirectTo = `${origin}/api/auth/callback?type=recovery&next=/reset-password`;

      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo,
      });

      if (resetErr) throw resetErr;

      setSubmitted(true);
    } catch (err: any) {
      setError(err.message || 'Failed to send password reset link. Please verify your email.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--qp-bg)] flex items-center justify-center p-4 relative overflow-hidden font-sans select-none">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[350px] h-[350px] bg-orange-500/4 rounded-full blur-[80px] pointer-events-none" />

      <div className="w-full max-w-md bg-[var(--qp-bg)]/90 backdrop-blur-xl border border-[var(--qp-border)] rounded-2xl p-8 shadow-2xl relative z-10 space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-orange-500/10 border border-orange-500/25 text-orange-400 mb-1">
            <KeyRound className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight font-sans">Reset Password</h1>
          <p className="text-xs text-slate-400 font-sans">
            Enter your email to receive a secure password recovery link.
          </p>
        </div>

        {/* Success Confirmation State */}
        {submitted ? (
          <div className="space-y-4 text-center">
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs flex flex-col items-center gap-2 font-sans">
              <CheckCircle2 className="w-6 h-6 text-emerald-400" />
              <p className="font-bold font-sans">Recovery Link Dispatched</p>
              <p className="text-slate-300 text-[11px] leading-relaxed font-sans">
                If an account exists for <span className="text-white font-bold" data-private data-ph-mask>{email}</span>, a secure password reset link has been dispatched. The link expires in 1 hour.
              </p>
            </div>

            <Link
              href="/login"
              className="w-full py-2.5 rounded-xl bg-[var(--qp-surface)] border border-slate-700 hover:border-orange-500/40 text-white hover:text-orange-400 font-semibold text-xs font-sans transition-all flex items-center justify-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
            </Link>
          </div>
        ) : (
          <>
            {/* Error Alert */}
            {error && (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-start gap-2.5 font-sans">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Request Form */}
            <form onSubmit={handleResetRequest} className="space-y-4">
              <div className="space-y-1">
                <label className="text-[11px] font-sans font-medium uppercase text-slate-400 tracking-wide block">
                  Registered Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    autoComplete="email"
                    data-private
                    data-ph-mask
                    placeholder="trader@cruciblealgo.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full bg-[var(--qp-bg)] border border-slate-700/80 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-orange-500/50 focus:ring-1 focus:ring-orange-500/20 transition-all font-sans"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs font-sans transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 mt-2"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Sending Recovery Link...
                  </>
                ) : (
                  <>
                    Send Recovery Link <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            {/* Back to Login */}
            <div className="pt-2 border-t border-slate-800/80 text-center">
              <Link
                href="/login"
                className="text-xs text-slate-400 hover:text-white font-sans inline-flex items-center gap-1.5 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--qp-bg)] flex items-center justify-center text-slate-400 font-sans text-xs">
          Loading...
        </div>
      }
    >
      <ForgotPasswordForm />
    </Suspense>
  );
}
