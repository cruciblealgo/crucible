'use client';

import React, { useState, useEffect, useRef } from 'react';
import { ShieldCheck, ExternalLink, ArrowRight, Clock, AlertCircle, Smartphone } from 'lucide-react';

export interface BasketLegView {
  symbol: string;
  exchange: string;
  transaction_type: 'BUY' | 'SELL';
  quantity: number;
  order_type: 'LIMIT' | 'MARKET';
  price: number;
  product?: string;
}

export interface MobileRebalanceGatewayProps {
  handoffId: string;
  broker: string;
  planId: string;
  planHash: string;
  expiresAt: string;
  legs: BasketLegView[];
  formAction?: string;
  formFields?: { api_key: string; data: string };
  isTwoStage?: boolean;
  currentStage?: 1 | 2;
  projectedCredit?: number;
  availableCash?: number;
  shortfall?: number;
}

export function MobileRebalanceGateway({
  handoffId,
  broker,
  planId,
  planHash,
  expiresAt,
  legs,
  formAction,
  formFields,
  isTwoStage = false,
  currentStage = 1,
  projectedCredit = 0,
  shortfall = 0,
}: MobileRebalanceGatewayProps) {
  const [secondsRemaining, setSecondsRemaining] = useState<number>(0);
  const [isExpired, setIsExpired] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const cleanupLaunchRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      if (cleanupLaunchRef.current) {
        cleanupLaunchRef.current();
        cleanupLaunchRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const target = new Date(expiresAt).getTime();
    const updateCountdown = () => {
      const now = Date.now();
      const diff = Math.floor((target - now) / 1000);
      if (diff <= 0) {
        setSecondsRemaining(0);
        setIsExpired(true);
      } else {
        setSecondsRemaining(diff);
      }
    };

    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  const sellLegs = legs.filter((l) => l.transaction_type === 'SELL');
  const buyLegs = legs.filter((l) => l.transaction_type === 'BUY');
  const grossSellValue = sellLegs.reduce((sum, l) => sum + l.quantity * l.price, 0);
  const grossBuyValue = buyLegs.reduce((sum, l) => sum + l.quantity * l.price, 0);

  const formatMinutes = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const s = sec % 60;
    return `${mins}:${s.toString().padStart(2, '0')}`;
  };

  const handleLaunchBroker = (e: React.FormEvent) => {
    setLaunchError(null);
    const brokerLower = broker.toLowerCase();

    // If Zerodha Kite with form action, let form submit naturally to review endpoint
    if (formAction && formFields && (brokerLower.includes('kite') || brokerLower.includes('zerodha'))) {
      setLaunching(true);
      return;
    }

    e.preventDefault();
    const isMobile = typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

    if (brokerLower.includes('dhan')) {
      setLaunching(true);
      const mobileScheme = 'dhan://orders?open=true';
      const webFallback = 'https://web.dhan.co';

      if (isMobile) {
        cleanupLaunchRef.current?.();
        let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
        const handleVisibilityChange = () => {
          if (document.hidden && fallbackTimer) {
            clearTimeout(fallbackTimer);
            fallbackTimer = null;
            setLaunching(false);
          }
        };
        document.addEventListener('visibilitychange', handleVisibilityChange, { once: true });
        window.location.href = mobileScheme;

        fallbackTimer = setTimeout(() => {
          if (!document.hidden) {
            window.location.href = webFallback;
          }
          setLaunching(false);
        }, 1800);

        cleanupLaunchRef.current = () => {
          if (fallbackTimer) clearTimeout(fallbackTimer);
          document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
      } else {
        window.open(webFallback, '_blank');
        setLaunching(false);
      }
    } else if (brokerLower.includes('upstox')) {
      setLaunching(true);
      const mobileScheme = 'upstox://orders';
      const webFallback = 'https://pro.upstox.com';

      if (isMobile) {
        cleanupLaunchRef.current?.();
        let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
        const handleVisibilityChange = () => {
          if (document.hidden && fallbackTimer) {
            clearTimeout(fallbackTimer);
            fallbackTimer = null;
            setLaunching(false);
          }
        };
        document.addEventListener('visibilitychange', handleVisibilityChange, { once: true });
        window.location.href = mobileScheme;

        fallbackTimer = setTimeout(() => {
          if (!document.hidden) {
            window.location.href = webFallback;
          }
          setLaunching(false);
        }, 1800);

        cleanupLaunchRef.current = () => {
          if (fallbackTimer) clearTimeout(fallbackTimer);
          document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
      } else {
        window.open(webFallback, '_blank');
        setLaunching(false);
      }
    } else if (brokerLower.includes('kite') || brokerLower.includes('zerodha')) {
      // Kite without publisher API key
      window.open('https://kite.zerodha.com', '_blank');
      setLaunching(false);
    } else {
      setLaunchError(`Direct deep-link is not supported for ${broker}. Please review the order legs and enter manually.`);
      setLaunching(false);
    }
  };

  const brokerLabel = broker.toLowerCase().includes('kite') || broker.toLowerCase().includes('zerodha')
    ? 'Zerodha Kite'
    : broker.toLowerCase().includes('dhan')
    ? 'Dhan'
    : broker.toLowerCase().includes('upstox')
    ? 'Upstox Pro'
    : broker;

  return (
    <div className="min-h-screen bg-[#07090e] text-[#f1f5f9] flex items-center justify-center p-4 sm:p-6 font-sans">
      <div className="w-full max-w-2xl bg-[#0d121d] border border-[#1e293b] rounded-2xl p-6 sm:p-8 shadow-2xl">
        {/* Header Badges */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-6 border-b border-[#1e293b]">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs font-sans font-semibold uppercase tracking-wider text-emerald-400">
              Non-Custodial Review Gateway
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs font-sans">
            <Clock className="w-4 h-4 text-slate-400" />
            {isExpired ? (
              <span className="text-rose-400 font-bold">Proposal Expired</span>
            ) : (
              <span className="text-amber-400 font-bold">Expires in {formatMinutes(secondsRemaining)}</span>
            )}
          </div>
        </div>

        {/* Title & Stage Notice */}
        <div className="mt-6 mb-6">
          <div className="inline-block px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-semibold uppercase tracking-wide mb-3">
            {brokerLabel} &bull; Cash Equities &amp; ETFs Only
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            {isTwoStage ? `Stage ${currentStage} of 2: ${currentStage === 1 ? 'Sell Holdings' : 'Deploy Proceeds'}` : 'Review & Authorize Rebalance'}
          </h1>
          <p className="mt-2 text-sm text-slate-400 leading-relaxed">
            {isTwoStage && currentStage === 1
              ? 'Stage 1 executes your divestment legs. Released intraday sale margin depends on your broker\u2019s margin and settlement policy to fund Stage 2 purchases.'
              : isTwoStage && currentStage === 2
              ? 'Stage 2 deploys your released sale margin into new target ETF and equity holdings.'
              : 'Review your exact LIMIT/CNC basket below. Once confirmed, you will be redirected into your broker app to swipe and execute.'}
          </p>
        </div>

        {/* Order Legs Table */}
        <div className="overflow-x-auto rounded-xl border border-[#1e293b] bg-[#07090e]/60 mb-6">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-[#111827] text-slate-400 uppercase text-[11px] font-sans tracking-wider border-b border-[#1e293b]">
              <tr>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Symbol</th>
                <th className="py-3 px-4">Qty</th>
                <th className="py-3 px-4">Limit Price</th>
                <th className="py-3 px-4 text-right">Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1e293b]/60">
              {legs.map((leg, idx) => {
                const isBuy = leg.transaction_type === 'BUY';
                const total = leg.quantity * leg.price;
                return (
                  <tr key={`${leg.symbol}-${idx}`} className="hover:bg-[#111827]/40 transition-colors">
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider ${
                          isBuy
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                        }`}
                      >
                        {leg.transaction_type}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-semibold text-white">
                      {leg.symbol}
                      <span className="ml-1.5 text-[10px] text-slate-400 uppercase font-sans">{leg.exchange}</span>
                    </td>
                    <td className="py-3 px-4 font-sans">{leg.quantity}</td>
                    <td className="py-3 px-4 font-sans">&#8377;{leg.price.toFixed(2)}</td>
                    <td className="py-3 px-4 font-sans font-medium text-right text-white">
                      &#8377;{total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Financial Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-[#111827]/50 border border-[#1e293b] mb-6 font-sans text-xs">
          <div>
            <div className="text-slate-400 text-[11px]">Gross Sell Value</div>
            <div className="text-rose-400 font-bold text-sm sm:text-base mt-0.5">
              &#8377;{grossSellValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
          </div>
          <div>
            <div className="text-slate-400 text-[11px]">Gross Buy Value</div>
            <div className="text-emerald-400 font-bold text-sm sm:text-base mt-0.5">
              &#8377;{grossBuyValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
          </div>
          {isTwoStage && projectedCredit > 0 && (
            <div className="col-span-2 sm:col-span-1">
              <div className="text-slate-400 text-[11px]">Projected Released Margin</div>
              <div className="text-blue-400 font-bold text-sm sm:text-base mt-0.5">
                &#8377;{projectedCredit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
            </div>
          )}
        </div>

        {shortfall > 0 && (
          <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs mb-6">
            <AlertCircle className="w-5 h-5 flex-shrink-0 text-amber-400 mt-0.5" />
            <div>
              <div className="font-bold text-amber-200">Additional Funds Required: &#8377;{shortfall.toFixed(2)}</div>
              <p className="mt-1 text-slate-300 leading-normal">
                Your target purchase value exceeds available capital. Please top up funds in your broker account before executing Stage 2.
              </p>
            </div>
          </div>
        )}

        {launchError && (
          <div className="flex items-start gap-3 p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs mb-6">
            <AlertCircle className="w-5 h-5 flex-shrink-0 text-rose-400 mt-0.5" />
            <div className="leading-relaxed">{launchError}</div>
          </div>
        )}

        {/* Regulatory Banner */}
        <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 text-[11px] text-slate-400 mb-6">
          <ShieldCheck className="w-4 h-4 flex-shrink-0 text-emerald-400 mt-0.5" />
          <p className="leading-relaxed">
            <strong className="text-slate-200">Non-Custodial Execution Notice:</strong> Crucible never executes trades on your account or touches client funds. Orders are strictly LIMIT/CNC Demat Cash Equities and ETFs. You review and execute each leg in your broker terminal.
          </p>
        </div>

        {/* Action Button & Form */}
        {formAction && formFields ? (
          <form
            id="broker-basket-form"
            method="POST"
            action={`/api/portfolio/baskets/review/${handoffId}`}
            onSubmit={handleLaunchBroker}
          >
            <input type="hidden" name="plan_hash" value={planHash} />
            <input type="hidden" name="form_fields" value={JSON.stringify(formFields)} />

            <button
              type="submit"
              disabled={isExpired || launching}
              className={`w-full py-4 px-6 rounded-xl font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-all shadow-lg ${
                isExpired
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-emerald-500/20 cursor-pointer active:scale-[0.99]'
              }`}
            >
              <Smartphone className="w-5 h-5" />
              <span>{launching ? 'Launching Broker...' : `Continue to ${brokerLabel} App`}</span>
              <ArrowRight className="w-4 h-4 ml-1" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={handleLaunchBroker}
            disabled={isExpired || launching}
            className={`w-full py-4 px-6 rounded-xl font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-all shadow-lg ${
              isExpired
                ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                : 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-emerald-500/20 cursor-pointer active:scale-[0.99]'
            }`}
          >
            <Smartphone className="w-5 h-5" />
            <span>{launching ? 'Opening App...' : `Open in ${brokerLabel} App`}</span>
            <ExternalLink className="w-4 h-4 ml-1" />
          </button>
        )}

        {/* Footer Meta */}
        <div className="mt-4 text-center">
          <span className="text-[10px] text-slate-500 font-sans">
            Plan ID: {planId} &bull; Hash: {planHash.slice(0, 16)}...
          </span>
        </div>
      </div>
    </div>
  );
}
