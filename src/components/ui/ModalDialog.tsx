'use client';

import React, { useId } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  BaseDialog,
  DialogCloseButton,
  dialogBackdropClasses,
  dialogPopupClasses,
  dialogSizeClasses,
  dialogViewportClasses,
  type DialogSize,
} from '@/components/ui/dialog';

export interface ModalDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
  size?: DialogSize;
  showCloseButton?: boolean;
  closeOnOverlayClick?: boolean;
  closeOnEscape?: boolean;
  className?: string;
  footer?: React.ReactNode;
  isLoading?: boolean;
  loadingText?: string;
}

/** Backward-compatible Crucible dialog built on Base UI focus management. */
export function ModalDialog({
  isOpen,
  onClose,
  title,
  description,
  children,
  size = 'md',
  showCloseButton = true,
  closeOnOverlayClick = true,
  closeOnEscape = true,
  className,
  footer,
  isLoading = false,
  loadingText = 'Loading...',
}: ModalDialogProps) {
  const bodyId = useId();
  const footerId = useId();

  return (
    <BaseDialog.Root
      open={isOpen}
      onOpenChange={(open, details) => {
        if (open) return;
        if (!closeOnEscape && details.reason === 'escape-key') {
          details.cancel();
          return;
        }
        if (!closeOnOverlayClick && details.reason === 'outside-press') {
          details.cancel();
          return;
        }
        onClose();
      }}
    >
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className={dialogBackdropClasses} />
        <BaseDialog.Viewport className={dialogViewportClasses}>
          <BaseDialog.Popup className={cn(dialogPopupClasses, dialogSizeClasses[size], className)}>
            {(title || showCloseButton) && (
              <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--qp-border)] px-6 py-4">
                <div className="min-w-0 flex-1">
                  {title ? <BaseDialog.Title className="text-lg font-semibold tracking-tight">{title}</BaseDialog.Title> : null}
                  {description ? (
                    <BaseDialog.Description className="mt-1 text-sm leading-relaxed text-[var(--qp-text-muted)]">
                      {description}
                    </BaseDialog.Description>
                  ) : null}
                </div>
                {showCloseButton ? <DialogCloseButton /> : null}
              </div>
            )}
            <div id={bodyId} className="min-h-0 overflow-y-auto overscroll-contain p-6">
              {isLoading ? (
                <div role="status" className="flex flex-col items-center justify-center gap-4 py-12">
                  <Loader2 aria-hidden="true" className="size-8 animate-spin text-[var(--qp-text-muted)]" />
                  <p className="text-sm text-[var(--qp-text-muted)]">{loadingText}</p>
                </div>
              ) : children}
            </div>
            {footer ? (
              <div id={footerId} className="shrink-0 border-t border-[var(--qp-border)] px-6 py-4">
                {footer}
              </div>
            ) : null}
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'primary' | 'warning';
  isLoading?: boolean;
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  variant = 'primary',
  isLoading = false,
}: ConfirmDialogProps) {
  const variantStyles = {
    danger: 'border-rose-500/30 bg-rose-500/10 text-rose-500',
    primary: 'border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text)]',
    warning: 'border-amber-500/30 bg-amber-500/10 text-amber-500',
  }[variant];

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      closeOnOverlayClick={!isLoading}
      closeOnEscape={!isLoading}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isLoading}>
            {cancelText}
          </Button>
          <Button
            type="button"
            variant={variant === 'danger' ? 'destructive' : 'default'}
            onClick={onConfirm}
            disabled={isLoading}
          >
            {isLoading ? <><Loader2 aria-hidden="true" className="animate-spin" /> Processing…</> : confirmText}
          </Button>
        </div>
      }
    >
      <div className={cn('rounded-xl border p-4', variantStyles)}>
        <p className="text-sm leading-relaxed">{message}</p>
      </div>
    </ModalDialog>
  );
}

export interface FormModalProps extends Omit<ModalDialogProps, 'children' | 'footer'> {
  onSubmit: (data: FormData) => Promise<void> | void;
  children: React.ReactNode;
  submitText?: string;
  cancelText?: string;
  isSubmitting?: boolean;
}

export function FormModal({
  isOpen,
  onClose,
  onSubmit,
  title,
  description,
  children,
  size = 'md',
  submitText = 'Save',
  cancelText = 'Cancel',
  isSubmitting = false,
  ...props
}: FormModalProps) {
  const formId = useId();
  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void onSubmit(new FormData(event.currentTarget));
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      description={description}
      size={size}
      closeOnOverlayClick={!isSubmitting}
      closeOnEscape={!isSubmitting}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {cancelText}
          </Button>
          <Button type="submit" form={formId} disabled={isSubmitting}>
            {isSubmitting ? <><Loader2 aria-hidden="true" className="animate-spin" /> Saving…</> : submitText}
          </Button>
        </div>
      }
      {...props}
    >
      <form id={formId} onSubmit={handleSubmit}>{children}</form>
    </ModalDialog>
  );
}

export default ModalDialog;
