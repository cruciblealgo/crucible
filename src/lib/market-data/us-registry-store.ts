import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { UsInstrument } from './us-instruments';
import { usResearchInstrument as legacyInstrument, searchUsInstruments as legacySearch } from './us-instruments';

const InstrumentSchema = z.object({
  instrumentId: z.string(), symbol: z.string().regex(/^[A-Z][A-Z0-9.-]{0,14}$/),
  name: z.string().min(1).optional(), securityType: z.enum(['COMMON_STOCK', 'ETF']),
  listingVenue: z.enum(['NYSE_ARCA', 'NASDAQ', 'NYSE', 'NYSE_AMERICAN', 'BATS']),
  providerExchange: z.string().min(1).optional(), currency: z.literal('USD'),
  timezone: z.literal('America/New_York'), leanMarket: z.literal('USA'), providerSymbol: z.string(),
  providerAssetId: z.string().min(1).optional(), active: z.boolean(), tradable: z.boolean(),
  fractionable: z.boolean().optional(), shortable: z.boolean().optional(), attributes: z.array(z.string()).optional(),
  registryVersion: z.string(), wholeSharesOnly: z.literal(true),
  backtestStatus: z.literal('RESEARCH_CANDIDATE'), paperStatus: z.literal('PAPER_CANDIDATE'), liveStatus: z.literal('DISABLED'),
}).passthrough();

let cached: { version: string; records: Map<string, UsInstrument> } | null | undefined;

function registry() {
  if (cached !== undefined) return cached;
  const root = path.resolve(process.env.US_INSTRUMENT_REGISTRY_DIR || 'data/us-instruments');
  try {
    const pointer = JSON.parse(readFileSync(path.join(root, 'latest.json'), 'utf8'));
    const version = String(pointer.registry_version || '');
    if (!/^us-assets-[a-f0-9]{16}$/.test(version)) return cached = null;
    const encoded = readFileSync(path.join(root, version, 'index.json'), 'utf8');
    const index = JSON.parse(encoded);
    if (index.schema_version !== 'crucible.us-instrument-registry.v1' || index.registry_version !== version || !Array.isArray(index.records)) return cached = null;
    const rawAssets = JSON.parse(readFileSync(path.join(root, version, 'assets.json'), 'utf8'));
    const expectedHash = `sha256:${createHash('sha256').update(JSON.stringify(rawAssets), 'utf8').digest('hex')}`;
    if (!Array.isArray(rawAssets) || index.raw_response_sha256 !== expectedHash || version !== `us-assets-${expectedHash.slice(7, 23)}`) return cached = null;
    const records = new Map<string, UsInstrument>();
    for (const value of index.records) {
      const item = InstrumentSchema.parse(value);
      if (item.instrumentId !== `US:${item.symbol}` || item.providerSymbol !== item.symbol || item.registryVersion !== version || records.has(item.symbol)) return cached = null;
      records.set(item.symbol, item as UsInstrument);
    }
    return cached = { version, records };
  } catch {
    return cached = null;
  }
}

export function invalidateUsInstrumentRegistryCache(): void { cached = undefined; }

export function loadUsInstrument(symbol: unknown): UsInstrument | null {
  const normalized = String(symbol || '').trim().toUpperCase();
  return registry()?.records.get(normalized) || legacyInstrument(normalized);
}

export function loadUsInstrumentEligibility(symbol: unknown) {
  const normalized = String(symbol || '').trim().toUpperCase();
  const record = registry()?.records.get(normalized);
  if (!record) return { eligible: false as const, reason: 'INSTRUMENT_NOT_SYNCED', message: 'No immutable Alpaca registry record exists for this symbol. Run the approved instrument sync; no ticker substitution is allowed.' };
  if (record.active !== true || record.tradable !== true) return { eligible: false as const, reason: 'NOT_CURRENTLY_TRADABLE', message: `${record.symbol} is not currently active/tradable in the provider registry.` };
  return { eligible: true as const, instrument: record };
}

export function searchSyncedUsInstruments(query: string, limit = 25): UsInstrument[] {
  const normalized = query.trim().toUpperCase();
  const records = registry();
  if (!records) return legacySearch(normalized, limit);
  return [...records.records.values()].filter(item => item.symbol.includes(normalized) || String(item.name || '').toUpperCase().includes(normalized)).slice(0, limit);
}
