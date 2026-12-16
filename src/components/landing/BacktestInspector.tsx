"use client";

import { useCallback, useRef, useState, type KeyboardEvent } from "react";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { FlipPill, useFlipPill } from "@/components/landing/FlipPill";
import { getEquityPoints, toLinePath } from "@/components/landing/equityCurve";
import { LandingReveal } from "@/components/landing/LandingReveal";
import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { Draggable } from "gsap/Draggable";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { Flip } from "gsap/Flip";
import { InertiaPlugin } from "gsap/InertiaPlugin";
import { MorphSVGPlugin } from "gsap/MorphSVGPlugin";
import { ScrollTrigger } from "gsap/ScrollTrigger";

type StrategyId = "nvda" | "reliance" | "all-weather";
type ReturnMode = "gross" | "net";

interface BacktestStrategy {
  id: StrategyId;
  label: string;
  currency: "$" | "₹";
  friction: string;
  metrics: Record<ReturnMode, { totalReturn: number; cagr: number; maxDrawdown: number }>;
  dates: readonly string[];
  gross: readonly number[];
  net: readonly number[];
}

const DATES = [
  "Mar 2023",
  "Jun 2023",
  "Sep 2023",
  "Dec 2023",
  "Mar 2024",
  "Jun 2024",
  "Sep 2024",
  "Dec 2024",
  "Mar 2025",
  "Jun 2025",
  "Sep 2025",
  "Dec 2025",
] as const;

const STRATEGIES: readonly BacktestStrategy[] = [
  {
    id: "nvda",
    label: "NVDA",
    currency: "$",
    friction: "1,284",
    metrics: {
      gross: { totalReturn: 96.2, cagr: 25.2, maxDrawdown: -11.6 },
      net: { totalReturn: 84.6, cagr: 22.7, maxDrawdown: -12.8 },
    },
    dates: DATES,
    gross: [0, 7.4, 4.8, 18.6, 26.2, 34.8, 29.6, 48.4, 55.2, 69.8, 82.4, 96.2],
    net: [0, 6.6, 3.7, 16.8, 23.9, 31.4, 26.1, 43.7, 49.8, 62.7, 73.1, 84.6],
  },
  {
    id: "reliance",
    label: "RELIANCE",
    currency: "₹",
    friction: "18,420",
    metrics: {
      gross: { totalReturn: 74.3, cagr: 20.4, maxDrawdown: -13.1 },
      net: { totalReturn: 62.8, cagr: 17.6, maxDrawdown: -14.2 },
    },
    dates: DATES,
    gross: [0, 4.6, 9.8, 7.2, 16.4, 22.8, 19.6, 31.4, 38.8, 45.2, 57.6, 74.3],
    net: [0, 4, 8.5, 5.8, 14.3, 19.9, 16.8, 27.1, 33.6, 39.2, 49.4, 62.8],
  },
  {
    id: "all-weather",
    label: "All-Weather",
    currency: "$",
    friction: "642",
    metrics: {
      gross: { totalReturn: 45.6, cagr: 13.4, maxDrawdown: -8.9 },
      net: { totalReturn: 38.4, cagr: 11.5, maxDrawdown: -9.6 },
    },
    dates: DATES,
    gross: [0, 3.2, 5.8, 8.6, 12.4, 15.2, 18.9, 23.6, 27.8, 32.4, 38.6, 45.6],
    net: [0, 2.8, 5, 7.4, 10.6, 13, 16.1, 20, 23.7, 27.8, 32.9, 38.4],
  },
];

const CHART_WIDTH = 1000;
const CHART_HEIGHT = 220;
const CHART_BASELINE = 204;
const SCALE_PADDING_Y = 12;

function formatPercent(value: number): string {
  return `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(1)}%`;
}

function getChartPaths(strategy: BacktestStrategy) {
  const scale = {
    width: CHART_WIDTH,
    height: CHART_BASELINE,
    min: 0,
    max: Math.max(...strategy.gross) * 1.1,
    paddingY: SCALE_PADDING_Y,
  };

  return {
    grossPoints: getEquityPoints(strategy.gross, scale),
    netPoints: getEquityPoints(strategy.net, scale),
    grossPath: toLinePath(getEquityPoints(strategy.gross, scale)),
    netPath: toLinePath(getEquityPoints(strategy.net, scale)),
  };
}

