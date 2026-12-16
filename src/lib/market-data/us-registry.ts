import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { invalidateUsInstrumentRegistryCache } from './us-registry-store';
import type { UsInstrument } from './us-instruments';

const AssetSchema = z.object({
  id: z.string().min(1), class: z.literal('us_equity'), exchange: z.string().min(1),
  symbol: z.string().min(1), name: z.string().optional(),
  status: z.enum(['active', 'inactive']), tradable: z.boolean(), fractionable: z.boolean(),
  shortable: z.boolean(), attributes: z.array(z.string()).default([]),
}).passthrough();
export type AlpacaAsset = z.infer<typeof AssetSchema>;

export function alpacaDataCredentials(): { key: string; secret: string } {
  const key = process.env.ALPACA_MARKET_DATA_KEY_ID || process.env.APCA_API_KEY_ID;
  const secret = process.env.ALPACA_MARKET_DATA_SECRET || process.env.APCA_API_SECRET_KEY;
  if (!key || !secret) throw new Error('ALPACA_DATA_CREDENTIALS_REQUIRED: configure server-side research credentials; user broker credentials are not reused.');
  return { key, secret };
}

/** Operator/provider sync only. Never called implicitly by Studio or execution. */
export async function fetchAlpacaUsAssets(signal?: AbortSignal): Promise<{ assets: AlpacaAsset[]; raw: unknown }> {
  const { key, secret } = alpacaDataCredentials();
  const url = new URL('https://paper-api.alpaca.markets/v2/assets');
  url.searchParams.set('status', 'all');
  url.searchParams.set('asset_class', 'us_equity');
  const response = await fetch(url, {
    headers: { 'APCA-API-KEY-ID': key, 'APCA-API-SECRET-KEY': secret },
    cache: 'no-store', signal: signal || AbortSignal.timeout(30000),
  });
  const raw = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(raw)) throw new Error(`ALPACA_ASSET_SYNC_FAILED: ${raw?.message || `HTTP ${response.status}`}. No provider substitution is allowed.`);
  const assets = z.array(AssetSchema).parse(raw);
  return { assets, raw };
}

const EXCHANGE_MAP: Record<string, UsInstrument['listingVenue']> = {
  NYSEARCA: 'NYSE_ARCA', ARCA: 'NYSE_ARCA', NASDAQ: 'NASDAQ', NYSE: 'NYSE', AMEX: 'NYSE_AMERICAN', NYSEAMERICAN: 'NYSE_AMERICAN', BATS: 'BATS',
};

export function assetToInstrument(asset: AlpacaAsset, registryVersion: string): UsInstrument {
  const parsed = AssetSchema.parse(asset);
  if (!/^[A-Z][A-Z0-9.-]{0,14}$/.test(parsed.symbol)) throw new Error(`US_INSTRUMENT_UNSUPPORTED: ${parsed.symbol} has no reviewed generic ticker mapping; it is excluded rather than relabelled.`);
  const listingVenue = EXCHANGE_MAP[parsed.exchange];
  if (!listingVenue) throw new Error(`US_INSTRUMENT_UNSUPPORTED: ${parsed.symbol} has unmapped provider exchange ${parsed.exchange}; it is excluded rather than relabelled.`);
  const commonName = (parsed.name || parsed.symbol).toLowerCase();
  const securityType = /(?:^|\b)(?:etf|exchange[- ]traded fund)(?:\b|$)/.test(commonName) ? 'ETF' : 'COMMON_STOCK';
  return {
    instrumentId: `US:${parsed.symbol}`, symbol: parsed.symbol, name: parsed.name || parsed.symbol,
    securityType, listingVenue, providerExchange: parsed.exchange,
    currency: 'USD', timezone: 'America/New_York', leanMarket: 'USA',
    providerSymbol: parsed.symbol, providerAssetId: parsed.id,
    active: parsed.status === 'active', tradable: parsed.tradable,
    fractionable: parsed.fractionable, shortable: parsed.shortable,
    attributes: parsed.attributes, registryVersion,
    wholeSharesOnly: true, backtestStatus: 'RESEARCH_CANDIDATE',
    paperStatus: 'PAPER_CANDIDATE', liveStatus: 'DISABLED',
  };
}

