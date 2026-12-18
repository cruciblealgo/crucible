import crypto from 'crypto';
import { createClient } from '@/lib/supabase/server';

export interface SharedStrategyProvenance {
  source: 'BACKTEST' | 'LIVE' | 'PAPER';
  resultId: string;
  generatedAt: string;
  dataSource: string;
}

export interface SharedStrategyData {
  id: string;
  slug: string;
  strategyName: string;
  asset: string;
  timeframe: string;
  strategyType?: string;
  description: string;
  authorAlias?: string;
  auditHash: string | null;
  createdAt: string;
  // Older persisted rows may not contain provenance. It is author-supplied
  // metadata, never independent verification of the result or its metrics.
  provenance: SharedStrategyProvenance | null;
  metrics: {
    totalReturnPct: number;
    cagrPct: number | null;
    sharpeRatio: number | null;
    sortinoRatio: number | null;
    maxDrawdownPct: number | null;
    winRatePct: number | null;
    profitFactor: number | null;
    totalTrades: number;
    netOfTaxReturnPct: number | null;
    benchmarkOutperformancePct: number | null;
    avgTradeDuration?: string;
    maxDrawdownDuration?: string;
    estTaxesAndFriction?: string;
  };
  rules: {
    entryRules: string[];
    exitRules: string[];
    riskManagement: {
      maxRiskPerTrade?: string;
      positionSizing?: string;
      maxDailyDrawdown?: string;
      timeSquareOff?: string;
    };
  };
  equityCurve: Array<{
    date: string;
    equity: number;
    benchmark: number | null;
    drawdown: number | null;
  }>;
  pythonCode?: string;
  pinescriptCode?: string;
}

type NewSharedStrategyData = Omit<
  SharedStrategyData,
  'id' | 'slug' | 'createdAt' | 'provenance'
> & {
  provenance: SharedStrategyProvenance;
};

interface SaveSharedStrategyOptions {
  ownerId: string;
  supabase?: any;
}

interface LegacyShareMetadata {
  version: 1;
  ownerId: string;
  provenance: SharedStrategyProvenance;
  strategyType?: string;
  description: string;
  authorAlias?: string;
  pythonCode?: string;
  pinescriptCode?: string;
}

const SHARE_METADATA_KEY = '_crucibleShare';
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,159}$/;

export class SharedStrategyStoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SharedStrategyStoreError';
  }
}

