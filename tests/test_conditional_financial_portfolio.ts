import assert from 'node:assert/strict';
import { Decimal } from '../src/lib/universe/decimal';
import { 
  finalizeResearchRelease,
  prepareResearchRelease,
  type ResearchReleasePayload,
  type ResearchDailyBar,
} from '../src/lib/universe/research-release';
import {
  evaluateConditionalAllocation,
  requiredConditionalListings,
} from '../src/lib/universe/conditional-portfolio-evaluator';
import {
  INDIA_CONDITIONAL_PORTFOLIO_IR_VERSION,
  conditionalPortfolioStrategySchema,
  type ConditionalPortfolioStrategy,
} from '../src/lib/universe/conditional-portfolio-strategy';
import { sha256Evidence } from '../src/lib/universe/contracts';

// ═══════════════════════════════════════════════════════════════════════════════
// Mock UUIDs for TCS and INFY listings (valid UUIDv4 format)
// UUIDv4 requires: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx where y is 8,9,a,or b
// ═══════════════════════════════════════════════════════════════════════════════
const TCS_LISTING_ID = 'a1b2c3d4-e5f6-4a90-b12d-ef1234567890';
const INFY_LISTING_ID = 'b2c3d4e5-f6a7-4b01-bcde-f23456789012';
const PORTFOLIO_ID = 'c3d4e5f6-7890-4bcd-af12-345678901234';
const STRATEGY_ID = 'd4e5f678-90ab-4cde-8234-567890123456';

// ═══════════════════════════════════════════════════════════════════════════════
// Mock quarterly financial filings for TCS
// ═══════════════════════════════════════════════════════════════════════════════
const TCS_Q2_FY25_FILING = {
  period_end_date: '2024-09-30',
  published_at: '2024-10-15T18:00:00+05:30',
  metrics: {
    YOY_NET_PROFIT_GROWTH_PCT: '16.5',
    YOY_REVENUE_GROWTH_PCT: '12.3',
    OPERATING_MARGIN_PCT: '24.8',
    QUARTERLY_EPS_GROWTH_PCT: '15.2',
    DEBT_TO_EQUITY_RATIO: '0.12',
  },
  source_evidence_hash: 'sha256:a1b2c3d4e5f67890abcdef1234567890abcdef1234567890abcdef1234567890',
};

const TCS_Q3_FY25_FILING = {
  period_end_date: '2024-12-31',
  published_at: '2025-01-10T17:30:00+05:30',
  metrics: {
    YOY_NET_PROFIT_GROWTH_PCT: '8.2',
    YOY_REVENUE_GROWTH_PCT: '5.4',
    OPERATING_MARGIN_PCT: '23.1',
    QUARTERLY_EPS_GROWTH_PCT: '7.8',
    DEBT_TO_EQUITY_RATIO: '0.14',
  },
  source_evidence_hash: 'sha256:b1c2d3e4f5a67890abcdef1234567890abcdef1234567890abcdef1234567890',
};

