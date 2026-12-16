"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { FlipPill, useFlipPill } from "@/components/landing/FlipPill";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { CountryFlag } from "@/components/ui/CountryFlag";
import { useAuth } from "@/components/providers/AuthProvider";
import { useApp } from "@/context/AppContext";
import { triggerHaptic } from "@/lib/haptics";

type Currency = "USD" | "INR";
type TierKey = "starter" | "pro" | "institutional";

type PricingTier = {
  id: TierKey;
  eyebrow: string;
  name: string;
  description: string;
  price: Record<Currency, number>;
  previousPrice?: Record<Currency, string>;
  suffix: Record<Currency, string>;
  note: string;
  metrics: Array<[string, string]>;
  features: (currency: Currency) => string[];
  cta: (currency: Currency) => string;
  href: (currency: Currency) => string;
};

const tiers: PricingTier[] = [
  {
    id: "starter",
    eyebrow: "STARTER TIER",
    name: "Starter",
    description: "For self-directed investors building and backtesting systematic setups.",
    price: { USD: 0, INR: 0 },
    suffix: { USD: "/ forever", INR: "/ forever" },
    note: "No card required",
    metrics: [["PROMPTS", "5 / day"], ["BROKERS", "1 Linked"], ["BACKTESTS", "1-Year"]],
    features: (currency) => [
      "5 AI Strategy & Rebalance Prompts / Day",
      currency === "USD"
        ? "1 Live Account Free Forever (Personal or Trial Client)"
        : "1 Live Account Free Forever (Zerodha, Dhan)",
      currency === "USD"
        ? "BYOB Non-Custodial (Alpaca, Tradier & Public.com)"
        : "Consent-Gated Pre-Trade Basket Validation",
      "3-Month & 1-Year Corporate-Action Backtests",
      "Strategy Survival Grade & Overfit Warnings",
      currency === "USD"
        ? "Pre-Trade Daily Loss Limits & FINRA PDT Guard"
        : "Pre-Trade Daily Loss Limits & Capital Guards",
    ],
    cta: () => "Start Free",
    href: () => "/builder",
  },
  {
    id: "pro",
    eyebrow: "FOUNDING DESK RATE",
    name: "Pro Trader",
    description: "Full live broker execution routing, portfolio rebalancing, and source export.",
    price: { USD: 29, INR: 999 },
    previousPrice: { USD: "$79", INR: "₹2,999" },
    suffix: { USD: "/ month", INR: "/ mo (+18% GST)" },
    note: "Founding member pricing",
    metrics: [["PROMPTS", "30 / day"], ["LIVE BOT", "1 Active"], ["REBALANCE", "Unlimited"]],
    features: (currency) => [
      "30 AI Strategy & Rebalance Prompts / Day",
      currency === "USD"
        ? "Live Execution Routing (Alpaca, Tradier & Public.com)"
        : "Live Execution Routing (Zerodha, Dhan)",
      "Systematic Portfolio Rebalance & Drift Corridors",
      "Full Python & Pine Script Source Code Export",
      "Statutory Brokerage, STT & Slippage Backtesting",
      "Deflated Sharpe (DSR) & Overfit Shield (PBO)",
      currency === "USD"
        ? "FINRA Rule 4210 $25,000 PDT Account Safeguards"
        : "1-Click Emergency Kill Switch & Loss Circuit Breakers",
    ],
    cta: (currency) => currency === "USD" ? "Upgrade to Pro ($29 / mo)" : "Upgrade to Pro (₹999 / mo)",
    href: (currency) => `/checkout?plan=pro&currency=${currency}`,
  },
  {
    id: "institutional",
    eyebrow: "REGISTERED ADVISOR DESK",
    name: "Advisor & Desk",
    description: "For registered RIAs & SEBI RAs (separate compliance onboarding) — multi-client rebalancing with branded consent links.",
    price: { USD: 199, INR: 4999 },
    previousPrice: { USD: "$399", INR: "₹9,999" },
    suffix: { USD: "/ month", INR: "/ mo (+18% GST)" },
    note: "Flat SaaS fee — 0% AUM fee",
    metrics: [["CLIENTS", "10+ Slots"], ["PROMPTS", "80 / day"], ["AUDIT", "SEBI / SEC"]],
    features: (currency) => [
      "10+ Client Portfolios with Per-Client Rebalance Strategies",
      "Universal CSV Importer (Excel, Orion, iRebal, MProfit, Kite)",
      currency === "USD"
        ? "Direct API Routing (Alpaca, Tradier & Public.com)"
        : "Branded 1-Click Client Consent Links (Zerodha, Dhan)",
      "Timestamped Client Consent Audit CSV Exports (SEBI / BASL / SEC)",
      "80 AI Strategy & Copilot Prompts / Day + 10 Paper Bots",
      "Deflated Sharpe (DSR), Overfit Shield (PBO) & Real TCA Slippage",
      "Firm White-Label Header (Your Firm Name, Logo & Reg #)",
    ],
    cta: (currency) => currency === "USD" ? "Start Advisor Desk ($199 / mo)" : "Start Advisor Desk (₹4,999 / mo)",
    href: (currency) => `/checkout?plan=institutional&currency=${currency}`,
  },
];

