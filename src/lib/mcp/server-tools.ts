/**
 * Crucible Remote MCP Server — Tool Registry & Executors
 * ======================================================
 * Exposes 4 high-signal, read-only / research-safe tools wired to Crucible's
 * dual-market (India NSE + US Equities) data, portfolio, backtest, and
 * staged rebalance preview services.
 *
 * Safety guarantee: No tool in this registry executes live broker orders.
 * `preview_rebalance` is strictly a read-only staged preview that returns
 * estimated delta trades and a Crucible approval URL.
 */

import { z } from 'zod';
import { fetchLiveOptionChain } from '@/lib/options/live-option-chain';
import { getContractMetadata } from '@/lib/options/contract-metadata';
import {
  aggregatePortfolioGreeks,
  black76,
  blackScholes,
  computeOptionGreeks,
} from '@/lib/options-payoff-calculator';
import { runOptionsBacktest } from '@/lib/options/options-backtester';
import { computeOptionsStatutoryFees } from '@/lib/options/fee-model';
import { sliceOrderQuantity, getExchangeFreezeLimit } from '@/lib/order-slice-engine';
import { resolveOptionsStrikesWithGuards } from '@/worker/options-strike-resolver';
import { squareOffAllOpenOptionsPositions } from '@/worker/options-state-machine';
import { unifiedMarketService } from '@/lib/mcp/unified-market-service';
import { nseMcpClient } from '@/lib/mcp/nse-mcp-client';
import { usBrokerMarketService } from '@/lib/mcp/us-broker-market-service';
import { createServiceClient } from '@/lib/supabase/service';
import { credentialVault } from '@/lib/credential-vault';
import { ownedUpstoxConnection } from '@/lib/portfolio/upstox-readonly';
import {
  getUsExecutionCredentials,
  normalizeUsBrokerCode,
  type UsSupportedBrokerCode,
} from '@/lib/us-execution-client';
import { getUsBrokerAdapter } from '@/lib/execution/us-broker-adapter';
import { runDailyEquityBacktest } from '@/lib/execution/daily-equity-backtest';
import {
  buildRebalancePayload,
  resolveAssetPrice,
  type RebalanceInputSlot,
} from '@/lib/rebalance-email-dispatcher';
import { hasScopeAccess, hasTierAccess } from '@/lib/mcp/tier-access';
import { buildTierEntitlementError, type UserTierKey } from '@/lib/tier-service';
import { isBrokerVisible } from '@/lib/broker-visibility';
import {
  GetAccountStatusInputSchema,
  executeGetAccountStatus,
  SynthesizeStrategyInputSchema,
  executeSynthesizeStrategy,
  ManageStrategiesInputSchema,
  executeManageStrategies,
  RunOverfitAuditInputSchema,
  executeRunOverfitAudit,
  ExportStrategyCodeInputSchema,
  executeExportStrategyCode,
  CompareStrategiesInputSchema,
  executeCompareStrategies,
} from './tools-strategy-parity';
import {
  ScreenMarketInputSchema,
  executeScreenMarket,
  ManagePortfolioInputSchema,
  executeManagePortfolio,
  RunHrpAllocationInputSchema,
  executeRunHrpAllocation,
  AnalyzeTcaSlippageInputSchema,
  executeAnalyzeTcaSlippage,
  ManageBrokersInputSchema,
  executeManageBrokers,
  RunPaperOrderInputSchema,
  executeRunPaperOrder,
  ManageDeploymentsInputSchema,
  executeManageDeployments,
  PreviewTaxLossHarvestInputSchema,
  executePreviewTaxLossHarvest,
} from './tools-desk-parity';
import { executeUsAsyncRebalance } from '@/lib/execution/us-async-rebalancer';
import { persistBrokerHandoff } from '@/lib/portfolio/broker-basket-handoff';
import { executeUniversalKillSwitch } from '@/lib/broker-killswitch-executor';
import { fetchBackend } from '@/lib/backendProxy';

export interface McpToolContext {
  userId: string;
  keyId: string;
  scopes: string[];
  tier?: UserTierKey;
  origin: string;
}

export interface McpToolDefinition<TInput = Record<string, unknown>> {
  name: string;
  description: string;
  inputSchema: z.ZodType<TInput>;
  requiredTier?: UserTierKey;
  requiredScopes?: string[];
  annotations?: {
    title?: string;
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
  };
  execute: (input: TInput, ctx: McpToolContext) => Promise<unknown>;
}

const MarketScopeSchema = z.enum(['INDIA', 'US', 'BOTH']).default('BOTH');
const SingleMarketSchema = z.enum(['INDIA', 'US']);

// ---------------------------------------------------------------------------
// 1. get_market_snapshot
// ---------------------------------------------------------------------------

const GetMarketSnapshotInputSchema = z.object({
  market: MarketScopeSchema.optional().describe(
    'Target market scope: "INDIA" (NSE), "US" (NYSE/NASDAQ), or "BOTH" (default).'
  ),
  symbol: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .optional()
    .describe(
      'Optional ticker or index symbol (e.g., "RELIANCE", "NIFTY 50", "NVDA", "SPY"). If omitted, returns major benchmarks and NSE market movers.'
    ),
});

const SNAPSHOT_CACHE_TTL_MS = 45_000;
const snapshotCache = new Map<string, { data: Record<string, unknown>; expiresAt: number }>();

async function executeGetMarketSnapshot(
  input: z.infer<typeof GetMarketSnapshotInputSchema>
) {
  const market = input.market ?? 'BOTH';
  const symbolKey = (input.symbol || '').trim().toUpperCase();
  const cacheKey = `${market}:${symbolKey}`;
  const now = Date.now();
  const cached = snapshotCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return { ...cached.data, cached: true };
  }

  const retrievedAt = new Date().toISOString();

  if (input.symbol) {
    const hint = market === 'BOTH' ? undefined : market;
    const quote = await unifiedMarketService.getRealTimeQuote(input.symbol, hint);
    if (!quote) {
      return {
        symbol: input.symbol.toUpperCase(),
        market,
        quote: null,
        retrievedAt,
        message: `No live quote found for "${input.symbol}". Verify the ticker symbol or specify market ("INDIA" or "US").`,
      };
    }
    const payload = {
      symbol: quote.symbol,
      market: quote.market,
      quote,
      retrievedAt,
    };
    snapshotCache.set(cacheKey, { data: payload, expiresAt: now + SNAPSHOT_CACHE_TTL_MS });
    return payload;
  }

  const warnings: string[] = [];
  let india: Record<string, unknown> | undefined;
  let us: Record<string, unknown> | undefined;

  const tasks: Promise<void>[] = [];

  if (market === 'INDIA' || market === 'BOTH') {
    tasks.push(
      (async () => {
        const [niftyRes, bankNiftyRes, vixRes, moversRes] = await Promise.allSettled([
          nseMcpClient.getIndexQuote('NIFTY 50'),
          nseMcpClient.getIndexQuote('NIFTY BANK'),
          nseMcpClient.getIndexQuote('INDIA VIX'),
          nseMcpClient.getMarketMovers(),
        ]);

        const nifty = niftyRes.status === 'fulfilled' ? niftyRes.value : null;
        const banknifty = bankNiftyRes.status === 'fulfilled' ? bankNiftyRes.value : null;
        const indiaVix = vixRes.status === 'fulfilled' ? vixRes.value : null;
        const movers = moversRes.status === 'fulfilled' ? moversRes.value : null;

        if (!nifty && !banknifty && !movers) {
          warnings.push('India NSE MCP feed is currently unavailable or market is closed.');
        }

        india = {
          source: 'NSE_OFFICIAL_MCP',
          indices: { nifty50: nifty, niftyBank: banknifty, indiaVix },
          movers: movers
            ? {
              gainers: movers.gainers.slice(0, 5),
              losers: movers.losers.slice(0, 5),
              updatedAt: movers.updatedAt,
            }
            : null,
        };
      })()
    );
  }

  if (market === 'US' || market === 'BOTH') {
    tasks.push(
      (async () => {
        try {
          const benchmarks = await usBrokerMarketService.getUsMajorBenchmarks();
          if (benchmarks.length === 0) {
            warnings.push('US market benchmarks are currently unavailable.');
          }
          us = {
            benchmarks,
          };
        } catch (err) {
          warnings.push(
            `US market feed unavailable: ${err instanceof Error ? err.message : 'unknown error'}`
          );
          us = { benchmarks: [] };
        }
      })()
    );
  }

  await Promise.all(tasks);

  const payload = {
    market,
    ...(india ? { india } : {}),
    ...(us ? { us } : {}),
    ...(warnings.length > 0 ? { warnings } : {}),
    retrievedAt,
  };
  snapshotCache.set(cacheKey, { data: payload, expiresAt: Date.now() + SNAPSHOT_CACHE_TTL_MS });
  return payload;
}