function BacktestChart({ strategy, mode }: { strategy: BacktestStrategy; mode: ReturnMode }) {
  const chartRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);
  const netPathRef = useRef<SVGPathElement>(null);
  const grossPathRef = useRef<SVGPathElement>(null);
  const draggableRef = useRef<Draggable | null>(null);
  const strategyRef = useRef(strategy);
  const hasMountedRef = useRef(false);
  const initialPathsRef = useRef(getChartPaths(STRATEGIES[0]));
  const [scrubProgress, setScrubProgress] = useState(0);
  const [crosshairProgress, setCrosshairProgress] = useState(0);
  const [scrubIndex, setScrubIndex] = useState(0);

  strategyRef.current = strategy;

  const chartPaths = getChartPaths(strategy);
  const targetNetPath = chartPaths.netPath;
  const targetGrossPath = chartPaths.grossPath;

  const applyProgress = useCallback((progress: number) => {
    const clampedProgress = Math.min(1, Math.max(0, progress));
    const dateCount = strategyRef.current.dates.length;
    const nextIndex = Math.round(clampedProgress * (dateCount - 1));
    const handleWidth = handleRef.current?.offsetWidth ?? 0;
    const trackWidth = trackRef.current?.clientWidth ?? 0;
    const handleOffset = trackWidth > 0 ? (handleWidth / 2) / trackWidth : 0;
    const nextCrosshairProgress = clampedProgress * (1 - handleOffset) + handleOffset;

    setScrubProgress(clampedProgress);
    setCrosshairProgress(nextCrosshairProgress);
    setScrubIndex((currentIndex) => currentIndex === nextIndex ? currentIndex : nextIndex);
  }, []);

  const syncScrub = useCallback((instance: Draggable) => {
    const trackWidth = trackRef.current?.clientWidth ?? 0;
    const handleWidth = handleRef.current?.offsetWidth ?? 0;
    const maxX = Number.isFinite(instance.maxX) && instance.maxX > 0
      ? instance.maxX
      : Math.max(0, trackWidth - handleWidth);
    const currentX = Number.isFinite(instance.x) ? instance.x : 0;
    if (maxX <= 0) {
      applyProgress(0);
      return;
    }
    applyProgress(currentX / maxX);
  }, [applyProgress]);

  useGSAP(() => {
    gsap.registerPlugin(Flip, MorphSVGPlugin, Draggable, InertiaPlugin, DrawSVGPlugin, ScrollTrigger);

    const netPath = netPathRef.current;
    let revertDraw = () => {};
    if (netPath) {
      const motion = gsap.matchMedia();
      motion.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(netPath, {
          drawSVG: 0,
          duration: 1.3,
          ease: "power2.out",
          scrollTrigger: {
            trigger: netPath,
            start: "top 85%",
            once: true,
          },
        });
      });
      motion.add("(prefers-reduced-motion: reduce)", () => {
        gsap.set(netPath, { drawSVG: "100%" });
      });
      revertDraw = () => motion.revert();
    }

    const handle = handleRef.current;
    const track = trackRef.current;
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const draggables = handle && track
      ? Draggable.create(handle, {
          type: "x",
          bounds: track,
          inertia: !prefersReducedMotion,
          edgeResistance: 0.85,
          allowNativeTouchScrolling: true,
          onDrag: syncScrub,
          onThrowUpdate: syncScrub,
          onThrowComplete: syncScrub,
        })
      : [];

    draggableRef.current = draggables[0] ?? null;

    const applyTrackBounds = () => {
      if (!track || !handle || !draggableRef.current) return;
      const maxX = Math.max(0, track.clientWidth - handle.offsetWidth);
      draggableRef.current.applyBounds({ minX: 0, maxX });
    };
    applyTrackBounds();
    applyProgress(0);

    const resizeObserver = track
      ? new ResizeObserver(applyTrackBounds)
      : null;
    if (track) resizeObserver?.observe(track);

    return () => {
      resizeObserver?.disconnect();
      draggables.forEach((draggable) => draggable.kill());
      draggableRef.current = null;
      revertDraw();
    };
  }, { scope: chartRef, dependencies: [] });

  useGSAP(() => {
    const netPath = netPathRef.current;
    const grossPath = grossPathRef.current;
    if (!netPath || !grossPath) return;

    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      netPath.setAttribute("d", targetNetPath);
      grossPath.setAttribute("d", targetGrossPath);
      return;
    }

    gsap.to(netPath, {
      morphSVG: targetNetPath,
      duration: 0.65,
      ease: "power3.inOut",
      overwrite: "auto",
    });
    gsap.to(grossPath, {
      morphSVG: targetGrossPath,
      duration: 0.65,
      ease: "power3.inOut",
      overwrite: "auto",
    });
  }, { scope: chartRef, dependencies: [targetNetPath, targetGrossPath, mode] });

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    const handleElement = handleRef.current;
    const draggable = draggableRef.current;
    if (!track || !handleElement) return;

    let nextProgress = scrubProgress;
    if (event.key === "ArrowLeft") nextProgress = scrubProgress - 1 / (strategy.dates.length - 1);
    if (event.key === "ArrowRight") nextProgress = scrubProgress + 1 / (strategy.dates.length - 1);
    if (event.key === "Home") nextProgress = 0;
    if (event.key === "End") nextProgress = 1;
    if (nextProgress === scrubProgress) return;

    event.preventDefault();
    const maxX = draggable?.maxX ?? Math.max(0, track.clientWidth - handleElement.offsetWidth);
    gsap.set(handleElement, { x: Math.min(1, Math.max(0, nextProgress)) * maxX });
    applyProgress(nextProgress);
  };

  const activeNetPoint = chartPaths.netPoints[scrubIndex] ?? chartPaths.netPoints[0];
  const activeGrossReturn = strategy.gross[scrubIndex] ?? 0;
  const activeNetReturn = strategy.net[scrubIndex] ?? 0;
  const readoutTransform = scrubIndex <= 1
    ? "translateX(12px)"
    : scrubIndex >= strategy.dates.length - 2
      ? "translateX(calc(-100% - 12px))"
      : "translateX(-50%)";

  return (
    <div className="p-6">
      <p id="backtest-chart-instructions" className="sr-only">
        Drag the timeline handle or use the left and right arrow keys to inspect a date.
      </p>

      <div
        ref={chartRef}
        role="group"
        aria-label={`${strategy.label} gross and net equity curves`}
        aria-describedby="backtest-chart-instructions"
        className="relative"
      >
        <div className="relative h-[204px]">
          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            preserveAspectRatio="none"
            className="block h-full w-full overflow-visible"
            aria-hidden="true"
          >
            <line
              x1="0"
              x2={CHART_WIDTH}
              y1={CHART_BASELINE}
              y2={CHART_BASELINE}
              stroke="rgba(0,0,0,0.10)"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
            <path
              ref={grossPathRef}
              d={initialPathsRef.current.grossPath}
              fill="none"
              stroke="rgba(0,0,0,0.28)"
              strokeWidth="1.25"
              strokeDasharray="5 6"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            <path
              ref={netPathRef}
              d={initialPathsRef.current.netPath}
              fill="none"
              stroke="#08080A"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={crosshairProgress * CHART_WIDTH}
              x2={crosshairProgress * CHART_WIDTH}
              y1="0"
              y2={CHART_BASELINE}
              stroke="rgba(245,158,11,0.72)"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          </svg>

          <span
            aria-hidden="true"
            className="pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white bg-[#F59E0B]"
            style={{
              left: `${crosshairProgress * 100}%`,
              top: `${(activeNetPoint.y / CHART_HEIGHT) * 204}px`,
            }}
          />

          <div
            className="pointer-events-none absolute top-1 z-10 min-w-[164px] rounded-md border border-black/10 bg-white px-3 py-2.5 font-sans text-[10px] leading-4 tabular-nums text-[#08080A] shadow-[0_8px_24px_rgba(0,0,0,0.14)]"
            style={{
              left: `${crosshairProgress * 100}%`,
              transform: readoutTransform,
            }}
          >
            <p className="text-[#52525B]">{strategy.dates[scrubIndex]}</p>
            <div className="mt-1.5 flex items-center justify-between gap-5">
              <span className="text-[#52525B]">Gross</span>
              <span>{formatPercent(activeGrossReturn)}</span>
            </div>
            <div className="flex items-center justify-between gap-5">
              <span className="text-[#52525B]">Net</span>
              <span>{formatPercent(activeNetReturn)}</span>
            </div>
          </div>
        </div>

        <div
          ref={trackRef}
          className="relative mt-4 flex h-8 w-full select-none items-center touch-pan-y"
        >
          <div aria-hidden="true" className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-black/10" />
          <div aria-hidden="true" className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-between font-sans text-[9px] tabular-nums text-[#52525B]">
            {["2023", "2024", "2025", "2026"].map((year) => (
              <span key={year} className="relative flex h-8 items-end pt-1 first:items-start first:pt-0 last:items-end last:pt-1">
                <span className="absolute -top-1 left-0 h-1.5 w-px bg-black/15 first:left-0 last:left-auto last:-right-px" />
                {year}
              </span>
            ))}
          </div>

          <div
            ref={handleRef}
            role="slider"
            tabIndex={0}
            aria-label="Backtest timeline"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(scrubProgress * 100)}
            aria-valuetext={strategy.dates[scrubIndex]}
            onKeyDown={handleKeyDown}
            className="absolute left-0 top-1/2 z-20 -translate-y-1/2 cursor-grab touch-pan-y select-none whitespace-nowrap rounded-full bg-[#08080A] px-2.5 py-1 text-xs font-medium tabular-nums text-white shadow-md active:cursor-grabbing"
          >
            {strategy.dates[scrubIndex]}
          </div>
        </div>
      </div>
    </div>
  );
}

