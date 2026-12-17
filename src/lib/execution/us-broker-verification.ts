/**
 * src/lib/execution/us-broker-verification.ts
 *
 * Broker-neutral verification of a user's own connected US broker account.
 *
 * Every supported broker must prove, with live broker evidence, that the
 * account exists, is usable, and matches the account identity stored on the
 * rebalance batch before any order is dispatched.
 */

import {
  requireVerifiedAlpacaLive,
  requireVerifiedAlpacaPaper,
  requireVerifiedTradierLive,
  requireVerifiedTradierPaper,
  type VerifiedBrokerLive,
  type VerifiedBrokerPaper,
} from './broker-paper';
import {
  getSchwabExecutionCredentials,
  schwabExecutionAdapter,
} from './adapters/schwab-adapter';
import { ibkrExecutionAdapter } from './adapters/ibkr-adapter';
import { publicExecutionAdapter } from './adapters/public-adapter';
import { getUsExecutionCredentials } from '@/lib/us-execution-client';
import type { UsBrokerCredentials, UsExecutableBrokerId } from './us-broker-adapter';

export type UsExecutionEnvironment = 'PAPER' | 'LIVE';

export interface VerifiedUsBroker {
  broker: UsExecutableBrokerId;
  accountId: string;
  accountNumber: string;
  environment: UsExecutionEnvironment;
  dataEntitlement: 'IEX' | 'SIP';
  credentials: UsBrokerCredentials;
}

export class UsBrokerVerificationError extends Error {
  readonly code: string;
  constructor(code: string, message: string, readonly status = 403) {
    super(message);
    this.code = code;
    this.name = 'UsBrokerVerificationError';
  }
}

/**
 * Verifies the user's own broker account for the requested execution mode.
 *
 * PAPER is only available for brokers that host their own paper environment.
 * Charles Schwab has no broker-hosted paper environment, so a PAPER request
 * fails closed instead of silently routing to live capital.
 */
export async function requireVerifiedUsBroker(
  userId: string,
  broker: UsExecutableBrokerId | string,
  mode: UsExecutionEnvironment,
): Promise<VerifiedUsBroker> {
  const brokerCode = String(broker || '').trim().toUpperCase();

  if (brokerCode === 'ALPACA') {
    const verified: VerifiedBrokerPaper | VerifiedBrokerLive = mode === 'LIVE'
      ? await requireVerifiedAlpacaLive(userId)
      : await requireVerifiedAlpacaPaper(userId);
    return {
      broker: 'ALPACA',
      accountId: verified.accountId,
      accountNumber: verified.accountNumber,
      environment: verified.environment,
      dataEntitlement: verified.dataEntitlement,
      credentials: verified.credentials,
    };
  }

  if (brokerCode === 'TRADIER') {
    const verified: VerifiedBrokerPaper | VerifiedBrokerLive = mode === 'LIVE'
      ? await requireVerifiedTradierLive(userId)
      : await requireVerifiedTradierPaper(userId);
    return {
      broker: 'TRADIER',
      accountId: verified.accountId,
      accountNumber: verified.accountNumber,
      environment: verified.environment,
      dataEntitlement: verified.dataEntitlement,
      credentials: verified.credentials,
    };
  }

  if (brokerCode === 'SCHWAB') {
    if (mode !== 'LIVE') {
      throw new UsBrokerVerificationError(
        'BROKER_PAPER_REQUIRED',
        'Charles Schwab does not offer a broker-hosted paper environment. US strategy paper requires a broker-hosted PAPER account; live-money dispatch is disabled for Schwab PAPER requests.',
      );
    }
    return verifySchwabLive(userId);
  }

  if (brokerCode === 'IBKR') {
    return verifyIbkr(userId, mode);
  }

  if (brokerCode === 'PUBLIC') {
    return verifyPublicLive(userId, mode);
  }

  throw new UsBrokerVerificationError(
    'US_BROKER_UNSUPPORTED',
    `Unsupported US broker: ${brokerCode}. No broker order was dispatched.`,
    422,
  );
}

