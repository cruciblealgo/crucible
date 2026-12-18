import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

export const DEFAULT_ENDPOINT =
  process.env.SELF_HOSTED === 'false'
    ? 'https://www.cruciblealgo.com/api/mcp/server'
    : 'http://localhost:3000/api/mcp/server';
export const CONFIG_DIR = path.join(os.homedir(), '.crucible');
export const CONFIG_PATH = path.join(CONFIG_DIR, 'config.json');

export function loadConfig() {
  try {
    if (!fs.existsSync(CONFIG_PATH)) return {};
    const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export function saveConfig(nextConfig) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(nextConfig, null, 2) + '\n', {
    encoding: 'utf8',
    mode: 0o600,
  });
}

export function resolveConnection() {
  const cfg = loadConfig();
  const endpoint =
    process.env.CRUCIBLE_MCP_URL?.trim() ||
    cfg.endpoint ||
    DEFAULT_ENDPOINT;
  const apiKey =
    process.env.CRUCIBLE_API_KEY?.trim() ||
    cfg.apiKey ||
    null;
  return { endpoint, apiKey };
}

export function resolveAppBaseUrl(endpoint) {
  return String(endpoint || DEFAULT_ENDPOINT)
    .replace(/\/api\/mcp\/server\/?$/, '')
    .replace(/\/+$/, '');
}

export function promptMasked(question) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.question(question, (ans) => {
        rl.close();
        resolve(ans.trim());
      });
      return;
    }

    process.stdout.write(question);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let value = '';
    const onData = (ch) => {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        stdin.setRawMode(Boolean(wasRaw));
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolve(value.trim());
      } else if (ch === '\u0003') {
        stdin.setRawMode(Boolean(wasRaw));
        process.stdout.write('\n');
        process.exit(130);
      } else if (ch === '\u007f' || ch === '\b') {
        if (value.length > 0) {
          value = value.slice(0, -1);
          process.stdout.write('\b \b');
        }
      } else {
        value += ch;
        process.stdout.write('*');
      }
    };
    stdin.on('data', onData);
  });
}

export async function promptLine(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (ans) => {
      rl.close();
      resolve(ans.trim());
    });
  });
}

let rpcCounter = 1;

export async function callMcpRpc(method, params = {}, options = {}) {
  const { endpoint, apiKey } = resolveConnection();
  const targetUrl = options.endpoint || endpoint;
  const token = options.apiKey !== undefined ? options.apiKey : apiKey;

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'MCP-Protocol-Version': '2025-03-26',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(targetUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: rpcCounter++,
      method,
      params,
    }),
    signal: AbortSignal.timeout(30_000),
  });

  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Unexpected non-JSON response (${res.status}): ${text.slice(0, 200)}`);
  }

  if (!res.ok || json.error) {
    const msg = json?.error?.message || `HTTP ${res.status}`;
    const err = new Error(msg);
    err.code = json?.error?.code ?? res.status;
    throw err;
  }

  return json.result;
}

export async function callTool(name, args = {}, options = {}) {
  const result = await callMcpRpc('tools/call', { name, arguments: args }, options);
  const textBlock = result?.content?.find?.((c) => c.type === 'text')?.text;
  let parsed = result;
  if (typeof textBlock === 'string') {
    try {
      parsed = JSON.parse(textBlock);
    } catch {
      parsed = { text: textBlock };
    }
  }
  if (result?.isError) {
    const err = new Error(parsed?.error || `Tool "${name}" failed.`);
    err.payload = parsed;
    throw err;
  }
  return parsed;
}

export async function callCliRest(apiPath, body) {
  const { endpoint, apiKey } = resolveConnection();
  if (!apiKey) {
    throw new Error('Authentication required. Run "crucible login <api-key>" first.');
  }
  const baseUrl = resolveAppBaseUrl(endpoint);
  const res = await fetch(`${baseUrl}${apiPath}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error || `Request failed (${res.status})`);
  }
  return json;
}
