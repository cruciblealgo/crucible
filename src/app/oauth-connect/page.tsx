'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  ShieldCheck,
  ArrowRight,
  ExternalLink,
  Copy,
  Check,
  KeyRound,
  AlertCircle,
  Sparkles,
  Info,
  CheckCircle2,
} from 'lucide-react';
import {
  DhanLogo,
  KotakNeoLogo,
  ZerodhaLogo,
  UpstoxLogo,
  AngelOneLogo,
  FyersLogo,
  ShoonyaLogo,
} from '@/components/landing/BrokerIntegrationRibbon';

interface BrokerMeta {
  code: string;
  name: string;
  sub: string;
  logo: React.ReactNode;
  themeColor: string;
  developerPortalName: string;
  developerPortalUrl: string;
  instructionHint?: string;
}

const BROKER_METAS: Record<string, BrokerMeta> = {
  UPSTOX: {
    code: 'UPSTOX',
    name: 'Upstox Pro',
    sub: 'Upstox API v2 OAuth Dialog (Mobile + OTP)',
    logo: <UpstoxLogo className="w-8 h-8" />,
    themeColor: '#a855f7',
    developerPortalName: 'Upstox Developer Console',
    developerPortalUrl: 'https://developer.upstox.com',
  },
  ZERODHA: {
    code: 'ZERODHA',
    name: 'Zerodha Kite',
    sub: 'KiteConnect v3 OAuth (User ID + TOTP)',
    logo: <ZerodhaLogo className="w-8 h-8" />,
    themeColor: '#FF5722',
    developerPortalName: 'Kite Developer Console (kite.trade)',
    developerPortalUrl: 'https://kite.trade',
  },
  FYERS: {
    code: 'FYERS',
    name: 'Fyers API v3',
    sub: 'Fyers API v3 Authcode Flow',
    logo: <FyersLogo className="w-8 h-8" />,
    themeColor: '#3b82f6',
    developerPortalName: 'Fyers API Dashboard',
    developerPortalUrl: 'https://myapi.fyers.in',
  },
  DHAN: {
    code: 'DHAN',
    name: 'Dhan (DhanHQ)',
    sub: 'DhanHQ Lightning API Gateway',
    logo: <DhanLogo className="w-8 h-8" />,
    themeColor: '#00F0FF',
    developerPortalName: 'DhanHQ Developer Portal',
    developerPortalUrl: 'https://dhanhq.co',
  },
  ANGELONE: {
    code: 'ANGELONE',
    name: 'Angel One (SmartAPI)',
    sub: 'SmartAPI Institutional Gateway',
    logo: <AngelOneLogo className="w-8 h-8" />,
    themeColor: '#f97316',
    developerPortalName: 'Angel One SmartAPI Portal',
    developerPortalUrl: 'https://smartapi.angelbroking.com',
  },
  KOTAK_NEO: {
    code: 'KOTAK_NEO',
    name: 'Kotak Neo',
    sub: 'Kotak Neo Trade API v2',
    logo: <KotakNeoLogo className="w-8 h-8" />,
    themeColor: '#ED1C24',
    developerPortalName: 'Kotak Neo Web (trade.kotakneo.com)',
    developerPortalUrl: 'https://trade.kotakneo.com',
    instructionHint: 'No external WSO2 portal needed! Log in to trade.kotakneo.com (or Neo App) → Go to "Invest" → "Trade API" → Click "Create Application" to copy your API Access Token. Then click "Register for TOTP".',
  },
  SHOONYA: {
    code: 'SHOONYA',
    name: 'Finvasia Shoonya',
    sub: 'Noren Client API QuickAuth',
    logo: <ShoonyaLogo className="w-8 h-8" />,
    themeColor: '#10b981',
    developerPortalName: 'Finvasia Prism Portal',
    developerPortalUrl: 'https://prism.finvasia.com',
  },
};

