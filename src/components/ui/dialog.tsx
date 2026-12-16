'use client';

import * as React from 'react';
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { AlertDialog as BaseAlertDialog } from '@base-ui/react/alert-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const dialogSizeClasses = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  full: 'max-w-[calc(100vw-2rem)]',
} as const;

export type DialogSize = keyof typeof dialogSizeClasses;

export const dialogBackdropClasses =
  'fixed inset-0 min-h-dvh bg-black/80 backdrop-blur-[2px] transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none supports-[-webkit-touch-callout:none]:absolute';

export const dialogViewportClasses =
  'fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto overscroll-contain p-4 sm:p-6';

export const dialogPopupClasses =
  'relative flex h-auto max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[var(--qp-text)] shadow-[0_24px_80px_-24px_rgba(0,0,0,0.65)] outline-none transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] data-ending-style:scale-[0.96] data-ending-style:opacity-0 data-starting-style:scale-[0.96] data-starting-style:opacity-0 motion-reduce:transition-none';

export function DialogCloseButton({ label = 'Close dialog' }: { label?: string }) {
  return (
    <BaseDialog.Close
      aria-label={label}
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-[var(--qp-text-muted)] outline-none transition-colors hover:bg-[var(--qp-surface-hover)] hover:text-[var(--qp-text)] focus-visible:ring-2 focus-visible:ring-[var(--qp-text-muted)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--qp-surface)]"
    >
      <X aria-hidden="true" className="size-4" />
    </BaseDialog.Close>
  );
}

export { BaseDialog, BaseAlertDialog };
