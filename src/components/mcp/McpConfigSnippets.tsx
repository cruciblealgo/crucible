'use client';

import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';

interface McpConfigSnippetsProps {
  mcpUrl: string;
  sessionRawKey: string | null;
}

type MethodId = 'oauth-web' | 'ide-cli' | 'claude-desktop';

interface ConnectionMethod {
  id: MethodId;
  name: string;
  subtitle: string;
  authBadge: string;
  supportsJson: boolean;
  supportsOauthClient?: boolean;
  steps: React.ReactNode[];
}

const codeCls = 'font-mono text-[11px] text-[var(--qp-text)]';
const strongCls = 'font-medium text-[var(--qp-text)]';

const CONNECTION_METHODS: ConnectionMethod[] = [
  {
    id: 'claude-desktop',
    name: 'Claude Desktop · Cursor · CLI Bridge',
    subtitle: 'Zero-Auth Research (Optional Key for Portfolio)',
    authBadge: 'Zero-Auth / Key',
    supportsJson: true,
    steps: [
      <>
        Paste the JSON below into{' '}
        <code className={codeCls}>claude_desktop_config.json</code>, <code className={codeCls}>.cursor/mcp.json</code>, or{' '}
        <code className={codeCls}>~/.gemini/settings.json</code>.
      </>,
      <>
        <span className={strongCls}>Zero-Auth out of the box:</span>{' '}
        <code className={codeCls}>npx -y crucible-quant-cli mcp</code> immediately unlocks{' '}
        <code className={codeCls}>get_market_snapshot</code> and <code className={codeCls}>run_backtest</code> with no login or OAuth required.
      </>,
      <>
        <span className={strongCls}>Optional for Portfolio &amp; Rebalance:</span> Create a{' '}
        <span className={strongCls}>Connection Key</span> above and pass it as{' '}
        <code className={codeCls}>CRUCIBLE_API_KEY</code> (or run <code className={codeCls}>crucible login &lt;key&gt;</code>).
      </>,
    ],
  },
  {
    id: 'ide-cli',
    name: 'Direct Streamable HTTP (IDEs & Agents)',
    subtitle: 'Antigravity · VS Code · Windsurf · Custom Agents',
    authBadge: 'Zero-Auth HTTP',
    supportsJson: true,
    steps: [
      <>
        Point any Streamable HTTP MCP client directly to the <span className={strongCls}>MCP Server URL</span> above—no headers required for public market snapshots and backtesting.
      </>,
      <>
        To unlock <code className={codeCls}>get_portfolio_summary</code> and <code className={codeCls}>preview_rebalance</code>, generate a{' '}
        <span className={strongCls}>Connection Key</span> above and include it in the <code className={codeCls}>Authorization: Bearer</code> header.
      </>,
    ],
  },
  {
    id: 'oauth-web',
    name: 'Claude.ai · ChatGPT · Gemini Web',
    subtitle: 'Web & Mobile Connectors',
    authBadge: 'Zero-Auth / OAuth',
    supportsJson: false,
    supportsOauthClient: true,
    steps: [
      <>
        <span className={strongCls}>Claude.ai &amp; ChatGPT:</span> Open{' '}
        <span className={strongCls}>Settings → Connectors → Add custom connector</span> and paste the{' '}
        <span className={strongCls}>MCP Server URL</span> above (supports both public zero-auth research and optional OAuth sign-in for private portfolio access).
      </>,
      <>
        <span className={strongCls}>Gemini Web (gemini.google.com):</span> Open{' '}
        <span className={strongCls}>Settings → Connected Apps → + Custom</span>, paste the{' '}
        <span className={strongCls}>MCP Server URL</span>, and optionally generate an OAuth Client ID &amp; Secret below if your client requires OAuth.
      </>,
    ],
  },
];

