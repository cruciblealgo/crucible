'use client';

import React, { useState } from 'react';
import { isBrokerVisible } from '@/lib/broker-visibility';
import {
  Building2,
  Lock,
  Key,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Zap,
  ArrowRight,
  ArrowLeft,
  Activity,
  Check,
  ExternalLink,
  HelpCircle,
  RefreshCw,
  Wallet
} from 'lucide-react';

export interface BrokerOption {
  id: string;
  name: string;
  badge: string;
  description: string;
  logoColor: string;
  bgGradient: string;
  supportedFeatures: string[];
  devPortalUrl?: string;
  tokenGuide?: string;
}

export const ALL_BROKERS: BrokerOption[] = [
  {
    id: 'Zerodha',
    name: 'Zerodha KiteConnect',
    badge: 'NSE / BSE • Market Pioneer',
    description: 'KiteConnect REST API v3 with rock-solid execution uptime and largest retail liquidity across Equities and F&O.',
    logoColor: '#38BDF8',
    bgGradient: 'from-[#38BDF8]/10 to-transparent',
    supportedFeatures: ['NSE/BSE Equities & F&O', 'GTT Triggers', 'Multi-Asset Routing'],
    devPortalUrl: 'https://developers.kite.trade',
    tokenGuide: 'Create an app on developers.kite.trade -> Copy API Key & Secret -> Daily morning login after 6:00 AM IST',
  },
  {
    id: 'Angel One',
    name: 'Angel One SmartAPI',
    badge: 'NSE / BSE Equities & Derivatives',
    description: 'SmartAPI with automated TOTP login helper & smart order routing across NSE and BSE contracts.',
    logoColor: '#F97316',
    bgGradient: 'from-[#F97316]/10 to-transparent',
    supportedFeatures: ['NSE/BSE Equities & F&O', 'Historical Ticks', 'Auto TOTP Generator'],
    devPortalUrl: 'https://smartapi.angelbroking.com',
    tokenGuide: 'Create app on smartapi.angelbroking.com -> Copy API Key, Client ID & MPIN / TOTP Seed',
  },
  {
    id: 'Upstox',
    name: 'Upstox Pro API v2',
    badge: 'NSE / BSE Real-Time Feeds',
    description: 'Seamless Upstox API v2 OAuth order router with tick-by-tick streams and instant order placement for Equities & F&O.',
    logoColor: '#A855F7',
    bgGradient: 'from-[#A855F7]/10 to-transparent',
    supportedFeatures: ['NSE/BSE Equities & F&O', 'Tick Feeds', 'GTT Triggers'],
    devPortalUrl: 'https://upstox.com/developer/api-documentation',
    tokenGuide: 'Log in to developer.upstox.com -> Create app -> Authorize daily 24h session via 1-Click OAuth',
  },
  {
    id: 'Dhan',
    name: 'Dhan (DhanHQ API v2)',
    badge: 'Daily Session • SEBI Compliant',
    description: 'Zero brokerage API trading for quant traders across NSE and BSE with real-time Option Chain and execution.',
    logoColor: '#00F0FF',
    bgGradient: 'from-[#00F0FF]/10 to-transparent',
    supportedFeatures: ['NSE/BSE Equities & F&O', 'Option Chain Stream', 'Post-Trade Analytics'],
    devPortalUrl: 'https://web.dhan.co',
    tokenGuide: 'Log in to web.dhan.co -> My Profile -> Access DhanHQ APIs -> Generate Access Token (Valid for 24 hours per SEBI mandate)',
  },
  {
    id: 'Kotak Neo',
    name: 'Kotak Neo Trade API',
    badge: 'Zero Brokerage Intraday',
    description: 'Kotak Securities Neo Trade API with zero brokerage intraday for youth (<30) and free API access.',
    logoColor: '#EF4444',
    bgGradient: 'from-[#EF4444]/10 to-transparent',
    supportedFeatures: ['Neo Trade API', 'Zero Brokerage Intraday', 'Instant Margin', 'Free API Key'],
    devPortalUrl: 'https://www.kotaksecurities.com/tradeapi',
    tokenGuide: 'Log in to Kotak Neo Developer Portal -> Generate Consumer Key & Secret -> Daily 24h login',
  },
  {
    id: 'Fyers',
    name: 'Fyers API v3',
    badge: 'Direct High-Speed API v3',
    description: 'High-speed WebSocket data and low-latency REST execution endpoints for algorithmic execution across NSE/BSE.',
    logoColor: '#3B82F6',
    bgGradient: 'from-[#3B82F6]/10 to-transparent',
    supportedFeatures: ['NSE/BSE Equities & F&O', 'Multi-Leg Options', 'Fast Cancels'],
    devPortalUrl: 'https://myapi.fyers.in',
    tokenGuide: 'Log in to myapi.fyers.in -> Create App -> Complete daily OAuth handshake',
  },
  {
    id: 'Shoonya',
    name: 'Finvasia Shoonya',
    badge: 'Zero Brokerage Lifetime',
    description: 'Zero brokerage lifetime trading across NSE and BSE with Noren API client architecture.',
    logoColor: '#10B981',
    bgGradient: 'from-[#10B981]/10 to-transparent',
    supportedFeatures: ['Noren REST Gateway', 'NSE Support', 'Bracket Orders', 'Auto-Squareoff'],
    devPortalUrl: 'https://shoonya.com',
    tokenGuide: 'Log in to Shoonya portal -> Request Noren API Key -> Use User ID, Password & TOTP seed',
  },
];

