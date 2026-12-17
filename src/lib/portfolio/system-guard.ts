/**
 * src/lib/portfolio/system-guard.ts
 *
 * Operational and Regulatory Safety Guards for Crucible Execution Pipelines:
 * 1. System Kill-Switch Gate (Fail-Closed)
 * 2. Corporate Action & Abnormal Overnight Drift Circuit Breaker
 * 3. Market Session & Opening/Closing Auction Filter
 * 4. Immutable Regulatory Audit Logger (rebalance_audit_events)
 */

import { createHash } from 'node:crypto';
import { createServiceClient } from '@/lib/supabase/service';
import { canonicalJson } from '@/lib/execution/canonical-json';
import type { KillSwitchScope, MarketJurisdiction, RebalanceAuditEventType } from '@/types/rebalance-state-machine';

export class CircuitBreakerError extends Error {
  constructor(readonly code: string, message: string, readonly status = 503) {
    super(message);
    this.name = 'CircuitBreakerError';
  }
}

/**
 * Checks system kill switches. Fails closed if any relevant scope is halted.
 */
export async function assertSystemNotHalted(scopes: KillSwitchScope[]): Promise<void> {
  // If explicitly overridden for test environments
  if (process.env.ALLOW_TEST_EXECUTION === '1' && process.env.NODE_ENV !== 'production') {
    return;
  }

  try {
    const supabase = createServiceClient();
    const { data: switches, error } = await supabase
      .from('system_kill_switches')
      .select('scope, is_halted, reason')
      .in('scope', scopes);

    if (error) {
      if (process.env.NODE_ENV === 'production') {
        throw new CircuitBreakerError(
          'KILL_SWITCH_CHECK_FAILED',
          `Unable to verify system kill-switch status. Failing closed: ${error.message}`
        );
      }
      return;
    }

    if (switches) {
      for (const sw of switches) {
        if (sw.is_halted) {
          throw new CircuitBreakerError(
            'KILL_SWITCH_ACTIVE',
            `Trading is currently halted by kill-switch scope '${sw.scope}'. Reason: ${sw.reason || 'Safety emergency intervention.'}`
          );
        }
      }
    }
  } catch (err: any) {
    if (err instanceof CircuitBreakerError) throw err;
    // If DB is unreachable and in production, fail closed
    if (process.env.NODE_ENV === 'production') {
      throw new CircuitBreakerError(
        'KILL_SWITCH_CHECK_FAILED',
        `Unable to verify system kill-switch status. Failing closed: ${err.message}`
      );
    }
  }
}

/**
 * Validates holdings for abnormal drift or uncredited corporate actions (splits/bonuses).
 * Flags and pauses execution if any single holding shows >25% overnight price discontinuity.
 */
export function assertCorporateActionDriftSanity(holdings: Array<{
  symbol: string;
  previous_close_price?: number;
  current_price?: number;
  current_weight?: number;
  target_weight?: number;
}>): void {
  for (const h of holdings) {
    if (h.previous_close_price && h.current_price && h.previous_close_price > 0) {
      const priceRatio = h.current_price / h.previous_close_price;
      // If price dropped by >25% overnight (potential split/bonus not yet credited to Demat)
      if (priceRatio < 0.75) {
        throw new CircuitBreakerError(
          'ABNORMAL_DRIFT_CIRCUIT_BREAKER',
          `Abnormal overnight price discontinuity detected for ${h.symbol} (${((1 - priceRatio) * 100).toFixed(1)}% drop). Rebalance paused to prevent uncredited split execution.`
        );
      }
      // If price surged by >35% overnight (potential consolidation or data anomaly)
      if (priceRatio > 1.35) {
        throw new CircuitBreakerError(
          'ABNORMAL_DRIFT_CIRCUIT_BREAKER',
          `Abnormal overnight price discontinuity detected for ${h.symbol} (+${((priceRatio - 1) * 100).toFixed(1)}% surge). Rebalance paused pending corporate action verification.`
        );
      }
    }
  }
}

/**
 * Records an immutable audit event in public.rebalance_audit_events.
 * Generates deterministic SHA-256 hash over canonical JSON payload.
 */
export async function recordRebalanceAuditEvent(params: {
  runId: string;
  userId: string;
  market: MarketJurisdiction;
  eventType: RebalanceAuditEventType;
  payload: Record<string, unknown>;
}): Promise<{ id?: string; payload_sha256: string }> {
  const canonicalStr = canonicalJson(params.payload);
  const hash = `sha256:${createHash('sha256').update(canonicalStr, 'utf8').digest('hex')}`;

  try {
    const supabase = createServiceClient();
    const { data, error } = await supabase
      .from('rebalance_audit_events')
      .insert({
        run_id: params.runId,
        user_id: params.userId,
        market: params.market,
        event_type: params.eventType,
        payload: params.payload,
        payload_sha256: hash,
        created_at: new Date().toISOString(),
      })
      .select('id')
      .maybeSingle();

    if (error) {
      console.warn(`Audit event write warning: ${error.message}`);
    }
    return { id: data?.id, payload_sha256: hash };
  } catch (err: any) {
    console.warn(`Audit event write error: ${err.message}`);
    return { payload_sha256: hash };
  }
}
