# Broker & BYOK LLM Setup Guide

Crucible is **100% Bring Your Own Key (BYOK)**. Your keys stay in your `.env`, your local OS Keychain (via `.mcpb`), or your self-hosted database—never on any third-party server.

---

## 1. US Brokers

### Alpaca (Recommended for Paper & Live)
1. Sign in to [app.alpaca.markets](https://app.alpaca.markets).
2. Switch the top-left toggle to **Paper Trading** first.
3. Click **View API Keys → Generate New Key** and copy `APCA-API-KEY-ID` and `APCA-API-SECRET-KEY`.
4. Set in `.env`:
   ```env
   ALPACA_API_KEY=PK...
   ALPACA_SECRET_KEY=...
   ALPACA_PAPER=true
   PAPER_TRADING=true
   ```

### Tradier
1. Go to [developer.tradier.com](https://developer.tradier.com) → **API Access**.
2. Copy your **Sandbox** Personal Access Token and Account ID.
3. Set `TRADIER_ACCESS_TOKEN`, `TRADIER_ACCOUNT_ID`, and `TRADIER_SANDBOX=true`.

### Public.com
1. Open your Public.com account settings → **API** and generate a Secret Key.
2. Set `PUBLIC_API_SECRET` and `PUBLIC_ACCOUNT_ID`.

### Interactive Brokers (IBKR)
1. Run the IBKR Client Portal Gateway locally (`https://localhost:5000/v1/api`).
2. Set `IBKR_GATEWAY_URL` and `IBKR_ACCOUNT_ID`.

---

## 2. India Brokers

- **Dhan:** Log in to [web.dhan.co](https://web.dhan.co) → **My Profile → DhanHQ Trading APIs** → generate `DHAN_CLIENT_ID` and `DHAN_ACCESS_TOKEN`.
- **Zerodha Kite:** Create an app at [developers.kite.trade](https://developers.kite.trade) → set `ZERODHA_API_KEY`, `ZERODHA_API_SECRET`, and daily `ZERODHA_ACCESS_TOKEN`.
- **Upstox:** Create an app at [account.upstox.com/developer/apps](https://account.upstox.com/developer/apps) → set `UPSTOX_API_KEY`, `UPSTOX_API_SECRET`, `UPSTOX_ACCESS_TOKEN`.
- **Kotak Neo / AngelOne / Fyers:** Generate developer credentials from each broker's API portal and paste them into `.env` (see `.env.example` Section 3).

---

## 3. BYOK LLM Providers (Optional)

Set `LLM_PROVIDER` in `.env` to one of `nvidia`, `openai`, `anthropic`, `gemini`, `openrouter`, or `ollama`. All LLM calls are strictly user-supplied BYOK—hosted AWS Bedrock credits are never used in self-hosted mode.

### #1 Recommended Free Preset: NVIDIA NIM (`https://integrate.api.nvidia.com/v1`)
Generate a personal free `nvapi-` key for local prototyping in 3 steps:
1. Go to [build.nvidia.com](https://build.nvidia.com) and sign in with a free NVIDIA Developer account.
2. Pick any model (e.g., `meta/llama-3.1-70b-instruct` or `nvidia/nemotron-3.5-lightning-30b-a3b`) and click **Get API Key**.
3. Paste your key into `.env` (or **Crucible Settings → BYOK AI / LLM Provider**):
   ```env
   LLM_PROVIDER=nvidia
   NVIDIA_API_KEY=nvapi-...
   NVIDIA_BASE_URL=https://integrate.api.nvidia.com/v1
   NVIDIA_MODEL=meta/llama-3.1-70b-instruct
   ```

### Other BYOK Providers
- **OpenAI:** `OPENAI_API_KEY=sk-...` (optional `OPENAI_BASE_URL` for compatible endpoints)
- **Anthropic:** `ANTHROPIC_API_KEY=sk-ant-...`
- **Google Gemini:** `GEMINI_API_KEY=AIza...`
- **OpenRouter:** `OPENROUTER_API_KEY=sk-or-...`
- **Local Ollama (100% Free & Offline):**
  1. Install Ollama from [ollama.com](https://ollama.com) and run `ollama pull llama3.1:8b`.
  2. Set `LLM_PROVIDER=ollama` and `OLLAMA_MODEL=llama3.1:8b`.
  3. If running Crucible inside Docker, set `OLLAMA_BASE_URL=http://host.docker.internal:11434/v1`.

---

## 4. Mandatory Paper-to-Live Safety Checklist

Before changing `PAPER_TRADING=false` (or `ALPACA_PAPER=false`), complete all 5 checks:

1. **Run 3 dry-run rebalance previews:** Use `preview_rebalance` (or Studio Rebalance Preview) on 3 different market days and verify every delta quantity and side (`BUY`/`SELL`).
2. **Verify order caps & stop-loss defaults:** Confirm your max position size, max order notional, and kill-switch thresholds in Crucible Settings.
3. **Confirm US 30-day wash-sale window:** Run `preview_tax_loss_harvest` to verify no recent 30-day purchases conflict with planned sells.
4. **Test with minimal share size first:** Run your first live rebalance with 1 share or minimal capital allocation and inspect the broker order confirmation.
5. **Verify worker restart behavior:** Run `docker compose restart worker` and confirm `docker compose logs worker` resumes cleanly without duplicate orders.
