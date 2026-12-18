'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Clock,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Layers,
  Trash2,
  ExternalLink,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { CountryFlag } from '@/components/ui/CountryFlag';
import { readWorkspaceSessions, writeWorkspaceSessions } from '@/lib/account-workspace-client';
import { isLegacyFnoOrBrokenSession } from '@/lib/workspace-session-filter';
import { useAuth } from '@/components/providers/AuthProvider';

export interface StrategySessionItem {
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
}

interface StrategyHistorySidebarProps {
  currentSessionId?: string;
  onSelectSession: (session: StrategySessionItem) => void;
  onNewSession: () => void;
  activeStrategyConfig?: any;
  activeMessages?: any[];
  activeTearsheetData?: any;
  isCollapsed: boolean;
  onToggleCollapse: (collapsed: boolean) => void;
}

const STORAGE_KEY = 'crucible_strategy_sessions';

export function StrategyHistorySidebar({
  currentSessionId,
  onSelectSession,
  onNewSession,
  activeStrategyConfig,
  activeMessages,
  activeTearsheetData,
  isCollapsed,
  onToggleCollapse,
}: StrategyHistorySidebarProps) {
  const { user } = useAuth();
  const [sessions, setSessions] = useState<StrategySessionItem[]>([]);
  const [hoveredSessionId, setHoveredSessionId] = useState<string | null>(null);

  useEffect(() => {
    const loadSessions = () => {
      try {
        const parsed = readWorkspaceSessions(user?.id || null);
        setSessions(parsed.filter((s) => !isLegacyFnoOrBrokenSession(s)) as StrategySessionItem[]);
      } catch {
        setSessions([]);
      }
    };
    loadSessions();
    window.addEventListener('crucible-sessions-updated', loadSessions);
    return () => window.removeEventListener('crucible-sessions-updated', loadSessions);
  }, [user?.id]);

  // ── 2. Auto-Save Active Strategy into Sessions ──
  useEffect(() => {
    if (!activeStrategyConfig) return;

    const stratName = activeStrategyConfig.strategyName || activeStrategyConfig.strategy_name || 'Quantitative Strategy';
    const sym = activeStrategyConfig.symbol || 'NIFTY50';
    const tf = activeStrategyConfig.timeframeDisplay || (typeof activeStrategyConfig.timeframe === 'string' ? activeStrategyConfig.timeframe : '15m');
    const isUs = sym === 'SPY' || sym === 'QQQ' || sym === 'NVDA' || sym === 'AAPL' || sym === 'TSLA';

    const returnPct = activeTearsheetData?.metrics?.total_return_pct ?? activeTearsheetData?.total_return_pct;
    const sharpe = activeTearsheetData?.metrics?.sharpe_ratio ?? activeTearsheetData?.sharpe_ratio;
    const survivalGrade = undefined;

    setSessions((prev) => {
      const existingIdx = prev.findIndex((s) => s.id === currentSessionId || s.title === stratName);
      const updatedItem: StrategySessionItem = {
        id: currentSessionId || `sess-${Date.now()}`,
        title: stratName,
        symbol: sym,
        timeframe: tf,
        market: isUs ? 'US' : 'NSE',
        createdAt: existingIdx >= 0 ? prev[existingIdx].createdAt : Date.now(),
        returnPct: typeof returnPct === 'number' ? returnPct : undefined,
        sharpe: typeof sharpe === 'number' ? sharpe : undefined,
        survivalGrade,
        summary: activeStrategyConfig.description || 'Compiled strategy in studio canvas.',
        strategyConfig: activeStrategyConfig,
        messages: activeMessages || [],
      };

      let nextList: StrategySessionItem[];
      if (existingIdx >= 0) {
        nextList = [...prev];
        nextList[existingIdx] = updatedItem;
      } else {
        nextList = [updatedItem, ...prev.slice(0, 7)]; // Keep last 8 sessions
      }

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextList));
      } catch {}

      return nextList;
    });
  }, [activeStrategyConfig, activeTearsheetData, currentSessionId]);

  // ── 3. Keyboard Shortcut: Cmd/Ctrl + B to toggle collapse ──
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        onToggleCollapse(!isCollapsed);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCollapsed, onToggleCollapse]);

  const handleDeleteSession = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      try {
        writeWorkspaceSessions(user?.id || null, next);
      } catch {}
      return next;
    });
  };

  return (
    <aside
      className={`h-full border-r border-[var(--qp-border)] bg-[var(--qp-bg)]/95 flex flex-col transition-all duration-200 shrink-0 select-none z-20 relative ${
        isCollapsed ? 'w-12' : 'w-56 sm:w-64'
      }`}
    >
      {/* ── Top Bar: New Strategy & Collapse Toggle ── */}
      <div className="p-2 border-b border-[var(--qp-border)] flex items-center justify-between gap-1 shrink-0">
        {!isCollapsed ? (
          <button
            type="button"
            onClick={onNewSession}
            className="flex-1 py-1.5 px-2.5 rounded-lg bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] hover:border-sky-500/40 text-[var(--qp-text)] text-xs font-medium transition cursor-pointer flex items-center justify-between shadow-2xs group"
          >
            <span className="flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5 text-sky-400 group-hover:rotate-90 transition-transform" />
              <span>New Strategy</span>
            </span>
            <kbd className="text-[9px] font-mono text-[var(--qp-text-dim)] border border-[var(--qp-border)] px-1 rounded">
              ⌘B
            </kbd>
          </button>
        ) : (
          <button
            type="button"
            onClick={onNewSession}
            title="Start New Strategy Session"
            className="w-8 h-8 mx-auto rounded-lg bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[var(--qp-text)] flex items-center justify-center cursor-pointer transition"
          >
            <Plus className="w-4 h-4 text-sky-400" />
          </button>
        )}

        <button
          type="button"
          onClick={() => onToggleCollapse(!isCollapsed)}
          title={isCollapsed ? 'Expand Session History (Ctrl+B)' : 'Collapse Sidebar (Ctrl+B)'}
          className="p-1 rounded-md text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)] transition cursor-pointer"
        >
          {isCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* ── Session List Container ── */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-1.5 space-y-1">
        {!isCollapsed && (
          <div className="px-2 pt-1 pb-1 text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)] flex items-center justify-between">
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              <span>Recent Sessions</span>
            </span>
            <span className="text-[9px]">{sessions.length} / 8</span>
          </div>
        )}

        {sessions.map((sess) => {
          const isSelected = sess.id === currentSessionId;
          const isHovered = sess.id === hoveredSessionId;

          return (
            <div
              key={sess.id}
              className="relative"
              onMouseEnter={() => setHoveredSessionId(sess.id)}
              onMouseLeave={() => setHoveredSessionId((curr) => (curr === sess.id ? null : curr))}
            >
              <button
                type="button"
                onClick={() => onSelectSession(sess)}
                className={`w-full text-left rounded-lg transition-all cursor-pointer flex items-center gap-2 group ${
                  isCollapsed ? 'p-2 justify-center' : 'p-2'
                } ${
                  isSelected
                    ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold border border-sky-500/40 shadow-xs'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border border-transparent'
                }`}
              >
                {/* Collapsed Icon View */}
                {isCollapsed ? (
                  <div className="relative flex items-center justify-center">
                    <CountryFlag country={sess.market === 'US' ? 'US' : 'IN'} className="w-4 h-3 rounded-2xs" />
                    {sess.returnPct !== undefined && (
                      <span
                        className={`absolute -bottom-1 -right-1 w-2 h-2 rounded-full border border-black ${
                          sess.returnPct >= 0 ? 'bg-emerald-500' : 'bg-rose-500'
                        }`}
                      />
                    )}
                  </div>
                ) : (
                  /* Expanded Detailed Row */
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs truncate font-medium text-[var(--qp-text)] group-hover:text-sky-400 transition-colors">
                        {sess.title}
                      </span>
                      <CountryFlag country={sess.market === 'US' ? 'US' : 'IN'} className="w-3.5 h-2.5 rounded-2xs shrink-0" />
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-sans text-[var(--qp-text-dim)]">
                      <span className="truncate max-w-[80px]">{sess.symbol} · {sess.timeframe}</span>
                      
                      {sess.returnPct !== undefined ? (
                        <span
                          className={`font-semibold ${
                            sess.returnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {sess.returnPct >= 0 ? '+' : ''}{sess.returnPct.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="text-zinc-500">Draft</span>
                      )}
                    </div>
                  </div>
                )}

                {/* Delete button (on hover) */}
                {!isCollapsed && isHovered && (
                  <button
                    type="button"
                    onClick={(e) => handleDeleteSession(sess.id, e)}
                    className="p-1 rounded text-[var(--qp-text-dim)] hover:text-rose-400 hover:bg-rose-500/10 transition shrink-0"
                    title="Delete session"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </button>

              {/* ── Hover Popover Preview (Left sidebar) ── */}
              {isHovered && (
                <div
                  className={`absolute z-50 top-0 p-3 rounded-xl bg-zinc-950/95 dark:bg-black/95 text-[var(--qp-text)] border border-sky-500/40 shadow-2xl backdrop-blur-md space-y-2 pointer-events-none w-64 animate-in fade-in zoom-in-95 duration-150 ${
                    isCollapsed ? 'left-14' : 'left-[calc(100%+8px)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 border-b border-zinc-800 pb-1.5">
                    <div>
                      <div className="text-xs font-bold text-sky-400 truncate">{sess.title}</div>
                      <div className="text-[10px] text-zinc-400">{sess.symbol} · {sess.timeframe} ({sess.market})</div>
                    </div>
                    {sess.sharpe !== undefined && (
                      <span className="text-[9px] font-sans px-1.5 py-0.5 rounded border border-sky-500/30 bg-sky-500/10 text-sky-300 shrink-0 font-medium">
                        SR {sess.sharpe.toFixed(1)}
                      </span>
                    )}
                  </div>

                  <p className="text-[10.5px] text-zinc-300 leading-snug line-clamp-2">
                    {sess.summary}
                  </p>

                  <div className="pt-1.5 border-t border-zinc-800/80 flex items-center justify-between text-[9px] font-sans text-zinc-400">
                    {sess.returnPct !== undefined ? (
                      <span className={sess.returnPct >= 0 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                        P&L: {sess.returnPct >= 0 ? '+' : ''}{sess.returnPct.toFixed(1)}% {sess.sharpe ? `· Sharpe ${sess.sharpe.toFixed(2)}` : ''}
                      </span>
                    ) : (
                      <span className="text-zinc-500">Unsaved Session</span>
                    )}
                    <span className="text-sky-400">Click to switch</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {sessions.length === 0 && !isCollapsed && (
          <div className="p-4 text-center text-xs text-[var(--qp-text-dim)] font-sans space-y-1 border border-dashed border-[var(--qp-border)] rounded-lg">
            <p>No strategy sessions yet.</p>
            <p className="text-[10px]">Type a prompt to build and save your first algorithm.</p>
          </div>
        )}
      </div>

      {/* ── Bottom Section: Quick Quota & Pro Status ── */}
      {!isCollapsed && (
        <div className="p-2 border-t border-[var(--qp-border)] bg-[var(--qp-surface)]/50 text-[10px] font-sans text-[var(--qp-text-dim)] flex items-center justify-between shrink-0">
          <span className="flex items-center gap-1 text-emerald-400">
            <ShieldCheck className="w-3 h-3" />
            <span>Active Workbench</span>
          </span>
          <span className="text-[9px]">v2.4 AST</span>
        </div>
      )}
    </aside>
  );
}
