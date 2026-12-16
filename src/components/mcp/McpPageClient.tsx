'use client';

import React, { useState, useEffect } from 'react';
import { Check, Copy, ShieldCheck, Terminal } from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { McpApiKeysCard } from './McpApiKeysCard';
import { McpConfigSnippets } from './McpConfigSnippets';
import { McpToolsCatalog } from './McpToolsCatalog';
import type { CreatedMcpApiKey } from './types';

const ENV_APP_URL = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, '') || '';

export function McpPageClient() {
  const [sessionRawKey, setSessionRawKey] = useState<string | null>(null);
  const [origin, setOrigin] = useState(ENV_APP_URL || 'https://www.cruciblealgo.com');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCli, setCopiedCli] = useState(false);

  useEffect(() => {
    if (ENV_APP_URL) {
      setOrigin(ENV_APP_URL);
      return;
    }
    if (typeof window !== 'undefined' && window.location?.origin) {
      setOrigin(window.location.origin);
    }
  }, []);

  const mcpUrl = `${origin}/api/mcp/server`;

  const handleKeyCreated = (created: CreatedMcpApiKey) => {
    setSessionRawKey(created.rawKey);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(mcpUrl);
      setCopiedUrl(true);
      toast.success('MCP Server URL copied');
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      toast.error('Unable to copy to clipboard');
    }
  };

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText('npx crucible-quant-cli backtest SPY --period 5y --market US');
      setCopiedCli(true);
      toast.success('Crucible CLI command copied');
      setTimeout(() => setCopiedCli(false), 2000);
    } catch {
      toast.error('Unable to copy to clipboard');
    }
  };

  return (
    <DashboardShell>
      <div className="max-w-3xl mx-auto px-4 py-6 sm:px-6 space-y-6 font-sans text-[var(--qp-text)]">
        {/* Minimal Header */}
        <header className="border-b border-[var(--qp-border)] pb-4 flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-[var(--qp-text)]">
              CLI &amp; MCP Connector
            </h1>
            <p className="text-xs text-[var(--qp-text-muted)]">
              Run backtests from your terminal with Crucible CLI, or connect Claude, ChatGPT, Gemini, and Cursor via Zero-Auth MCP.
            </p>
          </div>

          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--qp-text-muted)]">
            <ShieldCheck className="size-3.5 text-emerald-500 shrink-0" />
            <span>Zero-Auth Research · 2FA for Live Trades</span>
          </div>
        </header>

        {/* Open-Source Community Edition Banner */}
        <section className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 text-xs">
            <div className="font-semibold text-amber-300">
              100% Free &amp; Open Source (AGPL-3.0) · All 23 Institutional Tools Unlocked
            </div>
            <p className="text-[var(--qp-text-muted)]">
              Run 100% locally via <code>crucible.mcpb</code> or self-host with zero paywalls.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="https://github.com/cruciblealgo/crucible/releases/latest/download/crucible.mcpb"
              className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400 transition"
            >
              Download crucible.mcpb
            </a>
            <a
              href="https://github.com/cruciblealgo/crucible"
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-[var(--qp-border)] px-3 py-1.5 text-xs font-medium text-[var(--qp-text)] hover:bg-white/5 transition"
            >
              View on GitHub
            </a>
          </div>
        </section>

        {/* Crucible CLI Quickstart */}
        <section className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="size-4 text-amber-500 shrink-0" />
              <h2 className="text-xs font-semibold text-[var(--qp-text)]">
                Crucible CLI (Terminal &amp; Local MCP Bridge)
              </h2>
            </div>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-500">
              No API Key Needed for Snapshots &amp; Backtests
            </span>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/40 pl-3 pr-1.5 py-1.5">
            <code className="flex-1 min-w-0 overflow-x-auto whitespace-nowrap font-mono text-xs text-[var(--qp-text)]">
              npx crucible-quant-cli backtest SPY --period 5y --market US
            </code>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={() => void handleCopyCli()}
              className="shrink-0 h-7 px-2.5"
            >
              {copiedCli ? <Check className="size-3" /> : <Copy className="size-3" />}
              <span>{copiedCli ? 'Copied' : 'Copy'}</span>
            </Button>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 text-[11px] text-[var(--qp-text-muted)]">
            <div className="rounded-lg border border-[var(--qp-border)]/70 bg-[var(--qp-bg)]/50 p-2.5 space-y-1">
              <div className="font-medium text-[var(--qp-text)]">Zero-Auth Public Commands</div>
              <pre className="font-mono text-[10px] text-[var(--qp-text-muted)] overflow-x-auto">
{`npx crucible-quant-cli snapshot NVDA --market US
npx crucible-quant-cli backtest SPY --strategy EMA_CROSSOVER
npx -y crucible-quant-cli mcp   # stdio MCP bridge`}
              </pre>
            </div>
            <div className="rounded-lg border border-[var(--qp-border)]/70 bg-[var(--qp-bg)]/50 p-2.5 space-y-1">
              <div className="font-medium text-[var(--qp-text)]">Authenticated Portfolio &amp; Rebalance</div>
              <pre className="font-mono text-[10px] text-[var(--qp-text-muted)] overflow-x-auto">
{`crucible login <your-connection-key>
crucible portfolio --market US
crucible rebalance '{"SPY":60,"QQQ":40}'`}
              </pre>
            </div>
          </div>
        </section>

        {/* Main Focal Block: MCP Server URL & Connection Key */}
        <section className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] divide-y divide-[var(--qp-border)]">
          {/* MCP Server URL */}
          <div className="p-4 sm:p-5 space-y-2">
            <label
              htmlFor="mcp-server-url"
              className="block text-xs font-medium text-[var(--qp-text)]"
            >
              MCP Server URL
            </label>
            <div className="flex items-center gap-2 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/40 pl-3 pr-1.5 py-1.5">
              <input
                id="mcp-server-url"
                type="text"
                readOnly
                value={mcpUrl}
                onClick={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 bg-transparent font-sans text-xs text-[var(--qp-text)] focus:outline-none select-all"
              />
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => void handleCopyUrl()}
                className="shrink-0 h-7 px-2.5"
              >
                {copiedUrl ? <Check className="size-3" /> : <Copy className="size-3" />}
                <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
              </Button>
            </div>
          </div>

          {/* Connection Key */}
          <McpApiKeysCard
            onKeyCreated={handleKeyCreated}
            sessionRawKey={sessionRawKey}
            onClearSessionKey={() => setSessionRawKey(null)}
          />
        </section>

        {/* Short Doc Note & Footer */}
        <div className="space-y-3">
          <McpConfigSnippets mcpUrl={mcpUrl} sessionRawKey={sessionRawKey} />
          <McpToolsCatalog />
        </div>
      </div>
    </DashboardShell>
  );
}
