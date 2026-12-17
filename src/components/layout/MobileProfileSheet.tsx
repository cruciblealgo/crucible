'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  X,
  User,
  Settings,
  CreditCard,
  Building2,
  Headphones,
  Bot,
  Sparkles,
  LogOut,
  ChevronRight,
  Shield,
  Zap,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useBroker } from '@/context/BrokerContext';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { AuthModal } from '@/components/auth/AuthModal';
import { Sheet } from '@/components/ui/sheet';

interface MobileProfileSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileProfileSheet({ isOpen, onClose }: MobileProfileSheetProps) {
  const pathname = usePathname();
  const { user, tier, tierDetails, signOut } = useAuth();
  const { connectedBrokers, sessionStatus, primaryBroker } = useBroker();

  const [signingOut, setSigningOut] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup'>('signup');

  if (!isOpen && !isAuthModalOpen) return null;

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      onClose();
    } catch (err) {
      console.error('[Sign Out Error]:', err);
    } finally {
      setSigningOut(false);
    }
  };

  const getUserInitials = () => {
    if (!user) return 'G';
    if (user.user_metadata?.full_name) {
      const parts = user.user_metadata.full_name.trim().split(' ');
      if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
      return parts[0].substring(0, 1).toUpperCase();
    }
    if (user.email) {
      return user.email.substring(0, 1).toUpperCase();
    }
    return 'G';
  };

  const getUserDisplayName = () => {
    if (!user) return 'Guest Trader';
    return user.user_metadata?.full_name || user.email?.split('@')[0] || 'Trader';
  };

  const isBrokerConnected = connectedBrokers?.length > 0 && sessionStatus === 'ACTIVE';

  return (
    <>
      <Sheet open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }} title="Account & Profile" className="lg:hidden">
        <div className="space-y-3">
            {/* 1. Header: User Identity & Active Tier */}
            <div className="flex items-center justify-between pb-3 border-b border-[var(--qp-border)]">
              {user ? (
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-zinc-800 text-white border border-[var(--qp-border)] flex items-center justify-center font-bold text-sm shadow-xs shrink-0 select-none">
                    {getUserInitials()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h3 className="font-bold text-xs text-[var(--qp-text)] truncate leading-tight">
                        {getUserDisplayName()}
                      </h3>
                      <span
                        className={`text-[9px] font-sans font-bold px-1.5 py-0.2 rounded border uppercase tracking-wider shrink-0 ${
                          tier === 'pro'
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : tier === 'institutional'
                            ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)]'
                            : 'bg-zinc-800 text-zinc-300 border-zinc-700'
                        }`}
                      >
                        {tierDetails?.shortBadge || tier?.toUpperCase() || 'STARTER'}
                      </span>
                    </div>
                    <span className="text-[10px] font-sans text-[var(--qp-text-dim)] truncate block mt-0.5">
                      {user.email}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-center shrink-0">
                    <User className="w-4 h-4 text-[var(--qp-text-dim)]" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-xs text-[var(--qp-text)]">Guest Mode</h3>
                    <div className="flex items-center gap-2 mt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthModalMode('signup');
                          setIsAuthModalOpen(true);
                          onClose();
                        }}
                        className="text-[11px] text-[var(--qp-text)] hover:underline font-semibold cursor-pointer"
                      >
                        Create Free Account →
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={onClose}
                aria-label="Close Profile Menu"
                className="p-1.5 rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 2. Upgrade to Pro Nudge (Only if Starter) */}
            {tier === 'starter' && (
              <div className="mt-2.5">
                <Link
                  href="/billing"
                  onClick={onClose}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 text-xs font-semibold transition active:scale-[0.99] group"
                >
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Upgrade to Pro Trader</span>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </Link>
              </div>
            )}

            {/* 3. Concise Primary Selections (Strictly essential, zero clutter) */}
            <div className="mt-2.5 space-y-1 text-xs">
              {/* Subscription & Billing */}
              <Link
                href="/billing"
                onClick={onClose}
                className="flex items-center justify-between px-2.5 py-2 rounded-xl text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-colors group cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <CreditCard className="w-4 h-4 text-[var(--qp-text-dim)] group-hover:text-[var(--qp-text)] transition-colors" />
                  <span className="font-medium text-[var(--qp-text)]">Subscription &amp; Billing</span>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-[var(--qp-text-dim)]" />
              </Link>

              {/* Broker Accounts Gateway (BYOB) */}
              <Link
                href="/brokers"
                onClick={onClose}
                className="flex items-center justify-between px-2.5 py-2 rounded-xl text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-colors group cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <Building2 className="w-4 h-4 text-[var(--qp-text-dim)] group-hover:text-[var(--qp-text)] transition-colors" />
                  <span className="font-medium text-[var(--qp-text)]">Broker Gateway</span>
                </div>
                <span
                  className={`text-[9px] font-sans font-bold px-1.5 py-0.5 rounded border uppercase tracking-wider flex items-center gap-1 ${
                    isBrokerConnected
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isBrokerConnected ? 'bg-emerald-400' : 'bg-zinc-500'
                    }`}
                  />
                  {isBrokerConnected ? primaryBroker || 'CONNECTED' : 'DISCONNECTED'}
                </span>
              </Link>

              {/* 24/7 AI Support Desk */}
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
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-colors group cursor-pointer text-left"
              >
                <div className="flex items-center gap-2.5">
                  <Headphones className="w-4 h-4 text-emerald-400 group-hover:scale-110 transition-transform" />
                  <span className="font-medium text-[var(--qp-text)]">24/7 AI Support Desk</span>
                </div>
                <span className="text-[9px] font-sans font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 uppercase tracking-wider flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  LIVE
                </span>
              </button>

              {/* Crucible AI Copilot */}
              <Link
                href="/builder"
                onClick={onClose}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-colors group cursor-pointer text-left"
              >
                <div className="flex items-center gap-2.5">
                  <Bot className="w-4 h-4 text-[var(--qp-text)] group-hover:scale-110 transition-transform" />
                  <span className="font-medium text-[var(--qp-text)]">AI Copilot & Strategy Studio</span>
                </div>
                <span className="text-[9px] font-sans font-bold px-1.5 py-0.5 rounded bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] uppercase tracking-wider">
                  STUDIO
                </span>
              </Link>

              {/* Settings & Preferences */}
              <Link
                href="/settings"
                onClick={onClose}
                className="flex items-center justify-between px-2.5 py-2 rounded-xl text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-colors group cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <Settings className="w-4 h-4 text-[var(--qp-text-dim)] group-hover:text-[var(--qp-text)] transition-colors" />
                  <span className="font-medium text-[var(--qp-text)]">Settings &amp; Preferences</span>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-[var(--qp-text-dim)]" />
              </Link>
            </div>

            {/* 4. Footer Bar: Color Mode + Sign Out */}
            <div className="pt-2.5 mt-2.5 border-t border-[var(--qp-border)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium text-[var(--qp-text-muted)]">Theme</span>
                <ThemeToggle />
              </div>

              {user ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={signingOut}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors text-xs font-sans font-medium cursor-pointer active:scale-95"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{signingOut ? 'Signing out...' : 'Sign Out'}</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthModalMode('signin');
                      setIsAuthModalOpen(true);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] cursor-pointer"
                  >
                    <span>Sign In</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthModalMode('signup');
                      setIsAuthModalOpen(true);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--qp-text)] hover:opacity-90 text-[var(--qp-surface)] font-semibold text-xs transition-opacity cursor-pointer active:scale-95"
                  >
                    <span>Start Free</span>
                  </button>
                </div>
              )}
            </div>
        </div>
      </Sheet>

      {/* Auth Modal if triggered */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        redirectTo={pathname || '/dashboard'}
        initialMode={authModalMode}
        title={authModalMode === 'signup' ? 'Create Your Free Account' : 'Sign In to Crucible'}
        subtitle={
          authModalMode === 'signup'
            ? 'Instant access to Strategy Studio, real-time tick backtesting & broker deployment.'
            : 'Algorithmic terminal, quantitative studio & broker execution'
        }
      />
    </>
  );
}

export default MobileProfileSheet;