/** Verifies the connected Schwab account against live broker evidence. */
export async function verifySchwabLive(userId: string): Promise<VerifiedUsBroker> {
  // `getSchwabExecutionCredentials` refreshes the 30-minute access token when
  // it is expired or within two minutes of expiry, persisting the rotated
  // refresh token back into the encrypted credential vault.
  const credentials = await getSchwabExecutionCredentials(userId);

  const accountHash = String(credentials.accountHash || credentials.account?.broker_metadata?.account_hash || '');
  if (!accountHash) {
    throw new UsBrokerVerificationError(
      'BROKER_CREDENTIALS_INCOMPLETE',
      'The connected Schwab account has no encrypted account hash. Reconnect your account.',
    );
  }

  let accountState;
  try {
    accountState = await schwabExecutionAdapter.getAccountState(credentials);
  } catch (error: any) {
    throw new UsBrokerVerificationError(
      'BROKER_ACCOUNT_NOT_VERIFIED',
      `The Schwab account could not be verified. ${error?.message || 'No broker order was dispatched.'}`,
    );
  }

  if (accountState.tradingBlocked) {
    throw new UsBrokerVerificationError(
      'BROKER_TRADING_BLOCKED',
      'Schwab reports that trading is blocked on this account. No order was dispatched.',
    );
  }
  if (!Number.isFinite(accountState.equity) || accountState.equity <= 0) {
    throw new UsBrokerVerificationError(
      'BROKER_EVIDENCE_INVALID',
      'Schwab did not report a positive account equity. No order was dispatched.',
      502,
    );
  }

  return {
    broker: 'SCHWAB',
    accountId: accountHash,
    accountNumber: String(credentials.account?.broker_metadata?.account_number || ''),
    environment: 'LIVE',
    dataEntitlement: 'SIP',
    credentials,
  };
}

/** Verifies the connected IBKR account against live/paper broker evidence. */
export async function verifyIbkr(
  userId: string,
  mode: UsExecutionEnvironment,
): Promise<VerifiedUsBroker> {
  const credentials = await getUsExecutionCredentials(userId, 'IBKR');
  if (mode === 'PAPER' && !credentials.isPaper) {
    throw new UsBrokerVerificationError(
      'BROKER_PAPER_REQUIRED',
      'The connected IBKR account is LIVE. US strategy paper requires an IBKR Paper (DU) account; live-money dispatch is disabled.',
    );
  }
  if (mode === 'LIVE' && credentials.isPaper) {
    throw new UsBrokerVerificationError(
      'BROKER_LIVE_REQUIRED',
      'The connected IBKR account is PAPER. Live deployment requires a verified IBKR LIVE account.',
    );
  }

  const accountId = String(credentials.account?.broker_metadata?.account_id || credentials.account?.account_id || '').trim();
  if (!accountId) {
    throw new UsBrokerVerificationError(
      'BROKER_CREDENTIALS_INCOMPLETE',
      'The connected IBKR account has no account ID. Reconnect your account.',
    );
  }

  let accountState;
  try {
    accountState = await ibkrExecutionAdapter.getAccountState({
      ...credentials,
      accountId,
    } as any);
  } catch (error: any) {
    throw new UsBrokerVerificationError(
      'BROKER_ACCOUNT_NOT_VERIFIED',
      `The IBKR account could not be verified. ${error?.message || 'No broker order was dispatched.'}`,
    );
  }

  if (accountState.tradingBlocked) {
    throw new UsBrokerVerificationError(
      'BROKER_TRADING_BLOCKED',
      'IBKR reports that trading is blocked on this account. No order was dispatched.',
    );
  }
  if (!Number.isFinite(accountState.equity) || accountState.equity <= 0) {
    throw new UsBrokerVerificationError(
      'BROKER_EVIDENCE_INVALID',
      'IBKR did not report a positive account equity. No order was dispatched.',
      502,
    );
  }

  return {
    broker: 'IBKR',
    accountId,
    accountNumber: accountId,
    environment: mode,
    dataEntitlement: 'SIP',
    credentials: {
      ...credentials,
      accountId,
    } as UsBrokerCredentials,
  };
}

/** Verifies the connected Public.com account against live broker evidence. */
export async function verifyPublicLive(
  userId: string,
  mode: UsExecutionEnvironment = 'LIVE',
): Promise<VerifiedUsBroker> {
  const credentials = await getUsExecutionCredentials(userId, 'PUBLIC');
  if (mode !== 'LIVE') {
    throw new UsBrokerVerificationError(
      'BROKER_PAPER_REQUIRED',
      'Public.com does not host a separate paper sandbox. Use Crucible internal paper mode for paper testing.',
    );
  }

  const accountId = await publicExecutionAdapter.resolveAccountId(credentials);
  const accountState = await publicExecutionAdapter.getAccountState({
    ...credentials,
    accountId,
  });

  if (accountState.tradingBlocked) {
    throw new UsBrokerVerificationError(
      'BROKER_TRADING_BLOCKED',
      'Public.com reports that trading is blocked on this account. No order was dispatched.',
    );
  }
  if (!Number.isFinite(accountState.equity) || accountState.equity <= 0) {
    throw new UsBrokerVerificationError(
      'BROKER_EVIDENCE_INVALID',
      'Public.com did not report a positive account equity. No order was dispatched.',
      502,
    );
  }

  return {
    broker: 'PUBLIC',
    accountId,
    accountNumber: accountId,
    environment: 'LIVE',
    dataEntitlement: 'SIP',
    credentials: {
      ...credentials,
      accountId,
    } as UsBrokerCredentials,
  };
}
