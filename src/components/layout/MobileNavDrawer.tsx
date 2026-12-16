'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  X,
  ChevronRight,
  Radar,
  FileText,
  Radio,
  ScrollText,
  BarChart3,
  Receipt,
  LineChart,
  Building2,
  Activity,
  Sparkles,
  Layers,
  ShieldCheck,
  BookOpen,
  Headphones,
  Plug,
} from 'lucide-react';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';
import { UniversalSearchTrigger } from '@/components/ui/UniversalSearchTrigger';
import { MarketRegimeToggle } from '@/components/ui/MarketRegimeToggle';
import { useApp } from '@/context/AppContext';
import { FEATURES } from '@/config/features';

interface MobileNavDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileNavDrawer({ isOpen, onClose }: MobileNavDrawerProps) {
  const pathname = usePathname();
  const { marketRegime } = useApp();
  const isUS = marketRegime === 'US';

  const drawerSections = React.useMemo(() => [
    {
      title: 'Market Intelligence & Charts',
      items: [
        { name: 'Market Scanner', href: '/quant-desk/intel', icon: Radar, desc: isUS ? 'US equities, ETF screener & analytics' : 'F&O screener, option chain & OI buildup' },
        { name: 'Trading Charts', href: '/chart', icon: LineChart, desc: isUS ? 'US equities, ETFs & index charts' : 'Multi-asset technical charts & indicators' },
        { name: 'Taxes & Fees (TCA)', href: '/quant-desk/tca', icon: Receipt, desc: isUS ? 'SEC, FINRA, exchange routing & slippage' : 'Itemized STT, GST, turnover & slippage' },
        ...(FEATURES.ENABLE_QUANT_DESK_EXTRAS
          ? [{ name: 'Factor Analysis', href: '/quant-desk/factors', icon: Activity, desc: 'Cross-sectional factor models & beta' }]
          : []),
      ],
    },
    {
      title: 'Strategy Lab & Library',
      items: [
        { name: 'Strategy Templates', href: '/templates', icon: FileText, desc: isUS ? '32 pre-compiled US quantitative archetypes' : '40 pre-compiled Indian quantitative archetypes' },
        { name: 'Saved Strategies & Lab', href: '/strategies', icon: Layers, desc: 'Custom saved rules & backtest archives' },
        { name: 'Drawdown Stress Test', href: '/analytics', icon: BarChart3, desc: 'Monte Carlo bootstrap & historical walk' },
      ],
    },
    {
      title: 'Execution & Infrastructure',
      items: [
        { name: 'Live Stream Monitor', href: '/live', icon: Radio, desc: 'Real-time telemetry, tick stream & order fills' },
        { name: 'Broker Gateway Connections', href: '/brokers', icon: Building2, desc: isUS ? 'BYOB API connections: Alpaca' : 'BYOB API connections: Zerodha, Dhan' },
        { name: 'MCP Connector', href: '/mcp', icon: Plug, desc: 'Connect Claude, Gemini & Cursor via MCP' },
        { name: isUS ? 'Regulatory Compliance & Collars' : 'SEBI Compliance & Collars', href: '/compliance', icon: ShieldCheck, desc: isUS ? 'SEC Rule 15c3-5, PDT rules & risk guardrails' : 'Mandated 15:15 square-off & risk boundaries' },
        { name: 'Engine Telemetry & Logs', href: '/logs', icon: ScrollText, desc: 'Raw execution logs & heartbeat audits' },
      ],
    },
    {
      title: 'Platform & Help',
      items: [
        { name: 'User Manual & Guides', href: '/manual', icon: BookOpen, desc: 'Full step-by-step platform guide' },
      ],
    },
  ], [isUS]);

  // Prevent background scrolling when drawer is open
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

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 lg:hidden flex justify-end animate-in fade-in duration-200">
      {/* Dimmed backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/70 backdrop-blur-sm transition-opacity"
        aria-hidden="true"
      />

      {/* Slide-over Drawer Sheet */}
      <div className="relative w-[86vw] max-w-sm h-full bg-[var(--qp-surface)] border-l border-[var(--qp-border)] shadow-2xl flex flex-col justify-between z-10 select-none overflow-hidden animate-in slide-in-from-right duration-250 ease-out">
        
        {/* Top Header (Deduplicated: Clean logo + close button) */}
        <div className="p-4 border-b border-[var(--qp-border)] flex items-center justify-between bg-[var(--qp-nav-bg)] safe-top">
          <CrucibleLogo href="/dashboard" size="xs" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="p-2 rounded-xl bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[var(--qp-text)] active-tactile cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 🔍 Universal Search & Quick Command Palette */}
        <div className="p-3 pb-2 border-b border-[var(--qp-border)] space-y-2">
          <MarketRegimeToggle variant="full" />
          <UniversalSearchTrigger variant="full" />
        </div>

        <div className="p-3 border-b border-[var(--qp-border)] grid grid-cols-2 gap-2">
          <Link
            href="/builder"
            onClick={onClose}
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] text-xs font-medium active-tactile"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">New Strategy</span>
          </Link>

          <Link
            href="/quant-desk/intel"
            onClick={onClose}
            className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] text-xs font-medium active-tactile"
          >
            <Radar className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Market Scanner</span>
          </Link>
        </div>

        {/* Scrollable Navigation List */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-5 custom-scrollbar touch-pan-y overscroll-contain">
          {drawerSections.map((section) => (
            <div key={section.title} className="space-y-1.5">
              <span className="text-[10px] font-sans font-bold uppercase tracking-wider text-[var(--qp-text-dim)] block px-2.5">
                {section.title}
              </span>
              <div className="space-y-1">
                {section.items.map((item) => {
                  const isActive =
                    pathname === item.href ||
                    (item.href !== '/dashboard' && pathname?.startsWith(item.href));
                  const Icon = item.icon;

                  return (
                    <Link
                      key={item.name}
                      href={item.href}
                      onClick={onClose}
                      className={`flex items-center justify-between px-3 py-2.5 rounded-lg transition-colors active-tactile ${
                        isActive
                          ? 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text)] font-medium'
                          : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-bg-secondary)]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="p-1.5 rounded-lg bg-[var(--qp-bg-secondary)] text-[var(--qp-text-dim)]">
                          <Icon className="w-4 h-4 shrink-0" />
                        </div>
                        <div className="text-left min-w-0">
                          <div className="text-xs font-medium text-[var(--qp-text)] truncate">{item.name}</div>
                          {item.desc && (
                            <div className="text-[10px] text-[var(--qp-text-dim)] truncate leading-tight">
                              {item.desc}
                            </div>
                          )}
                        </div>
                      </div>

                      <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-40" />
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Footer: Institutional System Status & 24/7 Support Desk */}
        <div className="p-3 border-t border-[var(--qp-border)] bg-[var(--qp-nav-bg)]/95 safe-bottom flex items-center justify-between gap-2">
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
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[11px] font-sans font-medium text-[var(--qp-text)] transition-colors cursor-pointer"
          >
            <Headphones className="w-3.5 h-3.5 text-emerald-400" />
            <span>24/7 Support Desk</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 ml-0.5" />
          </button>

          <Link
            href="/manual"
            onClick={onClose}
            className="px-2.5 py-1.5 rounded-lg bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[10px] font-sans font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors shrink-0"
          >
            Docs →
          </Link>
        </div>
      </div>
    </div>
  );
}
