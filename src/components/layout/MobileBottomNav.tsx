'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'motion/react';
import { Activity, CandlestickChart, Menu } from 'lucide-react';
import { FurnaceIcon } from '@/components/brand/FurnaceIcon';
import { triggerHaptic } from '@/lib/haptics';

interface MobileBottomNavProps {
  onOpenToolsDrawer?: () => void;
  onOpenProfileSheet?: () => void;
  onOpenMoreSheet: () => void;
}

export function MobileBottomNav({ onOpenMoreSheet }: MobileBottomNavProps) {
  const pathname = usePathname();

  const isStudioActive =
    pathname === '/builder' ||
    pathname?.startsWith('/builder') ||
    pathname === '/ai-builder' ||
    pathname === '/portfolio' ||
    pathname?.startsWith('/portfolio') ||
    pathname === '/chat' ||
    pathname?.startsWith('/chat');
  const isLiveActive =
    pathname === '/dashboard' ||
    pathname?.startsWith('/deployments') ||
    pathname?.startsWith('/live') ||
    pathname === '/advisor' ||
    pathname?.startsWith('/advisor');
  const isMarketsActive =
    pathname === '/chart' ||
    pathname?.startsWith('/chart') ||
    pathname === '/tools' ||
    pathname?.startsWith('/tools');
  const isMoreActive =
    pathname === '/more' ||
    pathname?.startsWith('/more') ||
    pathname === '/brokers' ||
    pathname === '/strategies' ||
    pathname?.startsWith('/templates') ||
    pathname?.startsWith('/quant-desk') ||
    pathname?.startsWith('/settings') ||
    pathname?.startsWith('/billing');

  return (
    <nav
      aria-label="Crucible Mobile Navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 w-full bg-[var(--qp-nav-bg)]/95 backdrop-blur-md border-t border-[var(--qp-border)] pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1 px-2 select-none"
    >
      <div className="grid grid-cols-4 items-center max-w-md mx-auto">
        {/* 1. Studio (Strategy & Portfolio) */}
        <Link
          href="/builder"
          onClick={() => triggerHaptic('selection')}
          className={`relative group flex flex-col items-center justify-center rounded-xl transition-all duration-150 active:scale-95 touch-target min-h-[46px] py-1 ${
            isStudioActive ? 'text-[var(--qp-text)] font-semibold' : 'text-[var(--qp-text-muted)]'
          }`}
          title="Studio & Portfolio"
        >
          {isStudioActive && (
            <motion.div
              layoutId="mobileNavActivePill"
              className="absolute inset-x-1.5 inset-y-1 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] z-0"
              transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
            />
          )}
          <div className="relative z-10 p-0.5 rounded-lg">
            <FurnaceIcon className="w-5 h-5" />
          </div>
          <span className={`relative z-10 text-[10px] font-sans tracking-tight leading-none mt-0.5 ${isStudioActive ? 'text-[var(--qp-text)] font-semibold' : 'text-[var(--qp-text-muted)]'}`}>
            Studio
          </span>
        </Link>

        {/* 2. Live (Active Bots & Advisor Clients) */}
        <Link
          href="/dashboard"
          onClick={() => triggerHaptic('selection')}
          className={`relative group flex flex-col items-center justify-center rounded-xl transition-all duration-150 active:scale-95 touch-target min-h-[46px] py-1 ${
            isLiveActive ? 'text-[var(--qp-text)] font-semibold' : 'text-[var(--qp-text-muted)]'
          }`}
          title="Live & Advisor"
        >
          {isLiveActive && (
            <motion.div
              layoutId="mobileNavActivePill"
              className="absolute inset-x-1.5 inset-y-1 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] z-0"
              transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
            />
          )}
          <div className="relative z-10 p-0.5 rounded-lg">
            <Activity className={`w-5 h-5 ${isLiveActive ? 'text-[var(--qp-accent)]' : ''}`} />
          </div>
          <span className={`relative z-10 text-[10px] font-sans tracking-tight leading-none mt-0.5 ${isLiveActive ? 'text-[var(--qp-text)] font-semibold' : 'text-[var(--qp-text-muted)]'}`}>
            Live
          </span>
        </Link>

        {/* 3. Markets (Trading Charts & Screener) */}
        <Link
          href="/chart"
          onClick={() => triggerHaptic('selection')}
          className={`relative group flex flex-col items-center justify-center rounded-xl transition-all duration-150 active:scale-95 touch-target min-h-[46px] py-1 ${
            isMarketsActive ? 'text-[var(--qp-text)] font-semibold' : 'text-[var(--qp-text-muted)]'
          }`}
          title="Charts & Screener"
        >
          {isMarketsActive && (
            <motion.div
              layoutId="mobileNavActivePill"
              className="absolute inset-x-1.5 inset-y-1 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] z-0"
              transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
            />
          )}
          <div className="relative z-10 p-0.5 rounded-lg">
            <CandlestickChart className={`w-5 h-5 ${isMarketsActive ? 'text-[var(--qp-accent)]' : ''}`} />
          </div>
          <span className={`relative z-10 text-[10px] font-sans tracking-tight leading-none mt-0.5 ${isMarketsActive ? 'text-[var(--qp-text)] font-semibold' : 'text-[var(--qp-text-muted)]'}`}>
            Markets
          </span>
        </Link>

        {/* 4. More (Brokers, Charts, Screener, Settings) */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            onOpenMoreSheet();
          }}
          aria-label="Open More Tools & Settings"
          className={`relative group flex flex-col items-center justify-center rounded-xl transition-all duration-150 active:scale-95 touch-target min-h-[46px] py-1 cursor-pointer ${
            isMoreActive ? 'text-[var(--qp-text)] font-semibold' : 'text-[var(--qp-text-muted)]'
          }`}
          title="More Tools & Settings"
        >
          {isMoreActive && (
            <motion.div
              layoutId="mobileNavActivePill"
              className="absolute inset-x-1.5 inset-y-1 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] z-0"
              transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
            />
          )}
          <div className="relative z-10 p-0.5 rounded-lg">
            <Menu className={`w-5 h-5 ${isMoreActive ? 'text-[var(--qp-accent)]' : ''}`} />
          </div>
          <span className={`relative z-10 text-[10px] font-sans tracking-tight leading-none mt-0.5 ${isMoreActive ? 'text-[var(--qp-text)] font-semibold' : 'text-[var(--qp-text-muted)]'}`}>
            More
          </span>
        </button>
      </div>
    </nav>
  );
}

export default MobileBottomNav;
