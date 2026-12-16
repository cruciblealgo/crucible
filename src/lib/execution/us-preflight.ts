import { NextResponse } from 'next/server';
import { preflightStrategy, type ExecutionDecision, type ExecutionIssue } from './preflight';
import { normalizedBacktestPeriod } from './execution-input';
import { executionManifest, US_LEAN_ENGINE, US_ALPACA_PAPER_ENGINE } from './manifest';
import { usLeanCandidate } from './us-lean';
import { loadRequestedRevision } from './backtest-contract';
import { loadVerifiedUsSnapshot, usWorkerConfiguration } from './us-data-readiness';
import { loadUsInstrumentEligibility } from '@/lib/market-data/us-registry-store';
import { requireVerifiedAlpacaPaper, requireVerifiedAlpacaLive, BrokerPaperRequiredError } from './broker-paper';
import { requiredUsPeriodStart } from './us-period';

export interface UsExecutionDecision extends Omit<ExecutionDecision, 'engine'> { engine: string | null }

function decision(mode: 'BACKTEST' | 'PAPER' | 'LIVE', engine: string | null, issues: ExecutionIssue[], limitations: string[]): UsExecutionDecision {
  return { mode, status: issues.length ? 'SEMANTICS_UNSUPPORTED' : 'SUPPORTED', engine, issues: issues.map(issue => ({ ...issue })), limitations };
}

export async function usExecutionPreflight(body: Record<string, any>, userId: string, requestedMode: 'BACKTEST' | 'PAPER' | 'LIVE') {
  const parsed = preflightStrategy(body, 'LIVE');
  if (!parsed.ok) throw Object.assign(new Error(parsed.error), { preflightFailure: parsed });
  const eligibility = loadUsInstrumentEligibility(parsed.strategyIR.market.symbols[0]);
  if (!eligibility.eligible) {
    const issue = { path: '/market/symbols/0', code: 'US_INSTRUMENT_UNSUPPORTED' as const, message: eligibility.message };
    return { ok: false, strategyIR: parsed.strategyIR, decisions: {
      BACKTEST: decision('BACKTEST', US_LEAN_ENGINE, [issue], []),
      PAPER: decision('PAPER', US_ALPACA_PAPER_ENGINE, [issue], []),
      LIVE: decision('LIVE', null, [{ path: '/mode', code: 'LIVE_DEPLOYMENT_NOT_IMPLEMENTED', message: 'US live-capital execution is not implemented.' }], []),
    }, manifest: executionManifest(parsed.strategyIR, US_LEAN_ENGINE), snapshot: null, revision: null };
  }
  const candidate = usLeanCandidate(parsed.strategyIR, eligibility.instrument);
  const issues = [...candidate.issues];
  if ((requestedMode === 'PAPER' || requestedMode === 'LIVE') && parsed.strategyIR.market.symbols[0] !== 'SPY') {
    issues.push({ path: '/market/symbols/0', code: 'SEMANTICS_UNSUPPORTED', message: 'The shared US PAPER order lifecycle is currently limited to SPY. Generic registry expansion applies only to research backtests; no PAPER order is dispatched.' });
  }
  const revision = await loadRequestedRevision(body, userId);
  if (revision instanceof NextResponse) return revision;
  const manifest = executionManifest(parsed.strategyIR, requestedMode === 'PAPER' ? US_ALPACA_PAPER_ENGINE : US_LEAN_ENGINE);
  // The exact object used for manifest identity is the only object dispatched.
  const strategyIR = manifest.strategy_ir as typeof parsed.strategyIR;
  if (revision && revision.ir_hash !== manifest.ir_hash) {
    issues.push({ path: '/strategy_revision', code: 'STRATEGY_REVISION_MISMATCH', message: 'The submitted IR does not match the owned canonical revision.' });
  }
  let snapshot: Awaited<ReturnType<typeof loadVerifiedUsSnapshot>> | null = null;
  if (!issues.length && requestedMode !== 'LIVE') {
    try {
      snapshot = await loadVerifiedUsSnapshot(String(body.data_snapshot_id || ''), `US:${parsed.strategyIR.market.symbols[0]}`);
      const period = normalizedBacktestPeriod(body.period);
      if (period instanceof NextResponse) return period;
      const periodDays = typeof period === 'string';
      if (!periodDays || snapshot.bars.length < 2 || Date.parse(snapshot.bars[0].timestamp) > Date.parse(requiredUsPeriodStart(period as string, snapshot.bars[snapshot.bars.length - 1].timestamp))) {
        issues.push({ path: '/period', code: 'US_DATA_PERIOD_NOT_COVERED', message: 'The immutable US sample does not cover the requested backtest period; request a shorter covered period or ingest more history.' });
      }
      if (!usWorkerConfiguration()) issues.push({ path: '/engine', code: 'US_LEAN_NOT_CONFIGURED', message: 'The private US LEAN worker is not configured; no execution is enabled.' });
    } catch (error) {
      issues.push({ path: '/data_snapshot_id', code: 'US_DATA_SNAPSHOT_REQUIRED', message: error instanceof Error ? error.message : 'A verified server-side US data snapshot is required.' });
    }
  }
  if (!issues.length && requestedMode === 'PAPER') {
    try {
      await requireVerifiedAlpacaPaper(userId);
    } catch (error) {
      issues.push({ path: '/broker', code: error instanceof BrokerPaperRequiredError ? error.code : 'BROKER_PAPER_REQUIRED', message: error instanceof Error ? error.message : 'A verified user-owned Alpaca PAPER account is required.' });
    }
  }
  if (!issues.length && requestedMode === 'LIVE') {
    try {
      await requireVerifiedAlpacaLive(userId);
    } catch (error) {
      issues.push({ path: '/broker', code: error instanceof BrokerPaperRequiredError ? error.code : 'BROKER_PAPER_REQUIRED', message: error instanceof Error ? error.message : 'A verified user-owned Alpaca LIVE account is required.' });
    }
  }
  const limitations = [
    'Provider-synced daily US equity/ETF subset; whole-share execution via user-owned Alpaca account.',
    'Live execution routes directly to the user-owned Alpaca LIVE account with PDT/SSR/session guards.',
  ];
  const decisions = {
    BACKTEST: decision('BACKTEST', US_LEAN_ENGINE, requestedMode === 'BACKTEST' ? issues : candidate.issues, limitations),
    PAPER: decision('PAPER', US_ALPACA_PAPER_ENGINE, requestedMode === 'PAPER' ? issues : [...candidate.issues, { path: '/broker', code: 'BROKER_PAPER_REQUIRED', message: 'Paper requires an exact revision, data snapshot, worker, and verified Alpaca paper account.' }], limitations),
    LIVE: decision('LIVE', 'US_ALPACA_LIVE', requestedMode === 'LIVE' ? issues : [...candidate.issues, { path: '/broker', code: 'BROKER_PAPER_REQUIRED', message: 'Live requires an exact revision, 2FA, and verified Alpaca LIVE account.' }], limitations),
  };
  return { ok: issues.length === 0, strategyIR, decisions, manifest, snapshot, revision };
}
