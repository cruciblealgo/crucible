/**
 * Data access and market-data rights are separate from execution support.
 * A free API tier is not a redistribution, consolidated-tape, or live-trading grant.
 */
export type DataFeed = 'ALPACA_IEX' | 'ALPACA_SIP_HISTORICAL' | 'USER_BROKER';
export type DataEntitlementStatus = 'REVIEW_REQUIRED' | 'INTERNAL_APPROVED' | 'USER_OWNED';
export type DataUsage = 'BACKTEST' | 'PAPER' | 'LIVE';

export interface DataEntitlement {
  feed: DataFeed;
  status: DataEntitlementStatus;
  coverage: 'SINGLE_VENUE_IEX' | 'CONSOLIDATED_US' | 'BROKER_ACCOUNT';
  latestRealTimeRestriction: 'IEX_ONLY' | 'SIP_15_MIN_DELAY' | 'ACCOUNT_ENTITLEMENT';
  redistributionAllowed: false;
  consolidatedTapeClaim: false;
  liveExecutionAllowed: boolean;
}

export const DATA_ENTITLEMENTS: Record<DataFeed, DataEntitlement> = {
  ALPACA_IEX: {
    feed: 'ALPACA_IEX', status: 'REVIEW_REQUIRED', coverage: 'SINGLE_VENUE_IEX',
    latestRealTimeRestriction: 'IEX_ONLY', redistributionAllowed: false,
    consolidatedTapeClaim: false, liveExecutionAllowed: false,
  },
  ALPACA_SIP_HISTORICAL: {
    feed: 'ALPACA_SIP_HISTORICAL', status: 'REVIEW_REQUIRED', coverage: 'CONSOLIDATED_US',
    latestRealTimeRestriction: 'SIP_15_MIN_DELAY', redistributionAllowed: false,
    consolidatedTapeClaim: false, liveExecutionAllowed: false,
  },
  USER_BROKER: {
    feed: 'USER_BROKER', status: 'USER_OWNED', coverage: 'BROKER_ACCOUNT',
    latestRealTimeRestriction: 'ACCOUNT_ENTITLEMENT', redistributionAllowed: false,
    consolidatedTapeClaim: false, liveExecutionAllowed: true,
  },
};

export interface BrokerPaperAccount {
  broker: 'ALPACA';
  accountId: string;
  environment: 'PAPER';
  credentialsPresent: boolean;
  accountVerified: boolean;
  dataEntitlement: 'IEX' | 'SIP';
}

export function brokerPaperDecision(account: BrokerPaperAccount | null) {
  if (!account) return { allowed: false as const, reason: 'Connect your own broker-hosted paper account. Crucible does not provide an internal paper simulator.' };
  if (account.environment !== 'PAPER') return { allowed: false as const, reason: 'The connected account must be explicitly broker-hosted PAPER, not a live-money account.' };
  if (!account.credentialsPresent || !account.accountVerified) return { allowed: false as const, reason: 'The broker paper account and its credentials must be verified before order dispatch.' };
  return { allowed: true as const, reason: `Broker-hosted paper only. Market data coverage: ${account.dataEntitlement}; order and fill records come from the broker. Paper fills are still simulated by the broker.` };
}

export function dataUsageDecision(entitlement: DataEntitlement, usage: DataUsage) {
  if (usage === 'LIVE') {
    if (!entitlement.liveExecutionAllowed) {
      return { allowed: false as const, reason: 'Live execution requires user-owned broker market data entitlement.' };
    }
    return { allowed: true as const, reason: 'Live execution uses the connected user broker account and its market data entitlement.' };
  }
  if (usage === 'PAPER') return { allowed: false as const, reason: 'Paper requires a user-owned broker-hosted paper account, not a platform data entitlement or internal simulator.' };
  if (usage === 'BACKTEST' && entitlement.feed === 'USER_BROKER') return { allowed: false as const, reason: 'User broker data is not silently copied into the shared historical-data store.' };
  if (entitlement.status !== 'INTERNAL_APPROVED') return { allowed: false as const, reason: 'Provider storage, internal research, and multi-user rights require review before internal ingestion.' };
  return { allowed: true as const, reason: 'Internal data entitlement is explicitly approved for this limited usage.' };
}

export const US_DATA_MODEL = {
  backtest: 'Private immutable consolidated-SIP historical snapshots; Basic SIP history excludes the latest 15 minutes. No forming-bar substitution.',
  paper: 'User-connected broker-hosted paper accounts only. No Crucible simulator, generated prices, orders, positions, or fills. Broker paper executions remain simulations.',
  live: 'Disabled. Future execution uses only the connected user broker account, its entitlements, and broker-confirmed events.',
  latency: 'No zero-latency guarantee. Record provider timestamp, receive timestamp, sequence, staleness, and reconnect state.',
} as const;
