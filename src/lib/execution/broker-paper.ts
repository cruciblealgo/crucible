import { alpacaRequest, getUsExecutionCredentials, tradierRequest, type UsExecutionCredentials } from '@/lib/us-execution-client';
import { loadUsInstrument } from '@/lib/market-data/us-registry-store';
import { TradierExecutionAdapter } from './adapters/tradier-adapter';

export type UsExecutionBrokerCode = 'ALPACA' | 'TRADIER';

export interface VerifiedBrokerPaper {
  broker: UsExecutionBrokerCode;
  accountId: string;
  accountNumber: string;
  environment: 'PAPER';
  dataEntitlement: 'IEX' | 'SIP';
  credentials: UsExecutionCredentials;
}

export class BrokerPaperRequiredError extends Error {
  readonly code = 'BROKER_PAPER_REQUIRED';
  constructor(message = 'Connect and verify your own broker-hosted Alpaca PAPER account. Crucible does not provide an internal paper simulator.') {
    super(message);
  }
}

/** No platform account, internal simulator, generated order, or live-account fallback. */
export async function requireVerifiedAlpacaPaper(userId: string): Promise<VerifiedBrokerPaper> {
  let credentials: UsExecutionCredentials;
  try {
    credentials = await getUsExecutionCredentials(userId);
  } catch {
    throw new BrokerPaperRequiredError();
  }
  if (!credentials.isPaper) throw new BrokerPaperRequiredError('The connected Alpaca account is LIVE. US strategy paper requires an explicitly separate PAPER account; live-money dispatch is disabled.');
  let account: Record<string, any>;
  try {
    account = await alpacaRequest<Record<string, any>>(credentials, '/v2/account');
  } catch {
    throw new BrokerPaperRequiredError('The Alpaca PAPER account could not be verified. Reconnect valid paper-account credentials.');
  }
  const accountId = String(account.id || '');
  const accountNumber = String(account.account_number || '');
  if (!accountId || !accountNumber || account.status !== 'ACTIVE') throw new BrokerPaperRequiredError('Alpaca did not confirm an active PAPER account. No order was dispatched.');
  if (account.trading_blocked === true) throw new BrokerPaperRequiredError('Alpaca reports that trading is blocked on this PAPER account. No order was dispatched.');
  return {
    broker: 'ALPACA',
    accountId,
    accountNumber,
    environment: 'PAPER',
    dataEntitlement: credentials.account.broker_metadata?.data_entitlement === 'SIP' ? 'SIP' : 'IEX',
    credentials,
  };
}

export interface VerifiedBrokerLive {
  broker: UsExecutionBrokerCode;
  accountId: string;
  accountNumber: string;
  environment: 'LIVE';
  dataEntitlement: 'IEX' | 'SIP';
  credentials: UsExecutionCredentials;
}

export async function requireVerifiedAlpacaLive(userId: string): Promise<VerifiedBrokerLive> {
  let credentials: UsExecutionCredentials;
  try {
    credentials = await getUsExecutionCredentials(userId);
  } catch {
    throw new BrokerPaperRequiredError('Connect and verify your own Alpaca LIVE account before deploying live capital.');
  }
  if (credentials.isPaper) {
    throw new BrokerPaperRequiredError('The connected Alpaca account is PAPER. Live deployment requires a verified Alpaca LIVE account.');
  }
  let account: Record<string, any>;
  try {
    account = await alpacaRequest<Record<string, any>>(credentials, '/v2/account');
  } catch {
    throw new BrokerPaperRequiredError('The Alpaca LIVE account could not be verified. Reconnect valid live-account credentials.');
  }
  const accountId = String(account.id || '');
  const accountNumber = String(account.account_number || '');
  if (!accountId || !accountNumber || account.status !== 'ACTIVE') {
    throw new BrokerPaperRequiredError('Alpaca did not confirm an active LIVE account. No order was dispatched.');
  }
  if (account.trading_blocked === true) {
    throw new BrokerPaperRequiredError('Alpaca reports that trading is blocked on this LIVE account. No order was dispatched.');
  }
  return {
    broker: 'ALPACA',
    accountId,
    accountNumber,
    environment: 'LIVE',
    dataEntitlement: credentials.account.broker_metadata?.data_entitlement === 'SIP' ? 'SIP' : 'IEX',
    credentials,
  };
}

/**
 * Verifies a connected Tradier account.
 *
 * Tradier exposes one REST environment per token: the sandbox host for paper
 * trading and the production host for live trading. The connected token must
 * therefore match the requested environment exactly, and the account is only
 * accepted when Tradier confirms the profile.
 */