// ═══════════════════════════════════════════════════════════════════════════════
// Helper to build minimal research release with 4 daily sessions
// ═══════════════════════════════════════════════════════════════════════════════
function buildMockResearchRelease(
  startDate: string,
  endDate: string,
  bars: ResearchDailyBar[]
): ReturnType<typeof prepareResearchRelease> {
  const sessions = [
    {
      session_date: '2025-01-06',
      decision_at: '2025-01-07T08:30:00+05:30',
      execution_bar_start_at: '2025-01-07T09:15:00+05:30',
      execution_bar_end_at: '2025-01-07T15:30:00+05:30',
      execution_received_at: '2025-01-07T15:45:00+05:30',
    },
    {
      session_date: '2025-01-08',
      decision_at: '2025-01-08T08:30:00+05:30',
      execution_bar_start_at: '2025-01-08T09:15:00+05:30',
      execution_bar_end_at: '2025-01-08T15:30:00+05:30',
      execution_received_at: '2025-01-08T15:45:00+05:30',
    },
    {
      session_date: '2025-01-09',
      decision_at: '2025-01-09T08:30:00+05:30',
      execution_bar_start_at: '2025-01-09T09:15:00+05:30',
      execution_bar_end_at: '2025-01-09T15:30:00+05:30',
      execution_received_at: '2025-01-09T15:45:00+05:30',
    },
    {
      session_date: '2025-01-10',
      decision_at: '2025-01-10T08:30:00+05:30',
      execution_bar_start_at: '2025-01-10T09:15:00+05:30',
      execution_bar_end_at: '2025-01-10T15:30:00+05:30',
      execution_received_at: '2025-01-10T15:45:00+05:30',
    },
    {
      session_date: '2025-01-12',
      decision_at: '2025-01-12T08:30:00+05:30',
      execution_bar_start_at: '2025-01-12T09:15:00+05:30',
      execution_bar_end_at: '2025-01-12T15:30:00+05:30',
      execution_received_at: '2025-01-12T15:45:00+05:30',
    },
    {
      session_date: '2025-01-13',
      decision_at: '2025-01-13T08:30:00+05:30',
      execution_bar_start_at: '2025-01-13T09:15:00+05:30',
      execution_bar_end_at: '2025-01-13T15:30:00+05:30',
      execution_received_at: '2025-01-13T15:45:00+05:30',
    },
  ];

  const payload: ResearchReleasePayload = {
    schema_version: 'INDIA_PORTFOLIO_RESEARCH_RELEASE_V1',
    dataset_id: 'e5f67890-abcd-4f12-8a56-7890abcdef01',
    provider: 'MOCK_PROVIDER',
    entitlement_reference: 'TEST_ENTITLEMENT_001',
    source_evidence_hashes: ['sha256:0483e0d04a5d7f8c3b2e1f9a0d8c7b6a5e4f3d2c1b0a9f8e7d6c5b4a3f2e1d0c'],
    calendar_version: 'CALENDAR_V1.0',
    quality_report_uri: 'https://example.com/quality/001',
    created_at: '2025-01-13T18:00:00+05:30',
    listings: [
      {
        listing_id: TCS_LISTING_ID,
        security_id: 'f67890ab-cdef-4234-8567-90abcdef0123',
        exchange: 'NSE',
        tradingsymbol: 'TCS',
        asset_type: 'CASH_EQUITY',
        tick_size: '0.05',
        board_lot: 1,
      },
      {
        listing_id: INFY_LISTING_ID,
        security_id: '67890abc-def1-4345-8679-abcdef012345',
        exchange: 'NSE',
        tradingsymbol: 'INFY',
        asset_type: 'CASH_EQUITY',
        tick_size: '0.05',
        board_lot: 1,
      },
    ],
    sessions,
    terms: [],
    bars,
    corporate_actions: [],
    liquidity: [],
    corporate_action_coverage: 'COMPLETE_FOR_RELEASE_WINDOW',
    fee_schedule: {
      schedule_id: 'TEST_FEE_SCHEDULE',
      version: 'V1.0',
      effective_from: '2025-01-01T00:00:00+05:30',
      effective_to: null,
      proportional_rate: '0',
      per_fill_fee: '0',
      rounding_mode: 'HALF_UP',
      currency_minor_unit_scale: 2,
      source_evidence_hash: 'sha256:1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b',
    },
  };

  const release = finalizeResearchRelease(payload);
  return prepareResearchRelease(release, startDate, endDate, '2025-01-06');
}