export function createUsInstrumentRegistry(assets: AlpacaAsset[], entitlementReference: string, retrievedAt = new Date()) {
  if (!entitlementReference) throw new Error('US_DATA_ENTITLEMENT_REFERENCE must identify reviewed provider storage/internal/multi-user terms.');
  const rawResponseHash = `sha256:${createHash('sha256').update(JSON.stringify(assets), 'utf8').digest('hex')}`;
  const registryVersion = `us-assets-${rawResponseHash.slice(7, 23)}`;
  const records: UsInstrument[] = [];
  const exclusions: Array<{ index: number; id?: string; symbol?: string; reason: string }> = [];
  const symbols = new Map<string, string>();
  assets.forEach((asset, index) => {
    try {
      const record = assetToInstrument(asset, registryVersion);
      if (symbols.has(record.symbol)) throw new Error(`US_INSTRUMENT_UNSUPPORTED: duplicate provider symbol ${record.symbol}; both records are quarantined.`);
      const previous = symbols.get(record.symbol);
      if (previous !== undefined) {
        exclusions.push({ index: Number(previous), id: assets[Number(previous)].id, symbol: record.symbol, reason: 'DUPLICATE_PROVIDER_SYMBOL' });
        for (let position = records.length - 1; position >= 0; position -= 1) if (records[position].symbol === record.symbol) records.splice(position, 1);
      }
      symbols.set(record.symbol, String(index));
      records.push(record);
    } catch (error) {
      exclusions.push({ index, id: asset.id, symbol: asset.symbol, reason: error instanceof Error ? error.message : 'INVALID_PROVIDER_ASSET' });
    }
  });
  records.sort((a, b) => a.symbol.localeCompare(b.symbol));
  return {
    schema_version: 'crucible.us-instrument-registry.v1' as const,
    registry_version: registryVersion, provider: 'ALPACA' as const,
    retrieved_at: retrievedAt.toISOString(), entitlement_reference: entitlementReference,
    raw_response_sha256: rawResponseHash, records,
    source_asset_count: assets.length,
    exclusions,
    asset_classification_policy: 'Provider us_equity records only. Unsupported ticker/venue/duplicate records are quarantined with explicit reasons. ETF names are matched conservatively; ambiguous fund/security types require reviewed enrichment, not ticker inference.',
  };
}

export async function persistUsInstrumentRegistry(registry: ReturnType<typeof createUsInstrumentRegistry>, root = process.env.US_INSTRUMENT_REGISTRY_DIR || 'data/us-instruments', rawAssets?: AlpacaAsset[]) {
  const directory = path.resolve(root, registry.registry_version);
  if (existsSync(directory)) throw new Error(`US_REGISTRY_IMMUTABLE: refusing to overwrite ${directory}.`);
  await mkdir(directory, { recursive: true });
  const encoded = `${JSON.stringify(registry, null, 2)}\n`;
  if (!rawAssets || `sha256:${createHash('sha256').update(JSON.stringify(rawAssets), 'utf8').digest('hex')}` !== registry.raw_response_sha256) throw new Error('US_REGISTRY_PROVENANCE_REQUIRED: the exact raw provider asset response is required.');
  await writeFile(path.join(directory, 'assets.json'), `${JSON.stringify(rawAssets, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  await writeFile(path.join(directory, 'index.json'), encoded, { encoding: 'utf8', flag: 'wx' });
  const latest = path.resolve(root, 'latest.json');
  await mkdir(path.dirname(latest), { recursive: true });
  await writeFile(latest, `${JSON.stringify({ schema_version: registry.schema_version, registry_version: registry.registry_version, raw_response_sha256: registry.raw_response_sha256, retrieved_at: registry.retrieved_at }, null, 2)}\n`, 'utf8');
  invalidateUsInstrumentRegistryCache();
  return { directory, registry_version: registry.registry_version, instrument_count: registry.records.length };
}
