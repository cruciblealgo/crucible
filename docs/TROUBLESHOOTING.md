# Troubleshooting Guide

Fast fixes for the most common local setup issues.

---

### 1. Windows PowerShell `ExecutionPolicy` Error (`npx` / `.ps1` cannot be loaded)
If PowerShell blocks `npm` or `npx` with `running scripts is disabled on this system`:
```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

### 2. Docker Desktop WSL 2 or Port `3000` Already in Use
- **Port 3000 conflict:** Stop any other local Next.js dev server (`Ctrl+C`), or change `"3000:3000"` to `"3001:3000"` in `docker-compose.yml` and set `NEXT_PUBLIC_APP_URL=http://localhost:3001`.
- **WSL 2 backend error on Windows:** Open **Docker Desktop → Settings → General** and verify **Use the WSL 2 based engine** is checked, then run `wsl --update` in an elevated PowerShell.

### 3. Claude Desktop Not Detecting `.mcpb` Tools
1. Verify Node.js `>= 20.0.0` is installed (`node -v`).
2. Check **Claude Desktop → Settings → Extensions → Crucible** and confirm your API keys are saved.
3. Fully quit Claude Desktop (including the system tray / menu bar icon) and reopen it.
4. To test the local `stdio` server directly in your terminal:
   ```bash
   echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node mcpb/server/index.cjs
   ```

### 4. Invalid or Expired Broker Tokens
- **Alpaca:** Make sure Paper keys (`PK...`) are paired with `ALPACA_PAPER=true` (and Live keys are paired with `ALPACA_PAPER=false`). Mixing Paper keys with the Live endpoint returns `401 Unauthorized`.
- **India Brokers (Zerodha / Dhan / Upstox):** Access tokens expire daily (usually at 06:00 AM IST). Refresh your token in `.env` or Settings before market open.

### 5. Local Ollama Connection Refused Inside Docker
When Crucible runs inside a Docker container, `localhost` refers to the container itself—not your host machine. Update `.env`:
```env
LLM_PROVIDER=ollama
OLLAMA_BASE_URL=http://host.docker.internal:11434/v1
OLLAMA_MODEL=llama3.1:8b
```
Also ensure Ollama is listening on all interfaces (`OLLAMA_HOST=0.0.0.0`) on your host machine.
