'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Building2, ArrowRight } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { AuthModal } from '@/components/auth/AuthModal';

export interface ConnectBrokerButtonProps {
  /** Visual variant */
  variant?: 'primary' | 'subtle' | 'ghost' | 'solid';
  /** Button size */
  size?: 'sm' | 'md' | 'lg';
  /** Custom label; if omitted, defaults to "Connect Broker" (or "Sign In to Connect Broker" if unauthenticated & showAuthStatus is true) */
  label?: string;
  /** Whether to show "Sign In to Connect Broker" when user is not logged in */
  showAuthStatus?: boolean;
  /** Optional custom click handler. If omitted, triggers AuthModal (if unauthenticated) or navigates to href */
  onClick?: (e: React.MouseEvent<HTMLButtonElement | HTMLAnchorElement>) => void;
  /** Target href if rendered as link or navigation target (defaults to /brokers) */
  href?: string;
  /** Whether to render as an anchor link when user is authenticated (if no custom onClick) */
  asLink?: boolean;
  /** Optional trailing arrow indicator */
  showArrow?: boolean;
  /** Additional custom class names */
  className?: string;
  /** Optional children for fully custom label/content */
  children?: React.ReactNode;
}

export function ConnectBrokerButton({
  variant = 'primary',
  size = 'md',
  label,
  showAuthStatus = true,
  onClick,
  href = '/brokers',
  asLink = false,
  showArrow = false,
  className = '',
  children,
}: ConnectBrokerButtonProps) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  const effectiveLabel =
    label ??
    (!user && !isLoading && showAuthStatus ? 'Sign In to Connect Broker' : 'Connect Broker');

  // Minimalist Icon sizing
  const iconSize =
    size === 'sm'
      ? 'w-3.5 h-3.5'
      : size === 'lg'
      ? 'w-4 h-4'
      : 'w-3.5 h-3.5';

  // Minimalist Size Paddings
  const sizeStyles = {
    sm: 'px-2.5 py-1 text-[11px] rounded-lg gap-1.5',
    md: 'px-3.5 py-2 text-xs rounded-xl gap-2',
    lg: 'px-5 py-2.5 text-xs sm:text-sm rounded-xl gap-2.5',
  }[size];

  // Minimalist Colorway Styles (No screaming neons, no clashing gradients)
  const variantStyles = {
    primary:
      'bg-[var(--qp-text)] text-[var(--qp-surface)] hover:opacity-90 font-medium',
    subtle:
      'border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] font-medium',
    solid:
      'bg-[var(--qp-text)] text-[var(--qp-surface)] hover:opacity-90 font-medium',
    ghost:
      'bg-transparent hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] font-medium',
  }[variant];

  const baseStyles = `inline-flex items-center justify-center transition-all cursor-pointer select-none active:scale-[0.98] ${sizeStyles} ${variantStyles} ${className}`;

  const handleClick = (e: React.MouseEvent<HTMLButtonElement | HTMLAnchorElement>) => {
    if (onClick) {
      onClick(e);
      return;
    }

    if (isLoading) return;

    if (!user) {
      e.preventDefault();
      setIsAuthModalOpen(true);
      return;
    }

    if (!asLink) {
      router.push(href);
    }
  };

  const content = (
    <>
      <Building2 className={`${iconSize} text-sky-500 shrink-0`} aria-hidden="true" />
      <span className="truncate">{children || effectiveLabel}</span>
      {showArrow && (
        <ArrowRight className="w-3.5 h-3.5 text-[var(--qp-text-muted)] shrink-0 transition-transform group-hover:translate-x-0.5" />
      )}
    </>
  );

  return (
    <>
      {asLink && user ? (
        <Link href={href} onClick={onClick} className={`group ${baseStyles}`}>
          {content}
        </Link>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className={`group ${baseStyles}`}
          title={effectiveLabel}
        >
          {content}
        </button>
      )}

      {/* Global Unified Auth Modal Fallback for unauthenticated clicks */}
      {isAuthModalOpen && (
        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          initialMode="signup"
          title="Create Account to Connect Broker"
          subtitle="A verified Crucible account is required to link institutional broker APIs and stream live exchange feeds."
          redirectTo={href}
        />
      )}
    </>
  );
}

export default ConnectBrokerButton;
