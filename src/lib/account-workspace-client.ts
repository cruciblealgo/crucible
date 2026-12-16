'use client';

import { useEffect, useRef } from 'react';
import { isLegacyFnoOrBrokenSession } from '@/lib/workspace-session-filter';

export interface WorkspaceSessionItem {
  ownerId?: string;
  id: string;
  title: string;
  symbol: string;
  timeframe: string;
  market: 'NSE' | 'US';
  createdAt: number;
  returnPct?: number;
  sharpe?: number;
  survivalGrade?: string;
  summary?: string;
  strategyConfig: any;
  messages: any[];
  tearsheetData?: any;
  generatedCode?: string;
  activeMarket?: string;
  selectedSymbol?: string;
  selectedPeriod?: string;
  accountWorkspaceId?: string;
  accountUpdatedAt?: string;
  canonicalRevision?: { strategy_id: string; strategy_revision: number; ir_hash: string } | null;
}

export interface AccountWorkspace {
  id: string;
  session_id: string;
  journey_id: string;
  operation_id: string;
  strategy_name?: string | null;
  strategy_payload: Record<string, any>;
  session_payload: Record<string, any>;
  created_at: string;
  updated_at: string;
}

function workspaceSession(workspace: AccountWorkspace): WorkspaceSessionItem | null {
  const strategy = workspace.strategy_payload;
  const session = workspace.session_payload;
  if (!strategy || !session || !workspace.session_id) return null;
  const symbol = String(
    strategy.symbol || strategy.asset || strategy.market?.symbol || strategy.market?.symbols?.[0] || 'NIFTY50'
  );
  const timeframe = String(
    strategy.timeframeDisplay || strategy.timeframe?.candle_interval ||
    (typeof strategy.timeframe === 'string' ? strategy.timeframe : '15m')
  );
  const market = session.activeMarket === 'us_equities' || session.activeMarket === 'etfs' || session.market === 'US';
  return {
    id: workspace.session_id,
    title: String(workspace.strategy_name || strategy.strategyName || strategy.strategy_name || strategy.meta?.name || 'Saved strategy'),
    symbol,
    timeframe,
    market: market ? 'US' : 'NSE',
    createdAt: Date.parse(workspace.created_at) || Date.now(),
    returnPct: Number(session.tearsheetData?.metrics?.totalReturn ?? session.tearsheetData?.total_return_pct) || undefined,
    sharpe: Number(session.tearsheetData?.metrics?.sharpeRatio ?? session.tearsheetData?.sharpe_ratio) || undefined,
    summary: strategy.description || 'Account-owned Strategy Studio workspace.',
    strategyConfig: strategy,
    messages: Array.isArray(session.messages) ? session.messages : [],
    tearsheetData: session.tearsheetData || undefined,
    generatedCode: session.generatedCode || undefined,
    activeMarket: session.activeMarket,
    selectedSymbol: session.selectedSymbol,
    selectedPeriod: session.selectedPeriod,
    accountWorkspaceId: workspace.id,
    accountUpdatedAt: workspace.updated_at,
    canonicalRevision: session.canonicalRevision || strategy.canonicalRevision || strategy.canonical_revision || null,
  };
}

/** Verified account rows are merged, never substituted with a partial local object. */
export function mergeAccountWorkspaceSessions(
  local: WorkspaceSessionItem[],
  workspaces: AccountWorkspace[],
  userId: string | null = null
): WorkspaceSessionItem[] {
  const byId = new Map(
    local
      .filter((item) => (!userId || item.ownerId === userId) && !isLegacyFnoOrBrokenSession(item))
      .map((item) => [item.id, item])
  );
  for (const workspace of workspaces) {
    const restored = workspaceSession(workspace);
    if (!restored || isLegacyFnoOrBrokenSession(restored)) continue;
    const current = byId.get(restored.id) as WorkspaceSessionItem | undefined;
    // Do not let an older account fetch roll back a newer restored/local version.
    if (current?.accountUpdatedAt && Date.parse(current.accountUpdatedAt) > Date.parse(workspace.updated_at)) continue;
    byId.set(restored.id, { ...current, ...restored });
  }
  return [...byId.values()].map((item) => ({ ...item, ownerId: userId || 'guest' })).sort((a, b) => b.createdAt - a.createdAt).slice(0, 50);
}