async function requireVerifiedTradier(
  userId: string,
  environment: 'PAPER' | 'LIVE',
): Promise<VerifiedBrokerPaper | VerifiedBrokerLive> {
  let credentials: UsExecutionCredentials;
  try {
    credentials = await getUsExecutionCredentials(userId, 'TRADIER');
  } catch {
    throw new BrokerPaperRequiredError(
      `Connect and verify your own Tradier ${environment} account before enabling US execution.`,
    );
  }
  if (credentials.isPaper !== (environment === 'PAPER')) {
    throw new BrokerPaperRequiredError(
      `The connected Tradier account is ${credentials.isPaper ? 'PAPER' : 'LIVE'}. This execution requires a verified Tradier ${environment} account.`,
    );
  }

  let accountNumber = '';
  let profileStatus = '';
  try {
    const profile = await new TradierExecutionAdapter().getProfile(credentials);
    accountNumber = String(profile?.account_number || '').trim();
    profileStatus = String(profile?.status || '').trim().toLowerCase();
  } catch {
    throw new BrokerPaperRequiredError(
      `The Tradier ${environment} account could not be verified. Reconnect valid ${environment === 'PAPER' ? 'sandbox' : 'live'} credentials.`,
    );
  }
  if (!accountNumber) {
    throw new BrokerPaperRequiredError(
      `Tradier did not confirm an account number for the connected ${environment} profile. No order was dispatched.`,
    );
  }
  if (profileStatus && !['active', 'approved', 'enabled'].includes(profileStatus)) {
    throw new BrokerPaperRequiredError(
      `Tradier reports that the connected ${environment} account is ${profileStatus}. No order was dispatched.`,
    );
  }

  const verified = {
    broker: 'TRADIER' as const,
    accountId: accountNumber,
    accountNumber,
    environment,
    dataEntitlement: credentials.account.broker_metadata?.data_entitlement === 'SIP' ? 'SIP' : 'IEX',
    credentials,
  };

  return environment === 'PAPER'
    ? (verified as VerifiedBrokerPaper)
    : (verified as VerifiedBrokerLive);
}

export async function requireVerifiedTradierPaper(userId: string): Promise<VerifiedBrokerPaper> {
  return (await requireVerifiedTradier(userId, 'PAPER')) as VerifiedBrokerPaper;
}

export async function requireVerifiedTradierLive(userId: string): Promise<VerifiedBrokerLive> {
  return (await requireVerifiedTradier(userId, 'LIVE')) as VerifiedBrokerLive;
}

/**
 * Broker-aware verification gate used by the shared US execution paths.
 *
 * The broker is explicit so a Tradier account can never be executed through
 * an Alpaca code path, and vice versa.
 */
export async function requireVerifiedUsBrokerPaper(
  userId: string,
  broker: UsExecutionBrokerCode = 'ALPACA',
): Promise<VerifiedBrokerPaper> {
  if (String(broker).toUpperCase() === 'TRADIER') return requireVerifiedTradierPaper(userId);
  return requireVerifiedAlpacaPaper(userId);
}

export async function requireVerifiedUsBrokerLive(
  userId: string,
  broker: UsExecutionBrokerCode = 'ALPACA',
): Promise<VerifiedBrokerLive> {
  if (String(broker).toUpperCase() === 'TRADIER') return requireVerifiedTradierLive(userId);
  return requireVerifiedAlpacaLive(userId);
}

/** Broker asset status is an order-time gate, not historical certification. */
export async function requireTradableBrokerAsset(
  broker: VerifiedBrokerPaper | VerifiedBrokerLive,
  symbol: string,
) {
  const instrument = loadUsInstrument(symbol);
  if (!instrument) throw new BrokerPaperRequiredError('This instrument is not a reviewed US execution candidate.');

  if (broker.broker === 'TRADIER') {
    let listing: Record<string, any>;
    try {
      listing = await tradierRequest<Record<string, any>>(
        broker.credentials,
        `/v1/markets/${encodeURIComponent(instrument.providerSymbol)}`,
      );
    } catch {
      throw new BrokerPaperRequiredError(
        `${instrument.symbol} could not be verified as a Tradier ${broker.environment} asset. No order was dispatched.`,
      );
    }
    const listingType = String(listing?.type || '').trim().toLowerCase();
    if (!['equity', 'etf'].includes(listingType)) {
      throw new BrokerPaperRequiredError(
        `${instrument.symbol} is not a Tradier equity or ETF listing. No order was dispatched.`,
      );
    }
    return { instrument, asset: listing };
  }

  let asset: Record<string, any>;
  try {
    asset = await alpacaRequest<Record<string, any>>(broker.credentials, `/v2/assets/${encodeURIComponent(instrument.providerSymbol)}`);
  } catch {
    throw new BrokerPaperRequiredError(`${instrument.symbol} could not be verified as an Alpaca ${broker.environment} asset. No order was dispatched.`);
  }
  if (String(asset.symbol || '').toUpperCase() !== instrument.symbol || asset.status !== 'active' || asset.tradable !== true || asset.asset_class !== 'us_equity' || asset.exchange !== instrument.listingVenue) throw new BrokerPaperRequiredError(`${instrument.symbol} does not satisfy its reviewed Alpaca listing/tradability contract. No order was dispatched.`);
  return { instrument, asset };
}

export async function requireTradablePaperAsset(paper: VerifiedBrokerPaper, symbol: string) {
  return requireTradableBrokerAsset(paper, symbol);
}
