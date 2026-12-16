'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Terminal,
  LineChart,
  ShieldCheck,
  Layers,
  X,
  ArrowRight,
  ArrowLeft,
  Sparkles,
} from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';

export interface TourStep {
  id: string;
  targetSelector: string;
  badge: string;
  title: string;
  description: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'prompt',
    targetSelector: '[data-tour="prompt-bar"]',
    badge: 'STEP 1 · CREATE',
    title: 'Author Rules in Plain English',
    description:
      'Describe your idea naturally—such as "Buy RELIANCE when 9 EMA crosses above 21 EMA with a 2% stop loss". Crucible compiles it into an inspectable rule tree.',
    hint: 'Supports US & Indian Cash Equities and ETFs',
    icon: Terminal,
  },
  {
    id: 'backtest',
    targetSelector: '[data-tour="backtest-panel"]',
    badge: 'STEP 2 · BACKTEST',
    title: 'Validate on Historical Data',
    description:
      'Inspect net return, Sharpe ratio, drawdown, and trade-level execution across multi-year historical Cash Equity and ETF bars before risking capital.',
    hint: 'Models realistic brokerage, slippage, and fees',
    icon: LineChart,
  },
  {
    id: 'deploy',
    targetSelector: '[data-tour="deploy-controls"]',
    badge: 'STEP 3 · PAPER TRADE',
    title: 'Forward-Test in Paper Sandbox',
    description:
      'Run your strategy in the Paper Trading Desk with simulated capital and zero financial risk, and pause or adjust rules anytime.',
    hint: 'Track live-session simulated fills and P&L',
    icon: ShieldCheck,
  },
  {
    id: 'library',
    targetSelector: '[data-tour="portfolio-link"]',
    badge: 'STEP 4 · ITERATE',
    title: 'Compare & Refine Strategies',
    description:
      'Save strategy revisions, browse pre-built Cash Equity and ETF blueprints in the Strategy Library, and log research observations as you iterate.',
    hint: 'Every rule change stays transparent and inspectable',
    icon: Layers,
  },
];

const STORAGE_KEY = 'crucible_product_tour_completed';

interface ProductTourGuideProps {
  forceOpen?: boolean;
  forceMobile?: boolean;
  onTourClose?: () => void;
}

