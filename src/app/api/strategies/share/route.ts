import { NextResponse } from 'next/server';
import { saveSharedStrategy, getSharedStrategy } from '@/lib/shared-strategies-store';
import type { SharedStrategyProvenance } from '@/lib/shared-strategies-store';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };
const METRIC_KEYS = [
  'totalReturnPct',
  'cagrPct',
  'sharpeRatio',
  'sortinoRatio',
  'maxDrawdownPct',
  'winRatePct',
  'profitFactor',
  'totalTrades',
] as const;

function isRecord(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function finiteMetric(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const normalized = typeof value === 'string' ? value.replace(/%$/, '').trim() : value;
  if (normalized === '') return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function firstMetric(...values: unknown[]): number | null {
  for (const value of values) {
    const metric = finiteMetric(value);
    if (metric !== null) return metric;
  }
  return null;
}

function suppliedMetrics(strategy: Record<string, any>) {
  const tearsheet = isRecord(strategy.tearsheet) ? strategy.tearsheet : {};
  const source = {
    ...(isRecord(tearsheet.metrics) ? tearsheet.metrics : {}),
    ...(isRecord(strategy.metrics) ? strategy.metrics : {}),
  };
  return {
    totalReturnPct: firstMetric(
      source.totalReturnPct, source.total_return_pct,
      strategy.totalReturnPct, strategy.total_return_pct,
      tearsheet.totalReturnPct, tearsheet.total_return_pct,
    ),
    cagrPct: firstMetric(source.cagrPct, source.cagr, source.annualized_return, strategy.cagr, tearsheet.cagr),
    sharpeRatio: firstMetric(
      source.sharpeRatio, source.sharpe_ratio,
      strategy.sharpeRatio, strategy.sharpe_ratio,
      tearsheet.sharpeRatio, tearsheet.sharpe_ratio,
    ),
    sortinoRatio: firstMetric(source.sortinoRatio, source.sortino_ratio, source.sortino, tearsheet.sortino_ratio),
    maxDrawdownPct: firstMetric(
      source.maxDrawdownPct, source.max_drawdown_pct,
      strategy.maxDrawdown, strategy.max_drawdown_pct,
      tearsheet.maxDrawdown, tearsheet.max_drawdown_pct,
    ),
    winRatePct: firstMetric(
      source.winRatePct, source.win_rate_pct,
      strategy.winRate, strategy.win_rate_pct,
      tearsheet.winRate, tearsheet.win_rate_pct,
    ),
    profitFactor: firstMetric(source.profitFactor, source.profit_factor, tearsheet.profit_factor),
    totalTrades: firstMetric(source.totalTrades, source.total_trades, strategy.totalTrades, tearsheet.total_trades),
    netOfTaxReturnPct: firstMetric(source.netOfTaxReturnPct, source.net_of_tax_return_pct),
    benchmarkOutperformancePct: firstMetric(source.benchmarkOutperformancePct, source.benchmark_outperformance_pct),
    avgTradeDuration: optionalString(source.avgTradeDuration ?? source.avg_trade_duration ?? tearsheet.avg_trade_duration),
    maxDrawdownDuration: optionalString(source.maxDrawdownDuration ?? source.max_drawdown_duration ?? tearsheet.max_drawdown_duration),
    estTaxesAndFriction: optionalString(source.estTaxesAndFriction ?? source.est_taxes_and_friction),
  };
}

function optionalString(value: unknown, maxLength = 500): string | undefined {
  return typeof value === 'string' && value.trim() && value.length <= maxLength
    ? value.trim()
    : undefined;
}

function normalizeProvenanceShape(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value) && value.length === 1) return normalizeProvenanceShape(value[0]);
  return isRecord(value) ? value : null;
}

