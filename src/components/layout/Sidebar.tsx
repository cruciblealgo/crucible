'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Layers,
  Settings,
  Zap,
  ChevronRight,
  ShieldCheck,
  Radar,
  Radio,
  BarChart3,
  Receipt,
  LineChart,
  Building2,
  Shield,
  BookOpen,
  Activity,
  Stethoscope,
  Headphones,
  Plug,
} from 'lucide-react';
import { UserProfileButton } from '@/components/ui/UserProfileButton';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';
import { FurnaceIcon } from '@/components/brand/FurnaceIcon';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { UniversalSearchTrigger } from '@/components/ui/UniversalSearchTrigger';
import { MarketRegimeToggle } from '@/components/ui/MarketRegimeToggle';
import KillSwitchModal from '@/components/dashboard/kill-switch-modal';
import { useApp } from '@/context/AppContext';

export interface NavSubItem {
  name: string;
  href: string;
  icon: React.ElementType<{ className?: string }>;
}

export interface NavTabItem {
  id: string;
  name: string;
  href?: string;
  icon: React.ElementType<{ className?: string }>;
  subItems?: NavSubItem[];
}

const SYSTEM_TAB: NavTabItem = {
  id: 'system',
  name: 'System',
  icon: Settings,
  subItems: [
    { name: 'Settings', href: '/settings', icon: Settings },
    { name: 'UX Doctor & Telemetry', href: '/admin/ux-doctor', icon: Stethoscope },
    { name: 'User Manual', href: '/manual', icon: BookOpen },
  ],
};

const rowClass = (active: boolean) =>
  `flex items-center gap-3 rounded-xl px-3 py-2 text-sm apple-press transition-all duration-200 cursor-pointer ${
    active
      ? 'bg-zinc-900/80 dark:bg-white/10 text-[var(--qp-text)] font-medium shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12),0_2px_8px_-2px_rgba(0,0,0,0.2)] border border-black/5 dark:border-white/10'
      : 'text-[var(--qp-text-muted)] hover:bg-black/5 dark:hover:bg-white/5 hover:text-[var(--qp-text)] border border-transparent'
  }`;