// ---------------------------------------------------------------------------
// 2. get_portfolio_summary
// ---------------------------------------------------------------------------

const GetPortfolioSummaryInputSchema = z.object({
  market: MarketScopeSchema.optional().describe(
    'Portfolio market scope: "INDIA", "US", or "BOTH" (default).'
  ),
});

const US_BROKER_CODES: UsSupportedBrokerCode[] = ['ALPACA', 'SCHWAB', 'TRADIER', 'IBKR'];
const INDIA_BROKER_CODES = new Set([
  'ZERODHA',
  'UPSTOX',
  'FYERS',
  'DHAN',
  'ANGELONE',
  'KOTAK_NEO',
  'SHOONYA',
  'ICICI_DIRECT',
  'GROWW',
]);

async function fetchIndiaPortfolioSummary(userId: string) {
  const upstoxPilot = ownedUpstoxConnection(userId);
  let connectedBrokers: Array<{ broker: string; isActive: boolean; updatedAt?: string }> = [];

  try {
    const accounts = await credentialVault.getAllAccounts(userId);
    connectedBrokers = accounts
      .filter((acc) => INDIA_BROKER_CODES.has(acc.broker_name.toUpperCase()))
      .map((acc) => ({
        broker: acc.broker_name.toUpperCase(),
        isActive: acc.is_active,
        updatedAt: acc.updated_at,
      }));
  } catch {
    // Vault unavailable or no accounts
  }

  try {
    const service = createServiceClient();
    const { data, error } = await service
      .from('india_portfolio_snapshots')
      .select('id, broker_account_id, received_at, normalized, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      return {
        connected: connectedBrokers.length > 0 || upstoxPilot.connected,
        connectedBrokers,
        upstoxPilot: upstoxPilot.connected,
        snapshot: null,
        message: 'Indian portfolio snapshot store is unavailable; connect or sync your Indian broker in Crucible.',
      };
    }

    if (!data) {
      return {
        connected: connectedBrokers.length > 0 || upstoxPilot.connected,
        connectedBrokers,
        upstoxPilot: upstoxPilot.connected,
        snapshot: null,
        message:
          connectedBrokers.length > 0 || upstoxPilot.connected
            ? 'Indian broker is connected, but no portfolio snapshot has been synced yet. Sync from Crucible Portfolio.'
            : 'No Indian broker connected. Connect Upstox or Zerodha in Crucible to view Indian holdings.',
      };
    }

    return {
      connected: true,
      connectedBrokers,
      snapshotId: data.id,
      brokerAccountId: data.broker_account_id,
      receivedAt: data.received_at,
      createdAt: data.created_at,
      portfolio: data.normalized,
    };
  } catch (err) {
    return {
      connected: connectedBrokers.length > 0 || upstoxPilot.connected,
      connectedBrokers,
      snapshot: null,
      message: `Unable to read Indian portfolio snapshot: ${err instanceof Error ? err.message : 'unknown error'}`,
    };
  }
}

async function fetchUsPortfolioSummary(userId: string) {
  let activeUsAccounts: Array<{ broker: UsSupportedBrokerCode; isPaper: boolean }> = [];

  try {
    const accounts = await credentialVault.getAllAccounts(userId);
    activeUsAccounts = accounts
      .filter((acc) => acc.is_active && US_BROKER_CODES.includes(acc.broker_name.toUpperCase() as UsSupportedBrokerCode))
      .map((acc) => ({
        broker: normalizeUsBrokerCode(acc.broker_name),
        isPaper: Boolean(acc.broker_metadata?.is_paper),
      }));
  } catch {
    return {
      connected: false,
      accounts: [],
      message: 'No US broker connected. Connect Alpaca, Schwab, Tradier, or IBKR in Crucible.',
    };
  }

  if (activeUsAccounts.length === 0) {
    return {
      connected: false,
      accounts: [],
      message: 'No US broker connected. Connect Alpaca, Schwab, Tradier, or IBKR in Crucible.',
    };
  }

  const accountSummaries = await Promise.all(
    activeUsAccounts.map(async ({ broker, isPaper }) => {
      try {
        const creds = await getUsExecutionCredentials(userId, broker);
        const adapter = getUsBrokerAdapter(broker);
        const [account, positions] = await Promise.all([
          adapter.getAccountState(creds),
          adapter.getPositions(creds),
        ]);
        return {
          broker,
          connected: true,
          environment: creds.isPaper || isPaper ? 'PAPER' : 'LIVE',
          currency: 'USD',
          equityUsd: account.equity,
          cashUsd: account.cash,
          buyingPowerUsd: account.buyingPower,
          positionsCount: positions.length,
          positions: positions.slice(0, 50),
        };
      } catch (err) {
        return {
          broker,
          connected: false,
          environment: isPaper ? 'PAPER' : 'LIVE',
          error: err instanceof Error ? err.message : 'Failed to fetch broker account state.',
        };
      }
    })
  );

  return {
    connected: accountSummaries.some((a) => a.connected),
    accounts: accountSummaries,
  };
}