export function McpConfigSnippets({ mcpUrl, sessionRawKey }: McpConfigSnippetsProps) {
  const [selectedMethodId, setSelectedMethodId] = useState<MethodId>('claude-desktop');
  const [copiedJson, setCopiedJson] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const [oauthCreds, setOauthCreds] = useState<{ clientId: string; clientSecret: string } | null>(null);
  const [creatingOauth, setCreatingOauth] = useState(false);

  const activeMethod =
    CONNECTION_METHODS.find((m) => m.id === selectedMethodId) ?? CONNECTION_METHODS[0];

  const keyValue = sessionRawKey || '<your-key>';

  const mcpConfigJson =
    activeMethod.id === 'claude-desktop'
      ? JSON.stringify(
          {
            mcpServers: {
              crucible: {
                command: 'npx',
                args: ['-y', 'crucible-quant-cli', 'mcp'],
                ...(sessionRawKey ? { env: { CRUCIBLE_API_KEY: sessionRawKey } } : {}),
              },
            },
          },
          null,
          2
        )
      : JSON.stringify(
          {
            mcpServers: {
              crucible: {
                url: mcpUrl,
                ...(sessionRawKey
                  ? { headers: { Authorization: `Bearer ${keyValue}` } }
                  : {}),
              },
            },
          },
          null,
          2
        );

  const handleGenerateOauthClient = async () => {
    if (creatingOauth) return;
    setCreatingOauth(true);
    try {
      const res = await fetch('/api/mcp/oauth/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientName: 'Gemini Web Connector' }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data?.error || 'Sign in first to generate OAuth credentials');
        return;
      }
      setOauthCreds({ clientId: data.clientId, clientSecret: data.clientSecret });
      toast.success('OAuth Client ID & Secret generated');
    } catch {
      toast.error('Failed to generate OAuth client');
    } finally {
      setCreatingOauth(false);
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(mcpConfigJson);
      setCopiedJson(true);
      toast.success('MCP JSON config copied');
      setTimeout(() => setCopiedJson(false), 2000);
    } catch {
      toast.error('Unable to copy to clipboard');
    }
  };

  return (
    <section className="rounded-xl border border-[var(--qp-border)] px-4 py-3.5 sm:px-5">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
        <div className="md:col-span-7 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--qp-text-dim)]">
              How to Connect
            </span>
            <span className="rounded border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--qp-text-muted)]">
              {activeMethod.authBadge}
            </span>
          </div>

          <ol className="space-y-2 text-xs text-[var(--qp-text-muted)]">
            {activeMethod.steps.map((step, index) => (
              <li key={index} className="flex items-start gap-2 leading-relaxed">
                <span className="font-sans text-[11px] text-[var(--qp-text-dim)] tabular-nums shrink-0 mt-0.5">
                  {index + 1}.
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>

          {activeMethod.supportsOauthClient && (
            <div className="pt-1.5 space-y-2">
              <Button
                type="button"
                variant="secondary"
                size="xs"
                disabled={creatingOauth}
                onClick={() => void handleGenerateOauthClient()}
                className="h-6 px-2.5 text-[11px]"
              >
                {creatingOauth ? 'Generating...' : 'Generate OAuth Client ID & Secret (Gemini)'}
              </Button>
              {oauthCreds && (
                <div className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/40 p-2.5 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--qp-text-dim)]">Client ID:</span>
                    <code className="font-mono text-[var(--qp-text)] select-all">{oauthCreds.clientId}</code>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--qp-text-dim)]">Client Secret:</span>
                    <code className="font-mono text-[var(--qp-text)] select-all">{oauthCreds.clientSecret}</code>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeMethod.supportsJson && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={() => void handleCopyJson()}
                  className="h-6 px-2 text-[11px]"
                >
                  {copiedJson ? <Check className="size-3" /> : <Copy className="size-3" />}
                  <span>{copiedJson ? 'Copied' : 'Copy JSON'}</span>
                </Button>
                <button
                  type="button"
                  onClick={() => setShowJson((prev) => !prev)}
                  className="text-[11px] text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition-colors cursor-pointer"
                >
                  {showJson ? 'Hide' : 'Preview'}
                </button>
              </div>

              {showJson && (
                <pre className="overflow-x-auto rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/40 p-3 font-mono text-[11px] leading-snug text-[var(--qp-text)]">
                  <code>{mcpConfigJson}</code>
                </pre>
              )}
            </div>
          )}
        </div>

        <div className="md:col-span-5 space-y-2 border-t border-[var(--qp-border)] pt-3 md:border-t-0 md:border-l md:pl-4 md:pt-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--qp-text-dim)]">
            Connection Method
          </div>

          <div className="space-y-1.5" role="group" aria-label="Connection Method">
            {CONNECTION_METHODS.map((method) => {
              const isSelected = method.id === activeMethod.id;
              return (
                <button
                  key={method.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setSelectedMethodId(method.id);
                    setShowJson(false);
                  }}
                  className={`w-full text-left rounded-lg border px-3 py-2 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/75 text-[var(--qp-text)]'
                      : 'border-transparent text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-bg-secondary)]/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium truncate">{method.name}</span>
                    <span className="shrink-0 text-[10px] text-[var(--qp-text-dim)]">
                      {method.authBadge}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--qp-text-dim)] mt-0.5 truncate">
                    {method.subtitle}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
