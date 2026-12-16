'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/components/providers/AuthProvider';
import {
  User,
  LogOut,
  Zap,
  Layers,
  Building2,
  Settings,
  ChevronDown,
  ChevronRight,
  Shield,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  CreditCard,
  LineChart,
  Bot,
  Headphones,
} from 'lucide-react';
import { FurnaceIcon } from '@/components/brand/FurnaceIcon';
import { AuthModal } from '@/components/auth/AuthModal';

interface UserProfileButtonProps {
  variant?: 'landing' | 'landing-single' | 'navbar' | 'sidebar' | 'compact' | 'compact-single' | 'mobile';
}

export function UserProfileButton({ variant = 'landing' }: UserProfileButtonProps) {
  const pathname = usePathname();
  const { user, isLoading, tier, tierDetails, signOut } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup'>('signup');
  const [alignLeft, setAlignLeft] = useState(variant === 'sidebar');
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [openUpwards, setOpenUpwards] = useState(false);
  const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({});

  const updatePlacement = () => {
    if (!dropdownRef.current) return;
    const rect = dropdownRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const menuWidth = Math.min(288, viewportWidth - 24);

    // Vertical alignment: open upwards if near bottom of screen
    if (rect.bottom > viewportHeight - 400) {
      setOpenUpwards(true);
    } else {
      setOpenUpwards(false);
    }

    // Horizontal alignment:
    // A right-aligned menu extends from (rect.right - menuWidth) to rect.right.
    // A left-aligned menu extends from rect.left to (rect.left + menuWidth).
    const rightAlignedLeftEdge = rect.right - menuWidth;
    const leftAlignedRightEdge = rect.left + menuWidth;

    if (rightAlignedLeftEdge < 12) {
      // Must align left to prevent bleeding off the left screen edge
      setAlignLeft(true);
      const leftShift = Math.max(0, 12 - rect.left);
      setDropdownStyle({
        left: leftShift > 0 ? `${leftShift}px` : '0',
        right: 'auto',
        maxWidth: `${menuWidth}px`,
      });
    } else if (leftAlignedRightEdge > viewportWidth - 12) {
      // Must align right to prevent bleeding off the right screen edge
      setAlignLeft(false);
      const rightShift = Math.max(0, rect.right - (viewportWidth - 12));
      setDropdownStyle({
        right: rightShift > 0 ? `${rightShift}px` : '0',
        left: 'auto',
        maxWidth: `${menuWidth}px`,
      });
    } else {
      // Fits comfortably in either direction.
      // If trigger is in the left half of the viewport (or sidebar), align left:
      if (rect.left < viewportWidth / 2 || variant === 'sidebar') {
        setAlignLeft(true);
        setDropdownStyle({
          left: '0',
          right: 'auto',
          maxWidth: `${menuWidth}px`,
        });
      } else {
        setAlignLeft(false);
        setDropdownStyle({
          right: '0',
          left: 'auto',
          maxWidth: `${menuWidth}px`,
        });
      }
    }
  };

  // Dynamically detect screen boundary when dropdown opens to prevent left/right/bottom cropping
  useEffect(() => {
    if (isOpen) {
      updatePlacement();
      window.addEventListener('resize', updatePlacement);
      window.addEventListener('scroll', updatePlacement, true);
      return () => {
        window.removeEventListener('resize', updatePlacement);
        window.removeEventListener('scroll', updatePlacement, true);
      };
    }
  }, [isOpen, variant]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (isLoading) {
    return (
      <div className="h-8 w-24 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] animate-pulse" />
    );
  }

  // If not logged in, clicking the profile button opens the unified global auth modal
  if (!user) {
    const loginHref = pathname ? `/login?next=${encodeURIComponent(pathname)}` : '/login';
    const registerHref = pathname ? `/register?next=${encodeURIComponent(pathname)}` : '/register';

    return (
      <>
        {variant === 'landing-single' ? (
          <Link
            href={registerHref}
            onClick={(e) => {
              e.preventDefault();
              setAuthModalMode('signup');
              setIsAuthModalOpen(true);
            }}
            className="group inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] text-xs font-semibold tracking-tight transition-all active:scale-[0.97] hover:opacity-90 cursor-pointer shrink-0"
          >
            <span>Get Started</span>
            <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
          </Link>
        ) : variant === 'compact-single' ? (
          <Link
            href={registerHref}
            onClick={(e) => {
              e.preventDefault();
              setAuthModalMode('signup');
              setIsAuthModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--qp-text)] hover:opacity-90 text-[var(--qp-surface)] text-xs font-semibold transition-all active:scale-95 cursor-pointer shrink-0"
          >
            <span>Get Started</span>
          </Link>
        ) : variant === 'compact' || variant === 'mobile' ? (
          <div className="flex items-center gap-1.5 shrink-0">
            <Link
              href={registerHref}
              onClick={(e) => {
                e.preventDefault();
                setAuthModalMode('signup');
                setIsAuthModalOpen(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--qp-text)] hover:opacity-90 text-[var(--qp-surface)] text-xs font-semibold transition-opacity active:scale-95 cursor-pointer shrink-0"
            >
              <span>Start Free</span>
            </Link>
            <Link
              href={loginHref}
              onClick={(e) => {
                e.preventDefault();
                setAuthModalMode('signin');
                setIsAuthModalOpen(true);
              }}
              title="Sign In to Crucible"
              className="p-1.5 rounded-lg bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-[var(--qp-border)] text-xs transition flex items-center justify-center shrink-0 cursor-pointer active:scale-95"
            >
              <User className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : (
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href={loginHref}
              onClick={(e) => {
                e.preventDefault();
                setAuthModalMode('signin');
                setIsAuthModalOpen(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-all cursor-pointer"
            >
              <span>Sign In</span>
            </Link>
            <Link
              href={registerHref}
              onClick={(e) => {
                e.preventDefault();
                setAuthModalMode('signup');
                setIsAuthModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[var(--qp-text)] hover:opacity-90 text-[var(--qp-surface)] text-xs sm:text-sm font-semibold transition-opacity cursor-pointer active:scale-95 shrink-0"
            >
              <span>Start Free</span>
            </Link>
          </div>
        )}

        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          redirectTo={pathname || '/dashboard'}
          initialMode={authModalMode}
          title={authModalMode === 'signup' ? 'Create Your Free Account' : 'Sign In to Crucible'}
          subtitle={
            authModalMode === 'signup'
              ? 'Instant access to Strategy Studio, real-time tick backtesting & broker deployment.'
              : 'Direct algorithmic execution terminal, strategy studio & broker vault'
          }
        />
      </>
    );
  }

  const email = user.email || 'Trader';
  const initial = email.charAt(0).toUpperCase();
  const displayName = email.split('@')[0];

  // Tier-specific trigger button styling
  const renderTriggerContent = () => {
    if (variant === 'compact' || variant === 'compact-single' || variant === 'mobile') {
      return (
        <div className="relative">
          <div className="w-7 h-7 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold text-xs shadow-xs">
            {initial}
          </div>
          {tier === 'pro' && (
            <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[var(--qp-text)] border-2 border-[var(--qp-bg)]" />
          )}
          {tier === 'institutional' && (
            <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[var(--qp-text)] border-2 border-[var(--qp-bg)]" />
          )}
          {tier === 'starter' && (
            <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[var(--qp-text-dim)] border-2 border-[var(--qp-bg)]" />
          )}
        </div>
      );
    }

    if (variant === 'sidebar') {
      return (
        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer group w-full min-w-0 max-w-full overflow-hidden shadow-xs">
          <div className="w-5 h-5 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold text-[10px] shrink-0">
            {initial}
          </div>
          <span className="text-xs font-semibold text-[var(--qp-text)] truncate min-w-0 flex-1 text-left">
            {tier === 'institutional' ? 'Institutional' : tier === 'pro' ? 'Pro' : 'Starter'}
          </span>
          <ChevronDown className={`w-3.5 h-3.5 text-[var(--qp-text-muted)] shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </div>
      );
    }

    if (tier === 'pro') {
      return (
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--qp-border)] hover:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer group">
          <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--qp-text)]">
            <Zap className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
            Pro
          </span>
          <span className="w-px h-3.5 bg-[var(--qp-border)]" />
          <div className="w-5 h-5 rounded-full bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text)] flex items-center justify-center font-medium text-[10px] shrink-0">
            {initial}
          </div>
          <ChevronDown className={`w-3.5 h-3.5 text-[var(--qp-text-muted)] transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </div>
      );
    }

    if (tier === 'institutional') {
      return (
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--qp-border)] hover:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer group">
          <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--qp-text)]">
            <Building2 className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
            Institutional
          </span>
          <span className="w-px h-3.5 bg-[var(--qp-border)]" />
          <div className="w-5 h-5 rounded-full bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text)] flex items-center justify-center font-medium text-[10px] shrink-0">
            {initial}
          </div>
          <ChevronDown className={`w-3.5 h-3.5 text-[var(--qp-text-muted)] transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </div>
      );
    }

    // Default: Starter Tier
    return (
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] hover:bg-[var(--qp-surface-hover)] transition-all cursor-pointer group shadow-xs">
        <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--qp-text)]">
            <Shield className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
            Starter
          </span>
        <span className="w-px h-3.5 bg-[var(--qp-border)]" />
        <div className="w-5 h-5 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold text-[10px] shrink-0">
          {initial}
        </div>
        <ChevronDown className={`w-3.5 h-3.5 text-[var(--qp-text-dim)] group-hover:text-[var(--qp-text)] transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </div>
    );
  };

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Trigger Button displaying user tier */}
      <button
        type="button"
        onClick={() => {
          if (!isOpen) {
            updatePlacement();
          }
          setIsOpen(!isOpen);
        }}
        aria-label="User profile & tier menu"
        className="w-full min-w-0 max-w-full focus:outline-none text-left"
      >
        {renderTriggerContent()}
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div
          style={dropdownStyle}
          className={`absolute ${alignLeft ? 'left-0' : 'right-0'} ${openUpwards ? 'bottom-full mb-2' : 'top-full mt-2'} w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-2xl p-2.5 z-50 animate-in fade-in ${openUpwards ? 'slide-in-from-bottom-2' : 'slide-in-from-top-2'} duration-150 font-sans`}
        >
          {/* User Info Header with Configured Tier */}
          <div className="p-3 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] mb-2">
            <div className="flex items-center justify-between mb-2">
              {tier === 'pro' && (
                <span className="text-[10px] font-medium text-[var(--qp-text-dim)] flex items-center gap-1">
                  <Zap className="w-2.5 h-2.5" />
                  Pro
                </span>
              )}
              {tier === 'institutional' && (
                <span className="text-[10px] font-medium text-[var(--qp-text-dim)] flex items-center gap-1">
                  <Building2 className="w-2.5 h-2.5" />
                  Institutional
                </span>
              )}
              {tier === 'starter' && (
                <span className="text-[10px] font-medium text-[var(--qp-text-dim)] flex items-center gap-1">
                  <Shield className="w-2.5 h-2.5" />
                  Starter
                </span>
              )}
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" title="Active Session" />
            </div>

            <div className="text-xs font-sans font-bold text-[var(--qp-text)] truncate">{displayName}</div>
            <div className="text-[11px] font-sans text-[var(--qp-text-dim)] truncate">{email}</div>

            {/* Quota Highlights */}
            <div className="mt-2.5 pt-2 border-t border-[var(--qp-border)] grid grid-cols-2 gap-1 text-[10px] font-sans text-[var(--qp-text-muted)]">
              <div>• {tierDetails.features.algos}</div>
              <div>• {tierDetails.features.brokers}</div>
              <div>• {tierDetails.features.prompts}</div>
              <div>• {tierDetails.features.backtest}</div>
            </div>
          </div>

          {/* Current Tier (read-only — managed by payment settlement) */}
          <div className="mb-2 p-2 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
            <div className="flex items-center justify-between text-[10px] font-sans text-[var(--qp-text-dim)] uppercase tracking-wider px-0.5">
              <span>Active Plan</span>
              <span className={`font-bold ${
                tier === 'pro'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : tier === 'institutional'
                  ? 'text-zinc-300'
                  : 'text-zinc-400 dark:text-zinc-300'
              }`}>{tierDetails.name}</span>
            </div>
            <div className="mt-1 text-[10px] font-sans text-[var(--qp-text-muted)] px-0.5">
              {tierDetails.billingCycle}
            </div>
          </div>

          {/* Tier Upgrade Nudge if Starter */}
          {tier === 'starter' && (
            <div className="mb-2">
              <Link
                href="/billing"
                onClick={() => setIsOpen(false)}
                className="flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-semibold transition-all group"
              >
                <div className="flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Upgrade to Pro Trader</span>
                </div>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </Link>
            </div>
          )}

          {/* Account Management & System Links (Deduplicated: strictly Account, Plan, Brokers & Settings) */}
          <div className="space-y-0.5 font-sans text-xs">
            <Link
              href="/billing"
              onClick={() => setIsOpen(false)}
              className="flex items-center justify-between px-3 py-2 rounded-xl text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <CreditCard className="w-4 h-4 text-[var(--qp-text-dim)]" />
                <span>Subscription &amp; Billing</span>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-[var(--qp-text-dim)]" />
            </Link>

            <Link
              href="/brokers"
              onClick={() => setIsOpen(false)}
              className="flex items-center justify-between px-3 py-2 rounded-xl text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <Building2 className="w-4 h-4 text-[var(--qp-text-dim)]" />
                <span>Broker Accounts (BYOB)</span>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-[var(--qp-text-dim)]" />
            </Link>

            <Link
              href="/compliance"
              onClick={() => setIsOpen(false)}
              className="flex items-center justify-between px-3 py-2 rounded-xl text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[var(--qp-text-dim)]" />
                <span>SEBI Risk &amp; Compliance</span>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-[var(--qp-text-dim)]" />
            </Link>

            <Link
              href="/settings"
              onClick={() => setIsOpen(false)}
              className="flex items-center justify-between px-3 py-2 rounded-xl text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <Settings className="w-4 h-4 text-[var(--qp-text-dim)]" />
                <span>Settings &amp; Preferences</span>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-[var(--qp-text-dim)]" />
            </Link>

            {/* 24/7 AI Support Desk Trigger */}
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(
                    new CustomEvent('open-support-chat', { detail: { open: true } })
                  );
                }
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-colors text-left cursor-pointer group"
            >
              <div className="flex items-center gap-2.5">
                <Headphones className="w-4 h-4 text-emerald-400 group-hover:scale-110 transition-transform" />
                <span className="font-medium text-[var(--qp-text)]">24/7 AI Support Desk</span>
              </div>
              <span className="flex items-center gap-1 text-[9px] font-sans text-emerald-400 font-bold bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                LIVE
              </span>
            </button>
          </div>

          {/* Sign Out Button */}
          <div className="pt-1 mt-1 border-t border-[var(--qp-border)]">
            <button
              onClick={() => { setIsOpen(false); signOut(); }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-rose-500 hover:bg-rose-500/10 transition-colors text-xs font-sans cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default UserProfileButton;
