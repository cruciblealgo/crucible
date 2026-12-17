'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';

export function McpOAuthConsentClient() {
  const searchParams = useSearchParams();
  const { user, isLoading: authLoading } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clientId = searchParams.get('client_id') || '';
  const redirectUri = searchParams.get('redirect_uri') || '';
  const state = searchParams.get('state') || '';
  const codeChallenge = searchParams.get('code_challenge') || '';
  const codeChallengeMethod = searchParams.get('code_challenge_method') || '';
  const scope = searchParams.get('scope') || 'mcp:tools';

  const currentAuthorizeUrl = useMemo(() => {
    const qs = searchParams.toString();
    return qs ? `/mcp/authorize?${qs}` : '/mcp/authorize';
  }, [searchParams]);

  const redirectHost = useMemo(() => {
    try {
      return new URL(redirectUri).hostname;
    } catch {
      return redirectUri || 'External AI Client';
    }
  }, [redirectUri]);

  const handleAuthorize = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/mcp/oauth/authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId,
          redirectUri,
          state,
          codeChallenge: codeChallenge || null,
          codeChallengeMethod: codeChallengeMethod || null,
          scope,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.redirectUrl) {
        setError(data?.error || 'Unable to authorize MCP client.');
        setSubmitting(false);
        return;
      }
      window.location.href = data.redirectUrl;
    } catch {
      setError('Network error while authorizing MCP client.');
      setSubmitting(false);
    }
  };

  const handleDeny = () => {
    if (!redirectUri) return;
    try {
      const target = new URL(redirectUri);
      target.searchParams.set('error', 'access_denied');
      if (state) target.searchParams.set('state', state);
      window.location.href = target.toString();
    } catch {
      window.location.href = '/mcp';
    }
  };

  return (
    <div className="min-h-screen bg-[#08080A] text-white flex items-center justify-center px-4 py-10 font-sans">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111114] p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <CrucibleLogo href="/" size="sm" tone="dark" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            OAuth 2.1
          </span>
        </div>

        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold tracking-tight text-white">
            Authorize AI Assistant
          </h1>
          <p className="text-xs leading-5 text-[#A1A1AA]">
            <span className="font-medium text-white">{redirectHost}</span> is requesting access to
            your Crucible MCP tools.
          </p>
        </div>

        {!clientId || !redirectUri ? (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            Missing required OAuth parameters (<code className="font-mono">client_id</code> or{' '}
            <code className="font-mono">redirect_uri</code>).
          </div>
        ) : (
          <>
            <div className="rounded-xl border border-white/10 bg-[#08080A] p-4 space-y-2.5 text-xs">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#8E8E96]">
                Permissions granted
              </div>
              <ul className="space-y-2 text-[#D4D4D8]">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 mt-0.5 shrink-0" />
                  <span>Read live India (NSE) &amp; US market snapshots</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 mt-0.5 shrink-0" />
                  <span>View read-only portfolio balances and holdings</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 mt-0.5 shrink-0" />
                  <span>Run daily cash-equity backtests &amp; read-only rebalance previews</span>
                </li>
              </ul>
              <p className="border-t border-white/10 pt-2.5 text-[11px] text-[#8E8E96]">
                AI assistants can never execute live broker orders directly — live execution always requires 2FA inside Crucible.
              </p>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                {error}
              </div>
            )}

            {authLoading ? (
              <div className="flex items-center justify-center gap-2 py-3 text-xs text-[#A1A1AA]">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Checking Crucible session...</span>
              </div>
            ) : !user ? (
              <Link
                href={`/login?redirect=${encodeURIComponent(currentAuthorizeUrl)}`}
                className="flex w-full items-center justify-center rounded-lg bg-white px-4 py-2.5 text-xs font-semibold text-[#08080A] transition hover:bg-[#E4E4E7]"
              >
                Sign in to Crucible to Authorize
              </Link>
            ) : (
              <div className="space-y-2.5">
                <div className="text-[11px] text-[#8E8E96]">
                  Signed in as <span className="text-white">{user.email}</span>
                </div>
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={handleDeny}
                    disabled={submitting}
                    className="flex-1 rounded-lg border border-white/15 bg-transparent px-4 py-2.5 text-xs font-medium text-[#A1A1AA] transition hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAuthorize()}
                    disabled={submitting}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-white px-4 py-2.5 text-xs font-semibold text-[#08080A] transition hover:bg-[#E4E4E7] disabled:opacity-60 cursor-pointer"
                  >
                    {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{submitting ? 'Authorizing...' : 'Authorize'}</span>
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
