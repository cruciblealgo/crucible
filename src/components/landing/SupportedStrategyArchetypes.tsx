"use client";

import React from "react";
import { Target, Layers, Boxes, GitCompare, Scale } from "lucide-react";

const STRATEGY_TYPES = [
  {
    icon: Target,
    title: "Cash Equities & ETFs",
    subtitle: "Breakouts & Mean Reversion",
  },
  {
    icon: Layers,
    title: "Trend & Momentum",
    subtitle: "EMA & Moving Average Trend",
  },
  {
    icon: Boxes,
    title: "Swing Setups",
    subtitle: "Multi-Day Pullbacks & VCP",
  },
  {
    icon: GitCompare,
    title: "Rule-Based Signals",
    subtitle: "RSI, ATR & Volatility",
  },
  {
    icon: Scale,
    title: "Systematic Allocation",
    subtitle: "Target Weight Rebalancing",
  },
];

export function SupportedStrategyArchetypes() {
  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 pb-8 z-10 relative">
      <div className="rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] p-3 sm:p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 shrink-0 px-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--qp-text)]" />
            <span className="text-xs font-semibold text-[var(--qp-text)] tracking-tight">
              Supported Execution Modes
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 flex-1 lg:pl-2">
            {STRATEGY_TYPES.map((item, idx) => {
              const Icon = item.icon;
              return (
                <div
                  key={idx}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] transition-colors group"
                >
                  <div className="w-7 h-7 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-center text-[var(--qp-text-muted)] group-hover:text-[var(--qp-text)] transition-colors shrink-0">
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1 text-left">
                    <div className="text-xs font-semibold text-[var(--qp-text)] truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-[var(--qp-text-dim)] truncate">
                      {item.subtitle}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
