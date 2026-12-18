export interface IndiaResearchReleaseOption {
  dataset_id: string;
  release_hash: string;
  provider: string;
  created_at: string;
  period_start: string;
  period_end: string;
  listings: number;
  listing_records: Array<{ listing_id: string; exchange: 'NSE' | 'BSE'; tradingsymbol: string }>;
}

export async function fetchIndiaResearchReleases(): Promise<IndiaResearchReleaseOption[]> {
  const response = await fetch('/api/india/portfolio/research-releases', { cache: 'no-store' });
  const result = await response.json();
  if (!response.ok || !result.success) throw new Error(result.error || 'Verified India research releases could not be loaded.');
  return result.releases || [];
}

export async function deployIndiaPortfolioProposal(options: {
  proposal: any;
  listings: any[];
  confirmed: boolean;
  run_id?: string;
}) {
  if (!options.confirmed) throw new Error('Review every instrument, side, quantity and LIMIT price before deployment.');
  const items = options.proposal.legs.filter((leg: any) => leg.side && leg.blocked_reason_codes.length === 0).map((leg: any) => {
    const listing = options.listings.find((candidate: any) => candidate.listing_id === leg.listing_id);
    if (!listing) throw new Error(`Canonical listing is unavailable for ${leg.tradingsymbol}.`);
    return {
      symbol: listing.tradingsymbol,
      exchange: listing.exchange,
      transaction_type: leg.side,
      quantity: leg.quantity,
      order_type: 'LIMIT',
      price: Number(leg.limit_price),
      product: 'CNC',
    };
  });
  if (items.length === 0) throw new Error('The latest proposal has no executable rebalance legs.');
  const payload: any = { items };
  if (options.run_id) payload.run_id = options.run_id;
  const response = await fetch('/api/portfolio/baskets/handoff', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok || !result.success) throw new Error(result.error || 'The Kite handoff could not be created.');
  return result;
}

export async function dispatchBrokerBatchExecution(options: {
  run_id: string;
  broker: 'DHAN' | 'UPSTOX';
}) {
  if (!options.run_id) throw new Error('A valid backtest run_id is required.');
  if (!['DHAN', 'UPSTOX'].includes(options.broker)) throw new Error('Unsupported broker for direct execution.');

  const response = await fetch('/api/portfolio/baskets/dispatch', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
  });
  const result = await response.json();
  if (!response.ok || !result.success) throw new Error(result.error || `${options.broker} batch dispatch failed.`);
  return result;
}

export async function runIndiaPortfolioResearch(options: {
  strategy: unknown;
  release: IndiaResearchReleaseOption;
  period: { start_date: string; end_date: string; warmup_date: string };
  initialCapital: string;
  existingRevision?: { strategy_id: string; revision: number };
  parentRevision?: number | null;
}) {
  const payload = {
    data_release: { dataset_id: options.release.dataset_id, release_hash: options.release.release_hash },
    period: options.period,
  };
  const saved = await fetch('/api/india/portfolio/revisions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, strategy_ir: options.strategy, strategy_id: options.existingRevision?.strategy_id, parent_revision: options.parentRevision ?? null }),
  });
  const revision = await saved.json();
  if (!saved.ok || !revision.success) throw new Error(revision.error || 'The portfolio revision could not be saved.');
  const response = await fetch('/api/india/portfolio/backtest', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload, strategy_ir: revision.portfolio_ir,
      strategy_id: revision.revision.strategy_id, strategy_revision: revision.revision.revision,
      initial_capital: options.initialCapital,
    }),
  });
  const result = await response.json();
  if (!response.ok || !result.success) throw new Error(result.error || 'The portfolio backtest could not run.');
  return { ...result, revision: revision.revision, portfolio_ir: revision.portfolio_ir };
}
