'use client';

import React from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useApp } from '@/context/AppContext';
import { getMarketUniverseMeta } from '@/lib/market-currency';
import { UnifiedAuthCard } from '@/components/auth/UnifiedAuthCard';
import { SafeguardLaunchForm } from '@/components/deploy/SafeguardLaunchForm';
import type { CanonicalRevisionReference } from '@/lib/execution/client-revision';
import type { ExecutionCapabilities } from '@/lib/execution/client';
import { ShieldCheck } from 'lucide-react';
import {
  BaseDialog,
  DialogCloseButton,
  dialogBackdropClasses,
  dialogPopupClasses,
  dialogViewportClasses,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export interface DeploymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  strategyName: string;
  symbol?: string;
  strategyIR?: Record<string, unknown>;
  canonicalRevision?: CanonicalRevisionReference | null;
  executionCapabilities?: ExecutionCapabilities | null;
}

export default function DeploymentModal({
  isOpen,
  onClose,
  strategyName,
  symbol = 'SPY',
  strategyIR,
  canonicalRevision,
  executionCapabilities,
}: DeploymentModalProps) {
  const { user } = useAuth();
  const { marketRegime } = useApp();
  const marketMeta = getMarketUniverseMeta(marketRegime);
  const resolvedSymbol = symbol || marketMeta.defaultSymbol;

  if (!isOpen) return null;

  if (!user) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 font-sans">
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Sign in to deploy to paper trading"
          className="relative w-full max-w-md rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-5 sm:p-6 shadow-2xl max-h-[94dvh] overflow-y-auto overscroll-contain touch-pan-y"
        >
          <UnifiedAuthCard
            isModal={true}
            onClose={onClose}
            onSuccess={onClose}
            badge="PAPER TRADING DESK"
            title="Sign In to Deploy Paper Bot"
            subtitle={`Sign in or create a Crucible account to forward-test strategies in the ${marketMeta.universeLabel} Paper Simulation.`}
            reason="broker_connect"
          />
        </div>
      </div>
    );
  }

  return (
    <BaseDialog.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className={dialogBackdropClasses} />
        <BaseDialog.Viewport className={dialogViewportClasses}>
          <BaseDialog.Popup className={cn(dialogPopupClasses, 'max-w-xl font-sans')}>
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--qp-border)] px-5 py-4 sm:px-6 bg-[var(--qp-surface)]">
              <div className="flex items-start gap-3 min-w-0">
                <div className="p-2 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] shrink-0 mt-0.5">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <BaseDialog.Title className="text-base sm:text-lg font-semibold tracking-tight text-[var(--qp-text)]">
                    Deploy Strategy
                  </BaseDialog.Title>
                  <BaseDialog.Description className="mt-0.5 text-xs text-[var(--qp-text-muted)] font-sans tabular-nums truncate">
                    {strategyName || 'Quantitative Strategy'} · {resolvedSymbol}
                  </BaseDialog.Description>
                </div>
              </div>
              <DialogCloseButton label="Close deployment dialog" />
            </div>

            <div className="min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6 bg-[var(--qp-bg)]/40">
              <SafeguardLaunchForm
                strategyName={strategyName}
                symbol={resolvedSymbol}
                strategyIR={strategyIR}
                canonicalRevision={canonicalRevision}
                executionCapabilities={executionCapabilities}
                onSuccess={onClose}
                onCancel={onClose}
              />
            </div>
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
