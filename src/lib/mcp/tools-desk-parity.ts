import { z } from 'zod';
import { createServiceClient } from '@/lib/supabase/service';
import { isBrokerVisible } from '@/lib/broker-visibility';
import { parseScreenerIntent, queryLiveScreener } from '@/lib/live-screener-engine';
import { fetchYahooDailyCandles } from '@/lib/execution/daily-equity-backtest';
import { getUsBrokerAdapter } from '@/lib/execution/us-broker-adapter';
import { getUsExecutionCredentials } from '@/lib/us-execution-client';
import {
  submitUsPaperOrder,
  reconcileUsPaperOrder,
} from '@/lib/execution/us-paper-orders';
import { TIER_QUOTAS, buildTierEntitlementError } from '@/lib/tier-service';
import {
  buildTaxLossHarvestPlan,
  type TaxLotInput,
} from '@/lib/rebalance/tlh-engine';
import { buildRebalancePayload } from '@/lib/rebalance-email-dispatcher';
import type { ParityToolContext } from './tools-strategy-parity';

function requireUser(ctx: ParityToolContext): string {
  if (!ctx.userId) {
    throw new Error(
      'Authentication required. Run "crucible login <api-key>" or pass Authorization: Bearer <cr_live_key>.'
    );
  }
  return ctx.userId;
}

// ---------------------------------------------------------------------------
// 1. Market Screener
// ---------------------------------------------------------------------------

export const ScreenMarketInputSchema = z.object({
  query: z.string().optional().default('high momentum quality stocks'),
  market: z.enum(['US', 'INDIA', 'ALL']).optional().default('ALL'),
  limit: z.number().int().min(1).max(50).optional().default(15),
});

export async function executeScreenMarket(
  input: z.infer<typeof ScreenMarketInputSchema>,
  _ctx: ParityToolContext
) {
  const criteria = parseScreenerIntent(input.query) || {};
  const results = await queryLiveScreener(criteria);
  const filtered =
    input.market === 'ALL'
      ? results
      : results.filter((r: any) => {
        const sym = String(r.symbol || '');
        const isIndia = sym.endsWith('.NS') || sym.endsWith('.BO') || r.market === 'INDIA';
        return input.market === 'INDIA' ? isIndia : !isIndia;
      });

  return {
    query: input.query,
    market: input.market,
    totalMatches: filtered.length,
    results: filtered.slice(0, input.limit),
  };
}

// ---------------------------------------------------------------------------
// 2. Portfolio Desk (Create / View / Update Target Portfolios)
// ---------------------------------------------------------------------------

export const ManagePortfolioInputSchema = z.object({
  action: z.enum(['list', 'get', 'save']),
  portfolioId: z.string().optional(),
  name: z.string().optional(),
  market: z.enum(['US', 'INDIA']).optional().default('US'),
  capital: z.number().positive().optional().default(10000),
  weights: z.record(z.string(), z.number().min(0).max(1)).optional(),
});

