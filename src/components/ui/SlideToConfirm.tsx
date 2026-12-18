'use client';

import React, { useState } from 'react';
import { ShieldAlert, Loader2 } from 'lucide-react';
import { BaseAlertDialog, dialogBackdropClasses, dialogPopupClasses, dialogViewportClasses } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface SlideToConfirmProps {
  onConfirm: () => void | Promise<void>;
  label?: string;
  confirmedLabel?: string;
  variant?: 'danger' | 'warning' | 'primary';
  disabled?: boolean;
}

/**
 * Deliberate destructive confirmation. The public name is retained while callers
 * migrate; this uses native keyboard-operable buttons, never a pointer-only slider.
 */
export function SlideToConfirm({
  onConfirm,
  label = 'Kill All Bots',
  confirmedLabel = 'All Bots Halted',
  variant = 'danger',
  disabled = false,
}: SlideToConfirmProps) {
  const [open, setOpen] = useState(false);
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    if (isLoading || disabled) return;
    setIsLoading(true);
    setError(null);
    try {
      await onConfirm();
      setIsConfirmed(true);
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The action could not be verified. Review broker status and retry.');
    } finally {
      setIsLoading(false);
    }
  };

  const triggerStyles = {
    danger: 'border-rose-500/30 bg-rose-950/20 text-rose-300 hover:bg-rose-950/40',
    warning: 'border-amber-500/30 bg-amber-950/20 text-amber-300 hover:bg-amber-950/40',
    primary: 'border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] hover:bg-[var(--qp-surface-hover)]',
  }[variant];

  return (
    <div className="w-full">
      <BaseAlertDialog.Root open={open} onOpenChange={(nextOpen) => { if (!isLoading) setOpen(nextOpen); }}>
        <BaseAlertDialog.Trigger
          disabled={disabled || isConfirmed}
          className={cn(
            'flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-current focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--qp-surface)] disabled:cursor-not-allowed disabled:opacity-50',
            triggerStyles,
          )}
        >
          <ShieldAlert aria-hidden="true" className="size-4" />
          {isConfirmed ? confirmedLabel : label}
        </BaseAlertDialog.Trigger>
        <BaseAlertDialog.Portal>
          <BaseAlertDialog.Backdrop className={dialogBackdropClasses} />
          <BaseAlertDialog.Viewport className={dialogViewportClasses}>
            <BaseAlertDialog.Popup className={cn(dialogPopupClasses, 'max-w-md p-6')}>
              <BaseAlertDialog.Title className="text-lg font-semibold tracking-tight">
                {label}?
              </BaseAlertDialog.Title>
              <BaseAlertDialog.Description className="mt-2 text-sm leading-relaxed text-[var(--qp-text-muted)]">
                This requests cancellation of open orders and liquidation of active positions. Broker acceptance does not guarantee that every position is flat; verify the reconciliation result before continuing.
              </BaseAlertDialog.Description>
              {error ? <p role="alert" className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-500">{error}</p> : null}
              <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <BaseAlertDialog.Close
                  disabled={isLoading}
                  className="inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--qp-border)] px-4 text-sm font-medium text-[var(--qp-text)] outline-none hover:bg-[var(--qp-surface-hover)] focus-visible:ring-2 focus-visible:ring-[var(--qp-text-muted)] disabled:opacity-50"
                >
                  Cancel
                </BaseAlertDialog.Close>
                <Button type="button" variant="destructive" onClick={() => void confirm()} disabled={isLoading} className="min-h-11">
                  {isLoading ? <><Loader2 aria-hidden="true" className="animate-spin" /> Verifying…</> : `Confirm: ${label}`}
                </Button>
              </div>
            </BaseAlertDialog.Popup>
          </BaseAlertDialog.Viewport>
        </BaseAlertDialog.Portal>
      </BaseAlertDialog.Root>
      <p aria-live="polite" className="sr-only">
        {isLoading ? 'Emergency action submitted; awaiting broker reconciliation.' : isConfirmed ? confirmedLabel : ''}
      </p>
    </div>
  );
}

export default SlideToConfirm;
