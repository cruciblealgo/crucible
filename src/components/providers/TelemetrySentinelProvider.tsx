'use client';

import React, { createContext, useContext, useEffect, useRef } from 'react';
import { reportUserFriction, UserFrictionEvent } from '@/lib/telemetry-sentinel';

interface TelemetrySentinelContextType {
  reportFriction: (event: UserFrictionEvent) => void;
}

const TelemetrySentinelContext = createContext<TelemetrySentinelContextType>({
  reportFriction: () => {},
});

export function useTelemetrySentinel() {
  return useContext(TelemetrySentinelContext);
}

export function TelemetrySentinelProvider({ children }: { children: React.ReactNode }) {
  const reportedHashesRef = useRef<Set<string>>(new Set());

  const handleReport = (event: UserFrictionEvent) => {
    const hash = `${event.type}:${event.message.slice(0, 50)}`;
    if (reportedHashesRef.current.has(hash)) return;

    reportedHashesRef.current.add(hash);
    setTimeout(() => reportedHashesRef.current.delete(hash), 15000); // 15s deduplication

    reportUserFriction(event);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Global Uncaught Error Listener
    const onError = (event: ErrorEvent) => {
      const msg = event.message || '';
      // Ignore non-app errors
      if (
        msg.includes('ResizeObserver') ||
        msg.includes('Script error.') ||
        msg.includes('chrome-extension') ||
        msg.includes('moz-extension')
      ) {
        return;
      }

      handleReport({
        type: 'RUNTIME_ERROR',
        message: msg,
        stack: event.error?.stack || `${event.filename}:${event.lineno}:${event.colno}`,
        route: window.location.pathname,
      });
    };

    // Global Unhandled Promise Rejection Listener
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const msg = typeof reason === 'string' ? reason : reason?.message || 'Unhandled Promise Rejection';

      if (msg.includes('ResizeObserver') || msg.includes('canceled') || msg.includes('AbortError')) {
        return;
      }

      handleReport({
        type: 'UNHANDLED_PROMISE',
        message: msg,
        stack: reason?.stack || String(reason),
        route: window.location.pathname,
      });
    };

    // Custom friction event listener from app components
    const onCustomFriction = (e: Event) => {
      const detail = (e as CustomEvent<UserFrictionEvent>).detail;
      if (detail && detail.message) {
        handleReport(detail);
      }
    };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    window.addEventListener('crucible-friction', onCustomFriction);

    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
      window.removeEventListener('crucible-friction', onCustomFriction);
    };
  }, []);

  return (
    <TelemetrySentinelContext.Provider value={{ reportFriction: handleReport }}>
      {children}
    </TelemetrySentinelContext.Provider>
  );
}