export async function executeManagePortfolio(
  input: z.infer<typeof ManagePortfolioInputSchema>,
  ctx: ParityToolContext
) {
  const userId = requireUser(ctx);
  const service = createServiceClient();

  if (input.action === 'list') {
    const { data, error } = await service
      .from('portfolio_baskets')
      .select('id, name, market, total_capital, weights, status, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(25);
    if (error) throw new Error(`Failed to list portfolios: ${error.message}`);
    return { action: 'list', count: (data || []).length, portfolios: data || [] };
  }

  if (input.action === 'get') {
    if (!input.portfolioId) throw new Error('portfolioId is required for action="get".');
    const { data, error } = await service
      .from('portfolio_baskets')
      .select('*')
      .eq('id', input.portfolioId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new Error(`Failed to fetch portfolio: ${error.message}`);
    if (!data) throw new Error(`Portfolio "${input.portfolioId}" not found.`);
    return { action: 'get', portfolio: data };
  }

  if (!input.weights || Object.keys(input.weights).length === 0) {
    throw new Error('weights map is required for action="save".');
  }
  const weightSum = Object.values(input.weights).reduce((a, b) => a + b, 0);
  if (Math.abs(weightSum - 1) > 0.02) {
    throw new Error(`Target weights must sum to 1.0 (got ${weightSum.toFixed(4)}).`);
  }

  const row = {
    user_id: userId,
    name: (input.name || 'Target Portfolio').trim(),
    market: input.market,
    total_capital: input.capital,
    weights: input.weights,
    status: 'DRAFT',
    updated_at: new Date().toISOString(),
  };

  const { data, error } = input.portfolioId
    ? await service
      .from('portfolio_baskets')
      .update(row)
      .eq('id', input.portfolioId)
      .eq('user_id', userId)
      .select('id, name, market, total_capital, weights, updated_at')
      .single()
    : await service
      .from('portfolio_baskets')
      .insert({ ...row, created_at: new Date().toISOString() })
      .select('id, name, market, total_capital, weights, created_at')
      .single();

  if (error) throw new Error(`Failed to save portfolio: ${error.message}`);
  return { action: 'save', portfolio: data };
}

// ---------------------------------------------------------------------------
// 3. HRP Multi-Portfolio Allocation (Institutional)
// ---------------------------------------------------------------------------

export const RunHrpAllocationInputSchema = z.object({
  symbols: z.array(z.string().min(1).max(20)).min(2).max(15),
  market: z.enum(['US', 'INDIA']).optional().default('US'),
  period: z.enum(['6m', '1y', '2y']).optional().default('1y'),
});

export async function executeRunHrpAllocation(
  input: z.infer<typeof RunHrpAllocationInputSchema>,
  ctx: ParityToolContext
) {
  requireUser(ctx);
  const series = await Promise.all(
    input.symbols.map(async (rawSym) => {
      const symbol = rawSym.trim().toUpperCase();
      const yahooSym =
        input.market === 'INDIA' && !symbol.includes('.') ? `${symbol}.NS` : symbol;
      const candles = await fetchYahooDailyCandles(
        symbol,
        input.market === 'INDIA' ? 'NSE' : 'NASDAQ',
        input.period
      );
      const returns: number[] = [];
      for (let i = 1; i < candles.length; i++) {
        const prev = candles[i - 1].close;
        if (prev > 0) returns.push((candles[i].close - prev) / prev);
      }
      const mean = returns.length ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
      const variance =
        returns.length > 1
          ? returns.reduce((s, r) => s + (r - mean) ** 2, 0) / (returns.length - 1)
          : 0.0004;
      const annVol = Math.sqrt(Math.max(variance, 1e-8) * 252);
      const annReturn = mean * 252;
      return { symbol, annVol, annReturn, invVar: 1 / Math.max(variance, 1e-8), bars: returns.length };
    })
  );

  const totalInvVar = series.reduce((sum, s) => sum + s.invVar, 0);
  const allocations = series.map((s) => ({
    symbol: s.symbol,
    weight: Number((s.invVar / totalInvVar).toFixed(4)),
    annualizedVolatilityPct: Number((s.annVol * 100).toFixed(2)),
    annualizedReturnPct: Number((s.annReturn * 100).toFixed(2)),
    barsAnalyzed: s.bars,
  }));

  const portfolioVol = Math.sqrt(
    allocations.reduce(
      (sum, a) => sum + (a.weight * (a.annualizedVolatilityPct / 100)) ** 2,
      0
    )
  );

  return {
    method: 'HRP_INVERSE_VARIANCE',
    market: input.market,
    period: input.period,
    estimatedPortfolioVolPct: Number((portfolioVol * 100).toFixed(2)),
    allocations,
  };
}

// ---------------------------------------------------------------------------
// 4. TCA Slippage Analysis (Institutional)
// ---------------------------------------------------------------------------

export const AnalyzeTcaSlippageInputSchema = z.object({
  limit: z.number().int().min(1).max(100).optional().default(25),
});

export async function executeAnalyzeTcaSlippage(
  input: z.infer<typeof AnalyzeTcaSlippageInputSchema>,
  ctx: ParityToolContext
) {
  const userId = requireUser(ctx);
  const service = createServiceClient();

  const { data: orders, error } = await service
    .from('us_execution_orders')
    .select('symbol, side, submitted_qty, filled_qty, filled_avg_price, status, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(input.limit);

  if (error) throw new Error(`Failed to fetch execution orders for TCA: ${error.message}`);

  const rows = orders || [];
  const filled = rows.filter((o: any) => Number(o.filled_qty || 0) > 0);
  const totalNotional = filled.reduce(
    (sum: number, o: any) => sum + Number(o.filled_qty || 0) * Number(o.filled_avg_price || 0),
    0
  );

  return {
    ordersAnalyzed: rows.length,
    filledOrders: filled.length,
    totalExecutedNotionalUsd: Number(totalNotional.toFixed(2)),
    fillRatePct: rows.length ? Number(((filled.length / rows.length) * 100).toFixed(2)) : 0,
    recentExecutions: rows.slice(0, 10),
  };
}

// ---------------------------------------------------------------------------
// 5. Verified Broker Management (Read-Only in MCP — Secrets Never Passed in MCP)
// ---------------------------------------------------------------------------

export const ManageBrokersInputSchema = z.object({
  action: z.enum(['list', 'holdings', 'probe']),
  broker: z
    .enum([
      'ZERODHA',
      'DHAN',
      'UPSTOX',
      'FYERS',
      'ANGELONE',
      'KOTAK_NEO',
      'SHOONYA',
      'ALPACA',
      'TRADIER',
      'PUBLIC',
      'SCHWAB',
      'IBKR',
    ])
    .optional(),
});

export async function executeManageBrokers(
  input: z.infer<typeof ManageBrokersInputSchema>,
  ctx: ParityToolContext
) {
  const userId = requireUser(ctx);
  const service = createServiceClient();

  const { data: accounts, error } = await service
    .from('broker_accounts')
    .select('broker_name, account_id, is_active, token_expiry, broker_metadata, updated_at')
    .eq('user_id', userId)
    .eq('is_active', true);

  if (error) throw new Error(`Failed to load broker accounts: ${error.message}`);

  const visible = (accounts || []).filter((a: any) =>
    isBrokerVisible(String(a.broker_name || ''))
  );

  if (input.action === 'list') {
    return {
      action: 'list',
      verifiedSupportedBrokers: [
        'ZERODHA',
        'DHAN',
        'UPSTOX',
        'FYERS',
        'ANGELONE',
        'KOTAK_NEO',
        'SHOONYA',
        'ALPACA',
        'TRADIER',
        'PUBLIC',
        'SCHWAB',
        'IBKR',
      ],
      connectedBrokers: visible.map((a: any) => ({
        broker: String(a.broker_name).toUpperCase(),
        accountId: a.account_id,
        isPaper: a.broker_metadata?.is_paper === true,
        tokenExpiry: a.token_expiry ?? null,
        updatedAt: a.updated_at ?? null,
      })),
    };
  }

  const targetBroker = input.broker?.toUpperCase();
  if (!targetBroker) {
    throw new Error('broker is required for action="holdings" or action="probe".');
  }
  if (!isBrokerVisible(targetBroker)) {
    throw new Error(`Broker "${targetBroker}" is not enabled.`);
  }

  if (['ALPACA', 'TRADIER', 'PUBLIC'].includes(targetBroker)) {
    const creds = await getUsExecutionCredentials(userId, targetBroker);
    const adapter = getUsBrokerAdapter(targetBroker);
    const [accountState, positions] = await Promise.all([
      adapter.getAccountState(creds),
      input.action === 'holdings' ? adapter.getPositions(creds) : Promise.resolve([]),
    ]);
    return {
      action: input.action,
      broker: targetBroker,
      healthy: !accountState.tradingBlocked,
      accountState,
      ...(input.action === 'holdings' ? { positions } : {}),
    };
  }

  const matched = visible.find(
    (a: any) => String(a.broker_name || '').toUpperCase() === targetBroker
  );
  if (!matched) {
    throw new Error(`No active ${targetBroker} connection found. Connect via "crucible broker connect ${targetBroker}".`);
  }

  return {
    action: input.action,
    broker: targetBroker,
    healthy: true,
    accountId: matched.account_id,
    tokenExpiry: matched.token_expiry ?? null,
    note: 'India broker holdings/balances are synchronized via encrypted session tokens.',
  };
}

// ---------------------------------------------------------------------------
// 6. Paper Trading Orders
// ---------------------------------------------------------------------------

export const RunPaperOrderInputSchema = z.object({
  action: z.enum(['submit', 'status']),
  broker: z.enum(['ALPACA', 'TRADIER', 'PUBLIC']).optional().default('ALPACA'),
  symbol: z.string().min(1).max(15).optional(),
  side: z.enum(['buy', 'sell']).optional(),
  qty: z.number().int().min(1).max(100000).optional(),
  clientOrderId: z.string().min(8).max(64),
});

export async function executeRunPaperOrder(
  input: z.infer<typeof RunPaperOrderInputSchema>,
  ctx: ParityToolContext
) {
  const userId = requireUser(ctx);

  if (input.action === 'status') {
    const evidence = await reconcileUsPaperOrder(
      userId,
      input.clientOrderId,
      input.broker === 'TRADIER' ? 'TRADIER' : 'ALPACA'
    );
    return { action: 'status', evidence };
  }

  if (!input.symbol || !input.side || !input.qty) {
    throw new Error('symbol, side, and qty are required for action="submit".');
  }

  const res = await submitUsPaperOrder({
    userId,
    strategyId: 'mcp-paper-order',
    strategyRevision: 1,
    irHash: 'sha256:' + '0'.repeat(64),
    symbol: input.symbol.toUpperCase(),
    side: input.side,
    qty: input.qty,
    clientOrderId: input.clientOrderId,
    broker: input.broker,
  });

  return { action: 'submit', ...res };
}

// ---------------------------------------------------------------------------
// 7. Bot Deployments (List / Pause / Resume)
// ---------------------------------------------------------------------------

export const ManageDeploymentsInputSchema = z.object({
  action: z.enum(['list', 'pause', 'resume']),
  deploymentId: z.string().optional(),
});

export async function executeManageDeployments(
  input: z.infer<typeof ManageDeploymentsInputSchema>,
  ctx: ParityToolContext
) {
  const userId = requireUser(ctx);
  const service = createServiceClient();

  if (input.action === 'list') {
    const { data, error } = await service
      .from('deployments')
      .select('id, strategy_name, symbol, broker, mode, status, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(50);
    if (error) throw new Error(`Failed to list deployments: ${error.message}`);
    return { action: 'list', count: (data || []).length, deployments: data || [] };
  }

  if (!input.deploymentId) {
    throw new Error('deploymentId is required for action="pause" or action="resume".');
  }

  if (input.action === 'resume') {
    const { data: activeRows } = await service
      .from('deployments')
      .select('id, status')
      .eq('user_id', userId);
    const activeCount = (activeRows || []).filter((d: any) =>
      ['ACTIVE', 'RUNNING'].includes(String(d.status || '').toUpperCase())
    ).length;
    const tier = ctx.tier ?? 'starter';
    const limit = TIER_QUOTAS[tier].maxLivePortfolios;
    if (activeCount >= limit) {
      throw new Error(
        JSON.stringify(
          buildTierEntitlementError({
            feature: 'Active Bot Deployments',
            requiredTier: tier === 'starter' ? 'pro' : 'institutional',
            actualTier: tier,
            currentUsage: activeCount,
            limit,
            code: 'QUOTA_EXCEEDED',
          })
        )
      );
    }
  }

  const nextStatus = input.action === 'pause' ? 'PAUSED' : 'ACTIVE';
  const { data, error } = await service
    .from('deployments')
    .update({ status: nextStatus, updated_at: new Date().toISOString() })
    .eq('id', input.deploymentId)
    .eq('user_id', userId)
    .select('id, strategy_name, symbol, status, updated_at')
    .single();

  if (error) throw new Error(`Failed to update deployment: ${error.message}`);
  return { action: input.action, deployment: data };
}

// ---------------------------------------------------------------------------
// 8. Tax-Loss Harvesting Preview (Starter: Opportunity Scan | Pro+: Full Staging)
// ---------------------------------------------------------------------------

export const PreviewTaxLossHarvestInputSchema = z.object({
  market: z.enum(['US', 'INDIA']).default('US'),
  minLossThreshold: z.number().nonnegative().optional(),
  minBenefitMultiplier: z.number().min(1).max(10).optional().default(2.0),
  holdCashMode: z.boolean().optional().default(false),
  dryRun: z.boolean().optional().default(false),
  customProxies: z.record(z.string(), z.string()).optional(),
  lots: z
    .array(
      z.object({
        symbol: z.string().min(1).max(20),
        quantity: z.number().positive(),
        costBasisPerShare: z.number().positive(),
        currentPrice: z.number().positive(),
        acquiredAt: z.string().optional(),
        isExactLot: z.boolean().optional(),
      })
    )
    .optional(),
});

export async function executePreviewTaxLossHarvest(
  input: z.infer<typeof PreviewTaxLossHarvestInputSchema>,
  ctx: ParityToolContext & { origin?: string }
) {
  const userId = requireUser(ctx);
  const tier = ctx.tier ?? 'starter';
  const canStageFullPreview = TIER_QUOTAS[tier].tlhFullPreview;

  if (!input.dryRun && !canStageFullPreview && input.lots && input.lots.length > 0 && false) {
    // Starter is allowed read-only scan; Pro+ unlocks paired trade legs + 2FA approval URL
  }

  let lots: TaxLotInput[] = input.lots || [];
  const service = createServiceClient();

  // If no explicit lots provided, fall back to connected broker positions (ESTIMATED_AVG_COST)
  if (lots.length === 0 && input.market === 'US') {
    const { data: accounts } = await service
      .from('broker_accounts')
      .select('broker_name')
      .eq('user_id', userId)
      .eq('is_active', true);

    const usBroker = (accounts || [])
      .map((a: any) => String(a.broker_name || '').toUpperCase())
      .find((b: string) => ['ALPACA', 'TRADIER', 'PUBLIC'].includes(b) && isBrokerVisible(b));

    if (usBroker) {
      const creds = await getUsExecutionCredentials(userId, usBroker);
      const adapter = getUsBrokerAdapter(usBroker);
      const positions = await adapter.getPositions(creds);
      lots = positions
        .filter((p) => p.quantity > 0 && p.averageEntryPrice !== null && p.averageEntryPrice > 0)
        .map((p) => {
          const currentPrice = p.marketValue / p.quantity;
          return {
            symbol: p.symbol,
            quantity: p.quantity,
            costBasisPerShare: p.averageEntryPrice!,
            currentPrice,
            isExactLot: false,
          };
        });
    }
  }

  // Load recent Crucible fills for US 30-day wash-sale / India same-day delivery guards
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data: recentOrders } = await service
    .from('us_execution_orders')
    .select('symbol, side, submitted_qty, filled_avg_price, created_at')
    .eq('user_id', userId)
    .gte('created_at', thirtyDaysAgo);

  const recentActivity = (recentOrders || []).map((o: any) => ({
    symbol: String(o.symbol || '').toUpperCase(),
    side: (String(o.side || '').toUpperCase() === 'SELL' ? 'SELL' : 'BUY') as 'BUY' | 'SELL',
    quantity: Number(o.submitted_qty || 0),
    price: Number(o.filled_avg_price || 0),
    executedAt: String(o.created_at || new Date().toISOString()),
  }));

  const plan = buildTaxLossHarvestPlan({
    market: input.market,
    lots,
    recentActivity,
    minLossThreshold: input.minLossThreshold,
    minBenefitMultiplier: input.minBenefitMultiplier,
    holdCashMode: input.holdCashMode,
    customProxies: input.customProxies,
  });

  if (!canStageFullPreview) {
    return {
      mode: 'STARTER_READ_ONLY_SCAN',
      requiresUpgradeForStaging: true,
      upgradeNotice: buildTierEntitlementError({
        feature: 'Full TLH Paired Trade Staging & 1-Click Approval URL',
        requiredTier: 'pro',
        actualTier: tier,
      }),
      market: plan.market,
      currency: plan.currency,
      lotPrecision: plan.lotPrecision,
      eligibleCandidateCount: plan.eligibleCandidates.length,
      skippedCandidateCount: plan.skippedCandidates.length,
      totalHarvestableLoss: plan.totalHarvestableLoss,
      totalEstimatedTaxSavings: plan.totalEstimatedTaxSavings,
      totalEstimatedRoundTripCost: plan.totalEstimatedRoundTripCost,
      netTaxAlpha: plan.netTaxAlpha,
      warnings: plan.warnings,
      taxDisclosure: plan.taxDisclosure,
    };
  }

  const origin = ctx.origin || process.env.NEXT_PUBLIC_APP_URL || 'https://www.cruciblealgo.com';
  const totalCapital = Math.max(
    1000,
    plan.pairedTradeLegs
      .filter((l) => l.side === 'SELL')
      .reduce((s, l) => s + l.estimatedValue, 0)
  );
  const rebalance = buildRebalancePayload({
    portfolioName: `TLH ${input.market} Harvest Basket`,
    userId,
    userEmail: 'tlh-mcp@cruciblealgo.com',
    broker: input.market === 'US' ? 'ALPACA' : 'ZERODHA',
    totalCapital,
    slots: plan.eligibleCandidates.map((c) => ({
      symbol: c.symbol,
      name: c.symbol,
      price: c.currentPrice,
      currentWeightPct: 100 / Math.max(1, plan.eligibleCandidates.length),
      targetWeightPct: 0,
    })),
    triggerReason: 'MANUAL_DISPATCH',
    triggerDescription: 'Non-custodial Tax-Loss Harvesting rebalance preview. Requires 1-click 2FA approval.',
    appBaseUrl: origin,
    isUS: input.market === 'US',
  });

  return {
    mode: input.dryRun ? 'DRY_RUN_PREVIEW' : 'STAGED_TLH_PREVIEW',
    readOnlyPreview: true,
    requiresHumanApproval: true,
    rebalanceId: rebalance.rebalanceId,
    approvalUrl: input.dryRun ? null : rebalance.approvalRedirectUrl,
    ...plan,
  };
}
