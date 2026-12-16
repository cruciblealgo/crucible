"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  FileSearch,
  Lock,
  RotateCcw,
  SlidersHorizontal,
  Terminal,
  Unplug,
} from "lucide-react";
import Link from "next/link";
import { CountryFlag } from "@/components/ui/CountryFlag";
import { triggerHaptic } from "@/lib/haptics";

export type PresetKey = "reliance_swing" | "nvda_swing" | "sector_rotation";
export type StageId = "copilot" | "tearsheet" | "execution";

interface StrategyPreset {
  id: PresetKey;
  name: string;
  symbol: string;
  timeframe: string;
  userPrompt: string;
  parameters: { label: string; value: string; description: string }[];
  brokers: string[];
}

const STRATEGY_PRESETS: Record<PresetKey, StrategyPreset> = {
  reliance_swing: {
    id: "reliance_swing",
    name: "RELIANCE Daily Swing example",
    symbol: "NSE:RELIANCE",
    timeframe: "1D",
    userPrompt:
      "Buy RELIANCE on daily 20 EMA pullback when RSI(14) > 50 with 3% stop loss and 7% target on CNC delivery",
    parameters: [
      { label: "SIGNAL", value: "20 EMA Pullback", description: "User-defined swing entry" },
      { label: "STOP LOSS", value: "3.0%", description: "Example risk setting" },
      { label: "TARGET", value: "7.0%", description: "Example exit setting" },
      { label: "SIZING", value: "Capital-weighted", description: "Whole-share CNC delivery" },
    ],
    brokers: ["DhanHQ", "Zerodha Kite", "Alpaca Markets"],
  },
  nvda_swing: {
    id: "nvda_swing",
    name: "NVDA Daily Swing example",
    symbol: "NASDAQ:NVDA",
    timeframe: "1D",
    userPrompt:
      "Buy NVDA on daily 20 EMA pullback when RSI(14) drops below 40 with a 3% trailing stop and pre-trade capital check",
    parameters: [
      { label: "SIGNAL", value: "RSI(14) < 40", description: "User-defined swing rule" },
      { label: "TRAILING STOP", value: "3.0%", description: "Example risk setting" },
      { label: "ACCOUNT CHECK", value: "Capital guard", description: "Configurable account guard" },
      { label: "SIZING", value: "User specified", description: "No order is created here" },
    ],
    brokers: ["Alpaca Markets"],
  },
  sector_rotation: {
    id: "sector_rotation",
    name: "Sector ETF rotation example",
    symbol: "NSE:SECTOR_ETFs",
    timeframe: "Monthly",
    userPrompt:
      "Rotate monthly into the top 3 sector ETFs by relative momentum with a 5% drift corridor and a review-before-order workflow",
    parameters: [
      { label: "UNIVERSE", value: "Sector ETFs", description: "User-selected basket" },
      { label: "RANKING", value: "Relative momentum", description: "Configurable ranking rule" },
      { label: "CORRIDOR", value: "5% drift", description: "Example rebalance threshold" },
      { label: "REVIEW", value: "User confirmation", description: "Review before broker handoff" },
    ],
    brokers: ["Zerodha Kite", "DhanHQ"],
  },
};

const STAGES: { id: StageId; label: string; icon: React.ElementType }[] = [
  { id: "copilot", label: "1. Define Rules", icon: Terminal },
  { id: "tearsheet", label: "2. Research Checks", icon: FileSearch },
  { id: "execution", label: "3. Connect & Review", icon: Unplug },
];

const RESEARCH_CHECKLIST = [
  ["Source data", "Select a documented historical dataset and inspect its coverage before running a backtest."],
  ["Execution assumptions", "Configure spreads, slippage, fees, sizing, and session rules explicitly."],
  ["Validation", "Use separate out-of-sample and forward tests; no walk-forward result is implied by this illustration."],
  ["Interpretation", "Treat modeled results as research estimates, not live performance or a promise of future returns."],
];

