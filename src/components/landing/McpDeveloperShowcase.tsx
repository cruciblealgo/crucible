"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check } from "lucide-react";
import { FlipPill, useFlipPill } from "@/components/landing/FlipPill";
import { LandingReveal } from "@/components/landing/LandingReveal";

type ScenarioId = "backtest" | "drift";
type CopyState = "idle" | "copied" | "error";

interface Telemetry {
  label: string;
  value: string;
  positive?: boolean;
}

interface Scenario {
  id: ScenarioId;
  label: string;
  promptLead: string;
  promptSymbol?: string;
  promptTail?: string;
  tools: readonly string[];
  telemetry: readonly Telemetry[];
}

const SCENARIOS: readonly Scenario[] = [
  {
    id: "backtest",
    label: "NVDA Backtest",
    promptLead: "Backtest ",
    promptSymbol: "NVDA",
    promptTail: " with an EMA pullback, protective stop, and profit target over three years.",
    tools: ["get_market_snapshot", "run_backtest"],
    telemetry: [
      { label: "NET RETURN", value: "+84.6%", positive: true },
      { label: "CAGR", value: "+22.7%" },
      { label: "MAX DRAWDOWN", value: "−12.8%" },
      { label: "EST. FRICTION", value: "$1,284" },
    ],
  },
  {
    id: "drift",
    label: "Portfolio Drift",
    promptLead: "Review my portfolio drift and preview a rebalance back to target weights.",
    tools: ["get_portfolio_summary", "preview_rebalance"],
    telemetry: [
      { label: "CURRENT DRIFT", value: "+4.8%" },
      { label: "RESIDUAL DRIFT", value: "0.4%", positive: true },
      { label: "BUY ORDERS", value: "3" },
      { label: "SELL ORDERS", value: "2" },
    ],
  },
];

const MCP_TOOLS = [
  { name: "get_market_snapshot", description: "Price, volume, and trend context." },
  { name: "get_portfolio_summary", description: "Holdings, weights, and drift." },
  { name: "run_backtest", description: "Deterministic tests with explicit costs." },
  { name: "preview_rebalance", description: "Whole-share orders, without routing." },
] as const;

const SUPPORTED_CLIENTS = ["Claude Desktop", "Gemini", "Cursor", "Crucible CLI"] as const;
const MCP_ENDPOINT = "https://cruciblealgo.com/api/mcp/server";
const CLI_COMMAND = "npx crucible-quant-cli backtest SPY --period 5y";
const STATE_TRANSITION = { duration: 0.22, ease: [0.16, 1, 0.3, 1] as const };

async function copyEndpoint(value: string) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch {
      // Fall through to the selection-based copy path.
    }
  }

  const textArea = document.createElement("textarea");
  textArea.value = value;
  textArea.style.position = "fixed";
  textArea.style.opacity = "0";
  document.body.appendChild(textArea);
  textArea.focus();
  textArea.select();

  try {
    if (!document.execCommand("copy")) throw new Error("Copy command was rejected");
  } finally {
    textArea.remove();
  }
}