function OAuthConnectContent() {
  const searchParams = useSearchParams();
  const rawBroker = (searchParams.get('broker') || 'UPSTOX').toUpperCase();
  const redirectUriParam = searchParams.get('redirect_uri') || '';

  const broker = BROKER_METAS[rawBroker] || BROKER_METAS.UPSTOX;

  const [origin, setOrigin] = useState('');
  const [copied, setCopied] = useState(false);
  const [isConfigured, setIsConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
  }, []);

  useEffect(() => {
    if (broker?.code) {
      fetch(`/api/broker/developer-config?broker=${broker.code}`)
        .then((res) => res.json())
        .then((data) => {
          setIsConfigured(data?.configured === true);
        })
        .catch(() => setIsConfigured(null));
    }
  }, [broker?.code]);

  const callbackUrl =
    redirectUriParam ||
    (origin.includes('cruciblealgo.com')
      ? 'https://cruciblealgo.com/api/broker/oauth/callback'
      : `${origin}/api/broker/oauth/callback`);

  const copyCallback = () => {
    navigator.clipboard.writeText(callbackUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[#07090e] text-zinc-100 flex items-center justify-center p-4 font-sans">
      <div className="w-full max-w-xl bg-[#0f131c] border border-white/10 rounded-3xl p-6 sm:p-8 shadow-[0_20px_50px_rgba(0,0,0,0.8)] space-y-6 relative overflow-hidden">
        {/* Ambient Top Glow */}
        <div
          className="absolute -top-24 left-1/2 -translate-x-1/2 w-64 h-64 rounded-full blur-3xl opacity-20 pointer-events-none"
          style={{ backgroundColor: broker.themeColor }}
        />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-5">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center p-2">
              {broker.logo}
            </div>
            <div>
              <h1 className="text-lg font-bold text-white tracking-wide font-sans">
                Connect {broker.name} Official OAuth
              </h1>
              <p className="text-xs text-zinc-400 font-sans">{broker.sub}</p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[10px] font-sans font-bold border bg-zinc-800/50 border-zinc-700/60 text-zinc-300">
            OFFICIAL OAUTH
          </span>
        </div>

        {/* Info Banner */}
        <div className="p-4 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-xs font-sans text-[var(--qp-text-muted)] flex items-start gap-3">
          <Sparkles className="w-5 h-5 text-zinc-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-bold text-[var(--qp-text)] font-sans">How Official Broker OAuth Works:</div>
            <div>
              You will be redirected directly to <strong>{broker.name}&apos;s official login page</strong> to enter your registered mobile number and OTP/TOTP.
            </div>
            <div className="text-[11px] text-[var(--qp-text-dim)]">
              Developer credentials must be configured by an operator in the deployment environment. They cannot be entered or saved in this browser.
            </div>
          </div>
        </div>

        {broker.instructionHint && (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs font-sans text-amber-200/90 flex items-start gap-3">
            <Info className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-amber-300 font-sans">Quick Portal Guide:</div>
              <div className="text-[11px] leading-relaxed text-amber-200/80 font-sans">
                {broker.instructionHint}
              </div>
            </div>
          </div>
        )}

        {isConfigured !== true && (
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs font-sans text-amber-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Developer credentials are not configured in the server environment. Browser setup is unavailable.</span>
          </div>
        )}

        {isConfigured === true && (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs font-sans text-emerald-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg shadow-emerald-950/20">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <div>
                <div className="font-bold text-white text-sm font-sans">Broker Key Already Configured</div>
                <div className="text-[11px] text-emerald-300/80 font-sans">
                  Credentials are configured in the server environment. No key material is shown.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                window.location.href = `/api/broker/oauth/authorize?broker=${broker.code}`;
              }}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-all shrink-0 font-sans"
            >
              <span>Launch Official Login</span>
              <ArrowRight className="w-4 h-4 text-white" />
            </button>
          </div>
        )}

        <div className="space-y-5">
          {/* Step 1 & 2: Callback URL to register */}
          <div className="p-4 rounded-2xl bg-black/40 border border-white/5 space-y-3 font-sans text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-zinc-400 uppercase font-bold font-sans">
                Step 1: Your App Callback URL (Register in {broker.name})
              </span>
              <a
                href={broker.developerPortalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-zinc-300 hover:text-zinc-300 flex items-center gap-1 font-sans"
              >
                <span>{broker.developerPortalName}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="flex items-center gap-2 bg-black/60 border border-white/10 rounded-xl p-2.5">
              <span className="text-[11px] text-zinc-300 truncate flex-1 font-sans">
                {callbackUrl}
              </span>
              <button
                type="button"
                onClick={copyCallback}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-white text-[11px] flex items-center gap-1 cursor-pointer transition shrink-0 font-sans"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-sky-500/5 border border-sky-500/20 text-sky-200/80 text-[11px] flex items-start gap-2 font-sans">
            <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <span>
              Official login is available only when the operator has configured {broker.name} credentials in the server environment. This page never saves credentials.
            </span>
          </div>

          {/* Action buttons */}
          <div className="space-y-2 pt-2">
            <button
              type="button"
              disabled={isConfigured !== true}
              onClick={() => {
                window.location.href = `/api/broker/oauth/authorize?broker=${broker.code}`;
              }}
              className="w-full py-3.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs font-sans flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-40"
            >
              <KeyRound className="w-4 h-4 text-white" />
              <span>{isConfigured === true ? `Open Official ${broker.name} Login Page` : 'Environment Configuration Required'}</span>
              <ArrowRight className="w-4 h-4 text-white" />
            </button>

            <button
              type="button"
              onClick={() => window.close()}
              className="w-full py-2.5 text-zinc-400 hover:text-white text-xs font-sans transition text-center cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function OAuthConnectPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#07090e] text-slate-400 flex items-center justify-center font-sans text-xs">
          Loading Official Broker Gateway...
        </div>
      }
    >
      <OAuthConnectContent />
    </Suspense>
  );
}
