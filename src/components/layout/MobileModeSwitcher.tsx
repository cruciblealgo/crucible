'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutGroup, motion } from 'motion/react';
import { triggerHaptic } from '@/lib/haptics';
import { useAuth } from '@/components/providers/AuthProvider';

interface MobileModeSwitcherProps {
  variant?: 'live' | 'markets';
}

const SPRING_TRANSITION = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.8,
};

/**
 * Persistent mobile-only (lg:hidden) segmented switch that slides smoothly across route changes:
 * - Studio: Strategy (/builder) <-> Portfolio (/portfolio)
 * - Live:   My Bots (/dashboard) <-> Clients (/advisor)
 * Mounted in DashboardShell so layoutId never unmounts between routes.
 */
export function MobileModeSwitcher({ variant }: MobileModeSwitcherProps) {
  const pathname = usePathname();
  const { tier } = useAuth();
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  const resolvedVariant: 'live' | 'markets' | null =
    variant ??
    (pathname === '/chart' ||
    pathname?.startsWith('/chart') ||
    pathname === '/tools' ||
    pathname?.startsWith('/tools')
      ? 'markets'
      : pathname === '/dashboard' ||
          pathname?.startsWith('/live') ||
          pathname?.startsWith('/deployments') ||
          pathname === '/advisor' ||
          pathname?.startsWith('/advisor')
        ? 'live'
        : null);

  if (!resolvedVariant) return null;
  if (resolvedVariant === 'live' && tier !== 'institutional') {
    return null;
  }

  const items =
    resolvedVariant === 'markets'
      ? [
          {
            label: 'Charts',
            href: '/chart',
            active: pendingHref
              ? pendingHref === '/chart'
              : pathname === '/chart' || pathname?.startsWith('/chart'),
          },
          {
            label: 'Screener',
            href: '/tools?tab=screener',
            active: pendingHref
              ? pendingHref === '/tools?tab=screener'
              : pathname === '/tools' || pathname?.startsWith('/tools'),
          },
        ]
      : [
          {
            label: 'My Bots',
            href: '/dashboard',
            active: pendingHref
              ? pendingHref === '/dashboard'
              : pathname === '/dashboard' ||
                pathname?.startsWith('/live') ||
                pathname?.startsWith('/deployments'),
          },
          {
            label: 'Clients',
            href: '/advisor',
            active: pendingHref
              ? pendingHref === '/advisor'
              : pathname === '/advisor' || pathname?.startsWith('/advisor'),
          },
        ];

  return (
    <div className="lg:hidden px-3 pt-2 pb-1 bg-[var(--qp-bg)] shrink-0">
      <LayoutGroup id={`mobileModeGroup-${resolvedVariant}`}>
        <div className="grid grid-cols-2 p-0.5 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] max-w-sm mx-auto">
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => {
                triggerHaptic('selection');
                setPendingHref(item.href);
              }}
              className={`relative text-center py-1.5 rounded-[10px] text-xs transition-transform active:scale-[0.97] touch-manipulation ${
                item.active
                  ? 'text-[var(--qp-text)] font-semibold'
                  : 'text-[var(--qp-text-muted)] font-medium'
              }`}
            >
              {item.active && (
                <motion.span
                  layoutId={`mobileModePill-${resolvedVariant}`}
                  transition={SPRING_TRANSITION}
                  className="absolute inset-0 rounded-[10px] bg-[var(--qp-bg)] border border-[var(--qp-border)] shadow-2xs z-0"
                />
              )}
              <span className="relative z-10">{item.label}</span>
            </Link>
          ))}
        </div>
      </LayoutGroup>
    </div>
  );
}
