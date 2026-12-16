'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/browser';
import {
  Wallet,
  RotateCcw,
  Rocket,
  Menu,
  X,
} from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';
import { useDashboard } from '@/components/providers/DashboardContext';
import { useApp } from '@/context/AppContext';
import { UserProfileButton } from '@/components/ui/UserProfileButton';
import { UniversalSearchTrigger } from '@/components/ui/UniversalSearchTrigger';
import { MarketRegimeToggle } from '@/components/ui/MarketRegimeToggle';

function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export default function Navbar({
  onOpenPrivateTerminal: propOnOpenPrivateTerminal,
}: {
  onOpenPrivateTerminal?: () => void;
}) {
  const pathname = usePathname();
  const { paperBalance, resetPaperBalance } = useDashboard();
  const { isProMode, toggleProMode } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    const supabase = createClient();
    const getUser = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      setUser(session?.user || null);
    };
    getUser();

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user || null);
    });
    return () => authListener.subscription.unsubscribe();
  }, []);

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
  };

  const navLinks = [
    { name: 'Dashboard', href: '/dashboard' },
    { name: 'Studio', href: '/builder' },
    { name: 'Deployments', href: '/deployments' },
    { name: 'Strategies', href: '/strategies' },
    { name: 'Brokers', href: '/brokers' },
    { name: 'MCP', href: '/mcp' },
    { name: 'Docs', href: '/docs' },
  ];

  return (
    <nav className="sticky top-0 z-40 qp-nav">
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* ── Left: Logo & Nav ── */}
          <div className="flex items-center gap-8">
            <CrucibleLogo href="/" size="sm" />

            {/* Desktop Nav Links */}
            <div className="hidden xl:flex items-center gap-1">
              {navLinks.map((link) => {
                const isActive = pathname === link.href || (link.href !== '/dashboard' && pathname?.startsWith(link.href));
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`px-3 py-1.5 rounded-lg text-xs transition-colors duration-150 ${
                      isActive
                        ? 'text-[var(--qp-text)] font-semibold bg-white/[0.08]'
                        : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-white/[0.04]'
                    }`}
                  >
                    {link.name}
                  </Link>
                );
              })}
            </div>
          </div>

          {/* ── Center/Right: Universal Search Bar & Controls ── */}
          <div className="flex items-center gap-3 lg:gap-4">
            <UniversalSearchTrigger variant="compact" className="hidden sm:flex" />

            {/* Paper Balance Display */}
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-qp-card/60 border border-qp-border">
              <Wallet className="w-4 h-4 text-qp-emerald" />
              <div className="flex flex-col">
                <span className="text-[10px] text-qp-text-dim leading-none">Paper Balance</span>
                <span className="text-sm font-semibold text-qp-text font-sans">
                  {formatINR(paperBalance)}
                </span>
              </div>
              <button
                onClick={resetPaperBalance}
                className="ml-1 p-1 rounded hover:bg-qp-border/50 text-qp-text-dim hover:text-[var(--qp-text)] transition-smooth"
                title="Reset Paper Balance to ₹10,00,000"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>


            {/* Mode Toggle */}
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-qp-card/60 border border-qp-border">
              <span className={`text-xs font-medium transition-colors ${!isProMode ? 'text-[var(--qp-text)] font-semibold' : 'text-qp-text-dim'}`}>
                Simple
              </span>
              <Switch
                checked={isProMode}
                onCheckedChange={toggleProMode}
                className="data-[state=checked]:bg-[var(--qp-text)] data-[state=unchecked]:bg-qp-border"
              />
              <span className={`text-xs font-medium transition-colors ${isProMode ? 'text-[var(--qp-text)] font-semibold' : 'text-qp-text-dim'}`}>
                Pro
              </span>
            </div>

            {/* High-Ticket CTA */}
            <Link
              href="/terminal"
              className="hidden lg:flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--qp-text)] text-[var(--qp-surface)] hover:opacity-90 text-sm font-semibold transition-smooth cursor-pointer shadow-xs"
            >
              <Rocket className="w-4 h-4" />
              Deploy Private Cloud Terminal
            </Link>

            <ThemeToggle />

            <UserProfileButton variant="navbar" />

            {/* Mobile Menu Toggle */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle Menu"
              className="xl:hidden p-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] hover:text-[var(--qp-text)] active-tactile cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5 text-[var(--qp-text)]" />}
            </button>
          </div>
        </div>

        {/* ── Mobile Menu Dropdown ── */}
        {mobileMenuOpen && (
          <div className="xl:hidden py-4 border-t border-[var(--qp-border)] space-y-3 animate-in fade-in slide-in-from-top-3 duration-200">
            <div className="grid grid-cols-1 gap-1">
              {navLinks.map((link) => {
                const isActive = pathname === link.href || (link.href !== '/dashboard' && pathname?.startsWith(link.href));
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`px-3.5 py-2.5 rounded-xl text-xs font-medium transition-colors ${
                      isActive
                        ? 'text-[var(--qp-text)] font-semibold bg-white/[0.08]'
                        : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)]'
                    }`}
                  >
                    <span>{link.name}</span>
                  </Link>
                );
              })}
            </div>

            {/* Mobile: Paper Balance Card */}
            <div className="flex items-center justify-between p-3 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-sm">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  <Wallet className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[10px] font-sans text-[var(--qp-text-dim)] uppercase tracking-wider">Demo Trading Capital</div>
                  <div className="text-sm font-bold text-[var(--qp-text)] font-sans">{formatINR(paperBalance)}</div>
                </div>
              </div>
              <button
                onClick={resetPaperBalance}
                className="p-2 rounded-xl bg-[var(--qp-bg)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] active-tactile cursor-pointer"
                title="Reset Paper Balance"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Mobile: Mode Toggle Card */}
            <div className="flex items-center justify-between p-3 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[var(--qp-text)]">Crucible Mode</span>
                <span className={`text-[10px] font-sans px-1.5 py-0.5 rounded font-bold ${
                  isProMode ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)]' : 'bg-[var(--qp-bg)] text-[var(--qp-text-muted)]'
                }`}>
                  {isProMode ? 'PRO' : 'SIMPLE'}
                </span>
              </div>
              <Switch
                checked={isProMode}
                onCheckedChange={toggleProMode}
                className="data-[state=checked]:bg-[var(--qp-text)] data-[state=unchecked]:bg-slate-700"
              />
            </div>

            {/* Mobile: Terminal CTA */}
            <Link
              href="/terminal"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[var(--qp-text)] text-[var(--qp-surface)] font-semibold text-xs shadow-xs hover:opacity-90 active-tactile cursor-pointer"
            >
              <Rocket className="w-4 h-4" />
              Deploy Cloud Terminal
            </Link>
          </div>
        )}
      </div>
    </nav>
  );
}