export function PricingSection() {
  const { user, tier: activeTier } = useAuth();
  const { marketRegime } = useApp();
  const { groupRef: currencyGroupRef, flipId, updateWithFlip } = useFlipPill();
  const [manualCurrency, setManualCurrency] = useState<Currency | null>(null);
  const pricingCurrency: Currency = manualCurrency ?? (marketRegime === "INDIA" ? "INR" : "USD");

  return (
    <section id="pricing" className="scroll-mt-20 overflow-x-clip border-t border-white/10 bg-[#08080A] px-6 py-32 text-white md:px-12">
      <div className="mx-auto max-w-[1440px]">
        <div className="mx-auto mb-12 max-w-3xl text-center">
          <h2 className="text-3xl font-medium tracking-[-0.035em] text-white sm:text-5xl sm:leading-[1.04]">
            Simple, flat software pricing
          </h2>
          <p className="mt-4 text-base leading-relaxed text-[#A1A1AA]">
            Pay a transparent SaaS fee. Never share profits or pay AUM commissions.
          </p>

          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <div ref={currencyGroupRef} className="inline-flex rounded-lg border border-white/[0.08] bg-[#111114] p-1">
              {(["USD", "INR"] as const).map((currency) => (
                <button
                  key={currency}
                  type="button"
                  aria-pressed={pricingCurrency === currency}
                  onClick={() => {
                    triggerHaptic("selection");
                    updateWithFlip(() => setManualCurrency(currency));
                  }}
                  className={`relative isolate flex items-center gap-2 rounded-md px-4 py-1.5 text-xs font-medium transition-colors ${
                    pricingCurrency === currency
                      ? "text-[#08080A]"
                      : "text-[#A1A1AA] hover:text-white"
                  }`}
                >
                  {pricingCurrency === currency && <FlipPill flipId={flipId} className="rounded-md bg-white" />}
                  <span className="relative z-10 flex items-center gap-2">
                    <CountryFlag country={currency === "USD" ? "US" : "IN"} className="h-3 w-4 rounded-[2px]" />
                    <span>{currency === "USD" ? "USD ($) · US & Global" : "INR (₹) · India"}</span>
                  </span>
                </button>
              ))}
            </div>
            <span className="text-xs font-medium text-[#8E8E96]">
              Auto-detected: {pricingCurrency === "USD" ? "US / Global" : "India Region"}
            </span>
          </div>
        </div>

        <div className="mx-auto grid max-w-6xl grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
          {tiers.map((tier) => {
            const isHighlighted = tier.id === "pro";
            const isCurrentPlan = Boolean(user && activeTier === tier.id);

            return (
              <article
                key={tier.id}
                id={tier.id === "starter" ? undefined : `pricing-${tier.id}`}
                className={`flex flex-col justify-between rounded-2xl border p-6 sm:p-8 ${
                  isHighlighted
                    ? "border-white/25 border-t-white/60 bg-[#08080A] text-white"
                    : "border-white/[0.08] bg-[#111114] text-white"
                }`}
              >
                <div>
                  <div className="mb-3 flex h-6 items-center justify-between">
                    <span
                      className={`whitespace-nowrap font-sans text-[10px] font-medium uppercase tracking-[0.08em] ${
                        isHighlighted
                          ? "rounded-md bg-white/[0.06] border border-white/10 px-2.5 py-1 text-white/80"
                          : "text-[#8E8E96]"
                      }`}
                    >
                      {tier.eyebrow}
                    </span>
                  </div>
                  <h3 className="text-xl font-semibold tracking-[-0.03em] text-white">
                    {tier.name}
                  </h3>
                  <p className={`mt-1.5 min-h-[42px] text-sm leading-relaxed ${isHighlighted ? "text-white/70" : "text-[#A1A1AA]"}`}>
                    {tier.description}
                  </p>

                  <div className="mb-2 mt-5 flex items-baseline gap-2 font-sans tabular-nums tracking-[-0.03em]">
                    {tier.previousPrice && (
                      <span className={`text-sm line-through ${isHighlighted ? "text-white/40" : "text-[#8E8E96]"}`}>
                        {tier.previousPrice[pricingCurrency]}
                      </span>
                    )}
                    <span className="text-4xl font-medium tracking-[-0.03em] text-white">
                      <AnimatedNumber
                        key={`${tier.id}-${pricingCurrency}`}
                        value={tier.price[pricingCurrency]}
                        prefix={pricingCurrency === "USD" ? "$" : "₹"}
                        locales={pricingCurrency === "USD" ? "en-US" : "en-IN"}
                        className="tracking-[-0.03em]"
                      />
                    </span>
                    <span className={`text-xs ${isHighlighted ? "text-white/50" : "text-[#A1A1AA]"}`}>
                      {tier.suffix[pricingCurrency]}
                    </span>
                  </div>
                  <div className={`mb-6 min-h-[18px] text-xs ${isHighlighted ? "text-white/50" : "text-[#8E8E96]"}`}>
                    {tier.note}
                  </div>

                  <div className="mb-6 grid grid-cols-3 gap-2 font-sans tabular-nums">
                    {tier.metrics.map(([label, value]) => (
                      <div
                        key={label}
                        className={`rounded-lg border p-2.5 text-center whitespace-nowrap ${
                          isHighlighted
                            ? "border-white/20 bg-white/[0.05]"
                            : "border-white/[0.08] bg-white/[0.03]"
                        }`}
                      >
                        <div className={`text-[9px] font-medium uppercase tracking-wider ${isHighlighted ? "text-white/50" : "text-[#8E8E96]"}`}>
                          {label}
                        </div>
                        <div className="mt-0.5 whitespace-nowrap text-xs font-medium text-white">
                          {value}
                        </div>
                      </div>
                    ))}
                  </div>

                  <ul className={`space-y-3 text-xs ${isHighlighted ? "text-white/70" : "text-[#A1A1AA]"}`}>
                    {tier.features(pricingCurrency).map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5">
                        <Check
                          className={`mt-0.5 h-4 w-4 shrink-0 ${isHighlighted ? "text-white" : "text-[#8E8E96]"}`}
                          strokeWidth={1.5}
                        />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {isCurrentPlan ? (
                  <div
                    className={`mt-8 flex w-full items-center justify-center gap-2 rounded-lg border py-2.5 text-center text-xs font-medium ${
                      isHighlighted
                        ? "border-white/20 bg-white/[0.05] text-white"
                        : "border-white/[0.16] bg-white/[0.06] text-white"
                    }`}
                  >
                    <Check className="h-4 w-4" strokeWidth={1.5} />
                    <span>Current Active Plan</span>
                  </div>
                ) : (
                  <Link
                    href={tier.href(pricingCurrency)}
                    prefetch={false}
                    className={`mt-8 flex w-full items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-center text-xs font-medium transition-colors ${
                      isHighlighted
                        ? "bg-white text-[#08080A] hover:bg-white/90"
                        : "border border-white/[0.16] text-white hover:border-white/[0.24] hover:bg-white/[0.04]"
                    }`}
                  >
                    <span>{tier.cta(pricingCurrency)}</span>
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </Link>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
