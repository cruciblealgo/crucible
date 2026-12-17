---
name: crucible-quant
description: Deterministic US & India equity/ETF backtesting, live market snapshots, and human-approved portfolio rebalance previews via Crucible CLI and Remote MCP.
---

# Crucible Quant Skill

Use this skill whenever the user wants deterministic market quotes, historical equity/ETF backtesting with real fees and slippage, or a staged portfolio rebalance preview across US (NYSE/NASDAQ) or India (NSE) markets.

## Zero-Auth Public Commands (No API Key Required)

Run these directly via `npx crucible-quant-cli` or the `crucible-mcp` MCP server:

1. **Market Snapshot & Benchmarks:**
   ```bash
   npx crucible-quant-cli snapshot SPY --market US --json
   npx crucible-quant-cli snapshot RELIANCE --market INDIA --json
   ```
   MCP tool: `get_market_snapshot` (`{ "symbol": "SPY", "market": "US" }`)

2. **Deterministic Daily Backtest (with fees & stops):**
   ```bash
   npx crucible-quant-cli backtest SPY --strategy EMA_CROSSOVER --period 5y --market US --json
   ```
   Supported `--strategy` values: `EMA_CROSSOVER`, `SMA_CROSSOVER`, `RSI_MEAN_REVERSION`, `MOMENTUM_BREAKOUT`.
   MCP tool: `run_backtest`

## Authenticated Portfolio & Rebalance Commands

If the user has connected a broker (Tradier, Alpaca, Zerodha, Dhan, Upstox) at https://www.cruciblealgo.com/brokers and generated an MCP key at https://www.cruciblealgo.com/mcp:

1. **Check Portfolio Summary (Read-Only):**
   ```bash
   npx crucible-quant-cli portfolio --market US --json
   ```
   MCP tool: `get_portfolio_summary`

2. **Stage a Human-Approved Rebalance Preview (Never Executes Blindly):**
   ```bash
   npx crucible-quant-cli rebalance '{"SPY": 60, "QQQ": 40}' --market US --json
   ```
   MCP tool: `preview_rebalance` — returns estimated BUY/SELL deltas, statutory fees, and a Crucible 2FA approval URL.

## Safety Rules
- Never fabricate backtest returns; always call `run_backtest` or `crucible backtest --json`.
- Never claim orders were placed; `preview_rebalance` is strictly a read-only staged preview requiring human approval in Crucible.
