import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { createClient } from '@/lib/supabase/server';
import { canonicalJson, canonicalizeJson } from '@/lib/execution/canonical-json';
import { StrategyMasterSchema } from '@/schemas/masterSchema';
import { createServiceClient } from '@/lib/supabase/service';
import { dispatchPaperBotActivation } from '@/lib/market-email-dispatcher';
import { resolveDeploymentDispatch } from '@/lib/deployment-status';
import { executionPreflight } from '@/lib/execution/execution-input';
import { loadRequestedRevision, preflightFailureResponse } from '@/lib/execution/backtest-contract';
import { executionManifest } from '@/lib/execution/manifest';
import { requireVerifiedAlpacaPaper, BrokerPaperRequiredError } from '@/lib/execution/broker-paper';
import { evaluatePaperBotTick } from '@/lib/execution/paper-bot-runner';


export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ error: 'Authentication required to deploy a paper trading bot' }, { status: 401 });
    }

    const body = await req.json();
    const userId = user.id;

    const strategyName = body.strategy_name || body.strategyName || 'Quantitative Strategy';
    let asset = body.asset || body.symbol || '';
    let timeframe = body.timeframe || '';

    // Explicit user-driven paper capital (defaults to 100000 if not specified)
    const rawCapital = body.capital ?? body.allocated_capital ?? 100000;
    const capital = Number(rawCapital);
    if (!Number.isFinite(capital) || capital <= 0) {
      return NextResponse.json({ error: 'Capital must be a finite positive number', field: 'capital' }, { status: 422 });
    }

    // Validate required fields
    if (!strategyName || strategyName.trim().length === 0) {
      return NextResponse.json({ error: 'Strategy name is required', field: 'strategy_name' }, { status: 422 });
    }
    if (!asset || asset.trim().length === 0) {
      return NextResponse.json({ error: 'Symbol/asset is required', field: 'symbol' }, { status: 422 });
    }
    const broker = (body.broker || body.broker_name || 'CRUCIBLE_PAPER').toUpperCase();
    const candidateRaw = body.strategy_ir ?? body.strategy_spec ?? body.strategy_schema ?? body.schema ?? body.resolved_strategy ?? body.strategy;
    const rawIR = candidateRaw?.resolved_strategy ?? candidateRaw?.strategy_ir ?? candidateRaw;
    const isPortfolioRebalance = Boolean(
      Array.isArray(rawIR?.portfolio_assets) ||
      rawIR?.config_type === 'PORTFOLIO_REBALANCE' ||
      rawIR?.schema_version === 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1',
    );
    const useNativePaperEngine = broker !== 'ALPACA';

    if (broker === 'ALPACA') {
      await requireVerifiedAlpacaPaper(userId);
    }

    const preflight = isPortfolioRebalance ? null : executionPreflight(body, 'PAPER');
    const canFallbackToOhlcvPaper = Boolean(
      useNativePaperEngine &&
      rawIR &&
      typeof rawIR === 'object' &&
      (isPortfolioRebalance ||
        !preflight?.ok && (preflight?.code === 'SEMANTICS_UNSUPPORTED' || preflight?.code === 'BLUEPRINT_CERTIFICATION_REQUIRED')),
    );

    if (!useNativePaperEngine && preflight && !preflight.ok) {
      return preflightFailureResponse(preflight);
    }
    if (!canFallbackToOhlcvPaper && preflight && !preflight.ok) {
      return preflightFailureResponse(preflight);
    }

    const strategyIr = preflight?.ok ? preflight.strategyIR : rawIR;
    const parsedMaster = StrategyMasterSchema.safeParse(strategyIr);
    const manifest = preflight?.ok
      ? executionManifest(preflight.strategyIR)
      : parsedMaster.success
      ? executionManifest(parsedMaster.data)
      : {
          ir_hash: `sha256:${crypto.createHash('sha256').update(canonicalJson(canonicalizeJson(strategyIr))).digest('hex')}`,
          engine: isPortfolioRebalance ? 'CRUCIBLE_PORTFOLIO_PAPER_V1' : 'CRUCIBLE_OHLCV_PAPER_V1',
          contract_version: '1.0.0',
        };
    const revision = await loadRequestedRevision(body, userId);
    if (revision instanceof NextResponse) return revision;
    if (revision && revision.ir_hash !== manifest.ir_hash) {
      return NextResponse.json({ success: false, code: 'STRATEGY_REVISION_MISMATCH', error: 'Paper deployment must reference an owned canonical revision with the exact IR hash.' }, { status: 409 });
    }
    asset = isPortfolioRebalance
      ? ((strategyIr.portfolio_assets || []).map((a: any) => String(a.sym || a.symbol || '')).filter(Boolean).join('+') || 'PORTFOLIO')
      : (Array.isArray(strategyIr?.market?.symbols) && strategyIr.market.symbols.length > 0
          ? strategyIr.market.symbols.join('+')
          : String(strategyIr?.symbol || asset));
    timeframe = isPortfolioRebalance ? '1d' : String(strategyIr?.timeframe?.candle_interval || timeframe || '1d');
    const hibernatesAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();

    const byobConsent = Boolean(body.byob_consent);
    const gcpUrl = (process.env.BACKTEST_RUNNER_URL || process.env.GCP_BACKTEST_SERVICE_URL || '').replace(/\/+$/, '');
    const runnerSecret = process.env.BACKTEST_RUNNER_SECRET || '';
    if (!useNativePaperEngine && (!gcpUrl || !runnerSecret)) {
      return NextResponse.json({ success: false, code: 'ENGINE_NOT_CONFIGURED', error: 'Canonical runner authentication is not configured.' }, { status: 503 });
    }

    // Keep display/risk metadata separate from the canonical strategy IR.
    const metaJson = JSON.stringify({
      capital,
      timeframe,
      broker,
      entry_price: body.entry_price || body.current_price || body.spot_price || null,
      net_credit: body.net_credit ?? null,
      net_credit_pts: body.net_credit_pts ?? null,
      max_profit: body.max_profit ?? null,
      max_profit_pts: body.max_profit_pts ?? null,
      max_loss: body.max_loss ?? null,
      max_loss_pts: body.max_loss_pts ?? null,
      legs: body.legs || body.strategy_spec?.execution_legs || null,
      strategy_structure: body.strategy_structure || body.strategy_spec?.strategy_structure || null,
    });
    const runnerState = {
      strategy_ir: strategyIr,
      execution_manifest: manifest,
      strategy_id: revision?.strategy_id || null,
      strategy_revision: revision?.revision || null,
      execution: { capital, timeframe, broker },
      metadata: JSON.parse(metaJson),
    };

    let dbDeploymentId: string | null = null;
    let deploymentPersistenceError: string | null = null;

    // 2. Register in active_bots using serviceClient
    try {
      const serviceClient = createServiceClient();
      const { data: botInserted, error: botErr } = await serviceClient
        .from('active_bots')
        .insert({
          user_id: user ? user.id : userId,
          strategy_name: strategyName,
          symbol: asset,
          mode: 'PAPER',
          runner_state: runnerState,
          strategy_id: revision?.strategy_id || null,
          strategy_revision: revision?.revision || null,
          hibernates_at: hibernatesAt,
          status: 'QUEUED',
        })
        .select('id, created_at')
        .single();

      if (botInserted?.id) {
        dbDeploymentId = botInserted.id;
      } else if (botErr) {
        deploymentPersistenceError = botErr.message || 'Failed to persist deployment';
        console.warn('[Active Bots Insert Notice]:', botErr);
      }
    } catch (botErr) {
      deploymentPersistenceError = botErr instanceof Error ? botErr.message : String(botErr);
      console.warn('[Active Bots Insert Notice]:', botErr);
    }
    if (!dbDeploymentId) {
      return NextResponse.json({
        error: 'Paper deployment could not be persisted under the authenticated account. No engine dispatch was attempted.',
        details: deploymentPersistenceError,
      }, { status: 503 });
    }

    // 3. Dispatch to Native Real-Data Paper Engine OR external GCP Runner
    let gcpDispatched = false;
    let paperDispatched = false;
    let gcpData: any = null;
    let gcpError: string | null = null;
    let resolvedStatus: 'ACTIVE' | 'QUEUED' | 'FAILED' | 'PAUSED' | 'STOPPED' = 'FAILED';

    if (useNativePaperEngine || canFallbackToOhlcvPaper || !gcpUrl) {
      const tick = await evaluatePaperBotTick({
        initialState: {
          strategy_ir: strategyIr,
          execution_manifest: manifest,
          strategy_id: revision?.strategy_id || null,
          strategy_revision: revision?.revision || null,
        },
        strategyIR: strategyIr,
        capital,
        timeframe,
        broker,
        maxPositionPct: Number(body.max_position_pct) || undefined,
      });

      const { data: updated, error: updateError } = await createServiceClient()
        .from('active_bots')
        .update({
          status: 'ACTIVE',
          gcp_dispatched: false,
          runner_backed: false,
          hibernates_at: hibernatesAt,
          state_revision: 1,
          runner_state: tick.runnerState,
          realized_pnl: tick.realizedPnl,
          unrealized_pnl: tick.unrealizedPnl,
          live_pnl: tick.livePnl,
          open_positions: tick.openPositionsCount,
        })
        .eq('id', dbDeploymentId)
        .eq('user_id', userId)
        .eq('status', 'QUEUED')
        .select('id');

      if (updateError || !Array.isArray(updated) || updated.length !== 1) {
        return NextResponse.json({
          error: 'Paper deployment was evaluated, but its active state could not be persisted.',
          details: updateError?.message || 'Status update failed',
        }, { status: 503 });
      }
      paperDispatched = true;
      resolvedStatus = 'ACTIVE';
    } else if (gcpUrl) {
      try {
        const gcpRes = await fetch(`${gcpUrl}/deploy/paper`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Service-Auth': runnerSecret,
            'X-User-ID': userId,
          },
          body: JSON.stringify({
            deployment_id: dbDeploymentId,
            user_id: userId,
            strategy_name: strategyName,
            asset: asset,
            timeframe: timeframe,
            capital: capital,
            runner_state: runnerState,
            execution_manifest: manifest,
            strategy_id: revision?.strategy_id || null,
            strategy_revision: revision?.revision || null,
            hibernates_at: hibernatesAt,
            mode: 'PAPER',
            broker: broker,
            byob_consent: byobConsent,
          }),
        });
        if (gcpRes.ok) {
          gcpData = await gcpRes.json().catch(() => null);
          const dispatch = resolveDeploymentDispatch(gcpData, { deploymentId: dbDeploymentId, ownerId: userId, mode: 'PAPER' });
          gcpDispatched = dispatch.dispatched;
          gcpError = dispatch.error || null;
        } else {
          const errText = await gcpRes.text().catch(() => 'Unknown engine error');
          gcpError = `Engine returned ${gcpRes.status}: ${errText}`;
          console.error('[GCP Paper Deploy Error]:', gcpError);
        }
      } catch (gcpErr: any) {
        gcpError = gcpErr?.message || String(gcpErr);
        console.error('[GCP Paper Deploy Error - Network]:', gcpError);
      }

      resolvedStatus = resolveDeploymentDispatch(gcpData, { deploymentId: dbDeploymentId, ownerId: userId, mode: 'PAPER' }).status;
      if (dbDeploymentId) {
        try {
          const acknowledgedRevision = gcpDispatched ? Number(gcpData.deployment.state_revision) : 0;
          if (gcpDispatched && acknowledgedRevision < 1) throw new Error('Runner activation did not advance the queued deployment revision');
          const { data: updated, error: updateError } = await createServiceClient().from('active_bots').update({
            status: resolvedStatus,
            gcp_dispatched: gcpDispatched,
            runner_backed: gcpDispatched,
            hibernates_at: gcpDispatched ? hibernatesAt : null,
            state_revision: acknowledgedRevision,
          }).eq('id', dbDeploymentId).eq('user_id', userId).eq('status', 'QUEUED').eq('state_revision', 0).select('id');
          if (updateError || !Array.isArray(updated) || updated.length !== 1) {
            throw new Error(updateError?.message || 'Deployment status update did not confirm exactly one row');
          }
        } catch (statusErr) {
          return NextResponse.json({
            error: 'Paper deployment was dispatched, but its confirmed status could not be persisted.',
            gcp_dispatched: gcpDispatched,
            status: resolvedStatus,
            details: statusErr instanceof Error ? statusErr.message : String(statusErr),
          }, { status: 503 });
        }
      }
    }

    const finalDeploymentId = dbDeploymentId;
    const deploymentData = {
      id: finalDeploymentId,
      user_id: userId,
      strategy_name: strategyName,
      asset: asset,
      symbol: asset,
      timeframe: timeframe,
      capital: capital,
      allocated_capital: capital,
      status: resolvedStatus,
      mode: 'PAPER',
      broker: broker,
      net_credit: body.net_credit ?? null,
      net_credit_pts: body.net_credit_pts ?? null,
      max_profit: body.max_profit ?? null,
      max_profit_pts: body.max_profit_pts ?? null,
      max_loss: body.max_loss ?? null,
      max_loss_pts: body.max_loss_pts ?? null,
      live_pnl: gcpData?.deployment?.live_pnl ?? null,
      open_positions: gcpData?.deployment?.open_positions ?? null,
      created_at: new Date().toISOString(),
    };

    // Dispatch instant Paper Bot activation email with instrument, price, capital & 10-day timeline
    if ((gcpDispatched || paperDispatched) && user?.email) {
      dispatchPaperBotActivation({
        userId: user.id,
        userEmail: user.email,
        userName: user.user_metadata?.full_name || user.user_metadata?.name || user.email.split('@')[0],
        strategyName,
        symbol: asset,
        capital,
        entryPrice: body.entry_price ? `${body.entry_price}` : undefined,
      }).catch((e) => console.warn('[Paper Activation Email Error]:', e));
    }

    return NextResponse.json({
      success: true,
      deploymentId: finalDeploymentId,
      status: resolvedStatus,
      mode: 'PAPER',
      broker: broker,
      gcp_dispatched: gcpDispatched,
      paper_dispatched: paperDispatched,
      gcp_error: gcpError || undefined,
      message: (gcpDispatched || paperDispatched)
        ? `Strategy '${strategyName}' deployed to live-quote paper trading engine.`
        : `Strategy '${strategyName}' saved, but activation was not confirmed. The bot is not running; retry after resolving the engine error.`,
      data: deploymentData,
    });
  } catch (err: any) {
    console.error('[Paper Deploy Error]:', err);
    return NextResponse.json({ success: false, code: err instanceof BrokerPaperRequiredError ? err.code : 'DEPLOYMENT_FAILED', error: err.message || 'Deployment failed' }, { status: err instanceof BrokerPaperRequiredError ? 403 : 500 });
  }
}
