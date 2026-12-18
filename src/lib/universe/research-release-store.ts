import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { createServiceClient } from '@/lib/supabase/service';
import { prepareResearchRelease, researchReleaseSchema, finalizeResearchRelease, type PreparedResearchRelease } from './research-release';
import { sha256Schema } from './contracts';

const referenceSchema = z.object({ dataset_id: z.string().uuid(), release_hash: sha256Schema }).strict();

export interface ResearchReleaseReference { dataset_id: string; release_hash: string }

export async function listOfflineResearchReleases() {
  if (process.env.INDIA_RESEARCH_RELEASE_STORE === 'supabase' || process.env.INDIA_RESEARCH_RELEASE_STORE !== 'offline' || process.env.INDIA_ALLOW_OFFLINE_RELEASES !== 'true' || !process.env.INDIA_RESEARCH_RELEASE_DIR) return [];
  const { readdir } = await import('node:fs/promises');
  const files = (await readdir(process.env.INDIA_RESEARCH_RELEASE_DIR)).filter(file => file.endsWith('.json'));
  const releases = [];
  for (const file of files) {
    const release = researchReleaseSchema.parse(JSON.parse(await readFile(path.join(process.env.INDIA_RESEARCH_RELEASE_DIR, file), 'utf8')));
    releases.push({ dataset_id: release.dataset_id, release_hash: release.release_hash, provider: release.provider, created_at: release.created_at, period_start: release.sessions[0].session_date, period_end: release.sessions[release.sessions.length - 1].session_date, listings: release.listings.length, listing_records: release.listings.map(listing => ({ listing_id: listing.listing_id, exchange: listing.exchange, tradingsymbol: listing.tradingsymbol })) });
  }
  return releases;
}

/** Explicitly provisioned local offline evidence. This is never a production
 * fallback and is rejected unless an operator names an allowed fixture root. */
async function loadOfflineRelease(reference: ResearchReleaseReference): Promise<unknown | null> {
  const root = process.env.INDIA_RESEARCH_RELEASE_DIR;
  if (!root) return null;
  const resolved = path.resolve(root, `${reference.dataset_id}.json`);
  const allowed = path.resolve(root);
  if (!resolved.startsWith(`${allowed}${path.sep}`)) throw new Error('RELEASE_REFERENCE_INVALID');
  let value: unknown;
  try { value = JSON.parse(await readFile(resolved, 'utf8')); }
  catch { throw new Error('RESEARCH_RELEASE_NOT_FOUND: no immutable offline release matches the supplied reference.'); }
  if (process.env.INDIA_ALLOW_OFFLINE_RELEASES !== 'true') throw new Error('PRODUCTION_RELEASE_STORE_REQUIRED: offline release fixtures require explicit operator opt-in and cannot be used as production evidence.');
  return value;
}

export async function loadResearchRelease(referenceValue: unknown, period: { start_date?: string; end_date?: string; warmup_date: string }): Promise<PreparedResearchRelease> {
  const reference = referenceSchema.parse(referenceValue);
  let value: unknown;
  if (process.env.INDIA_RESEARCH_RELEASE_STORE === 'supabase') {
    const { data, error } = await createServiceClient().from('india_portfolio_research_releases')
      .select('dataset_id,release_hash,release').eq('dataset_id', reference.dataset_id).eq('release_hash', reference.release_hash).maybeSingle();
    if (error || !data) throw new Error('RESEARCH_RELEASE_NOT_FOUND: no immutable release matches the supplied reference.');
    value = data.release;
  } else {
    value = await loadOfflineRelease(reference);
    if (!value) throw new Error('RESEARCH_RELEASE_STORE_NOT_CONFIGURED: configure an approved immutable release store; no public-data or synthetic fallback exists.');
  }
  const release = researchReleaseSchema.parse(value);
  if (release.dataset_id !== reference.dataset_id || release.release_hash !== reference.release_hash) throw new Error('RESEARCH_RELEASE_IDENTITY_INVALID');
  const { release_hash, security_master_hash, corporate_action_hash, normalized_evidence_hash, ...payload } = release;
  const finalized = finalizeResearchRelease(payload);
  for (const field of ['release_hash', 'security_master_hash', 'corporate_action_hash', 'normalized_evidence_hash'] as const) {
    if (finalized[field] !== release[field]) throw new Error(`RESEARCH_RELEASE_INTEGRITY_FAILED: ${field}`);
  }
  return prepareResearchRelease(release, period.start_date, period.end_date, period.warmup_date);
}
