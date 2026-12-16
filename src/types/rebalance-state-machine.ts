/**
 * src/types/rebalance-state-machine.ts
 *
 * Production Dual-Market Rebalance State Machine & Regulatory Contracts.
 * Serves as the authoritative type baseline for:
 * 1. India Two-Stage Non-Custodial Engine (SEBI 80/20 Peak Margin & RMS Verification)
 * 2. US Async Execution Machine (Alpaca Paper/Live, GFV/PDT Guards, Sell-First Recovery)
 * 3. Dynamic Fee Calculations (SEC Section 31, FINRA TAF, Indian Statutory Fees)
 * 4. System Kill-Switches & Append-Only Audit Trail
 */

import { z } from 'zod';
import type { BrokerBasketLegInput } from '@/lib/portfolio/broker-basket-contract';

// ============================================================================
// 1. SYSTEM KILL SWITCHES
// ============================================================================

export type KillSwitchScope =
  | 'GLOBAL'
  | 'INDIA'
  | 'US'
  | 'ALPACA'
  | 'SCHWAB'
  | 'TRADIER'
  | 'IBKR'
  | 'PUBLIC'
  | 'ZERODHA'
  | 'DHAN'
  | 'UPSTOX';

export interface SystemKillSwitchRecord {
  scope: KillSwitchScope;
  is_halted: boolean;
  reason: string | null;
  halted_by: string | null;
  halted_at: string | null;
  metadata?: Record<string, unknown>;
  updated_at: string;
}

// ============================================================================
// 2. REGULATORY & STATUTORY FEE SCHEDULES
// ============================================================================

export type MarketJurisdiction = 'INDIA' | 'US';

export interface MarketFeeScheduleRecord {
  id: string;
  market: MarketJurisdiction;
  fee_code: string;
  side: 'BUY' | 'SELL' | 'ALL';
  rate_bps: number;
  rate_per_million: number;
  per_share_usd: number;
  max_fee_usd: number | null;
  description: string | null;
  effective_from: string;
  effective_to: string | null;
}

export interface CalculatedRegulatoryFees {
  market: MarketJurisdiction;
  gross_sell_notional: number;
  gross_buy_notional: number;
  total_fee_deducted: number;
  breakdown: Array<{
    fee_code: string;
    amount: number;
    description: string;
  }>;
}

// ============================================================================
// 3. INDIA TWO-STAGE NON-CUSTODIAL STATE MACHINE
// ============================================================================

export type IndiaRebalanceMode = 'UNIFIED' | 'TWO_STAGE';

export type IndiaTwoStageStatus =
  | 'TRANCHE_1_PENDING'
  | 'TRANCHE_1_SUBMITTED'
  | 'SETTLEMENT_WAIT'
  | 'TRANCHE_2_READY'
  | 'TRANCHE_2_SUBMITTED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'NEEDS_RECOVERY';

