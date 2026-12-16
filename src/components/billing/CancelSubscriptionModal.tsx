'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  X,
  ShieldAlert,
  Loader2,
  CheckCircle2,
  ArrowRight
} from 'lucide-react';

export interface CancelSubscriptionModalProps {
  isOpen: boolean;
  currentPlanName?: string;
  onClose: () => void;
  onConfirmCancel: (reason: string, feedback: string) => Promise<void>;
}

const CANCELLATION_REASONS = [
  'Switching to a different trading tool',
  'Market volatility / pausing algo trading for now',
  'Missing specific broker integration',
  'Pricing or billing concerns',
  'Other reason',
];

export function CancelSubscriptionModal({
  isOpen,
  currentPlanName = 'Pro Trader',
  onClose,
  onConfirmCancel,
}: CancelSubscriptionModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedReason, setSelectedReason] = useState<string>(CANCELLATION_REASONS[0]);
  const [feedback, setFeedback] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  if (!isOpen) return null;

  const handleCancelSubmit = async () => {
    setIsProcessing(true);
    try {
      await onConfirmCancel(selectedReason, feedback);
      setConfirmed(true);
    } catch (e) {
      console.error('Cancellation error:', e);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleModalClose = () => {
    setStep(1);
    setConfirmed(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 animate-in fade-in select-none font-sans">
      <div className="relative w-full max-w-lg rounded-2xl border border-rose-500/30 bg-[var(--qp-surface)] p-6 shadow-2xl space-y-6">
        <button
          onClick={handleModalClose}
          className="absolute right-4 top-4 text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition cursor-pointer p-1 rounded-lg hover:bg-[var(--qp-surface-hover)]"
        >
          <X className="h-4 w-4" />
        </button>

        {confirmed ? (
          <div className="text-center space-y-4 py-4 font-sans">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-500">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[var(--qp-text)] font-sans">Subscription Cancelled</h2>
              <p className="text-xs text-[var(--qp-text-dim)] max-w-sm mx-auto font-sans">
                Your plan will transition to Starter at the conclusion of your current billing period. You will retain access until then.
              </p>
            </div>
            <button
              onClick={handleModalClose}
              className="px-6 py-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-semibold hover:bg-[var(--qp-surface-hover)] transition-all cursor-pointer font-sans"
            >
              Back to Billing
            </button>
          </div>
        ) : step === 1 ? (
          <div className="space-y-5 font-sans">
            {/* Header & Alert */}
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[var(--qp-text)] font-sans">
                  Cancel {currentPlanName} Subscription?
                </h2>
                <p className="text-xs text-[var(--qp-text-dim)] mt-0.5 font-sans">
                  Are you sure you want to cancel? Review the privileges you will lose:
                </p>
              </div>
            </div>

            {/* Impact Box */}
            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-rose-500/20 space-y-2 text-xs font-sans">
              <div className="flex items-center gap-2 text-rose-500 font-bold">
                <ShieldAlert className="w-4 h-4" />
                <span>Features impacted upon cancellation:</span>
              </div>
              <ul className="space-y-1 text-[var(--qp-text-dim)] pl-6 list-disc text-[11px] font-sans">
                <li>Multi-broker live API routing reduced to 1 broker</li>
                <li>Active algo execution capacity reduced to 1 paper bot</li>
                <li>AI Strategy Prompts reverted to 5 per day</li>
                <li>Priority low-latency order routing disabled</li>
              </ul>
            </div>

            {/* Reason Selection */}
            <div className="space-y-2 font-sans">
              <label className="text-xs text-[var(--qp-text-dim)] block font-sans">
                Please let us know why you are cancelling:
              </label>
              <select
                value={selectedReason}
                onChange={(e) => setSelectedReason(e.target.value)}
                className="w-full bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl px-3 py-2 text-xs text-[var(--qp-text)] focus:outline-none focus:border-sky-500/50 font-sans"
              >
                {CANCELLATION_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            {/* Feedback text area */}
            <div className="space-y-1 font-sans">
              <label className="text-[11px] text-[var(--qp-text-dim)] block font-sans">
                Additional feedback (optional):
              </label>
              <textarea
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="What could we have improved?"
                rows={2}
                className="w-full bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl p-3 text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)]/40 focus:outline-none focus:border-sky-500/50 font-sans"
              />
            </div>

            {/* Buttons */}
            <div className="flex items-center justify-between gap-3 pt-2 font-sans">
              <button
                type="button"
                onClick={handleModalClose}
                className="w-1/2 py-2.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs transition-colors cursor-pointer font-sans"
              >
                Keep My Plan
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="w-1/2 py-2.5 rounded-xl bg-[var(--qp-surface)] border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 font-semibold text-xs transition-all cursor-pointer font-sans"
              >
                Continue Cancellation →
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5 font-sans">
            {/* Confirmation Step */}
            <div className="text-center space-y-2 font-sans">
              <div className="w-12 h-12 mx-auto rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-500">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <h2 className="text-base font-bold text-[var(--qp-text)] font-sans">Confirm Plan Cancellation</h2>
              <p className="text-xs text-[var(--qp-text-dim)] max-w-sm mx-auto font-sans">
                Clicking confirm will cancel future automatic renewals. Your plan will remain active until the end of the current billing cycle.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-xs space-y-1 text-[var(--qp-text-dim)] font-sans">
              <div className="flex justify-between">
                <span>Selected Reason:</span>
                <span className="text-[var(--qp-text)] font-semibold">{selectedReason}</span>
              </div>
              <div className="flex justify-between">
                <span>Post-Cancellation Tier:</span>
                <span className="text-sky-600 dark:text-sky-400 font-semibold">Starter (Free)</span>
              </div>
            </div>

            <div className="flex items-center gap-3 font-sans">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="w-1/2 py-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] font-semibold text-xs transition-all cursor-pointer font-sans"
              >
                Go Back
              </button>
              <button
                type="button"
                onClick={handleCancelSubmit}
                disabled={isProcessing}
                className="w-1/2 py-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-500 hover:bg-rose-500/30 font-semibold text-xs transition-all cursor-pointer flex items-center justify-center gap-2 font-sans"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Cancelling...
                  </>
                ) : (
                  'Confirm & Cancel'
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default CancelSubscriptionModal;
