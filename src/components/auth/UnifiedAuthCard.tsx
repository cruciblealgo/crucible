'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { createClient } from '@/lib/supabase/browser';
import {
  X,
  Lock,
  Mail,
  ArrowRight,
  Loader2,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  Eye,
  EyeOff,
  AlertCircle,
  Info,
} from 'lucide-react';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';
import { getCanonicalOrigin } from '@/lib/canonical-url';
import { safeInternalPath } from '@/lib/auth-navigation';
import { hasAnalyticsConsent } from '@/lib/guest-work-client';
import { prepareSignupConsent } from '@/lib/signup-consent-client';

export type AuthMode = 'signin' | 'signup';
export type AuthMethod = 'EMAIL';

const DEFAULT_AUTH_DESTINATION = '/dashboard';


type AuthFunnelEventName =
  | 'signup_cta_clicked'
  | 'auth_method_selected'
  | 'signup_attempted'
  | 'signup_response_received'
  | 'email_verification_required';

const JOURNEY_STORAGE_KEY = 'crucible_auth_journey_id';
const CONSENT_TIMESTAMP_KEY = 'crucible_signup_consent_timestamp';
const AUTH_DRAFT_EMAIL_KEY = 'crucible_auth_draft_email';
const AUTH_DRAFT_MODE_KEY = 'crucible_auth_draft_mode';

function readSessionValue(key: string): string | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeSessionValue(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined') window.sessionStorage.setItem(key, value);
  } catch {}
}

function removeSessionValue(key: string): void {
  try {
    if (typeof window !== 'undefined') window.sessionStorage.removeItem(key);
  } catch {}
}

function createAnonymousId(): string {
  try {
    return window.crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }
}

function readStoredValue(key: string): string | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStoredValue(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Authentication remains available when browser storage is blocked.
  }
}

function getJourneyId(): string {
  const stored = readStoredValue(JOURNEY_STORAGE_KEY);
  if (stored) return stored;

  const journeyId = createAnonymousId();
  writeStoredValue(JOURNEY_STORAGE_KEY, journeyId);
  return journeyId;
}

// Funnel payloads contain only anonymous IDs and coarse, non-sensitive properties.
const FUNNEL_REASONS = new Set([
  'direct',
  'session_expired',
  'broker_connect',
  'auth_required',
  'save_strategy',
  'checkout',
]);

function safeFunnelReason(reason: string | null | undefined): string {
  return reason && FUNNEL_REASONS.has(reason) ? reason : 'direct';
}

function trackAuthFunnel(
  eventName: AuthFunnelEventName,
  properties: Record<string, string | number | boolean | null> = {},
): void {
  if (typeof window === 'undefined' || !hasAnalyticsConsent()) return;

  try {
    void fetch('/api/funnel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-analytics-consent': 'all' },
      credentials: 'same-origin',
      keepalive: true,
      body: JSON.stringify({
        id: createAnonymousId(),
        eventName,
        journeyId: getJourneyId(),
        properties: {
          ...properties,
          hostname: window.location.hostname,
          source: 'unified_auth_card',
        },
      }),
    }).catch(() => {});
  } catch {
    // Analytics must never interrupt authentication.
  }
}

function recordLocalSignupConsent(timestamp = new Date().toISOString()): string {
  writeStoredValue(CONSENT_TIMESTAMP_KEY, timestamp);
  return timestamp;
}

export interface UnifiedAuthCardProps {
  initialMode?: AuthMode;
  initialMethod?: string;
  isModal?: boolean;
  onClose?: () => void;
  onSuccess?: () => void;
  onModeChange?: (mode: AuthMode) => void;
  title?: string;
  subtitle?: string;
  badge?: string;
  redirectTo?: string;
  reason?: string;
}

