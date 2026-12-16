'use client';

import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import AppSidebar from '@/components/layout/AppSidebar';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { MobileProfileSheet } from '@/components/layout/MobileProfileSheet';
import { MobileMoreSheet } from '@/components/layout/MobileMoreSheet';
import { MobileModeSwitcher } from '@/components/layout/MobileModeSwitcher';
import { ProductTourGuide } from '@/components/tour/ProductTourGuide';

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isChartPage = pathname === '/chart' || pathname?.startsWith('/chart');
  const isBuilderPage = pathname === '/builder' || pathname?.startsWith('/builder');
  const isChatPage = pathname === '/chat' || pathname?.startsWith('/chat');
  const isPortfolioPage = pathname === '/portfolio' || pathname?.startsWith('/portfolio');
  const isDashboardPage = pathname === '/dashboard' || pathname?.startsWith('/dashboard');
  const isAdvisorPage = pathname === '/advisor' || pathname?.startsWith('/advisor');
  const isSettingsPage = pathname === '/settings' || pathname?.startsWith('/settings');
  const isBrokersPage = pathname === '/brokers' || pathname?.startsWith('/brokers');
  const isToolsPage = pathname === '/tools' || pathname?.startsWith('/tools');
  const hideMobileHeader =
    isChartPage ||
    isBuilderPage ||
    isChatPage ||
    isPortfolioPage ||
    isDashboardPage ||
    isAdvisorPage ||
    isSettingsPage ||
    isBrokersPage ||
    isToolsPage;
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isMobileMoreOpen, setIsMobileMoreOpen] = useState(false);
  const [isMobileProfileSheetOpen, setIsMobileProfileSheetOpen] = useState(false);

  React.useEffect(() => {
    const handleOpen = () => setIsMobileMoreOpen(true);
    const handleOpenProfile = () => setIsMobileProfileSheetOpen(true);
    window.addEventListener('open-app-sidebar-drawer', handleOpen);
    window.addEventListener('open-mobile-profile-sheet', handleOpenProfile);
    return () => {
      window.removeEventListener('open-app-sidebar-drawer', handleOpen);
      window.removeEventListener('open-mobile-profile-sheet', handleOpenProfile);
    };
  }, []);

  return (
    <div className="flex flex-col lg:flex-row h-[100dvh] bg-[var(--qp-bg)] text-[var(--qp-text)] overflow-hidden relative transition-colors duration-200">
      {/* Mobile Top Header (hidden on main 4-tab app routes to maximize vertical space) */}
      {!hideMobileHeader && (
        <MobileHeader onOpenProfileSheet={() => setIsMobileProfileSheetOpen(true)} />
      )}

      {/* Desktop Persistent Collapsible Sidebar (Desktop only; mobile uses Bottom Nav + More Sheet) */}
      <AppSidebar
        isMobileOpen={isMobileDrawerOpen}
        onMobileClose={() => setIsMobileDrawerOpen(false)}
      />

      {/* Persistent Mobile Mode Switcher (mounted in shell so layoutId slides smoothly across routes) */}
      <MobileModeSwitcher />

      {/* Main Content Viewport */}
      <main
        className={`flex-1 min-h-0 ${
          isChartPage || isBuilderPage || isChatPage
            ? 'overflow-hidden p-0 flex flex-col h-full w-full pb-[calc(3.75rem+env(safe-area-inset-bottom))] lg:pb-0'
            : pathname === '/more' || pathname?.startsWith('/more')
            ? 'overflow-hidden p-0 flex flex-col h-full w-full pb-[calc(3.75rem+env(safe-area-inset-bottom))] lg:pb-0'
            : 'overflow-y-auto pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0 touch-pan-y overscroll-contain'
        }`}
      >
        {children}
      </main>

      {/* Mobile 4-Tab Bottom Navigation Dock */}
      <MobileBottomNav
        onOpenProfileSheet={() => setIsMobileProfileSheetOpen(true)}
        onOpenMoreSheet={() => setIsMobileMoreOpen(true)}
      />

      {/* Mobile More Sheet (Brokers, Charts, Screener, Library, Advisor, Settings) */}
      <MobileMoreSheet
        isOpen={isMobileMoreOpen}
        onClose={() => setIsMobileMoreOpen(false)}
      />

      {/* Mobile Profile & Account Sheet */}
      <MobileProfileSheet
        isOpen={isMobileProfileSheetOpen}
        onClose={() => setIsMobileProfileSheetOpen(false)}
      />

      {/* Explicit User-Triggered Product Tour Guide */}
      {pathname !== '/builder/nodes-prototype' && <ProductTourGuide />}
    </div>
  );
}
