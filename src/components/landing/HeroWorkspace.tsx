"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useRef } from "react";
import { gsap } from "gsap";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { getEquityPoints, toAreaPath, toLinePath } from "@/components/landing/equityCurve";

export type HeroPresetId = "nvda" | "reliance" | "portfolio";

export interface HeroPreset {
  id: HeroPresetId;
  label: string;
  prompt: string;
  instrument: string;
  rules: ReadonlyArray<{ label: string; value: string }>;
  kpis: ReadonlyArray<{ label: string; value: string; positive?: boolean }>;
  equity: readonly number[];
}

export const HERO_PRESETS: readonly HeroPreset[] = [
  {
    id: "nvda",
    label: "NVDA 20 EMA Swing",
    prompt: "Buy NVDA on a 20 EMA pullback with a 3% stop loss and a 7% profit target",
    instrument: "NASDAQ:NVDA · 1D",
    rules: [
      { label: "ENTRY SIGNAL", value: "Close > 20 EMA · pullback ≤ 1.5%" },
      { label: "RISK GUARDRAIL", value: "3% stop · 7% profit target" },
      { label: "POSITION SIZING", value: "2% account risk / trade" },
      { label: "EXECUTION MODE", value: "Next open · Market" },
    ],
    kpis: [
      { label: "3Y RETURN", value: "+84.6%", positive: true },
      { label: "SHARPE", value: "1.42" },
      { label: "MAX DD", value: "−12.8%" },
      { label: "WIN RATE", value: "58.4%" },
    ],
    equity: [0, 4.2, 2.8, 9.6, 14.2, 12.4, 22.8, 28.4, 26.1, 39.8, 48.2, 45.6, 61.4, 70.8, 77.2, 84.6],
  },
  {
    id: "reliance",
    label: "RELIANCE Trend Pullback",
    prompt: "Buy RELIANCE on a 20 EMA trend pullback with a 3% stop loss and a 7% profit target",
    instrument: "NSE:RELIANCE · 1D",
    rules: [
      { label: "ENTRY SIGNAL", value: "Close > 50 EMA · 20 EMA pullback" },
      { label: "RISK GUARDRAIL", value: "3% stop · 7% profit target" },
      { label: "POSITION SIZING", value: "1.5% account risk / trade" },
      { label: "EXECUTION MODE", value: "NSE next open · Limit" },
    ],
    kpis: [
      { label: "3Y RETURN", value: "+62.8%", positive: true },
      { label: "SHARPE", value: "1.18" },
      { label: "MAX DD", value: "−14.2%" },
      { label: "WIN RATE", value: "55.6%" },
    ],
    equity: [0, 3.4, 7.8, 6.2, 12.6, 18.4, 15.8, 24.2, 29.6, 27.4, 38.8, 43.2, 41.6, 52.4, 58.2, 62.8],
  },
  {
    id: "portfolio",
    label: "60/25/15 Portfolio Mix",
    prompt: "Allocate 60% NIFTYBEES, 25% GOLDBEES, and 15% LIQUIDBEES with quarterly rebalancing at 5% drift",
    instrument: "MULTI-ASSET · QUARTERLY",
    rules: [
      { label: "ENTRY SIGNAL", value: "60/25/15 target allocation" },
      { label: "RISK GUARDRAIL", value: "Rebalance at 5% absolute drift" },
      { label: "POSITION SIZING", value: "NIFTYBEES / GOLDBEES / LIQUIDBEES" },
      { label: "EXECUTION MODE", value: "Quarterly · Whole units" },
    ],
    kpis: [
      { label: "3Y RETURN", value: "+38.4%", positive: true },
      { label: "SHARPE", value: "1.36" },
      { label: "MAX DD", value: "−9.6%" },
      { label: "WIN RATE", value: "68.2%" },
    ],
    equity: [0, 2.4, 4.8, 7.2, 6.6, 10.8, 13.4, 16.2, 15.4, 20.6, 24.2, 27.8, 26.9, 31.4, 35.2, 38.4],
  },
];

const CHART_WIDTH = 600;
const CHART_HEIGHT = 150;
const AXIS_LABELS = ["Q1", "Q2", "Q3", "Q4", "2025"];

