/**
 * src/lib/portfolio/two-stage-rebalance.ts
 *
 * SEBI Peak Margin & T+1 Settlement Compliant Two-Stage Rebalance Engine.
 *
 * Background & Mechanics:
 * Under SEBI regulations (Peak Margin & Early Pay-In / CDSL EDIS rules):
 * When an investor sells Demat shares or ETFs:
 * - 80% of sale proceeds are released immediately as intraday margin upon successful early pay-in.
 * - 20% remains blocked until the next settlement cycle.
 *
 * If a portfolio rebalance requires selling existing positions to finance new purchases,
 * executing both BUY and SELL legs in a single basket will trigger an instant RMS rejection
 * for "Insufficient Funds" if the user's free cash balance is lower than the gross buy value.
 *
 * This engine analyzes available trading cash and automatically partitions the proposal:
 * - UNIFIED: If availableCash >= grossBuyValue, both sells and buys fit into a single basket.
 * - TWO_STAGE: If availableCash < grossBuyValue:
 *     Tranche 1 (SELL): Sells Demat holdings, releasing 80% margin.
 *     Settlement Sync Window: 15–30 min cooling period for broker RMS credit update.
 *     Tranche 2 (BUY): Deploys released funds into new target equities/ETFs.
 */

import { BrokerBasketLegInput } from './broker-basket-contract';

/**
 * Credit ratio conventions:
 * - Default / Conservative (0.80): Safe baseline ensuring buy orders are never rejected for insufficient margin, even where broker haircuts apply.
 * - Eligible Demat CNC (up to 1.00): Configurable override when full same-day credit is confirmed with broker RMS.
 */
export const CONSERVATIVE_EARLY_PAYIN_CREDIT_RATIO = 0.80;
export const FULL_DEMAT_EARLY_PAYIN_CREDIT_RATIO = 1.00;
export const SEBI_DEFAULT_EARLY_PAYIN_CREDIT_RATIO = CONSERVATIVE_EARLY_PAYIN_CREDIT_RATIO;
export const DEFAULT_SETTLEMENT_WAIT_MINUTES = 15; // 15 mins for broker RMS limit update

export type RebalanceMode = 'UNIFIED' | 'TWO_STAGE';

export type TwoStageStatus =
  | 'TRANCHE_1_PENDING'
  | 'TRANCHE_1_SUBMITTED'
  | 'SETTLEMENT_WAIT'
  | 'TRANCHE_2_READY'
  | 'TRANCHE_2_SUBMITTED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED';

export interface TwoStagePartitionOptions {
  availableCash: number;
  settlementCreditRatio?: number;
  settlementWaitMinutes?: number;
  now?: Date;
}

export interface RebalanceTranche {
  transaction_type: 'BUY' | 'SELL' | 'MIXED';
  legs: BrokerBasketLegInput[];
  totalValue: number;
}

export interface TwoStagePlan {
  mode: RebalanceMode;
  status: TwoStageStatus;
  availableCash: number;
  grossSellValue: number;
  grossBuyValue: number;
  projectedCredit: number;
  projectedAvailableBuyingPower: number;
  shortfall: number;
  settlementWaitMinutes: number;
  settlementReleaseAt?: string;
  tranche1_sell?: RebalanceTranche;
  tranche2_buy?: RebalanceTranche;
  unified?: RebalanceTranche;
  createdAt: string;
}

/**
 * Calculates the gross total transaction value of a list of legs.
 */
export function calculateLegsValue(legs: BrokerBasketLegInput[]): number {
  return Number(
    legs
      .reduce((sum, leg) => sum + leg.quantity * leg.price, 0)
      .toFixed(2)
  );
}

/**
 * Partitions a set of portfolio rebalance legs into unified or two-stage tranches.
 */
