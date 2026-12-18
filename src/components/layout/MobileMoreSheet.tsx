'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  X,
  CandlestickChart,
  Sparkles,
  SlidersHorizontal,
  Radar,
  ShieldCheck,
  Building2,
  BookOpen,
  ArrowRight,
  RefreshCw,
  Zap,
  ShieldAlert,
  Layers,
  ChevronRight,
  LineChart,
  Receipt,
  Scale,
  Activity,
  Headphones,
  PieChart,
  Plug,
  Settings,
  User,
} from 'lucide-react';
import { useBroker } from '@/context/BrokerContext';
import { BrokerReconnectSheet } from '@/components/broker/BrokerReconnectSheet';
import { BrokerOnboardingModal } from '@/components/broker/BrokerOnboardingModal';
import { UserManualModal } from '@/components/manual/UserManualModal';
import { SlideToConfirm } from '@/components/ui/SlideToConfirm';
import { createClient } from '@/lib/supabase/browser';
import { FEATURES } from '@/config/features';
import { McpBrandIcon } from '@/components/icons/ChannelIcons';

interface MobileMoreSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileMoreSheet({ isOpen, onClose }: MobileMoreSheetProps) {
  const { primaryBroker, connectedBrokers, sessionStatus } = useBroker();
  const [isReconnectSheetOpen, setIsReconnectSheetOpen] = useState(false);
  const [isOnboardingModalOpen, setIsOnboardingModalOpen] = useState(false);
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);

  if (!isOpen) return null;

  const handleGlobalEmergencyKill = async () => {
    try {
      const supabase = createClient();
      await Promise.allSettled([
        supabase.from('deployments').update({ status: 'STOPPED' }).eq('status', 'ACTIVE'),
        supabase.from('active_bots').update({ status: 'STOPPED' }).eq('status', 'ACTIVE'),
      ]);
      const gcpUrl = process.env.NEXT_PUBLIC_GCP_BACKTEST_SERVICE_URL;
      if (gcpUrl) {
        await fetch(`${gcpUrl}/deploy/stop/all`, { method: 'POST' }).catch(() => {});
      }
    } catch (err) {
      console.error('[Emergency Stop Error]:', err);
    }
  };

  const institutionalDesks = [
    {
      title: 'Interactive Trading Charts',
      badge: 'TRADINGVIEW',
      desc: 'Real-time multi-timeframe candles, indicators & drawings',
      icon: CandlestickChart,
      href: '/chart',
      color: 'text-orange-400',
      bg: 'bg-orange-500/10',
      border: 'border-orange-500/25',
    },
    {
      title: 'Real-Time Market Screener',
      badge: 'LIVE SCAN',
      desc: 'Volume breakouts, PCR shifts & multi-factor filters',
      icon: Radar,
      href: '/tools?tab=screener',
      color: 'text-blue-400',
      bg: 'bg-blue-500/10',
      border: 'border-blue-500/25',
    },
  ];

  return (
    <>
      <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end animate-in fade-in duration-200 select-none">
        {/* Backdrop */}
        <div
          onClick={onClose}
          className="fixed inset-0 bg-black/65 backdrop-blur-xs transition-opacity"
          aria-hidden="true"
        />

        {/* Slide-Up Bottom Sheet */}
        <div className="relative w-full max-h-[88vh] bg-[var(--qp-surface)] border-t border-[var(--qp-border)] rounded-t-3xl shadow-2xl flex flex-col z-10 overflow-hidden animate-in slide-in-from-bottom duration-250 ease-out safe-bottom font-sans">
          {/* Drag Handle */}
          <div className="pt-3 pb-1 flex justify-center cursor-pointer" onClick={onClose}>
            <div className="w-10 h-1 rounded-full bg-slate-400/40 dark:bg-slate-600/60" />
          </div>

          {/* Header */}
          <div className="px-4 py-2.5 flex items-center justify-between border-b border-[var(--qp-border)]/60">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold font-sans text-[var(--qp-text)]">
                Tools
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close More Sheet"
              className="p-1.5 rounded-xl bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scrollable Content */}
          <div className="flex-1 overflow-y-auto p-4 space-y-5 touch-pan-y overscroll-contain">
            {/* 0. Account, Settings & Brokers (iOS grouped inset list) */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-[var(--qp-text-dim)] px-1 block">
                Account &amp; Workspace
              </span>
              <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg)] divide-y divide-[var(--qp-border)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    window.dispatchEvent(new CustomEvent('open-mobile-profile-sheet'));
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 hover:bg-[var(--qp-surface-hover)] transition active:scale-[0.99] cursor-pointer text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-center text-[var(--qp-text-muted)] shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--qp-text)]">Account &amp; Plan</div>
                      <div className="text-[11px] text-[var(--qp-text-dim)] truncate">Profile, subscription &amp; sign out</div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--qp-text-dim)] shrink-0" />
                </button>

                <Link
                  href="/settings"
                  onClick={onClose}
                  className="flex items-center justify-between px-3.5 py-2.5 hover:bg-[var(--qp-surface-hover)] transition active:scale-[0.99] cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-center text-[var(--qp-text-muted)] shrink-0">
                      <Settings className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--qp-text)]">Platform Settings</div>
                      <div className="text-[11px] text-[var(--qp-text-dim)] truncate">Market region, daily digest &amp; alerts</div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--qp-text-dim)] shrink-0" />
                </Link>

                <Link
                  href="/brokers"
                  onClick={onClose}
                  className="flex items-center justify-between px-3.5 py-2.5 hover:bg-[var(--qp-surface-hover)] transition active:scale-[0.99] cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-center text-[var(--qp-text-muted)] shrink-0">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--qp-text)]">Brokers</div>
                      <div className="text-[11px] text-[var(--qp-text-dim)] truncate">
                        {connectedBrokers.length > 0
                          ? sessionStatus === 'ACTIVE'
                            ? `${primaryBroker || 'Broker'} connected`
                            : `${primaryBroker || 'Broker'} reconnect required`
                          : 'Connect brokerage API'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {connectedBrokers.length > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsReconnectSheetOpen(true);
                        }}
                        className="px-2 py-1 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[10px] font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]"
                      >
                        Renew
                      </button>
                    )}
                    <ChevronRight className="w-4 h-4 text-[var(--qp-text-dim)]" />
                  </div>
                </Link>
              </div>
            </div>

            {/* 1. Integrations (unified monochrome grouped list) */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-[var(--qp-text-dim)] px-1 block">
                Integrations
              </span>
              <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg)] divide-y divide-[var(--qp-border)] overflow-hidden">
                <Link
                  href="/mcp"
                  onClick={onClose}
                  className="flex items-center justify-between px-3.5 py-2.5 hover:bg-[var(--qp-surface-hover)] transition active:scale-[0.99] cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-[#818CF8] shrink-0">
                      <McpBrandIcon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--qp-text)]">MCP Server</div>
                      <div className="text-[11px] text-[var(--qp-text-dim)] truncate">Connect Claude or Cursor</div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--qp-text-dim)] shrink-0" />
                </Link>
              </div>
            </div>

            {/* 2. Desks & Tools (iOS grouped inset list) */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-[var(--qp-text-dim)] px-1 block">
                Desks &amp; Tools
              </span>
              <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg)] divide-y divide-[var(--qp-border)] overflow-hidden">
                {institutionalDesks.map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <Link
                      key={tool.title}
                      href={tool.href}
                      onClick={onClose}
                      className="flex items-center justify-between px-3.5 py-2.5 hover:bg-[var(--qp-surface-hover)] transition active:scale-[0.99] cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-center text-[var(--qp-text-muted)] shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="text-left min-w-0">
                          <div className="text-xs font-medium text-[var(--qp-text)] truncate">
                            {tool.title}
                          </div>
                          <p className="text-[11px] text-[var(--qp-text-dim)] truncate">
                            {tool.desc}
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[var(--qp-text-dim)] shrink-0 ml-2" />
                    </Link>
                  );
                })}
              </div>
            </div>

            {/* 3. Help & Documentation */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-[var(--qp-text-dim)] px-1 block">
                Help
              </span>
              <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg)] divide-y divide-[var(--qp-border)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    setIsManualModalOpen(true);
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 hover:bg-[var(--qp-surface-hover)] transition active:scale-[0.99] cursor-pointer text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-center text-[var(--qp-text-muted)] shrink-0">
                      <BookOpen className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--qp-text)]">User Manual &amp; Docs</div>
                      <div className="text-[11px] text-[var(--qp-text-dim)] truncate">Compiler specs, risk limits &amp; guides</div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--qp-text-dim)] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    setTimeout(() => {
                      if (typeof window !== 'undefined') {
                        window.dispatchEvent(
                          new CustomEvent('open-support-chat', { detail: { open: true } })
                        );
                      }
                    }, 150);
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 hover:bg-[var(--qp-surface-hover)] transition active:scale-[0.99] cursor-pointer text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-center text-[var(--qp-text-muted)] shrink-0">
                      <Headphones className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--qp-text)]">24/7 Support Desk</div>
                      <div className="text-[11px] text-[var(--qp-text-dim)] truncate">Broker diagnostics, billing &amp; tickets</div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--qp-text-dim)] shrink-0" />
                </button>
              </div>
            </div>

            {/* 4. Global Emergency Circuit Breaker */}
            <div className="p-3.5 rounded-xl bg-rose-950/20 border border-rose-500/25 space-y-2.5">
              <div className="flex items-center gap-2 text-rose-400">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span className="text-xs font-semibold">Emergency Circuit Breaker</span>
              </div>
              <p className="text-[11px] text-rose-300/80 leading-relaxed">
                Cancels all pending broker orders and halts active runners immediately.
              </p>
              <SlideToConfirm
                onConfirm={handleGlobalEmergencyKill}
                label="Slide to halt all bots"
                confirmedLabel="All bots stopped"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Sub-modals */}
      <BrokerReconnectSheet
        isOpen={isReconnectSheetOpen}
        onClose={() => setIsReconnectSheetOpen(false)}
      />

      <BrokerOnboardingModal
        isOpen={isOnboardingModalOpen}
        onClose={() => setIsOnboardingModalOpen(false)}
      />

      <UserManualModal
        isOpen={isManualModalOpen}
        onClose={() => setIsManualModalOpen(false)}
        initialSection="overview"
      />
    </>
  );
}

export default MobileMoreSheet;
