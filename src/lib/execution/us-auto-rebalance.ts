import { createHash } from 'node:crypto';
import { sendViaSES } from '@/lib/aws-ses-sender';
import { createStableOrderIntentId } from '@/lib/execution-idempotency';
import { assertSystemNotHalted, recordRebalanceAuditEvent } from '@/lib/portfolio/system-guard';
import { createServiceClient } from '@/lib/supabase/service';
import { canonicalJson } from './canonical-json';
import { executeUsAsyncRebalance, type AsyncRebalanceOutput } from './us-async-rebalancer';
import { hashUsPortfolioContract } from './us-portfolio-contract-hash';
import { parseUsPortfolioContract, type UsPortfolioContract } from './us-portfolio-contract';
import { rebalancePlanHash } from './us-paper-rebalance';
import { checkUsMarketSession, type UsSessionCheckResult } from './us-session-guard';
import {
  getUsBrokerAdapter,
  type UsBrokerDecisionQuote,
  type UsExecutableBrokerId,
} from './us-broker-adapter';
import {
  requireVerifiedUsBroker,
  type UsExecutionEnvironment,
  type VerifiedUsBroker,
} from './us-broker-verification';

export interface UsAutoRebalancePortfolio {
  id: string;
  userId: string;
  name: string;
  environment: UsExecutionEnvironment;
  /** Broker that owns this portfolio. Never inferred from a default. */
  broker: UsExecutableBrokerId;
  contract: UsPortfolioContract;
  lastRebalanceAt: string | null;
}

/**
 * Broker-neutral snapshot of the user's own connected account.
 *
 * Every field is read through the `UsBrokerExecutionAdapter` contract so a
 * portfolio can be executed through Alpaca, Schwab, or Tradier without a
 * broker-specific code path.
 */
export interface UsAutoRebalanceSnapshot {
  environment: UsExecutionEnvironment;
  broker: UsExecutableBrokerId;
  account: {
    accountId: string;
    equity: number;
    cash: number;
    buyingPower: number;
    nonMarginableBuyingPower: number;
    tradingBlocked: boolean;
    accountType: string;
    daytradeCount: number;
    patternDayTrader: boolean;
    multiplier: number;
  };
  positions: Array<{ symbol: string; quantity: number; marketValue: number }>;
  openOrders: Array<{
    id: string;
    clientOrderId: string;
    symbol: string;
    side: string;
    quantity: number | null;
    status: string;
  }>;
}

export interface UsAutoRebalanceAdapter {
  getSnapshot(): Promise<UsAutoRebalanceSnapshot>;
  getDecisionQuotes(symbols: string[], feed?: 'sip' | 'iex'): Promise<UsBrokerDecisionQuote[]>;
}

export interface UsTargetDeltaOrder {
  symbol: string;
  side: 'buy' | 'sell';
  quantity: number;
  currentQuantity: number;
  targetQuantity: number;
  decisionPrice: number;
  currentValue: number;
  targetValue: number;
  deltaValue: number;
  estimatedNotional: number;
  currentWeightPct: number;
  targetWeightPct: number;
  driftPct: number;
}

export interface UsAutoRebalanceResult {
  scanned: number;
  executed: number;
  skipped: number;
  errors: number;
  notificationsFailed: number;
  marketClosed: boolean;
}

