'use client';

import posthog from 'posthog-js';

export interface UserFrictionEvent {
  type: 'RUNTIME_ERROR' | 'UNHANDLED_PROMISE' | 'COMPILER_REFUSAL' | 'COMPILER_ERROR' | 'RAGE_CLICK' | 'BACKTEST_FAILURE' | 'BROKER_FAILURE';
  message: string;
  stack?: string;
  component?: string;
  route?: string;
  promptText?: string;
  metadata?: Record<string, any>;
}

export interface TelemetryTicket {
  id: string;
  timestamp: string;
  type: string;
  message: string;
  route: string;
  userEmail?: string;
  userId?: string;
  posthogSessionId?: string;
  replayUrl?: string;
  promptText?: string;
  diagnosis?: {
    summary: string;
    rootCause: string;
    affectedFiles: string[];
    severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
    suggestedFix: string;
    codeDiff?: string;
    aiModelUsed: string;
  };
  status: 'NEW' | 'ANALYZED' | 'APPLIED' | 'DISMISSED';
}

/**
 * Report a user friction event to the Autonomous Sentinel AI
 */
export async function reportUserFriction(event: UserFrictionEvent): Promise<void> {
  if (typeof window === 'undefined') return;

  try {
    let sessionId: string | undefined = undefined;
    let distinctId: string | undefined = undefined;

    if (posthog && Boolean((posthog as any).__loaded)) {
      try {
        sessionId = posthog.get_session_id?.() || undefined;
        distinctId = posthog.get_distinct_id?.() || undefined;
      } catch {}
    }

    const payload = {
      ...event,
      route: event.route || window.location.pathname,
      posthogSessionId: sessionId,
      userId: distinctId,
      timestamp: new Date().toISOString(),
      userAgent: navigator.userAgent,
    };

    // Non-blocking fire-and-forget
    fetch('/api/telemetry/sentinel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {
      // Fail silently in client
    });
  } catch (err) {
    // Fail silently in client
  }
}
