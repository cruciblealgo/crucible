'use client';

import * as React from 'react';
import { Drawer } from '@base-ui/react/drawer';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

/** Accessible mobile sheet with swipe dismissal and focus management. */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
}: SheetProps) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} swipeDirection="down">
      <Drawer.Portal>
        <Drawer.Backdrop className="fixed inset-0 min-h-dvh bg-black/70 backdrop-blur-[2px] transition-opacity duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none supports-[-webkit-touch-callout:none]:absolute" />
        <Drawer.Viewport className="fixed inset-0 z-[70] flex items-end justify-center">
          <Drawer.Popup
            className={cn(
              'max-h-[85dvh] w-full overflow-y-auto overscroll-contain rounded-t-2xl border-t border-[var(--qp-border)] bg-[var(--qp-surface)] px-5 pt-3 text-[var(--qp-text)] shadow-[0_-20px_60px_-24px_rgba(0,0,0,0.6)] outline-none [transform:translateY(var(--drawer-swipe-movement-y))] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] data-ending-style:[transform:translateY(100%)] data-starting-style:[transform:translateY(100%)] motion-reduce:transition-none',
              className,
            )}
          >
            <div aria-hidden="true" className="mx-auto mb-4 h-1 w-10 rounded-full bg-[var(--qp-border-hover)]" />
            <Drawer.Content className="mx-auto w-full max-w-lg">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <Drawer.Title className="text-lg font-semibold tracking-tight">{title}</Drawer.Title>
                  {description ? (
                    <Drawer.Description className="mt-1 text-sm leading-relaxed text-[var(--qp-text-muted)]">
                      {description}
                    </Drawer.Description>
                  ) : null}
                </div>
                <Drawer.Close
                  aria-label="Close sheet"
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-[var(--qp-text-muted)] outline-none hover:bg-[var(--qp-surface-hover)] hover:text-[var(--qp-text)] focus-visible:ring-2 focus-visible:ring-[var(--qp-text-muted)]"
                >
                  <X aria-hidden="true" className="size-4" />
                </Drawer.Close>
              </div>
              <div className="mt-5">{children}</div>
              {footer ? <div className="mt-5 border-t border-[var(--qp-border)] pt-4">{footer}</div> : null}
              <div aria-hidden="true" className="h-[max(1.25rem,env(safe-area-inset-bottom,0px))]" />
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