function HeroEquityPath({ d }: { d: string }) {
  const pathRef = useRef<SVGPathElement>(null);

  useGSAP(() => {
    gsap.registerPlugin(DrawSVGPlugin, ScrollTrigger);

    const path = pathRef.current;
    if (!path) return;

    const motion = gsap.matchMedia();
    motion.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(path, {
        drawSVG: 0,
        duration: 1.3,
        ease: "power2.out",
        scrollTrigger: {
          trigger: path,
          start: "top 90%",
          once: true,
        },
      });
    });
    motion.add("(prefers-reduced-motion: reduce)", () => {
      gsap.set(path, { drawSVG: "100%" });
    });

    return () => motion.revert();
  }, { scope: pathRef });

  return (
    <path
      ref={pathRef}
      d={d}
      fill="none"
      stroke="#FFFFFF"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      vectorEffect="non-scaling-stroke"
    />
  );
}

export function HeroWorkspace({ preset }: { preset: HeroPreset }) {
  const shouldReduceMotion = useReducedMotion();
  const points = getEquityPoints(preset.equity, {
    width: CHART_WIDTH,
    height: CHART_HEIGHT,
    max: Math.max(...preset.equity) * 1.08,
    paddingY: 8,
  });
  const linePath = toLinePath(points);
  const areaPath = toAreaPath(points, CHART_HEIGHT);
  const transition = shouldReduceMotion
    ? { duration: 0 }
    : { duration: 0.22, ease: [0.16, 1, 0.3, 1] as const };

  return (
    <div className="min-h-[440px] w-full overflow-hidden rounded-xl border border-white/10 bg-[#111114] text-left">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={preset.id}
          initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
          transition={transition}
          className="min-h-[440px]"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-white/[0.08] px-5 py-3">
            <p className="font-sans text-[10px] font-medium tabular-nums tracking-[-0.03em] text-[#D4D4D8] sm:text-xs">
              {preset.instrument}
            </p>
            <div className="flex items-center gap-2 font-sans text-[9px] tabular-nums text-[#A1A1AA] sm:text-[10px]">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#059669]" />
              <span>Deterministic IR · Ready</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:min-h-[394px] lg:grid-cols-12">
            <div className="border-b border-white/[0.08] p-6 lg:col-span-5 lg:border-b-0 lg:border-r">
              <dl className="border-t border-white/[0.08]">
                {preset.rules.map((rule) => (
                  <div key={rule.label} className="border-b border-white/[0.08] py-4 last:py-5">
                    <dt className="font-sans text-[9px] font-medium tracking-[0.1em] text-[#A1A1AA]">
                      {rule.label}
                    </dt>
                    <dd className="mt-2 break-words font-sans text-[11px] leading-5 tabular-nums text-[#E4E4E7]">
                      {rule.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="flex flex-col justify-between gap-10 p-6 lg:col-span-7">
              <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-white/[0.08] bg-white/[0.08] sm:grid-cols-4">
                {preset.kpis.map((kpi) => (
                  <div key={kpi.label} className="bg-[#111114] px-3 py-3.5">
                    <p className="font-sans text-[8px] font-medium tabular-nums tracking-[-0.03em] text-[#A1A1AA] sm:text-[9px]">
                      {kpi.label}
                    </p>
                    <p
                      className={`mt-2 font-sans text-base font-medium tabular-nums tracking-[-0.03em] sm:text-lg ${
                        kpi.positive ? "text-[#059669]" : "text-[#E4E4E7]"
                      }`}
                    >
                      {kpi.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="w-full">
                <svg
                  viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                  preserveAspectRatio="none"
                  className="block h-[150px] w-full"
                  role="img"
                  aria-label={`${preset.label} illustrative equity curve`}
                >
                  <defs>
                    <linearGradient id="hero-equity-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.12" />
                      <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path d={areaPath} fill="url(#hero-equity-fill)" />
                  <HeroEquityPath key={preset.id} d={linePath} />
                </svg>
                <div className="mt-3 grid grid-cols-5 font-sans text-[9px] tabular-nums text-[#A1A1AA]">
                  {AXIS_LABELS.map((label, index) => (
                    <span
                      key={label}
                      className={index === 0 ? "text-left" : index === AXIS_LABELS.length - 1 ? "text-right" : "text-center"}
                    >
                      {label}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}