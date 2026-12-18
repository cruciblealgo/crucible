import { z } from 'zod';
import { createServiceClient } from '@/lib/supabase/service';
import {
  getTierDetails,
  TIER_QUOTAS,
  UPGRADE_URL,
  type UserTierKey,
} from '@/lib/tier-service';
import { isBrokerVisible } from '@/lib/broker-visibility';
import { compileStrategyFromPrompt } from '@/lib/strategyCompiler';
import { compileToLeanPython } from '@/lib/compilers/lean-compiler';
import { computeDeflatedSharpe } from '@/lib/institutional-tier';
import { executeRunBacktest } from './server-tools';

export interface ParityToolContext {
  userId?: string | null;
  keyId?: string | null;
  scopes: string[];
  tier?: UserTierKey;
}

function requireUser(ctx: ParityToolContext): string {
  if (!ctx.userId) {
    throw new Error(
      'Authentication required. Run "crucible login <api-key>" or pass Authorization: Bearer <cr_live_key>.'
    );
  }
  return ctx.userId;
}

// ---------------------------------------------------------------------------
// 1. Account Status & Entitlements
// ---------------------------------------------------------------------------

export const GetAccountStatusInputSchema = z.object({});

export async function executeGetAccountStatus(
  _input: z.infer<typeof GetAccountStatusInputSchema>,
  ctx: ParityToolContext
) {
  const userId = requireUser(ctx);
  const service = createServiceClient();

  let email: string | null = null;
  try {
    const { data } = await service.auth.admin.getUserById(userId);
    email = data?.user?.email ?? null;
  } catch {
    email = null;
  }

  const [brokersRes, strategiesRes, deploymentsRes] = await Promise.all([
    service
      .from('broker_accounts')
      .select('broker_name, account_id, is_active, token_expiry, broker_metadata')
      .eq('user_id', userId)
      .eq('is_active', true),
    service
      .from('strategies')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId),
    service
      .from('deployments')
      .select('id, status')
      .eq('user_id', userId),
  ]);

  const visibleBrokers = (brokersRes.data || [])
    .filter((b: any) => isBrokerVisible(String(b.broker_name || '')))
    .map((b: any) => ({
      broker: String(b.broker_name || '').toUpperCase(),
      accountId: b.account_id,
      isPaper: b.broker_metadata?.is_paper === true,
      tokenExpiry: b.token_expiry ?? null,
    }));

  const activeDeployments = (deploymentsRes.data || []).filter((d: any) =>
    ['ACTIVE', 'RUNNING', 'PAPER'].includes(String(d.status || '').toUpperCase())
  ).length;

  const tier = ctx.tier ?? 'starter';
  const tierDetails = getTierDetails(tier);
  const quotas = TIER_QUOTAS[tier];

  return {
    authenticated: true,
    userId,
    email,
    tier,
    tierName: tierDetails.name,
    billingCycle: tierDetails.billingCycle,
    scopes: ctx.scopes,
    quotas,
    usage: {
      connectedBrokers: visibleBrokers.length,
      savedStrategies: strategiesRes.count ?? 0,
      activeDeployments,
    },
    connectedBrokers: visibleBrokers,
    upgradeUrl: UPGRADE_URL,
  };
}

// ---------------------------------------------------------------------------
// 2. Strategy Studio Synthesis
// ---------------------------------------------------------------------------

export const SynthesizeStrategyInputSchema = z.object({
  prompt: z.string().min(6).max(2000),
  market: z.enum(['US', 'INDIA']).optional().default('US'),
  timeframe: z.string().optional().default('1D'),
});

export async function executeSynthesizeStrategy(
  input: z.infer<typeof SynthesizeStrategyInputSchema>,
  ctx: ParityToolContext
) {
  requireUser(ctx);
  const spec = compileStrategyFromPrompt({
    prompt: input.prompt,
    market: input.market === 'INDIA' ? 'NSE' : 'US',
    timeframe: input.timeframe,
  } as any);

  return {
    success: true,
    market: input.market,
    timeframe: input.timeframe,
    spec,
  };
}

// ---------------------------------------------------------------------------
// 3. Saved Strategies CRUD
// ---------------------------------------------------------------------------

export const ManageStrategiesInputSchema = z.object({
  action: z.enum(['list', 'get', 'save', 'delete']),
  strategyId: z.string().optional(),
  name: z.string().optional(),
  description: z.string().optional(),
  prompt: z.string().optional(),
  market: z.enum(['US', 'INDIA']).optional().default('US'),
  spec: z.record(z.string(), z.unknown()).optional(),
});