export interface IndiaTwoStageRecord {
  id: string;
  user_id: string;
  portfolio_id: string;
  broker: 'ZERODHA' | 'DHAN' | 'UPSTOX' | 'ANGELONE' | 'FYERS' | 'KOTAK_NEO' | 'SHOONYA' | 'ICICI_DIRECT' | 'GROWW';
  mode: IndiaRebalanceMode;
  status: IndiaTwoStageStatus;
  tranche1_plan: {
    transaction_type: 'SELL' | 'BUY' | 'MIXED';
    legs: BrokerBasketLegInput[];
    totalValue: number;
  };
  tranche1_hash: string;
  tranche1_handoff_id?: string;
  tranche2_plan?: {
    transaction_type: 'BUY';
    legs: BrokerBasketLegInput[];
    totalValue: number;
  } | null;
  tranche2_hash?: string | null;
  tranche2_handoff_id?: string | null;
  available_cash: number;
  gross_sell_value: number;
  gross_buy_value: number;
  projected_credit: number;
  settlement_wait_minutes: number;
  settlement_release_at?: string | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface Tranche1VerificationRequest {
  rebalance_id: string;
  broker: string;
  confirmation_method: 'READ_ONLY_BROKER_SYNC' | 'USER_TPIN_CONFIRMED';
  evidence?: {
    executed_order_ids?: string[];
    verified_demat_reduction?: Record<string, number>;
    updated_rms_margin?: number;
  };
}

export interface Tranche1VerificationResult {
  verified: boolean;
  status: IndiaTwoStageStatus;
  settlement_release_at?: string;
  message: string;
}

// ============================================================================
// 4. US ASYNC REBALANCE STATE MACHINE (PAPER & LIVE)
// ============================================================================

export type UsRebalanceStatus =
  | 'AWAITING_APPROVAL'
  | 'APPROVED'
  | 'RESERVING'
  | 'SELL_IN_FLIGHT'
  | 'BUY_READY'
  | 'BUY_IN_FLIGHT'
  | 'COMPLETED'
  | 'NEEDS_RECOVERY'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED';

export type UsAccountType = 'CASH' | 'MARGIN';

export interface UsRebalanceRunRecord {
  id: string;
  user_id: string;
  broker_account_id: string;
  environment: 'PAPER' | 'LIVE';
  plan_id: string;
  plan_hash: string;
  portfolio_contract_hash: string;
  strategy_id: string;
  strategy_revision: number;
  strategy_ir_hash: string;
  account_type: UsAccountType;
  status: UsRebalanceStatus;
  state_version: number;
  approval_expires_at: string;
  approved_at: string | null;
  stage1_sells_dispatched_at?: string | null;
  stage1_sells_filled_at?: string | null;
  stage2_buys_dispatched_at?: string | null;
  stage2_buys_filled_at?: string | null;
  realized_cash_proceeds_usd?: number;
  regulatory_fees_deducted_usd?: number;
  plan: Record<string, unknown>;
  reconciliation_evidence?: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface CashAccountGfvRiskCheck {
  account_type: UsAccountType;
  has_unsettled_proceeds: boolean;
  unsettled_proceeds_usd: number;
  earliest_settlement_date: string | null;
  can_proceed_without_gfv: boolean;
  warning?: string;
}

export interface UsPartialFillRecoveryContext {
  run_id: string;
  stage: 'STAGE_1_SELL' | 'STAGE_2_BUY';
  total_legs: number;
  filled_legs: number;
  partial_legs: number;
  cancelled_legs: number;
  unfilled_orders: Array<{
    client_order_id: string;
    symbol: string;
    side: 'buy' | 'sell';
    requested_qty: number;
    filled_qty: number;
  }>;
  available_free_cash_usd: number;
  recommended_action: 'REQUOTE_STAGE_2' | 'CANCEL_REMAINDER' | 'MANUAL_INTERVENTION_REQUIRED';
}

// ============================================================================
// 5. IMMUTABLE AUDIT TRAIL CONTRACT
// ============================================================================

export type RebalanceAuditEventType =
  | 'PROPOSAL_GENERATED'
  | 'TRANCHE_1_DISPATCHED'
  | 'TRANCHE_1_VERIFIED'
  | 'SETTLEMENT_WAIT_STARTED'
  | 'TRANCHE_2_READY'
  | 'TRANCHE_2_DISPATCHED'
  | 'STAGE_1_SELL_SUBMITTED'
  | 'STAGE_1_SELL_FILLED'
  | 'STAGE_2_BUY_SUBMITTED'
  | 'STAGE_2_BUY_FILLED'
  | 'REBALANCE_COMPLETED'
  | 'REBALANCE_NOTIFICATION_FAILED'
  | 'NEEDS_RECOVERY'
  | 'PARTIAL_FILL_DETECTED'
  | 'REBALANCE_EXPIRED'
  | 'REBALANCE_CANCELLED'
  | 'CIRCUIT_BREAKER_TRIGGERED';

export interface RebalanceAuditEventInput {
  run_id: string;
  user_id: string;
  market: MarketJurisdiction;
  event_type: RebalanceAuditEventType;
  payload: Record<string, unknown>;
  payload_sha256: string;
}

export interface MarketSessionGuard {
  market: MarketJurisdiction;
  is_regular_trading_hours: boolean;
  is_opening_auction_window: boolean; // First 5 mins (09:15-09:20 IST / 09:30-09:35 EST)
  is_closing_auction_window: boolean; // Last 5 mins
  is_execution_allowed: boolean;
  rejection_reason?: string;
}