export function BacktestInspector() {
  const { groupRef: strategyGroupRef, flipId: strategyFlipId, updateWithFlip: updateStrategyWithFlip } = useFlipPill();
  const { groupRef: modeGroupRef, flipId: modeFlipId, updateWithFlip: updateModeWithFlip } = useFlipPill();
  const [strategyId, setStrategyId] = useState<StrategyId>("nvda");
  const [mode, setMode] = useState<ReturnMode>("net");
  const strategy = STRATEGIES.find((item) => item.id === strategyId) ?? STRATEGIES[0];
  const metrics = strategy.metrics[mode];
  const kpis = [
    {
      label: mode === "net" ? "NET RETURN" : "GROSS RETURN",
      value: metrics.totalReturn,
      prefix: "+",
      suffix: "%",
      decimals: 1,
      positive: true,
    },
    { label: "CAGR", value: metrics.cagr, prefix: "+", suffix: "%", decimals: 1, positive: false },
    { label: "MAX DRAWDOWN", value: Math.abs(metrics.maxDrawdown), prefix: "−", suffix: "%", decimals: 1, positive: false },
    {
      label: "EST. FRICTION",
      value: Number(strategy.friction.replace(/,/g, "")),
      prefix: strategy.currency,
      suffix: "",
      decimals: 0,
      positive: false,
    },
  ];

  return (
    <LandingReveal direction="right" className="overflow-hidden rounded-xl border border-black/10 bg-white text-[#08080A]">
      <div className="flex flex-col gap-4 border-b border-black/10 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div ref={strategyGroupRef} role="group" aria-label="Backtest strategy" className="grid grid-cols-1 gap-1 sm:flex sm:flex-wrap">
          {STRATEGIES.map((item) => {
            const isActive = item.id === strategyId;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => {
                  if (item.id === strategyId) return;
                  updateStrategyWithFlip(() => setStrategyId(item.id));
                }}
                className={`relative isolate min-h-11 rounded-md border border-transparent px-3 py-2 text-left font-sans text-[10px] tabular-nums transition-colors sm:min-h-9 sm:text-center ${
                  isActive ? "text-[#08080A]" : "text-[#52525B] hover:border-black/10 hover:text-[#08080A]"
                }`}
              >
                {isActive && <FlipPill flipId={strategyFlipId} className="rounded-md border border-black/15 bg-black/[0.06]" />}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>

        <div ref={modeGroupRef} role="group" aria-label="Return calculation" className="relative grid shrink-0 grid-cols-[0.65fr_1.8fr] rounded-md border border-black/10 p-1">
          {(["gross", "net"] as const).map((item) => {
            const isActive = item === mode;
            return (
              <button
                key={item}
                type="button"
                aria-pressed={isActive}
                onClick={() => {
                  if (item === mode) return;
                  updateModeWithFlip(() => setMode(item));
                }}
                className={`relative isolate min-h-11 rounded px-3 py-2 font-sans text-[10px] tabular-nums transition-colors sm:min-h-8 ${
                  isActive ? "text-white" : "text-[#52525B] hover:text-[#08080A]"
                }`}
              >
                {isActive && <FlipPill flipId={modeFlipId} className="rounded bg-[#08080A]" />}
                <span className="relative z-10">{item === "gross" ? "Gross" : "Net"}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div aria-live="polite" className="grid grid-cols-2 gap-px border-b border-black/10 bg-black/10 md:grid-cols-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="bg-white px-4 py-4 sm:px-5">
            <p className="font-sans text-[9px] font-medium tabular-nums tracking-[-0.03em] text-[#52525B]">
              {kpi.label}
            </p>
            <p className={`mt-2.5 font-sans text-lg font-medium tabular-nums tracking-[-0.03em] sm:text-xl ${kpi.positive ? "text-[#B45309]" : "text-[#08080A]"}`}>
              <AnimatedNumber
                value={kpi.value}
                prefix={kpi.prefix}
                suffix={kpi.suffix}
                locales="en-US"
                format={{ minimumFractionDigits: kpi.decimals, maximumFractionDigits: kpi.decimals }}
              />
            </p>
          </div>
        ))}
      </div>

      <BacktestChart strategy={strategy} mode={mode} />

      <p className="border-t border-black/10 px-5 py-3 text-[10px] leading-4 text-[#52525B]">
        Illustrative historical simulation · corporate-action adjusted
      </p>
    </LandingReveal>
  );
}
