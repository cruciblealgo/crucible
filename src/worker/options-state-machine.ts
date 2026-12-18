/**
 * Persistent Multi-Leg Options State Machine & Adjustment Loop
 * ============================================================
 * SQLite-backed lifecycle for crash recovery:
 *   IDLE -> PREFLIGHT -> ENTERING_HEDGES -> ENTERING_SHORTS -> OPEN
 *     -> ADJUSTING -> EXITING_SHORTS -> EXITING_HEDGES -> CLOSED | RECOVERY_NEEDED
 *
 * Includes:
 *   - Combined SL / Target Profit square-off
 *   - ROLL_UNTESTED_SIDE on |netDelta| > maxNetDelta (closes untested short first)
 *   - Hard Expiry Cutoff Guard: 15:10 IST (India F&O) and 15:45 ET (US Options)
 *   - Kill-switch helper closing all open positions strictly CLOSE_SHORTS_FIRST
 */

import { getOptionsSqliteDb } from '../lib/options/historical-cache';
import {
  dispatchMultiLegOrder,
  type MultiLegDispatchResult,
  type SequentialLegSubmitter,
  type UsMultiLegCredentials,
} from '../lib/options/multileg-router';
import { aggregatePortfolioGreeks } from '../lib/options-payoff-calculator';
import type { OptionsMarket } from '../lib/options/contract-metadata';
import type { ResolvedOptionLeg } from './options-strike-resolver';

export type OptionsPositionState =
  | 'IDLE'
  | 'PREFLIGHT'
  | 'ENTERING_HEDGES'
  | 'ENTERING_SHORTS'
  | 'OPEN'
  | 'ADJUSTING'
  | 'EXITING_SHORTS'
  | 'EXITING_HEDGES'
  | 'CLOSED'
  | 'RECOVERY_NEEDED';

export interface WorkerOptionsPosition {
  positionId: string;
  symbol: string;
  market: OptionsMarket;
  expiry: string;
  state: OptionsPositionState;
  mode: 'PAPER' | 'LIVE';
  legs: ResolvedOptionLeg[];
  orderIds: string[];
  maxNetDelta?: number;
  combinedStopLossAmount?: number;
  combinedTargetProfitAmount?: number;
  lastError?: string;
  updatedAt: string;
}