export async function fetchAccountWorkspaces(): Promise<AccountWorkspace[]> {
  const response = await fetch('/api/guest-work/link', {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('Account workspaces could not be loaded');
  const data = await response.json();
  if (Array.isArray(data.workspaces)) return data.workspaces;
  return data.workspace ? [data.workspace] : [];
}

/** One shared account-history fetch; components receive identical merged records. */
export function workspaceStorageKey(userId: string | null): string {
  return `crucible_strategy_sessions:${userId || 'guest'}`;
}

let scrubbedAllAccounts = false;

function scrubAllStoredWorkspaceSessions(): void {
  if (scrubbedAllAccounts || typeof window === 'undefined') return;
  scrubbedAllAccounts = true;
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k === 'crucible_strategy_sessions' || k.startsWith('crucible_strategy_sessions:'))) {
        keys.push(k);
      }
    }
    for (const k of keys) {
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) continue;
      const cleaned = parsed.filter((item) => !isLegacyFnoOrBrokenSession(item));
      if (cleaned.length !== parsed.length) {
        localStorage.setItem(k, JSON.stringify(cleaned));
      }
    }
  } catch {}
}

export function readWorkspaceSessions(userId: string | null): WorkspaceSessionItem[] {
  try {
    scrubAllStoredWorkspaceSessions();
    const current = localStorage.getItem(workspaceStorageKey(userId));
    if (current) {
      const parsed = JSON.parse(current);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item) => item?.ownerId === (userId || 'guest') && !isLegacyFnoOrBrokenSession(item)
        );
      }
    }
    // One-time migration: old local history is guest work only, never silently
    // attributed to an authenticated account.
    if (!userId) {
      const legacy = localStorage.getItem('crucible_strategy_sessions');
      const parsed: unknown = legacy ? JSON.parse(legacy) : [];
      if (Array.isArray(parsed)) {
        return parsed
          .filter((item) => item && !item.ownerId && !isLegacyFnoOrBrokenSession(item))
          .map((item) => ({ ...item, ownerId: 'guest' }));
      }
    }
  } catch {}
  return [];
}

export function writeWorkspaceSessions(userId: string | null, sessions: WorkspaceSessionItem[]): void {
  try {
    const scoped = sessions.map((session) => ({ ...session, ownerId: userId || 'guest' }));
    localStorage.setItem(workspaceStorageKey(userId), JSON.stringify(scoped));
    window.dispatchEvent(new CustomEvent('crucible-sessions-updated', { detail: { ownerId: userId || 'guest' } }));
  } catch {}
}

export type LocalPaperDeployment = {
  id: string;
  ownerId?: string;
  user_id?: string;
  [key: string]: any;
} & Record<string, any>;

export function paperDeploymentStorageKey(userId: string | null): string {
  return `crucible_paper_deployments:${userId || 'guest'}`;
}

/** Local deployments are a cache only; the API remains the source of truth. */
export function readLocalPaperDeployments(userId: string | null): LocalPaperDeployment[] {
  const ownerId = userId || 'guest';
  if (typeof window === 'undefined') return [];
  try {
    const scoped = localStorage.getItem(paperDeploymentStorageKey(userId));
    if (scoped) {
      const parsed: unknown = JSON.parse(scoped);
      return Array.isArray(parsed)
        ? parsed.filter((item) => item && (item.ownerId === ownerId || item.user_id === ownerId) &&
          (ownerId !== 'guest' || !item.user_id || String(item.user_id).startsWith('guest_')))
          .map((item) => ({ ...item, ownerId })) as LocalPaperDeployment[]
        : [];
    }
    // Legacy unscoped records may be adopted only by guests, and only when
    // they do not contain evidence of an authenticated account owner.
    if (!userId) {
      const legacy = localStorage.getItem('crucible_paper_deployments');
      const parsed: unknown = legacy ? JSON.parse(legacy) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((item) => item && (!item.ownerId || item.ownerId === 'guest') &&
          (!item.user_id || String(item.user_id).startsWith('guest_')))
        .map((item) => ({ ...item, ownerId: 'guest' })) as LocalPaperDeployment[];
    }
  } catch {}
  return [];
}

export function writeLocalPaperDeployments(
  userId: string | null,
  deployments: LocalPaperDeployment[],
): void {
  const ownerId = userId || 'guest';
  const scoped = deployments.map((deployment) => ({ ...deployment, ownerId }));
  if (typeof window !== 'undefined') {
    localStorage.setItem(paperDeploymentStorageKey(userId), JSON.stringify(scoped));
  }
}

export function useAccountWorkspaceSync(
  userId: string | null,
  onWorkspaces: (workspaces: AccountWorkspace[]) => void
): void {
  const callback = useRef(onWorkspaces);
  callback.current = onWorkspaces;
  useEffect(() => {
    if (!userId) return;
    let active = true;
    const load = async () => {
      try {
        const workspaces = await fetchAccountWorkspaces();
        if (active) callback.current(workspaces);
      } catch {
        // Local work stays usable and no success message is fabricated on failure.
      }
    };
    void load();
    window.addEventListener('crucible-account-workspace-saved', load);
    return () => {
      active = false;
      window.removeEventListener('crucible-account-workspace-saved', load);
    };
  }, [userId]);
}
