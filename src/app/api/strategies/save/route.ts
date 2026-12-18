import { NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { executionPreflight } from '@/lib/execution/execution-input';
import { preflightFailureResponse } from '@/lib/execution/backtest-contract';
import { revisionRepository, RevisionConflictError, RevisionIdentitySchema, StrategyRevisionError } from '@/lib/execution/revisions';
import { blueprintCertification } from '@/lib/execution/blueprint-certification';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const supabase = await createServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ success: false, code: 'AUTH_REQUIRED', error: 'Authentication required to save a canonical strategy revision.' }, { status: 401 });
    }
    const body = await req.json();
    const candidate = body.strategy_ir ?? body.strategy_spec ?? body.strategy_schema ?? body.schema ?? body.resolved_strategy ?? body.strategy;
    const rawIR = candidate?.resolved_strategy ?? candidate?.strategy_ir ?? candidate;
    const assetClass = String(rawIR?.market?.asset_class || rawIR?.asset_class || '').toUpperCase();
    const isDerivIR = (assetClass === 'OPTIONS' || assetClass === 'FUTURES') && Boolean(rawIR?.meta && rawIR?.market && rawIR?.timeframe);
    const parsed = executionPreflight(body);
    if (parsed.ok === false && !isDerivIR && !['SEMANTICS_UNSUPPORTED', 'BLUEPRINT_CERTIFICATION_REQUIRED'].includes(parsed.code)) return preflightFailureResponse(parsed);
    const strategyIR = parsed.ok ? parsed.strategyIR : rawIR;
    if (!strategyIR || typeof strategyIR !== 'object' || Array.isArray(strategyIR)) {
      return NextResponse.json({ success: false, code: 'IR_INVALID', error: 'A StrategyMasterSchema object is required to save a revision.' }, { status: 422 });
    }
    const identity = RevisionIdentitySchema.safeParse({
      strategyId: body.strategy_id,
      parentRevision: body.parent_revision === undefined ? null : body.parent_revision,
    });
    if (!identity.success) return NextResponse.json({ success: false, code: 'REVISION_REFERENCE_INVALID', error: 'strategy_id must be a UUID and parent_revision must be a positive integer.', details: identity.error.issues }, { status: 422 });
    const revision = await revisionRepository().insertRevision({
      userId: user.id,
      strategyId: identity.data.strategyId,
      parentRevision: identity.data.parentRevision,
      strategyIR,
      certification: parsed.ok ? undefined : { status: 'SEMANTICS_UNSUPPORTED', decisions: { BACKTEST: { issues: parsed.issues } } },
      provenance: {
        source: 'STRATEGY_STUDIO',
        name: body.strategy_name || body.strategyName || strategyIR.meta?.name,
        authoring: body.authoring_provenance || {},
        preflight: parsed.ok ? parsed.decisions : (parsed.preflight || { BACKTEST: { issues: parsed.issues } }),
        ...(rawIR?.blueprint_id ? { blueprint_id: rawIR.blueprint_id, legacy_blueprint: rawIR.legacy_blueprint } : {}),
        ...(rawIR?.blueprint_id ? { blueprint_certification: blueprintCertification(String(rawIR.blueprint_id)) } : {}),
      },
    });
    return NextResponse.json({ success: true, revision, strategy_id: revision.strategy_id, strategy_revision: revision.revision, ir_hash: revision.ir_hash, certification_status: revision.certification_status }, { status: 201 });
  } catch (error) {
    if (error instanceof StrategyRevisionError) {
      return NextResponse.json({ success: false, code: error.code, error: error.message }, { status: 422 });
    }
    if (error instanceof RevisionConflictError) {
      return NextResponse.json({ success: false, code: error.code, error: error.message }, { status: 409 });
    }
    if (error instanceof SyntaxError) return NextResponse.json({ success: false, code: 'IR_INVALID', error: 'Malformed JSON body.' }, { status: 400 });
    console.error('[Canonical Revision Save] Failed', error);
    return NextResponse.json({ success: false, code: 'REVISION_PERSISTENCE_FAILED', error: 'Canonical strategy revision could not be persisted.' }, { status: 503 });
  }
}