function ensurePositionsTable(): any {
  const db = getOptionsSqliteDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS options_worker_positions (
      position_id TEXT PRIMARY KEY,
      symbol TEXT NOT NULL,
      market TEXT NOT NULL,
      expiry TEXT NOT NULL,
      state TEXT NOT NULL,
      data TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  return db;
}

export function saveWorkerOptionsPosition(pos: WorkerOptionsPosition): void {
  const db = ensurePositionsTable();
  const now = new Date().toISOString();
  pos.updatedAt = now;
  db.prepare(`
    INSERT INTO options_worker_positions (position_id, symbol, market, expiry, state, data, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (position_id) DO UPDATE SET
      state = excluded.state,
      data = excluded.data,
      updated_at = excluded.updated_at
  `).run(pos.positionId, pos.symbol, pos.market, pos.expiry, pos.state, JSON.stringify(pos), now);
}

export function getWorkerOptionsPosition(positionId: string): WorkerOptionsPosition | null {
  const db = ensurePositionsTable();
  const row = db.prepare('SELECT data FROM options_worker_positions WHERE position_id = ?').get(positionId) as
    | { data: string }
    | undefined;
  return row ? (JSON.parse(row.data) as WorkerOptionsPosition) : null;
}

export function listOpenWorkerOptionsPositions(): WorkerOptionsPosition[] {
  const db = ensurePositionsTable();
  const rows = db
    .prepare("SELECT data FROM options_worker_positions WHERE state NOT IN ('CLOSED', 'IDLE')")
    .all() as Array<{ data: string }>;
  return rows.map((r) => JSON.parse(r.data) as WorkerOptionsPosition);
}

/**
 * Hard Expiry Cutoff Guard:
 *   - India F&O: 15:10 IST on expiry day (avoids 0.15% exercise STT & physical delivery)
 *   - US Options: 15:45 ET on expiry day (avoids pin risk & assignment)
 */
export function isExpiryCutoffReached(market: OptionsMarket, expiryIso: string, now: Date = new Date()): boolean {
  if (!expiryIso) return false;
  if (market === 'INDIA') {
    const istStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(now);
    const [datePart, timePart] = istStr.split(', ');
    if (datePart !== expiryIso) return datePart > expiryIso;
    const [hh, mm] = (timePart || '00:00').split(':').map(Number);
    return hh > 15 || (hh === 15 && mm >= 10);
  }

  const etStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
  const [datePart, timePart] = etStr.split(', ');
  if (datePart !== expiryIso) return datePart > expiryIso;
  const [hh, mm] = (timePart || '00:00').split(':').map(Number);
  return hh > 15 || (hh === 15 && mm >= 45);
}

export interface OptionsDispatchOptions {
  paperMode?: boolean;
  submitter?: SequentialLegSubmitter;
  usCredentials?: UsMultiLegCredentials;
  fetchImpl?: typeof globalThis.fetch;
}

/**
 * Enters a validated multi-leg options plan, persists state transitions in SQLite
 * (ENTERING_HEDGES -> OPEN | RECOVERY_NEEDED | IDLE), and hands it off to the
 * worker tick loop automatically.
 */
export async function enterOptionsPosition(params: {
  positionId: string;
  symbol: string;
  market: OptionsMarket;
  expiry: string;
  legs: ResolvedOptionLeg[];
  maxNetDelta?: number;
  combinedStopLossAmount?: number;
  combinedTargetProfitAmount?: number;
  options?: OptionsDispatchOptions;
}): Promise<{ position: WorkerOptionsPosition; dispatchResult: MultiLegDispatchResult }> {
  const paperMode = params.options?.paperMode ?? true;
  const position: WorkerOptionsPosition = {
    positionId: params.positionId,
    symbol: params.symbol,
    market: params.market,
    expiry: params.expiry,
    state: 'ENTERING_HEDGES',
    mode: paperMode ? 'PAPER' : 'LIVE',
    legs: params.legs,
    orderIds: [],
    maxNetDelta: params.maxNetDelta,
    combinedStopLossAmount: params.combinedStopLossAmount,
    combinedTargetProfitAmount: params.combinedTargetProfitAmount,
    updatedAt: new Date().toISOString(),
  };
  saveWorkerOptionsPosition(position);

  const dispatchResult = await dispatchMultiLegOrder({
    market: params.market,
    symbol: params.symbol,
    legs: params.legs,
    phase: 'ENTRY',
    paperMode,
    submitter: params.options?.submitter,
    usCredentials: params.options?.usCredentials,
    fetchImpl: params.options?.fetchImpl,
  });

  position.orderIds.push(...dispatchResult.orderIds);
  if (dispatchResult.ok) {
    position.state = 'OPEN';
    position.lastError = undefined;
  } else {
    position.state = dispatchResult.recoveryNeeded ? 'RECOVERY_NEEDED' : 'IDLE';
    position.lastError = dispatchResult.error || 'Entry failed';
  }
  saveWorkerOptionsPosition(position);
  return { position, dispatchResult };
}

export async function transitionAndClosePosition(
  pos: WorkerOptionsPosition,
  reason: string,
  options?: OptionsDispatchOptions
): Promise<MultiLegDispatchResult> {
  pos.state = 'EXITING_SHORTS';
  saveWorkerOptionsPosition(pos);

  const res = await dispatchMultiLegOrder({
    market: pos.market,
    symbol: pos.symbol,
    legs: pos.legs,
    phase: 'EXIT',
    paperMode: options?.paperMode ?? pos.mode === 'PAPER',
    submitter: options?.submitter,
    usCredentials: options?.usCredentials,
    fetchImpl: options?.fetchImpl,
  });

  pos.orderIds.push(...res.orderIds);
  if (res.ok) {
    pos.state = 'CLOSED';
    pos.lastError = undefined;
  } else {
    pos.state = res.recoveryNeeded ? 'RECOVERY_NEEDED' : 'OPEN';
    pos.lastError = `${reason}: ${res.error || 'Exit failed'}`;
  }
  saveWorkerOptionsPosition(pos);
  return res;
}

export async function evaluateOpenOptionsTick(params: {
  position: WorkerOptionsPosition;
  liveQuotesByContract: Record<string, { bid: number; ask: number; ltp: number; delta: number; gamma: number; theta: number; vega: number }>;
  now?: Date;
  paperMode?: boolean;
  submitter?: SequentialLegSubmitter;
  usCredentials?: UsMultiLegCredentials;
  fetchImpl?: typeof globalThis.fetch;
}): Promise<{
  action: 'HOLD' | 'SQUARE_OFF_SL' | 'SQUARE_OFF_TARGET' | 'EXPIRY_CUTOFF_SQUAREOFF' | 'ROLL_UNTESTED_SIDE';
  netDelta: number;
  mtmPnl: number;
  dispatchResult?: MultiLegDispatchResult;
}> {
  const { position, liveQuotesByContract } = params;
  const now = params.now || new Date();

  let mtmPnl = 0;
  const greekLegs = position.legs.map((leg) => {
    const q = liveQuotesByContract[leg.contractSymbol];
    const curPx = q ? (leg.action === 'SELL' ? q.ask || q.ltp : q.bid || q.ltp) : leg.ltp;
    const entryPx = leg.ltp || (leg.action === 'SELL' ? leg.bid : leg.ask);
    const qty = leg.lots * leg.lotSize;
    mtmPnl += leg.action === 'SELL' ? (entryPx - curPx) * qty : (curPx - entryPx) * qty;
    return {
      action: leg.action,
      lots: leg.lots,
      lotSize: leg.lotSize,
      delta: q?.delta ?? leg.delta,
      gamma: q?.gamma ?? leg.gamma,
      theta: q?.theta ?? leg.theta,
      vega: q?.vega ?? leg.vega,
      label: leg.contractSymbol,
    };
  });

  const summary = aggregatePortfolioGreeks(greekLegs);

  if (isExpiryCutoffReached(position.market, position.expiry, now)) {
    const dispatchResult = await transitionAndClosePosition(position, 'EXPIRY_CUTOFF', params);
    return { action: 'EXPIRY_CUTOFF_SQUAREOFF', netDelta: summary.netDelta, mtmPnl, dispatchResult };
  }

  if (position.combinedStopLossAmount && mtmPnl <= -Math.abs(position.combinedStopLossAmount)) {
    const dispatchResult = await transitionAndClosePosition(position, 'COMBINED_SL', params);
    return { action: 'SQUARE_OFF_SL', netDelta: summary.netDelta, mtmPnl, dispatchResult };
  }

  if (position.combinedTargetProfitAmount && mtmPnl >= Math.abs(position.combinedTargetProfitAmount)) {
    const dispatchResult = await transitionAndClosePosition(position, 'COMBINED_TARGET', params);
    return { action: 'SQUARE_OFF_TARGET', netDelta: summary.netDelta, mtmPnl, dispatchResult };
  }

  if (position.maxNetDelta && Math.abs(summary.netDelta) > position.maxNetDelta) {
    position.state = 'ADJUSTING';
    saveWorkerOptionsPosition(position);

    // Close untested short leg first (never leave a naked leg during roll)
    const shortLegs = position.legs.filter((l) => l.action === 'SELL');
    if (shortLegs.length > 0) {
      const untestedShort =
        summary.netDelta > 0
          ? shortLegs.find((l) => l.optionType === 'PE') || shortLegs[0]
          : shortLegs.find((l) => l.optionType === 'CE') || shortLegs[0];
      const closeRes = await dispatchMultiLegOrder({
        market: position.market,
        symbol: position.symbol,
        legs: [untestedShort],
        phase: 'EXIT',
        paperMode: params.paperMode ?? position.mode === 'PAPER',
        submitter: params.submitter,
        usCredentials: params.usCredentials,
        fetchImpl: params.fetchImpl,
      });
      position.orderIds.push(...closeRes.orderIds);
      if (closeRes.ok) {
        position.legs = position.legs.filter((l) => l.legId !== untestedShort.legId);
        position.state = position.legs.length > 0 ? 'OPEN' : 'CLOSED';
        position.lastError = undefined;
      } else {
        position.state = 'RECOVERY_NEEDED';
        position.lastError = `ROLL_UNTESTED_SIDE: ${closeRes.error || 'Leg close failed'}`;
      }
      saveWorkerOptionsPosition(position);
      return { action: 'ROLL_UNTESTED_SIDE', netDelta: summary.netDelta, mtmPnl, dispatchResult: closeRes };
    }
  }

  return { action: 'HOLD', netDelta: summary.netDelta, mtmPnl };
}

/**
 * Invoked by `execute_kill_switch` to close all open multi-leg options positions
 * strictly in `CLOSE_SHORTS_FIRST` order (India) or native atomic mleg (US).
 */
export async function squareOffAllOpenOptionsPositions(
  reason: string,
  options?: OptionsDispatchOptions
): Promise<{
  closedCount: number;
  failedCount: number;
  results: Array<{ positionId: string; ok: boolean; orderIds: string[]; error?: string; alertCode?: string }>;
}> {
  const openPositions = listOpenWorkerOptionsPositions();
  const results: Array<{ positionId: string; ok: boolean; orderIds: string[]; error?: string; alertCode?: string }> = [];
  for (const pos of openPositions) {
    const res = await transitionAndClosePosition(pos, reason, options);
    results.push({
      positionId: pos.positionId,
      ok: res.ok,
      orderIds: res.orderIds,
      error: res.error,
      alertCode: res.alertCode,
    });
  }
  const closedCount = results.filter((r) => r.ok).length;
  return { closedCount, failedCount: results.length - closedCount, results };
}
