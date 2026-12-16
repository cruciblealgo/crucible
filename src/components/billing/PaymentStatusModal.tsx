'use client';

import React from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
  RefreshCw,
  Zap,
  ShieldCheck,
  X
} from 'lucide-react';
import { formatINR } from '@/lib/utils';

export type PaymentStatusType = 'SUCCESS' | 'FAILED' | 'PENDING';

export interface PaymentStatusModalProps {
  isOpen: boolean;
  status: PaymentStatusType;
  planName?: string;
  amountINR?: number;
  paymentId?: string;
  errorMessage?: string;
  onClose: () => void;
  onRetry?: () => void;
}

export function PaymentStatusModal({
  isOpen,
  status,
  planName = 'Pro Trader',
  amountINR = 999,
  paymentId,
  errorMessage,
  onClose,
  onRetry,
}: PaymentStatusModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 animate-in fade-in select-none font-sans">
      <div className="relative w-full max-w-md rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-6 shadow-2xl space-y-6">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition cursor-pointer p-1 rounded-lg hover:bg-[var(--qp-surface-hover)]"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Status Graphic & Title */}
        <div className="text-center space-y-3 pt-2">
          {status === 'SUCCESS' && (
            <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-500 shadow-lg shadow-emerald-500/10 animate-in zoom-in-90">
              <CheckCircle2 className="w-8 h-8" />
            </div>
          )}

          {status === 'FAILED' && (
            <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-500 shadow-lg shadow-rose-500/10 animate-in zoom-in-90">
              <XCircle className="w-8 h-8" />
            </div>
          )}

          {status === 'PENDING' && (
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-500 shadow-lg shadow-amber-500/10 animate-in zoom-in-90">
              <Clock className="w-8 h-8 animate-spin" />
            </div>
          )}

          <div>
            <h2 className="text-lg font-bold text-[var(--qp-text)] font-sans">
              {status === 'SUCCESS' && 'Payment Successful!'}
              {status === 'FAILED' && 'Payment Failed'}
              {status === 'PENDING' && 'Verifying Payment...'}
            </h2>
            <p className="text-xs text-[var(--qp-text-dim)] mt-1 font-sans">
              {status === 'SUCCESS' && `Your subscription to ${planName} is now active.`}
              {status === 'FAILED' && (errorMessage || 'Transaction could not be completed by your issuing bank or UPI.')}
              {status === 'PENDING' && 'Waiting for banking settlement confirmation from the clearing switch.'}
            </p>
          </div>
        </div>

        {/* Transaction Summary Box */}
        <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2 text-xs font-sans">
          <div className="flex justify-between">
            <span className="text-[var(--qp-text-dim)]">Subscribed Plan:</span>
            <span className="text-sky-600 dark:text-sky-400 font-bold">{planName}</span>
          </div>

          <div className="flex justify-between">
            <span className="text-[var(--qp-text-dim)]">Amount Paid:</span>
            <span className="text-[var(--qp-text)] font-bold font-metric">
              ₹{amountINR.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>

          {paymentId && (
            <div className="flex justify-between">
              <span className="text-[var(--qp-text-dim)]">Payment ID:</span>
              <span className="text-[var(--qp-text-dim)] font-sans text-[10px] truncate max-w-[180px]">
                {paymentId}
              </span>
            </div>
          )}

          <div className="flex justify-between">
            <span className="text-[var(--qp-text-dim)]">SEBI Compliance:</span>
            <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" /> Ready
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="space-y-2 font-sans">
          {status === 'SUCCESS' && (
            <button
              onClick={onClose}
              className="w-full py-3 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              Go to Command Center <ArrowRight className="w-4 h-4" />
            </button>
          )}

          {status === 'FAILED' && (
            <div className="flex gap-2 font-sans">
              <button
                onClick={onClose}
                className="w-1/2 py-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] text-xs font-semibold transition-all cursor-pointer"
              >
                Close
              </button>
              {onRetry && (
                <button
                  onClick={onRetry}
                  className="w-1/2 py-2.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Retry Payment
                </button>
              )}
            </div>
          )}

          {status === 'PENDING' && (
            <button
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] text-xs font-semibold transition-all cursor-pointer font-sans"
            >
              Check in Background
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default PaymentStatusModal;
