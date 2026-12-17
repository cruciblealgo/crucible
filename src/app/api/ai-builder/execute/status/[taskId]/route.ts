import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { runnerConfiguration, runnerConfigurationResponse } from '@/lib/execution/backtest-contract';

export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ taskId: string }> }
) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user?.id) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  const { taskId } = await params;
  if (!taskId) return NextResponse.json({ success: false, code: 'TASK_ID_REQUIRED', error: 'taskId is required.' }, { status: 400 });
  const configuration = runnerConfiguration();
  if (!configuration) return runnerConfigurationResponse();
  try {
    const response = await fetch(`${configuration.url}/backtest/status/${encodeURIComponent(taskId)}`, {
      headers: { 'X-Service-Auth': configuration.secret, 'X-User-ID': user.id },
      cache: 'no-store',
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(15000)]),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      return NextResponse.json({ success: false, code: 'TASK_STATUS_UNAVAILABLE', error: result?.error || result?.detail || 'Task status is unavailable.', details: result }, { status: response.ok ? 502 : response.status });
    }
    return NextResponse.json(result);
  } catch (error) {
    if (req.signal.aborted) return NextResponse.json({ success: false, code: 'REQUEST_CANCELLED', error: 'Status request cancelled.' }, { status: 408 });
    console.error('[Async Backtest Status] Request failed', error);
    return NextResponse.json({ success: false, code: 'QUEUE_UNAVAILABLE', error: 'Backtest task status is unavailable.' }, { status: 503 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ taskId: string }> }
) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
  const { taskId } = await params;
  if (!taskId) return NextResponse.json({ success: false, code: 'TASK_ID_REQUIRED', error: 'taskId is required.' }, { status: 400 });
  const configuration = runnerConfiguration();
  if (!configuration) return runnerConfigurationResponse();
  try {
    const response = await fetch(`${configuration.url}/backtest/cancel/${encodeURIComponent(taskId)}`, {
      method: 'DELETE',
      headers: { 'X-Service-Auth': configuration.secret, 'X-User-ID': user.id },
      cache: 'no-store',
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(15000)]),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result || result.cancelled !== true) {
      return NextResponse.json({ success: false, code: 'TASK_CANCELLATION_NOT_CONFIRMED', error: result?.error || result?.detail || 'The execution worker did not confirm cancellation.', details: result }, { status: response.ok ? 409 : response.status });
    }
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (req.signal.aborted) return NextResponse.json({ success: false, code: 'REQUEST_CANCELLED', error: 'Cancellation request aborted.' }, { status: 408 });
    console.error('[Async Backtest Cancel] Request failed', error);
    return NextResponse.json({ success: false, code: 'QUEUE_UNAVAILABLE', error: 'Backtest cancellation is unavailable.' }, { status: 503 });
  }
}
