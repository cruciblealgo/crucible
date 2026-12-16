"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check } from "lucide-react";
import { ArrowReveal } from "@/components/landing/ArrowReveal";
import { FlipPill, useFlipPill } from "@/components/landing/FlipPill";
import { LandingReveal } from "@/components/landing/LandingReveal";

type MarketId = "us" | "india";

interface OrderRow {
  symbol: string;
  action: "BUY" | "CNC";
  quantity: string;
  value: string;
}

interface Market {
  id: MarketId;
  label: string;
  fee: string;
  orders: readonly OrderRow[];
}

const MARKETS: readonly Market[] = [
  {
    id: "us",
    label: "US · Alpaca",
    fee: "$0.00",
    orders: [
      { symbol: "NVDA", action: "BUY", quantity: "25", value: "$3,412.50" },
      { symbol: "MSFT", action: "BUY", quantity: "8", value: "$3,380.00" },
    ],
  },
  {
    id: "india",
    label: "India · Zerodha / Dhan",
    fee: "₹0.00",
    orders: [
      { symbol: "RELIANCE", action: "CNC", quantity: "14", value: "₹41,195.00" },
      { symbol: "TCS", action: "CNC", quantity: "6", value: "₹24,180.00" },
    ],
  },
];

const BROKER_GROUPS = [
  {
    id: "global",
    label: "US & Global",
    brokers: ["Alpaca Markets"],
  },
  {
    id: "india",
    label: "India",
    brokers: ["Zerodha Kite", "DhanHQ", "Alpaca Markets"],
  },
] as const;

const STATE_TRANSITION = { duration: 0.22, ease: [0.16, 1, 0.3, 1] as const };