async function executeGetPortfolioSummary(
  input: z.infer<typeof GetPortfolioSummaryInputSchema>,
  ctx: McpToolContext
) {
  const market = input.market ?? 'BOTH';
  const retrievedAt = new Date().toISOString();

  const [india, us] = await Promise.all([
    market === 'INDIA' || market === 'BOTH' ? fetchIndiaPortfolioSummary(ctx.userId) : Promise.resolve(undefined),
    market === 'US' || market === 'BOTH' ? fetchUsPortfolioSummary(ctx.userId) : Promise.resolve(undefined),
  ]);

  return {
    market,
    executionEnabled: false,
    ...(india !== undefined ? { india } : {}),
    ...(us !== undefined ? { us } : {}),
    retrievedAt,
  };
}

// ---------------------------------------------------------------------------
// 3. run_backtest
// ---------------------------------------------------------------------------

export const SUPPORTED_BACKTEST_STRATEGIES = [
  'EMA_CROSSOVER',
  'SMA_CROSSOVER',
  'RSI_MEAN_REVERSION',
  'MOMENTUM_BREAKOUT',
] as const;

export type SupportedBacktestStrategy = (typeof SUPPORTED_BACKTEST_STRATEGIES)[number];

export class UnsupportedStrategyError extends Error {
  constructor(
    message = `Unsupported strategyType. Supported strategies: ${SUPPORTED_BACKTEST_STRATEGIES.join(', ')}.`
  ) {
    super(message);
    this.name = 'UnsupportedStrategyError';
  }
}

const NON_EQUITY_DERIVATIVE_PATTERN =
  /(?:\d+(?:\.\d+)?\s*(?:CE|PE|CALL|PUT|FUT)\b|\b(?:CE|PE|FUT)\d+|\b[A-Z]{1,6}\d{6}[CP]\d{5,8}\b|\b(?:STRADDLE|STRANGLE|IRON[_\s-]?CONDOR|CONDOR|BUTTERFLY|PERP|PERPETUAL|USDT|USDTPERP)\b)/i;

function assertCashEquitySymbol(symbol: string): void {
  if (NON_EQUITY_DERIVATIVE_PATTERN.test(symbol)) {
    throw new UnsupportedStrategyError(
      `Unsupported instrument "${symbol}". MCP run_backtest currently supports daily cash-equity strategies only (no options, futures, or crypto contracts).`
    );
  }
}

const RunBacktestInputSchema = z.object({
  symbol: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .describe('Cash-equity ticker symbol to backtest (e.g., "RELIANCE", "TCS", "NIFTY50", "SPY", "NVDA").'),
  strategyType: z
    .enum(SUPPORTED_BACKTEST_STRATEGIES)
    .describe(
      'Strategy archetype. Supported values: "EMA_CROSSOVER", "SMA_CROSSOVER", "RSI_MEAN_REVERSION", "MOMENTUM_BREAKOUT".'
    ),
  market: SingleMarketSchema.optional().describe('Market: "INDIA" or "US". Auto-detected from symbol if omitted.'),
  period: z
    .enum(['3mo', '1y', '3y', '5y', '10y'])
    .optional()
    .default('1y')
    .describe('Historical lookback period: "3mo", "1y" (default), "3y", "5y", or "10y".'),
  params: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(
      'Optional strategy parameters: fastPeriod, slowPeriod, rsiPeriod, oversold, overbought, stopLossPct, takeProfitPct, capital.'
    ),
});

function buildStrategyIrFromParams(
  symbol: string,
  strategyType: string,
  market: 'INDIA' | 'US',
  params: Record<string, unknown> = {}
) {
  const normalizedType = strategyType.trim().toUpperCase().replace(/[\s-]+/g, '_');
  const fastPeriod = Number(params.fastPeriod ?? params.fast_period ?? 9);
  const slowPeriod = Number(params.slowPeriod ?? params.slow_period ?? 21);
  const rsiPeriod = Number(params.rsiPeriod ?? params.rsi_period ?? 14);
  const oversold = Number(params.oversold ?? 30);
  const overbought = Number(params.overbought ?? 70);
  const stopLossPct = Number(params.stopLossPct ?? params.stop_loss_pct ?? 3);
  const takeProfitPct = Number(params.takeProfitPct ?? params.take_profit_pct ?? 7);

  let entryConditions: unknown[];
  let exitConditions: unknown[];

  switch (normalizedType) {
    case 'RSI_MEAN_REVERSION':
      entryConditions = [
        {
          logic: 'AND',
          conditions: [
            { indicator: 'RSI', params: { period: rsiPeriod }, operator: 'LESS_THAN', value: oversold },
          ],
        },
      ];
      exitConditions = [
        {
          logic: 'AND',
          conditions: [
            { indicator: 'RSI', params: { period: rsiPeriod }, operator: 'GREATER_THAN', value: overbought },
          ],
        },
      ];
      break;
    case 'SMA_CROSSOVER':
      entryConditions = [
        {
          logic: 'AND',
          conditions: [
            {
              indicator: 'SMA',
              params: { period: fastPeriod },
              operator: 'CROSSES_ABOVE',
              compare_to: { indicator: 'SMA', params: { period: slowPeriod } },
            },
          ],
        },
      ];
      exitConditions = [
        {
          logic: 'AND',
          conditions: [
            {
              indicator: 'SMA',
              params: { period: fastPeriod },
              operator: 'CROSSES_BELOW',
              compare_to: { indicator: 'SMA', params: { period: slowPeriod } },
            },
          ],
        },
      ];
      break;
    case 'MOMENTUM_BREAKOUT':
      entryConditions = [
        {
          logic: 'AND',
          conditions: [
            {
              indicator: 'CLOSE',
              params: {},
              operator: 'GREATER_THAN',
              compare_to: { indicator: 'EMA', params: { period: slowPeriod } },
            },
            { indicator: 'RSI', params: { period: rsiPeriod }, operator: 'GREATER_THAN', value: 55 },
          ],
        },
      ];
      exitConditions = [
        {
          logic: 'AND',
          conditions: [
            {
              indicator: 'CLOSE',
              params: {},
              operator: 'LESS_THAN',
              compare_to: { indicator: 'EMA', params: { period: fastPeriod } },
            },
          ],
        },
      ];
      break;
    case 'EMA_CROSSOVER':
      entryConditions = [
        {
          logic: 'AND',
          conditions: [
            {
              indicator: 'EMA',
              params: { period: fastPeriod },
              operator: 'CROSSES_ABOVE',
              compare_to: { indicator: 'EMA', params: { period: slowPeriod } },
            },
          ],
        },
      ];
      exitConditions = [
        {
          logic: 'AND',
          conditions: [
            {
              indicator: 'EMA',
              params: { period: fastPeriod },
              operator: 'CROSSES_BELOW',
              compare_to: { indicator: 'EMA', params: { period: slowPeriod } },
            },
          ],
        },
      ];
      break;
    default:
      throw new UnsupportedStrategyError();
  }

  return {
    meta: {
      name: `${symbol} ${normalizedType}`,
      archetype: normalizedType,
    },
    market: {
      exchange: market === 'US' ? 'NASDAQ' : 'NSE',
      asset_class: 'EQUITY',
      symbols: [symbol],
    },
    timeframe: {
      candle_interval: '1d',
    },
    entry_conditions: entryConditions,
    exit_conditions: exitConditions,
    risk_management: {
      stop_loss: { type: 'PERCENT', value: Number.isFinite(stopLossPct) && stopLossPct > 0 ? stopLossPct : 3 },
      target_profit: { type: 'PERCENT', value: Number.isFinite(takeProfitPct) && takeProfitPct > 0 ? takeProfitPct : 7 },
    },
  };
}

