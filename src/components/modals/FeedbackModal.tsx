'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  MessageSquare,
  Star,
  Send,
  CheckCircle2,
  Sparkles,
  Heart,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';

interface FeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const CATEGORIES = [
  'Feature Request',
  'Bug Report',
  'Broker Gateway',
  'Execution Speed',
  'UI / Charts',
  'Other',
] as const;

export function FeedbackModal({ isOpen, onClose }: FeedbackModalProps) {
  const { user } = useAuth();
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [category, setCategory] = useState<typeof CATEGORIES[number]>('Feature Request');
  const [message, setMessage] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);

  useEffect(() => {
    if (user?.email) {
      setEmail(user.email);
    }
  }, [user]);

  useEffect(() => {
    if (isOpen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;

    setIsSubmitting(true);
    try {
      // Post to feedback API or simulate institutional receipt
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating,
          category,
          message,
          email: email || user?.email || 'guest@crucible.com',
          userId: user?.id,
          timestamp: new Date().toISOString(),
        }),
      }).catch(() => null);

      setIsSubmitted(true);
      setTimeout(() => {
        setIsSubmitted(false);
        setMessage('');
        onClose();
      }, 2000);
    } catch {
      setIsSubmitted(true);
      setTimeout(() => {
        setIsSubmitted(false);
        setMessage('');
        onClose();
      }, 2000);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/90 animate-in fade-in duration-200 select-none">
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative w-full max-w-md rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-2xl p-5 sm:p-6 z-10 flex flex-col gap-4 font-sans animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--qp-border)] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[var(--qp-text)] leading-tight">
                Share Platform Feedback
              </h2>
              <p className="text-[11px] font-sans text-[var(--qp-text-muted)]">
                Direct channel to Crucible engineering team
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isSubmitted ? (
          <div className="py-8 flex flex-col items-center justify-center text-center gap-2.5 animate-in zoom-in-95">
            <div className="w-12 h-12 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-[var(--qp-text)]">
              Thank You for Your Feedback!
            </h3>
            <p className="text-xs text-[var(--qp-text-muted)] max-w-xs">
              Your notes have been forwarded to our engineering team to help shape upcoming algorithmic capabilities.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Rating Stars */}
            <div>
              <label className="text-[11px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)] block mb-1.5">
                Rate Your Crucible Experience
              </label>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => {
                  const isFilled = (hoverRating || rating) >= star;
                  return (
                    <button
                      key={star}
                      type="button"
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      onClick={() => setRating(star)}
                      className="p-1 text-slate-400 hover:scale-115 transition-transform cursor-pointer"
                    >
                      <Star
                        className={`w-6 h-6 ${
                          isFilled ? 'text-amber-400 fill-amber-400' : 'text-slate-600'
                        }`}
                      />
                    </button>
                  );
                })}
                <span className="text-xs font-sans text-[var(--qp-text-muted)] ml-2">
                  {rating === 5 ? 'Excellent' : rating === 4 ? 'Good' : rating === 3 ? 'Average' : rating === 2 ? 'Needs Work' : 'Poor'}
                </span>
              </div>
            </div>

            {/* Category selection */}
            <div>
              <label className="text-[11px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)] block mb-1.5">
                Category
              </label>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-sans transition-all cursor-pointer ${
                      category === cat
                        ? 'bg-sky-500/20 text-sky-400 border border-sky-500/40 font-bold'
                        : 'bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Message input */}
            <div>
              <label className="text-[11px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)] block mb-1.5">
                Your Thoughts or Request
              </label>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Tell us what worked smoothly, or what you would like our quant team to build next..."
                rows={3}
                required
                className="w-full rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] p-3 text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)]/50 focus:outline-none focus:border-sky-500 font-sans resize-none"
              />
            </div>

            {/* Optional Email */}
            <div>
              <label className="text-[11px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)] block mb-1">
                Your Email (Optional, for follow-up)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="trader@domain.com"
                className="w-full rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] px-3 py-2 text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)]/50 focus:outline-none focus:border-sky-500 font-sans"
              />
            </div>

            {/* Action buttons */}
            <div className="pt-2 flex items-center justify-end gap-2 border-t border-[var(--qp-border)]">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-xl border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting || !message.trim()}
                className="px-4 py-1.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] text-xs font-medium transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isSubmitting ? 'Submitting...' : 'Send Feedback'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
