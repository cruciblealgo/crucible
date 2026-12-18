import type { BrokerCapability, UniverseBrokerId } from './contracts';

export const INDIA_BROKER_CAPABILITIES: Record<UniverseBrokerId, BrokerCapability> = {
  ZERODHA: {
    broker: 'ZERODHA', connection: 'RESEARCH', read_evidence: 'RESEARCH', hosted_basket: 'RESEARCH', direct_execution: 'UNVERIFIED', reconciliation: 'UNVERIFIED',
    official_contract_reference: 'https://kite.trade/docs/connect/v3/basket', approval_reference: null,
    user_directed_confirmation_required: true, no_atomic_basket_claim: true,
  },
  UPSTOX: {
    broker: 'UPSTOX', connection: 'RESEARCH', read_evidence: 'RESEARCH', hosted_basket: 'UNVERIFIED', direct_execution: 'UNVERIFIED', reconciliation: 'RESEARCH',
    official_contract_reference: 'https://upstox.com/developer/api-documentation/analytics-token', approval_reference: null,
    user_directed_confirmation_required: true, no_atomic_basket_claim: true,
  },
  FYERS: {
    broker: 'FYERS', connection: 'UNVERIFIED', read_evidence: 'UNVERIFIED', hosted_basket: 'UNVERIFIED', direct_execution: 'UNVERIFIED', reconciliation: 'UNVERIFIED',
    official_contract_reference: 'https://api-connect-docs.fyers.in/docs/order', approval_reference: null,
    user_directed_confirmation_required: true, no_atomic_basket_claim: true,
  },
  DHAN: {
    broker: 'DHAN', connection: 'UNVERIFIED', read_evidence: 'UNVERIFIED', hosted_basket: 'UNVERIFIED', direct_execution: 'UNVERIFIED', reconciliation: 'UNVERIFIED',
    official_contract_reference: 'https://dhanhq.co/docs/v2/orders', approval_reference: null,
    user_directed_confirmation_required: true, no_atomic_basket_claim: true,
  },
  ANGELONE: {
    broker: 'ANGELONE', connection: 'UNVERIFIED', read_evidence: 'UNVERIFIED', hosted_basket: 'UNVERIFIED', direct_execution: 'UNVERIFIED', reconciliation: 'UNVERIFIED',
    official_contract_reference: 'https://smartapi.angelone.in/docs', approval_reference: null,
    user_directed_confirmation_required: true, no_atomic_basket_claim: true,
  },
  KOTAK_NEO: {
    broker: 'KOTAK_NEO', connection: 'UNVERIFIED', read_evidence: 'UNVERIFIED', hosted_basket: 'UNVERIFIED', direct_execution: 'UNVERIFIED', reconciliation: 'UNVERIFIED',
    official_contract_reference: 'https://www.kotakneo.com/platform/kotak-neo-trade-api/', approval_reference: null,
    user_directed_confirmation_required: true, no_atomic_basket_claim: true,
  },
  SHOONYA: {
    broker: 'SHOONYA', connection: 'UNVERIFIED', read_evidence: 'UNVERIFIED', hosted_basket: 'UNVERIFIED', direct_execution: 'UNVERIFIED', reconciliation: 'UNVERIFIED',
    official_contract_reference: 'https://shoonya.com/api-documentation', approval_reference: null,
    user_directed_confirmation_required: true, no_atomic_basket_claim: true,
  },
  ICICI_DIRECT: {
    broker: 'ICICI_DIRECT', connection: 'UNVERIFIED', read_evidence: 'UNVERIFIED', hosted_basket: 'UNVERIFIED', direct_execution: 'UNVERIFIED', reconciliation: 'UNVERIFIED',
    official_contract_reference: 'https://api.icicidirect.com/breezeapi/documents/index.html', approval_reference: null,
    user_directed_confirmation_required: true, no_atomic_basket_claim: true,
  },
  GROWW: {
    broker: 'GROWW', connection: 'UNVERIFIED', read_evidence: 'UNVERIFIED', hosted_basket: 'UNVERIFIED', direct_execution: 'UNVERIFIED', reconciliation: 'UNVERIFIED',
    official_contract_reference: 'https://groww.in/trade-api/docs/curl', approval_reference: null,
    user_directed_confirmation_required: true, no_atomic_basket_claim: true,
  },
};

export interface BrokerEvidenceAdapter<Account, Snapshot> {
  readonly broker: UniverseBrokerId;
  readEvidence(account: Account): Promise<Snapshot>;
}

export interface BrokerHostedHandoffAdapter<Proposal, Handoff> {
  readonly broker: UniverseBrokerId;
  createHandoff(proposal: Proposal): Promise<Handoff>;
}

export interface BrokerReconciliationAdapter<Account, Evidence> {
  readonly broker: UniverseBrokerId;
  reconcile(account: Account): Promise<Evidence>;
}

/** No direct execution interface is exposed until a broker earns that capability. */
export function isDirectExecutionAdapter(_adapter: unknown): never {
  throw new Error('DIRECT_EXECUTION_NOT_ENABLED: build an approved direct-execution adapter only after its broker capability and evidence exist.');
}
