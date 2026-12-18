import { loadUsInstrument } from '@/lib/market-data/us-registry-store';
import {
  US_PORTFOLIO_CONTRACT_VERSION,
  UsPortfolioContractCoreSchema,
  parseUsPortfolioContractShape,
  usPortfolioInstrumentIds,
  type UsPortfolioContract,
} from './us-portfolio-contract-core';

// Server-only contract module: adds synced-registry eligibility on top of the
// client-safe core schema. Never import this from a client component —
// us-registry-store reads node:fs at module scope and breaks the client bundle.

export { US_PORTFOLIO_CONTRACT_VERSION, parseUsPortfolioContractShape, usPortfolioInstrumentIds };
export type { UsPortfolioContract };

export const UsPortfolioContractSchema = UsPortfolioContractCoreSchema.superRefine((contract, ctx) => {
  for (const [index, asset] of contract.assets.entries()) {
    const instrument = loadUsInstrument(asset.instrument_id.slice(3));
    if (!instrument || instrument.instrumentId !== asset.instrument_id || instrument.active === false || instrument.tradable === false) {
      ctx.addIssue({ code: 'custom', path: ['assets', index, 'instrument_id'], message: 'Instrument is not an eligible US stock/ETF in the synced registry.' });
    }
  }
});

export function parseUsPortfolioContract(value: unknown): UsPortfolioContract {
  const parsed = UsPortfolioContractSchema.parse(value);
  return {
    ...parsed,
    assets: [...parsed.assets].sort((left, right) => left.instrument_id < right.instrument_id ? -1 : 1),
  };
}
