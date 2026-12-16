'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Plus,
  Building2,
  LineChart,
  Radar,
  Layers,
  ChevronLeft,
  ChevronRight,
  Trash2,
  X,
  Activity,
  Workflow,
  Briefcase,
  User,
  Plug,
} from 'lucide-react';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';
import { FurnaceIcon } from '@/components/brand/FurnaceIcon';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { UserProfileButton } from '@/components/ui/UserProfileButton';
import { UniversalSearchTrigger } from '@/components/ui/UniversalSearchTrigger';
import { useAuth } from '@/components/providers/AuthProvider';
import { useBroker } from '@/context/BrokerContext';
import { FEATURES } from '@/config/features';
import { triggerHaptic } from '@/lib/haptics';
import type { StrategySessionItem } from '@/components/builder/StrategyHistorySidebar';
import {
  mergeAccountWorkspaceSessions,
  readWorkspaceSessions,
  useAccountWorkspaceSync,
  writeWorkspaceSessions,
} from '@/lib/account-workspace-client';

export interface AppSidebarProps {
  isMobileOpen?: boolean;
  onMobileClose?: () => void;
  currentSessionId?: string;
  onSelectSession?: (session: StrategySessionItem) => void;
  onNewSession?: () => void;
}

export function AppSidebar({
  isMobileOpen = false,
  onMobileClose,
  currentSessionId,
  onSelectSession,
  onNewSession,
}: AppSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const { isBrokerConnected, activeBrokerSession } = useBroker();

  const [isCollapsed, setIsCollapsed] = useState(false);
  const [sessions, setSessions] = useState<StrategySessionItem[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [hoveredSessionId, setHoveredSessionId] = useState<string | null>(null);

  // Restore collapsed preference from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem('crucible_sidebar_collapsed');
      if (saved !== null) {
        setIsCollapsed(saved === 'true');
      } else if (!user || (typeof window !== 'undefined' && window.innerWidth < 1280)) {
        setIsCollapsed(true);
      }
    } catch {}
  }, [user]);

  const toggleCollapse = () => {
    triggerHaptic('light');
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('crucible_sidebar_collapsed', String(next));
      } catch {}
      return next;
    });
  };

  // Keyboard shortcut Ctrl+B or Cmd+B to toggle sidebar
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleCollapse();
      }
    };
    const handleProgrammaticCollapse = (e: Event) => {
      const customEvent = e as CustomEvent<{ collapsed?: boolean }>;
      if (typeof customEvent?.detail?.collapsed === 'boolean') {
        const next = customEvent.detail.collapsed;
        setIsCollapsed((prev) => (prev === next ? prev : next));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('crucible-sidebar-collapse', handleProgrammaticCollapse);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('crucible-sidebar-collapse', handleProgrammaticCollapse);
    };
  }, []);

  // Load and persist saved strategy sessions (no fake seeds)
  useEffect(() => {
    const loadSessions = () => {
      const parsed = readWorkspaceSessions(user?.id || null);
      const clean = parsed.filter((session) => !session.id.startsWith('seed-'));
      setSessions(clean);
      if (clean.length !== parsed.length) writeWorkspaceSessions(user?.id || null, clean);
    };

    loadSessions();

    try {
      const active = localStorage.getItem('crucible_selected_session_id');
      if (active) setActiveSessionId(active);
    } catch {}

    const handleUpdate = () => loadSessions();
    const handleSessionChange = (e: Event) => {
      const detail = (e as CustomEvent<{ id?: string | null } | string | null>).detail;
      const id = typeof detail === 'object' && detail !== null ? detail.id : detail;
      if (typeof id === 'string') {
        setActiveSessionId(id);
      } else if (id === null) {
        setActiveSessionId(null);
      }
    };

    window.addEventListener('crucible-sessions-updated', handleUpdate);
    window.addEventListener('crucible-session-changed', handleSessionChange);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener('crucible-sessions-updated', handleUpdate);
      window.removeEventListener('crucible-session-changed', handleSessionChange);
      window.removeEventListener('storage', handleUpdate);
    };
  }, [user?.id]);

  useAccountWorkspaceSync(user?.id || null, (workspaces) => {
    setSessions((current) => {
      const merged = mergeAccountWorkspaceSessions(current, workspaces, user?.id || null);
      writeWorkspaceSessions(user?.id || null, merged);
      return merged;
    });
  });

  // Chronological categorization
  const groupedSessions = useMemo(() => {
    const today: StrategySessionItem[] = [];
    const yesterday: StrategySessionItem[] = [];
    const pastWeek: StrategySessionItem[] = [];
    const earlier: StrategySessionItem[] = [];

    const now = Date.now();
    const oneDay = 1000 * 60 * 60 * 24;
    const startOfToday = new Date().setHours(0, 0, 0, 0);
    const startOfYesterday = startOfToday - oneDay;
    const startOfPastWeek = startOfToday - 7 * oneDay;

    sessions.forEach((s) => {
      const time = s.createdAt || now;
      if (time >= startOfToday) {
        today.push(s);
      } else if (time >= startOfYesterday) {
        yesterday.push(s);
      } else if (time >= startOfPastWeek) {
        pastWeek.push(s);
      } else {
        earlier.push(s);
      }
    });

    return [
      { label: 'Today', items: today },
      { label: 'Yesterday', items: yesterday },
      { label: 'Previous 7 Days', items: pastWeek },
      { label: 'Earlier', items: earlier },
    ].filter((g) => g.items.length > 0);
  }, [sessions]);

  const handleNewStrategyClick = () => {
    triggerHaptic('medium');
    try {
      localStorage.removeItem('crucible_selected_session_id');
    } catch {}
    setActiveSessionId(null);
    if (onNewSession) {
      onNewSession();
    } else {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('crucible-new-strategy'));
        window.dispatchEvent(new CustomEvent('crucible-session-changed', { detail: { id: null } }));
      }
      if (pathname !== '/builder') {
        router.push('/builder');
      }
    }
    onMobileClose?.();
  };

  const handleSelectStrategyItem = (sess: StrategySessionItem) => {
    triggerHaptic('selection');
    setActiveSessionId(sess.id);
    try {
      localStorage.setItem('crucible_selected_session_id', sess.id);
      window.dispatchEvent(new CustomEvent('crucible-session-changed', { detail: { id: sess.id } }));
    } catch {}
    if (onSelectSession) {
      onSelectSession(sess);
    } else {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('crucible-select-strategy', { detail: sess }));
      }
      if (pathname !== '/builder') {
        router.push(`/builder?session=${encodeURIComponent(sess.id)}`);
      }
    }
    onMobileClose?.();
  };

  const handleDeleteSession = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('light');
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      try {
        writeWorkspaceSessions(user?.id || null, next);
        window.dispatchEvent(new CustomEvent('crucible-sessions-updated'));
      } catch {}
      return next;
    });
    if (id === activeSessionId || id === currentSessionId) {
      handleNewStrategyClick();
    }
  };

  const isStudioActive = pathname === '/builder' || pathname?.startsWith('/builder') || pathname === '/ai-builder';
  const isDashboardActive = pathname === '/dashboard' || pathname?.startsWith('/deployments') || pathname?.startsWith('/live');
  const isLibraryActive = pathname === '/strategies' || pathname?.startsWith('/templates');
  const isBrokersActive = pathname === '/brokers';
  const isMcpActive = Boolean(pathname?.startsWith('/mcp'));
  const isPortfolioActive = pathname === '/portfolio' || pathname?.startsWith('/portfolio');
  const isChartActive = pathname === '/chart' || pathname?.startsWith('/chart');
  const isScreenerActive = pathname === '/tools' || pathname?.startsWith('/quant-desk');

  const navLinkClass = (active: boolean, collapsed: boolean) =>
    `flex items-center gap-2.5 rounded-xl transition-all cursor-pointer ${
      collapsed ? 'p-2.5 justify-center' : 'px-3 py-2 text-xs font-sans'
    } ${
      active
        ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold border border-[var(--qp-border)] shadow-xs'
        : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border border-transparent'
    }`;

  const renderSidebarContent = (collapsed: boolean) => (
    <div className="flex flex-col h-full w-full bg-[var(--qp-nav-bg)] select-none text-[var(--qp-text)]">
      {/* Header: Brand Logo (Direct to Strategy Studio) + Collapse */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--qp-border)] px-3 sm:px-4">
        {!collapsed ? (
          <div className="flex items-center gap-2">
            <CrucibleLogo href="/builder" size="xs" />
          </div>
        ) : (
          <Link
            href="/builder"
            className="mx-auto flex h-7 w-7 min-h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded-lg hover:bg-[var(--qp-surface-hover)] transition"
            aria-label="Crucible Strategy Studio"
          >
            <FurnaceIcon className="w-5 h-5" />
          </Link>
        )}

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleCollapse}
            title={collapsed ? 'Expand Sidebar (Ctrl+B)' : 'Collapse Sidebar (Ctrl+B)'}
            className="hidden lg:flex p-1.5 rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border border-transparent hover:border-[var(--qp-border)] transition cursor-pointer"
            aria-label="Toggle sidebar collapse"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>

          {onMobileClose && (
            <button
              type="button"
              onClick={onMobileClose}
              className="lg:hidden p-1.5 rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
              aria-label="Close mobile navigation"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Top Action Row: New Strategy + Universal Search */}
      <div className="p-2 sm:p-3 shrink-0">
        {!collapsed ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleNewStrategyClick}
              className="flex-1 h-[38px] flex items-center justify-between px-3 rounded-xl bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] border border-[var(--qp-border)] hover:border-[var(--qp-accent-border)] shadow-xs transition-all group cursor-pointer active:scale-[0.98] min-w-0"
              title="Create a new strategy in Studio"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-1 rounded-lg bg-[var(--qp-accent-bg)] text-[var(--qp-accent)] border border-[var(--qp-accent-border)] group-hover:scale-105 transition-transform shrink-0">
                  <Plus className="w-3.5 h-3.5" />
                </div>
                <span className="font-semibold text-xs tracking-tight font-sans truncate">
                  New Strategy
                </span>
              </div>
            </button>

            <UniversalSearchTrigger
              variant="icon-only"
              className="h-[38px] w-[38px] p-0 shrink-0 flex items-center justify-center rounded-xl bg-[var(--qp-surface)] border-[var(--qp-border)] hover:bg-[var(--qp-surface-hover)] hover:border-[var(--qp-border-hover)] shadow-xs transition-all active:scale-95 cursor-pointer"
            />
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={handleNewStrategyClick}
              title="New Strategy"
              aria-label="New Strategy"
              className="w-10 h-10 mx-auto rounded-xl bg-[var(--qp-accent-bg)] text-[var(--qp-accent)] border border-[var(--qp-accent-border)] hover:opacity-90 flex items-center justify-center transition cursor-pointer active:scale-95 shadow-xs"
            >
              <Plus className="w-5 h-5" />
            </button>
            <UniversalSearchTrigger
              variant="icon-only"
              className="w-10 h-10 p-0 mx-auto rounded-xl bg-[var(--qp-surface)] border-[var(--qp-border)] hover:bg-[var(--qp-surface-hover)] flex items-center justify-center shadow-xs cursor-pointer"
            />
          </div>
        )}
      </div>

      {/* Scrollable Navigation + Recent Strategies */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-2 sm:px-3 space-y-4 pt-1">
        {/* SECTION 1: PRIMARY WORKSPACE */}
        <div className="space-y-1">
          {!collapsed && (
            <div className="px-2 pb-1 text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)] font-semibold">
              Workspace
            </div>
          )}

          {/* Strategy Studio (/builder) — Official Glowing Molten Furnace Mark */}
          <Link
            href="/builder"
            onClick={() => onMobileClose?.()}
            className={navLinkClass(isStudioActive, collapsed)}
            title="Strategy Studio"
          >
            <FurnaceIcon className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="truncate">Strategy Studio</span>}
          </Link>

          {/* Unified Trading Dashboard (/dashboard — Live Execution + Paper Board) */}
          <Link
            href="/dashboard"
            onClick={() => onMobileClose?.()}
            className={navLinkClass(isDashboardActive, collapsed)}
            title="Dashboard"
          >
            <Activity className={`w-4 h-4 shrink-0 ${isDashboardActive ? 'text-[var(--qp-accent)]' : 'text-[var(--qp-text-dim)]'}`} />
            {!collapsed && <span className="truncate">Dashboard</span>}
          </Link>

          {/* Strategy Library (/strategies) */}
          <Link
            href="/strategies"
            onClick={() => onMobileClose?.()}
            className={navLinkClass(isLibraryActive, collapsed)}
            title="Strategy Library"
          >
            <Layers className={`w-4 h-4 shrink-0 ${isLibraryActive ? 'text-[var(--qp-accent)]' : 'text-[var(--qp-text-dim)]'}`} />
            {!collapsed && <span className="truncate">Strategy Library</span>}
          </Link>

          {/* Brokers (/brokers) */}
          <Link
            href="/brokers"
            onClick={() => onMobileClose?.()}
            className={navLinkClass(isBrokersActive, collapsed)}
            title="Brokers & API Connections"
          >
            <Building2 className={`w-4 h-4 shrink-0 ${isBrokersActive ? 'text-[var(--qp-accent)]' : 'text-[var(--qp-text-dim)]'}`} />
            {!collapsed && (
              <div className="flex items-center justify-between flex-1 min-w-0 gap-1.5">
                <span className="truncate">Brokers</span>
                {user ? (
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${isBrokerConnected ? 'bg-emerald-500' : 'bg-[var(--qp-text-dim)]'}`}
                    title={isBrokerConnected ? 'Broker Connected' : 'No Broker Connected'}
                  />
                ) : (
                  <span className="text-[9px] font-sans uppercase px-1.5 py-0.5 rounded bg-[var(--qp-bg-secondary)] text-[var(--qp-text-dim)] border border-[var(--qp-border)] shrink-0">
                    BYOB
                  </span>
                )}
              </div>
            )}
          </Link>

          {/* MCP Connector (/mcp) */}
          <Link
            href="/mcp"
            onClick={() => onMobileClose?.()}
            className={navLinkClass(isMcpActive, collapsed)}
            title="MCP Connector"
          >
            <Plug className={`w-4 h-4 shrink-0 ${isMcpActive ? 'text-[var(--qp-accent)]' : 'text-[var(--qp-text-dim)]'}`} />
            {!collapsed && <span className="truncate">MCP Connector</span>}
          </Link>

          {/* Systematic Portfolio Desk (feature-gated) */}
          {FEATURES.ENABLE_PORTFOLIO_INVEST && (
            <Link
              href="/portfolio"
              data-tour="portfolio-link"
              onClick={() => onMobileClose?.()}
              className={navLinkClass(isPortfolioActive, collapsed)}
              title="Portfolio Desk"
            >
              <Briefcase className={`w-4 h-4 shrink-0 ${isPortfolioActive ? 'text-[var(--qp-accent)]' : 'text-[var(--qp-text-dim)]'}`} />
              {!collapsed && <span className="truncate">Portfolio Desk</span>}
            </Link>
          )}

          {/* Advisor & PM Multi-Client Desk */}
          <Link
            href="/advisor"
            onClick={() => onMobileClose?.()}
            className={navLinkClass(pathname === '/advisor' || pathname?.startsWith('/advisor'), collapsed)}
            title="Advisor Desk"
          >
            <Building2 className={`w-4 h-4 shrink-0 ${pathname === '/advisor' || pathname?.startsWith('/advisor') ? 'text-[var(--qp-accent)]' : 'text-[var(--qp-text-dim)]'}`} />
            {!collapsed && <span className="truncate">Advisor Desk</span>}
          </Link>
        </div>

        {/* SECTION 2: MARKET TOOLS */}
        <div className="space-y-1">
          {!collapsed && (
            <div className="px-2 pb-1 text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)] font-semibold">
              Market Tools
            </div>
          )}

          <Link
            href="/chart"
            onClick={() => onMobileClose?.()}
            className={navLinkClass(isChartActive, collapsed)}
            title="Trading Charts"
          >
            <LineChart className={`w-4 h-4 shrink-0 ${isChartActive ? 'text-[var(--qp-accent)]' : 'text-[var(--qp-text-dim)]'}`} />
            {!collapsed && <span className="truncate">Trading Charts</span>}
          </Link>

          <Link
            href="/tools"
            onClick={() => onMobileClose?.()}
            className={navLinkClass(isScreenerActive, collapsed)}
            title="Market Screener"
          >
            <Radar className={`w-4 h-4 shrink-0 ${isScreenerActive ? 'text-[var(--qp-accent)]' : 'text-[var(--qp-text-dim)]'}`} />
            {!collapsed && <span className="truncate">Market Screener</span>}
          </Link>
        </div>

        {/* SECTION 3: RECENT STRATEGIES */}
        <div className="space-y-2 pt-2 border-t border-[var(--qp-border)]/60">
          {!collapsed ? (
            <div className="flex items-center justify-between px-2 text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)] font-semibold">
              <span className="flex items-center gap-1.5">
                <Workflow className="w-3 h-3 text-[var(--qp-text-dim)]" />
                <span>Recent Strategies</span>
              </span>
              {sessions.length > 0 && (
                <span className="text-[9px] text-[var(--qp-text-dim)] tabular-nums">
                  {sessions.length}
                </span>
              )}
            </div>
          ) : (
            <div className="h-px w-full bg-[var(--qp-border)] my-1" />
          )}

          {!collapsed && sessions.length === 0 && (
            <div className="px-3 py-4 text-center rounded-xl border border-dashed border-[var(--qp-border)]/70 bg-[var(--qp-surface)]/30 mx-0.5">
              <Workflow className="w-4 h-4 text-[var(--qp-text-dim)] mx-auto mb-1.5 opacity-60" />
              <p className="text-[11px] font-medium text-[var(--qp-text-muted)]">No saved strategies</p>
              <p className="text-[10px] text-[var(--qp-text-dim)] mt-0.5">
                Build a rule in Studio to save it here
              </p>
            </div>
          )}

          {groupedSessions.map((group) => (
            <div key={group.label} className="space-y-1">
              {!collapsed && (
                <div className="px-2 pt-1 text-[9.5px] font-sans text-[var(--qp-text-dim)] font-medium">
                  {group.label}
                </div>
              )}

              {group.items.map((sess) => {
                const isSelected = sess.id === (currentSessionId || activeSessionId);
                const isHovered = sess.id === hoveredSessionId;

                return (
                  <div
                    key={sess.id}
                    className="relative group"
                    onMouseEnter={() => setHoveredSessionId(sess.id)}
                    onMouseLeave={() => setHoveredSessionId(null)}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectStrategyItem(sess)}
                      className={`w-full text-left rounded-xl transition-all cursor-pointer flex items-center gap-2 ${
                        collapsed ? 'p-2 justify-center' : 'p-2'
                      } ${
                        isSelected
                          ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold border border-[var(--qp-accent-border)] shadow-xs'
                          : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border border-transparent'
                      }`}
                      title={sess.title}
                    >
                      <Workflow
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected
                            ? 'text-[var(--qp-accent)]'
                            : 'text-[var(--qp-text-dim)] group-hover:text-[var(--qp-text-muted)]'
                        }`}
                      />

                      {!collapsed && (
                        <div className="flex-1 min-w-0 pr-6">
                          <div className="truncate text-xs leading-snug font-medium text-[var(--qp-text)]">
                            {sess.title}
                          </div>
                          {(sess.symbol || sess.returnPct !== undefined) && (
                            <div className="flex items-center gap-1.5 mt-0.5">
                              {sess.symbol && (
                                <span className="text-[9.5px] font-sans text-[var(--qp-text-dim)] truncate">
                                  {sess.symbol}
                                </span>
                              )}
                              {sess.returnPct !== undefined && (
                                <span
                                  className={`text-[9px] font-sans font-semibold px-1 py-0.2 rounded flex items-center gap-0.5 ${
                                    sess.returnPct >= 0
                                      ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                                      : 'bg-rose-500/10 text-rose-500 border border-rose-500/20'
                                  }`}
                                >
                                  {sess.returnPct >= 0 ? '+' : ''}
                                  {sess.returnPct}%
                                  {sess.sharpe !== undefined ? ` · SR ${sess.sharpe}` : ''}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </button>

                    {!collapsed && (isHovered || isSelected) && (
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSession(sess.id, e)}
                        title="Delete strategy"
                        aria-label={`Delete ${sess.title}`}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-rose-500/15 text-[var(--qp-text-dim)] hover:text-rose-500 transition shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ))}


        </div>
      </div>

      {/* Pinned Footer: Crisp Account Pill + Theme Toggle */}
      <div className="p-2 sm:p-3 border-t border-[var(--qp-border)] bg-[var(--qp-nav-bg)] shrink-0">
        {!collapsed ? (
          <>
            {user ? (
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <UserProfileButton variant="sidebar" />
                </div>
                <div className="shrink-0">
                  <ThemeToggle />
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <Link
                  href={pathname ? `/login?next=${encodeURIComponent(pathname)}` : '/login'}
                  className="flex-1 text-center px-3 py-2 rounded-lg text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] transition"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  className="flex-1 text-center px-3 py-2 rounded-lg text-xs font-medium bg-[var(--qp-text)] text-[var(--qp-bg)] hover:opacity-90 transition"
                >
                  Start Free
                </Link>
                <div className="shrink-0">
                  <ThemeToggle />
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center gap-2 w-full py-0.5">
            {user ? (
              <UserProfileButton variant="compact" />
            ) : (
              <Link
                href={pathname ? `/login?next=${encodeURIComponent(pathname)}` : '/login'}
                title="Sign In to Crucible"
                aria-label="Sign In to Crucible"
                className="w-9 h-9 rounded-xl bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-[var(--qp-border)] flex items-center justify-center transition active:scale-95 shadow-xs"
              >
                <User className="w-4 h-4" />
              </Link>
            )}
            <ThemeToggle />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Collapsible Aside */}
      <aside
        className={`sticky top-0 z-40 hidden h-dvh shrink-0 flex-col border-r border-[var(--qp-border)] bg-[var(--qp-nav-bg)] lg:flex select-none transition-all duration-200 ${
          isCollapsed ? 'w-16' : 'w-64'
        }`}
      >
        {renderSidebarContent(isCollapsed)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            onClick={onMobileClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
            aria-hidden="true"
          />

          <div className="relative w-[86vw] sm:w-[80vw] max-w-[360px] h-full bg-[var(--qp-nav-bg)] shadow-2xl z-10 flex flex-col animate-in slide-in-from-left duration-250 border-r border-[var(--qp-border)]">
            {renderSidebarContent(false)}
          </div>
        </div>
      )}
    </>
  );
}

export default AppSidebar;