export async function executeRunBacktest(input: z.infer<typeof RunBacktestInputSchema>) {
  const cleanSymbol = input.symbol.trim().toUpperCase().replace(/^(NSE:|BSE:|NASDAQ:|NYSE:)/i, '');
  assertCashEquitySymbol(cleanSymbol);
  const market = input.market ?? unifiedMarketService.detectMarket(cleanSymbol);
  const period = input.period ?? '1y';
  const params = input.params ?? {};
  const defaultCapital = market === 'US' ? 10_000 : 100_000;
  const rawCapital = Number(params.capital ?? params.initial_capital ?? defaultCapital);
  const capital = Number.isFinite(rawCapital) && rawCapital > 0 ? rawCapital : defaultCapital;

  const strategyIR = buildStrategyIrFromParams(cleanSymbol, input.strategyType, market, params);
  const result = await runDailyEquityBacktest({
    strategyIR,
    period,
    capital,
  });

  if (!result) {
    return {
      success: false,
      symbol: cleanSymbol,
      market,
      period,
      strategyType: input.strategyType,
      error: `Insufficient historical daily OHLCV candles found for "${cleanSymbol}" (${market}) over period "${period}".`,
    };
  }

  return {
    success: true,
    symbol: result.symbol,
    market,
    currency: market === 'US' ? 'USD' : 'INR',
    period,
    strategyName: result.strategyName,
    engine: result.engine,
    dataSource: result.data_source,
    metrics: result.metrics,
    recentTrades: result.trades.slice(-10),
    totalTradesReturned: result.trades.length,
    riskManagement: strategyIR.risk_management,
  };
}

// ---------------------------------------------------------------------------
// 4. preview_rebalance (STRICTLY READ-ONLY STAGED PREVIEW)
// ---------------------------------------------------------------------------

const PreviewRebalanceInputSchema = z.object({
  targetWeights: z
    .record(z.string(), z.number().finite().nonnegative())
    .describe(
      'Map of ticker symbol to target portfolio weight (either percentages summing to ~100, e.g. {"NIFTYBEES": 50, "GOLDBEES": 30, "LIQUIDBEES": 20}, or fractions summing to ~1.0).'
    ),
  market: SingleMarketSchema.optional().describe('Target market: "INDIA" (default) or "US".'),
  includeTlh: z.boolean().optional().default(false).describe('Include Tax-Loss Harvesting paired SELL/BUY proxy legs and tax-savings breakdown.'),
});

async function executePreviewRebalance(
  input: z.infer<typeof PreviewRebalanceInputSchema>,
  ctx: McpToolContext
) {
  const entries = Object.entries(input.targetWeights)
    .filter(([sym]) => sym.trim().length > 0)
    .map(([sym, w]): [string, number] => [sym, Number(w)]);
  if (entries.length === 0) {
    throw new Error('targetWeights must contain at least one symbol and weight.');
  }

  const rawSum = entries.reduce((sum, [, w]) => sum + w, 0);
  if (rawSum <= 0) {
    throw new Error('Sum of targetWeights must be greater than 0.');
  }

  // Support both 0..1 fractions (e.g. 0.5) and 0..100 percentages (e.g. 50)
  const scale = rawSum <= 1.05 ? 100 / rawSum : 100 / rawSum;
  const normalizedWeights = entries.map(([sym, w]) => ({
    symbol: sym.trim().toUpperCase(),
    targetWeightPct: Number((w * scale).toFixed(2)),
  }));

  const market =
    input.market ?? unifiedMarketService.detectMarket(normalizedWeights[0].symbol);
  const isUS = market === 'US';

  // Determine portfolio capital & current weights from live portfolio if connected, else default estimate
  let totalCapital = isUS ? 10_000 : 500_000;
  let capitalSource: 'BROKER_PORTFOLIO' | 'DEFAULT_ESTIMATE' = 'DEFAULT_ESTIMATE';
  const currentWeightBySymbol = new Map<string, number>();

  if (isUS) {
    const usSummary = await fetchUsPortfolioSummary(ctx.userId);
    const connected = usSummary.accounts?.find((a) => a.connected && 'equityUsd' in a);
    if (connected && 'equityUsd' in connected && typeof connected.equityUsd === 'number' && connected.equityUsd > 0) {
      totalCapital = connected.equityUsd;
      capitalSource = 'BROKER_PORTFOLIO';
      if (Array.isArray(connected.positions)) {
        for (const pos of connected.positions) {
          const mv = Number((pos as any).marketValue ?? 0);
          if (mv > 0) {
            currentWeightBySymbol.set(
              String((pos as any).symbol).toUpperCase(),
              Number(((mv / totalCapital) * 100).toFixed(2))
            );
          }
        }
      }
    }
  } else {
    const indiaSummary = await fetchIndiaPortfolioSummary(ctx.userId);
    const portfolio = (indiaSummary as any)?.portfolio;
    const totalValue = Number(portfolio?.summary?.total_value ?? portfolio?.total_value ?? 0);
    if (Number.isFinite(totalValue) && totalValue > 0) {
      totalCapital = totalValue;
      capitalSource = 'BROKER_PORTFOLIO';
    }
  }

  // Resolve live prices in parallel (gracefully falling back to catalog defaults)
  const slots: RebalanceInputSlot[] = await Promise.all(
    normalizedWeights.map(async ({ symbol, targetWeightPct }) => {
      const liveQuote = await unifiedMarketService
        .getRealTimeQuote(symbol, market)
        .catch(() => null);
      const fallback = resolveAssetPrice(symbol);
      const price = liveQuote && liveQuote.price > 0 ? liveQuote.price : fallback.price;
      const name = liveQuote?.name || fallback.name;
      return {
        symbol,
        name,
        price,
        currentWeightPct: currentWeightBySymbol.get(symbol) ?? 0,
        targetWeightPct,
      };
    })
  );

  const preview = buildRebalancePayload({
    portfolioName: isUS ? 'US Staged Rebalance Preview' : 'India Staged Rebalance Preview',
    userId: ctx.userId,
    userEmail: 'mcp-preview@cruciblealgo.com',
    broker: isUS ? 'ALPACA' : 'ZERODHA',
    totalCapital,
    slots,
    triggerReason: 'MANUAL_DISPATCH',
    triggerDescription:
      'Read-only staged rebalance preview generated via Crucible Remote MCP. Requires human 2FA approval in Crucible before any order is dispatched.',
    appBaseUrl: ctx.origin,
    isUS,
  });

  let tlhHarvestPlan: unknown = undefined;
  if (input.includeTlh) {
    tlhHarvestPlan = await executePreviewTaxLossHarvest(
      { market: isUS ? 'US' : 'INDIA', minBenefitMultiplier: 2.0, holdCashMode: false, dryRun: false },
      ctx
    ).catch((err: any) => ({ error: err?.message || 'TLH scan unavailable' }));
  }

  return {
    readOnlyPreview: true,
    executionEnabled: false,
    requiresHumanApproval: true,
    rebalanceId: preview.rebalanceId,
    market,
    currency: isUS ? 'USD' : 'INR',
    totalCapital,
    capitalSource,
    totalTurnover: preview.totalTurnover,
    estimatedFees: preview.estimatedFees,
    estimatedTaxes: {
      stt: preview.stt,
      gstAndExchange: preview.gstAndExchange,
    },
    estimatedTrades: preview.orders,
    ...(tlhHarvestPlan ? { tlhHarvestPlan } : {}),
    approvalUrl: preview.approvalRedirectUrl,
    reviewDashboardUrl: preview.reviewDashboardUrl,
    safetyNotice:
      'STAGED PREVIEW ONLY: No broker orders were placed or persisted for auto-execution. Open approvalUrl or reviewDashboardUrl in Crucible and complete 2FA approval to execute.',
    timestamp: preview.timestamp,
  };
}

