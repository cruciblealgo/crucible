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
    eyebrow: "1-CLICK MCP BUNDLE",
    name: "Claude & Cursor MCP",
    description: "Run all 23 quant, backtesting, and Tax-Loss Harvesting tools locally via stdio.",
    price: { USD: 0, INR: 0 },
    suffix: { USD: "/ forever (AGPL-3.0)", INR: "/ forever (AGPL-3.0)" },
    note: "100% Free & Open Source",
    metrics: [["MCP TOOLS", "23 Unlocked"], ["BROKERS", "US + India"], ["MODE", "Paper Safe"]],
    features: (currency) => [
      "All 23 Institutional MCP Tools Unlocked ($0)",
      currency === "USD"
        ? "BYOK Non-Custodial (Alpaca, Tradier, Public.com, IBKR)"
        : "BYOK Non-Custodial (Zerodha, Dhan, Upstox, Kotak, AngelOne)",
      "US 30-Day Wash-Sale & Tax-Loss Harvesting Preview",
      "1-Click crucible.mcpb for Claude Desktop",
      "Native .cursor-plugin & .claude-plugin Support",
      "Zero Telemetry & Zero Hosted Paywalls",
    ],
    cta: () => "Download crucible.mcpb",
    href: () => "https://github.com/cruciblealgo/crucible/releases/latest/download/crucible.mcpb",
  },
  {
    id: "pro",
    eyebrow: "RECOMMENDED · OPEN SOURCE",
    name: "Crucible Studio (Full Stack)",
    description: "Every Pro & Institutional feature unlocked—run locally via Docker or on your own cloud.",
    price: { USD: 0, INR: 0 },
    previousPrice: { USD: "$29", INR: "₹999" },
    suffix: { USD: "/ forever (AGPL-3.0)", INR: "/ forever (AGPL-3.0)" },
    note: "Institutional tier unlocked for everyone",
    metrics: [["TIER", "Institutional"], ["BOTS", "Unlimited"], ["WORKER", "24/7 Docker"]],
    features: (currency) => [
      "Full Institutional & RIA Quant Engine Unlocked",
      currency === "USD"
        ? "Live & Paper Routing (Alpaca, Tradier, Public.com, IBKR)"
        : "Live & Paper Routing (Zerodha, Dhan, Upstox, Kotak)",
      "Systematic Portfolio Rebalance & Drift Corridors",
      "Full Python & Pine Script Source Code Export",
      "Deflated Sharpe (DSR), Overfit Shield (PBO) & HRP",
      "BYOK AI (Free NVIDIA NIM, OpenAI, Anthropic, Gemini, Ollama)",
      "24/7 Headless Algo Worker (Docker, Render, Railway, EC2)",
    ],
    cta: () => "Launch Crucible Studio",
    href: () => "/builder",
  },
  {
    id: "institutional",
    eyebrow: "ADVISOR & DESK UNLOCKED",
    name: "RIA & Multi-Portfolio",
    description: "Multi-portfolio rebalancing, TCA slippage, and audit exports—now 100% free & open source.",
    price: { USD: 0, INR: 0 },
    previousPrice: { USD: "$199", INR: "₹4,999" },
    suffix: { USD: "/ forever (AGPL-3.0)", INR: "/ forever (AGPL-3.0)" },
    note: "0% AUM fee · 0% SaaS fee",
    metrics: [["TIER", "Institutional"], ["TCA", "Unlocked"], ["AUDIT", "SEBI / SEC"]],
    features: (currency) => [
      "Multi-Portfolio Rebalancing & Client Consent Links",
      "Universal CSV Importer (Excel, Orion, iRebal, MProfit, Kite)",
      currency === "USD"
        ? "Direct API Routing (Alpaca, Tradier, Public, Schwab & IBKR)"
        : "Direct API Routing (Zerodha, Dhan, Upstox, Fyers, Angel One, Kotak Neo, Shoonya)",
      "Timestamped Client Consent Audit CSV Exports (SEBI / SEC)",
      "Real TCA Slippage Analysis & HRP Allocation",
      "Self-Host on Your Own AWS EC2, VPS, or Laptop",
      "Full AGPL-3.0 Source Code on GitHub",
    ],
    cta: () => "View Source on GitHub",
    href: () => "https://github.com/cruciblealgo/crucible",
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
            100% Free &amp; Open Source (AGPL-3.0)
          </h2>
          <p className="mt-4 text-base leading-relaxed text-[#A1A1AA]">
            Every Institutional, RIA, Tax-Loss Harvesting, and 23-tool MCP capability is unlocked for everyone—zero paywalls, zero AUM fees.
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
