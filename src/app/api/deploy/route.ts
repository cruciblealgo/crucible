import { NextResponse } from 'next/server';
import { isSelfHosted } from '@/lib/self-hosted';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { isFounder } from '@/config/founder-config';
import { resolveDeploymentDispatch } from '@/lib/deployment-status';
import { executionPreflight } from '@/lib/execution/execution-input';
import { loadRequestedRevision, preflightFailureResponse } from '@/lib/execution/backtest-contract';
import { executionManifest } from '@/lib/execution/manifest';
import { requireVerifiedAlpacaPaper, requireVerifiedAlpacaLive, BrokerPaperRequiredError } from '@/lib/execution/broker-paper';
import { enforce2FAForBrokerAccess } from '@/lib/auth-2fa-guard';
import { credentialVault } from '@/lib/credential-vault';


export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const gcpUrl = (process.env.BACKTEST_RUNNER_URL || process.env.GCP_BACKTEST_SERVICE_URL || '').replace(/\/+$/, '');
  const runnerSecret = process.env.BACKTEST_RUNNER_SECRET || '';
    let body: any;
    try { body = await req.json(); } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const mode = (body.mode || 'PAPER').toUpperCase();
    if (!['PAPER', 'LIVE', 'LIVE_AUTO'].includes(mode)) {
      return NextResponse.json({ error: 'Unsupported deployment mode' }, { status: 400 });
    }
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    // Only explicitly local guest previews are supported in the browser.
    // Server-persisted and engine-dispatched bots always belong to a verified user.
    if (authError || !user?.id) {
      return NextResponse.json({ error: 'Authentication required to deploy a trading bot' }, { status: 401 });
    }
    const userId = user.id;
    if (!gcpUrl || !runnerSecret) {
      return NextResponse.json({ success: false, code: 'ENGINE_NOT_CONFIGURED', error: 'Canonical runner authentication is not configured.' }, { status: 503 });
    }
    const isLiveMode = mode === 'LIVE' || mode === 'LIVE_AUTO';
    if (isLiveMode && !isSelfHosted()) {
      return NextResponse.json(
        {
          success: false,
          code: 'SELF_HOSTED_EXECUTION_REQUIRED',
          error:
            'Live bot deployment is disabled on the hosted Crucible hub. Save your strategy here and run the Crucible worker on your own machine/VPS/EC2 for live execution.',
        },
        { status: 403 }
      );
    }
    if (isLiveMode) {
      const twoFa = await enforce2FAForBrokerAccess(userId);
      if (!twoFa.allowed) {
        return NextResponse.json(
          { error: twoFa.error || 'Two-factor authentication is required for live deployment.', requires2FA: true },
          { status: 403 }
        );
      }
    }

    const strategyName = body.strategy_name || body.strategyName || 'Quantitative Strategy';
    let asset = body.asset || body.symbol || '';
    let timeframe = body.timeframe || '';
    const capital = Number(body.capital);
    if (!Number.isFinite(capital) || capital <= 0) {
      return NextResponse.json({ error: 'Capital must be a positive number', field: 'capital' }, { status: 422 });
    }
    const preflight = executionPreflight(body, isLiveMode ? 'LIVE' : 'PAPER');
    if (!preflight.ok) return preflightFailureResponse(preflight);
    const strategyIr = preflight.strategyIR;
    const broker = (body.broker || body.broker_name || 'DHAN').toUpperCase();
    if (broker === 'ALPACA') {
      if (isLiveMode) {
        await requireVerifiedAlpacaLive(userId);
      } else {
        await requireVerifiedAlpacaPaper(userId);
      }
    } else if (isLiveMode) {
      const activeAccount = await credentialVault.getAccount(userId, broker);
      if (!activeAccount || !activeAccount.is_active) {
        return NextResponse.json(
          { error: `No active ${broker} broker connection found. Connect ${broker} before deploying live capital.`, code: 'BROKER_CONNECTION_REQUIRED' },
          { status: 403 }
        );
      }
    }
    const manifest = executionManifest(strategyIr);
    const revision = await loadRequestedRevision(body, userId);
    if (revision instanceof NextResponse) return revision;
    if (revision && revision.ir_hash !== manifest.ir_hash) {
      return NextResponse.json({ success: false, code: 'STRATEGY_REVISION_MISMATCH', error: 'Paper deployment must reference an owned canonical revision with the exact IR hash.' }, { status: 409 });
    }
    asset = strategyIr.market.symbols[0];
    timeframe = strategyIr.timeframe.candle_interval;
    const hibernatesAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();

    if (!asset || asset.trim().length === 0) {
      return NextResponse.json({ error: 'Symbol/asset is required for deployment', field: 'symbol' }, { status: 422 });
    }
    if (!strategyName || strategyName.trim().length === 0) {
      return NextResponse.json({ error: 'Strategy name is required for deployment', field: 'strategy_name' }, { status: 422 });
    }
    const byobConsent = Boolean(body.byob_consent);

    // 0. Resolve user tier to enforce compute quotas & prevent infinite worker COGS liabilities
    const userEmail = (user?.email || '').toLowerCase().trim();
    let userTier: 'starter' | 'pro' | 'institutional' = 'starter';

    if (isFounder(userEmail)) {
      userTier = 'institutional';
    } else {
      try {
        const { data: subRows } = await supabase
          .from('subscriptions')
          .select('status, strategy_id')
          .eq('user_id', userId);

        if (subRows && subRows.length > 0) {
          const activeSub = subRows.find((s: any) => {
            const st = (s.status || '').toLowerCase();
            return st === 'active' || st === 'authenticated' || st === 'subscribed';
          });
          if (activeSub) {
            const planStr = String(activeSub.strategy_id || '').toLowerCase();
            if (planStr.includes('inst') || planStr.includes('desk')) {
              userTier = 'institutional';
            } else {
              userTier = 'pro';
            }
          }
        }
      } catch (subErr) {
        console.warn('[Deploy Tier Check Notice]:', subErr);
      }
    }

    // Bot quotas based on user tier:
    // Starter: 0 Live, 1 Paper (5-day forward test window with auto-hibernation)
    // Pro Trader: 1 Live, 3 Paper Bots
    // Institutional Desk: 5 Live, 10 Paper Bots
    const MAX_BOTS = {
      starter: { live: 0, paper: 1 },
      pro: { live: 1, paper: 3 },
      institutional: { live: 5, paper: 10 },
    }[userTier];

    // Enforce Active Paper Bots Cap (Protects India Pro against runaway compute loss)
    if (mode === 'PAPER') {
      try {
        const serviceClient = createServiceClient();
        const { data: activePaperBots } = await serviceClient
          .from('active_bots')
          .select('id')
          .eq('user_id', userId)
          .eq('mode', 'PAPER')
          .eq('status', 'ACTIVE');

        const currentPaperCount = activePaperBots?.length || 0;
        if (currentPaperCount >= MAX_BOTS.paper) {
          return NextResponse.json(
            {
              error: `You have reached your limit of ${MAX_BOTS.paper} Active Paper Trading Bot${MAX_BOTS.paper > 1 ? 's' : ''} on your ${userTier.toUpperCase()} tier. Deactivate an active paper bot or upgrade to expand concurrent bot capacity.`,
              max_bots_reached: true,
              tier: userTier,
              limit: MAX_BOTS.paper,
              current_count: currentPaperCount,
            },
            { status: 403 }
          );
        }
      } catch (paperQuotaErr) {
        console.warn('[Paper Bot Quota Check Notice]:', paperQuotaErr);
      }
    }


    // Keep display/risk metadata separate from the canonical strategy IR.
    const metaJson = JSON.stringify({
      capital,
      timeframe,
      broker,
      entry_price: body.entry_price || body.spot_price || body.underlying_spot || null,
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

    // 2. Persist into active_bots using serviceClient to bypass RLS
    let dbDeploymentId: string | null = null;
    let deploymentPersistenceError: string | null = null;
    try {
      const serviceClient = createServiceClient();
      const { data: botInserted, error: botErr } = await serviceClient
        .from('active_bots')
        .insert({
          user_id: user ? user.id : userId,
          strategy_name: strategyName,
          symbol: asset,
          mode: mode,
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
        console.warn('[Active Bots Insert Warning]:', botErr);
      }
    } catch (botCatchErr) {
      deploymentPersistenceError = botCatchErr instanceof Error ? botCatchErr.message : String(botCatchErr);
      console.warn('[Active Bots Insert Notice]:', botCatchErr);
    }
    if (!dbDeploymentId) {
      return NextResponse.json({
        error: 'Deployment could not be persisted under the authenticated account. No engine dispatch was attempted.',
        details: deploymentPersistenceError,
      }, { status: 503 });
    }

    // 3. Dispatch to GCP Cloud Run / Local Runner Engine
    let gcpData: any = null;
    let gcpDispatched = false;
    let gcpError: string | null = null;
    if (gcpUrl) {
      try {
        const gcpRes = await fetch(`${gcpUrl}/deploy`, {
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
            period: '3mo',
            capital: capital,
            allocated_capital: capital,
            risk_pct: 0.01,
            runner_state: runnerState,
            execution_manifest: manifest,
            strategy_id: revision?.strategy_id || null,
            strategy_revision: revision?.revision || null,
            strategy_ir: strategyIr,
            hibernates_at: hibernatesAt,
            mode: mode,
            broker_name: broker,
            broker: broker,
            byob_consent: byobConsent,
          }),
        });

        if (gcpRes.ok) {
          gcpData = await gcpRes.json().catch(() => null);
          const dispatch = resolveDeploymentDispatch(gcpData, { deploymentId: dbDeploymentId, ownerId: userId, mode: mode as 'PAPER' | 'LIVE' | 'LIVE_AUTO' });
          gcpDispatched = dispatch.dispatched;
          gcpError = dispatch.error || null;
        } else {
          const errText = await gcpRes.text().catch(() => 'Unknown engine error');
          gcpError = gcpRes.status === 401 || gcpRes.status === 403
            ? `Engine authentication failed (${gcpRes.status}). Check BACKTEST_RUNNER_SECRET on both services.`
            : `Engine returned ${gcpRes.status}: ${errText}`;
          console.error('[GCP Engine Deploy Error]:', gcpError);
        }
      } catch (gcpErr: any) {
        gcpError = gcpErr?.message || String(gcpErr);
        console.error('[GCP Engine Deploy Error - Network]:', gcpError);
      }
    }

    const finalDeploymentId = dbDeploymentId;
    const dispatch = resolveDeploymentDispatch(gcpData, { deploymentId: dbDeploymentId, ownerId: userId, mode: isLiveMode ? 'LIVE' : 'PAPER' });
    const resolvedStatus = dispatch.status;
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
          error: 'Deployment was dispatched, but its confirmed status could not be persisted.',
          gcp_dispatched: gcpDispatched,
          status: resolvedStatus,
          details: statusErr instanceof Error ? statusErr.message : String(statusErr),
        }, { status: 503 });
      }
    }

    // 4. Dispatch a truthful activation/queued notification. A failed engine
    // dispatch must never claim that a bot is active or monitoring live ticks.
    if (gcpDispatched || user?.email) {
      try {
        const { dispatchNotification } = await import('@/lib/notification-dispatcher');
        await dispatchNotification({
          userId,
          event: 'ORDER_EXECUTED',
          title: gcpDispatched ? `Trading Bot Online — ${strategyName} (${mode})` : `Trading Bot Activation Not Confirmed — ${strategyName} (${mode})`,
          body: gcpDispatched
            ? `Your quantitative strategy "${strategyName}" is now active and monitoring ${asset} on ${timeframe} intervals with ₹${capital.toLocaleString('en-IN')} capital allocation. Execution router: ${broker}.`
            : `Your quantitative strategy "${strategyName}" was saved, but the execution engine did not confirm activation. No live ticks or orders are being monitored; review the failed deployment before retrying.`,
          broker,
          strategyName,
          strategyId: finalDeploymentId,
          actionUrl: '/deployments',
          extra: {
            email: user?.email,
          },
        });
      } catch (notifErr) {
        console.warn('[Deploy Notification Dispatch Notice]:', notifErr);
      }
    }

    const { python_code: _enginePythonCode, ...safeEngineDeployment } = dispatch.deployment || {};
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
      mode: mode,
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

    return NextResponse.json({
      success: true,
      deploymentId: finalDeploymentId,
      status: resolvedStatus,
      mode: mode,
      broker: broker,
      feed_source: `${broker}_API_DELEGATED`,
      gcp_dispatched: gcpDispatched,
      gcp_error: gcpError || undefined,
      message: gcpDispatched
        ? `Strategy '${strategyName}' deployed to ${mode} trading engine via ${broker} data feed.`
        : `Strategy '${strategyName}' saved, but activation was not confirmed. The bot is not running; retry after resolving the engine error.`,
      data: dispatch.deployment ? { ...deploymentData, ...safeEngineDeployment, status: resolvedStatus } : deploymentData,
    });

  } catch (err: any) {
    console.error('[Deploy Error]:', err);
    return NextResponse.json({ success: false, code: err instanceof BrokerPaperRequiredError ? err.code : 'DEPLOYMENT_FAILED', error: err.message || 'Deployment failed' }, { status: err instanceof BrokerPaperRequiredError ? 403 : 500 });
  }
}
