import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { STRATEGY_ZOO_CATALOG, type StrategyArchetypeMetadata } from '@/lib/strategy-zoo';
import { findRebalancePolicyBlueprintById } from '@/lib/rebalance-policy-catalog';
import { normalizeLegacyBlueprintToMasterSchema, getBlueprintExecutionSupport } from '@/lib/strategyCompiler';
import { StrategyMasterSchema } from '@/schemas/masterSchema';
import { preflightStrategy } from '@/lib/execution/preflight';
import { blueprintCertification } from '@/lib/execution/blueprint-certification';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const file = searchParams.get('file');
    const market = searchParams.get('market');
    const search = searchParams.get('search');

    // 1. If requesting a specific template by id or file, return the normalized full strategy JSON
    if (id || file) {
      const targetMarket = market === 'US' || market === 'us_equities' ? 'US' : 'INDIA';
      const policyMatch = id ? findRebalancePolicyBlueprintById(id, targetMarket) : undefined;

      let match: StrategyArchetypeMetadata | undefined = policyMatch;
      let parsed: any = policyMatch?.resolved_strategy;

      if (!parsed) {
        match = STRATEGY_ZOO_CATALOG.find(
          (s) =>
            (id && s.strategy_id.toLowerCase() === id.toLowerCase()) ||
            (file && s.file.toLowerCase() === file.toLowerCase()) ||
            (id && s.file.toLowerCase() === `${id.toLowerCase()}.json`)
        );

        const targetFile = match?.file || file || (id ? (id.endsWith('.json') ? id.toLowerCase() : `${id.toLowerCase()}.json`) : null);
        if (!targetFile) {
          return NextResponse.json({ error: 'Template not found' }, { status: 404 });
        }

        const candidates = [
          path.join(process.cwd(), 'docs', 'schemas', 'strategies', targetFile),
          path.join(process.cwd(), '.next', 'standalone', 'docs', 'schemas', 'strategies', targetFile),
          path.join(process.cwd(), '.next', 'docs', 'schemas', 'strategies', targetFile),
          path.join(process.cwd(), 'standalone', 'docs', 'schemas', 'strategies', targetFile),
          path.resolve(__dirname, '../../../../../docs/schemas/strategies', targetFile),
          path.resolve(__dirname, '../../../../docs/schemas/strategies', targetFile),
          path.join('/var', 'task', 'docs', 'schemas', 'strategies', targetFile),
          path.join('/var', 'task', '.next', 'standalone', 'docs', 'schemas', 'strategies', targetFile),
        ];
        const filePath = candidates.find((c) => fs.existsSync(c));
        if (!filePath) {
          return NextResponse.json({ error: `Template file ${targetFile} not found on disk` }, { status: 404 });
        }

        const rawJson = await fs.promises.readFile(filePath, 'utf-8');
        parsed = JSON.parse(rawJson);
      }

      const isRebal = parsed.config_type === 'PORTFOLIO_REBALANCE' || Array.isArray(parsed.portfolio_assets);
      const legacy = normalizeLegacyBlueprintToMasterSchema(parsed);
      const support = getBlueprintExecutionSupport(parsed, legacy.normalized);
      const cleanName = match?.name || legacy.normalized.meta.name;
      const template = {
        ...legacy.normalized,
        meta: {
          ...legacy.normalized.meta,
          name: cleanName,
        },
        strategy_id: parsed.blueprint_id || parsed.strategy_id || match?.strategy_id || id,
        blueprint_id: parsed.blueprint_id || match?.strategy_id || id,
        strategyName: cleanName,
        strategy_name: cleanName,
        symbol: isRebal ? 'PORTFOLIO_REBALANCE' : legacy.normalized.market.symbols[0],
        asset: isRebal ? 'PORTFOLIO_REBALANCE' : legacy.normalized.market.symbols[0],
        timeframeDisplay: legacy.normalized.timeframe.candle_interval,
        blueprint_support: support,
        blueprint_normalization_errors: legacy.errors,
        legacy_blueprint: parsed,
        ...(parsed.policy_rule ? { policy_rule: parsed.policy_rule } : {}),
        ...(parsed._policy ? { _policy: parsed._policy } : {}),
      };
      const validated = StrategyMasterSchema.safeParse(template);
      if (!validated.success) {
        return NextResponse.json({
          success: false,
          error: 'Blueprint normalization did not produce valid StrategyMasterSchema IR.',
          code: 'BLUEPRINT_IR_INVALID',
          details: validated.error.issues,
          blueprint_support: support,
        }, { status: 422 });
      }

      const execution = preflightStrategy(template, 'BACKTEST', {
        legacyBlueprint: { errors: legacy.errors, support },
      });
      if (execution.ok) {
        return NextResponse.json({ success: false, code: 'BLUEPRINT_CERTIFICATION_REQUIRED', error: 'This catalog draft has no reviewed execution certification.', preflight: execution.decisions }, { status: 422 });
      }
      return NextResponse.json({
        success: true,
        template,
        execution_support: support,
        executable: false,
        certification: blueprintCertification(String(template.blueprint_id)),
        execution_error: { code: execution.code, error: execution.error, issues: execution.issues },
        preflight: execution.preflight,
      });
    }

    // 2. Return catalog list (filterable by market and search keyword)
    let filtered: StrategyArchetypeMetadata[] = STRATEGY_ZOO_CATALOG;

    if (market && market !== 'all') {
      filtered = filtered.filter((s) => s.market === market);
    }

    if (search && search.trim()) {
      const q = search.toLowerCase().trim();
      filtered = filtered.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.strategy_id.toLowerCase().includes(q) ||
          s.mechanism.toLowerCase().includes(q) ||
          s.style.toLowerCase().includes(q)
      );
    }

    return NextResponse.json({
      success: true,
      count: filtered.length,
      total: STRATEGY_ZOO_CATALOG.length,
      templates: filtered,
    });
  } catch (err: any) {
    console.error('[Strategies Templates API Error]:', err);
    return NextResponse.json({ error: err.message || 'Internal server error' }, { status: 500 });
  }
}