export function Sidebar() {
  const pathname = usePathname();
  const { marketRegime } = useApp();
  const isUS = marketRegime === 'US';
  const [isKillSwitchOpen, setIsKillSwitchOpen] = useState(false);

  const mainTabs = useMemo<NavTabItem[]>(() => [
    {
      id: 'dashboard',
      name: 'Dashboard',
      href: '/dashboard',
      icon: LayoutDashboard,
    },
    {
      id: 'strategy',
      name: 'Strategy',
      icon: FurnaceIcon,
      subItems: [
        { name: 'Strategy Studio', href: '/builder', icon: FurnaceIcon },
        { name: 'Strategy Lab', href: '/strategies', icon: Layers },
      ],
    },
    {
      id: 'reality-check',
      name: 'Reality Check',
      icon: Activity,
      subItems: [
        { name: 'Market Scanner', href: '/quant-desk/intel', icon: Radar },
        { name: 'Trading Chart', href: '/chart', icon: LineChart },
        { name: 'Stress Test & DD', href: '/analytics', icon: BarChart3 },
        { name: 'Taxes & Fees (TCA)', href: '/quant-desk/tca', icon: Receipt },
      ],
    },
    {
      id: 'safeguard-launch',
      name: 'Safeguard & Launch',
      icon: ShieldCheck,
      subItems: [
        { name: 'Deployments', href: '/deployments', icon: Zap },
        { name: 'Live Monitor', href: '/live', icon: Radio },
        { name: 'Broker Gateway', href: '/brokers', icon: Building2 },
        { name: 'MCP Connector', href: '/mcp', icon: Plug },
        { name: isUS ? 'Regulatory Compliance' : 'SEBI Compliance', href: '/compliance', icon: Shield },
      ],
    },
  ], [isUS]);

  const getActiveTabId = () => {
    if (pathname === '/dashboard') return 'dashboard';
    for (const tab of mainTabs) {
      if (tab.subItems?.some((sub: NavSubItem) => pathname === sub.href || pathname?.startsWith(`${sub.href}/`))) {
        return tab.id;
      }
    }
    if (SYSTEM_TAB.subItems?.some(sub => pathname === sub.href || pathname?.startsWith(`${sub.href}/`))) {
      return SYSTEM_TAB.id;
    }
    return null;
  };

  const activeTabId = getActiveTabId();

  const [openTabs, setOpenTabs] = useState<Record<string, boolean>>({
    strategy: activeTabId === 'strategy',
    'reality-check': activeTabId === 'reality-check',
    'safeguard-launch': activeTabId === 'safeguard-launch',
    system: activeTabId === 'system',
  });

  useEffect(() => {
    if (activeTabId && activeTabId !== 'dashboard') {
      setOpenTabs(prev => ({ ...prev, [activeTabId]: true }));
    }
  }, [activeTabId]);

  const toggleTab = (tabId: string) => {
    setOpenTabs(prev => ({ ...prev, [tabId]: !prev[tabId] }));
  };

  useEffect(() => {
    const handleOpenKillSwitch = () => setIsKillSwitchOpen(true);
    window.addEventListener('open-kill-switch', handleOpenKillSwitch);
    return () => window.removeEventListener('open-kill-switch', handleOpenKillSwitch);
  }, []);

  const renderTab = (tab: NavTabItem) => {
    const isDashboard = tab.href === '/dashboard';
    const isParentActive = activeTabId === tab.id;
    const isOpen = openTabs[tab.id] ?? false;
    const Icon = tab.icon;

    if (isDashboard && tab.href) {
      const active = pathname === '/dashboard';
      return (
        <Link
          key={tab.id}
          href={tab.href}
          aria-current={active ? 'page' : undefined}
          className={rowClass(active)}
        >
          <Icon className="h-4 w-4 shrink-0" />
          <span>{tab.name}</span>
        </Link>
      );
    }

    return (
      <div key={tab.id} className="space-y-0.5">
        <button
          type="button"
          onClick={() => toggleTab(tab.id)}
          className={`w-full justify-between ${rowClass(isParentActive)}`}
        >
          <span className="flex items-center gap-3">
            <Icon className="h-4 w-4 shrink-0" />
            <span>{tab.name}</span>
          </span>
          <ChevronRight
            aria-hidden="true"
            className={`h-3.5 w-3.5 text-[var(--qp-text-dim)] transition-transform duration-200 ${
              isOpen ? 'rotate-90 text-[var(--qp-text)]' : ''
            }`}
          />
        </button>

        {isOpen && tab.subItems && (
          <div className="ml-3 pl-3 border-l border-[var(--qp-border)] space-y-0.5 py-1">
            {tab.subItems.map(sub => {
              const subActive = pathname === sub.href || pathname?.startsWith(`${sub.href}/`);
              const SubIcon = sub.icon;
              return (
                <Link
                  key={sub.href}
                  href={sub.href}
                  aria-current={subActive ? 'page' : undefined}
                  className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                    subActive
                      ? 'bg-[var(--qp-surface)] font-medium text-[var(--qp-text)]'
                      : 'text-[var(--qp-text-muted)] hover:bg-[var(--qp-surface-hover)] hover:text-[var(--qp-text)]'
                  }`}
                >
                  <SubIcon className="h-3.5 w-3.5 shrink-0 text-[var(--qp-text-dim)]" />
                  <span className="truncate">{sub.name}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <aside className="sticky top-0 z-40 hidden h-dvh w-64 shrink-0 flex-col border-r border-[var(--qp-border)] bg-[var(--qp-nav-bg)] lg:flex select-none">
        <div className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--qp-border)] px-4">
          <CrucibleLogo href="/dashboard" size="xs" />
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <UserProfileButton variant="compact" />
          </div>
        </div>

        <div className="px-3 pt-3 space-y-2">
          <MarketRegimeToggle variant="full" />
          <UniversalSearchTrigger variant="full" />
        </div>

        <nav aria-label="Main Navigation" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pt-3">
          {mainTabs.map((tab: NavTabItem) => renderTab(tab))}
        </nav>

        <div className="p-3 border-t border-[var(--qp-border)] space-y-1">
          {renderTab(SYSTEM_TAB)}

          {/* 24/7 AI Support Desk Trigger */}
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined') {
                window.dispatchEvent(
                  new CustomEvent('open-support-chat', { detail: { open: true } })
                );
              }
            }}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border border-transparent hover:border-[var(--qp-border)] transition-all text-sm font-sans group cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Headphones className="h-4 w-4 shrink-0 text-emerald-400 group-hover:scale-110 transition-transform" />
              <span className="font-medium text-xs text-[var(--qp-text)]">24/7 Support Desk</span>
            </div>
            <span className="flex items-center gap-1 text-[9px] font-sans text-emerald-400 font-bold bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              LIVE
            </span>
          </button>
        </div>
      </aside>

      <KillSwitchModal
        isOpen={isKillSwitchOpen}
        onClose={() => setIsKillSwitchOpen(false)}
        onSuccess={() => setIsKillSwitchOpen(false)}
      />
    </>
  );
}

export default Sidebar;
