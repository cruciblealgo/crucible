import { Decimal } from './decimal';
import type { PreparedResearchRelease, ResearchDailyBar } from './research-release';
import { conditionalListingIds, resolveConditionalTargets, type ConditionalComparison, type ConditionalNode, type ConditionalPortfolioStrategy } from './conditional-portfolio-strategy';
import { INDIA_PORTFOLIO_IR_VERSION, indiaPortfolioStrategySchema, type IndiaPortfolioAsset, type IndiaPortfolioStrategy } from './portfolio-strategy';
import { sha256Evidence } from './contracts';
import { computeMacroTransformValue, type MacroObservation } from '@/lib/macro/macro-feed';

export function evaluateMacroConditionDirect(
  condition: Extract<ConditionalComparison, { type: 'macro_indicator' }>,
  observations: MacroObservation[],
  decisionAt: string,
): { result: boolean; value: string; threshold: string; evidenceHashes: string[] } {
  const cutoff = Date.parse(decisionAt);
  const eligible = observations
    .filter((obs) => Date.parse(obs.published_at) <= cutoff)
    .sort((a, b) => a.date.localeCompare(b.date));

  const computed = computeMacroTransformValue(eligible, condition.transform);
  if (computed === null || !Number.isFinite(computed)) {
    throw new Error(`CONDITIONAL_MACRO_WARMUP_REQUIRED: ${condition.series_id} (${condition.transform}) lacks sufficient observations before ${decisionAt}.`);
  }

  const val = new Decimal(computed.toFixed(6));
  const target = new Decimal(condition.threshold);
  const result = condition.operator === 'GTE' ? val.gte(target) : val.lte(target);
  return {
    result,
    value: val.toString(),
    threshold: target.toString(),
    evidenceHashes: eligible.slice(-5).map((obs) => sha256Evidence(obs)),
  };
}

function completedBars(prepared: PreparedResearchRelease, listingId: string, date: string, decisionAt: string): ResearchDailyBar[] {
  const bars: ResearchDailyBar[] = [];
  for (const bar of prepared.barsByKey.values()) {
    if (bar.listing_id !== listingId || bar.trade_date > date) continue;
    if (Date.parse(bar.received_at) > Date.parse(decisionAt)) continue;
    if (bar.quality_flags.length > 0) throw new Error(`CONDITIONAL_EVIDENCE_BLOCKED: ${listingId} ${bar.trade_date} BAR_QUALITY_BLOCKED`);
    bars.push(bar);
  }
  return bars.sort((left, right) => left.trade_date.localeCompare(right.trade_date));
}

function evaluateCondition(prepared: PreparedResearchRelease, condition: ConditionalComparison, evidenceDate: string, decisionAt: string): { result: boolean; close: string; average: string; bars: string[] } {
  if (condition.type === 'price_vs_sma') {
    const bars = completedBars(prepared, condition.listing_id, evidenceDate, decisionAt);
    if (bars.length < condition.lookback_sessions) throw new Error(`CONDITIONAL_WARMUP_REQUIRED: ${condition.listing_id} requires ${condition.lookback_sessions} completed bars; ${bars.length} available.`);
    const selected = bars.slice(-condition.lookback_sessions);
    const close = new Decimal(selected[selected.length - 1].close);
    const average = selected.reduce((sum, bar) => sum.add(bar.close), Decimal.zero()).div(selected.length);
    return {
      result: condition.operator === 'GTE' ? close.gte(average) : close.lte(average),
      close: close.toString(), average: average.toString(),
      bars: selected.map(bar => sha256Evidence(bar)),
    };
  }

  if (condition.type === 'macro_indicator') {
    const macroMap = (prepared as any).macroSeriesById as Map<string, MacroObservation[]> | undefined;
    const obs = macroMap?.get(condition.series_id) || [];
    const evalRes = evaluateMacroConditionDirect(condition, obs, decisionAt);
    return {
      result: evalRes.result,
      close: evalRes.value,
      average: evalRes.threshold,
      bars: evalRes.evidenceHashes,
    };
  }

  // Authentic quarterly financial filing condition
  const filings = ((prepared as any).financialFilingsByListing?.get(condition.listing_id) || []) as Array<{
    period_end_date: string;
    published_at: string;
    metrics: Record<string, string>;
    source_evidence_hash: string;
  }>;

  // Enforce zero look-ahead bias: only filings published on or before decisionAt are known
  const knownFilings = filings.filter(f => Date.parse(f.published_at) <= Date.parse(decisionAt))
    .sort((a, b) => b.published_at.localeCompare(a.published_at));

  if (knownFilings.length === 0) {
    throw new Error(`CONDITIONAL_FINANCIAL_FILING_REQUIRED: ${condition.listing_id} requires official quarterly financial filing published before ${decisionAt}`);
  }

  const latest = knownFilings[0];
  const metricValueStr = latest.metrics[condition.metric];
  if (!metricValueStr) {
    throw new Error(`CONDITIONAL_FINANCIAL_METRIC_UNAVAILABLE: ${condition.metric} on listing ${condition.listing_id}`);
  }

  const val = new Decimal(metricValueStr);
  const target = new Decimal(condition.threshold);
  const result = condition.operator === 'GTE' ? val.gte(target) : val.lte(target);

  return {
    result,
    close: val.toString(),
    average: target.toString(),
    bars: [latest.source_evidence_hash],
  };
}

export function evaluateConditionalAllocation(strategy: ConditionalPortfolioStrategy, prepared: PreparedResearchRelease, evidenceDate: string, decisionAt: string) {
  const resolution = resolveConditionalTargets(strategy.root, condition => evaluateCondition(prepared, condition, evidenceDate, decisionAt).result);
  const comparisons = strategy.root.type === 'if' ? collectComparisons(strategy.root, prepared, evidenceDate, decisionAt) : [];
  return {
    assets: resolution.assets,
    path: resolution.path,
    comparisons,
    resolution_hash: sha256Evidence({ assets: resolution.assets, path: resolution.path, comparisons }),
  };
}

function collectComparisons(root: ConditionalNode, prepared: PreparedResearchRelease, evidenceDate: string, decisionAt: string): Array<{ nodeId: string; condition: ConditionalComparison; result: boolean; close: string; average: string; evidence_hashes: string[] }> {
  if (root.type === 'allocation') return [];
  const evaluated = evaluateCondition(prepared, root.condition, evidenceDate, decisionAt);
  const branch = evaluated.result ? root.then : root.else;
  return [{ nodeId: root.id, condition: root.condition, result: evaluated.result, close: evaluated.close, average: evaluated.average, evidence_hashes: evaluated.bars }, ...collectComparisons(branch, prepared, evidenceDate, decisionAt)];
}

export function activeFlatStrategy(strategy: ConditionalPortfolioStrategy, assets: IndiaPortfolioAsset[], conditional?: { path: string[]; resolution_hash: string }): IndiaPortfolioStrategy {
  return indiaPortfolioStrategySchema.parse({
    schema_version: INDIA_PORTFOLIO_IR_VERSION,
    portfolio_id: strategy.portfolio_id,
    strategy_id: strategy.strategy_id,
    strategy_revision: strategy.strategy_revision,
    base_currency: 'INR',
    assets,
    rebalance: strategy.rebalance,
    execution: strategy.execution,
    data_policy: strategy.data_policy,
    ...(conditional ? { conditional_resolution: conditional } : {}),
  });
}

export function requiredConditionalListings(strategy: ConditionalPortfolioStrategy): Set<string> {
  return conditionalListingIds(strategy.root);
}