export function McpDeveloperShowcase() {
  const shouldReduceMotion = useReducedMotion();
  const { groupRef: scenarioGroupRef, flipId, updateWithFlip } = useFlipPill();
  const [scenarioId, setScenarioId] = useState<ScenarioId>("backtest");
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const [cliCopyState, setCliCopyState] = useState<CopyState>("idle");
  const copyResetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cliCopyResetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scenario = SCENARIOS.find((item) => item.id === scenarioId) ?? SCENARIOS[0];

  useEffect(() => {
    return () => {
      if (copyResetTimer.current) clearTimeout(copyResetTimer.current);
      if (cliCopyResetTimer.current) clearTimeout(cliCopyResetTimer.current);
    };
  }, []);

  const handleCopy = async () => {
    if (copyResetTimer.current) clearTimeout(copyResetTimer.current);

    try {
      await copyEndpoint(MCP_ENDPOINT);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }

    copyResetTimer.current = setTimeout(() => setCopyState("idle"), 2000);
  };

  const handleCopyCli = async () => {
    if (cliCopyResetTimer.current) clearTimeout(cliCopyResetTimer.current);

    try {
      await copyEndpoint(CLI_COMMAND);
      setCliCopyState("copied");
    } catch {
      setCliCopyState("error");
    }

    cliCopyResetTimer.current = setTimeout(() => setCliCopyState("idle"), 2000);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <LandingReveal direction="left" className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#111114] lg:col-span-7">
        <div className="flex flex-col gap-4 border-b border-white/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 font-sans text-[11px] tabular-nums text-white/90">
            <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F59E0B]" />
            <span>Streamable HTTP MCP</span>
          </div>

          <div ref={scenarioGroupRef} role="group" aria-label="MCP trace scenario" className="grid shrink-0 grid-cols-2 rounded-md border border-white/10 p-1">
            {SCENARIOS.map((item) => {
              const isActive = item.id === scenario.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    if (item.id === scenarioId) return;
                    updateWithFlip(() => setScenarioId(item.id));
                  }}
                  className={`relative isolate min-h-11 cursor-pointer whitespace-nowrap rounded px-3 py-2 font-sans text-[10px] tabular-nums transition-colors sm:min-h-8 ${
                    isActive ? "text-[#08080A]" : "text-[#A1A1AA] hover:text-white"
                  }`}
                >
                  {isActive && <FlipPill flipId={flipId} className="rounded bg-[#F59E0B]" />}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-1 flex-col p-6">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={scenario.id}
              className="flex flex-1 flex-col"
              initial={{ opacity: 0, y: shouldReduceMotion ? 0 : 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: shouldReduceMotion ? 0 : -4 }}
              transition={STATE_TRANSITION}
            >
              <div className="rounded-lg border border-white/10 bg-[#08080A] p-4 text-sm leading-6 text-white/90">
                {scenario.promptLead}
                {scenario.promptSymbol && (
                  <span className="font-sans tabular-nums">{scenario.promptSymbol}</span>
                )}
                {scenario.promptTail}
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2" aria-label="Completed MCP tool calls">
                {scenario.tools.map((tool) => (
                  <span
                    key={tool}
                    className="inline-flex min-h-8 items-center gap-2 rounded-md border border-white/10 bg-[#08080A] px-2.5 py-1.5"
                  >
                    <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" strokeWidth={1.5} />
                    <span className="font-mono text-[10px] tabular-nums text-white/90">{tool}</span>
                  </span>
                ))}
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3">
                {scenario.telemetry.map((item) => (
                  <div key={item.label} className="min-w-0 rounded-lg border border-white/10 bg-[#08080A] p-4">
                    <p className="font-sans text-[9px] tabular-nums tracking-[-0.03em] text-[#8E8E96] sm:text-[10px]">
                      {item.label}
                    </p>
                    <p
                      className={`mt-2.5 whitespace-nowrap font-sans text-sm tabular-nums tracking-[-0.03em] sm:text-base ${
                        item.positive ? "text-[#059669]" : "text-white"
                      }`}
                    >
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>

              <p className="mt-auto pt-4 text-[10px] leading-4 text-[#8E8E96]">
                Illustrative MCP response · no live account data
              </p>
            </motion.div>
          </AnimatePresence>
        </div>
      </LandingReveal>

      <LandingReveal direction="right" className="flex flex-col gap-6 lg:col-span-5">
        <div className="rounded-xl border border-white/10 bg-[#111114] p-5 space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-sans text-xs tabular-nums text-[#8E8E96]">CRUCIBLE CLI (ZERO AUTH)</h3>
              <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-400">
                No Key Needed
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between gap-3 rounded-md border border-white/10 bg-[#08080A] px-3 py-2.5 font-sans text-xs tabular-nums text-white/90">
              <code className="min-w-0 break-all font-mono text-[#F59E0B]">{CLI_COMMAND}</code>
              <button
                type="button"
                onClick={handleCopyCli}
                className={`min-h-8 shrink-0 cursor-pointer rounded px-2 text-xs font-medium transition-colors hover:bg-white/[0.06] ${
                  cliCopyState === "copied"
                    ? "text-[#F59E0B]"
                    : cliCopyState === "error"
                      ? "text-[#FB7185]"
                      : "text-[#A1A1AA] hover:text-white"
                }`}
              >
                <span aria-live="polite">
                  {cliCopyState === "copied" ? "Copied" : cliCopyState === "error" ? "Retry" : "Copy"}
                </span>
              </button>
            </div>
          </div>

          <div>
            <h3 className="font-sans text-xs tabular-nums text-[#8E8E96]">REMOTE MCP ENDPOINT</h3>
            <div className="mt-2 flex items-center justify-between gap-3 rounded-md border border-white/10 bg-[#08080A] px-3 py-2.5 font-sans text-xs tabular-nums text-white/90">
              <code className="min-w-0 break-all font-mono">{MCP_ENDPOINT}</code>
              <button
                type="button"
                onClick={handleCopy}
                className={`min-h-8 shrink-0 cursor-pointer rounded px-2 text-xs font-medium transition-colors hover:bg-white/[0.06] ${
                  copyState === "copied"
                    ? "text-[#F59E0B]"
                    : copyState === "error"
                      ? "text-[#FB7185]"
                      : "text-[#A1A1AA] hover:text-white"
                }`}
              >
                <span aria-live="polite">
                  {copyState === "copied" ? "Copied" : copyState === "error" ? "Retry" : "Copy"}
                </span>
              </button>
            </div>
            <p className="mt-2 text-[11px] leading-4 text-[#8E8E96]">
              Zero-auth for market snapshots &amp; backtests. API key only for portfolio &amp; rebalance previews.
            </p>
          </div>

          <div>
            <p className="text-xs text-[#8E8E96]">Supported clients</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {SUPPORTED_CLIENTS.map((client) => (
                <span
                  key={client}
                  className="rounded-md border border-white/10 px-2.5 py-1.5 text-xs text-[#A1A1AA]"
                >
                  {client}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="flex-1 rounded-xl border border-white/10 bg-[#111114] p-5">
          <h3 className="text-sm font-medium text-white">Launch MCP tools</h3>
          <ul className="mt-4 border-t border-white/10">
            {MCP_TOOLS.map((tool) => (
              <li key={tool.name} className="border-b border-white/10 py-4 last:border-b-0">
                <span className="block font-mono text-xs tabular-nums text-white/90">{tool.name}</span>
                <p className="mt-1.5 text-[11px] leading-5 text-[#A1A1AA] sm:text-xs">{tool.description}</p>
              </li>
            ))}
          </ul>
        </div>
      </LandingReveal>
    </div>
  );
}
