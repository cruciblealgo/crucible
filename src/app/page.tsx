import type { Metadata } from "next";
import LandingPageContent from "@/components/landing/LandingPageContent";
import { LANDING_FAQ_ITEMS } from "@/components/landing/LandingFaqSection";
import { SmoothScrollProvider } from "@/components/landing/SmoothScrollProvider";
import { CANONICAL_BASE_URL } from "@/lib/canonical-url";

const BASE_URL = CANONICAL_BASE_URL;

export const metadata: Metadata = {
  title: "Crucible | Describe a Trade. Forge the Strategy.",
  description:
    "Build, backtest, and rebalance US & India equity strategies in plain English or via Remote MCP & CLI. 100% non-custodial BYOK broker execution.",
  alternates: {
    canonical: BASE_URL,
  },
  openGraph: {
    title: "Crucible | Describe a Trade. Forge the Strategy.",
    description:
      "Write strategies and portfolio rules in plain English. Backtest across US & Indian equities, execute on your connected broker, or plug into Claude, Gemini & Cursor via MCP.",
    url: BASE_URL,
    siteName: "Crucible",
    type: "website",
    images: [
      {
        url: "/opengraph-image.png",
        width: 1200,
        height: 630,
        alt: "Crucible - Describe a Trade. Forge the Strategy.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Crucible | Describe a Trade. Forge the Strategy.",
    description:
      "Plain-English quant strategy studio, multi-year US & India backtesting, non-custodial broker routing, and Remote MCP Server.",
    images: ["/opengraph-image.png"],
  },
};

export default function Page() {
  const landingSchema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        "@id": `${BASE_URL}/#software`,
        name: "Crucible",
        applicationCategory: "FinanceApplication",
        operatingSystem: "Web, Cloud, Windows, macOS, Linux",
        url: BASE_URL,
        description:
          "Plain-English quantitative strategy studio, multi-year US & Indian cash-equity backtesting, systematic portfolio rebalancing, non-custodial broker routing, and Remote MCP Server.",
        featureList: [
          "Plain-English strategy & portfolio rule synthesis",
          "US (NYSE/NASDAQ) and India (NSE/BSE) historical equity & ETF backtesting with statutory fee and slippage modeling",
          "Non-custodial direct broker routing (Zerodha, Dhan, Alpaca)",
          "Remote MCP Server (/api/mcp/server) for Claude, ChatGPT, Gemini, Cursor, and Antigravity",
          "Standalone Python and Pine Script source export",
        ],
        offers: [
          {
            "@type": "Offer",
            name: "Crucible Community Edition (Open Source AGPL-3.0)",
            price: "0",
            priceCurrency: "USD",
            description: "100% Free & Open Source (AGPL-3.0). Every Institutional, RIA, Tax-Loss Harvesting, HRP, TCA, and 23-tool MCP capability unlocked forever.",
          },
        ],
        creator: {
          "@id": `${BASE_URL}/#organization`,
        },
      },
      {
        "@type": "FinancialProduct",
        "@id": `${BASE_URL}/#quant-workbench`,
        name: "Crucible Quantitative Trading & Rebalance Workbench",
        description:
          "Algorithmic research and non-custodial broker-integration workbench with historical simulation, delivery-basket workflows, and configurable cost and slippage assumptions.",
        provider: {
          "@id": `${BASE_URL}/#organization`,
        },
        feesAndCommissionsSpecification:
          "Zero AUM management fees. Zero commission markup. Non-custodial direct broker routing.",
      },
      {
        "@type": "FAQPage",
        "@id": `${BASE_URL}/#faq`,
        mainEntity: LANDING_FAQ_ITEMS.map((item) => ({
          "@type": "Question",
          name: item.question,
          acceptedAnswer: {
            "@type": "Answer",
            text: item.answer,
          },
        })),
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(landingSchema) }}
      />
      <SmoothScrollProvider>
        <LandingPageContent initialMode="trading" />
      </SmoothScrollProvider>
    </>
  );
}