export interface UsAutoRebalanceDependencies {
  now(): Date;
  assertSystemNotHalted(scopes: Array<'GLOBAL' | 'US'>): Promise<void>;
  checkUsMarketSession(now: Date): UsSessionCheckResult;
  listPortfolios(): Promise<UsAutoRebalancePortfolio[]>;
  createAdapter(portfolio: UsAutoRebalancePortfolio): UsAutoRebalanceAdapter;
  reserveDailyRun(input: {
    portfolioId: string;
    userId: string;
    tradingDate: string;
    environment: UsExecutionEnvironment;
  }): Promise<{ id: string } | null>;
  persistBatch(input: {
    portfolio: UsAutoRebalancePortfolio;
    tradingDate: string;
    snapshot: UsAutoRebalanceSnapshot;
    quotes: UsBrokerDecisionQuote[];
    orders: UsTargetDeltaOrder[];
    now: Date;
  }): Promise<{ batchId: string; planId: string; planHash: string; stateVersion: number }>;
  execute(input: {
    userId: string;
    planId: string;
    planHash: string;
    stateVersion: number;
    mode: UsExecutionEnvironment;
    broker: UsExecutableBrokerId;
  }): Promise<AsyncRebalanceOutput>;
  getUserEmail(userId: string): Promise<string | null>;
  sendEmail(input: {
    to: string;
    portfolioName: string;
    environment: UsExecutionEnvironment;
    status: 'COMPLETED' | 'SELL_IN_FLIGHT';
    orderCount: number;
    totalNotional: number;
    runId: string;
  }): Promise<{ success: boolean; error?: string; messageId?: string }>;
  recordAudit(input: {
    runId: string;
    userId: string;
    eventType:
      | 'PROPOSAL_GENERATED'
      | 'REBALANCE_COMPLETED'
      | 'NEEDS_RECOVERY'
      | 'STAGE_1_SELL_SUBMITTED'
      | 'REBALANCE_NOTIFICATION_FAILED';
    payload: Record<string, unknown>;
  }): Promise<void>;
  updateRun(input: { runId: string; status: string; details?: Record<string, unknown> }): Promise<void>;
  updatePortfolio(input: { portfolioId: string; lastRebalanceAt: string }): Promise<void>;
}

const CADENCE_DAYS: Record<UsPortfolioContract['rebalance']['cadence'], number> = {
  MONTHLY: 30,
  QUARTERLY: 90,
};

