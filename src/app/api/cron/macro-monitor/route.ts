import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/service';
import { fetchMacroSeries, type MacroSeriesSummary } from '@/lib/macro/macro-feed';
import { evaluateMacroConditionDirect } from '@/lib/universe/conditional-portfolio-evaluator';
import type { MacroSeriesId } from '@/lib/macro/macro-catalog';

export const dynamic = 'force-dynamic';

function extractMacroNodes(node: any, out: Array<{ nodeId: string; condition: any }> = []) {
  if (!node || typeof node !== 'object') return out;
  if (node.type === 'if' && node.condition?.type === 'macro_indicator') {
    out.push({ nodeId: String(node.id || 'macro-rule'), condition: node.condition });
  }
  if (node.then) extractMacroNodes(node.then, out);
  if (node.else) extractMacroNodes(node.else, out);
  return out;
}

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization');
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const supabase = createServiceClient();
    const { data: bots, error } = await supabase
      .from('active_bots')
      .select('id, user_id, strategy_name, strategy_ir, status')
      .eq('status', 'ACTIVE')
      .limit(200);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const activeBots = Array.isArray(bots) ? bots : [];
    const macroCache = new Map<MacroSeriesId, MacroSeriesSummary>();
    const nowIso = new Date().toISOString();
    const triggered: Array<{ bot_id: string; user_id: string; series_id: string; value: string; threshold: string }> = [];

    for (const bot of activeBots) {
      const root = bot?.strategy_ir?.conditional_root || bot?.strategy_ir?.root;
      const macroNodes = extractMacroNodes(root);
      if (macroNodes.length === 0) continue;

      for (const item of macroNodes) {
        const seriesId = item.condition.series_id as MacroSeriesId;
        let series = macroCache.get(seriesId);
        if (!series) {
          try {
            series = await fetchMacroSeries(seriesId, { range: '2y' });
            macroCache.set(seriesId, series);
          } catch {
            continue;
          }
        }
        try {
          const evalRes = evaluateMacroConditionDirect(item.condition, series.observations, nowIso);
          if (evalRes.result) {
            triggered.push({
              bot_id: bot.id,
              user_id: bot.user_id,
              series_id: seriesId,
              value: evalRes.value,
              threshold: evalRes.threshold,
            });
          }
        } catch {
          // Warmup or missing series data fails closed
        }
      }
    }

    return NextResponse.json({
      success: true,
      checked_bots: activeBots.length,
      macro_series_fetched: macroCache.size,
      triggered_count: triggered.length,
      triggered,
      evaluated_at: nowIso,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Macro monitor failed' },
      { status: 500 },
    );
  }
}
