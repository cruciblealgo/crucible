import { NextResponse } from 'next/server';
import { checkRateLimit, RATE_LIMIT_PRESETS } from '@/lib/rate-limiter';
import {
  verifyTurnstile,
  checkGuestCap,
  runWithLLMConcurrencyLimit,
} from '@/lib/llm-defense-guard';
import { invokeByokLlm, resolveSavedByokConfig } from '@/lib/byok-llm';
import { StrategyMasterSchema } from '@/schemas/masterSchema';

export const dynamic = 'force-dynamic';

type StrategyIR = Record<string, unknown>;

const SOURCE_PAYLOAD_KEYS = new Set([
  'pythoncode',
  'signalcode',
  'generatedcode',
  'sourcecode',
  'wrapperpythoncode',
  'pinescriptcode',
]);

function containsSourcePayload(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsSourcePayload);
  if (!value || typeof value !== 'object') return false;

  return Object.entries(value).some(([key, nested]) => {
    const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    return SOURCE_PAYLOAD_KEYS.has(normalizedKey) || containsSourcePayload(nested);
  });
}

function validateGeneratedIR(parsedData: unknown): StrategyIR {
  if (!parsedData || typeof parsedData !== 'object' || Array.isArray(parsedData)) {
    throw new Error('The model response must be a JSON object.');
  }
  if (containsSourcePayload(parsedData)) {
    throw new Error('The model response contains a forbidden generated source payload.');
  }

  const envelope = parsedData as Record<string, unknown>;
  const candidate = envelope.strategy_ir || envelope.resolved_strategy || parsedData;
  const result = StrategyMasterSchema.safeParse(candidate);
  if (!result.success) {
    throw new Error(`Invalid StrategyMasterSchema: ${result.error.issues.map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`).join('; ')}`);
  }
  if (result.data.entry_conditions.length === 0) {
    throw new Error('Invalid StrategyMasterSchema: entry_conditions must not be empty.');
  }
  if (containsSourcePayload(result.data)) {
    throw new Error('Strategy IR must not contain generated source payloads.');
  }
  return result.data as StrategyIR;
}

export async function POST(req: Request) {
  // Enforce rate limiting to protect LLM quota
  const rateLimitCheck = checkRateLimit(req, RATE_LIMIT_PRESETS.AI_BUILDER);
  if (!rateLimitCheck.success) {
    return rateLimitCheck.errorResponse;
  }

  try {
    const apiKey =
      process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_API_KEY ||
      process.env.NEXT_PUBLIC_GEMINI_API_KEY;
    const openRouterKey = process.env.OPENROUTER_API_KEY;

    const byok = await resolveSavedByokConfig();
    if (!byok.provider && !openRouterKey && !apiKey) {
      return NextResponse.json(
        {
          error:
            'No BYOK AI provider configured. Add your free NVIDIA NIM key (https://build.nvidia.com) or local Ollama URL in Crucible Settings.',
        },
        { status: 400 }
      );
    }

    const body = await req.json();
    const { prompt, user_prompt, text, query, message, indicators = [], timeframe = '15m', riskParams = {} } = body;
    const promptText = prompt || user_prompt || text || query || message;

    if (!promptText) {
      return NextResponse.json({ error: 'Prompt is required' }, { status: 400 });
    }

    // ── Ring 1: Cloudflare Turnstile Verification ──
    const turnstileCheck = await verifyTurnstile(req, body.turnstile_token);
    if (!turnstileCheck.success) {
      return NextResponse.json({ error: turnstileCheck.error }, { status: 403 });
    }

    // ── Ring 2: 1-Shot Guest Cap Enforcement ──
    const guestCheck = await checkGuestCap(req);
    if (!guestCheck.allowed) {
      return guestCheck.errorResponse!;
    }

    const systemInstruction = `You are an institutional quantitative trading engineer.
Convert the user strategy into a normalized StrategyMasterSchema JSON document.
This is data for a deterministic backtesting engine, not a source-code generation task.
Never return source code, scripts, functions, markdown, or a substitute strategy.

Return VALID JSON ONLY in one of these forms:
1. The StrategyMasterSchema object directly (preferred).
2. {"strategy_ir": { ...StrategyMasterSchema... }}.
3. A synthesis object whose resolved_strategy field contains the StrategyMasterSchema.

The StrategyMasterSchema must contain:
- meta: {name, version: "1.0.0", author, description, tags, archetype}
- market: {exchange, asset_class, symbols: [symbol]}
- timeframe: {candle_interval, entry_window, mandatory_square_off}
- entry_conditions: a non-empty array of {logic: "AND"|"OR", direction?, conditions} blocks
- exit_conditions and execution_legs as needed by the strategy
- risk_management: {target_profit, stop_loss, trailing_sl?, max_daily_loss?, max_trades_per_day?, position_sizing, position_size_value}
- supervisor_limits with drawdown and open-position limits

Conditions contain only indicator, params, field, operator, and compare_to. compare_to
may be a number, a supported string token, or an indicator reference with params/field.
Risk target_profit and stop_loss use {mode, value}, with modes such as PERCENTAGE,
POINTS, RUPEES, SL_MULTIPLIER, or ATR_MULTIPLE. Use only enum values supported by the
existing StrategyMasterSchema. Use the requested timeframe and selected indicators
where appropriate. If the request cannot be represented, return a clear JSON error
instead of inventing a different strategy.`;

    const userMessage = `Create a quantitative strategy for: "${promptText}". Timeframe: "${timeframe}". Selected Indicators: ${
      indicators.length > 0 ? (Array.isArray(indicators) ? indicators.join(', ') : JSON.stringify(indicators)) : 'Auto-select best fit'
    }. Risk profile: ${JSON.stringify(riskParams)}`;

    let parsedData: any = null;

    // ── Ring 4: Throttled LLM Worker Concurrency Queue ──
    parsedData = await runWithLLMConcurrencyLimit(async () => {
      let result: any = null;

      // Tier 1: User-Supplied BYOK LLM (NVIDIA NIM / OpenAI / Anthropic / Gemini / OpenRouter / Ollama)
      if (!result && byok.provider) {
        try {
          const byokRes = await invokeByokLlm({
            messages: [
              { role: 'system', content: systemInstruction },
              { role: 'user', content: userMessage },
            ],
            temperature: 0.0,
            timeoutMs: 18000,
          });
          const rawText = byokRes.content;
          if (rawText) {
            const firstBrace = rawText.indexOf('{');
            const lastBrace = rawText.lastIndexOf('}');
            if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
              const jsonSub = rawText.slice(firstBrace, lastBrace + 1);
              result = JSON.parse(jsonSub);
            } else {
              result = JSON.parse(rawText.replace(/^```(?:json)?\n?|```$/g, '').trim());
            }
          }
        } catch (err: any) {
          console.warn('[Agentic Builder] BYOK LLM failed, trying direct OpenRouter/Gemini fallback if configured...', err?.message || err);
        }
      }

      // Tier 2: Ultra-Fast Direct Gemini Fallback (~1s, Free Tier)
      if (!result && apiKey) {
        const candidateModels = ['gemini-flash-lite-latest', 'gemini-3.8-flash', 'gemini-3.7-flash'];
        for (const model of candidateModels) {
          try {
            const response = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                },
                signal: AbortSignal.timeout(6000),
                body: JSON.stringify({
                  contents: [{ parts: [{ text: userMessage }] }],
                  systemInstruction: { parts: [{ text: systemInstruction }] },
                  generationConfig: {
                    responseMimeType: 'application/json',
                    temperature: 0.0,
                    topP: 0.1,
                  },
                }),
              }
            );

            const data = await response.json();
            if (response.ok) {
              const responseText = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
              result = JSON.parse(responseText.replace(/```json\n?|```/g, '').trim());
              if (result) break;
            }
          } catch {}
        }
      }

      // Tier 3: OpenRouter Multi-Model Fallback
      if (!result && openRouterKey && openRouterKey.trim() !== '') {
        const openRouterModels = [
          'meta-llama/llama-3.3-70b-instruct',
          'deepseek/deepseek-chat',
          'anthropic/claude-sonnet-4.5',
          'anthropic/claude-haiku-4.5',
        ];

        for (const model of openRouterModels) {
          try {
            const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${openRouterKey.trim()}`,
                'HTTP-Referer': 'https://crucible-quant.com',
                'X-Title': 'Crucible Agentic Quant Builder',
              },
              signal: AbortSignal.timeout(6000),
              body: JSON.stringify({
                model,
                messages: [
                  { role: 'system', content: systemInstruction },
                  { role: 'user', content: userMessage },
                ],
                response_format: { type: 'json_object' },
                temperature: 0.1,
              }),
            });

            if (res.ok) {
              const orData = await res.json();
              const text = orData.choices?.[0]?.message?.content || '';
              if (text) {
                result = JSON.parse(text.replace(/```json\n?|```/g, '').trim());
                if (result) break;
              }
            }
          } catch {
            // try next model
          }
        }
      }

      return result;
    });

    if (!parsedData) {
      return NextResponse.json(
        { error: 'All AI model providers failed to compile strategy. Please check your API keys or retry.' },
        { status: 500 }
      );
    }

    let strategyIR: StrategyIR;
    try {
      strategyIR = validateGeneratedIR(parsedData);
    } catch (validationError: any) {
      console.warn('[Agentic Builder] Model returned invalid strategy IR:', validationError?.message || validationError);
      return NextResponse.json(
        { success: false, error: validationError?.message || 'Model returned invalid strategy IR.' },
        { status: 422 }
      );
    }

    const metadata = strategyIR.meta as { name?: unknown; description?: unknown };
    return NextResponse.json({
      success: true,
      status: 'success',
      data: parsedData,
      strategy_ir: strategyIR,
      strategy_name: typeof metadata.name === 'string' ? metadata.name : 'Quant Strategy',
      description: typeof metadata.description === 'string' ? metadata.description : '',
      strategy: strategyIR,
      backtest_metrics: null,
      backtest_status: 'AWAITING_BACKTEST_RUN',
      message: 'Strategy IR synthesized and validated. Run a separate deterministic backtest to obtain measured performance.',
    });
  } catch (error: any) {
    console.error('[Gemini Agentic Builder Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to generate strategy' },
      { status: 500 }
    );
  }
}