export function UnifiedAuthCard({
  initialMode = 'signup',
  isModal = false,
  onClose,
  onSuccess,
  onModeChange,
  title,
  subtitle,
  badge,
  redirectTo,
  reason: reasonProp,
}: UnifiedAuthCardProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const queryNext = searchParams?.get('next');
  const queryReason = searchParams?.get('reason') || reasonProp;
  const initialError = searchParams?.get('error');
  const initialMessage = searchParams?.get('message');
  const queryModeParam = searchParams?.get('mode');
  const queryMode: AuthMode | null =
    queryModeParam === 'signin' || queryModeParam === 'signup' ? queryModeParam : null;
  const isIntentionalOnboarding = Boolean(
    queryNext && /\/(builder|pricing|onboarding|checkout)(?:[/?#]|$)/.test(queryNext),
  );

  // Resolve only internal, single-leading-slash destinations and preserve their full query string.
  const [storedReturn] = useState(() => readStoredValue('crucible_auth_return_url'));
  const [pendingPrompt] = useState(() => readStoredValue('crucible_pending_strategy_prompt'));
  const explicitRedirect = redirectTo ?? queryNext;
  const targetRedirect =
    explicitRedirect ??
    storedReturn ??
    (pendingPrompt
      ? `/builder?prompt=${encodeURIComponent(pendingPrompt)}&autogenerate=true`
      : undefined);
  const effectiveNextUrl = safeInternalPath(targetRedirect, DEFAULT_AUTH_DESTINATION);
  const resolvedInitialMode = queryMode || (isIntentionalOnboarding ? 'signup' : initialMode);
  const storedDraftMode = readSessionValue(AUTH_DRAFT_MODE_KEY);
  const initialDraftMode: AuthMode =
    queryMode ||
    (storedDraftMode === 'signin' || storedDraftMode === 'signup' ? storedDraftMode : resolvedInitialMode);

  // State
  const [mode, setMode] = useState<AuthMode>(initialDraftMode);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError ? decodeURIComponent(initialError) : null);
  const [successMsg, setSuccessMsg] = useState<string | null>(initialMessage ? decodeURIComponent(initialMessage) : null);

  // Email form state (restore non-secret email draft across accidental back navigation)
  const [email, setEmail] = useState(() => readSessionValue(AUTH_DRAFT_EMAIL_KEY) || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [confirmAge, setConfirmAge] = useState(false);
  const [verificationPending, setVerificationPending] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');
  const [resendingCode, setResendingCode] = useState(false);
  const hasTrackedView = useRef(false);
  const onModeChangeRef = useRef(onModeChange);
  onModeChangeRef.current = onModeChange;

  useEffect(() => {
    if (email) {
      writeSessionValue(AUTH_DRAFT_EMAIL_KEY, email);
    } else {
      removeSessionValue(AUTH_DRAFT_EMAIL_KEY);
    }
  }, [email]);

  const changeMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    writeSessionValue(AUTH_DRAFT_MODE_KEY, nextMode);
    setErrorMsg(null);
    onModeChangeRef.current?.(nextMode);
  };

  const completeAuth = () => {
    removeSessionValue(AUTH_DRAFT_EMAIL_KEY);
    removeSessionValue(AUTH_DRAFT_MODE_KEY);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('crucible-auth-success'));
    }
    if (onSuccess) {
      onSuccess();
    } else {
      router.push(effectiveNextUrl);
      router.refresh();
    }
  };

  // Synchronize initialMode if prop or query changes
  useEffect(() => {
    const savedMode = readSessionValue(AUTH_DRAFT_MODE_KEY);
    if (!queryMode && (savedMode === 'signin' || savedMode === 'signup')) {
      return;
    }
    const nextMode = queryMode || (isIntentionalOnboarding ? 'signup' : initialMode);
    setMode(nextMode);
    onModeChangeRef.current?.(nextMode);
  }, [initialMode, queryMode, isIntentionalOnboarding]);

  useEffect(() => {
    if (hasTrackedView.current) return;
    hasTrackedView.current = true;
    trackAuthFunnel('signup_cta_clicked', {
      placement: isModal ? 'auth_modal' : 'auth_page',
      initial_mode: resolvedInitialMode,
      reason: safeFunnelReason(queryReason),
    });
  }, [isModal, queryReason, resolvedInitialMode]);

  const supabase = createClient();

  // 1. Google 1-Tap OAuth
  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    const isSignUp = mode === 'signup';

    trackAuthFunnel('auth_method_selected', { provider: 'google', mode });
    if (isSignUp) {
      trackAuthFunnel('signup_attempted', { provider: 'google' });
    }
    const consentTimestamp = isSignUp ? recordLocalSignupConsent() : null;
    if (isSignUp) void prepareSignupConsent(consentTimestamp!);

    try {
      setLoading(true);
      writeStoredValue('crucible_auth_return_url', effectiveNextUrl);
      const refCode =
        readStoredValue('crucible_referral_code') || readStoredValue('crucible_ref');
      if (refCode && typeof document !== 'undefined') {
        document.cookie = `crucible_referral_code=${encodeURIComponent(refCode)}; path=/; max-age=7776000; SameSite=Lax`;
      }
      if (typeof document !== 'undefined') {
        document.cookie = `crucible_auth_redirect=${encodeURIComponent(effectiveNextUrl)}; path=/; max-age=3600; SameSite=Lax`;
      }

      const origin = getCanonicalOrigin();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${origin}/api/auth/callback?next=${encodeURIComponent(effectiveNextUrl)}`,
          queryParams: consentTimestamp
            ? {
                age_confirmed_18_plus: 'true',
                dpdp_consent_timestamp: consentTimestamp,
              }
            : undefined,
        },
      });

      if (isSignUp) {
        trackAuthFunnel('signup_response_received', {
          provider: 'google',
          ok: !error,
          ...(error ? { error_category: 'oauth_start_failed' } : { status: 'oauth_redirect_started' }),
        });
      }
      if (error) throw error;
    } catch (err: any) {
      setErrorMsg(err.message || 'Google authorization failed');
      setLoading(false);
    }
  };

  // 2. Email / Password Submission (Sign In or Sign Up)
  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const isSignUp = mode === 'signup';
    const cleanEmail = email.trim().toLowerCase();
    const isGoogleMail = cleanEmail.endsWith('@gmail.com') || cleanEmail.endsWith('@googlemail.com');

    // Allow all valid email domains including Gmail seamlessly.
    // Google 1-Tap OAuth is highlighted above for 1-click convenience, but never blocks email signups.

    if (isSignUp) {
      if (password.length < 8) {
        setErrorMsg('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
    }

    let hasTrackedSignupResponse = false;
    trackAuthFunnel('auth_method_selected', { provider: 'email', mode });
    if (isSignUp) {
      trackAuthFunnel('signup_attempted', { provider: 'email' });
    }
    setLoading(true);

    try {
      if (isSignUp) {
        const origin = getCanonicalOrigin();
        const refCode =
          readStoredValue('crucible_referral_code') || readStoredValue('crucible_ref');
        const consentTimestamp = recordLocalSignupConsent();
        void prepareSignupConsent(consentTimestamp);

        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo: `${origin}/api/auth/callback?next=${encodeURIComponent(effectiveNextUrl)}`,
            data: {
              age_confirmed_18_plus: true,
              dpdp_consent_timestamp: consentTimestamp,
              ...(refCode ? { referral_code: refCode } : {}),
            },
          },
        });

        if (error) {
          hasTrackedSignupResponse = true;
          trackAuthFunnel('signup_response_received', {
            provider: 'email',
            ok: false,
            error_category: /already registered|already exists/i.test(error.message)
              ? 'account_exists'
              : 'signup_rejected',
          });
          if (error.message.includes('User already registered') || error.message.includes('already exists')) {
            throw new Error('An account already exists with this email. Switch to "Sign In" below to log in.');
          }
          throw error;
        }

        hasTrackedSignupResponse = true;
        trackAuthFunnel('signup_response_received', { provider: 'email', ok: true });

        // If email confirmation is required or unconfirmed
        if (!data.session || !data.user?.email_confirmed_at) {
          trackAuthFunnel('email_verification_required', { provider: 'email' });
          setVerificationCode('');
          setVerificationPending(true);
          setSuccessMsg(`We sent a 6-digit verification code to ${cleanEmail}. Enter it below to confirm your account.`);
        } else {
          completeAuth();
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

        if (error) {
          if (error.message.includes('Invalid login credentials')) {
            if (isGoogleMail) {
              throw new Error('Invalid credentials. If you originally signed up with Google, click "Continue with Google" above.');
            }
            throw new Error('Account not found with this password. If you are new to Crucible, click "Create Account" above to get started in 10 seconds.');
          } else if (/Email not confirmed|not confirmed|UserNotConfirmedException/i.test(error.message)) {
            setVerificationCode('');
            setVerificationPending(true);
            setErrorMsg(null);
            setSuccessMsg(`Your email is not verified yet. Enter the 6-digit code sent to ${cleanEmail} or resend a new code.`);
            return;
          }
          throw error;
        }

        if (data.session) {
          completeAuth();
        }
      }
    } catch (err: any) {
      if (isSignUp && !hasTrackedSignupResponse) {
        trackAuthFunnel('signup_response_received', {
          provider: 'email',
          ok: false,
          error_category: 'client_exception',
        });
      }
      setErrorMsg(err.message || 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = verificationCode.trim();
    if (!cleanEmail || !cleanCode) {
      setErrorMsg('Please enter the 6-digit verification code from your email.');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanCode,
        type: 'signup',
      });
      if (error) {
        throw new Error(error.message || 'Invalid or expired verification code.');
      }

      if (password) {
        const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (!signInError && signInData?.session) {
          completeAuth();
          return;
        }
      }

      setVerificationPending(false);
      setVerificationCode('');
      changeMode('signin');
      setSuccessMsg('Email verified. Sign in with your password to continue.');
    } catch (err: any) {
      setErrorMsg(err.message || 'Verification failed. Please check the code and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return;
    setErrorMsg(null);
    setResendingCode(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: cleanEmail,
      });
      if (error) throw error;
      setSuccessMsg(`A new 6-digit verification code was sent to ${cleanEmail}.`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not resend verification code.');
    } finally {
      setResendingCode(false);
    }
  };

  const isGoingToBuilder = Boolean(effectiveNextUrl && effectiveNextUrl.includes('/builder'));
  const isGoingToPricing = Boolean(effectiveNextUrl && effectiveNextUrl.includes('/pricing'));

  let contextTitle = title;
  let contextSubtitle = subtitle;
  let contextBadge = badge;

  if (!contextTitle) {
    if (isGoingToBuilder) {
      contextTitle = mode === 'signup' ? 'Start Building Strategies' : 'Welcome Back to Crucible';
      contextSubtitle = mode === 'signup'
        ? 'Create your free account in 10 seconds to generate, backtest, and save custom quantitative algorithms.'
        : 'Sign in to access your saved algorithms and live execution monitors.';
      contextBadge = contextBadge || 'QUANT STUDIO ACCESS';
    } else if (isGoingToPricing) {
      contextTitle = mode === 'signup' ? 'Unlock Institutional Quant Power' : 'Sign In to Upgrade';
      contextSubtitle = 'Access high-speed multi-broker execution across US and Indian markets.';
      contextBadge = contextBadge || 'PRO TRADING SUITE';
    } else {
      contextTitle = mode === 'signup' ? 'Create Free Account' : 'Sign In to Crucible';
      contextSubtitle = mode === 'signup'
        ? 'Access quantitative algorithmic infrastructure, live broker routing & exchange feeds'
        : 'Direct algorithmic execution terminal & personal security vault';
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className={`w-full font-sans select-none ${
        isModal ? 'relative bg-transparent' : 'max-w-[380px] mx-auto relative z-10'
      }`}
    >
      {/* Modal Close Button */}
      {isModal && onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-0 right-0 min-w-[44px] min-h-[44px] p-2 rounded-xl text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer z-20 flex items-center justify-center touch-manipulation"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      {/* Minimal Header (single headline, no duplicate logo on /login) */}
      <div className="text-center space-y-1.5 mb-6">
        {isModal && (
          <div className="flex justify-center mb-3">
            <CrucibleLogo href="/" size="md" />
          </div>
        )}
        <AnimatePresence mode="wait">
          <motion.div
            key={mode}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
          >
            <h2
              id="crucible-auth-modal-title"
              className="text-2xl sm:text-[26px] font-semibold text-[var(--qp-text)] tracking-[-0.025em]"
            >
              {title || (mode === 'signup' ? 'Create your account' : 'Welcome back')}
            </h2>
            <p className="text-xs sm:text-[13px] text-[var(--qp-text-muted)] mt-1">
              {subtitle ||
                (mode === 'signup'
                  ? 'Start building, backtesting, and automating in seconds.'
                  : 'Sign in to your Crucible workspace.')}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Contextual Alerts */}
      {queryReason === 'session_expired' && (
        <div className="mb-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
          <span>Your session expired. Sign in to continue.</span>
        </div>
      )}

      {queryReason === 'broker_connect' && (
        <div className="mb-4 p-3 rounded-xl bg-orange-500/10 border border-orange-500/25 text-orange-300 text-xs flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-orange-400" />
          <span>Sign in to connect your brokerage account.</span>
        </div>
      )}

      {queryReason === 'auth_required' && !errorMsg && (
        <div className="mb-4 p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] text-xs flex items-start gap-2">
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[var(--qp-text-dim)]" />
          <span>Sign in to access your deployed bots and live portfolio.</span>
        </div>
      )}

      {errorMsg && (
        <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-400 text-xs flex flex-col gap-2">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-snug">{errorMsg}</span>
          </div>
          {mode === 'signin' && (
            <button
              type="button"
              onClick={() => {
                changeMode('signup');
                if (password) setConfirmPassword(password);
              }}
              className="self-start text-xs font-semibold text-white underline underline-offset-2 cursor-pointer"
            >
              Create a new account instead
            </button>
          )}
          {mode === 'signup' && (errorMsg.includes('already exists') || errorMsg.includes('already registered')) && (
            <button
              type="button"
              onClick={() => changeMode('signin')}
              className="self-start text-xs font-semibold text-white underline underline-offset-2 cursor-pointer"
            >
              Sign in instead
            </button>
          )}
        </div>
      )}

      {successMsg && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-xs flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="leading-snug">{successMsg}</span>
        </div>
      )}

      {verificationPending ? (
        <form onSubmit={handleVerifyCode} className="space-y-3.5">
          <div>
            <label htmlFor="crucible-auth-code" className="block text-xs text-[var(--qp-text-muted)] mb-1.5">
              Verification code for <span className="font-semibold text-[var(--qp-text)]">{email.trim().toLowerCase()}</span>
            </label>
            <input
              id="crucible-auth-code"
              name="verificationCode"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              required
              autoFocus
              value={verificationCode}
              onChange={(e) => setVerificationCode(e.target.value)}
              placeholder="Enter 6-digit code"
              className="w-full min-h-[46px] rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] px-4 py-2.5 text-center tracking-[0.25em] text-[16px] sm:text-base font-semibold text-[var(--qp-text)] placeholder:tracking-normal placeholder:font-normal placeholder:text-[var(--qp-text-dim)] focus:border-[var(--qp-text)]/40 focus:outline-none transition"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#ff6a00] hover:bg-[#e85d00] text-white font-semibold min-h-[46px] py-2.5 px-5 text-sm transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <span>{password ? 'Verify & Sign In' : 'Verify email'}</span>
            )}
          </button>

          <div className="flex items-center justify-between pt-1 text-xs text-[var(--qp-text-muted)]">
            <button
              type="button"
              onClick={handleResendCode}
              disabled={resendingCode}
              className="font-medium text-[var(--qp-text)] hover:underline cursor-pointer disabled:opacity-50"
            >
              {resendingCode ? 'Sending...' : 'Resend code'}
            </button>
            <button
              type="button"
              onClick={() => {
                setVerificationPending(false);
                setErrorMsg(null);
                setSuccessMsg(null);
                changeMode('signin');
              }}
              className="hover:text-[var(--qp-text)] cursor-pointer"
            >
              Back to sign in
            </button>
          </div>
        </form>
      ) : (
        <>
          {/* High-Contrast Primary Google CTA (ChatGPT / Claude Pill Style) */}
          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading}
            className="flex w-full items-center justify-center gap-2.5 rounded-full bg-white hover:bg-zinc-100 text-[#08080A] min-h-[46px] py-2.5 px-5 text-sm font-semibold transition-all duration-150 disabled:opacity-50 cursor-pointer active:scale-[0.98] shadow-sm"
          >
            <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          {/* Quiet Divider */}
          <div className="relative my-5 text-center">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[var(--qp-border)]" />
            </div>
            <span className="relative bg-[var(--qp-bg)] px-3 text-xs text-[var(--qp-text-dim)]">
              or
            </span>
          </div>

          {/* Clean Email & Password Form */}
          <form onSubmit={handleEmailSubmit} className="space-y-3">
            <div>
              <label htmlFor="crucible-auth-email" className="sr-only">
                Email address
              </label>
              <input
                id="crucible-auth-email"
                name="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                aria-label="Email address"
                data-ph-mask
                data-private
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className="w-full min-h-[46px] rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] px-4 py-2.5 text-[16px] sm:text-sm text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)] focus:border-[var(--qp-text)]/40 focus:outline-none transition"
              />
            </div>

            <div className="relative flex items-center">
              <label htmlFor="crucible-auth-password" className="sr-only">
                Password
              </label>
              <input
                id="crucible-auth-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                aria-label="Password"
                data-ph-mask
                data-private
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full min-h-[46px] rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] pl-4 pr-11 py-2.5 text-[16px] sm:text-sm text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)] focus:border-[var(--qp-text)]/40 focus:outline-none transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-2 p-2 rounded-lg text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                aria-controls="crucible-auth-password"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {mode === 'signin' && (
              <div className="flex justify-end">
                <Link
                  href="/forgot-password"
                  className="text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors"
                >
                  Forgot password?
                </Link>
              </div>
            )}

            {/* Confirm Password & Age Check on Sign Up */}
            <AnimatePresence initial={false}>
              {mode === 'signup' && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-3 overflow-hidden"
                >
                  <div>
                    <label htmlFor="crucible-auth-confirm-password" className="sr-only">
                      Confirm password
                    </label>
                    <input
                      id="crucible-auth-confirm-password"
                      name="confirmPassword"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      aria-label="Confirm password"
                      data-ph-mask
                      data-private
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirm password"
                      className="w-full min-h-[46px] rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] px-4 py-2.5 text-[16px] sm:text-sm text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)] focus:border-[var(--qp-text)]/40 focus:outline-none transition"
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#ff6a00] hover:bg-[#e85d00] text-white font-semibold min-h-[46px] py-2.5 px-5 text-sm transition-all active:scale-[0.98] cursor-pointer mt-2 disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <span>{mode === 'signup' ? 'Create account' : 'Continue'}</span>
              )}
            </button>

            {mode === 'signup' && (
              <p className="text-center text-[11px] text-[var(--qp-text-dim)] leading-relaxed pt-1">
                By continuing, you confirm you are 18+ and agree to our{' '}
                <Link
                  href="/terms"
                  target="_blank"
                  className="text-[var(--qp-text-muted)] underline underline-offset-2 hover:text-[var(--qp-text)]"
                >
                  Terms
                </Link>{' '}
                and{' '}
                <Link
                  href="/privacy"
                  target="_blank"
                  className="text-[var(--qp-text-muted)] underline underline-offset-2 hover:text-[var(--qp-text)]"
                >
                  Privacy Policy
                </Link>
                .
              </p>
            )}
          </form>

          {/* Single Clean Mode Switcher */}
          <div className="mt-5 text-center text-xs text-[var(--qp-text-muted)]">
            {mode === 'signup' ? (
              <span>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => changeMode('signin')}
                  className="font-semibold text-[var(--qp-text)] hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </span>
            ) : (
              <span>
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  onClick={() => changeMode('signup')}
                  className="font-semibold text-[var(--qp-text)] hover:underline cursor-pointer"
                >
                  Sign up
                </button>
              </span>
            )}
          </div>
        </>
      )}
    </motion.div>
  );
}

export default UnifiedAuthCard;
