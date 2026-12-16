import { createHash } from 'node:crypto';

/**
 * Stable broker IDs allow an ambiguous submission to be reconciled instead of
 * resubmitted with a new order identity. The payload must be canonicalized by
 * the caller (for example, sorted symbol/side/notional entries).
 */
export function createStableOrderIntentId(scope: string, canonicalPayload: string): string {
  const digest = createHash('sha256').update(canonicalPayload).digest('hex').slice(0, 32);
  return `crucible-${scope}-${digest}`.slice(0, 64);
}

export function isAmbiguousSubmissionError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const name = error.name.toLowerCase();
  const message = error.message.toLowerCase();
  return name === 'aborterror' || name === 'timeouterror' || message.includes('timeout') || message.includes('network') || message.includes('fetch failed');
}

export function findOrderByClientId(payload: unknown, clientOrderId: string): Record<string, unknown> | null {
  if (Array.isArray(payload)) {
    return payload.find(order => (
      typeof order === 'object' && order !== null &&
      'client_order_id' in order && order.client_order_id === clientOrderId
    )) as Record<string, unknown> || null;
  }
  if (typeof payload === 'object' && payload !== null && 'client_order_id' in payload && payload.client_order_id === clientOrderId) {
    return payload as Record<string, unknown>;
  }
  return null;
}
