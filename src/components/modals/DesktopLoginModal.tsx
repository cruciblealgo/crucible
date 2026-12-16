'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  QrCode,
  Laptop,
  Copy,
  Check,
  RefreshCw,
  ShieldCheck,
  ExternalLink,
  Smartphone,
  ArrowRight,
} from 'lucide-react';
import { CrucibleIcon } from '@/components/brand/CrucibleLogo';

interface DesktopLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function DesktopLoginModal({ isOpen, onClose }: DesktopLoginModalProps) {
  const [syncPin, setSyncPin] = useState('742-819');
  const [copiedPin, setCopiedPin] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);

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

  const handleRegenerate = () => {
    setIsRegenerating(true);
    setTimeout(() => {
      const p1 = Math.floor(100 + Math.random() * 900);
      const p2 = Math.floor(100 + Math.random() * 900);
      setSyncPin(`${p1}-${p2}`);
      setIsRegenerating(false);
    }, 400);
  };

  const handleCopyPin = () => {
    navigator.clipboard.writeText(syncPin.replace('-', ''));
    setCopiedPin(true);
    setTimeout(() => setCopiedPin(false), 2000);
  };

  const handleCopyUrl = () => {
    const url = `https://app.crucible.com/sync?pin=${syncPin.replace('-', '')}`;
    navigator.clipboard.writeText(url);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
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
            <div className="w-9 h-9 rounded-xl bg-zinc-800/50 border border-zinc-700/60 flex items-center justify-center text-zinc-300 shrink-0">
              <Laptop className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[var(--qp-text)] leading-tight">
                Login to Desktop
              </h2>
              <p className="text-[11px] font-sans text-[var(--qp-text-muted)]">
                app.crucible.com · Instant Device Link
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

        {/* QR Code Card */}
        <div className="flex flex-col items-center justify-center p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] relative overflow-hidden group">
          {/* QR Code SVG Visual */}
          <div className="relative p-3 bg-white rounded-xl shadow-lg border border-slate-300">
            <svg
              className="w-36 h-36"
              viewBox="0 0 100 100"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              {/* Corner position markers */}
              <rect x="5" y="5" width="26" height="26" rx="4" fill="#000" />
              <rect x="9" y="9" width="18" height="18" rx="2" fill="#fff" />
              <rect x="13" y="13" width="10" height="10" fill="#000" />

              <rect x="69" y="5" width="26" height="26" rx="4" fill="#000" />
              <rect x="73" y="9" width="18" height="18" rx="2" fill="#fff" />
              <rect x="77" y="13" width="10" height="10" fill="#000" />

              <rect x="5" y="69" width="26" height="26" rx="4" fill="#000" />
              <rect x="9" y="73" width="18" height="18" rx="2" fill="#fff" />
              <rect x="13" y="77" width="10" height="10" fill="#000" />

              {/* Data blocks */}
              <rect x="36" y="8" width="6" height="6" fill="#000" />
              <rect x="46" y="8" width="6" height="6" fill="#000" />
              <rect x="56" y="8" width="6" height="6" fill="#000" />
              <rect x="36" y="18" width="6" height="6" fill="#000" />
              <rect x="46" y="18" width="6" height="6" fill="#000" />
              <rect x="56" y="18" width="6" height="6" fill="#000" />

              <rect x="8" y="36" width="6" height="6" fill="#000" />
              <rect x="18" y="36" width="6" height="6" fill="#000" />
              <rect x="28" y="36" width="6" height="6" fill="#000" />
              <rect x="8" y="46" width="6" height="6" fill="#000" />
              <rect x="28" y="46" width="6" height="6" fill="#000" />
              <rect x="8" y="56" width="6" height="6" fill="#000" />
              <rect x="18" y="56" width="6" height="6" fill="#000" />
              <rect x="28" y="56" width="6" height="6" fill="#000" />

              <rect x="69" y="36" width="6" height="6" fill="#000" />
              <rect x="79" y="36" width="6" height="6" fill="#000" />
              <rect x="89" y="36" width="6" height="6" fill="#000" />
              <rect x="69" y="46" width="6" height="6" fill="#000" />
              <rect x="89" y="46" width="6" height="6" fill="#000" />
              <rect x="69" y="56" width="6" height="6" fill="#000" />
              <rect x="79" y="56" width="6" height="6" fill="#000" />
              <rect x="89" y="56" width="6" height="6" fill="#000" />

              <rect x="36" y="69" width="6" height="6" fill="#000" />
              <rect x="46" y="69" width="6" height="6" fill="#000" />
              <rect x="56" y="69" width="6" height="6" fill="#000" />
              <rect x="36" y="79" width="6" height="6" fill="#000" />
              <rect x="56" y="79" width="6" height="6" fill="#000" />
              <rect x="36" y="89" width="6" height="6" fill="#000" />
              <rect x="46" y="89" width="6" height="6" fill="#000" />
              <rect x="56" y="89" width="6" height="6" fill="#000" />

              {/* Center icon badge */}
              <circle cx="50" cy="50" r="11" fill="#0E131F" />
              <path
                d="M50 43L55 52H45L50 43Z"
                fill="#A1A1AA"
              />
            </svg>

            {/* Scanning line animation */}
            <div className="absolute inset-x-3 h-px bg-[var(--qp-text-dim)]/40 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          <span className="text-[11px] font-sans text-[var(--qp-text-muted)] mt-2">
            Scan with phone camera or Crucible desktop
          </span>
        </div>

        {/* 6-Digit Sync PIN */}
        <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-between">
          <div>
            <span className="text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)] block">
              Or Enter 6-Digit Device PIN
            </span>
            <div className="text-xl font-sans font-bold tracking-widest text-[var(--qp-text)] mt-0.5">
              {syncPin}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyPin}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs font-sans font-semibold text-[var(--qp-text)] transition flex items-center gap-1 cursor-pointer"
              title="Copy PIN"
            >
              {copiedPin ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-zinc-300" />}
              <span>{copiedPin ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={handleRegenerate}
              disabled={isRegenerating}
              className="p-1.5 rounded-lg bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
              title="Generate New PIN"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRegenerating ? 'animate-spin text-zinc-300' : ''}`} />
            </button>
          </div>
        </div>

        {/* Instructions */}
        <div className="space-y-1.5 text-xs text-[var(--qp-text-muted)]">
          <div className="flex items-start gap-2">
            <span className="w-4 h-4 rounded-full bg-zinc-800/50 text-zinc-300 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
              1
            </span>
            <span>Open <strong>app.crucible.com</strong> on your desktop browser.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="w-4 h-4 rounded-full bg-zinc-800/50 text-zinc-300 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
              2
            </span>
            <span>Click <strong>&quot;Link with Mobile&quot;</strong> and scan or enter your 6-digit PIN.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="w-4 h-4 rounded-full bg-zinc-800/50 text-zinc-300 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
              3
            </span>
            <span>Your live broker sessions and algorithms will sync immediately.</span>
          </div>
        </div>

        {/* Security & Quick Actions */}
        <div className="pt-2 border-t border-[var(--qp-border)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[10px] font-sans text-[var(--qp-text-dim)]">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Encrypted 256-bit session token</span>
          </div>

          <button
            type="button"
            onClick={handleCopyUrl}
            className="text-[11px] font-sans text-zinc-300 hover:text-zinc-300 underline cursor-pointer flex items-center gap-1"
          >
            {copiedUrl ? 'Link Copied!' : 'Copy Quick Link'}
          </button>
        </div>
      </div>
    </div>
  );
}
