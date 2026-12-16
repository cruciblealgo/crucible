# Installing Crucible MCP (`crucible-mcp`) & CLI (`crucible-cli`)

## Zero-Auth Setup (Claude Desktop, Cursor, Gemini CLI, Windsurf)

Add the following to your MCP client configuration file (`claude_desktop_config.json`, `.cursor/mcp.json`, or `~/.gemini/settings.json`):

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

Or connect directly via Streamable HTTP (no local Node.js required):
- URL: `https://www.cruciblealgo.com/api/mcp/server`

## Optional Authentication (Portfolio & Staged Rebalance Previews)

1. Generate a Connection Key at `https://www.cruciblealgo.com/mcp`.
2. Pass `CRUCIBLE_API_KEY` in `env` or run `npx crucible-cli login <api-key>`.

## Verify Installation

```bash
npx crucible-quant-cli status
npx crucible-quant-cli backtest SPY --strategy EMA_CROSSOVER --period 1y --market US --json
```
