'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { User, HelpCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { UniversalSearchTrigger } from '@/components/ui/UniversalSearchTrigger';
import { useApp } from '@/context/AppContext';
import { useBroker } from '@/context/BrokerContext';
import { getMarketSessionStatus, type MarketSessionBadgeInfo } from '@/lib/market-currency';
import { triggerHaptic } from '@/lib/haptics';

interface MobileHeaderProps {
  onOpenProfileSheet?: () => void;
}

function getWorkspaceTitle(pathname: string | null): string {
  if (!pathname || pathname === '/' || pathname.startsWith('/dashboard') || pathname.startsWith('/deployments') || pathname.startsWith('/live')) return 'Home';
  if (pathname.startsWith('/builder') || pathname === '/ai-builder') return 'Strategy Studio';
  if (pathname.startsWith('/strategies') || pathname.startsWith('/templates')) return 'Strategy Library';
  if (pathname.startsWith('/portfolio')) return 'Portfolio Desk';
  if (pathname.startsWith('/advisor')) return 'Advisor Desk';
  if (pathname.startsWith('/chat')) return 'Crucible AI';
  if (pathname.startsWith('/more')) return 'More';
  if (pathname.startsWith('/brokers')) return 'Brokers';
  if (pathname.startsWith('/mcp')) return 'MCP Connector';
  if (pathname.startsWith('/chart')) return 'Charts';
  if (pathname.startsWith('/tools') || pathname.startsWith('/quant-desk')) return 'Screener';
  if (pathname.startsWith('/analytics')) return 'Analytics';
  if (pathname.startsWith('/settings')) return 'Settings';
  if (pathname.startsWith('/billing')) return 'Billing';
  if (pathname.startsWith('/compliance')) return 'Compliance';
  if (pathname.startsWith('/manual')) return 'Manual';
  return 'Crucible';
}

export function MobileHeader({ onOpenProfileSheet }: MobileHeaderProps) {
  const pathname = usePathname();
  const { marketRegime } = useApp();
  const { isBrokerConnected, sessionStatus: brokerSessionStatus } = useBroker();

  // Portfolio Desk renders the NSE / NIFTY 50 universe, so sync its market badge to IN · INR
  const isPortfolioRoute = pathname?.startsWith('/portfolio');
  const effectiveRegime = isPortfolioRoute ? ('INDIA' as const) : marketRegime;

  const workspaceTitle = getWorkspaceTitle(pathname);
  const [sessionStatus, setSessionStatus] = useState<MarketSessionBadgeInfo>(() =>
    getMarketSessionStatus(effectiveRegime)
  );

  useEffect(() => {
    setSessionStatus(getMarketSessionStatus(effectiveRegime));
    const interval = setInterval(() => {
      setSessionStatus(getMarketSessionStatus(effectiveRegime));
    }, 60_000);
    return () => clearInterval(interval);
  }, [effectiveRegime]);

  const brokerDotClass = isBrokerConnected
    ? 'bg-emerald-500'
    : brokerSessionStatus === 'EXPIRED' || brokerSessionStatus === 'EXPIRING'
      ? 'bg-amber-500'
      : 'bg-[var(--qp-text-dim)]';

  return (
    <header className="lg:hidden sticky top-0 z-40 w-full min-h-[52px] px-3.5 py-1.5 bg-white/80 dark:bg-[#111114]/80 backdrop-blur-xl border-b border-[var(--qp-border)] flex items-center justify-between gap-2 pt-[max(0.375rem,env(safe-area-inset-top))] select-none transition-colors duration-200">
      {/* Left: Workspace Title + Synced Market Pill (Zero hamburger drawer) */}
      <div className="flex items-center gap-2 min-w-0">
        <h1 className="text-[15px] font-semibold tracking-tight text-[var(--qp-text)] truncate">
          {workspaceTitle}
        </h1>
        <Link
          href="/settings"
          onClick={() => triggerHaptic('selection')}
          className="inline-flex items-center gap-1.5 px-2 py-0.5 min-h-[26px] rounded-full border border-[var(--qp-border)] bg-[var(--qp-surface)]/90 text-[var(--qp-text-muted)] text-[11px] font-sans font-medium tracking-tight shrink-0 touch-manipulation"
          title={sessionStatus.detail}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${sessionStatus.isOpen ? 'bg-emerald-500' : 'bg-[var(--qp-text-dim)]'
              }`}
          />
          <span>{effectiveRegime !== 'US' ? 'IN · INR' : 'US · USD'}</span>
        </Link>
      </div>

      {/* Right: 1-Tap Broker Status Pill + Search + Guide / Profile */}
      <div className="flex items-center gap-1 shrink-0">
        <motion.div whileTap={{ scale: 0.97 }} transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}>
          <Link
            href="/brokers"
            onClick={() => triggerHaptic('selection')}
            className="inline-flex items-center gap-1.5 px-2.5 min-h-[36px] rounded-full border border-[var(--qp-border)] bg-[var(--qp-surface)]/90 text-[11px] font-medium text-[var(--qp-text)] touch-manipulation"
            title="Broker Connections"
          >
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${brokerDotClass}`} />
            <span>Broker</span>
          </Link>
        </motion.div>

        {isPortfolioRoute ? (
          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={() => {
              triggerHaptic('light');
              window.dispatchEvent(new CustomEvent('open-portfolio-guide'));
            }}
            aria-label="Open Portfolio Guide"
            className="w-11 h-11 rounded-xl flex items-center justify-center text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] touch-manipulation cursor-pointer shrink-0"
          >
            <HelpCircle className="w-[18px] h-[18px]" />
          </motion.button>
        ) : (
          <UniversalSearchTrigger
            variant="icon-only"
            className="w-11 h-11 p-0 rounded-xl flex items-center justify-center text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] touch-manipulation cursor-pointer shrink-0"
          />
        )}

        {onOpenProfileSheet && (
          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={() => {
              triggerHaptic('light');
              onOpenProfileSheet();
            }}
            aria-label="Open Profile & Account"
            className="w-11 h-11 rounded-xl flex items-center justify-center text-[var(--qp-text)] touch-manipulation cursor-pointer shrink-0"
          >
            <User className="w-[18px] h-[18px]" />
          </motion.button>
        )}
      </div>
    </header>
  );
}

export default MobileHeader;
