'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  UnifiedAuthCard,
  type AuthMode,
} from './UnifiedAuthCard';
import { safeInternalPath } from '@/lib/auth-navigation';

export interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  onModeChange?: (mode: AuthMode) => void;
  strategyDraftTitle?: string;
  onPostAuthAction?: () => void;
  title?: string;
  subtitle?: string;
  badge?: string;
  redirectTo?: string;
  navigateOnSuccess?: boolean;
  reason?: string;
  initialMode?: AuthMode;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function AuthModal({
  isOpen,
  onClose,
  onSuccess,
  onModeChange,
  strategyDraftTitle,
  onPostAuthAction,
  title,
  subtitle,
  badge,
  redirectTo,
  navigateOnSuccess = false,
  reason,
  initialMode = 'signup',
}: AuthModalProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDivElement>(null);
  const successHandledRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const [mode, setMode] = useState<AuthMode>(initialMode);
  onCloseRef.current = onClose;

  // Prevent background scroll when modal is active
  useEffect(() => {
    if (isOpen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    successHandledRef.current = false;
    setMode(initialMode);
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const focusTimer = window.setTimeout(() => {
      dialog?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)?.focus();
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;

      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((element) => element.getAttribute('aria-hidden') !== 'true');
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [initialMode, isOpen]);

  if (!isOpen) return null;

  const handleModeChange = (nextMode: AuthMode) => {
    setMode(nextMode);
    onModeChange?.(nextMode);
  };

  const handleSuccess = () => {
    if (successHandledRef.current) return;
    successHandledRef.current = true;

    const hasCallbackAction = Boolean(onSuccess || onPostAuthAction);
    onSuccess?.();
    onPostAuthAction?.();
    onClose();

    // A continuation callback owns navigation; never perform a second redirect.
    if (redirectTo && (navigateOnSuccess || !hasCallbackAction)) {
      router.push(safeInternalPath(redirectTo, '/dashboard'));
      router.refresh();
    }
  };

  const hasSelectedInitialMode = mode === initialMode;
  const effectiveTitle = mode === 'signin'
    ? (hasSelectedInitialMode && title) || 'Sign In to Crucible'
    : (hasSelectedInitialMode && title) ||
      (strategyDraftTitle ? `Save "${strategyDraftTitle}"` : 'Create Your Free Account');

  const effectiveSubtitle = mode === 'signin'
    ? (hasSelectedInitialMode && subtitle) || 'Sign in to continue to your saved strategy workspace.'
    : (hasSelectedInitialMode && subtitle) ||
      (strategyDraftTitle
        ? 'Create your free account to preserve this exact strategy, chat and backtest.'
        : 'Instant access to Strategy Studio, real-time tick backtesting & broker deployment.');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="crucible-auth-modal-title"
      className="fixed inset-0 z-50 overflow-y-auto bg-black/90 px-3 py-4 sm:p-6 flex flex-col items-center justify-start min-h-[100dvh] pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] animate-in fade-in duration-200"
      style={{ WebkitOverflowScrolling: 'touch' }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative w-full max-w-md my-auto rounded-3xl border border-sky-500/25 bg-[var(--qp-bg)] p-4 sm:p-6 shadow-2xl overflow-y-auto overscroll-contain touch-pan-y max-h-[calc(100dvh-max(3rem,env(safe-area-inset-top)+env(safe-area-inset-bottom)))] outline-none"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        <UnifiedAuthCard
          initialMode={initialMode}
          isModal={true}
          onClose={onClose}
          onSuccess={handleSuccess}
          onModeChange={handleModeChange}
          title={effectiveTitle}
          subtitle={effectiveSubtitle}
          badge={badge}
          redirectTo={redirectTo}
          reason={reason}
        />
      </div>
    </div>
  );
}

export default AuthModal;
