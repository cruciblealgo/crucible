import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { validRestoredTearsheet } from '@/lib/execution/client';
import { revisionRepository } from '@/lib/execution/revisions';
import { isLegacyFnoOrBrokenSession } from '@/lib/workspace-session-filter';

export const dynamic = 'force-dynamic';

async function latestRevisionForWorkspace(strategy: any, userId: string) {
  const reference = strategy?.canonicalRevision || strategy?.canonical_revision;
  if (!reference?.strategy_id || !reference?.strategy_revision) return null;
  try {
    const latest = await revisionRepository().getLatestRevision?.(userId, reference.strategy_id);
    return latest && latest.revision === reference.strategy_revision && latest.ir_hash === reference.ir_hash ? latest : null;
  } catch {
    return null;
  }
}

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const userId = user?.id;

    // Strict account isolation: If user is not logged in, return empty list (no default leaks)
    if (!userId) {
      return NextResponse.json({
        success: true,
        strategies: [],
        count: 0,
      });
    }

    let strategies: any[] = [];

    // 1. Query user_strategies table STRICTLY for the authenticated user's account
    try {
      const { data, error } = await supabase
        .from('user_strategies')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (data && !error && data.length > 0) {
        strategies = data.map((item: any) => ({
          id: item.id,
          strategy_name: item.strategy_name || item.name || 'AI Quant Strategy',
          symbol: item.asset || item.symbol || 'NIFTY50',
          timeframe: item.timeframe || '15m',
          sharpe_ratio: item.metrics?.sharpe_ratio ?? item.metrics?.sharpeRatio ?? item.sharpe_ratio ?? null,
          cagr: item.metrics?.cagr || (item.metrics?.total_return_pct ? `+${item.metrics.total_return_pct}%` : '—'),
          win_rate_pct: item.metrics?.win_rate_pct ?? item.metrics?.winRate ?? item.win_rate_pct ?? null,
          max_drawdown_pct: item.metrics?.max_drawdown_pct ?? item.metrics?.maxDrawdown ?? item.max_drawdown_pct ?? null,
          description: item.description || 'Institutional automated algorithmic trading strategy.',
          risk_profile: item.metrics?.risk_profile || item.risk_profile || null,
          audit_hash: item.audit_hash || item.auditHash || '',
          is_deployed: Boolean(item.is_deployed),
          created_at: item.created_at,
        }));
      }
    } catch (e) {
      console.warn('[Fetch user_strategies notice]:', e);
    }

    // Exact Save Free workspaces are first-class vault entries. They retain the
    // full chat/tearsheet payload rather than being reduced to a strategy card.
    try {
      const { data, error } = await createServiceClient()
        .from('guest_workspaces')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      const visibleWorkspaces = (data || []).filter((item: any) => !isLegacyFnoOrBrokenSession({
        id: item.session_id,
        strategy_name: item.strategy_name,
        strategy_payload: item.strategy_payload,
        messages: item.session_payload?.messages,
        selectedSymbol: item.session_payload?.selectedSymbol,
      }));
      const workspaces = await Promise.all(visibleWorkspaces.map(async (item: any) => {
        const strategy = item.strategy_payload || {};
        const session = item.session_payload || {};
        const reference = session.canonicalRevision || strategy.canonicalRevision || strategy.canonical_revision;
        const latestRevision = await latestRevisionForWorkspace({ ...strategy, canonicalRevision: reference }, userId);
        const storedTearsheet = session.tearsheetData || {};
        const tearsheet = validRestoredTearsheet(storedTearsheet, latestRevision?.ir_hash) ? storedTearsheet : {};
        return {
          id: item.id,
          strategy_name: item.strategy_name || strategy.strategyName || strategy.strategy_name || strategy.meta?.name || 'Saved strategy',
          symbol: strategy.symbol || strategy.asset || strategy.market?.symbol || 'NIFTY50',
          timeframe: strategy.timeframeDisplay || strategy.timeframe?.candle_interval || strategy.timeframe?.base_timeframe || (typeof strategy.timeframe === 'string' ? strategy.timeframe : '15m'),
          sharpe_ratio: tearsheet.metrics?.sharpeRatio ?? tearsheet.sharpe_ratio ?? null,
          cagr: tearsheet.cagr || (tearsheet.total_return_pct != null ? `${tearsheet.total_return_pct}%` : '—'),
          win_rate_pct: tearsheet.metrics?.winRate ?? tearsheet.win_rate_pct ?? null,
          max_drawdown_pct: tearsheet.metrics?.maxDrawdown ?? tearsheet.max_drawdown_pct ?? null,
          description: strategy.description || 'Account-owned Strategy Studio workspace.',
          risk_profile: null,
          audit_hash: strategy.auditHash || tearsheet.sebi_algo_id || '',
          is_deployed: false,
          created_at: item.created_at,
          workspace: item,
          tearsheet,
          canonical_revision: latestRevision,
          certification_status: latestRevision?.certification_status || 'UNBOUND_DRAFT',
          revision_evidence: latestRevision ? { strategy_id: latestRevision.strategy_id, strategy_revision: latestRevision.revision, ir_hash: latestRevision.ir_hash } : null,
          evidence: tearsheet.evidence || null,
        };
      }));
      const existing = new Set(strategies.map((item) => item.id));
      strategies.push(...workspaces.filter((item: any) => !existing.has(item.id)));
    } catch (error) {
      // A vault read failure must not be disguised as an empty account. Existing
      // native strategy rows remain usable, while clients receive a warning.
      console.error('[Strategy Vault] Account workspace read failed');
      return NextResponse.json({
        success: false,
        error: 'Saved workspaces could not be loaded',
        strategies,
        count: strategies.length,
      }, { status: 503 });
    }

    // 2. If user_strategies is empty, check deployments belonging strictly to this user
    if (strategies.length === 0) {
      try {
        const { data: depData } = await supabase
          .from('deployments')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false });

        if (depData && depData.length > 0) {
          strategies = depData.map((d: any) => ({
            id: d.id,
            strategy_name: d.strategy_name || 'Deployed Strategy',
            symbol: d.asset || d.symbol || 'NIFTY50',
            timeframe: d.timeframe || '15m',
            sharpe_ratio: d.sharpe_ratio ?? null,
            cagr: d.live_pnl == null ? 'Unavailable' : `₹${d.live_pnl}`,
            win_rate_pct: d.win_rate ?? null,
            max_drawdown_pct: d.max_drawdown ?? null,
            description: `Active deployment in ${d.mode || 'PAPER'} mode.`,
            risk_profile: null,
            audit_hash: d.audit_hash || '',
            is_deployed: d.status === 'ACTIVE',
            created_at: d.created_at,
          }));
        }
      } catch (depErr) {
        console.warn('[Fetch deployments fallback notice]:', depErr);
      }
    }

    return NextResponse.json({
      success: true,
      strategies: strategies,
      count: strategies.length,
    });
  } catch (err: any) {
    console.error('[Strategies API GET Error]:', err);
    return NextResponse.json({
      success: false,
      error: err.message || 'Failed to fetch strategies',
      strategies: [],
      count: 0,
    }, { status: 500 });
  }
}
