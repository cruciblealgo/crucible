#!/usr/bin/env node
/**
 * Crucible Community Edition — Local Stdio MCP Server
 * ====================================================
 * Runs all 27 Crucible quantitative research, backtesting, Tax-Loss Harvesting,
 * and BYOK broker tools 100% locally over stdin/stdout JSON-RPC 2.0.
 * Zero dependency on cruciblealgo.com or any hosted API.
 */

if (!process.env.SELF_HOSTED) {
  process.env.SELF_HOSTED = 'true';
}
if (!process.env.PAPER_TRADING) {
  process.env.PAPER_TRADING = 'true';
}

import readline from 'node:readline';
import { callMcpTool, listMcpTools, type McpToolContext } from '@/lib/mcp/server-tools';
import { getAppOrigin, LOCAL_USER_ID } from '@/lib/self-hosted';

const SUPPORTED_PROTOCOL_VERSIONS = ['2025-03-26', '2024-11-05'] as const;
const DEFAULT_PROTOCOL_VERSION = '2025-03-26';

const SERVER_INFO = {
  name: 'crucible-quant-mcp',
  version: '1.1.0',
};

function writeMessage(payload: Record<string, unknown>) {
  process.stdout.write(JSON.stringify(payload) + '\n');
}

function negotiateProtocolVersion(requested?: unknown): string {
  if (
    typeof requested === 'string' &&
    (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
  ) {
    return requested;
  }
  return DEFAULT_PROTOCOL_VERSION;
}

const LOCAL_CTX: McpToolContext = {
  userId: LOCAL_USER_ID,
  keyId: 'local-stdio',
  scopes: ['mcp:tools', 'read', 'execute:us', 'execute:india', 'institutional:read'],
  tier: 'institutional',
  origin: getAppOrigin(),
};

async function handleMessage(msg: any): Promise<void> {
  const id = msg?.id !== undefined ? msg.id : null;
  const isNotification = msg?.id === undefined;

  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string' || !msg.method) {
    if (!isNotification) {
      writeMessage({
        jsonrpc: '2.0',
        id,
        error: { code: -32600, message: 'Invalid Request: expected JSON-RPC 2.0 object with method.' },
      });
    }
    return;
  }

  const method: string = msg.method;
  const params = msg.params && typeof msg.params === 'object' && !Array.isArray(msg.params) ? msg.params : {};

  if (method === 'notifications/initialized' || method.startsWith('notifications/')) {
    if (!isNotification) {
      writeMessage({ jsonrpc: '2.0', id, result: {} });
    }
    return;
  }

  switch (method) {
    case 'initialize': {
      writeMessage({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: negotiateProtocolVersion(params.protocolVersion),
          capabilities: {
            tools: { listChanged: false },
            resources: { listChanged: false },
            prompts: { listChanged: false },
          },
          serverInfo: SERVER_INFO,
          instructions:
            'Crucible Community Edition Local MCP Server. All 27 quant research, options/Greeks, backtesting, Tax-Loss Harvesting, and BYOK broker tools run locally. Trade & rebalance tools default to Paper / Dry-Run preview unless explicitly confirmed.',
        },
      });
      return;
    }

    case 'ping': {
      writeMessage({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    case 'resources/list': {
      writeMessage({ jsonrpc: '2.0', id, result: { resources: [] } });
      return;
    }

    case 'prompts/list': {
      writeMessage({ jsonrpc: '2.0', id, result: { prompts: [] } });
      return;
    }

    case 'tools/list': {
      writeMessage({
        jsonrpc: '2.0',
        id,
        result: { tools: listMcpTools() },
      });
      return;
    }

    case 'tools/call': {
      const toolName = typeof params.name === 'string' ? params.name : '';
      if (!toolName) {
        writeMessage({
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: 'Invalid params: "name" is required for tools/call.' },
        });
        return;
      }

      try {
        const result = await callMcpTool(toolName, params.arguments, LOCAL_CTX);
        writeMessage({ jsonrpc: '2.0', id, result });
      } catch (err: any) {
        writeMessage({
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  error: err?.message || `Tool "${toolName}" failed.`,
                }),
              },
            ],
          },
        });
      }
      return;
    }

    default: {
      writeMessage({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: "${method}".` },
      });
    }
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsed: any;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    writeMessage({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error: invalid JSON.' },
    });
    return;
  }

  if (Array.isArray(parsed)) {
    Promise.all(parsed.map((item) => handleMessage(item))).catch((err) => {
      console.error('[crucible-mcp-stdio] batch error:', err);
    });
  } else {
    handleMessage(parsed).catch((err) => {
      console.error('[crucible-mcp-stdio] error:', err);
    });
  }
});

rl.on('close', () => {
  process.exit(0);
});
