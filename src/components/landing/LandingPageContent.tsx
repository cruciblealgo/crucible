import type { CSSProperties } from "react";
import { BacktestInspector } from "@/components/landing/BacktestInspector";
import { CapabilityRail } from "@/components/landing/CapabilityRail";
import { ComplianceFooter } from "@/components/landing/ComplianceFooter";
import { EditorialSectionHeader } from "@/components/landing/EditorialSectionHeader";
import { ExecuteShowcase } from "@/components/landing/ExecuteShowcase";
import { FloatingStudioCta } from "@/components/landing/FloatingStudioCta";
import { HeroHeading } from "@/components/landing/HeroHeading";
import { HeroPrompt } from "@/components/landing/HeroPrompt";
import { LandingNavbar } from "@/components/landing/LandingNavbar";
import { LandingFaqSection } from "@/components/landing/LandingFaqSection";
import { McpDeveloperShowcase } from "@/components/landing/McpDeveloperShowcase";
import { PricingSection } from "@/components/landing/PricingSection";

const LANDING_TOKENS = {
  "--qp-bg": "#08080A",
  "--qp-bg-secondary": "#111114",
  "--qp-surface": "#111114",
  "--qp-surface-hover": "#18181B",
  "--qp-border": "rgba(255, 255, 255, 0.10)",
  "--qp-border-hover": "rgba(255, 255, 255, 0.16)",
  "--qp-text": "#FFFFFF",
  "--qp-text-muted": "#A1A1AA",
  "--qp-text-dim": "#8E8E96",
  "--qp-accent": "#F59E0B",
  "--qp-nav-bg": "rgba(8, 8, 10, 0.85)",
  "--qp-card-bg": "#111114",
  "--qp-card-border": "rgba(255, 255, 255, 0.10)",
  colorScheme: "dark",
} as CSSProperties;

const sections = [
  {
    id: "backtest",
    title: "Backtest.",
    description: [
      { lead: "Inspect multi-year US and India simulations in ", emphasis: "plain English", tail: "." },
      { lead: "Model ", emphasis: "real fees & slippage", tail: ", risk, and drawdowns explicitly." },
    ],
    tone: "light",
    surface: "bg-[#F8F8F7] text-[#08080A]",
  },
  {
    id: "execute",
    title: "Execute.",
    description: [
      { lead: "Review strategy-derived orders before ", emphasis: "direct broker routing", tail: "." },
      { lead: "Your broker retains ", emphasis: "custody of funds and securities", tail: "." },
    ],
    tone: "dark",
    surface: "bg-[#08080A] text-white",
  },
  {
    id: "mcp",
    title: "MCP.",
    description: [
      { lead: "Give ", emphasis: "Claude, Gemini & Cursor", tail: " approved tools." },
      { lead: "Keep research and execution ", emphasis: "inspectable", tail: "." },
    ],
    tone: "dark",
    surface: "bg-[#08080A] text-white",
  },
] as const;

export default function LandingPageContent({
  initialMode = "trading",
}: {
  initialMode?: "trading" | "investing";
}) {
  return (
    <div
      data-landing-mode={initialMode}
      style={LANDING_TOKENS}
      className="min-h-screen w-full max-w-full overflow-x-clip bg-[#08080A] font-sans text-white selection:bg-[#F59E0B] selection:text-[#08080A]"
    >
      <LandingNavbar />

      <main>
        <section aria-labelledby="hero-title" className="overflow-x-clip bg-[#08080A] text-white">
          <div className="mx-auto flex min-h-screen w-full max-w-[1440px] flex-col justify-between px-6 pb-10 pt-20 md:px-12 md:pb-12 md:pt-20">
            <div>
              <HeroHeading />
              <p data-hero-subcopy className="ml-auto mt-4 max-w-xl text-base leading-7 text-[#A1A1AA] md:mt-5 md:text-lg md:leading-8">
                100% Free &amp; Open Source (AGPL-3.0). Write strategies in plain English, backtest US &amp; Indian equities, or plug into Claude &amp; Cursor via Official MCP (<code className="text-amber-400">io.github.cruciblealgo/crucible</code>).
              </p>
              <div className="ml-auto mt-4 flex max-w-xl flex-wrap items-center gap-3 text-xs">
                <a
                  href="https://github.com/cruciblealgo/crucible/releases/latest/download/crucible.mcpb"
                  className="rounded-lg bg-amber-500 px-3.5 py-2 font-semibold text-zinc-950 transition hover:bg-amber-400"
                >
                  Download crucible.mcpb (Claude Desktop)
                </a>
                <a
                  href="https://github.com/cruciblealgo/crucible"
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-white/15 px-3.5 py-2 font-medium text-white transition hover:bg-white/5"
                >
                  GitHub (AGPL-3.0)
                </a>
              </div>
            </div>

            <HeroPrompt />
          </div>
        </section>

        <CapabilityRail />

        {sections.map((section) => (
          <section
            key={section.id}
            id={section.id}
            aria-labelledby={`${section.id}-title`}
            className={`scroll-mt-20 overflow-x-clip ${section.id === "backtest" ? "pb-32 pt-28" : "py-32"} ${section.surface}`}
          >
            <div className="mx-auto w-full max-w-[1440px] px-6 md:px-12">
              <EditorialSectionHeader
                id={section.id}
                title={section.title}
                description={section.description}
                tone={section.tone}
              />
              {section.id === "backtest" && <BacktestInspector />}
              {section.id === "execute" && <ExecuteShowcase />}
              {section.id === "mcp" && <McpDeveloperShowcase />}
            </div>
          </section>
        ))}

        <PricingSection />
        <LandingFaqSection />
      </main>

      <ComplianceFooter />
      <FloatingStudioCta />
    </div>
  );
}