import { createServiceClient } from '@/lib/supabase/service';
import { createClient } from '@/lib/supabase/server';
import { readOwnedUpstoxPortfolio, UpstoxReadonlyError } from './upstox-readonly';
import { canonicalJson } from '@/lib/execution/canonical-json';
import { normalizeUpstoxPortfolio, upstoxPortfolioEvidenceHash } from './upstox-evidence';

export async function syncOwnedUpstoxPortfolio(userId: string) {
  const evidence = await readOwnedUpstoxPortfolio(userId);
  const receivedAt = new Date().toISOString();
  const { data, error } = await createServiceClient().rpc('india_portfolio_snapshot_commit', {
    p_user_id: userId,
    p_broker_account_id: evidence.accountId,
    p_evidence_hash: evidence.evidenceHash,
    p_received_at: receivedAt,
    p_normalized: evidence.normalized,
    p_raw_evidence: evidence.raw,
  });
  if (error || !data?.id || data.evidence_hash !== evidence.evidenceHash || data.broker_account_id !== evidence.accountId || data.user_id !== userId) {
    throw new UpstoxReadonlyError('PORTFOLIO_STORE_UNAVAILABLE', 'The reviewed immutable portfolio store is unavailable. No in-memory or partial success was returned.', 503);
  }
  return {
    snapshot_id: data.id,
    evidence_hash: evidence.evidenceHash,
    created_at: data.created_at,
    received_at: data.received_at,
    ...evidence.normalized,
  };
}

export async function latestOwnedUpstoxPortfolio(userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from('india_portfolio_snapshots')
    .select('id,evidence_hash,broker_account_id,received_at,normalized,created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new UpstoxReadonlyError('PORTFOLIO_STORE_UNAVAILABLE', 'Stored portfolio evidence is unavailable. Apply and validate the reviewed migration.', 503);
  if (!data) return null;
  const { data: integrity, error: integrityError } = await createServiceClient().from('india_portfolio_snapshots')
    .select('id,user_id,raw_evidence').eq('id', data.id).eq('user_id', userId).maybeSingle();
  if (integrityError || !integrity?.raw_evidence) throw new UpstoxReadonlyError('PORTFOLIO_STORE_UNAVAILABLE', 'The server-side raw evidence needed for integrity verification is unavailable.', 503);
  const receipts = data.normalized?.provenance?.receipts;
  const computed = normalizeUpstoxPortfolio(integrity.raw_evidence, receipts);
  if (upstoxPortfolioEvidenceHash(integrity.raw_evidence, receipts) !== data.evidence_hash || canonicalJson(computed) !== canonicalJson(data.normalized)) {
    throw new UpstoxReadonlyError('PORTFOLIO_EVIDENCE_INVALID', 'Stored portfolio evidence failed raw-to-normalized integrity verification.', 503);
  }
  return {
    snapshot_id: data.id,
    evidence_hash: data.evidence_hash,
    created_at: data.created_at,
    received_at: data.received_at,
    ...computed,
  };
}