export function partitionRebalanceProposal(
  legs: BrokerBasketLegInput[],
  options: TwoStagePartitionOptions
): TwoStagePlan {
  if (!legs.length) {
    throw new Error('NO_LEGS_TO_PARTITION: Rebalance proposal contains no orders.');
  }

  if (options.settlementCreditRatio !== undefined) {
    if (typeof options.settlementCreditRatio !== 'number' || !Number.isFinite(options.settlementCreditRatio) || options.settlementCreditRatio < 0 || options.settlementCreditRatio > 1) {
      throw new Error(`INVALID_CREDIT_RATIO: settlementCreditRatio must be a finite number between 0.0 and 1.0, received ${options.settlementCreditRatio}.`);
    }
  }
  if (options.settlementWaitMinutes !== undefined) {
    if (typeof options.settlementWaitMinutes !== 'number' || !Number.isFinite(options.settlementWaitMinutes) || options.settlementWaitMinutes < 0) {
      throw new Error(`INVALID_WAIT_MINUTES: settlementWaitMinutes must be a finite non-negative number, received ${options.settlementWaitMinutes}.`);
    }
  }

  const availableCash = Math.max(0, Number(options.availableCash || 0));
  const creditRatio = options.settlementCreditRatio ?? SEBI_DEFAULT_EARLY_PAYIN_CREDIT_RATIO;
  const waitMinutes = options.settlementWaitMinutes ?? DEFAULT_SETTLEMENT_WAIT_MINUTES;
  const now = options.now ?? new Date();

  const sellLegs = legs.filter((l) => l.transaction_type === 'SELL');
  const buyLegs = legs.filter((l) => l.transaction_type === 'BUY');

  const grossSellValue = calculateLegsValue(sellLegs);
  const grossBuyValue = calculateLegsValue(buyLegs);

  // 80% of sell proceeds released on CDSL EDIS early pay-in
  const projectedCredit = Number((grossSellValue * creditRatio).toFixed(2));
  const projectedAvailableBuyingPower = Number((availableCash + projectedCredit).toFixed(2));
  const shortfall = Math.max(0, Number((grossBuyValue - projectedAvailableBuyingPower).toFixed(2)));

  // If there are no buys (pure divestment), or no sells (pure cash injection),
  // or if existing cash is already sufficient to fund all buys without waiting for sell proceeds:
  const isUnified =
    sellLegs.length === 0 ||
    buyLegs.length === 0 ||
    availableCash >= grossBuyValue;

  if (isUnified) {
    return {
      mode: 'UNIFIED',
      status: 'TRANCHE_1_PENDING',
      availableCash,
      grossSellValue,
      grossBuyValue,
      projectedCredit: 0,
      projectedAvailableBuyingPower: availableCash,
      shortfall: Math.max(0, Number((grossBuyValue - availableCash).toFixed(2))),
      settlementWaitMinutes: 0,
      unified: {
        transaction_type: sellLegs.length > 0 && buyLegs.length > 0 ? 'MIXED' : sellLegs.length > 0 ? 'SELL' : 'BUY',
        legs,
        totalValue: Number((grossSellValue + grossBuyValue).toFixed(2)),
      },
      createdAt: now.toISOString(),
    };
  }

  // Must be executed in Two Stages: Sells first, then wait, then Buys
  return {
    mode: 'TWO_STAGE',
    status: 'TRANCHE_1_PENDING',
    availableCash,
    grossSellValue,
    grossBuyValue,
    projectedCredit,
    projectedAvailableBuyingPower,
    shortfall,
    settlementWaitMinutes: waitMinutes,
    tranche1_sell: {
      transaction_type: 'SELL',
      legs: sellLegs,
      totalValue: grossSellValue,
    },
    tranche2_buy: {
      transaction_type: 'BUY',
      legs: buyLegs,
      totalValue: grossBuyValue,
    },
    createdAt: now.toISOString(),
  };
}

/**
 * Advances a two-stage rebalance plan to SETTLEMENT_WAIT once Tranche 1 is submitted.
 */
export function transitionToSettlementWait(
  plan: TwoStagePlan,
  submittedAt: Date = new Date()
): TwoStagePlan {
  if (plan.mode !== 'TWO_STAGE') {
    throw new Error('INVALID_MODE_FOR_SETTLEMENT_WAIT: Plan is not TWO_STAGE.');
  }

  if (plan.status !== 'TRANCHE_1_SUBMITTED') {
    throw new Error(`INVALID_STATUS_FOR_SETTLEMENT_WAIT: Plan must be in TRANCHE_1_SUBMITTED status, received '${plan.status}'.`);
  }

  const releaseAt = new Date(submittedAt.getTime() + plan.settlementWaitMinutes * 60 * 1000);

  return {
    ...plan,
    status: 'SETTLEMENT_WAIT',
    settlementReleaseAt: releaseAt.toISOString(),
  };
}

/**
 * Checks whether the settlement waiting window has elapsed and Tranche 2 is ready for execution.
 */
export function checkSettlementUnlock(
  plan: TwoStagePlan,
  checkAt: Date = new Date()
): { readyForStage2: boolean; remainingWaitSeconds: number } {
  if (plan.mode === 'UNIFIED') {
    return { readyForStage2: true, remainingWaitSeconds: 0 };
  }

  if (plan.status === 'TRANCHE_2_READY' || plan.status === 'TRANCHE_2_SUBMITTED' || plan.status === 'COMPLETED') {
    return { readyForStage2: true, remainingWaitSeconds: 0 };
  }

  if (plan.status !== 'SETTLEMENT_WAIT' || !plan.settlementReleaseAt) {
    return { readyForStage2: false, remainingWaitSeconds: plan.settlementWaitMinutes * 60 };
  }

  const releaseMs = new Date(plan.settlementReleaseAt).getTime();
  const diffMs = releaseMs - checkAt.getTime();

  if (diffMs <= 0) {
    return { readyForStage2: true, remainingWaitSeconds: 0 };
  }

  return {
    readyForStage2: false,
    remainingWaitSeconds: Math.ceil(diffMs / 1000),
  };
}