export function ExecuteShowcase() {
  const shouldReduceMotion = useReducedMotion();
  const { groupRef: marketGroupRef, flipId, updateWithFlip } = useFlipPill();
  const [marketId, setMarketId] = useState<MarketId>("us");
  const [isRouted, setIsRouted] = useState(false);
  const market = MARKETS.find((item) => item.id === marketId) ?? MARKETS[0];

  const selectMarket = (nextMarket: MarketId) => {
    if (nextMarket === marketId) return;
    updateWithFlip(() => {
      setMarketId(nextMarket);
      setIsRouted(false);
    });
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <LandingReveal direction="left" className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#111114] lg:col-span-7">
        <div className="flex flex-col gap-4 border-b border-white/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div ref={marketGroupRef} role="group" aria-label="Order routing market" className="grid grid-cols-1 gap-1 min-[420px]:grid-cols-2 sm:flex">
            {MARKETS.map((item) => {
              const isActive = item.id === market.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => selectMarket(item.id)}
                  className={`relative isolate min-h-11 cursor-pointer whitespace-nowrap rounded-md border border-transparent px-3 py-2 text-left text-[11px] font-medium transition-colors sm:min-h-9 sm:text-center ${
                    isActive
                      ? "text-[#F59E0B]"
                      : "text-[#A1A1AA] hover:border-white/10 hover:text-white"
                  }`}
                >
                  {isActive && <FlipPill flipId={flipId} className="rounded-md border border-[#F59E0B]/50 bg-[#F59E0B]/10" />}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </div>

          <span className="inline-flex w-fit shrink-0 items-center gap-2 rounded-md border border-white/10 px-2.5 py-2 font-sans text-[9px] tabular-nums text-[#A1A1AA]">
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full bg-[#F59E0B] motion-reduce:animate-none ${isRouted ? "" : "animate-pulse"}`}
            />
            NON-CUSTODIAL · OAUTH
          </span>
        </div>

        <div className="flex flex-1 flex-col p-6">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={market.id}
              className="flex flex-1 flex-col"
              initial={{ opacity: 0, y: shouldReduceMotion ? 0 : 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: shouldReduceMotion ? 0 : -4 }}
              transition={STATE_TRANSITION}
            >
              <div className="hidden grid-cols-[minmax(0,1.2fr)_0.7fr_0.55fr_1fr] gap-4 border-b border-white/10 pb-3 font-sans text-[10px] tabular-nums tracking-[-0.03em] text-[#8E8E96] sm:grid">
                <span>SYMBOL</span>
                <span>ACTION</span>
                <span>QTY</span>
                <span className="text-right">EST. VALUE</span>
              </div>

              <ul aria-label={`${market.label} order basket`}>
                {market.orders.map((order) => (
                  <li
                    key={order.symbol}
                    className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 border-b border-white/10 py-4 font-sans tabular-nums last:border-b-0 sm:grid-cols-[minmax(0,1.2fr)_0.7fr_0.55fr_1fr] sm:items-center sm:gap-y-0"
                  >
                    <span className="col-start-1 row-start-1 text-sm text-white">{order.symbol}</span>
                    <span className="col-start-1 row-start-2 text-xs text-[#A1A1AA] sm:col-start-2 sm:row-start-1 sm:text-sm sm:text-white">
                      {order.action}
                    </span>
                    <span className="col-start-2 row-start-2 text-right text-xs text-[#A1A1AA] sm:col-start-3 sm:row-start-1 sm:text-left sm:text-sm sm:text-white">
                      {order.quantity} QTY
                    </span>
                    <span className="col-start-2 row-start-1 text-right text-sm text-white sm:col-start-4">
                      {order.value}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-4 font-sans text-[10px] tabular-nums text-[#A1A1AA] sm:text-xs">
                <span className="whitespace-nowrap">AUM FEE: {market.fee}</span>
                <span className="whitespace-nowrap">CUSTODY: YOUR BROKER</span>
              </div>

              <div className="mt-auto min-h-11 pt-6">
                <AnimatePresence mode="wait" initial={false}>
                  {isRouted ? (
                    <motion.div
                      key="routed"
                      role="status"
                      initial={{ opacity: 0, y: shouldReduceMotion ? 0 : 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: shouldReduceMotion ? 0 : -4 }}
                      transition={STATE_TRANSITION}
                      className="flex flex-col gap-3 min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between"
                    >
                      <div className="flex items-start gap-2 text-[#F59E0B]">
                        <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                        <span className="font-sans text-[11px] leading-5 tabular-nums sm:text-xs">
                          2FA Approved · Order Routed via Broker API
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsRouted(false)}
                        className="min-h-11 shrink-0 cursor-pointer self-start text-xs font-medium text-[#A1A1AA] underline decoration-white/20 underline-offset-4 transition-colors hover:text-white min-[420px]:self-auto sm:min-h-9"
                      >
                        Reset
                      </button>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="idle"
                      initial={{ opacity: 0, y: shouldReduceMotion ? 0 : 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: shouldReduceMotion ? 0 : -4 }}
                      transition={STATE_TRANSITION}
                      className="flex flex-col gap-3 min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between"
                    >
                      <p className="text-xs leading-5 text-[#8E8E96]">Simulation only · no live order is submitted.</p>
                      <button
                        type="button"
                        onClick={() => setIsRouted(true)}
                        className="inline-flex min-h-11 shrink-0 cursor-pointer self-start items-center gap-2 rounded-md bg-white px-4 py-2 text-sm font-medium text-[#08080A] transition-colors hover:bg-[#E4E4E7] min-[420px]:self-auto sm:min-h-9"
                      >
                        Simulate Route
                        <ArrowReveal className="h-3.5 w-3.5" />
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </LandingReveal>

      <LandingReveal direction="right" className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#111114] p-6 lg:col-span-5">
        <div>
          <h3 className="text-sm font-medium text-white">Connected brokers</h3>
          <div className="mt-6 space-y-6">
            {BROKER_GROUPS.map((group) => (
              <section key={group.id} aria-labelledby={`broker-group-${group.id}`}>
                <h4 id={`broker-group-${group.id}`} className="text-xs font-medium text-[#A1A1AA]">
                  {group.label}
                </h4>
                <ul className="mt-3 grid grid-cols-2 gap-x-4 border-t border-white/10">
                  {group.brokers.map((broker) => (
                    <li
                      key={broker}
                      className="flex min-h-11 items-center border-b border-white/10 py-2.5 text-xs leading-5 text-white/90"
                    >
                      {broker}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>

        <p className="mt-8 border-t border-white/10 pt-5 text-xs leading-5 text-[#8E8E96]">
          Direct REST &amp; WebSocket routing · User-authorized API tokens.
        </p>
      </LandingReveal>
    </div>
  );
}
