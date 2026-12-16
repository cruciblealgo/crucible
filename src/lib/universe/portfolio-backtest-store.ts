import { createServiceClient } from '@/lib/supabase/service';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { IndiaPortfolioBacktestResult } from './portfolio-backtest';
import type { ResearchRelease } from './research-release';

export async function persistIndiaPortfolioBacktest(userId: string, result: IndiaPortfolioBacktestResult): Promise<'CREATED' | 'MATCHED'> {
  if (process.env.INDIA_RESEARCH_RELEASE_STORE === 'offline' && process.env.INDIA_ALLOW_OFFLINE_RELEASES === 'true') {
    if (!process.env.INDIA_RESEARCH_RELEASE_DIR) throw new Error('BACKTEST_EVIDENCE_STORE_NOT_CONFIGURED');
    const directory = path.join(process.env.INDIA_RESEARCH_RELEASE_DIR, 'runs', userId);
    await mkdir(directory, { recursive: true });
    const file = path.join(directory, `${result.run_manifest.run_id}.json`);
    try {
      await writeFile(file, JSON.stringify(result, null, 2), { encoding: 'utf8', flag: 'wx' });
      return 'CREATED';
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const existing = JSON.parse(await readFile(file, 'utf8')) as IndiaPortfolioBacktestResult;
      if (existing.run_manifest_hash !== result.run_manifest_hash || existing.result_hash !== result.result_hash || existing.run_manifest.dataset_id !== result.run_manifest.dataset_id) throw new Error('RUN_IDENTITY_CONFLICT');
      return 'MATCHED';
    }
  }
  if (process.env.INDIA_RESEARCH_RELEASE_STORE !== 'supabase') throw new Error('BACKTEST_EVIDENCE_STORE_NOT_CONFIGURED');
  const client = createServiceClient();
  const { error } = await client.from('india_portfolio_backtest_runs').insert({
    run_id: result.run_manifest.run_id, user_id: userId, strategy_id: result.strategy_id, strategy_revision: result.strategy_revision,
    strategy_ir_hash: result.run_manifest.strategy_ir_hash, dataset_id: result.run_manifest.dataset_id,
    release_hash: result.run_manifest.data_release_hash, run_manifest_hash: result.run_manifest_hash,
    result_hash: result.result_hash, result,
  });
  if (!error) return 'CREATED';
  if (error.code !== '23505') throw new Error(`BACKTEST_EVIDENCE_PERSISTENCE_FAILED: ${error.message}`);
  const { data, error: readError } = await client.from('india_portfolio_backtest_runs')
    .select('user_id,dataset_id,release_hash,run_manifest_hash,result_hash,result').eq('run_id', result.run_manifest.run_id).maybeSingle();
  if (readError || !data || data.user_id !== userId || data.dataset_id !== result.run_manifest.dataset_id || data.release_hash !== result.run_manifest.data_release_hash || data.run_manifest_hash !== result.run_manifest_hash || data.result_hash !== result.result_hash) throw new Error('RUN_IDENTITY_CONFLICT');
  return 'MATCHED';
}

export async function listResearchReleases(): Promise<Array<{ dataset_id: string; release_hash: string; provider: string; created_at: string; period_start: string; period_end: string; listings: number; listing_records: Array<{ listing_id: string; exchange: string; tradingsymbol: string }> }>> {
  if (process.env.INDIA_RESEARCH_RELEASE_STORE !== 'supabase') return [];
  const { data, error } = await createServiceClient().from('india_portfolio_research_releases')
    .select('dataset_id,release_hash,provider,created_at,release->listings,release->sessions').order('created_at', { ascending: false }).limit(50);
  if (error) throw new Error('RESEARCH_RELEASE_LIST_UNAVAILABLE');
  return (data || []).map((row: any) => ({
    dataset_id: row.dataset_id, release_hash: row.release_hash, provider: row.provider, created_at: row.created_at,
    period_start: row.sessions?.[0]?.session_date || '', period_end: row.sessions?.[row.sessions?.length - 1]?.session_date || '', listings: row.listings?.length || 0,
    listing_records: (row.listings || []).map((listing: any) => ({ listing_id: listing.listing_id, exchange: listing.exchange, tradingsymbol: listing.tradingsymbol })), 
  }));
}