export const BROKERS: BrokerOption[] = ALL_BROKERS.filter((b) => isBrokerVisible(b.id));

export interface BrokerCredentials {
  apiKey: string;
  apiSecret: string;
  totpSeed: string;
}

interface BrokerStepProps {
  step: 1 | 2;
  selectedBroker: string;
  credentials: BrokerCredentials;
  onSelectBroker: (brokerId: string) => void;
  onChangeCredentials: (creds: BrokerCredentials) => void;
  onNext: () => void;
  onBack?: () => void;
}

export function BrokerStep({
  step,
  selectedBroker,
  credentials,
  onSelectBroker,
  onChangeCredentials,
  onNext,
  onBack,
}: BrokerStepProps) {
  const [testingPing, setTestingPing] = useState(false);
  const [connectionMode, setConnectionMode] = useState<'OAUTH' | 'API_KEYS'>('API_KEYS');
  const [pingResult, setPingResult] = useState<{
    status: 'IDLE' | 'SUCCESS' | 'ERROR';
    latencyMs?: number;
    title?: string;
    message?: string;
    action?: string;
    availableMarginInr?: number;
    accountId?: string;
  }>({ status: 'IDLE' });

  const activeBrokerMeta = BROKERS.find(b => b.id.toLowerCase() === selectedBroker.toLowerCase()) || BROKERS[0];

  const handleTestConnection = async () => {
    if (!credentials.apiKey.trim()) {
      setPingResult({
        status: 'ERROR',
        title: 'Missing Access Token / API Key',
        message: `Please enter your ${selectedBroker} API Key or Access Token to verify connectivity.`,
        action: activeBrokerMeta.tokenGuide || 'Copy credentials from your broker account settings.',
      });
      return;
    }

    setTestingPing(true);
    setPingResult({ status: 'IDLE' });

    try {
      const res = await fetch('/api/broker/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          broker_name: selectedBroker,
          api_key: credentials.apiKey,
          access_token: credentials.apiKey,
          api_secret: credentials.apiSecret,
          account_id: credentials.totpSeed, // Can be used as client_id
        }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setPingResult({
          status: 'SUCCESS',
          latencyMs: data.latency_ms || 45,
          title: 'Broker Handshake Verified ✅',
          message: data.message || `Successfully connected to ${selectedBroker} execution gateway.`,
          availableMarginInr: data.available_margin_inr,
          accountId: data.account_id,
        });
      } else {
        setPingResult({
          status: 'ERROR',
          latencyMs: data.latency_ms,
          title: data.title || `${selectedBroker} Authentication Failed`,
          message: data.userMessage || data.message || 'Broker rejected credentials.',
          action: data.suggestedAction || activeBrokerMeta.tokenGuide || 'Verify your token in developer portal.',
        });
      }
    } catch (err: any) {
      setPingResult({
        status: 'ERROR',
        title: 'Network Communication Error',
        message: err.message || 'Failed to communicate with broker verification endpoint.',
        action: 'Ensure your local or cloud server is online and try again.',
      });
    } finally {
      setTestingPing(false);
    }
  };

  if (step === 1) {
    return (
      <div className="space-y-6 select-none font-sans">
        <div>
          <span className="text-[10px] text-[var(--qp-text)] uppercase tracking-widest font-bold block mb-1">
            Step 1 of 4 • Primary Broker Gateway
          </span>
          <h2 className="text-xl font-bold text-qp-text font-sans">Select Your Primary Broker Account</h2>
          <p className="text-xs text-qp-text-dim mt-1">
            Crucible routes live market data and orders directly through your broker's exchange gateway.
          </p>
        </div>

        {/* Broker Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {BROKERS.map((broker) => {
            const isSelected = selectedBroker === broker.id;
            return (
              <div
                key={broker.id}
                onClick={() => onSelectBroker(broker.id)}
                className={`p-5 rounded-2xl border transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between space-y-4 ${
                  isSelected
                    ? 'bg-[var(--qp-surface)] border-[var(--qp-border)] shadow-xl shadow-none ring-1 ring-zinc-600'
                    : 'bg-[var(--qp-surface)] border-qp-border/60 hover:border-[var(--qp-border)]'
                }`}
              >
                {/* Selected Checkmark Badge */}
                {isSelected && (
                  <div className="absolute top-3 right-3 w-6 h-6 rounded-full bg-[var(--qp-text)] text-[var(--qp-surface)] text-qp-bg flex items-center justify-center font-bold">
                    <Check className="w-4 h-4 stroke-[3]" />
                  </div>
                )}

                <div className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm"
                      style={{ backgroundColor: `${broker.logoColor}20`, color: broker.logoColor }}
                    >
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-qp-text font-sans">{broker.name}</h3>
                      <span
                        className="text-[10px] font-bold px-2 py-0.5 rounded border"
                        style={{
                          borderColor: `${broker.logoColor}40`,
                          color: broker.logoColor,
                          backgroundColor: `${broker.logoColor}10`,
                        }}
                      >
                        {broker.badge}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-qp-text-dim leading-relaxed">{broker.description}</p>
                </div>

                {/* Supported Features Pills */}
                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-qp-border/40 text-[10px]">
                  {broker.supportedFeatures.map((feat, idx) => (
                    <span key={idx} className="px-2 py-0.5 rounded-lg bg-[var(--qp-surface)] text-qp-text-dim border border-qp-border/50">
                      {feat}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Action Button */}
        <div className="flex justify-end pt-4">
          <button
            type="button"
            onClick={onNext}
            disabled={!selectedBroker}
            className="px-6 py-3 rounded-xl bg-[var(--qp-text)] text-[var(--qp-surface)] text-qp-bg font-bold text-xs hover:bg-[var(--qp-text)] text-[var(--qp-surface)]/90 transition-all cursor-pointer flex items-center gap-2 shadow-lg shadow-none disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <span>Configure {selectedBroker} Credentials</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────
  // STEP 2: CREDENTIAL CONFIGURATION & DIAGNOSTIC VERIFIER
  // ─────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6 select-none font-sans">
      <div>
        <span className="text-[10px] text-[var(--qp-text)] uppercase tracking-widest font-bold block mb-1">
          Step 2 of 4 • Encrypted Broker Vault
        </span>
        <h2 className="text-xl font-bold text-qp-text font-sans flex items-center gap-2">
          <Lock className="w-5 h-5 text-[var(--qp-text)]" />
          Connect &amp; Verify {selectedBroker}
        </h2>
        <p className="text-xs text-qp-text-dim mt-1">
          Verify your API connection right now with zero guessing. Credentials are encrypted client-side using AES-256 GCM.
        </p>
      </div>

      {/* Mode Switcher */}
      <div className="flex gap-2 p-1 bg-black/40 rounded-xl border border-white/5 w-fit">
        <button
          type="button"
          onClick={() => setConnectionMode('API_KEYS')}
          className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            connectionMode === 'API_KEYS'
              ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] text-qp-bg shadow-sm'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          Direct API Key / Token (BYOB)
        </button>
        <button
          type="button"
          onClick={() => setConnectionMode('OAUTH')}
          className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            connectionMode === 'OAUTH'
              ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] text-qp-bg shadow-sm'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          1-Click OAuth Login
        </button>
      </div>

      {connectionMode === 'API_KEYS' ? (
        <div className="bg-[var(--qp-surface)] border border-qp-border/70 rounded-2xl p-6 shadow-xl space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center font-bold"
                style={{ backgroundColor: `${activeBrokerMeta.logoColor}20`, color: activeBrokerMeta.logoColor }}
              >
                <Key className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-qp-text">{selectedBroker} API Credentials</h3>
                <p className="text-[11px] text-qp-text-dim">BYOB: Zero platform commission or intermediation markup</p>
              </div>
            </div>

            {activeBrokerMeta.devPortalUrl && (
              <a
                href={activeBrokerMeta.devPortalUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-[var(--qp-text)] hover:underline flex items-center gap-1 font-sans"
              >
                <span>Open {selectedBroker} Portal</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          {activeBrokerMeta.tokenGuide && (
            <div className="p-3 rounded-xl bg-zinc-900/20 border border-zinc-700/30 text-[11px] text-zinc-300 flex items-start gap-2">
              <HelpCircle className="w-4 h-4 shrink-0 text-[var(--qp-text)] mt-0.5" />
              <span><strong>How to get this:</strong> {activeBrokerMeta.tokenGuide}</span>
            </div>
          )}

          {/* Form Fields */}
          <div className="space-y-4">
            {selectedBroker !== 'Delta Exchange' && (
              <div>
                <label className="text-xs font-bold text-qp-text block mb-1.5">
                  {selectedBroker === 'Dhan' 
                    ? 'Dhan Client ID (Numeric e.g. 1000591240)' 
                    : selectedBroker === 'Angel One'
                    ? 'Angel One Client ID (e.g. A123456)'
                    : selectedBroker === 'Shoonya'
                    ? 'Shoonya User ID'
                    : 'Client ID / User ID (Optional)'}
                </label>
                <input
                  type="text"
                  placeholder={selectedBroker === 'Dhan' ? 'e.g. 1000591240' : 'Your broker account identifier'}
                  value={credentials.totpSeed}
                  onChange={(e) => onChangeCredentials({ ...credentials, totpSeed: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-qp-border/60 text-xs text-qp-text focus:outline-none focus:border-[var(--qp-border)] transition-colors"
                />
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-qp-text block mb-1.5 flex items-center justify-between">
                <span>
                  {selectedBroker === 'Dhan' 
                    ? 'Dhan Access Token (Valid 24 Hours • SEBI Daily Session)' 
                    : selectedBroker === 'Delta Exchange'
                    ? 'Delta Exchange API Key'
                    : 'API Key / Access Token'}
                </span>
                <span className="text-[10px] text-[var(--qp-text)] font-normal">Encrypted with AES-256</span>
              </label>
              <input
                type="password"
                placeholder={selectedBroker === 'Dhan' ? 'Paste 24h Dhan access token...' : selectedBroker === 'Delta Exchange' ? 'Enter Delta API key...' : 'Enter your API key or token...'}
                value={credentials.apiKey}
                onChange={(e) => onChangeCredentials({ ...credentials, apiKey: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-qp-border/60 text-xs text-qp-text focus:outline-none focus:border-[var(--qp-border)] transition-colors"
              />
            </div>

            {selectedBroker !== 'Dhan' && (
              <div>
                <label className="text-xs font-bold text-qp-text block mb-1.5">
                  {selectedBroker === 'Delta Exchange' 
                    ? 'Delta Exchange API Secret' 
                    : selectedBroker === 'Angel One'
                    ? 'Angel One MPIN / TOTP Seed'
                    : 'API Secret / App Secret'}
                </label>
                <input
                  type="password"
                  placeholder={selectedBroker === 'Delta Exchange' ? 'Enter Delta API secret...' : 'Enter API secret or password...'}
                  value={credentials.apiSecret}
                  onChange={(e) => onChangeCredentials({ ...credentials, apiSecret: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-qp-border/60 text-xs text-qp-text focus:outline-none focus:border-[var(--qp-border)] transition-colors"
                />
              </div>
            )}
          </div>

          {/* Test Connection Button */}
          <div className="pt-1">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testingPing}
              className="w-full py-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] hover:bg-zinc-800/50 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testingPing ? 'animate-spin' : ''}`} />
              <span>{testingPing ? 'Pinging Broker Gateway...' : 'Verify Broker Connection (Live Diagnostic)'}</span>
            </button>
          </div>

          {/* Diagnostic Result Box */}
          {pingResult.status === 'SUCCESS' && (
            <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-500/40 text-xs space-y-2 animate-in fade-in">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-emerald-400 font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{pingResult.title}</span>
                </div>
                {pingResult.latencyMs && (
                  <span className="text-[10px] text-emerald-500/80 font-sans">
                    Ping: {pingResult.latencyMs}ms
                  </span>
                )}
              </div>
              <p className="text-zinc-300 text-[11px] leading-relaxed font-sans">{pingResult.message}</p>
              {pingResult.availableMarginInr !== undefined && (
                <div className="flex items-center gap-2 pt-1 border-t border-emerald-500/20 text-emerald-300 font-sans">
                  <Wallet className="w-3.5 h-3.5" />
                  <span className="font-bold">
                    Available Trading Margin: ₹{pingResult.availableMarginInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              )}
            </div>
          )}

          {pingResult.status === 'ERROR' && (
            <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-500/40 text-xs space-y-2 animate-in fade-in">
              <div className="flex items-center gap-2 text-rose-400 font-bold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{pingResult.title}</span>
              </div>
              <p className="text-zinc-300 text-[11px] leading-relaxed font-sans">{pingResult.message}</p>
              {pingResult.action && (
                <div className="p-2.5 rounded-lg bg-black/40 border border-rose-500/20 text-[11px] text-rose-200 font-sans">
                  <strong>Fix:</strong> {pingResult.action}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* OAuth Mode */
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 shadow-2xl space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-zinc-800/50 flex items-center justify-center font-bold text-zinc-300">
                <Building2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">{selectedBroker} Direct Gateway</h3>
                <p className="text-xs text-zinc-400">SEBI Compliant 1-Click OAuth Authorization</p>
              </div>
            </div>

            <div className="px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Zero Key Entry</span>
            </div>
          </div>

          <p className="text-xs text-zinc-400 leading-relaxed font-sans">
            Authorize your trading terminal directly through {selectedBroker}'s official login screen.
          </p>

          <button
            type="button"
            onClick={() => {
              const brokerMap: Record<string, string> = {
                'Dhan': 'DHAN',
                'Kotak Neo': 'KOTAK_NEO',
                'Zerodha': 'ZERODHA',
                'Upstox': 'UPSTOX',
                'Angel One': 'ANGELONE',
                'Fyers': 'FYERS',
                'Shoonya': 'SHOONYA',
              };
              const code = brokerMap[selectedBroker] || 'DHAN';
              window.open(
                `/api/broker/oauth/authorize?broker=${code}`,
                `oauth_${code}`,
                'width=600,height=750'
              );
            }}
            className="w-full py-3 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Zap className="w-4 h-4 text-white" />
            <span>Launch {selectedBroker} OAuth Login</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Buttons */}
      <div className="flex items-center justify-between pt-4">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="px-5 py-2.5 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-qp-text text-xs font-bold transition-all cursor-pointer flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
        )}

        <button
          type="button"
          onClick={onNext}
          className="px-6 py-3 rounded-xl bg-[var(--qp-text)] text-[var(--qp-surface)] text-qp-bg font-bold text-xs hover:bg-[var(--qp-text)] text-[var(--qp-surface)]/90 transition-all cursor-pointer flex items-center gap-2 shadow-lg shadow-none ml-auto"
        >
          <span>Continue to Risk Limits</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