// ---------------------------------------------------------------------------
// 5. execute_us_rebalance (Pro / Institutional, OAuth scope: execute:us)
// ---------------------------------------------------------------------------

const ExecuteUsRebalanceInputSchema = z.object({
  planId: z.string().min(1),
  planHash: z.string().min(8),
  stateVersion: z.number().int().nonnegative(),
  mode: z.enum(['PAPER', 'LIVE']).default('PAPER'),
  broker: z.enum(['ALPACA', 'TRADIER', 'PUBLIC']).default('ALPACA'),
  allowExtendedHours: z.boolean().default(false),
  approved: z.boolean().optional().default(false),
});

async function executeUsRebalanceTool(
  input: z.infer<typeof ExecuteUsRebalanceInputSchema>,
  ctx: McpToolContext
) {
  if (input.mode === 'LIVE' && input.approved !== true) {
    return {
      staged: true,
      requiresHumanApproval: true,
      mode: 'LIVE',
      broker: input.broker,
      planId: input.planId,
      approvalUrl: `${ctx.origin}/portfolio/us-rebalance?planId=${encodeURIComponent(input.planId)}`,
      safetyNotice:
        'NON-CUSTODIAL LIVE SAFETY: Live US rebalance execution requires explicit 1-click 2FA approval. Open approvalUrl to confirm and execute.',
    };
  }
  return executeUsAsyncRebalance({
    userId: ctx.userId,
    planId: input.planId,
    planHash: input.planHash,
    stateVersion: input.stateVersion,
    mode: input.mode,
    broker: input.broker,
    allowExtendedHours: input.allowExtendedHours,
  });
}

// ---------------------------------------------------------------------------
// 6. stage_india_rebalance (Pro / Institutional, OAuth scope: execute:india)
// ---------------------------------------------------------------------------

const StageIndiaRebalanceInputSchema = z.object({
  broker: z.enum(['ZERODHA', 'DHAN']).default('ZERODHA'),
  runId: z.string().optional(),
  items: z
    .array(
      z.object({
        symbol: z.string().min(1).max(32),
        exchange: z.enum(['NSE', 'BSE']).default('NSE'),
        transaction_type: z.enum(['BUY', 'SELL']),
        quantity: z.number().int().positive(),
        price: z.number().positive(),
      })
    )
    .min(1)
    .max(50),
});

async function executeStageIndiaRebalanceTool(
  input: z.infer<typeof StageIndiaRebalanceInputSchema>,
  ctx: McpToolContext
) {
  const mappedItems = input.items.map((item) => ({
    symbol: item.symbol.trim().toUpperCase(),
    exchange: item.exchange,
    transaction_type: item.transaction_type,
    quantity: item.quantity,
    order_type: 'LIMIT' as const,
    price: item.price,
  }));
  const handoff = await persistBrokerHandoff(ctx.userId, input.broker, mappedItems, input.runId);
  const handoffId = handoff.handoff?.handoff_id;
  return {
    ...handoff,
    reviewUrl: handoffId ? `${ctx.origin}/portfolio/baskets/review/${handoffId}` : `${ctx.origin}/portfolio/baskets`,
    sebiNotice:
      'NON-CUSTODIAL INDIA BASKET HANDOFF: Open reviewUrl in Crucible to inspect and submit the LIMIT CNC basket directly on your broker UI.',
  };
}

// ---------------------------------------------------------------------------
// 7. check_execution_status (Pro / Institutional)
// ---------------------------------------------------------------------------

const CheckExecutionStatusInputSchema = z.object({
  market: z.enum(['US', 'INDIA']),
  runId: z.string().min(1),
});

async function executeCheckExecutionStatusTool(
  input: z.infer<typeof CheckExecutionStatusInputSchema>,
  ctx: McpToolContext
) {
  const service = createServiceClient();
  if (input.market === 'US') {
    const { data, error } = await service
      .from('us_paper_rebalance_batches')
      .select('id, status, broker, environment, state_version, created_at, updated_at')
      .eq('id', input.runId)
      .eq('user_id', ctx.userId)
      .maybeSingle();
    if (error || !data) throw new Error('US execution batch not found for this user.');
    return { market: 'US', batch: data };
  }
  const { data, error } = await service
    .from('india_two_stage_rebalances')
    .select('id, status, broker, tranche1_handoff_id, tranche2_handoff_id, expires_at, created_at, updated_at')
    .eq('id', input.runId)
    .eq('user_id', ctx.userId)
    .maybeSingle();
  if (error || !data) throw new Error('India rebalance run not found for this user.');
  return { market: 'INDIA', run: data };
}

// ---------------------------------------------------------------------------
// 8. get_institutional_analytics (Institutional only)
// ---------------------------------------------------------------------------

const InstitutionalAnalyticsInputSchema = z.object({
  endpoint: z.enum(['regime/current', 'risk/monitor', 'positions/summary', 'analytics/overview', 'tca']),
});

