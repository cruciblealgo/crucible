# Crucible — Open-Core Quant Studio, 27-Tool MCP & Self-Hosted Worker

**Open-Core Architecture: 100% Free & Open-Source (AGPL-3.0) Local MCP Server & 1-Click Self-Hosted Execution Worker + Managed Crucible Cloud (`cruciblealgo.com`)**

Crucible turns plain-English trading rules, systematic portfolio allocations, and tax-aware rebalancing into deterministic, auditable execution across **US Markets** (Alpaca, Tradier, Public.com, Schwab, IBKR) and **India Markets** (Dhan, Zerodha, Upstox, Kotak Neo, AngelOne, Fyers, Shoonya)—with your live broker keys **running strictly on your own machine or your own cloud account**.

- **Open-Source Core (`AGPL-3.0`):** Free 27-tool local `stdio` MCP server (`crucible.mcpb`), Paper-first by default (`PAPER_TRADING=true`), and 1-click self-hosted execution worker (`render-worker.yaml`, `railway.json`, `cloudformation/crucible-worker.yaml`, Docker).
- **Crucible Cloud (`cruciblealgo.com`) Open-Core Tiers:**
  - **Starter (`₹0` / `$0` Free Forever):** 5 managed Amazon Bedrock AI prompts/day, 1 broker account, 3M/1Y equity backtests, **1 active live algo** synced 1-click to your own server (`maxLiveAlgos: 1`) + 1 paper bot.
  - **Pro Trader (`₹999/mo + 18% GST` or `$29/mo`):** 30 managed Bedrock prompts/day, up to 3 brokers (US + India), 10Y equities + US/India Options & Futures backtesting, DSR/PBO, TLH, Python/Pine export, **up to 5 live algos** synced to your self-hosted worker + 3 paper bots.
  - **Advisor & Desk (`₹4,999/mo + 18% GST` or `$199/mo`):** 80 managed Bedrock prompts/day, up to 25 multi-broker client accounts/sleeves, Universal CSV importer, HRP, Real TCA, SEBI/SEC audit exports + 10 paper bots.

---

## Why Crucible Uses Open-Core

Major brokers now ship basic free MCP servers, making simple AI-to-broker plumbing a commodity. Crucible keeps the **27-tool local MCP server and 1-click self-hosted execution worker** completely open source (`AGPL-3.0`) so your live broker keys never touch our servers, while **Crucible Cloud** (`cruciblealgo.com`) provides managed Amazon Bedrock AI, 10-year split/dividend-adjusted equities & real US/India options backtesting, and 24/7 cloud-to-worker strategy sync.

---

## Architecture (Zero Third-Party Middleman)

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    YOUR MACHINE OR YOUR CLOUD ACCOUNT                   │
│                                                                         │
│  ┌──────────────────────┐   stdio    ┌───────────────────────────────┐  │
│  │ Claude Desktop /     │◄──────────►│ Crucible Local MCP Server     │  │
│  │ Cursor / Claude Code │            │ (27 Tools · Paper-Safe)       │  │
│  └──────────────────────┘            └──────────────┬────────────────┘  │
│                                                     │                   │
│  ┌──────────────────────┐   HTTP     ┌──────────────▼────────────────┐  │
│  │ Crucible Web Studio  │◄──────────►│ Quant Engine + Portfolio API  │  │
│  │ (localhost:3000)     │            │ (Backtest, TLH, Wash-Sale)    │  │
│  └──────────────────────┘            └──────────────┬────────────────┘  │
│                                                     │                   │
│  ┌──────────────────────┐            ┌──────────────▼────────────────┐  │
│  │ 24/7 Algo Worker     │◄──────────►│ Local Postgres or SQLite      │  │
│  │ (algo-worker.ts)     │            │ (./data/crucible-local.db)    │  │
│  └──────────┬───────────┘            └───────────────────────────────┘  │
└─────────────┼───────────────────────────────────────────────────────────┘
              │ Direct BYOK API Calls (Your Keys Only)
              ▼
   Alpaca · Tradier · Public.com · IBKR · Dhan · Zerodha · Upstox · Kotak
```

---

## Pick Your Setup Path (5 Minutes)

| Path | Best For | What You Get | Cost | Guide |
| :--- | :--- | :--- | :--- | :--- |
| **Path 1: 1-Click `.mcpb` (Easiest)** | Claude Desktop users (AI chat only) | Double-click `crucible.mcpb`, paste Paper keys, run all 27 tools locally | **$0** | [Claude Desktop Guide](docs/GETTING_STARTED.md#path-1--claude-desktop-mcpb-1-click) |
| **Path 2: Local MCP for Devs** | Cursor & Claude Code | Local `stdio` MCP + `SKILL.md` quant workflows | **$0** | [Cursor & Claude Code Guide](docs/GETTING_STARTED.md#path-2--cursor--claude-code) |
| **Path 3: Full Web Studio** | Visual backtesting, charts & portfolio hub | `docker compose up -d` (`web` + `worker` + `db`) on Windows/macOS | **$0** | [Local Docker Guide](docs/GETTING_STARTED.md#path-3--local-full-studio-windows--macos) |
| **Path 4: 24/7 Cloud Algos** | Live/Paper bots running while laptop is off | 1-Click Render/Railway OR your own AWS EC2 / \$5 VPS | **Hosting only** | [24/7 Cloud Guide](docs/GETTING_STARTED.md#path-4--running-247-automated-algos-on-your-own-cloud) |

### 1-Click Cloud Deploy & Downloads

- **Claude Desktop Bundle:** Download `crucible.mcpb` from [GitHub Releases](https://github.com/cruciblealgo/crucible/releases/latest/download/crucible.mcpb) (or build locally with `npm run pack:mcpb`)
- **Deploy to Render (Web Studio + 24/7 Worker + Postgres):** [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy)
- **Deploy to Railway:** [![Deploy on Railway](https://railway.app/button.svg)](https://railway.app/new)

---

## What's Included & Unlocked

- **27 Local MCP Tools:** Market snapshots, live US/India option chains & Black-76/BSM Greeks, real historical equity & multi-leg options backtests, strategy synthesis, Deflated Sharpe (DSR/PBO) overfit audits, Hierarchical Risk Parity (HRP), Transaction Cost Analysis (TCA), US 30-day Wash-Sale & Tax-Loss Harvesting previews, drift rebalance & options preflight previews, paper orders, and universal kill switch.
- **Multi-Broker BYOK Execution:** Alpaca (Paper/Live), Tradier, Public.com, IBKR, Dhan, Zerodha, Upstox, Kotak Neo, AngelOne, and Fyers.
- **RIA & Portfolio Math:** Tear-sheet exports, statutory fee modeling, 1-bar execution lag, and claim-lease rebalance reconciliation.
- **100% BYOK AI:** OpenAI, Anthropic, Google Gemini, OpenRouter, or free local Ollama.

---

## Documentation

- [Step-by-Step Getting Started Guide](docs/GETTING_STARTED.md)
- [Broker & LLM API Key Setup + Paper-to-Live Checklist](docs/BROKER_AND_LLM_SETUP.md)
- [Troubleshooting Guide](docs/TROUBLESHOOTING.md)

## License

Licensed under **AGPL-3.0** — see [LICENSE](LICENSE).