export function ProductTourGuide({
  forceOpen = false,
  forceMobile,
  onTourClose,
}: ProductTourGuideProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [isMobile, setIsMobile] = useState(false);

  const activeIsMobile = forceMobile !== undefined ? forceMobile : isMobile;

  const step = TOUR_STEPS[currentStepIndex];
  const isFirstStep = currentStepIndex === 0;
  const isLastStep = currentStepIndex === TOUR_STEPS.length - 1;

  // Screen size detection (Mobile vs Desktop)
  useEffect(() => {
    const checkScreen = () => {
      setIsMobile(window.innerWidth < 1024);
    };
    checkScreen();
    window.addEventListener('resize', checkScreen);
    return () => window.removeEventListener('resize', checkScreen);
  }, []);

  // Open only when explicitly requested via forceOpen prop (never auto-fire unpredictably)
  useEffect(() => {
    if (forceOpen) {
      setIsOpen(true);
      setCurrentStepIndex(0);
    }
  }, [forceOpen]);

  // Listen for explicit user-triggered open event (e.g. from Help / Checklist)
  useEffect(() => {
    const handleOpen = () => {
      triggerHaptic('medium');
      setCurrentStepIndex(0);
      setIsOpen(true);
    };
    window.addEventListener('open-crucible-tour', handleOpen);
    return () => window.removeEventListener('open-crucible-tour', handleOpen);
  }, []);

  // Measure target element bounding rect on desktop
  const updateTargetRect = useCallback(() => {
    if (!isOpen || activeIsMobile) return;
    const el = document.querySelector(step.targetSelector);
    if (el) {
      setTargetRect(el.getBoundingClientRect());
    } else {
      setTargetRect(null);
    }
  }, [isOpen, activeIsMobile, step]);

  useEffect(() => {
    updateTargetRect();
    window.addEventListener('resize', updateTargetRect);
    window.addEventListener('scroll', updateTargetRect, true);
    return () => {
      window.removeEventListener('resize', updateTargetRect);
      window.removeEventListener('scroll', updateTargetRect, true);
    };
  }, [updateTargetRect, currentStepIndex]);

  const handleDismiss = useCallback(() => {
    triggerHaptic('light');
    try {
      localStorage.setItem(STORAGE_KEY, 'true');
    } catch {}
    setIsOpen(false);
    onTourClose?.();
  }, [onTourClose]);

  const handleNext = useCallback(() => {
    triggerHaptic('selection');
    if (isLastStep) {
      handleDismiss();
    } else {
      setCurrentStepIndex((prev) => prev + 1);
    }
  }, [isLastStep, handleDismiss]);

  const handleBack = useCallback(() => {
    triggerHaptic('selection');
    if (!isFirstStep) {
      setCurrentStepIndex((prev) => prev - 1);
    }
  }, [isFirstStep]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleDismiss();
      } else if (e.key === 'ArrowRight') {
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        handleBack();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleDismiss, handleNext, handleBack]);

  if (!isOpen) return null;

  const Icon = step.icon;

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Product tour: ${step.title}`}
        className="fixed inset-0 z-[60] overflow-hidden font-sans select-none pointer-events-auto"
      >
        {/* MOBILE: Bottom Sheet Carousel */}
        {activeIsMobile ? (
          <div className="fixed inset-0 flex flex-col justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={handleDismiss}
              className="fixed inset-0 bg-black/75 backdrop-blur-xs transition-opacity"
            />

            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 320 }}
              className="relative w-full rounded-t-3xl border-t border-[var(--qp-border)] bg-[var(--qp-surface)] shadow-2xl p-5 pb-8 space-y-4 z-10 max-h-[85vh] overflow-y-auto"
              style={{ paddingBottom: 'max(2rem, env(safe-area-inset-bottom))' }}
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-1 rounded-full bg-[var(--qp-border)] mx-auto absolute left-1/2 -translate-x-1/2 top-2.5" />
                <span className="text-[10px] font-sans font-bold tracking-wider uppercase px-2 py-0.5 rounded-md bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] mt-1">
                  {step.badge}
                </span>
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="p-1.5 rounded-full text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
                  title="Close tour"
                  aria-label="Close tour"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-[var(--qp-accent-bg)] border border-[var(--qp-accent-border)] text-[var(--qp-accent)] shrink-0 mt-0.5">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--qp-text)] tracking-tight leading-snug">
                    {step.title}
                  </h3>
                  <p className="text-xs text-[var(--qp-text-muted)] mt-1.5 leading-relaxed">
                    {step.description}
                  </p>
                </div>
              </div>

              {step.hint && (
                <div className="p-2.5 rounded-xl border border-[var(--qp-border)]/60 bg-[var(--qp-bg-secondary)]/50 text-[11px] font-sans text-[var(--qp-text-dim)] flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--qp-accent)] shrink-0" />
                  <span className="truncate">{step.hint}</span>
                </div>
              )}

              <div className="pt-2 border-t border-[var(--qp-border)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  {TOUR_STEPS.map((_, idx) => (
                    <div
                      key={idx}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === currentStepIndex
                          ? 'w-5 bg-[var(--qp-text)]'
                          : 'w-1.5 bg-[var(--qp-border)]'
                      }`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDismiss}
                    className="px-3 py-2 text-xs font-semibold text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition cursor-pointer"
                  >
                    Skip
                  </button>
                  {!isFirstStep && (
                    <button
                      type="button"
                      onClick={handleBack}
                      className="p-2 rounded-xl border border-[var(--qp-border)] hover:bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] transition cursor-pointer"
                      title="Previous step"
                      aria-label="Previous step"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleNext}
                    className="px-4 py-2 rounded-xl bg-[var(--qp-text)] text-[var(--qp-surface)] text-xs font-semibold flex items-center gap-1.5 shadow-xs transition active:scale-95 cursor-pointer"
                  >
                    <span>{isLastStep ? 'Get Started' : 'Next'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        ) : (
          /* DESKTOP: Spotlight + Anchored Floating Card */
          <>
            <svg
              className="fixed inset-0 w-full h-full pointer-events-none transition-all duration-300"
              style={{ zIndex: 51 }}
            >
              <defs>
                <mask id="crucible-tour-mask">
                  <rect x="0" y="0" width="100%" height="100%" fill="white" />
                  {targetRect && (
                    <rect
                      x={targetRect.left - 6}
                      y={targetRect.top - 6}
                      width={targetRect.width + 12}
                      height={targetRect.height + 12}
                      rx="12"
                      fill="black"
                    />
                  )}
                </mask>
              </defs>
              <rect
                x="0"
                y="0"
                width="100%"
                height="100%"
                fill="rgba(7, 7, 9, 0.78)"
                mask="url(#crucible-tour-mask)"
                className="backdrop-blur-[1.5px]"
              />
            </svg>

            {targetRect && (
              <motion.div
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: 'spring', damping: 24, stiffness: 300 }}
                style={{
                  position: 'fixed',
                  top: targetRect.top - 6,
                  left: targetRect.left - 6,
                  width: targetRect.width + 12,
                  height: targetRect.height + 12,
                  zIndex: 52,
                }}
                className="rounded-xl border border-[var(--qp-accent)] shadow-lg pointer-events-none"
              />
            )}

            <motion.div
              key={step.id}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ type: 'spring', damping: 26, stiffness: 320 }}
              style={
                targetRect
                  ? {
                      position: 'fixed',
                      top:
                        targetRect.bottom + 16 + 220 < window.innerHeight
                          ? targetRect.bottom + 16
                          : Math.max(16, targetRect.top - 230),
                      left: Math.max(
                        20,
                        Math.min(
                          window.innerWidth - 420,
                          targetRect.left + targetRect.width / 2 - 200
                        )
                      ),
                      zIndex: 53,
                    }
                  : {
                      position: 'fixed',
                      top: '50%',
                      left: '50%',
                      transform: 'translate(-50%, -50%)',
                      zIndex: 53,
                    }
              }
              className="w-[400px] rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] shadow-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-sans font-bold tracking-wider uppercase px-2 py-0.5 rounded-md bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)]">
                  {step.badge}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-sans text-[var(--qp-text-dim)] tabular-nums">
                    {currentStepIndex + 1} of {TOUR_STEPS.length}
                  </span>
                  <button
                    type="button"
                    onClick={handleDismiss}
                    className="p-1 rounded-md text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition cursor-pointer"
                    title="Dismiss tour (Esc)"
                    aria-label="Dismiss tour"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-[var(--qp-accent-bg)] border border-[var(--qp-accent-border)] text-[var(--qp-accent)] shrink-0 mt-0.5">
                  <Icon className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--qp-text)] tracking-tight">
                    {step.title}
                  </h3>
                  <p className="text-xs text-[var(--qp-text-muted)] mt-1.5 leading-relaxed">
                    {step.description}
                  </p>
                </div>
              </div>

              {step.hint && (
                <div className="p-2 rounded-lg border border-[var(--qp-border)]/60 bg-[var(--qp-bg-secondary)]/50 text-[11px] font-sans text-[var(--qp-text-dim)] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--qp-accent)] shrink-0" />
                  <span className="truncate">{step.hint}</span>
                </div>
              )}

              <div className="pt-2 border-t border-[var(--qp-border)]/60 flex items-center justify-between">
                <div className="flex items-center gap-1">
                  {TOUR_STEPS.map((_, idx) => (
                    <div
                      key={idx}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === currentStepIndex
                          ? 'w-4 bg-[var(--qp-text)]'
                          : 'w-1.5 bg-[var(--qp-border)]'
                      }`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleDismiss}
                    className="px-2.5 py-1 text-xs font-semibold text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition cursor-pointer"
                  >
                    Skip
                  </button>
                  {!isFirstStep && (
                    <button
                      type="button"
                      onClick={handleBack}
                      className="p-1.5 rounded-lg border border-[var(--qp-border)] hover:bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] transition cursor-pointer"
                      title="Previous step"
                      aria-label="Previous step"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleNext}
                    className="px-3 py-1.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] text-xs font-semibold flex items-center gap-1.5 shadow-xs transition active:scale-95 cursor-pointer"
                  >
                    <span>{isLastStep ? 'Get Started' : 'Next'}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </div>
    </AnimatePresence>
  );
}
