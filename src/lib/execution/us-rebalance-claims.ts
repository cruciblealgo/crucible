import { randomUUID } from 'node:crypto';

/**
 * Shared claim-lease helpers for the US async rebalance engine and the cron
 * reconciler.
 *
 * Both workers must be able to prove that they own a batch before they touch
 * a broker. The lease is a conditional database update, so exactly one worker
 * can win a race and a crashed worker releases the batch automatically when
 * the lease expires.
 */

export const US_BATCH_CLAIM_LEASE_SECONDS = 180;

/** Identifies the worker that owns a claim. */
export function usWorkerToken(prefix: string): string {
  return `${prefix}:${process.env.VERCEL_REGION || 'local'}:${randomUUID()}`;
}

/**
 * Claims a batch for the given worker.
 *
 * `owner: true` is used by the engine that reserved the batch. The reconciler
 * uses the default claim, which only succeeds for a batch that is already in
 * flight or for a reserved batch that has been stale long enough that its
 * engine can no longer be working on it.
 */
export async function claimUsBatch(
  serviceClient: any,
  batchId: string,
  worker: string,
  nowIso: string,
  options: { owner?: boolean; leaseSeconds?: number } = {},
): Promise<boolean> {
  const { data, error } = await serviceClient.rpc(
    options.owner ? 'us_paper_rebalance_claim_owner' : 'us_paper_rebalance_claim',
    {
      p_batch_id: batchId,
      p_worker: worker,
      p_lease_seconds: options.leaseSeconds ?? US_BATCH_CLAIM_LEASE_SECONDS,
      p_now: nowIso,
    },
  );
  if (error) {
    // Without a confirmed claim no order may be placed.
    throw new Error(`US_BATCH_CLAIM_FAILED: ${error.message}`);
  }
  return data === true;
}

/**
 * Releases a claim. A failed release is not fatal: the lease expires on its
 * own, so a stuck claim can never block the batch forever.
 */
export async function releaseUsBatchClaim(
  serviceClient: any,
  batchId: string,
  worker: string,
  nowIso: string,
): Promise<void> {
  const { error } = await serviceClient.rpc('us_paper_rebalance_release_claim', {
    p_batch_id: batchId,
    p_worker: worker,
    p_now: nowIso,
  });
  if (error) {
    console.warn(`US_BATCH_CLAIM_RELEASE_FAILED for ${batchId}: ${error.message}`);
  }
}

/**
 * Atomically marks a leg as "submission attempted".
 *
 * Returns true when this worker won the race and may submit the order. A
 * false return means another worker already attempted (or completed) the
 * submission, so the leg must be reconciled instead of submitted again.
 */
export async function markUsLegSubmissionStarted(
  serviceClient: any,
  legId: string,
  batchId: string,
  nowIso: string,
): Promise<boolean> {
  const { data, error } = await serviceClient.rpc('us_paper_rebalance_mark_submission', {
    p_leg_id: legId,
    p_batch_id: batchId,
    p_now: nowIso,
  });
  if (error) {
    throw new Error(`US_LEG_SUBMISSION_MARK_FAILED: ${error.message}`);
  }
  return data === true;
}
