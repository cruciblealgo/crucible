import Link from "next/link";

export interface LandingFaqItem {
  question: string;
  answer: string;
}

export const LANDING_FAQ_ITEMS: LandingFaqItem[] = [
  {
    question: "What is Crucible?",
    answer:
      "Crucible is a quantitative trading and systematic portfolio rebalancing platform where you write rules in plain English, inspect deterministic strategy graphs, run multi-year historical simulations across US and Indian cash equities and ETFs, and route orders non-custodially through your own connected broker.",
  },
  {
    question: "How does Crucible's Remote MCP Server work with Claude, ChatGPT, Gemini, and Cursor?",
    answer:
      "Crucible exposes a Streamable HTTP JSON-RPC 2.0 MCP server at /api/mcp/server authenticated with scoped Bearer API keys. Connected AI agents can call four read-only or preview-safe tools: get_market_snapshot, get_portfolio_summary, run_backtest, and preview_rebalance. Agents can never place live broker orders without explicit 2FA approval inside Crucible.",
  },
  {
    question: "Which markets and asset classes are supported for execution?",
    answer:
      "Stage 1 execution (backtesting, paper trading, and live broker routing) supports single-symbol cash equities and ETFs across Indian (NSE/BSE) and US (NYSE/NASDAQ) markets, plus multi-asset ETF portfolio rebalancing. Options and derivatives prompts can be drafted on the Studio canvas for inspection while contract execution is queued for Stage 2.",
  },
  {
    question: "Which brokers are supported, and does Crucible hold my funds?",
    answer:
      "Crucible is 100% non-custodial and never holds your funds or securities. Supported Indian brokers include Zerodha (Kite) and Dhan; supported US brokers include Alpaca Markets. You retain full custody and approve live routing.",
  },
  {
    question: "How does Crucible model brokerage, STT, and slippage in backtests?",
    answer:
      "Backtests apply configurable statutory and transaction-cost assumptions, including Indian Securities Transaction Tax (STT), stamp duty, SEBI turnover charges, exchange fees, GST, and bid-ask slippage, as well as US regulatory fees. These are research estimates and cannot guarantee live fill parity.",
  },
  {
    question: "What do Crucible's plans cost?",
    answer:
      "Crucible offers a free Starter plan ($0 / ₹0 forever) with 5 AI prompts per day, 1 linked broker, and 1-year backtests; Pro Trader ($29/month or ₹999/month + 18% GST) with 30 prompts/day, live routing, systematic rebalancing, and Python/Pine Script export; and Institutional Desk ($199/month or ₹4,999/month + 18% GST) with 5 live bots and TCA slippage analysis.",
  },
  {
    question: "Can I inspect the strategy logic and export source code?",
    answer:
      "Yes. Every plain-English prompt compiles into an inspectable, white-box node graph and structured specification with entry/exit conditions and risk guardrails. Pro Trader and Institutional plans also support exporting standalone Python and Pine Script source code for compatible cash-equity strategies.",
  },
  {
    question: "Does Crucible provide investment advice or claim a regulatory safe harbor?",
    answer:
      "No. Crucible Technologies Private Limited provides independent quantitative research and broker-integration software only and is not a SEBI-registered broker, Investment Adviser (RIA), or Research Analyst (RA). No regulatory safe harbor, certification, or exemption is claimed.",
  },
];

export function LandingFaqSection() {
  return (
    <section
      id="faq"
      aria-labelledby="faq-title"
      className="scroll-mt-20 border-t border-white/10 bg-[#08080A] px-6 py-24 text-white md:px-12"
    >
      <div className="mx-auto max-w-[1440px]">
        <div className="mb-12 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#8E8E96]">
              Architecture &amp; Scope
            </p>
            <h2
              id="faq-title"
              className="mt-3 text-3xl font-medium tracking-[-0.03em] text-white md:text-4xl"
            >
              Frequently asked questions.
            </h2>
          </div>
          <p className="max-w-md text-sm leading-6 text-[#A1A1AA]">
            Clear answers on supported markets, non-custodial broker custody, backtest cost modeling, and{" "}
            <Link href="/mcp" className="text-white underline underline-offset-4 hover:text-[#F59E0B]">
              Remote MCP agent access
            </Link>
            .
          </p>
        </div>

        <dl className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {LANDING_FAQ_ITEMS.map((item) => (
            <div
              key={item.question}
              className="rounded-xl border border-white/10 bg-[#111114] p-6"
            >
              <dt className="text-base font-medium leading-snug text-white">
                {item.question}
              </dt>
              <dd className="mt-2.5 text-sm leading-6 text-[#A1A1AA]">
                {item.answer}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
