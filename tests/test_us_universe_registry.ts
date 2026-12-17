import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { assetToInstrument, createUsInstrumentRegistry, persistUsInstrumentRegistry } from '../src/lib/market-data/us-registry';
import { invalidateUsInstrumentRegistryCache, searchSyncedUsInstruments, loadUsInstrument, loadUsInstrumentEligibility } from '../src/lib/market-data/us-registry-store';
import { usAdapterRegistration } from '../src/lib/execution/us-adapter-registry';

const assets = [
  { id: crypto.randomUUID(), class: 'us_equity', exchange: 'NASDAQ', symbol: 'NVDA', name: 'NVIDIA Corporation', status: 'active', tradable: true, fractionable: true, shortable: true, attributes: [] },
  { id: crypto.randomUUID(), class: 'us_equity', exchange: 'NYSE', symbol: 'XOM', name: 'Exxon Mobil Corporation', status: 'active', tradable: true, fractionable: true, shortable: true, attributes: [] },
  { id: crypto.randomUUID(), class: 'us_equity', exchange: 'NYSEAMERICAN', symbol: 'ABC', name: 'Example ETF Exchange Traded Fund', status: 'active', tradable: true, fractionable: false, shortable: false, attributes: [] },
  { id: crypto.randomUUID(), class: 'us_equity', exchange: 'NYSE', symbol: 'OLD', name: 'Delisted Example Corp', status: 'inactive', tradable: false, fractionable: false, shortable: false, attributes: [] },
] as const;
const rawAssets = [...assets.map(item => ({ ...item, attributes: [...item.attributes] })),
  { id: 'provider-non-uuid', class: 'us_equity' as const, exchange: 'NYSE', symbol: 'OLD/U', name: 'Unsupported share class', status: 'inactive' as const, tradable: false, fractionable: false, shortable: false, attributes: [] },
  { id: 'provider-non-uuid-2', class: 'us_equity' as const, exchange: 'OTC', symbol: 'OTCX', name: '', status: 'inactive' as const, tradable: false, fractionable: false, shortable: false, attributes: [] },
];
const registry = createUsInstrumentRegistry(rawAssets, 'offline-terms', new Date('2026-11-20T00:00:00Z'));
assert.equal(registry.records.length, 4);
assert.equal(registry.source_asset_count, 6);
assert.equal(registry.exclusions.length, 2);
assert.equal(loadUsInstrument('OLD/U'), null);
assert.equal(registry.records.find(item => item.symbol === 'NVDA')?.listingVenue, 'NASDAQ');
assert.equal(registry.records.find(item => item.symbol === 'ABC')?.listingVenue, 'NYSE_AMERICAN');
assert.equal(registry.records.find(item => item.symbol === 'ABC')?.securityType, 'ETF');
assert.equal(registry.records.find(item => item.symbol === 'OLD')?.liveStatus, 'DISABLED');
assert.equal(usAdapterRegistration('NVDA')?.implementation, 'CONTROLLED_EMA_SINGLE_ASSET');
assert.equal(loadUsInstrumentEligibility('OLD', registry.records.find(item => item.symbol === 'OLD')).eligible, false);
void (async () => {
const root = mkdtempSync(path.join(tmpdir(), 'crucible-us-registry-'));
process.env.US_INSTRUMENT_REGISTRY_DIR = root;
try {
  const result = await persistUsInstrumentRegistry(registry, root, rawAssets);
  assert.equal(result.instrument_count, 4);
  invalidateUsInstrumentRegistryCache();
  assert.equal(loadUsInstrument('NVDA')?.providerAssetId, assets[0].id);
  assert.equal(searchSyncedUsInstruments('NVIDIA').length, 1);
  assert.equal(searchSyncedUsInstruments('XOM')[0].listingVenue, 'NYSE');
  assert.equal(loadUsInstrument('TSLA'), null);
  const latest = JSON.parse(readFileSync(path.join(root, 'latest.json'), 'utf8'));
  assert.equal(latest.registry_version, registry.registry_version);
  await assert.rejects(() => persistUsInstrumentRegistry(registry, root, rawAssets), /IMMUTABLE/);
  assert.throws(() => assetToInstrument({ ...assets[0], exchange: 'OTC' }, registry.registry_version), /unmapped/);
  console.log('PASS: provider-backed US universe, search, eligibility, immutable registry, and generic adapter contract.');
} finally {
  delete process.env.US_INSTRUMENT_REGISTRY_DIR;
  invalidateUsInstrumentRegistryCache();
  rmSync(root, { recursive: true, force: true });
}
})().catch(error => { console.error(error); process.exitCode = 1; });
