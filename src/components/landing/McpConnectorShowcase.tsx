"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  KeyRound,
  Lock,
  ShieldCheck,
  Terminal,
  Wrench,
} from "lucide-react";
import { triggerHaptic } from "@/lib/haptics";

interface ChatScenario {
  id: "backtest" | "exposure";
  tabLabel: string;
  clientLabel: string;
  userPrompt: string;
  tools: string[];
  assistantIntro: string;
  metrics: { label: string; value: string; accent?: "emerald" | "default" }[];
  footnote: string;
}

const CHAT_SCENARIOS: ChatScenario[] = [
  {
    id: "backtest",
    tabLabel: "RELIANCE Backtest",
    clientLabel: "Claude Desktop · Streamable HTTP MCP",
    userPrompt:
      "Check RELIANCE today and backtest a 20 EMA pullback with 3% stop and 7% target over 3 years.",
    tools: ["get_market_snapshot", "run_backtest"],
    assistantIntro:
      "Fetched live NSE telemetry and ran a deterministic 3Y daily-bar simulation net of STT, brokerage, and slippage:",
    metrics: [
      { label: "RELIANCE.NS Spot", value: "₹2,942.50 (+1.18%)" },
      { label: "3Y Net Return", value: "+48.6%", accent: "emerald" },
      { label: "Sharpe / Max DD", value: "1.64 · -9.2%" },
      { label: "Win Rate (Net)", value: "61.4% (44 trades)" },
    ],
    footnote: "Deterministic engine · Statutory NSE charges applied · Read-only simulation",
  },
  {
    id: "exposure",
    tabLabel: "NIFTY & US Exposure",
    clientLabel: "Gemini · Streamable HTTP MCP",
    userPrompt:
      "Summarize my NIFTY & US portfolio exposure and preview a 60/25/15 rebalance.",
    tools: ["get_portfolio_summary", "preview_rebalance"],
    assistantIntro:
      "Aggregated your connected Demat and US broker holdings and computed a whole-share rebalance preview:",
    metrics: [
      { label: "India (NSE) Weight", value: "64.2% (NIFTYBEES, RELIANCE)" },
      { label: "US (NASDAQ) Weight", value: "35.8% (QQQ, NVDA)" },
      { label: "Proposed Basket", value: "Buy 12 GOLDBEES · Trim 8 NIFTYBEES", accent: "emerald" },
      { label: "Residual Drift", value: "0.4% · 2FA Required to Route" },
    ],
    footnote: "Preview only · Live order execution requires Human-in-the-Loop 2FA",
  },
];

const LAUNCH_TOOLS = [
  {
    name: "get_market_snapshot",
    scope: "Market Data",
    desc: "Live NSE, BSE & US equity quotes, volume ratios, and trend indicators.",
  },
  {
    name: "get_portfolio_summary",
    scope: "Holdings",
    desc: "Cross-broker India & US positions, sector weights, and drift telemetry.",
  },
  {
    name: "run_backtest",
    scope: "Simulation",
    desc: "Deterministic historical backtests net of STT, exchange fees, and slippage.",
  },
  {
    name: "preview_rebalance",
    scope: "Dry Run",
    desc: "Whole-share basket diff and margin/cash check without routing orders.",
  },
];

const SUPPORTED_CLIENTS = [
  "Claude Desktop",
  "Claude.ai",
  "Gemini",
  "Cursor",
];

