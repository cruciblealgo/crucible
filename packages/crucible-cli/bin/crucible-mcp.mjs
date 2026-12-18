#!/usr/bin/env node
import readline from 'node:readline';
import { callMcpRpc, resolveConnection } from '../lib/client.mjs';

const { endpoint, apiKey } = resolveConnection();

function writeMessage(payload) {
  process.stdout.write(JSON.stringify(payload) + '\n');
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    writeMessage({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error: invalid JSON.' },
    });
    return;
  }

  const id = msg.id !== undefined ? msg.id : null;
  const isNotification = msg.id === undefined;

  if (msg.method === 'notifications/initialized' || msg.method?.startsWith('notifications/')) {
    if (!isNotification) writeMessage({ jsonrpc: '2.0', id, result: {} });
    return;
  }

  try {
    const result = await callMcpRpc(msg.method, msg.params || {}, { endpoint, apiKey });
    if (!isNotification) {
      writeMessage({ jsonrpc: '2.0', id, result });
    }
  } catch (err) {
    if (!isNotification) {
      writeMessage({
        jsonrpc: '2.0',
        id,
        error: {
          code: typeof err.code === 'number' ? err.code : -32603,
          message: err.message || 'Crucible MCP bridge error.',
        },
      });
    }
  }
});

rl.on('close', () => {
  process.exit(0);
});
