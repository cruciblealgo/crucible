# Crucible CLI & Remote MCP Bridge (`crucible-cli`)

**Website:** [cruciblealgo.com](https://www.cruciblealgo.com) · **MCP Docs:** [cruciblealgo.com/mcp](https://www.cruciblealgo.com/mcp) · **Privacy Policy:** [cruciblealgo.com/privacy](https://www.cruciblealgo.com/privacy)

Deterministic quantitative backtesting, live US (NYSE/NASDAQ) & India (NSE) market snapshots, and human-approved broker rebalancing (Tradier, Alpaca, Zerodha, Dhan, Upstox) from your terminal or AI agent (Claude Desktop, Cursor, Gemini CLI, Windsurf).

## Zero-Auth Quickstart (No API Key Required)

Run deterministic backtests and market snapshots immediately with `--json` support:

```bash
npx crucible-quant-cli backtest SPY --strategy EMA_CROSSOVER --period 5y --market US
npx crucible-quant-cli backtest SPY --period 5y --market US --json
npx crucible-quant-cli snapshot NVDA --market US --json
```

## Connect to Claude Desktop, Cursor, or Gemini via MCP

Add to `claude_desktop_config.json`, `.cursor/mcp.json`, or `~/.gemini/settings.json`:

```json
{
  "mcpServers": {
    "crucible": {
      "command": "npx",
      "args": ["-y", "crucible-quant-cli", "mcp"]
    }
  }
}
```

Or connect directly over Streamable HTTP: `https://www.cruciblealgo.com/api/mcp/server`.

### Public vs. Authenticated Tools

| Tool | Auth Required | What It Does |
| :--- | :--- | :--- |
| `get_market_snapshot` | No (free, 30 req/min) | Live US (NYSE/NASDAQ) & India (NSE) quotes and benchmarks |
| `run_backtest` | No (free, 30 req/min) | Deterministic daily equity/ETF backtesting with fees & stops |
| `get_portfolio_summary` | Yes (`CRUCIBLE_API_KEY`) | Read-only cash, equity, and positions across connected brokers |
| `preview_rebalance` | Yes (`CRUCIBLE_API_KEY`) | Stages target weights into a 2FA human-approval URL (never executes blindly) |

## Authenticate for Portfolio & Rebalance Previews

Generate a Connection Key at [cruciblealgo.com/mcp](https://www.cruciblealgo.com/mcp), then run:

```bash
npx crucible-quant-cli login <your-crucible-api-key>
npx crucible-quant-cli portfolio --market US --json
npx crucible-quant-cli rebalance '{"SPY": 60, "QQQ": 40}' --market US --json
```

## License

MIT — see [LICENSE](./LICENSE). Proprietary backtesting, risk-guardrail, and broker execution services are hosted on [cruciblealgo.com](https://www.cruciblealgo.com).