function readProvenance(
  body: Record<string, any>,
  strategy: Record<string, any>,
): SharedStrategyProvenance | null {
  // Provenance must be explicitly supplied by the caller. It describes the
  // result and is not evidence that Crucible independently verified it.
  const value = normalizeProvenanceShape(
    body.provenance || strategy.provenance || strategy.resultProvenance,
  );
  if (!value) return null;
  const source = optionalString(value.source, 20)?.toUpperCase();
  if (!source || !['BACKTEST', 'LIVE', 'PAPER'].includes(source)) return null;
  const resultId = optionalString(value.resultId, 200);
  const generatedAt = optionalString(value.generatedAt, 100);
  const dataSource = optionalString(value.dataSource, 200);
  if (!resultId || !generatedAt || !dataSource || !Number.isFinite(Date.parse(generatedAt))) {
    return null;
  }
  return {
    source: source as SharedStrategyProvenance['source'],
    resultId,
    generatedAt,
    dataSource,
  };
}

function normalizeCurve(value: unknown) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return null;
  const points = value.flatMap((point: unknown) => {
    if (!isRecord(point)) return null;
    const equity = finiteMetric(point.equity ?? point.value);
    const date = optionalString(String(point.date ?? point.time ?? ''), 100);
    if (!date || equity === null) return null;
    return [{
      date,
      equity,
      benchmark: finiteMetric(point.benchmark),
      drawdown: finiteMetric(point.drawdown ?? point.drawdown_pct),
    }];
  });
  return points.some((point) => point === null) ? null : points.filter((point) => point !== null);
}

function normalizeRules(strategy: Record<string, any>) {
  const supplied = isRecord(strategy.rules) ? strategy.rules : {};
  const risk = isRecord(supplied.riskManagement)
    ? supplied.riskManagement
    : isRecord(strategy.riskManagement) ? strategy.riskManagement : {};
  const entries = supplied.entryRules ?? strategy.entryRules ?? strategy.entry_rules ?? [];
  const exits = supplied.exitRules ?? strategy.exitRules ?? strategy.exit_rules ?? [];
  return {
    entryRules: Array.isArray(entries)
      ? entries.filter((rule): rule is string => typeof rule === 'string' && Boolean(rule.trim())).slice(0, 100)
      : [],
    exitRules: Array.isArray(exits)
      ? exits.filter((rule): rule is string => typeof rule === 'string' && Boolean(rule.trim())).slice(0, 100)
      : [],
    riskManagement: {
      maxRiskPerTrade: optionalString(risk.maxRiskPerTrade),
      positionSizing: optionalString(risk.positionSizing),
      maxDailyDrawdown: optionalString(risk.maxDailyDrawdown),
      timeSquareOff: optionalString(risk.timeSquareOff),
    },
  };
}

