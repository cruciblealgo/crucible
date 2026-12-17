'use client';

import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { Toaster as Sonner, toast } from 'sonner';

/** Single notification surface for Crucible's light/dark themes. */
export function Toaster() {
  const { resolvedTheme } = useTheme();
  const pathname = usePathname();
  const isCheckoutRoute = pathname?.startsWith('/checkout');

  return (
    <Sonner
      theme={resolvedTheme === 'light' ? 'light' : 'dark'}
      position={isCheckoutRoute ? 'top-right' : 'bottom-right'}
      closeButton
      visibleToasts={3}
      gap={8}
      offset={isCheckoutRoute ? { right: 16, top: 72 } : { right: 16, bottom: 16 }}
      mobileOffset={
        isCheckoutRoute
          ? { left: 12, right: 12, top: 'max(12px, env(safe-area-inset-top, 0px))' }
          : { left: 12, right: 12, bottom: 'max(12px, env(safe-area-inset-bottom, 0px))' }
      }
      toastOptions={{
        classNames: {
          toast: '!rounded-xl !border !border-[var(--qp-border)] !bg-[var(--qp-surface)] !text-[var(--qp-text)] !shadow-[0_16px_40px_-16px_rgba(0,0,0,0.45)] !font-sans',
          title: '!text-sm !font-semibold',
          description: '!text-xs !leading-relaxed !text-[var(--qp-text-muted)]',
          closeButton: '!border-[var(--qp-border)] !bg-[var(--qp-surface)] !text-[var(--qp-text-muted)]',
          actionButton: '!rounded-md !bg-[var(--qp-text)] !px-3 !py-1.5 !text-[var(--qp-surface)]',
          cancelButton: '!rounded-md !bg-[var(--qp-surface-hover)] !px-3 !py-1.5 !text-[var(--qp-text)]',
        },
      }}
    />
  );
}

export { toast };
