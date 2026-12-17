# Crucible Community Edition

**100% Free & Open Source (AGPL-3.0) — Every Pro, RIA, Tax-Loss Harvesting & Multi-Broker Feature Unlocked, Zero Paywalls, Self-Hosted**

Crucible turns plain-English trading rules, systematic portfolio allocations, and tax-aware rebalancing into deterministic, auditable execution across **US Equities** (Alpaca, Tradier, Public.com, Interactive Brokers) and **India Equities** (Dhan, Zerodha, Upstox, Kotak Neo, AngelOne, Fyers)—running **strictly on your own machine or your own cloud account**.

- **Zero SaaS fees, zero paywalls, zero telemetry phone-home** (`SELF_HOSTED=true` by default)
- **All 27 MCP tools unlocked** for Claude Desktop, Cursor, and Claude Code via local `stdio`
- **Paper Trading enabled by default** (`PAPER_TRADING=true`) with dry-run rebalance previews
- **100% BYOK** for both brokers and LLMs (OpenAI, Anthropic, Gemini, OpenRouter, or free local Ollama)

---

## Why Crucible Is Open Source

Major US brokers now ship free native MCP servers, which makes charging retail traders for basic AI-to-broker connectivity obsolete. Instead of keeping Crucible behind a SaaS paywall, we are releasing the entire quant engine, 30-day US Wash-Sale & Tax-Loss Harvesting engine, deterministic backtester, 27-tool MCP server (including live options chains, Black-76/BSM Greeks, real historical options replay & preflight), and 24/7 algo worker as free, auditable open-source software under **AGPL-3.0** for the quant and AI-agent community to own, inspect, run locally, and extend.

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
| **Path 1: 1-Click `.mcpb` (Easiest)** | Claude Desktop users (AI chat only) | Double-click `crucible.mcpb`, paste Paper keys, run all 23 tools locally | **$0** | [Claude Desktop Guide](docs/GETTING_STARTED.md#path-1--claude-desktop-mcpb-1-click) |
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