export async function executeManageStrategies(
  input: z.infer<typeof ManageStrategiesInputSchema>,
  ctx: ParityToolContext
) {
  const userId = requireUser(ctx);
  const service = createServiceClient();

  if (input.action === 'list') {
    const { data, error } = await service
      .from('strategies')
      .select('id, name, description, market, timeframe, status, created_at, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(50);
    if (error) throw new Error(`Failed to list strategies: ${error.message}`);
    return { action: 'list', count: (data || []).length, strategies: data || [] };
  }

  if (input.action === 'get') {
    if (!input.strategyId) throw new Error('strategyId is required for action="get".');
    const { data, error } = await service
      .from('strategies')
      .select('*')
      .eq('id', input.strategyId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new Error(`Failed to fetch strategy: ${error.message}`);
    if (!data) throw new Error(`Strategy "${input.strategyId}" not found.`);
    return { action: 'get', strategy: data };
  }

  if (input.action === 'save') {
    const title = (input.name || '').trim() || 'Untitled Strategy';
    const compiled =
      input.spec ||
      (input.prompt
        ? compileStrategyFromPrompt({
          prompt: input.prompt,
          market: input.market === 'INDIA' ? 'NSE' : 'US',
        } as any)
        : {});
    const payload = {
      user_id: userId,
      name: title,
      description: input.description || input.prompt || '',
      market: input.market,
      timeframe: '1D',
      spec_json: compiled,
      status: 'DRAFT',
      updated_at: new Date().toISOString(),
    };
    const { data, error } = input.strategyId
      ? await service
        .from('strategies')
        .update(payload)
        .eq('id', input.strategyId)
        .eq('user_id', userId)
        .select('id, name, market, status, updated_at')
        .single()
      : await service
        .from('strategies')
        .insert({ ...payload, created_at: new Date().toISOString() })
        .select('id, name, market, status, created_at')
        .single();
    if (error) throw new Error(`Failed to save strategy: ${error.message}`);
    return { action: 'save', strategy: data };
  }

  if (!input.strategyId) throw new Error('strategyId is required for action="delete".');
  const { error } = await service
    .from('strategies')
    .delete()
    .eq('id', input.strategyId)
    .eq('user_id', userId);
  if (error) throw new Error(`Failed to delete strategy: ${error.message}`);
  return { action: 'delete', deleted: true, strategyId: input.strategyId };
}

// ---------------------------------------------------------------------------
// 4. Survival Grade & DSR/PBO Overfit Audit (Pro+)
// ---------------------------------------------------------------------------

export const RunOverfitAuditInputSchema = z.object({
  symbol: z.string().min(1).max(20),
  market: z.enum(['US', 'INDIA']).optional(),
  strategyType: z
    .enum(['EMA_CROSSOVER', 'SMA_CROSSOVER', 'RSI_MEAN_REVERSION', 'MOMENTUM_BREAKOUT'])
    .optional()
    .default('EMA_CROSSOVER'),
  period: z.enum(['3mo', '1y', '3y', '5y', '10y']).optional().default('1y'),
  trials: z.number().int().min(2).max(500).optional().default(12),
});

export async function executeRunOverfitAudit(
  input: z.infer<typeof RunOverfitAuditInputSchema>,
  ctx: ParityToolContext
) {
  requireUser(ctx);
  const bt: any = await executeRunBacktest({
    symbol: input.symbol,
    market: input.market,
    strategyType: input.strategyType,
    period: input.period,
  });
  const metrics = bt?.metrics || {};
  const sharpe = Number(metrics.sharpeRatio ?? metrics.sharpe_ratio ?? 0);
  const equityCurve = Array.isArray(bt?.equityCurve)
    ? bt.equityCurve.map((pt: any) => ({
      time: String(pt.time || pt.date || ''),
      value: Number(pt.value ?? pt.equity ?? 0),
    }))
    : [];

  const dsr = computeDeflatedSharpe(
    sharpe,
    input.trials,
    equityCurve.length,
    equityCurve,
    bt?.trades || []
  );

  const survivalGrade =
    dsr.deflatedSharpeRatio === null
      ? 'INSUFFICIENT_DATA'
      : dsr.deflatedSharpeRatio >= 0.75
        ? 'A'
        : dsr.deflatedSharpeRatio >= 0.5
          ? 'B'
          : dsr.deflatedSharpeRatio >= 0.25
            ? 'C'
            : 'D';

  const verdict =
    dsr.deflatedSharpeRatio === null
      ? 'INSUFFICIENT_DATA'
      : dsr.deflatedSharpeRatio >= 0.5
        ? 'PASS_LOW_OVERFIT_RISK'
        : 'ELEVATED_OVERFIT_RISK';

  return {
    symbol: bt?.symbol || input.symbol.toUpperCase(),
    market: bt?.market || input.market || 'US',
    strategyType: input.strategyType,
    period: input.period,
    survivalGrade,
    inSampleSharpe: sharpe,
    deflatedSharpeRatio: dsr.deflatedSharpeRatio,
    haircutSharpe: dsr.haircutSharpe,
    probabilityOfOverfittingPct:
      dsr.probabilityOfOverfitting !== null
        ? Number((dsr.probabilityOfOverfitting * 100).toFixed(2))
        : null,
    walkForwardEfficiencyPct: Number(dsr.walkForwardEfficiencyPct.toFixed(2)),
    trialsTested: input.trials,
    verdict,
  };
}

// ---------------------------------------------------------------------------
// 5. Python / Pine Script Source Code Export (Pro+)
// ---------------------------------------------------------------------------

function buildPineScriptV5(name: string, symbol: string, spec: any): string {
  const sl = Number(spec?.risk?.stop_loss_pct ?? 3);
  const tp = Number(spec?.risk?.take_profit_pct ?? 7);
  return [
    '//@version=5',
    `strategy("${name.replace(/"/g, '\\"')}", overlay=true, default_qty_type=strategy.percent_of_equity, default_qty_value=100)`,
    `// Symbol: ${symbol} | Exported by Crucible`,
    'fastLen = input.int(20, "Fast EMA")',
    'slowLen = input.int(50, "Slow EMA")',
    `slPct = input.float(${sl}, "Stop Loss %") / 100.0`,
    `tpPct = input.float(${tp}, "Take Profit %") / 100.0`,
    'fastEma = ta.ema(close, fastLen)',
    'slowEma = ta.ema(close, slowLen)',
    'plot(fastEma, color=color.teal)',
    'plot(slowEma, color=color.orange)',
    'if ta.crossover(fastEma, slowEma)',
    '    strategy.entry("Long", strategy.long)',
    'if ta.crossunder(fastEma, slowEma)',
    '    strategy.close("Long")',
    'if strategy.position_size > 0',
    '    strategy.exit("Bracket", "Long", stop=strategy.position_avg_price * (1 - slPct), limit=strategy.position_avg_price * (1 + tpPct))',
  ].join('\n');
}

export const ExportStrategyCodeInputSchema = z.object({
  strategyId: z.string().optional(),
  prompt: z.string().optional(),
  symbol: z.string().optional().default('SPY'),
  market: z.enum(['US', 'INDIA']).optional().default('US'),
  format: z.enum(['python', 'pine']).default('python'),
});

export async function executeExportStrategyCode(
  input: z.infer<typeof ExportStrategyCodeInputSchema>,
  ctx: ParityToolContext
) {
  const userId = requireUser(ctx);
  let spec: any = null;
  let name = 'CrucibleStrategy';

  if (input.strategyId) {
    const service = createServiceClient();
    const { data, error } = await service
      .from('strategies')
      .select('name, spec_json')
      .eq('id', input.strategyId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new Error(`Failed to load strategy: ${error.message}`);
    if (!data) throw new Error(`Strategy "${input.strategyId}" not found.`);
    name = data.name || name;
    spec = data.spec_json || {};
  } else if (input.prompt) {
    spec = compileStrategyFromPrompt({
      prompt: input.prompt,
      market: input.market === 'INDIA' ? 'NSE' : 'US',
    } as any);
    name = String(spec?.name || name);
  } else {
    throw new Error('Provide either strategyId or prompt to export code.');
  }

  const symbol = (spec?.symbol || input.symbol || 'SPY').toUpperCase();
  const code =
    input.format === 'pine'
      ? buildPineScriptV5(name, symbol, spec)
      : compileToLeanPython(spec, { symbol, name } as any);

  return {
    format: input.format,
    name,
    symbol,
    code,
  };
}

// ---------------------------------------------------------------------------
// 6. Strategy Comparison vs Buy & Hold
// ---------------------------------------------------------------------------

export const CompareStrategiesInputSchema = z.object({
  symbol: z.string().min(1).max(20),
  market: z.enum(['US', 'INDIA']).optional(),
  period: z.enum(['3mo', '1y', '3y', '5y', '10y']).optional().default('1y'),
  strategies: z
    .array(
      z.enum([
        'EMA_CROSSOVER',
        'SMA_CROSSOVER',
        'RSI_MEAN_REVERSION',
        'MOMENTUM_BREAKOUT',
      ])
    )
    .min(2)
    .max(4)
    .optional()
    .default(['EMA_CROSSOVER', 'RSI_MEAN_REVERSION', 'MOMENTUM_BREAKOUT']),
});

export async function executeCompareStrategies(
  input: z.infer<typeof CompareStrategiesInputSchema>,
  _ctx: ParityToolContext
) {
  const results = await Promise.all(
    input.strategies.map(async (strategyType) => {
      const bt: any = await executeRunBacktest({
        symbol: input.symbol,
        market: input.market,
        strategyType,
        period: input.period,
      });
      const m = bt?.metrics || {};
      return {
        strategyType,
        cagrPct: m.cagrPct ?? m.cagr_pct ?? null,
        totalReturnPct: m.totalReturnPct ?? m.total_return_pct ?? null,
        sharpeRatio: m.sharpeRatio ?? m.sharpe_ratio ?? null,
        maxDrawdownPct: m.maxDrawdownPct ?? m.max_drawdown_pct ?? null,
        winRatePct: m.winRatePct ?? m.win_rate_pct ?? null,
        totalTrades: m.totalTrades ?? m.total_trades ?? 0,
        buyAndHoldReturnPct: m.buyAndHoldReturnPct ?? m.buy_and_hold_return_pct ?? null,
      };
    })
  );

  const ranked = [...results].sort(
    (a, b) => Number(b.sharpeRatio ?? -999) - Number(a.sharpeRatio ?? -999)
  );

  return {
    symbol: input.symbol.toUpperCase(),
    period: input.period,
    bestBySharpe: ranked[0]?.strategyType ?? null,
    comparisons: ranked,
  };
}
