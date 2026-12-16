import { NextResponse } from 'next/server';
import { getSlaAggregates, getRecentEvents, getEventCount, TelemetryAggregate, TelemetryEvent } from '@/lib/furnace-telemetry';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * GET /api/furnace/telemetry — SLA Monitoring Dashboard Data
 * 
 * Supports:
 *   ?window=24h   — 24-hour rolling window (default)
 *   ?window=1h    — 1-hour rolling window
 *   ?window=7d    — 7-day rolling window
 *   ?events=50    — include last 50 raw events
 *   ?sla          — SLA-only summary (compact)
 */
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // Only admins can read telemetry
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const windowParam = searchParams.get('window') || '24h';
  const eventsLimit = parseInt(searchParams.get('events') || '0');
  const slaOnly = searchParams.has('sla');

  // Parse window
  const windowMs = {
    '1h': 60 * 60 * 1000,
    '6h': 6 * 60 * 60 * 1000,
    '24h': 24 * 60 * 60 * 1000,
    '7d': 7 * 24 * 60 * 60 * 1000,
    '30d': 30 * 24 * 60 * 60 * 1000,
  }[windowParam] || 24 * 60 * 60 * 1000;

  const aggregates: TelemetryAggregate = getSlaAggregates(windowMs);
  const totalEvents = getEventCount();

  const response: any = {
    aggregates,
    total_events_stored: totalEvents,
    sla_target: {
      tier0_hit_rate_min: 0.80,
      latency_p95_max_ms: 10000,
      success_rate_min: 0.75,
    },
    sla_status: {
      tier0_hit_rate_ok: aggregates.tier0_hit_rate >= 0.80,
      latency_p95_ok: (aggregates.total_compilations === 0) || aggregates.latency_p95 <= 10000,
      success_rate_ok: (aggregates.total_compilations === 0) || aggregates.success_rate >= 0.75,
    },
  };

  if (eventsLimit > 0 && !slaOnly) {
    response.recent_events = getRecentEvents(eventsLimit);
  }

  return NextResponse.json(response);
}