// ═══════════════════════════════════════════════════════════════════════════════
// Build conditional portfolio strategy with fundamental condition
// ═══════════════════════════════════════════════════════════════════════════════
function buildFundamentalConditionalStrategy(): ConditionalPortfolioStrategy {
  return conditionalPortfolioStrategySchema.parse({
    schema_version: INDIA_CONDITIONAL_PORTFOLIO_IR_VERSION,
    portfolio_id: PORTFOLIO_ID,
    strategy_id: STRATEGY_ID,
    strategy_revision: 1,
    base_currency: 'INR',
    root: {
      type: 'if',
      id: 'if-tcs-pat-growth',
      condition: {
        type: 'quarterly_financial_metric',
        listing_id: TCS_LISTING_ID,
        metric: 'YOY_NET_PROFIT_GROWTH_PCT',
        operator: 'GTE',
        threshold: '10',
      },
      then: {
        type: 'allocation',
        id: 'alloc-tcs-bullish',
        assets: [
          { listing_id: TCS_LISTING_ID, target_weight: '0.7' },
          { listing_id: INFY_LISTING_ID, target_weight: '0.3' },
        ],
      },
      else: {
        type: 'allocation',
        id: 'alloc-tcs-bearish',
        assets: [
          { listing_id: TCS_LISTING_ID, target_weight: '0.2' },
          { listing_id: INFY_LISTING_ID, target_weight: '0.8' },
        ],
      },
    },
    rebalance: {
      cadence: 'QUARTERLY',
      drift_tolerance_weight: '0.05',
      minimum_trade_value: '1000',
      cash_reserve_weight: '0',
    },
    execution: {
      evidence: 'DAILY_RAW_OHLC',
      fill_policy: 'NEXT_SESSION_CONSERVATIVE_LIMIT',
      limit_buffer_weight: '0.001',
      max_participation_weight: '0.2',
      max_order_notional: null,
      short_selling: false,
      leverage: false,
      fractional_orders: false,
    },
    data_policy: {
      adjustment: 'RAW_WITH_VERSIONED_CORPORATE_ACTIONS',
      missing_data: 'FAIL_CLOSED',
      point_in_time_listings: true,
      corporate_actions_required: true,
    },
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// Test 1: Session on 2025-01-08 should use Q2 filing (PAT +16.5% >= 10%)
// ═══════════════════════════════════════════════════════════════════════════════
function testJan08ThenBranch() {
  console.log('Test: Jan 08 session uses Q2 filing (PAT +16.5% >= 10%) → THEN branch');
  
  const bars: ResearchDailyBar[] = [
    // Warmup session (2025-01-06)
    {
      listing_id: TCS_LISTING_ID,
      trade_date: '2025-01-06',
      open: '4000',
      high: '4050',
      low: '3990',
      close: '4020',
      volume: 1000000,
      source_event_at: '2025-01-06T15:30:00+05:30',
      received_at: '2025-01-06T15:45:00+05:30',
      source_revision: 0,
      quality_flags: [],
    },
    {
      listing_id: INFY_LISTING_ID,
      trade_date: '2025-01-06',
      open: '1500',
      high: '1520',
      low: '1495',
      close: '1510',
      volume: 500000,
      source_event_at: '2025-01-06T15:30:00+05:30',
      received_at: '2025-01-06T15:45:00+05:30',
      source_revision: 0,
      quality_flags: [],
    },
    // Decision session (2025-01-08)
    {
      listing_id: TCS_LISTING_ID,
      trade_date: '2025-01-08',
      open: '4025',
      high: '4080',
      low: '4020',
      close: '4060',
      volume: 1100000,
      source_event_at: '2025-01-08T15:30:00+05:30',
      received_at: '2025-01-08T15:45:00+05:30',
      source_revision: 0,
      quality_flags: [],
    },
    {
      listing_id: INFY_LISTING_ID,
      trade_date: '2025-01-08',
      open: '1515',
      high: '1530',
      low: '1510',
      close: '1525',
      volume: 520000,
      source_event_at: '2025-01-08T15:30:00+05:30',
      received_at: '2025-01-08T15:45:00+05:30',
      source_revision: 0,
      quality_flags: [],
    },
  ];

  const prepared = buildMockResearchRelease('2025-01-08', '2025-01-10', bars);
  
  // Attach financial filings to the prepared release
  (prepared as any).financialFilingsByListing = new Map([
    [TCS_LISTING_ID, [TCS_Q2_FY25_FILING, TCS_Q3_FY25_FILING]],
  ]);
  
  const strategy = buildFundamentalConditionalStrategy();
  const listingIds = requiredConditionalListings(strategy);
  assert.equal(listingIds.size, 2, 'Strategy requires TCS and INFY listings');
  assert.ok(listingIds.has(TCS_LISTING_ID), 'Strategy requires TCS listing');
  assert.ok(listingIds.has(INFY_LISTING_ID), 'Strategy requires INFY listing');
  
  // Decision on Jan 08 at 08:30 IST
  const decisionAt = '2025-01-08T08:30:00+05:30';
  const evidenceDate = '2025-01-06'; // Warmup session
  
  const result = evaluateConditionalAllocation(strategy, prepared, evidenceDate, decisionAt);
  
  // Should take THEN branch (TCS 70%, INFY 30%) because Q2 filing shows +16.5% >= 10%
  assert.ok(result.path.includes('if-tcs-pat-growth:then'), 'Should take THEN branch on Jan 08');
  assert.equal(result.assets.length, 2, 'Should have 2 assets in allocation');
  
  const tcsAlloc = result.assets.find(a => a.listing_id === TCS_LISTING_ID);
  const infyAlloc = result.assets.find(a => a.listing_id === INFY_LISTING_ID);
  
  assert.ok(tcsAlloc, 'TCS should be in allocation');
  assert.ok(infyAlloc, 'INFY should be in allocation');
  assert.equal(new Decimal(tcsAlloc!.target_weight).toString(), '0.7', 'TCS should have 70% weight');
  assert.equal(new Decimal(infyAlloc!.target_weight).toString(), '0.3', 'INFY should have 30% weight');
  
  // Verify comparison details
  assert.equal(result.comparisons.length, 1, 'Should have 1 comparison');
  const comparison = result.comparisons[0];
  assert.equal(comparison.nodeId, 'if-tcs-pat-growth');
  assert.equal(comparison.condition.type, 'quarterly_financial_metric');
  assert.equal(comparison.result, true, 'Condition should evaluate to true');
  assert.equal(comparison.close, '16.5', 'Metric value should be 16.5% from Q2 filing');
  assert.equal(comparison.average, '10', 'Threshold should be 10%');
  assert.equal(comparison.evidence_hashes.length, 1, 'Should have 1 evidence hash');
  assert.equal(comparison.evidence_hashes[0], TCS_Q2_FY25_FILING.source_evidence_hash);
  
  console.log('✓ PASS: Jan 08 session correctly uses Q2 filing and takes THEN branch\n');
}

// ═══════════════════════════════════════════════════════════════════════════════
// Test 2: Session on 2025-01-12 should use Q3 filing (PAT +8.2% < 10%)
// ═══════════════════════════════════════════════════════════════════════════════
function testJan12ElseBranch() {
  console.log('Test: Jan 12 session uses Q3 filing (PAT +8.2% < 10%) → ELSE branch');
  
  const bars: ResearchDailyBar[] = [
    // Warmup session (2025-01-10)
    {
      listing_id: TCS_LISTING_ID,
      trade_date: '2025-01-10',
      open: '4080',
      high: '4120',
      low: '4070',
      close: '4100',
      volume: 1050000,
      source_event_at: '2025-01-10T15:30:00+05:30',
      received_at: '2025-01-10T15:45:00+05:30',
      source_revision: 0,
      quality_flags: [],
    },
    {
      listing_id: INFY_LISTING_ID,
      trade_date: '2025-01-10',
      open: '1525',
      high: '1540',
      low: '1520',
      close: '1535',
      volume: 510000,
      source_event_at: '2025-01-10T15:30:00+05:30',
      received_at: '2025-01-10T15:45:00+05:30',
      source_revision: 0,
      quality_flags: [],
    },
    // Decision session (2025-01-12)
    {
      listing_id: TCS_LISTING_ID,
      trade_date: '2025-01-12',
      open: '4105',
      high: '4150',
      low: '4095',
      close: '4120',
      volume: 980000,
      source_event_at: '2025-01-12T15:30:00+05:30',
      received_at: '2025-01-12T15:45:00+05:30',
      source_revision: 0,
      quality_flags: [],
    },
    {
      listing_id: INFY_LISTING_ID,
      trade_date: '2025-01-12',
      open: '1530',
      high: '1545',
      low: '1525',
      close: '1540',
      volume: 495000,
      source_event_at: '2025-01-12T15:30:00+05:30',
      received_at: '2025-01-12T15:45:00+05:30',
      source_revision: 0,
      quality_flags: [],
    },
  ];

  const prepared = buildMockResearchRelease('2025-01-12', '2025-01-13', bars);
  
  // Attach financial filings to the prepared release
  (prepared as any).financialFilingsByListing = new Map([
    [TCS_LISTING_ID, [TCS_Q2_FY25_FILING, TCS_Q3_FY25_FILING]],
  ]);
  
  const strategy = buildFundamentalConditionalStrategy();
  
  // Decision on Jan 12 at 08:30 IST
  // Q3 filing was published on Jan 10 at 17:30 IST, so it's available
  const decisionAt = '2025-01-12T08:30:00+05:30';
  const evidenceDate = '2025-01-10'; // Warmup session
  
  const result = evaluateConditionalAllocation(strategy, prepared, evidenceDate, decisionAt);
  
  // Should take ELSE branch (TCS 20%, INFY 80%) because Q3 filing shows +8.2% < 10%
  assert.ok(result.path.includes('if-tcs-pat-growth:else'), 'Should take ELSE branch on Jan 12');
  assert.equal(result.assets.length, 2, 'Should have 2 assets in allocation');
  
  const tcsAlloc = result.assets.find(a => a.listing_id === TCS_LISTING_ID);
  const infyAlloc = result.assets.find(a => a.listing_id === INFY_LISTING_ID);
  
  assert.ok(tcsAlloc, 'TCS should be in allocation');
  assert.ok(infyAlloc, 'INFY should be in allocation');
  assert.equal(new Decimal(tcsAlloc!.target_weight).toString(), '0.2', 'TCS should have 20% weight');
  assert.equal(new Decimal(infyAlloc!.target_weight).toString(), '0.8', 'INFY should have 80% weight');
  
  // Verify comparison details
  assert.equal(result.comparisons.length, 1, 'Should have 1 comparison');
  const comparison = result.comparisons[0];
  assert.equal(comparison.nodeId, 'if-tcs-pat-growth');
  assert.equal(comparison.condition.type, 'quarterly_financial_metric');
  assert.equal(comparison.result, false, 'Condition should evaluate to false');
  assert.equal(comparison.close, '8.2', 'Metric value should be 8.2% from Q3 filing');
  assert.equal(comparison.average, '10', 'Threshold should be 10%');
  assert.equal(comparison.evidence_hashes.length, 1, 'Should have 1 evidence hash');
  assert.equal(comparison.evidence_hashes[0], TCS_Q3_FY25_FILING.source_evidence_hash);
  
  console.log('✓ PASS: Jan 12 session correctly uses Q3 filing and takes ELSE branch\n');
}

// ═══════════════════════════════════════════════════════════════════════════════
// Test 3: Point-in-time isolation - future filing should be rejected
// ═══════════════════════════════════════════════════════════════════════════════
function testPointInTimeIsolation() {
  console.log('Test: Point-in-time isolation rejects future filing');
  
  const bars: ResearchDailyBar[] = [
    // Warmup session (2025-01-06)
    {
      listing_id: TCS_LISTING_ID,
      trade_date: '2025-01-06',
      open: '4000',
      high: '4050',
      low: '3990',
      close: '4020',
      volume: 1000000,
      source_event_at: '2025-01-06T15:30:00+05:30',
      received_at: '2025-01-06T15:45:00+05:30',
      source_revision: 0,
      quality_flags: [],
    },
    {
      listing_id: INFY_LISTING_ID,
      trade_date: '2025-01-06',
      open: '1500',
      high: '1520',
      low: '1495',
      close: '1510',
      volume: 500000,
      source_event_at: '2025-01-06T15:30:00+05:30',
      received_at: '2025-01-06T15:45:00+05:30',
      source_revision: 0,
      quality_flags: [],
    },
  ];

  const prepared = buildMockResearchRelease('2025-01-08', '2025-01-10', bars);
  
  // Attach ONLY the future Q3 filing (published Jan 10, but decision is Jan 8)
  const futureFiling = {
    period_end_date: '2024-12-31',
    published_at: '2025-01-10T12:00:00+05:30', // Published AFTER decision
    metrics: {
      YOY_NET_PROFIT_GROWTH_PCT: '25.0', // Attractive but not yet available
    },
    source_evidence_hash: 'sha256:c1d2e3f4a5b67890abcdef1234567890abcdef1234567890abcdef1234567890',
  };
  
  (prepared as any).financialFilingsByListing = new Map([
    [TCS_LISTING_ID, [futureFiling]],
  ]);
  
  const strategy = buildFundamentalConditionalStrategy();
  
  // Decision on Jan 08 at 08:30 IST - before the future filing
  const decisionAt = '2025-01-08T08:30:00+05:30';
  const evidenceDate = '2025-01-06';
  
  // Should throw because no filing was published before decisionAt
  assert.throws(
    () => evaluateConditionalAllocation(strategy, prepared, evidenceDate, decisionAt),
    (err: Error) => {
      assert.ok(err.message.includes('CONDITIONAL_FINANCIAL_FILING_REQUIRED'), 
        `Error should indicate missing filing, got: ${err.message}`);
      return true;
    },
    'Should throw CONDITIONAL_FINANCIAL_FILING_REQUIRED for future filing'
  );
  
  console.log('✓ PASS: Point-in-time isolation correctly rejects future filing\n');
}

// ═══════════════════════════════════════════════════════════════════════════════
// Test 4: Verify listing resolution from conditional strategy
// ═══════════════════════════════════════════════════════════════════════════════
function testListingResolution() {
  console.log('Test: Verify listing resolution from conditional strategy');
  
  const strategy = buildFundamentalConditionalStrategy();
  const listingIds = requiredConditionalListings(strategy);
  
  // Should extract TCS (condition) + TCS + INFY (allocations)
  assert.equal(listingIds.size, 2, 'Should extract 2 unique listing IDs');
  assert.ok(listingIds.has(TCS_LISTING_ID), 'Should include TCS listing');
  assert.ok(listingIds.has(INFY_LISTING_ID), 'Should include INFY listing');
  
  console.log('✓ PASS: Listing resolution correctly extracts unique listings\n');
}

// ═══════════════════════════════════════════════════════════════════════════════
// Test 5: Multiple metrics work correctly
// ═══════════════════════════════════════════════════════════════════════════════
function testMultipleMetrics() {
  console.log('Test: Multiple financial metrics work correctly');
  
  const bars: ResearchDailyBar[] = [
    {
      listing_id: TCS_LISTING_ID,
      trade_date: '2025-01-06',
      open: '4000',
      high: '4050',
      low: '3990',
      close: '4020',
      volume: 1000000,
      source_event_at: '2025-01-06T15:30:00+05:30',
      received_at: '2025-01-06T15:45:00+05:30',
      source_revision: 0,
      quality_flags: [],
    },
    {
      listing_id: INFY_LISTING_ID,
      trade_date: '2025-01-06',
      open: '1500',
      high: '1520',
      low: '1495',
      close: '1510',
      volume: 500000,
      source_event_at: '2025-01-06T15:30:00+05:30',
      received_at: '2025-01-06T15:45:00+05:30',
      source_revision: 0,
      quality_flags: [],
    },
  ];

  const prepared = buildMockResearchRelease('2025-01-08', '2025-01-10', bars);
  
  // Test YOY_REVENUE_GROWTH_PCT
  const revenueStrategy = conditionalPortfolioStrategySchema.parse({
    schema_version: INDIA_CONDITIONAL_PORTFOLIO_IR_VERSION,
    portfolio_id: PORTFOLIO_ID,
    strategy_id: STRATEGY_ID,
    strategy_revision: 1,
    base_currency: 'INR',
    root: {
      type: 'if',
      id: 'if-tcs-revenue-growth',
      condition: {
        type: 'quarterly_financial_metric',
        listing_id: TCS_LISTING_ID,
        metric: 'YOY_REVENUE_GROWTH_PCT',
        operator: 'GTE',
        threshold: '10',
      },
      then: {
        type: 'allocation',
        id: 'alloc-revenue-then',
        assets: [
          { listing_id: TCS_LISTING_ID, target_weight: '0.6' },
          { listing_id: INFY_LISTING_ID, target_weight: '0.4' },
        ],
      },
      else: {
        type: 'allocation',
        id: 'alloc-revenue-else',
        assets: [
          { listing_id: TCS_LISTING_ID, target_weight: '0.3' },
          { listing_id: INFY_LISTING_ID, target_weight: '0.7' },
        ],
      },
    },
    rebalance: {
      cadence: 'QUARTERLY',
      drift_tolerance_weight: '0.05',
      minimum_trade_value: '1000',
      cash_reserve_weight: '0',
    },
    execution: {
      evidence: 'DAILY_RAW_OHLC',
      fill_policy: 'NEXT_SESSION_CONSERVATIVE_LIMIT',
      limit_buffer_weight: '0.001',
      max_participation_weight: '0.2',
      max_order_notional: null,
      short_selling: false,
      leverage: false,
      fractional_orders: false,
    },
    data_policy: {
      adjustment: 'RAW_WITH_VERSIONED_CORPORATE_ACTIONS',
      missing_data: 'FAIL_CLOSED',
      point_in_time_listings: true,
      corporate_actions_required: true,
    },
  });
  
  (prepared as any).financialFilingsByListing = new Map([
    [TCS_LISTING_ID, [TCS_Q2_FY25_FILING]],
  ]);
  
  const decisionAt = '2025-01-08T08:30:00+05:30';
  const evidenceDate = '2025-01-06';
  
  const result = evaluateConditionalAllocation(revenueStrategy, prepared, evidenceDate, decisionAt);
  
  // Q2 shows revenue growth of 12.3%, which is >= 10%
  assert.ok(result.path.includes('if-tcs-revenue-growth:then'), 'Should take THEN branch for revenue');
  assert.equal(result.comparisons[0].close, '12.3', 'Should use revenue metric value');
  assert.equal(result.comparisons[0].average, '10', 'Should use revenue threshold');
  
  console.log('✓ PASS: Multiple financial metrics work correctly\n');
}

// ═══════════════════════════════════════════════════════════════════════════════
// Run all tests
// ═══════════════════════════════════════════════════════════════════════════════
console.log('\n═══════════════════════════════════════════════════════════════════════════');
console.log('Conditional Financial Portfolio Test Suite');
console.log('═══════════════════════════════════════════════════════════════════════════\n');

testListingResolution();
testJan08ThenBranch();
testJan12ElseBranch();
testPointInTimeIsolation();
testMultipleMetrics();

console.log('═══════════════════════════════════════════════════════════════════════════');
console.log('All 5 conditional financial portfolio tests passed.');
console.log('═══════════════════════════════════════════════════════════════════════════\n');