async function executeGetInstitutionalAnalyticsTool(
  input: z.infer<typeof InstitutionalAnalyticsInputSchema>
) {
  const resp = await fetchBackend(`/api/v1/institutional/${input.endpoint}`, {
    headers: { 'Content-Type': 'application/json' },
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data) {
    throw new Error(`Institutional analytics endpoint ${input.endpoint} unavailable (HTTP ${resp.status}).`);
  }
  return data;
}

// ---------------------------------------------------------------------------
// 9. trigger_kill_switch (Institutional only)
// ---------------------------------------------------------------------------

const TriggerKillSwitchInputSchema = z.object({
  brokerName: z.string().default('ALL'),
  reason: z.string().min(3).max(200),
});

async function executeTriggerKillSwitchTool(
  input: z.infer<typeof TriggerKillSwitchInputSchema>,
  ctx: McpToolContext
) {
  const report = await executeUniversalKillSwitch(ctx.userId, input.brokerName);
  const optionsSquareOff = await squareOffAllOpenOptionsPositions(`KILL_SWITCH: ${input.reason}`).catch((err: any) => ({
    closedCount: 0,
    failedCount: 1,
    results: [{ positionId: 'UNKNOWN', ok: false, orderIds: [], error: err?.message || 'Options square-off threw' }],
  }));
  return {
    executed: optionsSquareOff.failedCount === 0,
    reason: input.reason,
    brokerName: input.brokerName,
    report,
    optionsSquareOff,
  };
}

// ---------------------------------------------------------------------------
// Tool Registry & MCP Helpers
// ---------------------------------------------------------------------------

export const MCP_TOOLS: McpToolDefinition<any>[] = [
  {
    name: 'get_market_snapshot',
    description:
      'Fetch real-time market quotes, major benchmarks (NIFTY 50, BANKNIFTY, INDIA VIX, SPY, QQQ, DIA, IWM, VIX), and top NSE gainers/losers across India and US markets.',
    inputSchema: GetMarketSnapshotInputSchema,
    annotations: { title: 'Market Snapshot', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    execute: executeGetMarketSnapshot,
  },
  {
    name: 'get_portfolio_summary',
    description:
      'Retrieve the authenticated user’s read-only portfolio summary, connected broker status, cash/equity balances, and holdings across India (Zerodha/Dhan) and US (Alpaca/Tradier/Public.com) accounts.',
    inputSchema: GetPortfolioSummaryInputSchema,
    annotations: { title: 'Portfolio Summary', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    execute: executeGetPortfolioSummary,
  },
  {
    name: 'run_backtest',
    description:
      'Run a historical daily cash-equity backtest on an Indian (NSE) or US (NASDAQ/NYSE) equity symbol using one of the supported strategy archetypes (EMA_CROSSOVER, SMA_CROSSOVER, RSI_MEAN_REVERSION, MOMENTUM_BREAKOUT). Options, futures, and unsupported archetypes are rejected.',
    inputSchema: RunBacktestInputSchema,
    annotations: { title: 'Run Cash-Equity Backtest', readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    execute: executeRunBacktest,
  },
  {
    name: 'preview_rebalance',
    description:
      'Generate a strictly read-only staged portfolio rebalance preview from target asset weights. Computes estimated BUY/SELL share deltas, statutory fees, and returns a Crucible human-approval URL. Never executes orders.',
    inputSchema: PreviewRebalanceInputSchema,
    annotations: { title: 'Preview Staged Rebalance', readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    execute: executePreviewRebalance,
  },
  {
    name: 'preview_tax_loss_harvest',
    description:
      'Scan or stage a non-custodial Tax-Loss Harvesting (TLH) rebalance plan with US 30-day wash-sale & India same-day delivery guards, distinct-index proxy swaps, fee hurdles, paired SELL/BUY legs, and 1-click 2FA approval URL (Starter: read-only opportunity scan; Pro+: full staging).',
    inputSchema: PreviewTaxLossHarvestInputSchema,
    annotations: { title: 'Preview Tax-Loss Harvest', readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    execute: executePreviewTaxLossHarvest,
  },
  {
    name: 'execute_us_rebalance',
    description:
      '[Pro/Institutional] Execute an approved US portfolio rebalance (PAPER) or stage a LIVE rebalance for 1-click 2FA approval through Alpaca, Tradier, or Public.com.',
    inputSchema: ExecuteUsRebalanceInputSchema,
    requiredTier: 'pro',
    requiredScopes: ['execute:us'],
    annotations: { title: 'Execute US Rebalance', readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    execute: executeUsRebalanceTool,
  },
  {
    name: 'stage_india_rebalance',
    description:
      '[Pro/Institutional] Stage a non-custodial NSE/BSE LIMIT CNC delivery basket handoff for Zerodha or Dhan and return a 10-minute expiring broker review URL.',
    inputSchema: StageIndiaRebalanceInputSchema,
    requiredTier: 'pro',
    requiredScopes: ['execute:india'],
    annotations: { title: 'Stage India Basket Handoff', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    execute: executeStageIndiaRebalanceTool,
  },
  {
    name: 'check_execution_status',
    description:
      '[Pro/Institutional] Check live execution status for a US rebalance batch or India two-stage rebalance run owned by the authenticated user.',
    inputSchema: CheckExecutionStatusInputSchema,
    requiredTier: 'pro',
    requiredScopes: ['read', 'execute:us', 'execute:india'],
    annotations: { title: 'Check Execution Status', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    execute: executeCheckExecutionStatusTool,
  },
  {
    name: 'get_institutional_analytics',
    description:
      '[Institutional] Query institutional quant desk endpoints (market regime, portfolio risk monitor, TCA, positions summary).',
    inputSchema: InstitutionalAnalyticsInputSchema,
    requiredTier: 'institutional',
    requiredScopes: ['institutional:read'],
    annotations: { title: 'Institutional Quant Analytics', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    execute: executeGetInstitutionalAnalyticsTool,
  },
  {
    name: 'trigger_kill_switch',
    description:
      '[Institutional] Trigger the emergency universal kill-switch to cancel open orders and halt trading on the authenticated user’s broker accounts.',
    inputSchema: TriggerKillSwitchInputSchema,
    requiredTier: 'institutional',
    requiredScopes: ['execute:us', 'execute:india'],
    annotations: { title: 'Emergency Kill Switch', readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    execute: executeTriggerKillSwitchTool,
  },
  {
    name: 'get_account_status',
    description:
      'Return the authenticated user email/ID, active subscription tier (Starter, Pro Trader, Institutional Desk), quotas, usage, and connected verified brokers.',
    inputSchema: GetAccountStatusInputSchema,
    annotations: { title: 'Account & Tier Status', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    execute: executeGetAccountStatus,
  },
  {
    name: 'synthesize_strategy',
    description:
      'Compile plain-English trading rules into a structured StrategyMasterSchema specification and node graph.',
    inputSchema: SynthesizeStrategyInputSchema,
    annotations: { title: 'Synthesize Strategy', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    execute: executeSynthesizeStrategy,
  },
  {
    name: 'manage_strategies',
    description:
      'List, get, save, or delete saved strategies owned by the authenticated user.',
    inputSchema: ManageStrategiesInputSchema,
    annotations: { title: 'Manage Saved Strategies', readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    execute: executeManageStrategies,
  },
  {
    name: 'run_overfit_audit',
    description:
      '[Pro/Institutional] Run survival grade, Deflated Sharpe Ratio (DSR), Haircut Sharpe, and Probability of Backtest Overfitting (PBO) diagnostics.',
    inputSchema: RunOverfitAuditInputSchema,
    requiredTier: 'pro',
    annotations: { title: 'Overfit & DSR Audit', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    execute: executeRunOverfitAudit,
  },
  {
    name: 'export_strategy_code',
    description:
      '[Pro/Institutional] Export a saved or prompt-compiled strategy to standalone Python or TradingView Pine Script v5.',
    inputSchema: ExportStrategyCodeInputSchema,
    requiredTier: 'pro',
    annotations: { title: 'Export Python / Pine Script', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    execute: executeExportStrategyCode,
  },
  {
    name: 'compare_strategies',
    description:
      'Compare 2 to 4 strategy archetypes on a symbol and lookback period against Buy & Hold.',
    inputSchema: CompareStrategiesInputSchema,
    annotations: { title: 'Compare Strategies', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    execute: executeCompareStrategies,
  },
  {
    name: 'screen_market',
    description:
      'Filter live US and India equities using technical and fundamental Market Screener criteria.',
    inputSchema: ScreenMarketInputSchema,
    annotations: { title: 'Market Screener', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    execute: executeScreenMarket,
  },
  {
    name: 'manage_portfolio',
    description:
      'List, view, or save target portfolio baskets and asset weights across US and India universes.',
    inputSchema: ManagePortfolioInputSchema,
    annotations: { title: 'Portfolio Desk', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    execute: executeManagePortfolio,
  },
  {
    name: 'run_hrp_allocation',
    description:
      '[Institutional] Compute Hierarchical Risk Parity (HRP) inverse-variance portfolio allocations across 2 to 15 symbols.',
    inputSchema: RunHrpAllocationInputSchema,
    requiredTier: 'institutional',
    requiredScopes: ['institutional:read'],
    annotations: { title: 'HRP Portfolio Allocation', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    execute: executeRunHrpAllocation,
  },
  {
    name: 'analyze_tca_slippage',
    description:
      '[Institutional] Analyze Transaction Cost Analysis (TCA) slippage, fill rate, and executed notional across recent orders.',
    inputSchema: AnalyzeTcaSlippageInputSchema,
    requiredTier: 'institutional',
    requiredScopes: ['institutional:read'],
    annotations: { title: 'TCA Slippage Analysis', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    execute: executeAnalyzeTcaSlippage,
  },
  {
    name: 'manage_brokers',
    description:
      'List verified connected brokers (Zerodha, Dhan, Alpaca, Tradier, Public.com), probe health, or read holdings/balances. Never accepts raw API secrets.',
    inputSchema: ManageBrokersInputSchema,
    annotations: { title: 'Broker Status & Holdings', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    execute: executeManageBrokers,
  },
  {
    name: 'run_paper_order',
    description:
      'Submit or check status of a US paper order (Alpaca, Tradier, or Public.com internal paper engine).',
    inputSchema: RunPaperOrderInputSchema,
    annotations: { title: 'Paper Trading Order', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    execute: executeRunPaperOrder,
  },
  {
    name: 'manage_deployments',
    description:
      '[Pro/Institutional] List, pause, or resume automated strategy bot deployments.',
    inputSchema: ManageDeploymentsInputSchema,
    requiredTier: 'pro',
    annotations: { title: 'Manage Bot Deployments', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    execute: executeManageDeployments,
  },
  {
    name: 'get_option_chain',
    description:
      'Fetch live US (Alpaca/Tradier) or India F&O (DhanHQ/Upstox) option chain with Brent-solved IV%, Black-76 / BSM Greeks, OI, bid/ask spreads, and dynamic contract metadata (lot size, freeze qty, expiry cadence). Zero silent synthetic fallback.',
    inputSchema: z.object({
      symbol: z.string().min(1).describe('Underlying symbol, e.g. "SPY", "NVDA", "NIFTY", "BANKNIFTY", "SENSEX".'),
      market: z.enum(['US', 'INDIA']).optional().describe('Optional market override ("US" or "INDIA").'),
      expiry: z.string().optional().describe('Optional expiry date in YYYY-MM-DD format.'),
      strikesCount: z.number().int().min(6).max(40).optional().default(16).describe('Number of strikes centered around ATM.'),
      provider: z.enum(['alpaca', 'tradier', 'dhan', 'upstox']).optional().describe('Optional explicit BYOK broker feed.'),
    }),
    annotations: {
      title: 'Live Option Chain & Greeks',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    execute: async (args: any) => {
      return fetchLiveOptionChain({
        symbol: args.symbol,
        market: args.market,
        expiry: args.expiry,
        strikesCount: args.strikesCount,
        provider: args.provider,
      });
    },
  },
  {
    name: 'analyze_options_payoff',
    description:
      'Compute authentic Black-76 (Indian index options) or BSM (US equity/ETF options) Greeks, Brent-solved IV from bid/ask mid, net portfolio Delta/Gamma/Theta/Vega, liquidity warnings, and expiry payoff metrics for a multi-leg options structure.',
    inputSchema: z.object({
      symbol: z.string().min(1).describe('Underlying symbol, e.g. "NIFTY", "BANKNIFTY", "SPY", "NVDA".'),
      spot: z.number().positive().describe('Current underlying spot price.'),
      forward: z.number().positive().optional().describe('Optional live futures/forward price for Black-76.'),
      dteDays: z.number().positive().max(730).describe('Days to expiry (e.g. 3 or 7).'),
      market: z.enum(['US', 'INDIA']).optional(),
      maxBidAskSpreadPct: z.number().positive().optional().default(5.0),
      minOi: z.number().nonnegative().optional().default(500),
      legs: z.array(
        z.object({
          type: z.enum(['CALL', 'PUT']),
          action: z.enum(['BUY', 'SELL']),
          strike: z.number().positive(),
          lots: z.number().int().min(1).default(1),
          bid: z.number().nonnegative().optional(),
          ask: z.number().nonnegative().optional(),
          ltp: z.number().nonnegative().optional(),
          ivPct: z.number().positive().optional().describe('Optional explicit IV% if solving in MODELLED_IV_SURFACE mode.'),
          oi: z.number().nonnegative().optional(),
        })
      ).min(1).max(8),
    }),
    annotations: {
      title: 'Options Payoff & Portfolio Greeks',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    execute: async (args: any) => {
      const meta = getContractMetadata(args.symbol, args.market);
      const dteMinutes = Math.max(15, Math.round(args.dteDays * 24 * 60));
      const timeYears = dteMinutes / (365 * 24 * 60);

      const legDetails = args.legs.map((leg: any, idx: number) => {
        const computed = computeOptionGreeks({
          spot: args.spot,
          forward: args.forward,
          strike: leg.strike,
          dteMinutes,
          bid: leg.bid,
          ask: leg.ask,
          ltp: leg.ltp,
          brokerIvPct: leg.ivPct,
          rate: meta.riskFreeRate,
          type: leg.type,
          pricingModel: meta.pricingModel,
        });

        let entryPrice = computed.markPrice;
        let pricingBasis = computed.ivSource;
        if (entryPrice <= 0 && leg.ivPct && leg.ivPct > 0) {
          const fwd = args.forward && args.forward > 0 ? args.forward : args.spot * Math.exp(meta.riskFreeRate * timeYears);
          const modelled =
            meta.pricingModel === 'BLACK_76'
              ? black76(fwd, leg.strike, timeYears, leg.ivPct / 100, meta.riskFreeRate, leg.type)
              : blackScholes(args.spot, leg.strike, timeYears, leg.ivPct / 100, meta.riskFreeRate, leg.type);
          entryPrice = Number(modelled.price.toFixed(2));
          pricingBasis = 'BROKER_REPORTED';
        }

        return {
          legIndex: idx + 1,
          type: leg.type,
          action: leg.action,
          strike: leg.strike,
          lots: leg.lots,
          lotSize: meta.lotSize,
          entryPrice,
          ivPct: computed.ivPct ?? leg.ivPct ?? null,
          ivSource: pricingBasis,
          delta: computed.delta,
          gamma: computed.gamma,
          theta: computed.theta,
          vega: computed.vega,
          bidAskSpreadPct: computed.bidAskSpreadPct,
          oi: leg.oi,
          label: `${leg.action} ${leg.strike} ${leg.type}`,
        };
      });

      const portfolioGreeks = aggregatePortfolioGreeks(legDetails, {
        maxBidAskSpreadPct: args.maxBidAskSpreadPct,
        minOi: args.minOi,
      });

      return {
        symbol: meta.symbol,
        market: meta.market,
        currency: meta.currency,
        pricing_model: meta.pricingModel,
        lot_size: meta.lotSize,
        freeze_qty: meta.freezeQty,
        has_weekly_expiry: meta.hasWeeklyExpiry,
        risk_free_rate: meta.riskFreeRate,
        legs: legDetails,
        portfolio_greeks: portfolioGreeks,
      };
    },
  },
  {
    name: 'backtest_options_strategy',
    description:
      'Backtest a multi-leg options strategy (STRADDLE, STRANGLE, IRON_CONDOR, IRON_BUTTERFLY, spreads) over REAL_HISTORICAL_BARS (Alpaca/DhanHQ/Upstox + SQLite cache) with 2026 statutory fees (India 0.15% STT + 18% GST, US SEC 20.60/1M + FINRA TAF) and half-spread slippage. Fails closed unless allowModelledFallback=true is explicitly passed.',
    inputSchema: z.object({
      underlying: z.string().min(1),
      market: z.enum(['US', 'INDIA']).optional(),
      structure: z.enum([
        'STRADDLE',
        'STRANGLE',
        'IRON_CONDOR',
        'IRON_BUTTERFLY',
        'BULL_CALL_SPREAD',
        'BEAR_PUT_SPREAD',
        'BULL_PUT_SPREAD',
        'BEAR_CALL_SPREAD',
        'VERTICAL',
        'CALENDAR',
      ]),
      dteMode: z.enum(['0DTE', '1DTE', 'WEEKLY', 'MONTHLY']).optional(),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      timeframe: z.enum(['5Min', '15Min', '1Hour', '1Day']).optional().default('15Min'),
      initialCapital: z.number().positive().default(500000),
      lots: z.number().int().min(1).default(1),
      combinedStopLossPct: z.number().positive().optional(),
      combinedTargetProfitPct: z.number().positive().optional(),
      allowModelledFallback: z.boolean().optional().default(false),
      provider: z.enum(['alpaca', 'dhan', 'upstox']).optional(),
    }),
    annotations: {
      title: 'Backtest Multi-Leg Options Strategy',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    execute: async (args: any) => runOptionsBacktest(args),
  },
  {
    name: 'preview_options_execution_plan',
    description:
      'Read-only preflight preview for a multi-leg options trade: resolves live strikes (ATM/offset/delta target), checks spread/OI guards and expiry cadence, computes symmetric leg ordering (BUY_LEGS_FIRST entry / CLOSE_SHORTS_FIRST exit), freeze-qty slices, combined margin, and 2026 statutory fees.',
    inputSchema: z.object({
      symbol: z.string().min(1),
      market: z.enum(['US', 'INDIA']).optional(),
      dteMode: z.enum(['0DTE', '1DTE', 'WEEKLY', 'MONTHLY']).default('WEEKLY'),
      expiry: z.string().optional(),
      lots: z.number().int().min(1).default(1),
      maxBidAskSpreadPct: z.number().positive().optional().default(5.0),
      minOi: z.number().nonnegative().optional().default(500),
      legs: z.array(
        z.object({
          optionType: z.enum(['CE', 'PE']),
          action: z.enum(['BUY', 'SELL']),
          strikeMode: z.enum(['ATM', 'ATM_OFFSET', 'DELTA_TARGET']),
          offsetSteps: z.number().int().optional(),
          deltaTarget: z.number().positive().max(1).optional(),
          lots: z.number().int().min(1).optional(),
        })
      ).min(1).max(6),
    }),
    annotations: {
      title: 'Preview Options Execution Plan',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    execute: async (args: any) => {
      const plan = await resolveOptionsStrikesWithGuards(args);
      if (!plan.ok) return plan;

      const freezeLimit = getExchangeFreezeLimit(plan.symbol);
      const legExecution = plan.legs.map((l) => {
        const totalQty = l.lots * l.lotSize;
        const slices = sliceOrderQuantity(totalQty, freezeLimit);
        const px = l.action === 'BUY' ? (l.ask || l.ltp) : (l.bid || l.ltp);
        const fees = computeOptionsStatutoryFees({
          market: plan.market,
          side: l.action,
          price: px,
          quantity: totalQty,
          lots: l.lots,
        });
        return { ...l, totalQty, freezeSlices: slices, estimatedFees: fees.totalFee };
      });

      return {
        ...plan,
        symmetricPolicy: {
          entryOrder: 'BUY_LEGS_FIRST',
          exitOrder: 'CLOSE_SHORTS_FIRST',
        },
        totalEstimatedFees: Number(legExecution.reduce((s, l) => s + l.estimatedFees, 0).toFixed(2)),
        legs: legExecution,
      };
    },
  },
];

function zodSchemaToMcpInputSchema(schema: z.ZodTypeAny): Record<string, unknown> {
  const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>;
  const { $schema: _ignored, ...rest } = jsonSchema;
  return rest;
}

export function listMcpTools() {
  return MCP_TOOLS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: zodSchemaToMcpInputSchema(tool.inputSchema),
    ...(tool.annotations ? { annotations: tool.annotations } : {}),
  }));
}

export async function callMcpTool(
  name: string,
  rawArgs: unknown,
  ctx: McpToolContext
): Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }> {
  const tool = MCP_TOOLS.find((t) => t.name === name);
  if (!tool) {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: JSON.stringify({ error: `Unknown MCP tool: "${name}".` }),
        },
      ],
    };
  }

  const requiredTier = tool.requiredTier ?? 'starter';
  const actualTier = ctx.tier ?? 'starter';
  if (!hasTierAccess(actualTier, requiredTier)) {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            buildTierEntitlementError({
              feature: name,
              requiredTier,
              actualTier,
            })
          ),
        },
      ],
    };
  }

  if (!hasScopeAccess(ctx.scopes, tool.requiredScopes)) {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            code: 'INSUFFICIENT_OAUTH_SCOPE',
            error: `Tool "${name}" requires one of OAuth scopes [${(tool.requiredScopes || []).join(', ')}] or "mcp:tools".`,
          }),
        },
      ],
    };
  }

  const parsed = tool.inputSchema.safeParse(rawArgs ?? {});
  if (!parsed.success) {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            error: `Invalid arguments for tool "${name}".`,
            issues: parsed.error.issues,
          }),
        },
      ],
    };
  }

  try {
    const result = await tool.execute(parsed.data, ctx);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  } catch (err) {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            error: err instanceof Error ? err.message : `Tool "${name}" execution failed.`,
          }),
        },
      ],
    };
  }
}