export function usTradingDate(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function isUsPortfolioDue(input: {
  contract: UsPortfolioContract;
  lastRebalanceAt: string | null;
  maxDriftPct: number;
  now: Date;
}): boolean {
  const cadenceDue = !input.lastRebalanceAt ||
    input.now.getTime() - new Date(input.lastRebalanceAt).getTime() >= CADENCE_DAYS[input.contract.rebalance.cadence] * 86_400_000;
  const threshold = input.contract.rebalance.drift_threshold_pct;
  const driftDue = threshold != null && input.maxDriftPct >= threshold;
  return cadenceDue || driftDue;
}

/** Computes live allocation drift and whole-share target-delta orders. */
export function computeUsTargetDeltaOrders(input: {
  equity: number;
  contract: UsPortfolioContract;
  positions: Array<{ symbol: string; quantity: number }>;
  quotes: UsBrokerDecisionQuote[];
}): { orders: UsTargetDeltaOrder[]; maxDriftPct: number; actualWeights: Record<string, number> } {
  const equity = Number(input.equity);
  if (!Number.isFinite(equity) || equity <= 0) {
    throw new Error('BROKER_EQUITY_INVALID: A positive live broker account equity is required.');
  }
  const quoteBySymbol = new Map(input.quotes.map((quote) => [quote.symbol.toUpperCase(), quote]));
  const positionBySymbol = new Map(input.positions.map((position) => [position.symbol.toUpperCase(), position.quantity]));
  const targetBySymbol = new Map(
    input.contract.assets.map((asset) => [asset.instrument_id.slice(3).toUpperCase(), asset.target_weight]),
  );
  const symbols = [...new Set([...targetBySymbol.keys(), ...positionBySymbol.keys()])].sort();
  const investable = equity * (1 - input.contract.sizing.cash_reserve_pct / 100);
  const actualWeights: Record<string, number> = {};
  const orders: UsTargetDeltaOrder[] = [];

  for (const symbol of symbols) {
    const quote = quoteBySymbol.get(symbol);
    if (!quote) {
      throw new Error(`PRICE_EVIDENCE_REQUIRED: ${symbol} has no current decision quote.`);
    }
    const currentQuantity = positionBySymbol.get(symbol) || 0;
    const targetWeight = targetBySymbol.get(symbol) || 0;
    const currentValue = currentQuantity * quote.bid;
    const targetValue = investable * targetWeight;
    const currentWeightPct = (currentValue / equity) * 100;
    const targetWeightPct = targetWeight * 100;
    const driftPct = currentWeightPct - targetWeightPct;
    actualWeights[symbol] = currentWeightPct;

    const targetQuantity = targetWeight === 0 ? 0 : Math.floor(targetValue / quote.ask);
    const quantityDelta = targetQuantity - currentQuantity;
    if (quantityDelta === 0) continue;

    const side = quantityDelta > 0 ? 'buy' : 'sell';
    const decisionPrice = side === 'buy' ? quote.ask : quote.bid;
    const estimatedNotional = Math.abs(quantityDelta) * decisionPrice;
    if (estimatedNotional < input.contract.sizing.minimum_trade_usd) {
      if (targetQuantity === 0 && currentQuantity > 0) {
        throw new Error(`MINIMUM_TRADE_REQUIRES_LIQUIDATION_REVIEW: ${symbol} must be liquidated but is below the minimum trade size.`);
      }
      continue;
    }

    orders.push({
      symbol,
      side,
      quantity: Math.abs(quantityDelta),
      currentQuantity,
      targetQuantity,
      decisionPrice,
      currentValue,
      targetValue,
      deltaValue: targetValue - currentValue,
      estimatedNotional,
      currentWeightPct,
      targetWeightPct,
      driftPct,
    });
  }

  return {
    orders,
    maxDriftPct: Math.max(0, ...symbols.map((symbol) => Math.abs(actualWeights[symbol] - (targetBySymbol.get(symbol) || 0) * 100))),
    actualWeights,
  };
}

/** US brokers with a reviewed execution adapter that can execute a rebalance. */
const EXECUTABLE_US_BROKERS: ReadonlySet<string> = new Set(['ALPACA', 'SCHWAB', 'TRADIER', 'PUBLIC']);

function executableUsBroker(value: unknown): UsExecutableBrokerId | null {
  const normalized = String(value || '').trim().toUpperCase();
  return EXECUTABLE_US_BROKERS.has(normalized) ? (normalized as UsExecutableBrokerId) : null;
}

function defaultListPortfolios(): Promise<UsAutoRebalancePortfolio[]> {
  const service = createServiceClient();
  return Promise.all([
    service
      .from('us_auto_rebalance_portfolios')
      .select('id,user_id,name,environment,portfolio_contract,last_rebalance_at,status')
      .eq('status', 'ACTIVE'),
    service
      .from('broker_accounts')
      .select('user_id,broker_name,broker_metadata,is_active')
      .in('broker_name', [...EXECUTABLE_US_BROKERS])
      .eq('is_active', true),
  ]).then(([portfolioResult, accountResult]) => {
    if (portfolioResult.error) throw portfolioResult.error;
    if (accountResult.error) throw accountResult.error;

    // A user's connected accounts are grouped by user so the broker that owns
    // a portfolio is resolved from real broker evidence, never assumed.
    const accountsByUser = new Map<string, any[]>();
    for (const account of accountResult.data || []) {
      const key = String(account.user_id);
      const existing = accountsByUser.get(key);
      if (existing) existing.push(account);
      else accountsByUser.set(key, [account]);
    }

    const portfolios: UsAutoRebalancePortfolio[] = [];
    for (const row of portfolioResult.data || []) {
      const candidates = (accountsByUser.get(String(row.user_id)) || [])
        .map((account) => ({ account, broker: executableUsBroker(account.broker_name) }))
        .filter((candidate): candidate is { account: any; broker: UsExecutableBrokerId } => candidate.broker !== null);
      if (candidates.length === 0) continue;

      // Only a single connected account may own a portfolio. An ambiguous
      // account set fails closed instead of guessing a broker.
      const owners = candidates.filter((candidate) => {
        const candidateMetadata = candidate.account.broker_metadata || {};
        const candidateEnvironment: UsExecutionEnvironment = candidateMetadata.is_paper === true ? 'PAPER' : 'LIVE';
        return candidateEnvironment === row.environment;
      });
      if (owners.length !== 1) continue;

      const ownerMetadata = owners[0].account.broker_metadata || {};
      if (ownerMetadata.auto_execution_enabled !== true) continue;
      if (row.environment === 'LIVE' && ownerMetadata.live_execution_confirmed !== true) continue;
      try {
        const contract = parseUsPortfolioContract(row.portfolio_contract);
        if (contract.portfolio_id !== row.id) continue;
        portfolios.push({
          id: row.id,
          userId: row.user_id,
          name: row.name || 'US Portfolio',
          environment: row.environment,
          broker: owners[0].broker,
          contract,
          lastRebalanceAt: row.last_rebalance_at || null,
        });
      } catch {
        // Invalid contracts are not executable and are intentionally omitted.
      }
    }
    return portfolios;
  });
}

async function defaultReserveDailyRun(input: {
  portfolioId: string;
  userId: string;
  tradingDate: string;
  environment: UsExecutionEnvironment;
}): Promise<{ id: string } | null> {
  const { data, error } = await createServiceClient()
    .from('us_auto_rebalance_runs')
    .insert({
      portfolio_id: input.portfolioId,
      user_id: input.userId,
      trading_date: input.tradingDate,
      environment: input.environment,
      status: 'RESERVED',
    })
    .select('id')
    .maybeSingle();
  if (error) {
    if (error.code === '23505') return null;
    throw error;
  }
  if (!data?.id) throw new Error('AUTO_REBALANCE_RESERVATION_UNAVAILABLE: The daily reservation was not confirmed.');
  return { id: data.id };
}

/**
 * Broker-neutral adapter for the standing auto-rebalance sweep.
 *
 * Every read is resolved through the reviewed `UsBrokerExecutionAdapter` of the
 * broker that owns the portfolio, so a LIVE Schwab portfolio is never read
 * through an Alpaca code path and vice versa.
 */
class BrokerNeutralAutoRebalanceAdapter implements UsAutoRebalanceAdapter {
  private verifiedPromise?: Promise<VerifiedUsBroker>;

  constructor(
    private readonly userId: string,
    private readonly environment: UsExecutionEnvironment,
    private readonly broker: UsExecutableBrokerId,
  ) {}

  private async verified(): Promise<VerifiedUsBroker> {
    if (!this.verifiedPromise) {
      this.verifiedPromise = requireVerifiedUsBroker(this.userId, this.broker, this.environment);
    }
    const verified = await this.verifiedPromise;
    if (verified.environment !== this.environment) {
      throw new Error(
        `BROKER_ENVIRONMENT_MISMATCH: portfolio expects ${this.environment}, but the connected account is ${verified.environment}.`,
      );
    }
    if (verified.broker !== this.broker) {
      throw new Error(
        `BROKER_MISMATCH: portfolio expects ${this.broker}, but the connected account is ${verified.broker}.`,
      );
    }
    return verified;
  }

  async getSnapshot(): Promise<UsAutoRebalanceSnapshot> {
    const verified = await this.verified();
    const adapter = getUsBrokerAdapter(verified.broker);
    const [account, positions, openOrders] = await Promise.all([
      adapter.getAccountState(verified.credentials),
      adapter.getPositions(verified.credentials),
      adapter.getOpenOrders(verified.credentials),
    ]);

    if (account.tradingBlocked) {
      throw new Error(`BROKER_TRADING_BLOCKED: ${verified.broker} reports that trading is blocked on this account.`);
    }

    return {
      environment: verified.environment,
      broker: verified.broker,
      account: {
        accountId: verified.accountId,
        equity: account.equity,
        cash: account.cash,
        buyingPower: account.buyingPower,
        nonMarginableBuyingPower: account.nonMarginableBuyingPower ?? account.cash,
        tradingBlocked: account.tradingBlocked,
        accountType: account.accountType,
        daytradeCount: account.daytradeCount,
        patternDayTrader: account.patternDayTrader,
        multiplier: account.multiplier,
      },
      positions: positions.map((position) => ({
        symbol: position.symbol,
        quantity: position.quantity,
        marketValue: position.marketValue,
      })),
      openOrders: openOrders.map((order) => ({
        id: order.id,
        clientOrderId: order.clientOrderId,
        symbol: order.symbol,
        side: order.side,
        quantity: order.quantity,
        status: order.status,
      })),
    };
  }

  /** Fetches fresh bid/ask evidence from the user's own entitled broker feed. */
  async getDecisionQuotes(symbols: string[], feed: 'sip' | 'iex' = 'iex'): Promise<UsBrokerDecisionQuote[]> {
    const verified = await this.verified();
    const adapter = getUsBrokerAdapter(verified.broker);
    const uniqueSymbols = [...new Set(symbols.map((symbol) => symbol.trim().toUpperCase()).filter(Boolean))].sort();
    const quotes: UsBrokerDecisionQuote[] = [];
    for (const symbol of uniqueSymbols) {
      quotes.push(await adapter.getDecisionQuote(verified.credentials, symbol, feed));
    }
    return quotes;
  }
}

async function defaultPersistBatch(input: {
  portfolio: UsAutoRebalancePortfolio;
  tradingDate: string;
  snapshot: UsAutoRebalanceSnapshot;
  quotes: UsBrokerDecisionQuote[];
  orders: UsTargetDeltaOrder[];
  now: Date;
}) {
  const { portfolio, snapshot, quotes, orders, now, tradingDate } = input;
  const expiresAt = new Date(now.getTime() + 5 * 60_000).toISOString();
  const planId = `plan-${createHash('sha256').update(canonicalJson({
    portfolioId: portfolio.id,
    tradingDate,
    environment: portfolio.environment,
    broker: portfolio.broker,
    orders: orders.map((order) => ({ symbol: order.symbol, side: order.side, quantity: order.quantity })),
  }), 'utf8').digest('hex').slice(0, 32)}`;
  const legs = orders.map((order) => {
    const identity = canonicalJson({
      portfolioId: portfolio.id,
      tradingDate,
      broker: portfolio.broker,
      symbol: order.symbol,
      side: order.side,
      quantity: order.quantity,
    });
    return {
      instrument_id: `US:${order.symbol}`,
      symbol: order.symbol,
      side: order.side,
      quantity: order.quantity,
      decision_price_usd: order.decisionPrice,
      estimated_notional_usd: order.estimatedNotional,
      current_quantity: order.currentQuantity,
      target_quantity: order.targetQuantity,
      client_order_id: createStableOrderIntentId('us-auto-rebalance', identity),
    };
  });
  const accountSnapshot = {
    account_id: snapshot.account.accountId,
    equity_usd: snapshot.account.equity,
    cash_usd: snapshot.account.cash,
    non_marginable_buying_power_usd: snapshot.account.nonMarginableBuyingPower,
    currency: 'USD',
    positions: snapshot.positions.map((position) => ({
      symbol: position.symbol,
      quantity: position.quantity,
      side: 'long',
      asset_class: 'us_equity',
    })),
    open_orders: snapshot.openOrders.map((order) => ({
      id: order.id,
      client_order_id: order.clientOrderId,
      symbol: order.symbol,
      side: order.side,
      qty: order.quantity,
      status: order.status,
    })),
  };
  const unsignedPlan = {
    schema_version: '1.0.0',
    plan_id: planId,
    user_id: portfolio.userId,
    environment: portfolio.environment,
    broker: portfolio.broker,
    account_snapshot: accountSnapshot,
    portfolio_contract: portfolio.contract,
    decision_quotes: quotes,
    decision_data_retrieved_at: now.toISOString(),
    legs,
    execution_stage: legs.some((leg) => leg.side === 'sell') ? 'SELLS_ONLY_THEN_REPREVIEW' : 'CASH_FUNDED_BUYS',
    approval: { required: true, status: 'PENDING', expires_at: expiresAt, plan_ttl_seconds: 300 },
  };
  const plan = { ...unsignedPlan, plan_hash: rebalancePlanHash(unsignedPlan) };
  const service = createServiceClient();
  const { data: batch, error } = await service.rpc('us_paper_rebalance_create_preview', {
    p_user_id: portfolio.userId,
    p_now: now.toISOString(),
    p_expires_at: expiresAt,
    p_plan: plan,
    p_plan_hash: plan.plan_hash,
    p_contract_hash: hashUsPortfolioContract(portfolio.contract),
    p_contract: portfolio.contract,
    p_legs: legs,
    p_execution_mode: portfolio.environment,
    p_broker: portfolio.broker,
  });
  if (error || !batch) throw new Error(error?.message || 'The idempotent rebalance batch could not be reserved.');

  const { data: approved, error: approvalError } = await service.rpc('us_auto_rebalance_approve', {
    p_user_id: portfolio.userId,
    p_plan_id: planId,
    p_plan_hash: plan.plan_hash,
    p_expected_version: batch.state_version,
    p_now: now.toISOString(),
  });
  if (approvalError || !approved) {
    throw new Error(approvalError?.message || 'Standing auto-execution approval could not be applied to the batch.');
  }
  return {
    batchId: approved.id,
    planId,
    planHash: plan.plan_hash,
    stateVersion: approved.state_version,
  };
}

async function defaultGetUserEmail(userId: string): Promise<string | null> {
  const result = await createServiceClient().auth.admin.getUserById(userId);
  return result?.data?.user?.email || null;
}

async function defaultSendEmail(input: Parameters<UsAutoRebalanceDependencies['sendEmail']>[0]) {
  const result = await sendViaSES({
    to: input.to,
    subject: `[US Auto-Rebalance ${input.status}] ${input.portfolioName}`,
    html: `<p>Your ${input.environment === 'LIVE' ? 'live' : 'paper'} US portfolio <strong>${input.portfolioName}</strong> rebalance is <strong>${input.status}</strong>.</p><p>Reserved order legs: ${input.orderCount}. Estimated notional: $${input.totalNotional.toFixed(2)}. Run ID: ${input.runId}.</p><p>Broker order acceptance is not a guarantee of fill. Review the portfolio dashboard for the latest broker evidence.</p>`,
    mailType: 'TRANSACTIONAL',
  });
  return { success: result.success, error: result.error, messageId: result.messageId };
}

const defaultDependencies: UsAutoRebalanceDependencies = {
  now: () => new Date(),
  assertSystemNotHalted: (scopes) => assertSystemNotHalted(scopes),
  checkUsMarketSession: (now) => checkUsMarketSession(now),
  listPortfolios: defaultListPortfolios,
  createAdapter: (portfolio) => new BrokerNeutralAutoRebalanceAdapter(
    portfolio.userId,
    portfolio.environment,
    portfolio.broker,
  ),
  reserveDailyRun: defaultReserveDailyRun,
  persistBatch: defaultPersistBatch,
  execute: (input) => executeUsAsyncRebalance(input),
  getUserEmail: defaultGetUserEmail,
  sendEmail: defaultSendEmail,
  recordAudit: async (input) => {
    await recordRebalanceAuditEvent({
      runId: input.runId,
      userId: input.userId,
      market: 'US',
      eventType: input.eventType,
      payload: input.payload,
    });
  },
  updateRun: async (input) => {
    await createServiceClient().from('us_auto_rebalance_runs').update({
      status: input.status,
      details: input.details || {},
      updated_at: new Date().toISOString(),
    }).eq('id', input.runId);
  },
  updatePortfolio: async (input) => {
    await createServiceClient().from('us_auto_rebalance_portfolios').update({
      last_rebalance_at: input.lastRebalanceAt,
      updated_at: new Date().toISOString(),
    }).eq('id', input.portfolioId);
  },
};

export async function sweepUsAutoRebalances(
  overrides: Partial<UsAutoRebalanceDependencies> = {},
): Promise<UsAutoRebalanceResult> {
  const dependencies = { ...defaultDependencies, ...overrides };
  const result: UsAutoRebalanceResult = {
    scanned: 0,
    executed: 0,
    skipped: 0,
    errors: 0,
    notificationsFailed: 0,
    marketClosed: false,
  };
  const now = dependencies.now();

  // Global safety and the US session gate run before any portfolio is read.
  await dependencies.assertSystemNotHalted(['GLOBAL', 'US']);
  const session = dependencies.checkUsMarketSession(now);
  if (!session.allowed) {
    result.marketClosed = true;
    result.skipped++;
    return result;
  }

  const portfolios = await dependencies.listPortfolios();
  result.scanned = portfolios.length;
  const tradingDate = usTradingDate(now);

  for (const portfolio of portfolios) {
    let runId: string | null = null;
    try {
      const adapter = dependencies.createAdapter(portfolio);
      const snapshot = await adapter.getSnapshot();
      const symbols = [...new Set([
        ...portfolio.contract.assets.map((asset) => asset.instrument_id.slice(3)),
        ...snapshot.positions.map((position) => position.symbol),
      ])];
      const quotes = await adapter.getDecisionQuotes(symbols);
      const delta = computeUsTargetDeltaOrders({
        equity: snapshot.account.equity,
        contract: portfolio.contract,
        positions: snapshot.positions,
        quotes,
      });

      if (!isUsPortfolioDue({
        contract: portfolio.contract,
        lastRebalanceAt: portfolio.lastRebalanceAt,
        maxDriftPct: delta.maxDriftPct,
        now,
      })) {
        result.skipped++;
        continue;
      }
      if (delta.orders.length === 0) {
        result.skipped++;
        continue;
      }

      const reservation = await dependencies.reserveDailyRun({
        portfolioId: portfolio.id,
        userId: portfolio.userId,
        tradingDate,
        environment: portfolio.environment,
      });
      if (!reservation) {
        result.skipped++;
        continue;
      }
      runId = reservation.id;

      const batch = await dependencies.persistBatch({
        portfolio,
        tradingDate,
        snapshot,
        quotes,
        orders: delta.orders,
        now,
      });
      await dependencies.recordAudit({
        runId,
        userId: portfolio.userId,
        eventType: 'PROPOSAL_GENERATED',
        payload: {
          portfolio_id: portfolio.id,
          batch_id: batch.batchId,
          plan_id: batch.planId,
          trading_date: tradingDate,
          environment: portfolio.environment,
          broker: portfolio.broker,
          max_drift_pct: delta.maxDriftPct,
          order_count: delta.orders.length,
        },
      });

      const execution = await dependencies.execute({
        userId: portfolio.userId,
        planId: batch.planId,
        planHash: batch.planHash,
        stateVersion: batch.stateVersion,
        mode: portfolio.environment,
        broker: portfolio.broker,
      });

      if (execution.status !== 'COMPLETED' && execution.status !== 'SELL_IN_FLIGHT') {
        await dependencies.recordAudit({
          runId,
          userId: portfolio.userId,
          eventType: 'NEEDS_RECOVERY',
          payload: { portfolio_id: portfolio.id, status: execution.status, message: execution.message },
        });
        await dependencies.updateRun({ runId, status: 'NEEDS_RECOVERY', details: { execution } });
        result.errors++;
        continue;
      }

      const totalNotional = delta.orders.reduce((sum, order) => sum + order.estimatedNotional, 0);
      await dependencies.updateRun({
        runId,
        status: execution.status,
        details: { execution, total_notional: totalNotional, order_count: delta.orders.length },
      });
      await dependencies.updatePortfolio({ portfolioId: portfolio.id, lastRebalanceAt: now.toISOString() });
      await dependencies.recordAudit({
        runId,
        userId: portfolio.userId,
        eventType: execution.status === 'COMPLETED' ? 'REBALANCE_COMPLETED' : 'STAGE_1_SELL_SUBMITTED',
        payload: { portfolio_id: portfolio.id, status: execution.status, broker: portfolio.broker, total_notional: totalNotional },
      });

      const email = await dependencies.getUserEmail(portfolio.userId);
      if (!email) {
        result.notificationsFailed++;
        await dependencies.recordAudit({
          runId,
          userId: portfolio.userId,
          eventType: 'REBALANCE_NOTIFICATION_FAILED',
          payload: { reason: 'No verified account email is available for the transactional summary.' },
        });
      } else {
        const notification = await dependencies.sendEmail({
          to: email,
          portfolioName: portfolio.name,
          environment: portfolio.environment,
          status: execution.status,
          orderCount: delta.orders.length,
          totalNotional,
          runId,
        });
        if (!notification.success) {
          result.notificationsFailed++;
          await dependencies.recordAudit({
            runId,
            userId: portfolio.userId,
            eventType: 'REBALANCE_NOTIFICATION_FAILED',
            payload: { reason: notification.error || 'SES did not confirm the transactional summary.' },
          });
        }
      }
      result.executed++;
    } catch (error) {
      result.errors++;
      const message = error instanceof Error ? error.message : String(error);
      if (runId) {
        await dependencies.recordAudit({
          runId,
          userId: portfolio.userId,
          eventType: 'NEEDS_RECOVERY',
          payload: { portfolio_id: portfolio.id, reason: message },
        });
        await dependencies.updateRun({ runId, status: 'FAILED', details: { error: message } });
      }
    }
  }

  return result;
}