function isRecord(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function validProvenance(value: unknown): SharedStrategyProvenance | null {
  if (Array.isArray(value) && value.length === 1) return validProvenance(value[0]);
  if (!isRecord(value)) return null;
  const source = String(value.source || '').toUpperCase();
  if (!['BACKTEST', 'LIVE', 'PAPER'].includes(source)) return null;
  const resultId = optionalString(value.resultId);
  const generatedAt = optionalString(value.generatedAt);
  const dataSource = optionalString(value.dataSource);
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

export function generateStrategySlug(name: string, seed?: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
    .replace(/-+$/g, '');
  const suppliedSeed = seed?.toLowerCase().replace(/[^a-z0-9]/g, '');
  const suffix = suppliedSeed || crypto.randomBytes(8).toString('hex');
  return `${base || 'strategy'}-${suffix}`;
}

function mapStoredRow(row: Record<string, any>): SharedStrategyData {
  if (!isRecord(row) || typeof row.slug !== 'string' || !SLUG_PATTERN.test(row.slug)
    || !optionalString(row.strategy_name)) {
    throw new SharedStrategyStoreError('The stored shared strategy is invalid');
  }

  const metrics = isRecord(row.metrics) ? row.metrics : {};
  const storedRules = isRecord(row.rules) ? row.rules : {};
  const metadata: Partial<LegacyShareMetadata> = isRecord(storedRules[SHARE_METADATA_KEY])
    ? storedRules[SHARE_METADATA_KEY]
    : {};
  const provenance = validProvenance(
    row.provenance ?? metadata.provenance ?? metrics.provenance ?? null,
  );
  const totalReturnPct = finiteNumber(
    metrics.totalReturnPct ?? metrics.total_return_pct,
  );
  const totalTrades = finiteNumber(metrics.totalTrades ?? metrics.total_trades);
  if (totalReturnPct === null || totalTrades === null || !Number.isInteger(totalTrades) || totalTrades < 0) {
    throw new SharedStrategyStoreError('The stored shared strategy has invalid result metrics');
  }

  const riskManagement = isRecord(storedRules.riskManagement)
    ? storedRules.riskManagement
    : {};
  const equityCurve = Array.isArray(row.equity_curve)
    ? row.equity_curve.flatMap((point: unknown) => {
        if (!isRecord(point)) return [];
        const equity = finiteNumber(point.equity ?? point.value);
        const date = optionalString(point.date ?? point.time);
        if (!date || equity === null) return [];
        return [{
          date,
          equity,
          benchmark: finiteNumber(point.benchmark),
          drawdown: finiteNumber(point.drawdown ?? point.drawdown_pct),
        }];
      })
    : [];

  return {
    id: String(row.id ?? row.slug),
    slug: row.slug,
    strategyName: row.strategy_name,
    asset: optionalString(row.asset) ?? 'Unspecified',
    timeframe: optionalString(row.timeframe) ?? 'Unspecified',
    strategyType: optionalString(metadata.strategyType ?? row.strategy_type),
    description: optionalString(metadata.description ?? row.description)
      ?? 'No strategy description supplied.',
    authorAlias: optionalString(metadata.authorAlias ?? row.author_alias),
    auditHash: optionalString(row.audit_hash) ?? null,
    createdAt: optionalString(row.created_at) ?? '',
    provenance,
    metrics: {
      totalReturnPct,
      cagrPct: finiteNumber(metrics.cagrPct ?? metrics.cagr),
      sharpeRatio: finiteNumber(metrics.sharpeRatio ?? metrics.sharpe_ratio),
      sortinoRatio: finiteNumber(metrics.sortinoRatio ?? metrics.sortino_ratio),
      maxDrawdownPct: finiteNumber(metrics.maxDrawdownPct ?? metrics.max_drawdown_pct),
      winRatePct: finiteNumber(metrics.winRatePct ?? metrics.win_rate_pct),
      profitFactor: finiteNumber(metrics.profitFactor ?? metrics.profit_factor),
      totalTrades,
      netOfTaxReturnPct: finiteNumber(metrics.netOfTaxReturnPct ?? metrics.net_of_tax_return_pct),
      benchmarkOutperformancePct: finiteNumber(
        metrics.benchmarkOutperformancePct ?? metrics.benchmark_outperformance_pct,
      ),
      avgTradeDuration: optionalString(metrics.avgTradeDuration ?? metrics.avg_trade_duration),
      maxDrawdownDuration: optionalString(
        metrics.maxDrawdownDuration ?? metrics.max_drawdown_duration,
      ),
      estTaxesAndFriction: optionalString(
        metrics.estTaxesAndFriction ?? metrics.est_taxes_and_friction,
      ),
    },
    rules: {
      entryRules: Array.isArray(storedRules.entryRules)
        ? storedRules.entryRules.filter((rule: unknown): rule is string => typeof rule === 'string')
        : [],
      exitRules: Array.isArray(storedRules.exitRules)
        ? storedRules.exitRules.filter((rule: unknown): rule is string => typeof rule === 'string')
        : [],
      riskManagement: {
        maxRiskPerTrade: optionalString(riskManagement.maxRiskPerTrade),
        positionSizing: optionalString(riskManagement.positionSizing),
        maxDailyDrawdown: optionalString(riskManagement.maxDailyDrawdown),
        timeSquareOff: optionalString(riskManagement.timeSquareOff),
      },
    },
    equityCurve,
    pythonCode: optionalString(metadata.pythonCode ?? row.python_code),
    pinescriptCode: optionalString(metadata.pinescriptCode ?? row.pinescript_code),
  };
}

/**
 * Persist a public share through the caller's authenticated Supabase client.
 * No process-memory record is written, and success requires Supabase to accept
 * the insert. No post-insert SELECT is required, since insert-only RLS policies
 * are valid. The checked-in migrations contain no schema for shared_strategies;
 * the legacy application schema is therefore limited to the columns below.
 * Legacy JSON rules retain metadata and a session-derived owner marker without
 * pretending that unsupported owner_id/provenance columns exist.
 */
export async function saveSharedStrategy(
  data: NewSharedStrategyData,
  options: SaveSharedStrategyOptions,
): Promise<SharedStrategyData> {
  const provenance = validProvenance(data.provenance);
  if (!provenance) {
    throw new Error('Shared analytics require valid supplied-result provenance');
  }
  if (!Array.isArray(data.equityCurve)) {
    throw new Error('An explicitly supplied equity curve is required; missing curves are never generated');
  }
  if (!options.ownerId?.trim()) {
    throw new Error('An authenticated owner is required to share a strategy');
  }

  const slug = generateStrategySlug(data.strategyName);
  const metadata: LegacyShareMetadata = {
    version: 1,
    ownerId: options.ownerId,
    provenance,
    strategyType: data.strategyType,
    description: data.description,
    authorAlias: data.authorAlias,
    pythonCode: data.pythonCode,
    pinescriptCode: data.pinescriptCode,
  };
  const row = {
    slug,
    owner_id: options.ownerId,
    strategy_name: data.strategyName,
    asset: data.asset,
    timeframe: data.timeframe,
    metrics: data.metrics,
    rules: {
      ...data.rules,
      [SHARE_METADATA_KEY]: metadata,
    },
    equity_curve: data.equityCurve,
    audit_hash: data.auditHash || null,
    created_at: new Date().toISOString(),
  };

  try {
    const supabase = options.supabase ?? await createClient();
    const { error } = await supabase
      .from('shared_strategies')
      .insert(row);
    if (error) {
      throw new SharedStrategyStoreError('Shared strategy persistence failed');
    }
    return mapStoredRow({ ...row, id: row.slug });
  } catch (error) {
    if (error instanceof SharedStrategyStoreError) throw error;
    throw new SharedStrategyStoreError('Shared strategy persistence is unavailable');
  }
}

/** Read only the durable public row. A missing row is null; outages throw. */
export async function getSharedStrategy(
  slugOrId: string,
  supabaseClient?: any,
): Promise<SharedStrategyData | null> {
  const cleanKey = slugOrId.toLowerCase().trim();
  if (!SLUG_PATTERN.test(cleanKey)) return null;

  try {
    const supabase = supabaseClient ?? await createClient();
    const { data, error } = await supabase
      .from('shared_strategies')
      .select('*')
      .eq('slug', cleanKey)
      .maybeSingle();
    if (error) throw new SharedStrategyStoreError('Shared strategy lookup is unavailable');
    return data ? mapStoredRow(data) : null;
  } catch (error) {
    if (error instanceof SharedStrategyStoreError) throw error;
    throw new SharedStrategyStoreError('Shared strategy lookup is unavailable');
  }
}
