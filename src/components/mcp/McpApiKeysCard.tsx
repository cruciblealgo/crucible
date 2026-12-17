'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Copy, Check, Plus, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { useAuth } from '@/components/providers/AuthProvider';
import type { CreatedMcpApiKey, McpApiKey } from './types';

interface McpApiKeysCardProps {
  onKeyCreated?: (created: CreatedMcpApiKey) => void;
  sessionRawKey: string | null;
  onClearSessionKey?: () => void;
}

function formatDateLabel(iso: string | null): string {
  if (!iso) return 'Never used';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function McpApiKeysCard({
  onKeyCreated,
  sessionRawKey,
  onClearSessionKey,
}: McpApiKeysCardProps) {
  const { user, isLoading: authLoading } = useAuth();

  const [keys, setKeys] = useState<McpApiKey[]>([]);
  const [loadingKeys, setLoadingKeys] = useState(false);
  const [unauthorized, setUnauthorized] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [newKeyName, setNewKeyName] = useState('');
  const [creating, setCreating] = useState(false);
  const [copiedRaw, setCopiedRaw] = useState(false);

  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const fetchKeys = useCallback(async () => {
    if (!user) return;
    setLoadingKeys(true);
    setErrorMsg(null);
    setUnauthorized(false);
    try {
      const res = await fetch('/api/mcp/keys', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (res.status === 401) {
        setUnauthorized(true);
        setKeys([]);
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to load connection keys');
      }
      const list: McpApiKey[] = Array.isArray(data)
        ? data
        : Array.isArray(data?.keys)
          ? data.keys
          : Array.isArray(data?.data)
            ? data.data
            : [];
      setKeys(list);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load connection keys';
      setErrorMsg(msg);
    } finally {
      setLoadingKeys(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading && user) {
      void fetchKeys();
    }
  }, [authLoading, user, fetchKeys]);

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newKeyName.trim();
    if (!trimmed) {
      toast.error('Enter a key name (e.g. Claude, Cursor).');
      return;
    }
    setCreating(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/mcp/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ name: trimmed }),
      });
      if (res.status === 401) {
        setUnauthorized(true);
        toast.error('Please sign in to create a connection key.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to create connection key');
      }
      const created: CreatedMcpApiKey = data?.key ?? data;
      if (!created?.rawKey) {
        throw new Error('Server did not return a connection key.');
      }

      setCopiedRaw(false);
      setNewKeyName('');

      setKeys((prev) => [
        {
          id: created.id,
          name: created.name,
          prefix: created.prefix,
          scopes: created.scopes ?? ['read', 'backtest', 'rebalance:preview'],
          lastUsedAt: created.lastUsedAt ?? null,
          createdAt: created.createdAt ?? new Date().toISOString(),
        },
        ...prev.filter((k) => k.id !== created.id),
      ]);

      onKeyCreated?.(created);
      toast.success(`Created key "${created.name}"`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create connection key';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setCreating(false);
    }
  };

  const handleRevokeKey = async (keyId: string, keyName: string) => {
    setRevokingId(keyId);
    try {
      const res = await fetch(`/api/mcp/keys?id=${encodeURIComponent(keyId)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || 'Failed to revoke connection key');
      }
      setKeys((prev) => prev.filter((k) => k.id !== keyId));
      setConfirmRevokeId(null);
      if (keys.find((k) => k.id === keyId)?.prefix && sessionRawKey) {
        const prefix = keys.find((k) => k.id === keyId)?.prefix ?? '';
        if (prefix && sessionRawKey.startsWith(prefix)) {
          onClearSessionKey?.();
        }
      }
      toast.success(`Revoked "${keyName}"`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to revoke connection key';
      toast.error(msg);
    } finally {
      setRevokingId(null);
    }
  };

  const handleCopyRawKey = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedRaw(true);
      toast.success('Connection key copied');
      setTimeout(() => setCopiedRaw(false), 2000);
    } catch {
      toast.error('Unable to copy to clipboard');
    }
  };

  const isSignedOut = !authLoading && (!user || unauthorized);

  return (
    <div className="p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--qp-text)]">
          Connection Key
        </span>
        {user && !unauthorized && (
          <button
            type="button"
            onClick={() => void fetchKeys()}
            disabled={loadingKeys}
            className="inline-flex items-center gap-1 text-[11px] text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`size-3 ${loadingKeys ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        )}
      </div>

      {isSignedOut ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/40 px-3.5 py-2.5">
          <span className="text-xs text-[var(--qp-text-muted)]">
            Sign in to generate your personal key
          </span>
          <Button asChild size="xs" className="shrink-0 h-7 px-3">
            <Link href="/login?redirect=/mcp">Sign In</Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* One-Time Key Banner */}
          {sessionRawKey && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  Copy your key now — it won&apos;t be shown again
                </span>
                {onClearSessionKey && (
                  <button
                    type="button"
                    onClick={onClearSessionKey}
                    className="text-[11px] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] underline cursor-pointer"
                  >
                    Dismiss
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 min-w-0 overflow-x-auto rounded-md border border-emerald-500/25 bg-[var(--qp-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--qp-text)] select-all">
                  {sessionRawKey}
                </code>
                <Button
                  type="button"
                  size="xs"
                  onClick={() => void handleCopyRawKey(sessionRawKey)}
                  className="shrink-0 h-7 px-2.5"
                >
                  {copiedRaw ? <Check className="size-3" /> : <Copy className="size-3" />}
                  <span>{copiedRaw ? 'Copied' : 'Copy'}</span>
                </Button>
              </div>
            </div>
          )}

          {/* Compact New Key Form */}
          <form onSubmit={handleCreateKey} className="flex items-center gap-2">
            <label htmlFor="mcp-key-name" className="sr-only">
              New Key Name
            </label>
            <input
              id="mcp-key-name"
              type="text"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder="Key name (e.g. Claude, Cursor)"
              maxLength={64}
              disabled={creating || authLoading}
              className="flex-1 min-w-0 h-8 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/40 px-3 text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)] focus:border-[var(--qp-border-hover)] focus:outline-none transition-colors"
            />
            <Button
              type="submit"
              size="sm"
              disabled={creating || authLoading || !newKeyName.trim()}
              className="h-8 px-3 shrink-0 text-xs"
            >
              {creating ? (
                <RefreshCw className="size-3.5 animate-spin" />
              ) : (
                <Plus className="size-3.5" />
              )}
              <span>{creating ? 'Creating...' : 'New Key'}</span>
            </Button>
          </form>

          {errorMsg && (
            <p className="text-[11px] text-rose-500">{errorMsg}</p>
          )}

          {/* Flat Active Keys List */}
          {loadingKeys && keys.length === 0 ? (
            <div className="space-y-2">
              <div className="h-9 rounded-lg bg-[var(--qp-bg-secondary)]/40 animate-pulse" />
            </div>
          ) : keys.length === 0 ? (
            <p className="text-xs text-[var(--qp-text-dim)] py-1">
              No active keys yet.
            </p>
          ) : (
            <div className="divide-y divide-[var(--qp-border)] rounded-lg border border-[var(--qp-border)]">
              {keys.map((item) => {
                const isConfirming = confirmRevokeId === item.id;
                const isRevoking = revokingId === item.id;
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span className="font-medium text-[var(--qp-text)] truncate">
                        {item.name}
                      </span>
                      <code className="font-mono text-[11px] text-[var(--qp-text-muted)] shrink-0">
                        {item.prefix}••••
                      </code>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[11px] text-[var(--qp-text-dim)] hidden sm:inline">
                        {item.lastUsedAt ? `Last used ${formatDateLabel(item.lastUsedAt)}` : 'Never used'}
                      </span>

                      {isConfirming ? (
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="destructive"
                            size="xs"
                            disabled={isRevoking}
                            onClick={() => void handleRevokeKey(item.id, item.name)}
                            className="h-6 px-2 text-[11px]"
                          >
                            {isRevoking ? '...' : 'Confirm'}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            disabled={isRevoking}
                            onClick={() => setConfirmRevokeId(null)}
                            className="h-6 px-2 text-[11px]"
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRevokeId(item.id)}
                          className="text-[11px] font-medium text-[var(--qp-text-muted)] hover:text-rose-500 transition-colors cursor-pointer"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
