# Getting Started with Crucible (Open-Core & Self-Hosted Worker)

Choose the setup path that matches how you want to run Crucible. Every local and worker path runs **strictly on your own machine or your own cloud** with **Paper Trading enabled by default** (`PAPER_TRADING=true`).

* **Local MCP & Worker (`AGPL-3.0`):** Free forever via `crucible.mcpb`, Cursor/Claude Code `stdio`, or Docker.
* **Crucible Cloud (`cruciblealgo.com`):** **Starter (Free Forever)** includes 5 managed Amazon Bedrock prompts/day and **1 active live algo** synced 1-click to your self-hosted worker; **Pro Trader (`₹999/mo` / `$29/mo`)** unlocks 10Y equities & US/India Options/Futures backtesting + up to **5 live algos**; **Advisor & Desk (`₹4,999/mo` / `$199/mo`)** unlocks up to **25 multi-broker client sleeves**.

---

## Path 1 — Claude Desktop (`.mcpb` 1-Click)

1. Download **`crucible.mcpb`** from [GitHub Releases](https://github.com/cruciblealgo/crucible/releases/latest/download/crucible.mcpb) (or build it yourself from this repo with `npm install && npm run pack:mcpb` to output `dist/crucible.mcpb`).
2. **Double-click `crucible.mcpb`** (or drag it into **Claude Desktop → Settings → Extensions**).
3. Claude Desktop will open a native settings modal backed by macOS Keychain / Windows Credential Manager:
   - Leave **Paper Trading Mode** enabled (`true`).
   - Paste your **Alpaca Paper API Key** and **Alpaca Secret Key** (see [Broker Setup](BROKER_AND_LLM_SETUP.md)).
4. Restart Claude Desktop if prompted, then try these **3 copy-paste starter prompts**:

```text
Prompt 1 (Portfolio & Risk Scan):
Use Crucible to inspect my connected broker holdings, cash balance, and current portfolio concentration. Flag any single-stock concentration above 20%.
```

```text
Prompt 2 (Backtest a Strategy):
Run a 1-year US equity backtest on SPY and QQQ using a 20-day / 50-day moving average crossover with 1-bar lag, and show me the Sharpe ratio, max drawdown, and Deflated Sharpe overfit audit.
```

```text
Prompt 3 (2026 Tax-Loss Harvesting & Wash-Sale Check):
Run a Tax-Loss Harvesting preview on my current US holdings. Check the 30-day IRS wash-sale window and suggest correlated replacement ETFs without executing any trades.
```

---

## Path 2 — Cursor & Claude Code

1. Clone the repository and install dependencies:
   ```bash
   git clone https://github.com/cruciblealgo/crucible.git
   cd crucible
   npm install
   cp .env.example .env
   ```
2. Add your broker keys (e.g., `ALPACA_API_KEY` and `ALPACA_SECRET_KEY`) to `.env`.
3. **For Cursor:** The repo already includes `.cursor/mcp.json` and `.cursor-plugin/plugin.json` configured for local `stdio` (`npx tsx src/mcp/stdio-server.ts`). Open the repo in Cursor and enable the `crucible` MCP server in **Cursor Settings → MCP**.
4. **For Claude Code:** The repo includes `.claude-plugin/plugin.json` and `.claude-plugin/SKILL.md`, which automatically guide Claude Code through Tax-Loss Harvesting, dry-run drift rebalancing, and backtesting workflows.

---

## Path 3 — Local Full Studio (Windows & macOS)

Run the full Web UI, Backend API, 24/7 Worker, and PostgreSQL locally with Docker:

1. Install **Docker Desktop** (on Windows, ensure WSL 2 backend is enabled).
2. Clone the repo and create your `.env` file:
   ```bash
   git clone https://github.com/cruciblealgo/crucible.git
   cd crucible
   cp .env.example .env
   ```
   *(On Windows PowerShell: `Copy-Item .env.example .env`)*
3. Start all 3 services (`web`, `worker`, `db`):
   ```bash
   docker compose up -d
   ```
4. Open **`http://localhost:3000`** in your browser. You will land directly in Crucible Studio with zero cloud login required.
5. Verify the worker is healthy:
   ```bash
   docker compose logs -f worker
   ```

---

## Path 4 — Running 24/7 Automated Algos on Your Own Cloud

To keep automated rebalances and paper/live bots running 24/7 even when your laptop is closed, deploy to your own cloud account.

### Option A: Zero Terminal (Render or Railway)

1. **Render:** Click **Deploy to Render** in `README.md` (uses `render.yaml`, which provisions `crucible-studio` web service + `crucible-algo-worker` background worker + `crucible-db` Postgres).
   - In the Render dashboard, paste your `ALPACA_API_KEY` / `ALPACA_SECRET_KEY` (and optional LLM key), keeping `PAPER_TRADING=true`.
   - Open the **`crucible-algo-worker`** service → **Logs** to confirm heartbeat ticks (`[crucible-worker] ... mode=PAPER`).
2. **Railway:** Click **Deploy on Railway** in `README.md` (uses `railway.json`), add a PostgreSQL plugin, set `DATABASE_URL`, `SELF_HOSTED=true`, `PAPER_TRADING=true`, and your broker keys.

### Option B: Your Own AWS EC2 (`t3.micro` Free Tier) or \$5 Ubuntu VPS

Copy and paste these commands on a fresh **Ubuntu 24.04 LTS** server:

```bash
# 1. Install Docker & Docker Compose plugin
sudo apt-get update && sudo apt-get install -y ca-certificates curl git ufw
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker

# 2. Clone Crucible & configure .env
git clone https://github.com/cruciblealgo/crucible.git
cd crucible
cp .env.example .env
nano .env   # Add your broker keys, keep PAPER_TRADING=true, set a strong ENCRYPTION_KEY

# 3. Start Web Studio + 24/7 Worker + Postgres
docker compose up -d
docker compose logs -f worker

# 4. Lock down firewall (allow SSH + HTTP/HTTPS or port 3000)
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable
```

#### Optional HTTPS with Caddy (Recommended for Remote Access)
```bash
sudo apt-get install -y caddy
# Edit /etc/caddy/Caddyfile:
# your-domain.com {
#   reverse_proxy localhost:3000
# }
sudo systemctl reload caddy
```

#### Pulling Future Updates Safely
```bash
cd ~/crucible
git pull origin oss-release
docker compose up -d --build
```
