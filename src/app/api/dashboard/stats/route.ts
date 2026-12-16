import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';

export const dynamic = 'force-dynamic';

function finiteNumber(...values: unknown[]): number | null {
  for (const value of values) {
    if (value === null || value === undefined || value === '') continue;
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const userId = user.id;
    const rawGcpUrl = process.env.GCP_BACKTEST_SERVICE_URL || process.env.BACKTEST_RUNNER_URL;
    const gcpUrl = rawGcpUrl ? rawGcpUrl.replace(/\/+$/, '') : '';

    // 1. Fetch connected brokers for this user (or active ones)
    let connectedBrokers: any[] = [];
    try {
      const { data: brokerRows, error: brokerErr } = await supabase
        .from('broker_accounts')
        .select('id, broker_name, account_id, is_active, created_at, updated_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (brokerRows && !brokerErr) {
        connectedBrokers = brokerRows.filter((b: any) => b.is_active !== false);
      }
    } catch (brokerErr) {
      console.warn('[Dashboard Stats - Broker Query Notice]:', brokerErr);
    }

    // 2. Fetch authentic deployments from active_bots in Supabase
    let dbDeployments: any[] = [];
    try {
      const serviceClient = createServiceClient();
      const query = serviceClient
        .from('active_bots')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      const { data: botRows, error: botErr } = await query;

      if (botRows && !botErr) {
        dbDeployments = botRows.map((b: any) => {
          const metaMatch = b.python_code?.match(/# CRUCIBLE_META: ({.*})/);
          let meta: any = {};
          if (metaMatch) {
            try { meta = JSON.parse(metaMatch[1]); } catch {}
          }
          return {
            id: b.id,
            user_id: b.user_id,
            strategy_name: b.strategy_name || 'Quant Strategy',
            asset: b.symbol || 'NIFTY50',
            symbol: b.symbol || 'NIFTY50',
            timeframe: meta.timeframe || b.timeframe || '15m',
            capital: meta.capital || b.capital || 100000,
            allocated_capital: meta.capital || b.capital || 100000,
            status: typeof b.status === 'string' && b.status.trim() ? b.status.trim().toUpperCase() : 'UNKNOWN',
            mode: b.mode || 'PAPER',
            broker: meta.broker || b.broker || 'KOTAK_NEO',
            entry_price: meta.entry_price || meta.spot_price || null,
            net_credit: meta.net_credit ?? null,
            net_credit_pts: meta.net_credit_pts ?? null,
            max_profit: meta.max_profit ?? null,
            max_profit_pts: meta.max_profit_pts ?? null,
            max_loss: meta.max_loss ?? null,
            max_loss_pts: meta.max_loss_pts ?? null,
            legs: meta.legs || null,
            live_pnl: finiteNumber(meta.live_pnl, b.live_pnl),
            realized_pnl: finiteNumber(meta.realized_pnl, b.realized_pnl),
            unrealized_pnl: finiteNumber(meta.unrealized_pnl, b.unrealized_pnl),
            open_positions: finiteNumber(b.open_positions),
            created_at: b.created_at,
          };
        });
      }
    } catch (depErr) {
      console.warn('[Dashboard Stats - active_bots Notice]:', depErr);
    }

    // 3. Fetch deployments from GCP engine runner if available
    let gcpDeployments: any[] = [];
    let isMarketOpen = false;
    const serviceSecret = (process.env.BACKTEST_RUNNER_SECRET || '').trim();
    if (gcpUrl && serviceSecret) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort('GCP stats timeout'), 1500);
      try {
        const res = await fetch(`${gcpUrl}/deployments`, {
          cache: 'no-store',
          signal: controller.signal,
          headers: { 'X-Service-Auth': serviceSecret, 'X-User-ID': userId },
        });
        if (res.ok) {
          const gcpJson = await res.json();
          gcpDeployments = (Array.isArray(gcpJson.deployments) ? gcpJson.deployments : [])
            .filter((deployment: any) => deployment?.user_id === userId)
            .map((deployment: any) => {
              const { python_code: _pythonCode, ...safeDeployment } = deployment;
              return {
                ...safeDeployment,
                status: typeof deployment.status === 'string' && deployment.status.trim()
                  ? deployment.status.trim().toUpperCase() : 'UNKNOWN',
                open_positions: finiteNumber(deployment.open_positions),
                live_pnl: finiteNumber(deployment.live_pnl),
              };
            });
          if (gcpJson.market_open !== undefined) {
            isMarketOpen = Boolean(gcpJson.market_open);
          }
        }
      } catch (gcpErr) {
        // Optional engine runner query; DB-scoped stats remain available.
      } finally {
        clearTimeout(timeoutId);
      }
    }

    // Merge database & GCP in-memory deployments
    const combinedMap = new Map<string, any>();
    dbDeployments.forEach((d) => combinedMap.set(d.id, d));
    gcpDeployments.forEach((d) => {
      if (!combinedMap.has(d.id)) {
        combinedMap.set(d.id, d);
      } else {
        const databaseRow = combinedMap.get(d.id);
        const merged = { ...databaseRow, ...d, runner_backed: true };
        for (const field of ['live_pnl', 'realized_pnl', 'unrealized_pnl', 'open_positions']) {
          if (d[field] === null || d[field] === undefined) merged[field] = databaseRow[field] ?? null;
        }
        combinedMap.set(d.id, merged);
      }
    });

    const allDeployments = Array.from(combinedMap.values());

    // Compute aggregated metrics
    let runningCount = 0;
    let haltedCount = 0;
    let pausedCount = 0;
    let liveCount = 0;
    let paperCount = 0;
    let totalPnl: number | null = null;

    allDeployments.forEach((d: any) => {
      const status = (d.status || '').toUpperCase();
      const mode = (d.mode || '').toUpperCase();
      const pnl = finiteNumber(d.live_pnl);

      if (status === 'ACTIVE' || status === 'RUNNING') {
        runningCount++;
      } else if (status === 'HALTED') {
        haltedCount++;
      } else {
        pausedCount++;
      }

      if (mode === 'LIVE' || mode === 'LIVE_AUTO') {
        liveCount++;
      } else {
        paperCount++;
      }

      if (pnl !== null) totalPnl = (totalPnl ?? 0) + pnl;
    });

    return NextResponse.json({
      success: true,
      stats: {
        active_brokers_count: connectedBrokers.length,
        running_strategies_count: runningCount,
        halted_strategies_count: haltedCount,
        paused_strategies_count: pausedCount,
        live_count: liveCount,
        paper_count: paperCount,
        total_deployments: allDeployments.length,
        today_pnl: totalPnl,
        market_open: isMarketOpen,
      },
      connected_brokers: connectedBrokers,
      deployments: allDeployments,
    });
  } catch (err: any) {
    console.error('[Dashboard Stats API Error]:', err);
    return NextResponse.json({
      success: false,
      error: err.message || 'Failed to aggregate dashboard stats',
      stats: {
        active_brokers_count: 0,
        running_strategies_count: 0,
        halted_strategies_count: 0,
        paused_strategies_count: 0,
        live_count: 0,
        paper_count: 0,
        total_deployments: 0,
        today_pnl: 0,
        market_open: false,
      },
      connected_brokers: [],
      deployments: [],
    }, { status: 500 });
  }
}
