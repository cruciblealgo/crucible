import Link from "next/link";
import { ArrowReveal } from "@/components/landing/ArrowReveal";
import { LandingNavItem, type LandingNavItemProps } from "@/components/landing/LandingNavItem";
import { CrucibleLogo } from "@/components/brand/CrucibleLogo";

const navigation: LandingNavItemProps[] = [
  {
    label: "Studio",
    href: "/builder",
    kind: "studio",
    tooltipTitle: "Strategy Studio",
    description: "Describe a trade in plain English, generate the rules, and inspect its historical backtest.",
  },
  {
    label: "Portfolio",
    href: "/portfolio",
    kind: "portfolio",
    tooltipTitle: "Portfolio Desk",
    description: "Build your basket, review allocation and risk, and plan systematic rebalances.",
  },
  {
    label: "MCP",
    href: "/mcp",
    kind: "mcp",
    tooltipTitle: "Model Context Protocol",
    description: "Connect supported AI assistants to Crucible’s market, portfolio, and backtesting tools.",
  },
  {
    label: "Docs",
    href: "/docs",
    kind: "docs",
    tooltipTitle: "Guides & documentation",
    description: "Learn strategy workflows, broker setup, MCP connections, and API details.",
  },
  {
    label: "Open Source",
    href: "#pricing",
    kind: "pricing",
    tooltipTitle: "100% Free & Open Source (AGPL-3.0)",
    description: "Compare flat software plans, usage limits, and live broker-routing features.",
  },
];

export function LandingNavbar() {
  return (
    <header className="sticky top-0 z-50 w-full border-b border-white/[0.08] bg-[#08080A]/85 backdrop-blur-md">
      <div className="relative mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
        <CrucibleLogo
          href="/"
          size="sm"
          tone="dark"
          className="text-white"
        />

        <nav
          aria-label="Primary navigation"
          className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-6 md:flex"
        >
          {navigation.map((item) => (
            <LandingNavItem key={item.label} {...item} />
          ))}
        </nav>

        <Link
          href="/builder"
          className="inline-flex items-center gap-2 rounded-md bg-white px-4 py-2 text-sm font-medium text-[#08080A] transition-colors hover:bg-[#E4E4E7]"
        >
          Get Started
          <ArrowReveal />
        </Link>
      </div>
    </header>
  );
}
