export interface GuestWorkspaceSnapshot {
  /** One operation per guest journey + strategy session. */
  journeyId: string;
  /** One exact persistence attempt/version, stable across auth redirects/retries. */
  operationId: string;
  /** Fingerprint of the account that initiated/continued this exact auth action. */
  initiatorId?: string;
  accountId?: string;
  strategyVersion?: string;
  destination?: string;
  plan?: string;
  billingCycle?: 'monthly' | 'annual';
  currency?: string;
  sessionId: string;
  strategy: Record<string, unknown>;
  session: Record<string, unknown>;
  capturedAt: string;
  appVersion?: string;
}

export interface PendingAuthAction {
  action: 'save' | 'generate';
  operationId: string;
  prompt?: string;
  attachment?: { type: 'image'; base64: string; name?: string } | null;
  snapshot?: GuestWorkspaceSnapshot;
  initiatorId?: string;
  destination?: string;
  plan?: string;
  billingCycle?: 'monthly' | 'annual';
  currency?: string;
  createdAt: string;
}

export const GUEST_WORK_PENDING_KEY = 'crucible_guest_work_pending_link';
export const PENDING_AUTH_ACTION_KEY = 'crucible_pending_auth_action';

function makeId(prefix: string): string {
  try {
    return `${prefix}-${window.crypto.randomUUID()}`;
  } catch {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }
}

export function getGuestJourneyId(): string {
  const key = 'crucible_auth_journey_id';
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const id = makeId('guest');
    localStorage.setItem(key, id);
    return id;
  } catch {
    return 'storage-unavailable';
  }
}

export function buildGuestWorkspaceSnapshot(input: {
  sessionId: string;
  strategy: Record<string, unknown>;
  session: Record<string, unknown>;
  appVersion?: string;
}): GuestWorkspaceSnapshot {
  const journeyId = getGuestJourneyId();
  return {
    journeyId,
    operationId: `${journeyId}:${input.sessionId}:save`,
    sessionId: input.sessionId,
    strategy: input.strategy,
    session: input.session,
    capturedAt: new Date().toISOString(),
    strategyVersion: input.sessionId,
    destination: '/builder',
    appVersion: input.appVersion,
  };
}

export function stashGuestWorkspace(snapshot: GuestWorkspaceSnapshot): void {
  try {
    localStorage.setItem(GUEST_WORK_PENDING_KEY, JSON.stringify(snapshot));
  } catch {
    // Authentication remains available when browser storage is blocked.
  }
}

export function readPendingGuestWorkspace(): GuestWorkspaceSnapshot | null {
  try {
    const raw = localStorage.getItem(GUEST_WORK_PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.journeyId && parsed?.operationId && parsed?.sessionId && parsed?.strategy && parsed?.session
      ? parsed as GuestWorkspaceSnapshot
      : null;
  } catch {
    return null;
  }
}

export function clearPendingGuestWorkspace(operationId: string): void {
  try {
    const pending = readPendingGuestWorkspace();
    if (pending?.operationId === operationId) {
      localStorage.removeItem(GUEST_WORK_PENDING_KEY);
    }
  } catch {
    // The server remains authoritative if storage is unavailable.
  }
}

export function stashPendingAuthAction(action: Omit<PendingAuthAction, 'createdAt'> & { createdAt?: string }): void {
  try {
    localStorage.setItem(PENDING_AUTH_ACTION_KEY, JSON.stringify({ ...action, createdAt: action.createdAt || new Date().toISOString() }));
  } catch {}
}

export function readPendingAuthAction(): PendingAuthAction | null {
  try {
    const raw = localStorage.getItem(PENDING_AUTH_ACTION_KEY);
    if (!raw) return null;
    const action = JSON.parse(raw);
    return (action?.action === 'save' || action?.action === 'generate') && action.operationId
      ? action as PendingAuthAction
      : null;
  } catch {
    return null;
  }
}

export function clearPendingAuthAction(operationId: string): void {
  try {
    const action = readPendingAuthAction();
    if (action?.operationId === operationId) {
      localStorage.removeItem(PENDING_AUTH_ACTION_KEY);
    }
  } catch {}
}

export async function linkGuestWorkspace(
  snapshot: GuestWorkspaceSnapshot,
): Promise<{ workspaceId: string }> {
  const response = await fetch('/api/guest-work/link', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(snapshot),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.linked !== true || typeof data.workspaceId !== 'string') {
    throw new Error(data.error || 'Could not save your strategy. Your guest work is still preserved.');
  }
  return { workspaceId: data.workspaceId };
}

export function hasAnalyticsConsent(): boolean {
  try {
    return localStorage.getItem('qp_cookie_consent') === 'all';
  } catch {
    return false;
  }
}

export async function trackGuestFunnel(
  eventName: 'guest_prompt_succeeded' | 'guest_backtest_succeeded',
  properties: Record<string, unknown> = {},
): Promise<void> {
  if (!hasAnalyticsConsent()) return;
  try {
    await fetch('/api/funnel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-analytics-consent': 'all' },
      credentials: 'same-origin',
      keepalive: true,
      body: JSON.stringify({
        id: makeId(eventName),
        eventName,
        journeyId: getGuestJourneyId(),
        properties,
      }),
    });
  } catch {
    // Measurement is deliberately non-blocking for the user journey.
  }
}
