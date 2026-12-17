'use client';

import React, { useRef, useState, useEffect } from 'react';
import { RefreshCw } from 'lucide-react';

interface PhoneOtpInputProps {
  length?: number;
  value: string;
  onChange: (otp: string) => void;
  onComplete?: (otp: string) => void;
  onResend?: () => void;
  disabled?: boolean;
  resendCooldownSeconds?: number;
}

export function PhoneOtpInput({
  length = 6,
  value,
  onChange,
  onComplete,
  onResend,
  disabled = false,
  resendCooldownSeconds = 30,
}: PhoneOtpInputProps) {
  const [cooldown, setCooldown] = useState(resendCooldownSeconds);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Split value into array of single chars
  const digits = Array.from({ length }, (_, i) => value[i] || '');

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (disabled) return;

    if (e.key === 'Backspace') {
      e.preventDefault();
      const newDigits = [...digits];
      if (newDigits[index]) {
        newDigits[index] = '';
        onChange(newDigits.join(''));
      } else if (index > 0) {
        newDigits[index - 1] = '';
        onChange(newDigits.join(''));
        inputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < length - 1) {
      e.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>, index: number) => {
    if (disabled) return;
    const char = e.target.value.replace(/\D/g, '').slice(-1);
    const newDigits = [...digits];
    newDigits[index] = char;
    const updated = newDigits.join('');
    onChange(updated);

    if (char && index < length - 1) {
      inputRefs.current[index + 1]?.focus();
    }

    if (updated.length === length && !newDigits.includes('')) {
      onComplete?.(updated);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    if (disabled) return;
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    if (!pasted) return;

    onChange(pasted);
    const nextIndex = Math.min(pasted.length, length - 1);
    inputRefs.current[nextIndex]?.focus();

    if (pasted.length === length) {
      onComplete?.(pasted);
    }
  };

  const handleTriggerResend = () => {
    if (cooldown > 0 || disabled) return;
    setCooldown(resendCooldownSeconds);
    onResend?.();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        {Array.from({ length }).map((_, idx) => (
          <input
            key={idx}
            ref={(el) => {
              inputRefs.current[idx] = el;
            }}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={1}
            value={digits[idx]}
            disabled={disabled}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            onChange={(e) => handleChange(e, idx)}
            onPaste={handlePaste}
            className={`w-11 h-12 text-center text-lg font-sans font-bold rounded-xl border transition-all outline-none ${
              digits[idx]
                 ? 'border-[var(--qp-text)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text)]'
                : 'border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text)] focus:border-sky-500 focus:bg-sky-500/5'
            } disabled:opacity-50`}
          />
        ))}
      </div>

      <div className="flex items-center justify-between text-xs text-[var(--qp-text-muted)] pt-1">
        <span>Didn&apos;t receive code?</span>
        {cooldown > 0 ? (
          <span className="font-sans text-slate-400">
            Resend in <span className="text-sky-400 font-semibold">{cooldown}s</span>
          </span>
        ) : (
          <button
            type="button"
            onClick={handleTriggerResend}
            disabled={disabled}
            className="text-sky-400 hover:text-sky-300 font-medium flex items-center gap-1 transition cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Resend SMS OTP</span>
          </button>
        )}
      </div>
    </div>
  );
}