export function StrategyStudioHeroWidget() {
  const [selectedPresetKey, setSelectedPresetKey] = useState<PresetKey>("reliance_swing");
  const [activeStage, setActiveStage] = useState<StageId>("copilot");
  const currentStrategy = STRATEGY_PRESETS[selectedPresetKey];

  const handleStageSelect = (stage: StageId) => {
    triggerHaptic("selection");
    setActiveStage(stage);
  };

  const handleSwitchPreset = (key: PresetKey) => {
    triggerHaptic("selection");
    setSelectedPresetKey(key);
  };

  return (
    <div className="w-full relative overflow-hidden flex flex-col font-sans select-none rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-sm">
      <div className="min-h-[46px] border-b border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] px-4 py-2.5 flex items-center justify-between gap-3">
        <div className="min-w-0 text-left">
          <div className="text-xs font-semibold text-[var(--qp-text)] tracking-tight truncate">Crucible Studio Preview</div>
          <div className="text-[11px] text-[var(--qp-text-dim)] truncate">Interactive rule preview · non-advisory software</div>
        </div>
        <div className="flex items-center gap-1 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-0.5 rounded-lg shrink-0">
          {(Object.keys(STRATEGY_PRESETS) as PresetKey[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={selectedPresetKey === key}
              onClick={() => handleSwitchPreset(key)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                selectedPresetKey === key
                  ? "bg-[var(--qp-text)] text-[var(--qp-surface)] font-semibold"
                  : "text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]"
              }`}
            >
              <CountryFlag country={key === "nvda_swing" ? "US" : "IN"} className="w-3.5 h-2.5 rounded-[2px] inline-block" />
              <span>{key === "reliance_swing" ? "RELIANCE" : key === "nvda_swing" ? "NVDA" : "Sector Rotation"}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="border-b border-[var(--qp-border)] bg-[var(--qp-surface)] px-4 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 w-full sm:w-auto">
          {STAGES.map((stage) => {
            const Icon = stage.icon;
            const isActive = activeStage === stage.id;
            return (
              <button
                key={stage.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleStageSelect(stage.id)}
                className={`relative px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap select-none ${
                  isActive
                    ? "text-[var(--qp-text)] font-semibold bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]"
                    : "text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{stage.label}</span>
              </button>
            );
          })}
        </div>
        <Link
          href={`/builder?prompt=${encodeURIComponent(currentStrategy.userPrompt)}&autogenerate=true`}
          className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] shrink-0 px-2 transition-colors"
        >
          <span>Open Studio</span>
          <ArrowRight className="w-3 h-3" />
        </Link>
      </div>

      <div className="p-4 sm:p-5 min-h-[340px] flex flex-col">
        <AnimatePresence mode="wait">
          <motion.div
            key={`${activeStage}-${selectedPresetKey}`}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="space-y-3.5 flex-1 flex flex-col"
          >
            {activeStage === "copilot" && (
              <>
                <div className="rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] p-3.5 text-left">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--qp-text-muted)] font-semibold mb-1.5">
                    <Terminal className="w-3.5 h-3.5" />
                    <span>Strategy Intent Input</span>
                  </div>
                  <div className="p-3 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] text-xs sm:text-[13px] text-[var(--qp-text)] leading-relaxed font-medium">
                    &ldquo;{currentStrategy.userPrompt}&rdquo;
                  </div>
                  <p className="text-[11px] text-[var(--qp-text-dim)] mt-2">
                    Open the Studio to compile rules against real daily market data.
                  </p>
                </div>

                <div className="rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold pb-2 border-b border-[var(--qp-border)]">
                    <span className="flex items-center gap-1.5 text-[var(--qp-text)]">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                      <span>Structured Rule Parameters</span>
                    </span>
                    <span className="text-[11px] text-[var(--qp-text-dim)] tabular-nums font-medium">
                      {currentStrategy.timeframe} · {currentStrategy.symbol}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-0.5">
                    {currentStrategy.parameters.map((parameter) => (
                      <div key={parameter.label} className="p-2.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-left">
                        <span className="text-[10px] text-[var(--qp-text-dim)] uppercase tracking-wider block font-semibold">{parameter.label}</span>
                        <span className="text-xs font-bold text-[var(--qp-text)] block truncate mt-0.5 tabular-nums">{parameter.value}</span>
                        <span className="text-[11px] text-[var(--qp-text-muted)] block truncate mt-0.5">{parameter.description}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="mt-auto pt-3 border-t border-[var(--qp-border)] flex items-center justify-between gap-3">
                  <span className="text-[11px] text-[var(--qp-text-dim)]">Rules and risk inputs · self-directed software</span>
                  <button
                    type="button"
                    onClick={() => handleStageSelect("tearsheet")}
                    className="px-3.5 py-1.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer active:scale-[0.97] transition-transform"
                  >
                    <span>Research Checks</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </>
            )}

            {activeStage === "tearsheet" && (
              <>
                <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] p-3.5 text-left">
                  <div className="text-xs font-bold text-[var(--qp-text)]">Deterministic Verification Workflow</div>
                  <p className="text-[11px] text-[var(--qp-text-muted)] mt-1 leading-relaxed">
                    Every run logs explicit corporate-action source data, execution assumptions, and statistical validation gates.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {RESEARCH_CHECKLIST.map(([title, description], index) => (
                    <div key={title} className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-left">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--qp-text)]">
                        <span className="w-5 h-5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] flex items-center justify-center tabular-nums text-[10px] font-bold">
                          {index + 1}
                        </span>
                        <span>{title}</span>
                      </div>
                      <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed mt-2">{description}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-auto pt-3 border-t border-[var(--qp-border)] flex items-center justify-between gap-3">
                  <span className="text-[11px] text-[var(--qp-text-dim)]">Actual backtest numbers run on live Studio datasets.</span>
                  <button
                    type="button"
                    onClick={() => handleStageSelect("execution")}
                    className="px-3.5 py-1.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer active:scale-[0.97] transition-transform"
                  >
                    <span>Broker Workflow</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </>
            )}

            {activeStage === "execution" && (
              <>
                <div className="rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] p-3.5 space-y-2.5 text-left">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[var(--qp-text)]">Direct Broker Integrations</span>
                    <span className="text-[11px] text-[var(--qp-text-dim)] flex items-center gap-1"><Lock className="w-3 h-3" /> User-authorized API tokens</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {currentStrategy.brokers.map((broker) => (
                      <span key={broker} className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)]">
                        {broker}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] p-3.5 space-y-2.5 text-left">
                  <div className="text-xs font-bold text-[var(--qp-text)]">Pre-Execution Review Sequence</div>
                  {[
                    "Authenticate your personal Zerodha, Dhan, or Alpaca account.",
                    "Inspect compiled entry rules, drift tolerance, whole-share sizing, and risk caps.",
                    "Validate net performance with brokerage, statutory taxes, and slippage applied.",
                    "Confirm live basket orders directly in your broker terminal with zero AUM fees.",
                  ].map((item) => (
                    <div key={item} className="flex items-start gap-2 text-[11px] text-[var(--qp-text-muted)] leading-relaxed">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--qp-text-dim)] mt-0.5 shrink-0" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-auto pt-3 border-t border-[var(--qp-border)] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleStageSelect("copilot")}
                    className="px-3 py-1.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                  <Link
                    href={`/builder?prompt=${encodeURIComponent(currentStrategy.userPrompt)}&autogenerate=true`}
                    className="px-3.5 py-1.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] text-xs font-semibold flex items-center gap-1.5"
                  >
                    <span>Open in Studio</span>
                    <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="px-4 py-2 border-t border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[11px] text-[var(--qp-text-dim)] leading-relaxed text-left">
        Interactive workflow illustration only. Not investment advice or a performance promise.
      </div>
    </div>
  );
}

export default StrategyStudioHeroWidget;