export async function POST(req: Request) {
  let supabase: any;
  let ownerId: string;
  try {
    supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user?.id) {
      return NextResponse.json({ success: false, error: 'Authentication required to create a public share' }, { status: 401, headers: NO_STORE });
    }
    ownerId = user.id;
  } catch {
    return NextResponse.json({ success: false, error: 'Authentication service unavailable; no public link was created' }, { status: 503, headers: NO_STORE });
  }

  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400, headers: NO_STORE });
    }
    if (!isRecord(body) || !isRecord(body.strategy)) {
      return NextResponse.json({ success: false, error: 'Strategy details are required' }, { status: 400, headers: NO_STORE });
    }
    const strategy = body.strategy;
    const strategyName = optionalString(
      strategy.strategyName ?? strategy.strategy_name ?? strategy.name,
      200,
    );
    if (!strategyName) {
      return NextResponse.json({ success: false, error: 'A valid strategy name is required' }, { status: 400, headers: NO_STORE });
    }

    const provenance = readProvenance(body, strategy);
    if (!provenance) {
      return NextResponse.json({
        success: false,
        error: 'Supplied-result provenance requires source, resultId, generatedAt, and dataSource',
      }, { status: 422, headers: NO_STORE });
    }

    const metrics = suppliedMetrics(strategy);
    const missing = METRIC_KEYS.filter((key) => metrics[key] === null);
    if (missing.length > 0) {
      return NextResponse.json({ success: false, error: `Missing supplied result metrics: ${missing.join(', ')}` }, { status: 422, headers: NO_STORE });
    }
    if (!Number.isInteger(metrics.totalTrades) || (metrics.totalTrades as number) < 0) {
      return NextResponse.json({ success: false, error: 'totalTrades must be a non-negative integer from the result' }, { status: 422, headers: NO_STORE });
    }

    const tearsheet = isRecord(strategy.tearsheet) ? strategy.tearsheet : {};
    const rawCurve = strategy.equityCurve ?? strategy.equity_curve
      ?? tearsheet.equityCurve ?? tearsheet.equity_curve;
    const equityCurve = normalizeCurve(rawCurve);
    if (equityCurve === null) {
      return NextResponse.json({ success: false, error: 'The supplied equity curve contains invalid points' }, { status: 422, headers: NO_STORE });
    }
    if (!equityCurve.length && metrics.totalReturnPct !== 0) {
      return NextResponse.json({
        success: false,
        error: 'A supplied equity curve is required when sharing non-zero return analytics',
      }, { status: 422, headers: NO_STORE });
    }

    const auditHash = optionalString(
      strategy.auditHash ?? strategy.audit_hash
        ?? tearsheet.auditHash ?? tearsheet.audit_hash,
      256,
    ) ?? null;

    // Client-provided IDs, slugs, owner IDs, verification flags, and timestamps
    // are deliberately excluded. Ownership comes only from the verified session.
    const sharedRecord = await saveSharedStrategy({
      strategyName,
      asset: optionalString(strategy.asset ?? strategy.symbol, 100) ?? 'Unspecified',
      timeframe: optionalString(strategy.timeframe, 100) ?? 'Unspecified',
      strategyType: optionalString(strategy.strategyType ?? strategy.strategy_type, 100),
      description: optionalString(strategy.description, 5000) ?? 'No strategy description supplied.',
      authorAlias: optionalString(body.authorAlias ?? strategy.authorAlias, 100),
      auditHash,
      provenance,
      metrics: metrics as SharedStrategyDataMetrics,
      rules: normalizeRules(strategy),
      equityCurve,
      pythonCode: optionalString(strategy.pythonCode ?? strategy.python_code, 200000),
      pinescriptCode: optionalString(strategy.pinescriptCode ?? strategy.pinescript_code, 200000),
    }, { ownerId, supabase });

    const cleanUrl = `/s/${sharedRecord.slug}`;
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
    return NextResponse.json({
      success: true,
      slug: sharedRecord.slug,
      url: cleanUrl,
      shareUrl: `${appUrl.replace(/\/$/, '')}${cleanUrl}`,
      strategy: sharedRecord,
    }, { status: 201, headers: NO_STORE });
  } catch (error) {
    console.error('[Share Strategy] Durable persistence failed', error instanceof Error ? error.message : error);
    return NextResponse.json({ success: false, error: 'Shared strategy could not be persisted; no public link was created' }, { status: 503, headers: NO_STORE });
  }
}

type SharedStrategyDataMetrics = Parameters<typeof saveSharedStrategy>[0]['metrics'];

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const slug = searchParams.get('slug') || searchParams.get('id');
  if (!slug) {
    return NextResponse.json({ success: false, error: 'Slug parameter is required' }, { status: 400, headers: NO_STORE });
  }

  try {
    const strategy = await getSharedStrategy(slug);
    if (!strategy) {
      return NextResponse.json({ success: false, error: 'Strategy not found' }, { status: 404, headers: NO_STORE });
    }
    return NextResponse.json({ success: true, strategy }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ success: false, error: 'Shared strategy service unavailable' }, { status: 503, headers: NO_STORE });
  }
}
