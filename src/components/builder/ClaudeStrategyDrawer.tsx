'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  X,
  Search,
  Plus,
  Clock,
  Layers,
  Building2,
  BarChart3,
  BookOpen,
  Trash2,
  ChevronRight,
  Sparkles,
  ExternalLink,
  ShieldCheck,
  Flame,
  User,
} from 'lucide-react';
import { CountryFlag } from '@/components/ui/CountryFlag';
import { useAuth } from '@/components/providers/AuthProvider';
import { useBroker } from '@/context/BrokerContext';
import { readWorkspaceSessions, writeWorkspaceSessions } from '@/lib/account-workspace-client';
import type { StrategySessionItem } from '@/components/builder/StrategyHistorySidebar';
import { triggerHaptic } from '@/lib/haptics';

interface ClaudeStrategyDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currentSessionId?: string;
  onSelectSession: (session: StrategySessionItem) => void;
  onNewSession: () => void;
  onOpenBlueprints?: () => void;
  onOpenBrokerModal?: () => void;
  onOpenTearsheet?: () => void;
  onOpenManual?: () => void;
}

export function ClaudeStrategyDrawer({
  isOpen,
  onClose,
  currentSessionId,
  onSelectSession,
  onNewSession,
  onOpenBlueprints,
  onOpenBrokerModal,
  onOpenTearsheet,
  onOpenManual,
}: ClaudeStrategyDrawerProps) {
  const { user, tier } = useAuth();
  const { primaryBroker, sessionStatus, connectedBrokers } = useBroker();
  const [sessions, setSessions] = useState<StrategySessionItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  // 1. Hydrate sessions from storage
  useEffect(() => {
    if (!isOpen) return;
    setSessions(readWorkspaceSessions(user?.id || null).filter((session) => !session.id.startsWith('seed-')));
  }, [isOpen, user?.id]);

  // Lock body scroll when open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  // 2. Filter sessions by search query
  const filteredSessions = useMemo(() => {
    if (!searchQuery.trim()) return sessions;
    const q = searchQuery.toLowerCase();
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.symbol.toLowerCase().includes(q) ||
        (s.summary && s.summary.toLowerCase().includes(q))
    );
  }, [sessions, searchQuery]);

  const handleDeleteSession = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('light');
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      try {
        writeWorkspaceSessions(user?.id || null, next);
      } catch {}
      return next;
    });
  };

  if (!isOpen) return null;

  const getUserInitials = () => {
    if (!user) return 'TR';
    if (user.user_metadata?.full_name) {
      const parts = user.user_metadata.full_name.trim().split(' ');
      if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
      return parts[0].substring(0, 2).toUpperCase();
    }
    if (user.email) return user.email.substring(0, 2).toUpperCase();
    return 'TR';
  };

  const getUserDisplayName = () => {
    if (!user) return 'Guest Trader';
    return user.user_metadata?.full_name || user.email?.split('@')[0] || 'Trader';
  };

  return (
    <div className="fixed inset-0 z-50 lg:hidden flex select-none animate-in fade-in duration-200">
      {/* 1. Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
        aria-hidden="true"
      />

      {/* 2. Slide-In Claude Style Drawer from Left */}
      <div className="relative w-[84vw] max-w-sm h-full bg-[var(--qp-bg)]/98 backdrop-blur-2xl border-r border-[var(--qp-border)] shadow-2xl flex flex-col justify-between z-10 overflow-hidden animate-in slide-in-from-left duration-250 ease-out safe-bottom font-sans">

        {/* TOP: Header + Search + New Strategy */}
        <div className="p-3.5 space-y-3 shrink-0 border-b border-[var(--qp-border)]/60">
          {/* Top Title Row with Close X */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-500">
                <Flame className="w-4 h-4 text-amber-500" />
              </div>
              <span className="font-bold text-sm text-[var(--qp-text)] tracking-tight">
                Crucible AI
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="p-1.5 rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)] transition active:scale-95 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Search Bar (Claude style) */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--qp-text-dim)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search strategies & prompts..."
              className="w-full bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl pl-9 pr-3 py-1.5 text-xs text-[var(--qp-text)] placeholder-[var(--qp-text-dim)] focus:outline-none focus:border-amber-500/40 transition-colors font-sans"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] text-xs"
              >
                ✕
              </button>
            )}
          </div>

          {/* + New Chat Button */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              onNewSession();
              onClose();
            }}
            className="w-full py-2 px-3 rounded-xl bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] hover:border-amber-500/40 text-[var(--qp-text)] text-xs font-semibold flex items-center justify-between shadow-2xs active:scale-[0.98] transition cursor-pointer group"
          >
            <div className="flex items-center gap-2">
              <Plus className="w-4 h-4 text-amber-500 group-hover:rotate-90 transition-transform" />
              <span>New Chat</span>
            </div>
            <span className="text-[10px] font-sans text-[var(--qp-text-dim)]">Cmd+N</span>
          </button>
        </div>

        {/* MIDDLE: Quick Tools + Recents List (Scrollable) */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4 touch-pan-y overscroll-contain text-xs font-sans">

          {/* Quick Categories (Projects / Artifacts equivalent from Claude Image 3) */}
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onClose();
                onOpenBlueprints?.();
              }}
              className="w-full flex items-center justify-between p-2 rounded-xl text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)] transition active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Layers className="w-4 h-4 text-sky-400" />
                <span className="font-medium text-xs">Strategy Blueprints</span>
              </div>
              <span className="text-[10px] font-sans text-zinc-500">40 schemas</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onClose();
                onOpenBrokerModal?.();
              }}
              className="w-full flex items-center justify-between p-2 rounded-xl text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)] transition active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Building2 className="w-4 h-4 text-emerald-400" />
                <span className="font-medium text-xs">Broker Gateway</span>
              </div>
              <span className={`text-[10px] font-sans ${sessionStatus === 'ACTIVE' ? 'text-emerald-400' : 'text-amber-400'}`}>
                {connectedBrokers.length > 0 ? (sessionStatus === 'ACTIVE' ? 'Connected' : 'Reconnect') : 'Not Setup'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onClose();
                onOpenTearsheet?.();
              }}
              className="w-full flex items-center justify-between p-2 rounded-xl text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)] transition active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <BarChart3 className="w-4 h-4 text-purple-400" />
                <span className="font-medium text-xs">Analytics Tearsheet</span>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-[var(--qp-text-dim)]" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onClose();
                onOpenManual?.();
              }}
              className="w-full flex items-center justify-between p-2 rounded-xl text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)] transition active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <BookOpen className="w-4 h-4 text-amber-400" />
                <span className="font-medium text-xs">User Manual &amp; Docs</span>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-[var(--qp-text-dim)]" />
            </button>
          </div>

          {/* Recent Chats Section */}
          <div className="space-y-1.5 pt-2 border-t border-[var(--qp-border)]/60">
            <div className="flex items-center justify-between px-1">
              <span className="text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)] font-semibold">
                Recent Chats
              </span>
              <span className="text-[10px] font-sans text-[var(--qp-text-dim)]">
                {filteredSessions.length}
              </span>
            </div>

            {filteredSessions.length === 0 ? (
              <div className="py-6 text-center space-y-1">
                <p className="text-xs text-[var(--qp-text-dim)]">No recent chats found</p>
                <p className="text-[10px] text-zinc-500">Describe a strategy to start chatting</p>
              </div>
            ) : (
              <div className="space-y-0.5">
                {filteredSessions.map((sess) => {
                  const isSelected = sess.id === currentSessionId;
                  return (
                    <div
                      key={sess.id}
                      onClick={() => {
                        triggerHaptic('selection');
                        onSelectSession(sess);
                        onClose();
                      }}
                      className={`group w-full p-2.5 rounded-xl transition-all flex items-center justify-between gap-2 cursor-pointer active:scale-[0.99] ${
                        isSelected
                          ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold border border-[var(--qp-border)] shadow-xs'
                          : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)] border border-transparent'
                      }`}
                    >
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <CountryFlag country={sess.market === 'US' ? 'US' : 'IN'} className="w-3 h-2 rounded-2xs shrink-0" />
                          <span className="text-xs font-medium truncate text-[var(--qp-text)] group-hover:text-amber-400 transition-colors">
                            {sess.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[10px] font-sans text-[var(--qp-text-dim)] pl-4.5">
                          <span>{sess.symbol} · {sess.timeframe}</span>
                          {sess.returnPct !== undefined && (
                            <span className={sess.returnPct >= 0 ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                              {sess.returnPct >= 0 ? '+' : ''}{sess.returnPct.toFixed(1)}%
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Delete icon */}
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSession(sess.id, e)}
                        title="Delete session"
                        className="p-1 rounded text-[var(--qp-text-dim)] hover:text-rose-400 hover:bg-rose-500/10 transition opacity-0 group-hover:opacity-100 shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* BOTTOM: User Account Footer (Claude Image 3 style) */}
        <div className="p-3 border-t border-[var(--qp-border)]/60 bg-[var(--qp-surface)]/60 flex items-center justify-between shrink-0">
          <Link
            href="/settings"
            onClick={onClose}
            className="flex items-center gap-2.5 min-w-0 group cursor-pointer"
          >
            <div className="w-8 h-8 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-xs font-bold font-sans text-[var(--qp-text)] flex items-center justify-center shrink-0">
              {getUserInitials()}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--qp-text)] truncate group-hover:text-amber-400 transition-colors">
                {getUserDisplayName()}
              </div>
              <div className="text-[10px] font-sans text-[var(--qp-text-dim)] flex items-center gap-1">
                <span className="capitalize">{tier || 'Free'}</span>
                <span>·</span>
                <span className="text-emerald-400">Online</span>
              </div>
            </div>
          </Link>

          <Link
            href="/pricing"
            onClick={onClose}
            className="px-2 py-1 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-500 text-[10px] font-semibold font-sans hover:bg-amber-500/20 transition active:scale-95"
          >
            Upgrade
          </Link>
        </div>
      </div>
    </div>
  );
}

export default ClaudeStrategyDrawer;
