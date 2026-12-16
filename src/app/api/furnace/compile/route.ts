import { NextResponse } from 'next/server';
import { compileWithFurnace } from '@/lib/furnace-compiler-client';
import { createClient } from '@/lib/supabase/server';
import { verifyTurnstile, checkGuestCap, runWithLLMConcurrencyLimit } from '@/lib/llm-defense-guard';
import { checkRateLimit, RATE_LIMIT_PRESETS } from '@/lib/rate-limiter';
import { classifyPromptIntentSemantic } from '@/lib/quant-copilot';
import { recordCompileTelemetry } from '@/lib/furnace-telemetry';

export const dynamic = 'force-dynamic';

interface FurnaceCompilePayload {
  prompt: string;
  market_regime?: 'US' | 'INDIA';
  stream?: boolean;
  turnstile_token?: string;
  /** Multi-turn refinement: the user's clarifying answer to a previous CLARIFY response */
  refinement?: string;
  /** DSL from the previous CLARIFY response (carries context for the retry) */
  previous_dsl?: string;
}

export async function POST(req: Request) {
  // ── Ring 1: Rate Limiting (protects GPU/compute budget) ──
  const rateLimitCheck = checkRateLimit(req, RATE_LIMIT_PRESETS.AI_BUILDER);
  if (!rateLimitCheck.success) {
    return rateLimitCheck.errorResponse;
  }

  try {
    const body: FurnaceCompilePayload = await req.json();
    const { prompt, market_regime, turnstile_token, refinement, previous_dsl } = body;

    if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0) {
      return NextResponse.json({ error: 'Prompt is required' }, { status: 400 });
    }

    // ── Ring 2: Prompt length cap (prevents GPU payload bomb attacks) ──
    const MAX_PROMPT_CHARS = 3000;
    if (prompt.trim().length > MAX_PROMPT_CHARS) {
      return NextResponse.json(
        { error: `Prompt exceeds maximum length (${MAX_PROMPT_CHARS} chars). Please summarise your strategy.` },
        { status: 400 }
      );
    }

    // ── Ring 3: Intent Classification — reject non-strategy prompts before GPU ──
    const intent = await classifyPromptIntentSemantic(prompt);
    if (intent === 'QUANT_QNA') {
      return NextResponse.json(
        {
          status: 'CLARIFY',
          message: 'This appears to be a question rather than a strategy specification. Furnace-1 compiles algorithmic trading strategies. For quantitative Q&A, use the Crucible Copilot.',
          source: 'INTENT_CLASSIFIER',
          latency_ms: 0,
          tokens_generated: 0,
        },
        { status: 200 }
      );
    }
    if (intent === 'NON_FINANCE') {
      return NextResponse.json(
        {
          status: 'REFUSE',
          message: 'Crucible is dedicated strictly to quantitative finance and algorithmic strategy design. Non-financial prompts are not supported.',
          source: 'INTENT_CLASSIFIER',
          latency_ms: 0,
          tokens_generated: 0,
        },
        { status: 200 }
      );
    }

    // ── Ring 4: Cloudflare Turnstile Verification (guests only) ──
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      const turnstileCheck = await verifyTurnstile(req, turnstile_token);
      if (!turnstileCheck.success) {
        return NextResponse.json(
          { error: turnstileCheck.error || 'Bot verification required to use the AI compiler.' },
          { status: 403 }
        );
      }
    }

    // ── Ring 5: Guest Cap — unauthenticated users get 1 free compilation ──
    const guestCheck = await checkGuestCap(req);
    if (!guestCheck.allowed) {
      return guestCheck.errorResponse!;
    }

    // ── Ring 6: Concurrency Queue — prevent GPU overload from parallel requests ──
    const result = await runWithLLMConcurrencyLimit(() =>
      compileWithFurnace(prompt, market_regime, refinement, previous_dsl)
    );

    // ── SLA Telemetry: record Tier 0 vs Tier 1 hit rate ──
    recordCompileTelemetry({
      source_raw: result.source,
      status: result.status,
      latency_ms: result.latency_ms,
      tokens_generated: result.tokens_generated,
      market_regime: market_regime,
      is_authenticated: !!user,
      is_refinement: !!(refinement && previous_dsl),
    });

    return NextResponse.json({
      status: result.status,
      dsl: result.dsl,
      ast: result.ast,
      message: result.message,
      source: result.source,
      latency_ms: result.latency_ms,
      tokens_generated: result.tokens_generated,
    });

  } catch (err: any) {
    return NextResponse.json(
      {
        status: 'ERROR',
        error: err.message || 'Internal Compiler Error',
        latency_ms: 0,
      },
      { status: 500 }
    );
  }
}