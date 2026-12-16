'use client';

import React, { useState, useId } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  TrendingUp,
  Percent,
  Layers,
  Users,
  Copy,
  DollarSign,
  ChevronDown,
  Share2,
  HelpCircle,
  ExternalLink,
  Award,
  Zap,
  BarChart3,
  Flame,
  Check,
  Calculator,
  MessageSquare,
  Globe2,
  FileText,
  BadgeCheck,
} from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';

export function AffiliatePortalClient() {
  const [handle, setHandle] = useState('quant_edge');
  const [copied, setCopied] = useState(false);
  const [currency, setCurrency] = useState<'INR' | 'USD'>('INR');
  const [numTraders, setNumTraders] = useState<number>(35);
  const [tier, setTier] = useState<'pro' | 'institutional'>('pro');
  const [activeFaq, setActiveFaq] = useState<number | null>(null);
  const [copiedSwipeIdx, setCopiedSwipeIdx] = useState<number | null>(null);

  const cleanHandle = handle.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'your_handle';
  const referralLink = `https://cruciblealgo.com?ref=${cleanHandle}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
      triggerHaptic();
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback
    }
  };

  const handleCopySwipe = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text.replace(/\{LINK\}/g, referralLink));
      setCopiedSwipeIdx(idx);
      triggerHaptic();
      setTimeout(() => setCopiedSwipeIdx(null), 2500);
    } catch {
      // Fallback
    }
  };

  // Pricing math
  // Pro: ₹2,999/mo or $39/mo
  // Institutional: ₹14,999/mo or $199/mo
  const pricePerUserMonthly = currency === 'INR'
    ? (tier === 'pro' ? 2999 : 14999)
    : (tier === 'pro' ? 39 : 199);

  const monthlyCommission = Math.round(numTraders * pricePerUserMonthly * 0.30);
  const annualCommission = monthlyCommission * 12;

  // Social Share URL builders
  const shareMsg = `🚀 I just joined the Crucible Algo Partner Program. Compiling plain English into deterministic White-Box AST quants with sub-second GPU backtesting.\n\nTest strategies here: ${referralLink}`;
  const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareMsg)}`;
  const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(referralLink)}&text=${encodeURIComponent('Build & test deterministic White-Box quant trading algorithms on Crucible:')}`;
  const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(shareMsg)}`;
  const linkedinUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(referralLink)}`;

  const faqs = [
    {
      q: 'How does referral attribution work across web & devices?',
      a: 'We implement triple-layer tracking: a 90-day browser cookie, persistent localStorage persistence, and direct metadata ingestion into Supabase Auth during signup (both Email/Password and Google OAuth). Once a user registers through your link, they are permanently attributed to your affiliate ID for life.',
    },
    {
      q: 'What is the exact commission rate and how long does it last?',
      a: 'You receive a flat 30% recurring monthly revenue share on every single subscription payment made by your referred users. There are no sunset windows or caps — as long as the trader maintains an active subscription, you continue receiving 30% month after month.',
    },
    {
      q: 'When and how are partner payouts disbursed?',
      a: 'Commissions are disbursed on a Net-30 cycle following the close of each calendar month. We support automated direct payouts via UPI / IMPS Bank Transfer in India (INR) and Stripe Connect / Wise Bank Wire globally (USD/EUR).',
    },
    {
      q: 'What is the minimum payout threshold?',
      a: 'The minimum withdrawal threshold is just ₹2,000 for Indian creators or $25 for international partners. Balances below this threshold roll over into the subsequent month automatically.',
    },
    {
      q: 'Can I promote my own proprietary strategies or PineScripts?',
      a: 'Yes! In fact, that is our highest-converting channel. You can publish your algorithmic strategies in Crucible Studio, share your custom strategy tearsheet link with your referral parameter attached, and earn 30% MRR whenever users fork and run your strategy.',
    },
    {
      q: 'What promotion methods are permitted?',
      a: 'We encourage educational content, YouTube video reviews, FinTwit breakdown threads, TradingView script author links, substacks, and trading community workshops. Unsolicited spamming and bidding directly on branded trademark terms (e.g. "Crucible Algo coupons") in Google Ads are strictly prohibited.',
    },
  ];

  return (
    <div className="space-y-16 lg:space-y-24">
      {/* Hero Section */}
      <section className="text-center space-y-6 pt-4">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-sans uppercase tracking-[0.2em]">
          <Percent className="w-3.5 h-3.5 text-emerald-400" />
          <span>Crucible Partner Program • 30% Lifetime Recurring MRR</span>
        </div>

        <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight text-white max-w-4xl mx-auto leading-[1.12]">
          Earn 30% Recurring Commission Promoting{' '}
          <span className="text-emerald-400">
            Deterministic Quant Infrastructure
          </span>
        </h1>

        <p className="text-sm sm:text-base lg:text-lg text-slate-300 max-w-2xl mx-auto leading-relaxed">
          The ultimate affiliate program for FinTwit analysts, YouTube quant educators, and TradingView authors. Convert traders with verified White-Box AST backtests and earn passive revenue every month.
        </p>

        {/* Live Referral Link Generator Card (Double-Bezel Obsidian Style) */}
        <div className="max-w-2xl mx-auto pt-4 text-left">
          <div className="p-2 rounded-2xl bg-white/[0.04] border border-white/[0.08] shadow-2xl backdrop-blur-xl">
            <div className="p-4 sm:p-5 rounded-[calc(1rem-0.125rem)] bg-[#0d1117] border border-white/[0.06] space-y-4">
              <div className="flex items-center justify-between">
                <label htmlFor="affiliate-handle-input" className="text-xs font-sans font-medium text-emerald-400 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5" />
                  <span>Instant Referral Link Generator</span>
                </label>
                <span className="text-[10px] text-slate-400 font-sans">90-Day Cookie • Lifetime Attribution</span>
              </div>

              {/* Input for Handle */}
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-sans text-slate-500">
                    handle:
                  </span>
                  <input
                    id="affiliate-handle-input"
                    type="text"
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    placeholder="your_handle"
                    aria-label="Affiliate referral handle"
                    className="w-full bg-[#05070a] border border-white/[0.12] rounded-lg pl-20 pr-4 py-2.5 text-xs font-sans text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500/60 transition-all"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer flex-shrink-0"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-black" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-black" />
                      <span>Copy Referral Link</span>
                    </>
                  )}
                </button>
              </div>

              {/* Generated URL Display & Quick Share Actions */}
              <div className="pt-2 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="font-sans text-slate-400 truncate text-[11px]">
                  Target: <span className="text-sky-300 font-semibold">{referralLink}</span>
                </div>

                {/* Social Share Pills */}
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <span className="text-[10px] text-slate-500 font-sans mr-1">Share:</span>
                  <a
                    href={twitterUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] text-[11px] font-sans text-slate-300 transition-colors"
                  >
                    X / Twitter
                  </a>
                  <a
                    href={telegramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] text-[11px] font-sans text-slate-300 transition-colors"
                  >
                    Telegram
                  </a>
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] text-[11px] font-sans text-slate-300 transition-colors"
                  >
                    WhatsApp
                  </a>
                  <a
                    href={linkedinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] text-[11px] font-sans text-slate-300 transition-colors"
                  >
                    LinkedIn
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive 30% Recurring Earnings Calculator */}
      <section className="space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/10 border border-sky-500/20 text-sky-400 text-xs font-sans">
            <Calculator className="w-3.5 h-3.5" />
            <span>Interactive Payout Simulator</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
            Calculate Your 30% Monthly Recurring Commission
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 max-w-xl mx-auto">
            Quants and algo traders are long-term software users. When you refer a trader, your commission compounds monthly as their accounts scale.
          </p>
        </div>

        <div className="max-w-4xl mx-auto p-2 rounded-2xl bg-white/[0.04] border border-white/[0.08] shadow-2xl backdrop-blur-xl">
          <div className="p-6 sm:p-8 rounded-[calc(1rem-0.125rem)] bg-[#0d1117] border border-white/[0.06] grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {/* Left Inputs (7 cols) */}
            <div className="lg:col-span-7 space-y-6">
              {/* Currency & Tier Selector */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#05070a] border border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setCurrency('INR')}
                    className={`px-3 py-1 rounded text-xs font-sans font-medium transition cursor-pointer ${
                      currency === 'INR'
                        ? 'bg-emerald-500 text-black font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    ₹ INR (India)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrency('USD')}
                    className={`px-3 py-1 rounded text-xs font-sans font-medium transition cursor-pointer ${
                      currency === 'USD'
                        ? 'bg-emerald-500 text-black font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    $ USD (Global)
                  </button>
                </div>

                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#05070a] border border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setTier('pro')}
                    className={`px-3 py-1 rounded text-xs font-sans font-medium transition cursor-pointer ${
                      tier === 'pro'
                        ? 'bg-sky-500 text-black font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Pro Quant {currency === 'INR' ? '(₹2,999)' : '($39)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTier('institutional')}
                    className={`px-3 py-1 rounded text-xs font-sans font-medium transition cursor-pointer ${
                      tier === 'institutional'
                        ? 'bg-sky-500 text-black font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Desk {currency === 'INR' ? '(₹14,999)' : '($199)'}
                  </button>
                </div>
              </div>

              {/* Slider */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs font-sans">
                  <span className="text-slate-400">Referred Active Paid Subscribers:</span>
                  <span className="text-emerald-400 text-base font-bold">{numTraders} Traders</span>
                </div>
                <input
                  type="range"
                  min="5"
                  max="250"
                  step="5"
                  value={numTraders}
                  onChange={(e) => setNumTraders(Number(e.target.value))}
                  aria-label="Number of referred active paid subscribers"
                  className="w-full accent-emerald-500 cursor-pointer h-2 bg-[#05070a] rounded-lg"
                />
                <div className="flex justify-between text-[10px] text-slate-500 font-sans">
                  <span>5 traders</span>
                  <span>100 traders</span>
                  <span>250 traders</span>
                </div>
              </div>

              {/* Trust Badges */}
              <div className="pt-2 grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 rounded-lg bg-[#05070a] border border-white/[0.05]">
                  <div className="text-[10px] text-slate-400 font-sans uppercase">Attribution</div>
                  <div className="text-xs font-semibold text-emerald-400 mt-0.5">90-Day Cookie</div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#05070a] border border-white/[0.05]">
                  <div className="text-[10px] text-slate-400 font-sans uppercase">Payout Cycle</div>
                  <div className="text-xs font-semibold text-sky-400 mt-0.5">Monthly Net-30</div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#05070a] border border-white/[0.05]">
                  <div className="text-[10px] text-slate-400 font-sans uppercase">Recurring Limit</div>
                  <div className="text-xs font-semibold text-purple-400 mt-0.5">Zero Cap / Lifetime</div>
                </div>
              </div>
            </div>

            {/* Right Result Card (5 cols) */}
            <div className="lg:col-span-5 p-6 rounded-xl bg-gradient-to-b from-emerald-950/40 via-[#05070a] to-[#05070a] border border-emerald-500/30 text-center space-y-4 shadow-xl">
              <span className="text-[10px] font-sans uppercase tracking-wider text-emerald-400 font-semibold px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20">
                Your Projected Earnings
              </span>

              <div className="space-y-1">
                <div className="text-3xl sm:text-4xl font-black font-sans text-emerald-400 tracking-tight">
                  {currency === 'INR' ? `₹${monthlyCommission.toLocaleString('en-IN')}` : `$${monthlyCommission.toLocaleString('en-US')}`}
                  <span className="text-sm font-sans font-medium text-slate-400"> / month</span>
                </div>
                <p className="text-xs text-slate-400">30% Monthly Recurring Revenue</p>
              </div>

              <div className="pt-3 border-t border-white/[0.08] space-y-1">
                <div className="text-xl sm:text-2xl font-bold font-sans text-white">
                  {currency === 'INR' ? `₹${annualCommission.toLocaleString('en-IN')}` : `$${annualCommission.toLocaleString('en-US')}`}
                  <span className="text-xs font-sans text-slate-400"> / year</span>
                </div>
                <p className="text-[11px] text-slate-500">Annual recurring payout (12 mo projection)</p>
              </div>

              <button
                type="button"
                onClick={handleCopyLink}
                className="w-full py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs flex items-center justify-center gap-1.5 shadow-md transition-all cursor-pointer"
              >
                <span>Grab Your Link & Start</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Why Crucible Converts at 3.8x Traditional Channels */}
      <section className="space-y-6">
        <div className="text-center space-y-2">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
            Why Crucible Out-Converts Traditional Broker Affiliates
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 max-w-xl mx-auto">
            Compare why top quant authors and FinTwit creators are migrating to Crucible’s White-Box AST platform:
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Card 1: Traditional Broker */}
          <div className="p-6 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-3 opacity-70 hover:opacity-100 transition-opacity">
            <div className="text-xs font-sans font-semibold text-rose-400 uppercase tracking-wider">
              1. Legacy Broker Referrals
            </div>
            <h3 className="text-base font-bold text-white">₹200 One-Time CPA</h3>
            <ul className="text-xs text-slate-400 space-y-2">
              <li className="flex items-start gap-2">
                <span className="text-rose-400">✕</span>
                <span>One-time small payout; zero recurring monthly revenue share.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-rose-400">✕</span>
                <span>Friction-heavy KYC and slow paperwork leading to 60%+ signup drop-offs.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-rose-400">✕</span>
                <span>No software lock-in; users churn or trade passively.</span>
              </li>
            </ul>
          </div>

          {/* Card 2: Telegram Signal Bots */}
          <div className="p-6 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-3 opacity-70 hover:opacity-100 transition-opacity">
            <div className="text-xs font-sans font-semibold text-amber-400 uppercase tracking-wider">
              2. Shady Signal Bots
            </div>
            <h3 className="text-base font-bold text-white">90% 30-Day Churn</h3>
            <ul className="text-xs text-slate-400 space-y-2">
              <li className="flex items-start gap-2">
                <span className="text-amber-400">✕</span>
                <span>Black-box claims result in drawdowns and angry followers blaming the creator.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-amber-400">✕</span>
                <span>SEBI regulatory non-compliance risks and legal liability.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-amber-400">✕</span>
                <span>Traders cancel within 1 month, terminating your income stream.</span>
              </li>
            </ul>
          </div>

          {/* Card 3: Crucible Partner Program */}
          <div className="p-6 rounded-xl bg-gradient-to-b from-emerald-950/30 via-[#0d1117] to-[#0d1117] border border-emerald-500/30 space-y-3 shadow-lg">
            <div className="text-xs font-sans font-semibold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
              <Award className="w-4 h-4" />
              <span>3. Crucible Partner Program</span>
            </div>
            <h3 className="text-base font-bold text-white">30% Lifetime MRR</h3>
            <ul className="text-xs text-slate-300 space-y-2">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span><strong>100% Transparent White-Box AST:</strong> Users see verifiable mathematical rules and statutory cost modeling.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span><strong>Sub-Second GPU Backtesting:</strong> Traders run 50+ simulations daily, creating intense software stickiness.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span><strong>Multi-Broker Routing:</strong> Works with Zerodha, Dhan &amp; Alpaca.</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Creator Kit & High-Converting Copy Swipes */}
      <section className="space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-400 text-xs font-sans">
            <FileText className="w-3.5 h-3.5" />
            <span>High-Converting Promotional Assets</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
            Ready-to-Use Copy Swipes & Creator Kit
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 max-w-xl mx-auto">
            Drop these pre-tested copy templates directly into your FinTwit threads, YouTube video descriptions, and community pins:
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-5xl mx-auto">
          {/* Swipe 1 */}
          <div className="p-5 rounded-xl bg-[#0d1117] border border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-sans font-semibold text-emerald-400 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5" />
                Twitter/X Thread Hook & CTA
              </span>
              <button
                type="button"
                onClick={() =>
                  handleCopySwipe(
                    `Most retail algo traders fail because they backtest on opaque black boxes with zero slippage or statutory tax modeling.\n\nI just audited my intraday strategy using Crucible's deterministic White-Box AST engine with real Dhan/Zerodha slippage.\n\nTry it free here: {LINK}`,
                    1
                  )
                }
                className="text-xs font-sans px-2.5 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 flex items-center gap-1 transition-colors cursor-pointer"
              >
                {copiedSwipeIdx === 1 ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedSwipeIdx === 1 ? 'Copied' : 'Copy Swipe'}</span>
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-black/50 text-[11px] font-mono text-slate-300 whitespace-pre-wrap leading-relaxed border border-white/[0.04]">
              {`Most retail algo traders fail because they backtest on opaque black boxes with zero slippage or statutory tax modeling.\n\nI just audited my intraday strategy using Crucible's deterministic White-Box AST engine with real Dhan/Zerodha slippage.\n\nTry it free here: ${referralLink}`}
            </pre>
          </div>

          {/* Swipe 2 */}
          <div className="p-5 rounded-xl bg-[#0d1117] border border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-sans font-semibold text-sky-400 flex items-center gap-1.5">
                <Globe2 className="w-3.5 h-3.5" />
                YouTube Description & Pin Snippet
              </span>
              <button
                type="button"
                onClick={() =>
                  handleCopySwipe(
                    `📊 Strategy Verification & Backtest Tearsheet:\nDuplicate and backtest this exact strategy with ₹10 Lakh virtual funds on Crucible Algo: {LINK}\n\nFeatures:\n• 100% White-Box AST Grammar\n• Sub-second NVIDIA GPU backtesting\n• Multi-Broker live execution (NSE/BSE & US Markets)`,
                    2
                  )
                }
                className="text-xs font-sans px-2.5 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 flex items-center gap-1 transition-colors cursor-pointer"
              >
                {copiedSwipeIdx === 2 ? <Check className="w-3 h-3 text-sky-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedSwipeIdx === 2 ? 'Copied' : 'Copy Swipe'}</span>
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-black/50 text-[11px] font-mono text-slate-300 whitespace-pre-wrap leading-relaxed border border-white/[0.04]">
              {`📊 Strategy Verification & Backtest Tearsheet:\nDuplicate and backtest this exact strategy with ₹10 Lakh virtual funds on Crucible Algo: ${referralLink}\n\nFeatures:\n• 100% White-Box AST Grammar\n• Sub-second NVIDIA GPU backtesting\n• Multi-Broker live execution (NSE/BSE & US Markets)`}
            </pre>
          </div>
        </div>
      </section>

      {/* Frequently Asked Questions */}
      <section className="space-y-6 max-w-3xl mx-auto">
        <div className="text-center space-y-2">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
            Frequently Asked Questions
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Everything you need to know about tracking, payouts, and compliance.
          </p>
        </div>

        <div className="space-y-3">
          {faqs.map((faq, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-white/[0.08] bg-[#0d1117] overflow-hidden transition-all"
            >
              <button
                type="button"
                onClick={() => setActiveFaq(activeFaq === idx ? null : idx)}
                className="w-full p-4 sm:p-5 text-left flex items-center justify-between gap-4 cursor-pointer hover:bg-white/[0.02]"
              >
                <span className="text-xs sm:text-sm font-semibold text-white">{faq.q}</span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform ${
                    activeFaq === idx ? 'rotate-180 text-emerald-400' : ''
                  }`}
                />
              </button>

              {activeFaq === idx && (
                <div className="px-4 pb-4 sm:px-5 sm:pb-5 pt-0 text-xs sm:text-sm text-slate-400 leading-relaxed border-t border-white/[0.04]">
                  <p className="pt-3">{faq.a}</p>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Bottom Conversion Banner */}
      <section className="rounded-2xl p-8 sm:p-12 border border-emerald-500/30 bg-gradient-to-b from-[#0d1117] to-[#05070a] text-center space-y-5 shadow-2xl">
        <div className="inline-flex p-3 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
          <Sparkles className="w-6 h-6" />
        </div>

        <h3 className="text-2xl sm:text-3xl font-bold text-white">
          Start Earning 30% Recurring Commission Today
        </h3>

        <p className="text-xs sm:text-sm text-slate-400 max-w-xl mx-auto">
          Claim your custom handle, copy your link, and start earning recurring commissions as your trading community scales.
        </p>

        <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => {
              window.scrollTo({ top: 0, behavior: 'smooth' });
              const el = document.getElementById('affiliate-handle-input');
              if (el) el.focus();
            }}
            className="w-full sm:w-auto px-6 py-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>Create Your Referral Link</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <Link
            href="/builder"
            className="w-full sm:w-auto px-5 py-3 rounded-lg bg-white/[0.05] border border-white/[0.1] text-white hover:bg-white/[0.1] font-semibold text-sm transition-all"
          >
            Launch Crucible Studio
          </Link>
        </div>
      </section>
    </div>
  );
}
