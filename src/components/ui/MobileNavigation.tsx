'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import { Menu, X, Activity, Zap, ShieldCheck, User, Terminal, ArrowRight, LayoutDashboard, Database, Cpu, BookOpen } from 'lucide-react';
import { UserProfileButton } from '@/components/ui/UserProfileButton';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';
import { FurnaceIcon } from '@/components/brand/FurnaceIcon';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

interface MobileDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  hideThemeToggle?: boolean;
  singleAuthButton?: boolean;
  themeStyle?: React.CSSProperties;
}

interface NavLinkItem {
  href: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  isFurnace?: boolean;
}

const navLinks: NavLinkItem[] = [
  { href: '/builder', label: 'Furnace AI Studio', isFurnace: true },
  { href: '/dashboard', label: 'Dashboard & Command Center', icon: LayoutDashboard },
  { href: '/docs', label: 'Documentation & Architecture', icon: BookOpen },
  { href: '/about', label: 'About Us & Leadership', icon: Terminal },
  { href: '/login', label: 'Sign In / Terminal Access', icon: User },
  { href: '#pricing', label: 'Pricing & Plans', icon: ShieldCheck },
];

export function MobileDrawer({
  isOpen,
  onClose,
  hideThemeToggle = false,
  singleAuthButton = false,
  themeStyle,
}: MobileDrawerProps) {
  const drawerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      document.addEventListener('keydown', handleKeyDown);
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm md:hidden"
            onClick={onClose}
            aria-hidden="true"
          />

          {/* Slide-in Sheet */}
          <motion.div
            ref={drawerRef}
            style={themeStyle}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 220 }}
            className="fixed right-0 top-0 h-full w-[85vw] max-w-[340px] z-50 md:hidden bg-[var(--qp-surface)] border-l border-[var(--qp-border)] shadow-2xl flex flex-col justify-between overflow-y-auto safe-area-inset font-sans"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
          >
            <div>
              {/* Drawer Header */}
              <div className="flex items-center justify-between p-4 border-b border-[var(--qp-border)] bg-[var(--qp-surface)]">
                <CrucibleLogo href="/" size="sm" tone={themeStyle ? 'var' : 'auto'} />
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors cursor-pointer"
                  aria-label="Close navigation"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Navigation Links */}
              <nav className="p-3 space-y-1.5">
                {navLinks.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={onClose}
                    className="flex items-center gap-3 px-3.5 py-3 rounded-xl bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[var(--qp-text)] font-semibold text-xs transition-all active:scale-[0.98]"
                  >
                    {link.isFurnace ? (
                      <FurnaceIcon className="w-4 h-4 shrink-0" />
                    ) : link.icon ? (
                      <link.icon className="w-4 h-4 text-[var(--qp-text-muted)] shrink-0" />
                    ) : null}
                    <span>{link.label}</span>
                  </Link>
                ))}
              </nav>
            </div>

            {/* Bottom Controls: Theme Toggle (unless hidden) & Profile / Account Button */}
            <div className="p-4 border-t border-[var(--qp-border)] bg-[var(--qp-surface)] safe-bottom">
              <div className={`flex items-center ${hideThemeToggle ? 'justify-end' : 'justify-between'} gap-2`}>
                {!hideThemeToggle && <ThemeToggle />}
                <UserProfileButton variant={singleAuthButton ? 'compact-single' : 'compact'} />
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

export function MobileHeader({
  onMenuClick,
  hideThemeToggle = false,
  singleAuthButton = false,
}: {
  onMenuClick: () => void;
  hideThemeToggle?: boolean;
  singleAuthButton?: boolean;
}) {
  const [isMarketOpen, setIsMarketOpen] = useState(false);

  useEffect(() => {
    const checkMarket = () => {
      const now = new Date();
      const utcTime = now.getTime() + now.getTimezoneOffset() * 60000;
      const istTime = new Date(utcTime + 3600000 * 5.5);
      const hours = istTime.getHours();
      const minutes = istTime.getMinutes();
      const day = istTime.getDay();
      const isWeekday = day >= 1 && day <= 5;
      const timeInMinutes = hours * 60 + minutes;
      setIsMarketOpen(isWeekday && timeInMinutes >= 9 * 60 + 15 && timeInMinutes <= 15 * 60 + 30);
    };
    checkMarket();
    const interval = setInterval(checkMarket, 5000);
    return () => clearInterval(interval);
  }, []);

  return (
    <header className="md:hidden sticky top-0 z-40 w-full bg-[var(--qp-nav-bg)] border-b border-[var(--qp-border)] px-3 sm:px-4 py-3 flex items-center justify-between gap-2 safe-top transition-colors duration-300">
      {/* Left: Brand */}
      <div className="flex items-center gap-2 min-w-0 shrink">
        <CrucibleLogo href="/" size="xs" tone={hideThemeToggle ? 'var' : 'auto'} />
      </div>

      {/* Right: Market Pill + (optional Theme) + User + Menu */}
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="hidden xs:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase border bg-[var(--qp-surface)] border-[var(--qp-border)] text-[var(--qp-text)]">
          <span className={`w-1.5 h-1.5 rounded-full ${isMarketOpen ? 'bg-emerald-500' : 'bg-[var(--qp-text-dim)]'}`} />
          <span>{isMarketOpen ? 'Open' : 'Closed'}</span>
        </span>

        {!hideThemeToggle && <ThemeToggle />}
        <UserProfileButton variant={singleAuthButton ? 'compact-single' : 'compact'} />

        <button
          type="button"
          onClick={onMenuClick}
          className="p-2 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}

export default MobileDrawer;