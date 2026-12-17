import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';

export const dynamic = 'force-dynamic';

type DeploymentRow = Record<string, any>;
type OwnedRecord = { table: typeof TABLES[number]; row: DeploymentRow };
const TABLES = ['active_bots'] as const;
const PATCH_ACTIONS = new Set(['STOP', 'EXTEND_PAPER']);
const PATCH_STATUSES = new Set(['ACTIVE', 'PAUSED', 'STOPPED']);
const RUNNER_MUTABLE_STATUSES = new Set(['ACTIVE', 'PAUSED', 'STOPPED']);
const TERMINAL_RUNNER_STATUSES = new Set(['STOPPED', 'COMPLETED', 'FAILED', 'ERROR']);

class RunnerLifecycleError extends Error {
  status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

function withoutPythonCode(record: DeploymentRow): DeploymentRow {
  const { python_code: _pythonCode, ...safeRecord } = record;
  return safeRecord;
}

async function authenticatedUser() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user?.id) return null;
  return user;
}

function finiteNumber(...values: unknown[]): number | null {
  for (const value of values) {
    if (value === null || value === undefined || value === '') continue;
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function presentDeployment(row: DeploymentRow, userId: string): DeploymentRow {
  const metaMatch = typeof row.python_code === 'string'
    ? row.python_code.match(/# CRUCIBLE_META: ({.*})/)
    : null;
  let meta: DeploymentRow = {};
  if (metaMatch) {
    try { meta = JSON.parse(metaMatch[1]); } catch {}
  }
  const status = typeof row.status === 'string' && row.status.trim()
    ? row.status.trim().toUpperCase()
    : 'UNKNOWN';
  const runnerState = row.runner_state && typeof row.runner_state === 'object' && !Array.isArray(row.runner_state)
    ? row.runner_state
    : {};
  const position = row.current_position ?? runnerState.current_position ?? null;
  const trades = row.trades ?? runnerState.trades ?? [];
  return {
    strategy_id: row.strategy_id ?? runnerState.strategy_id ?? null,
    strategy_revision: row.strategy_revision ?? runnerState.strategy_revision ?? null,
    execution_manifest: row.execution_manifest ?? runnerState.execution_manifest ?? null,
    current_position: position,
    trades,
    position_source: row.position_source ?? runnerState.position_source ?? (position ? 'RUNNER_STATE' : 'NONE'),
    benchmark: row.benchmark ?? runnerState.benchmark ?? {},
    execution_engine: row.execution_engine ?? runnerState.execution_engine ?? null,
    runner_backed: row.runner_backed ?? runnerState.runner_backed ?? false,
    id: row.id || row.deployment_id,
    user_id: userId,
    strategy_name: row.strategy_name || row.name || 'Quant Strategy',
    asset: row.symbol || row.asset || 'NIFTY50',
    symbol: row.symbol || row.asset || 'NIFTY50',
    timeframe: meta.timeframe || row.timeframe || '15m',
    capital: finiteNumber(meta.capital, row.capital, row.allocated_capital) ?? 100000,
    allocated_capital: finiteNumber(meta.capital, row.capital, row.allocated_capital) ?? 100000,
    status,
    mode: row.mode || 'PAPER',
    broker: meta.broker || row.broker || 'KOTAK_NEO',
    entry_price: finiteNumber(meta.entry_price, meta.spot_price, row.entry_price),
    net_credit: finiteNumber(meta.net_credit, row.net_credit),
    net_credit_pts: finiteNumber(meta.net_credit_pts, row.net_credit_pts),
    max_profit: finiteNumber(meta.max_profit, row.max_profit),
    max_profit_pts: finiteNumber(meta.max_profit_pts, row.max_profit_pts),
    max_loss: finiteNumber(meta.max_loss, row.max_loss),
    max_loss_pts: finiteNumber(meta.max_loss_pts, row.max_loss_pts),
    legs: meta.legs || row.legs || null,
    live_pnl: finiteNumber(meta.live_pnl, row.live_pnl),
    realized_pnl: finiteNumber(meta.realized_pnl, row.realized_pnl),
    unrealized_pnl: finiteNumber(meta.unrealized_pnl, row.unrealized_pnl),
    open_positions: finiteNumber(row.open_positions),
    created_at: row.created_at,
    hibernates_at: row.hibernates_at,
  };
}

function runnerConfig(userId: string) {
  const baseUrl = (process.env.GCP_BACKTEST_SERVICE_URL || process.env.BACKTEST_RUNNER_URL || '').trim().replace(/\/+$/, '');
  const secret = (process.env.BACKTEST_RUNNER_SECRET || '').trim();
  // A missing credential must never turn into an unauthenticated sensitive request.
  if (!baseUrl || !secret) return null;
  return {
    baseUrl,
    headers: { 'X-Service-Auth': secret, 'X-User-ID': userId },
  };
}

async function fetchRunner(userId: string, path: string, init: RequestInit = {}) {
  const config = runnerConfig(userId);
  if (!config) {
    throw new RunnerLifecycleError('Secure runner lifecycle is unavailable because BACKTEST_RUNNER_SECRET is not configured.', 503);
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort('Runner request timeout'), 5000);
  try {
    return await fetch(`${config.baseUrl}${path}`, {
      ...init,
      cache: 'no-store',
      signal: controller.signal,
      headers: { ...config.headers, ...(init.headers || {}) },
    });
  } catch (error: any) {
    throw new RunnerLifecycleError(`Runner lifecycle request failed: ${error?.message || String(error)}`);
  } finally {
    clearTimeout(timeoutId);
  }
}

async function runnerJson(response: Response): Promise<DeploymentRow> {
  const payload = await response.json().catch(() => null);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new RunnerLifecycleError('Runner returned an invalid lifecycle response.');
  }
  return payload;
}

function reconciledRunnerDeployment(payload: DeploymentRow, expectedStatus: string, userId: string) {
  const deployment = payload.deployment && typeof payload.deployment === 'object' && !Array.isArray(payload.deployment)
    ? payload.deployment as DeploymentRow
    : null;
  if (deployment?.user_id !== undefined && deployment.user_id !== userId) {
    throw new RunnerLifecycleError('Runner lifecycle response belonged to a different owner.');
  }
  const statuses = [payload.status, deployment?.status]
    .filter((value): value is string => typeof value === 'string' && Boolean(value.trim()))
    .map((value) => value.trim().toUpperCase());
  if (payload.success !== true || !statuses.includes(expectedStatus) || statuses.some((status) => status !== expectedStatus)) {
    throw new RunnerLifecycleError(`Runner did not confirm ${expectedStatus} lifecycle state.`);
  }
  return deployment;
}

async function findRunnerDeployment(userId: string, deploymentId: string) {
  const response = await fetchRunner(userId, `/deploy/paper/${encodeURIComponent(deploymentId)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new RunnerLifecycleError(`Runner ownership/status check failed (${response.status}).`);
  const payload = await runnerJson(response);
  if (payload.success !== true || !payload.deployment || payload.deployment.user_id !== userId) {
    throw new RunnerLifecycleError('Runner deployment ownership could not be verified.');
  }
  return withoutPythonCode(payload.deployment);
}

async function stopRunnerDeployment(userId: string, deploymentId: string) {
  const response = await fetchRunner(userId, `/deploy/stop/${encodeURIComponent(deploymentId)}`, { method: 'POST' });
  if (!response.ok) throw new RunnerLifecycleError(`Runner stop failed (${response.status}).`);
  return reconciledRunnerDeployment(await runnerJson(response), 'STOPPED', userId);
}

async function setRunnerStatus(userId: string, deploymentId: string, status: string, hibernatesAt?: string) {
  if (!RUNNER_MUTABLE_STATUSES.has(status)) throw new RunnerLifecycleError('Unsupported runner lifecycle status.', 400);
  const response = await fetchRunner(userId, `/deploy/status/${encodeURIComponent(deploymentId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, ...(hibernatesAt ? { hibernates_at: hibernatesAt } : {}) }),
  });
  if (!response.ok) throw new RunnerLifecycleError(`Runner status update failed (${response.status}).`);
  return reconciledRunnerDeployment(await runnerJson(response), status, userId);
}

function explicitlyRunnerBacked(row: DeploymentRow) {
  if (row.runner_backed === true || row.gcp_dispatched === true || row.runner_id || row.runner_url) return true;
  const engine = String(row.execution_engine || row.engine || row.source || '').toUpperCase();
  return engine.includes('GCP') || engine.includes('RUNNER') || engine.includes('CLOUD_RUN');
}

function runnerControlRequired(action: string, requestedStatus?: string) {
  if (action === 'STOP' || action === 'DELETE' || action === 'HIBERNATE' || action === 'EXTEND_PAPER') return true;
  return requestedStatus === 'ACTIVE' || requestedStatus === 'STOPPED';
}

async function loadOwnedRecords(serviceClient: any, userId: string, deploymentId: string): Promise<OwnedRecord[]> {
  const records: OwnedRecord[] = [];
  const errors: string[] = [];
  for (const table of TABLES) {
    const { data, error } = await serviceClient
      .from(table)
      .select('*')
      .eq('id', deploymentId)
      .eq('user_id', userId);
    if (error) {
      errors.push(`${table}: ${error.message || 'query failed'}`);
      continue;
    }
    for (const row of data || []) {
      if (row.id === deploymentId && row.user_id === userId) records.push({ table, row });
    }
  }
  if (errors.length) throw new Error(`Deployment ownership lookup failed (${errors.join('; ')})`);
  return records;
}

function mutationFailed(result: { error?: any; count?: number | null; data?: any[] | null }) {
  if (result.error) return { error: result.error };
  // Some PostgREST configurations omit counts. A returned representation is
  // then the only reliable way to distinguish an owner match from a no-op.
  if (result.count === 0 || (Array.isArray(result.data) && result.data.length === 0)) {
    return { notFound: true };
  }
  return null;
}

async function mutateOwned(
  serviceClient: any,
  userId: string,
  records: OwnedRecord[],
  operation: 'update' | 'delete',
  values?: DeploymentRow,
) {
  if (!records.length) return false;
  for (const { table, row } of records) {
    const expectedRevision = Number(row.state_revision || 0) - 1;
    const updateValues = operation === 'update' ? { ...values, state_revision: row.state_revision } : undefined;
    const query = serviceClient.from(table)[operation](...(operation === 'update' ? [updateValues] : []));
    const { data, error, count } = await query
      .eq('id', row.id)
      .eq('user_id', userId)
      .eq('state_revision', expectedRevision)
      .select('id', { count: 'exact' });
    const failure = mutationFailed({ data, error, count });
    if (failure?.error) throw new Error(`${table}: ${failure.error.message || 'Database mutation failed'}`);
    if (failure?.notFound) throw new Error(`${table}: owned deployment changed during mutation; no success was confirmed`);
  }
  return true;
}

async function lifecycleDispatch(
  serviceClient: any,
  userId: string,
  deploymentId: string,
  action: 'STOP' | 'DELETE' | 'STATUS' | 'EXTEND_PAPER' | 'HIBERNATE',
  requestedStatus?: string,
  hibernatesAt?: string,
) {
  const records = await loadOwnedRecords(serviceClient, userId, deploymentId);
  const runnerConfigured = Boolean((process.env.GCP_BACKTEST_SERVICE_URL || process.env.BACKTEST_RUNNER_URL || '').trim());
  const config = runnerConfig(userId);
  const explicitlyBacked = records.some(({ row }) => explicitlyRunnerBacked(row));
  if (!config && (explicitlyBacked || (runnerConfigured && runnerControlRequired(action, requestedStatus)))) {
    throw new RunnerLifecycleError('A configured runner cannot be securely reconciled; lifecycle state was not changed.', 503);
  }

  // A verified 404 establishes that this is a DB-only record. Every other
  // runner response must be valid before any database mutation can succeed.
  let runnerDeployment: DeploymentRow | null = null;
  if (config) {
    runnerDeployment = await findRunnerDeployment(userId, deploymentId);
    if (!runnerDeployment && explicitlyBacked) {
      throw new RunnerLifecycleError('Runner-backed deployment is missing from the execution engine. Manual reconciliation is required before changing lifecycle state.', 409);
    }
  }
  if (!records.length && !runnerDeployment) {
    return { found: false as const, status: requestedStatus || 'STOPPED' };
  }

  let confirmedStatus = action === 'STOP' || action === 'DELETE' ? 'STOPPED' : action === 'HIBERNATE' ? 'HIBERNATED' : requestedStatus || 'ACTIVE';
  if (runnerDeployment) {
    const runnerStatus = String(runnerDeployment.status || '').toUpperCase();
    if (action === 'STOP' || action === 'DELETE' || action === 'HIBERNATE') {
      if (action === 'HIBERNATE') {
        if (!TERMINAL_RUNNER_STATUSES.has(runnerStatus)) await stopRunnerDeployment(userId, deploymentId);
        confirmedStatus = 'HIBERNATED';
      } else if (!TERMINAL_RUNNER_STATUSES.has(runnerStatus)) {
        const stopped = await stopRunnerDeployment(userId, deploymentId);
        confirmedStatus = String(stopped?.status || 'STOPPED').toUpperCase();
      } else if (runnerStatus !== 'STOPPED') {
        // FAILED/COMPLETED is not running, but its actual terminal state remains truthful.
        confirmedStatus = runnerStatus;
      }
    } else {
      const nextStatus = action === 'EXTEND_PAPER' ? 'ACTIVE' : requestedStatus!;
      if (nextStatus === 'ACTIVE') {
        if (action === 'EXTEND_PAPER') {
          if (runnerStatus !== 'HIBERNATED' || !hibernatesAt || new Date(hibernatesAt).getTime() <= Date.now()) {
            throw new RunnerLifecycleError('Only HIBERNATED deployments with a future extension can be reactivated.', 409);
          }
        } else if (runnerStatus !== 'PAUSED') {
          throw new RunnerLifecycleError('Only PAUSED deployments can resume; create a new deployment after a terminal state.', 409);
        }
      }
      const updated = nextStatus === 'STOPPED'
        ? await stopRunnerDeployment(userId, deploymentId)
        : await setRunnerStatus(userId, deploymentId, nextStatus, hibernatesAt);
      confirmedStatus = String(updated?.status || nextStatus).toUpperCase();
    }
  }

  const guardedRecords = records.map(record => ({
    ...record,
    row: { ...record.row, state_revision: Number(record.row.state_revision || 0) + 1 },
  }));
  return { found: true as const, records: guardedRecords, status: confirmedStatus };
}

export async function GET() {
  try {
    const user = await authenticatedUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const userId = user.id;
    const serviceClient = createServiceClient();

    const dbDeployments: DeploymentRow[] = [];
    const seenIds = new Set<string>();
    for (const table of TABLES) {
      const { data, error } = await serviceClient
        .from(table)
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error) {
        console.warn(`[Fetch ${table} Notice]:`, error.message);
        continue;
      }
      for (const row of data || []) {
        if (row.user_id !== userId) continue;
        if (seenIds.has(row.id)) continue;
        seenIds.add(row.id);
        dbDeployments.push(presentDeployment(row, userId));
      }
    }

    let gcpDeployments: DeploymentRow[] = [];
    const config = runnerConfig(userId);
    if (config) {
      try {
        const response = await fetchRunner(userId, `/deployments`);
        if (response.ok) {
          const gcpJson = await runnerJson(response);
          gcpDeployments = (Array.isArray(gcpJson.deployments) ? gcpJson.deployments : [])
            .filter((row: DeploymentRow) => row?.user_id === userId)
            .map((row: DeploymentRow) => ({
              ...presentDeployment(withoutPythonCode(row), userId),
              created_at: row.created_at,
              hibernates_at: row.hibernates_at,
              runner_backed: true,
            }));
        }
      } catch {
        // The engine is optional for an account-scoped list.
      }
    }

    const combinedMap = new Map<string, DeploymentRow>();
    dbDeployments.forEach((row) => combinedMap.set(row.id, row));
    gcpDeployments.forEach((row) => {
      // The runner owns live lifecycle state; stale DB values must not mask a
      // running bot. Omit unknown runner PnL/positions rather than inventing 0.
      if (!combinedMap.has(row.id)) combinedMap.set(row.id, row);
      else {
        const databaseRow = combinedMap.get(row.id)!;
        const merged: DeploymentRow = { ...databaseRow, ...row, runner_backed: true };
        for (const field of ['live_pnl', 'realized_pnl', 'unrealized_pnl', 'open_positions']) {
          if (row[field] === null || row[field] === undefined) merged[field] = databaseRow[field] ?? null;
        }
        combinedMap.set(row.id, merged);
      }
    });

    const now = Date.now();
    const fiveMarketDaysMs = 5 * 24 * 60 * 60 * 1000;
    const results = [];
    for (const row of combinedMap.values()) {
      if (row.mode === 'PAPER' && row.status === 'ACTIVE') {
        const createdAtTime = row.created_at ? new Date(row.created_at).getTime() : 0;
        const isExpired = row.hibernates_at
          ? new Date(row.hibernates_at).getTime() < now
          : createdAtTime > 0 && now - createdAtTime > fiveMarketDaysMs;
        if (isExpired) {
          const lifecycle = await lifecycleDispatch(serviceClient, userId, String(row.id), 'HIBERNATE');
          if (!lifecycle.found || !lifecycle.records?.length) {
            return NextResponse.json({ error: 'Expired deployment could not be reconciled with persistent storage.' }, { status: 409 });
          }
          const changed = await mutateOwned(serviceClient, userId, lifecycle.records, 'update', { status: 'HIBERNATED' });
          if (!changed) return NextResponse.json({ error: 'Expired deployment could not be hibernated.' }, { status: 409 });
          results.push({
            ...row,
            status: 'HIBERNATED',
            is_hibernated: true,
            hibernation_reason: '5-Market-Day Forward Test Window Concluded',
            can_extend: true,
          });
          continue;
        }
      }
      results.push(withoutPythonCode(row));
    }

    return NextResponse.json({ success: true, deployments: results });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to fetch deployments' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await authenticatedUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();
    const deploymentId = typeof body.deployment_id === 'string' ? body.deployment_id.trim() : '';
    const action = typeof body.action === 'string' ? body.action.toUpperCase() : '';
    const status = typeof body.status === 'string' ? body.status.toUpperCase() : '';
    if (!deploymentId) return NextResponse.json({ error: 'deployment_id is required' }, { status: 400 });
    if (action && !PATCH_ACTIONS.has(action)) {
      return NextResponse.json({ error: 'Unsupported deployment action' }, { status: 400 });
    }
    if (!action && !PATCH_STATUSES.has(status)) {
      return NextResponse.json({ error: 'Unsupported deployment status' }, { status: 400 });
    }

    const serviceClient = createServiceClient();
    const hibernatesAt = action === 'EXTEND_PAPER'
      ? new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString()
      : undefined;
    const lifecycleAction = action || 'STATUS';
    const lifecycle = await lifecycleDispatch(
      serviceClient, user.id, deploymentId, lifecycleAction, status, hibernatesAt,
    );
    if (!lifecycle.found) return NextResponse.json({ error: 'Deployment not found' }, { status: 404 });
    if (!lifecycle.records?.length) {
      // A runner-only record has no database rows to mutate. Its confirmed
      // runner status is still returned rather than a fabricated DB success.
      return NextResponse.json({ success: true, status: lifecycle.status, hibernates_at: hibernatesAt });
    }

    const values = action === 'EXTEND_PAPER'
      ? { status: lifecycle.status, hibernates_at: hibernatesAt }
      : { status: lifecycle.status };
    const changed = await mutateOwned(serviceClient, user.id, lifecycle.records, 'update', values);
    if (!changed) return NextResponse.json({ error: 'Deployment not found' }, { status: 404 });
    return NextResponse.json({ success: true, status: lifecycle.status, hibernates_at: hibernatesAt });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Failed to update deployment' },
      { status: err instanceof RunnerLifecycleError ? err.status : 500 },
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await authenticatedUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const id = new URL(req.url).searchParams.get('id')?.trim();
    if (!id) return NextResponse.json({ error: 'id parameter is required' }, { status: 400 });
    const serviceClient = createServiceClient();
    const lifecycle = await lifecycleDispatch(serviceClient, user.id, id, 'DELETE');
    if (!lifecycle.found) return NextResponse.json({ error: 'Deployment not found' }, { status: 404 });
    if (!lifecycle.records?.length) {
      return NextResponse.json({ error: 'Runner-only deployment was stopped but has no deletable database record.' }, { status: 409 });
    }
    const changed = await mutateOwned(serviceClient, user.id, lifecycle.records, 'delete');
    if (!changed) return NextResponse.json({ error: 'Deployment not found' }, { status: 404 });
    return NextResponse.json({ success: true, status: lifecycle.status });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Failed to delete deployment' },
      { status: err instanceof RunnerLifecycleError ? err.status : 500 },
    );
  }
}