export function McpConnectorShowcase() {
  const [activeScenarioId, setActiveScenarioId] = useState<ChatScenario["id"]>("backtest");
  const scenario =
    CHAT_SCENARIOS.find((s) => s.id === activeScenarioId) || CHAT_SCENARIOS[0];

  return (
    <section
      id="mcp-connector"
      className="py-12 sm:py-16 px-4 sm:px-6 max-w-7xl mx-auto scroll-mt-20 relative z-10"
    >
      {/* ── Section Header ── */}
      <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-12">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/10 text-[11px] font-medium text-zinc-300 mb-4">
          <Cpu className="w-3.5 h-3.5 text-emerald-400" />
          <span>Model Context Protocol · Streamable HTTP</span>
        </div>
        <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-white">
          Use Crucible Inside Claude, Gemini &amp; Cursor
        </h2>
        <p className="mt-3 text-base text-zinc-400 leading-relaxed max-w-2xl mx-auto">
          Connect your AI workspace directly to Crucible&apos;s quantitative engine over Streamable HTTP MCP (
          <code className="font-mono text-xs text-zinc-200 bg-white/[0.06] px-1.5 py-0.5 rounded border border-white/10">
            /api/mcp/server
          </code>
          ) with scoped credentials managed in your{" "}
          <Link
            href="/mcp"
            className="text-white underline underline-offset-4 decoration-white/30 hover:decoration-white transition-colors"
          >
            API key vault (/mcp)
          </Link>
          .
        </p>
      </div>

      {/* ── 2-Column Institutional Showcase ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Column: Interactive Mock AI Chat Preview */}
        <div className="lg:col-span-7 rounded-2xl bg-[#0e0e11] border border-white/10 flex flex-col justify-between overflow-hidden">
          {/* Top Bar */}
          <div className="px-4 sm:px-5 py-3 border-b border-white/10 bg-white/[0.02] flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 text-xs text-zinc-300 font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span className="truncate">{scenario.clientLabel}</span>
            </div>

            <div className="inline-flex items-center p-0.5 rounded-lg bg-black/60 border border-white/10">
              {CHAT_SCENARIOS.map((item) => {
                const active = item.id === activeScenarioId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic("selection");
                      setActiveScenarioId(item.id);
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? "bg-white text-slate-950"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {item.tabLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Chat Body */}
          <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between space-y-5">
            <AnimatePresence mode="wait">
              <motion.div
                key={scenario.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                className="space-y-4"
              >
                {/* User Prompt Bubble */}
                <div className="flex justify-end">
                  <div className="max-w-[90%] rounded-xl rounded-tr-sm bg-white/[0.07] border border-white/10 px-4 py-3 text-xs sm:text-sm text-white leading-relaxed">
                    {scenario.userPrompt}
                  </div>
                </div>

                {/* Tool Call Badges */}
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] text-zinc-500 font-medium flex items-center gap-1">
                    <Wrench className="w-3 h-3" />
                    <span>MCP Tool Calls:</span>
                  </span>
                  {scenario.tools.map((toolName) => (
                    <span
                      key={toolName}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 font-sans text-[11px] font-medium"
                    >
                      <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                      <span>{toolName}</span>
                    </span>
                  ))}
                </div>

                {/* Deterministic Assistant Response */}
                <div className="rounded-xl bg-black/50 border border-white/10 p-4 space-y-3.5">
                  <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                    {scenario.assistantIntro}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 tabular-nums">
                    {scenario.metrics.map((m) => (
                      <div
                        key={m.label}
                        className="p-3 rounded-lg bg-white/[0.03] border border-white/10"
                      >
                        <div className="text-[11px] text-zinc-500">{m.label}</div>
                        <div
                          className={`text-xs sm:text-sm font-semibold mt-0.5 ${
                            m.accent === "emerald" ? "text-emerald-400" : "text-white"
                          }`}
                        >
                          {m.value}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>

            {/* Chat Footer */}
            <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3 flex-wrap text-[11px] text-zinc-500">
              <span className="flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <span>{scenario.footnote}</span>
              </span>
              <span className="font-mono text-zinc-400">/api/mcp/server</span>
            </div>
          </div>
        </div>

        {/* Right Column: Launch Tools, Clients, 2FA Guarantee & CTA */}
        <div className="lg:col-span-5 rounded-2xl bg-[#0e0e11] border border-white/10 p-5 sm:p-6 flex flex-col justify-between space-y-6">
          <div className="space-y-5">
            {/* 4 Launch Tools */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-zinc-400">
                  4 Launch MCP Tools
                </h3>
                <span className="text-[11px] text-zinc-500 font-mono">JSON-RPC 2.0</span>
              </div>
              <div className="space-y-2">
                {LAUNCH_TOOLS.map((tool) => (
                  <div
                    key={tool.name}
                    className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-sans text-xs font-semibold text-white truncate">
                        {tool.name}
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                        {tool.desc}
                      </p>
                    </div>
                    <span className="shrink-0 text-[10px] font-medium px-2 py-0.5 rounded bg-white/[0.05] border border-white/10 text-zinc-300">
                      {tool.scope}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Supported Clients */}
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.08em] text-zinc-400 mb-2.5">
                Supported MCP Clients
              </div>
              <div className="flex flex-wrap gap-2">
                {SUPPORTED_CLIENTS.map((client) => (
                  <span
                    key={client}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 text-xs font-medium text-zinc-200"
                  >
                    {client}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Human-in-the-Loop 2FA Safety Guarantee + Primary CTA */}
          <div className="space-y-4 pt-2">
            <div className="p-3.5 rounded-xl bg-emerald-500/[0.06] border border-emerald-500/20 flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <div className="font-semibold text-white flex items-center gap-1.5">
                  <span>Human-in-the-Loop 2FA Guarantee</span>
                  <Lock className="w-3 h-3 text-emerald-400" />
                </div>
                <p className="text-zinc-400 mt-0.5">
                  Crucible MCP never auto-executes live trades. AI clients can research, backtest, and preview baskets; live broker execution always requires your explicit 2FA approval.
                </p>
              </div>
            </div>

            <Link
              href="/mcp"
              onClick={() => triggerHaptic("medium")}
              className="group w-full py-3 px-4 rounded-xl bg-white hover:bg-zinc-200 text-slate-950 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
            >
              <KeyRound className="w-4 h-4 shrink-0" />
              <span>Open MCP Connector</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export default McpConnectorShowcase;
