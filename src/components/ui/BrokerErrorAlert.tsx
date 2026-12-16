'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  AlertOctagon,
  Info,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { TranslatedBrokerError } from '@/lib/broker-error-translator';

interface BrokerErrorAlertProps {
  error: TranslatedBrokerError;
  onRetry?: () => void;
  className?: string;
}

export function BrokerErrorAlert({ error, onRetry, className = '' }: BrokerErrorAlertProps) {
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);

  const isCritical = error.severity === 'CRITICAL' || error.category === 'TOKEN_EXPIRED';
  const isWarning = error.severity === 'WARNING';
  const isInfo = error.severity === 'INFO';

  const borderColor = isCritical
    ? 'border-red-800/60 bg-red-950/20 text-red-200'
    : isWarning
    ? 'border-amber-700/60 bg-amber-950/20 text-amber-200'
    : 'border-blue-700/60 bg-blue-950/20 text-blue-200';

  const iconColor = isCritical
    ? 'text-red-400'
    : isWarning
    ? 'text-amber-400'
    : 'text-blue-400';

  return (
    <div
      className={`rounded-lg border p-4 shadow-lg backdrop-blur-sm transition-all ${borderColor} ${className}`}
      role="alert"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex-shrink-0">
          {isCritical ? (
            <AlertOctagon className={`h-5 w-5 ${iconColor}`} />
          ) : isWarning ? (
            <AlertTriangle className={`h-5 w-5 ${iconColor}`} />
          ) : (
            <Info className={`h-5 w-5 ${iconColor}`} />
          )}
        </div>

        <div className="flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold tracking-tight text-white">{error.title}</h4>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-sans font-medium tracking-wide uppercase ${
                isCritical
                  ? 'bg-red-900/60 text-red-300'
                  : isWarning
                  ? 'bg-amber-900/60 text-amber-300'
                  : 'bg-blue-900/60 text-blue-300'
              }`}
            >
              {error.category.replace(/_/g, ' ')}
            </span>
          </div>

          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{error.userMessage}</p>

          {error.shortfallAmountInr && (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-amber-600/40 bg-amber-900/30 px-2.5 py-1 text-xs font-medium text-amber-300">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
              <span>
                Required Deposit Shortfall:{' '}
                <strong>₹{error.shortfallAmountInr.toLocaleString('en-IN')}</strong>
              </span>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/80">
            {error.actionUrl && (
              <a
                href={error.actionUrl}
                target={error.actionUrl.startsWith('http') ? '_blank' : '_self'}
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-500 transition-colors"
              >
                <span>{error.actionButtonLabel || 'Take Action'}</span>
                {error.actionUrl.startsWith('http') && <ExternalLink className="h-3 w-3" />}
              </a>
            )}

            {error.retryable && onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors"
              >
                <RefreshCw className="h-3 w-3 text-slate-400" />
                <span>Retry Order</span>
              </button>
            )}

            {error.rawError && (
              <button
                type="button"
                onClick={() => setShowTechnicalDetails(!showTechnicalDetails)}
                className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 ml-auto transition-colors"
              >
                <span>{showTechnicalDetails ? 'Hide Raw Error' : 'Diagnostic Audit'}</span>
                {showTechnicalDetails ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
            )}
          </div>

          {showTechnicalDetails && error.rawError && (
            <div className="mt-3 rounded border border-slate-800 bg-slate-950/80 p-2.5 text-[11px] font-sans text-slate-400 overflow-x-auto">
              <div className="text-[10px] uppercase font-bold text-slate-500 mb-1">
                Broker Raw Output Stream:
              </div>
              <pre className="whitespace-pre-wrap break-all">{error.rawError}</pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
