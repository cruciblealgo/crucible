import { NextResponse } from 'next/server';
import { SynthesisSpecSchema } from '@/schemas/synthesisSpec';
import {
  synthesizeStrategyWithFallback,
  validateInputGuardrails,
  parsePromptSignals,
  detectPromptIssues,
  buildSynthesisSpecResponse,
  mapToPydanticArchetype,
} from '@/lib/strategyCompiler';
import { getUnsetRequiredFields, getUnsetFieldsFromStrategy, REQUIRED_FIELD_BY_PATH } from '@/lib/compliance/requiredFields';
import { checkRateLimit, RATE_LIMIT_PRESETS } from '@/lib/rate-limiter';
import { verifyTurnstile, runWithLLMConcurrencyLimit } from '@/lib/llm-defense-guard';
import {
  beginGuestGenerationAttempt,
  GENERATION_ATTEMPT_HEADER,
  isSuccessfulStrategyOutcome,
  settleGenerationAttempt,
  type GenerationAttempt,
} from '@/lib/generation-attempts';
import { compileWithFurnace } from '@/lib/furnace-compiler-client';
import { isUsMarketSymbol } from '@/lib/market-hours';
import { healStrategyPayload } from '@/lib/furnace-self-healing';
import {
  classifyPromptIntent,
  classifyPromptIntentSemantic,
  generateQuantQnAResponse,
} from '@/lib/quant-copilot';
import { matchViralStrategy } from '@/lib/viral-strategies';
import { classifyPromptToBlueprint, applyRefinementToStrategy } from '@/lib/blueprints/classifier';
import { matchStrategyArchetype } from '@/lib/strategy-zoo';
import { isFibonacciPrompt, specLooksLikeEma921, textSatisfiesIdentity } from '@/lib/strategy-identity';
import { buildConversationalStrategyResponse } from '@/lib/conversational-agent';
import { isRebalancePrompt } from '@/lib/rebalance-prompt-synthesizer';
import { preflightStrategy } from '@/lib/execution/preflight';
import { computePortfolioMacroSensitivity } from '@/lib/macro/macro-sensitivity';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Global in-memory deterministic strategy cache (prompt -> synthesis spec)
const PROMPT_SPEC_CACHE = new Map<string, any>();

function quotaErrorResponse(result: {
  code: string;
  error: string;
  tier?: string;
  quota?: number;
}, status: number) {
  return {
    error: result.error,
    code: result.code,
    guestCapReached: result.code === 'guest_cap_reached',
    dailyLimitReached: result.code === 'daily_limit_reached',
    ...(result.tier ? { tier: result.tier } : {}),
    ...(result.quota !== undefined ? { quota: result.quota } : {}),
  };
}

/**
 * Resolves multi-turn conversational context for chat-based strategy generation.
 * When a user provides follow-up instructions, corrections ("no, the option buying strategy"),
 * or refinements, synthesizes a context-enriched prompt and marks it as a follow-up.
 */
function resolveConversationalContext(
  promptText: string,
  messages: any[],
  resolvedPreviousStrategy: any
): {
  isFollowUp: boolean;
  contextualPrompt: string;
  mergedSubject?: string;
  isConversion?: boolean;
} {
  const lp = (promptText || '').trim().toLowerCase();

  // If there's no conversation history and no previous strategy, it's a cold prompt
  if ((!messages || messages.length <= 1) && !resolvedPreviousStrategy) {
    return { isFollowUp: false, contextualPrompt: promptText };
  }

  // Find the previous user prompt in the thread
  let lastUserMsg = '';
  if (Array.isArray(messages) && messages.length > 1) {
    for (let i = messages.length - 2; i >= 0; i--) {
      if (messages[i]?.role === 'user' && messages[i]?.content) {
        lastUserMsg = String(messages[i].content).trim();
        break;
      }
    }
  }

  const prev = resolvedPreviousStrategy ? (resolvedPreviousStrategy.resolved_strategy || resolvedPreviousStrategy) : null;
  const prevName = prev?.meta?.name || prev?.strategy_name || prev?.name || '';
  const prevAuthor = prev?.meta?.author || '';

  // Markers indicating the user's message is an explicit parameter modification, negation, or conversion
  const isCorrection = /^(no|not|nah|nope|wait|actually|i meant|rather|instead)\b/i.test(lp);
  const isConversion = /\b(convert\s+to|switch\s+to|change\s+to|make\s+(?:it|this)\s+(?:an?\s+)?)(option\s*buying|option\s*scalping|calls?|puts?|ce|pe)\b/i.test(lp);
  const isExplicitSlotMod = /^(change|set|update|modify|increase|decrease|adjust|tweak|trail)\s+(the\s+)?(sl|stop\s*loss|target|tp|take\s*profit|timeframe|time\s*frame|tf|candle|lot\s*size|lots?|capital|risk|period|entry\s*time|square[\s-]?off)/i.test(lp);
  const hasContinuator = /^(and\b|also\b|now\s+add)\s+(change|set|update|make\s+it|use\s+\d+|add\s+indicator|trail)/i.test(lp);
  const isUseThisStrategy =
    /\b(use|apply|build|run|trade|test|deploy|backtest|implement|load|synthesize)\s+(this|that|the|the\s+above)\s*(strategy|setup|rules?|indicators?|system)?\b/i.test(lp) ||
    /^(use|build|run|trade|test|deploy)\s+(this|it)\b/i.test(lp);

  // If the prompt specifies a standalone strategy, recognized archetype, or entry conditions, it is NEVER a follow-up
  const isStandaloneStrategy =
    (/\b(straddle|strangle|condor|butterfly|iron\s*fly|orb|opening\s*range|vcp|pairs\s*trad|crossover|golden\s*cross|death\s*cross)\b/i.test(lp) && !isUseThisStrategy) ||
    ((/\b(when|if)\b/i.test(lp) && /\b(crosses|below|above|rsi|macd|supertrend|vwap|bollinger)\b/i.test(lp)) && !isUseThisStrategy) ||
    (/^(buy|sell|short|trade)\s+(banknifty|nifty|finnifty|sensex|spy|qqq|reliance|tcs|tatamotors|hdfc|nvda|aapl|tsla)\b/i.test(lp) && !isUseThisStrategy);

  const isFollowUp = !isStandaloneStrategy && (isCorrection || isConversion || isExplicitSlotMod || hasContinuator || isUseThisStrategy);

  if (!isFollowUp) {
    return { isFollowUp: false, contextualPrompt: promptText };
  }

  // Build subject from previous strategy name or last user prompt
  const subjectParts: string[] = [];
  if (prevName) subjectParts.push(prevName);
  else if (lastUserMsg) subjectParts.push(lastUserMsg);

  if (prevAuthor && !subjectParts.some((s) => s.toLowerCase().includes(prevAuthor.toLowerCase()))) {
    subjectParts.push(prevAuthor);
  }

  const baseSubject = subjectParts.join(' ');
  let cleanMod = promptText.replace(/^(no|not|nah|nope|wait|actually|i meant|rather|instead)[,\s]*/i, '').trim();
  cleanMod = cleanMod.replace(/^(the|a|an)\s+/i, '').trim();
  
  // When referring to previous strategy ("use this strategy in nifty option buying"), enrich contextual prompt
  const contextualPrompt = isUseThisStrategy && baseSubject
    ? `${baseSubject} ${promptText}`
    : promptText;

  return {
    isFollowUp: true,
    contextualPrompt,
    mergedSubject: baseSubject,
    isConversion: isConversion || isUseThisStrategy,
  };
}

export async function POST(req: Request) {
  // 1. Enforce rate limiting to protect free Gemini/Groq token budget
  const rateLimitCheck = checkRateLimit(req, RATE_LIMIT_PRESETS.AI_BUILDER);
  if (!rateLimitCheck.success) {
    return rateLimitCheck.errorResponse;
  }

  let activeAttempt: GenerationAttempt | null = null;
  const suppliedAttemptId = req.headers.get(GENERATION_ATTEMPT_HEADER);
  let responseAttemptId = suppliedAttemptId;
  const respond = async (payload: unknown, status = 200): Promise<NextResponse> => {
    const response = NextResponse.json(payload, { status });
    if (responseAttemptId) response.headers.set(GENERATION_ATTEMPT_HEADER, responseAttemptId);

    if (activeAttempt) {
      const settlement = await settleGenerationAttempt(activeAttempt, { status, payload });
      if (!settlement.ok) {
        const failure = NextResponse.json(
          {
            error: settlement.error || 'Generation attempt outcome could not be persisted',
            code: settlement.code || 'quota_unavailable',
          },
          { status: settlement.status || 503 }
        );
        failure.headers.set(GENERATION_ATTEMPT_HEADER, activeAttempt.attemptId);
        activeAttempt = null;
        return failure;
      }
      activeAttempt = null;
    }
    return response;
  };

  try {
    const body = await req.json();
    const {
      prompt,
      user_prompt,
      text,
      query,
      message,
      messages = [],
      conversation = [],
      previousStrategy,
      asset,
      timeframe,
      period = '3mo',
      entry_time,
      square_off_time,
      initial_capital,
      capital,
      attachment,
      attachments,
    } = body;

    const attachedItem = attachment || (Array.isArray(attachments) && attachments[0]) || null;
    let promptText = prompt || user_prompt || text || query || message;
    if ((!promptText || promptText.trim().length === 0) && attachedItem) {
      promptText = `Analyze attached chart screenshot: ${attachedItem.name || 'Chart Image'}`;
    }
    if (!promptText || promptText.trim().length === 0) {
      return NextResponse.json({ error: 'Prompt is required' }, { status: 400 });
    }

    // ── Ring 1: Cloudflare Turnstile Verification ──
    const turnstileCheck = await verifyTurnstile(req, body.turnstile_token);
    if (!turnstileCheck.success) {
      return NextResponse.json({ error: turnstileCheck.error }, { status: 403 });
    }

    // Obvious Q&A bypasses strategy quotas (but not the ordinary IP limit above).
    // auto reserves first, then the server-owned semantic classifier releases Q&A.
    const requestedIntent = req.headers.get('x-prompt-intent');
    const hintIntent = classifyPromptIntent(promptText);
    const obviousQna = requestedIntent === 'qna' ||
      (requestedIntent === null && hintIntent !== 'FORGE_STRATEGY');
    if (requestedIntent !== 'qna' && requestedIntent !== 'strategy' && requestedIntent !== 'auto' && requestedIntent !== null) {
      return NextResponse.json({ error: 'Invalid prompt intent' }, { status: 400 });
    }

    if (!obviousQna) {
      const reservation = await beginGuestGenerationAttempt(req, {
        prompt: promptText,
        isQnaHint: obviousQna,
      });
      responseAttemptId = reservation.attemptId;
      if (!reservation.ok) {
        return NextResponse.json(quotaErrorResponse(reservation, reservation.status), {
          status: reservation.status,
          ...(reservation.attemptId
            ? { headers: { [GENERATION_ATTEMPT_HEADER]: reservation.attemptId } }
            : {}),
        });
      }
      activeAttempt = reservation.attempt;
    }

    // Extract strategy from messages history if previousStrategy wasn't explicitly sent
    // This ensures persistent context — once a strategy exists in the chat, we're always in refinement mode
    let resolvedPreviousStrategy = previousStrategy;
    if (!resolvedPreviousStrategy && messages.length > 1) {
      for (let i = messages.length - 1; i >= 0; i--) {
        const msg = messages[i];
        if (msg?.synthesis_spec) { resolvedPreviousStrategy = msg.synthesis_spec; break; }
        if (msg?.strategy && typeof msg.strategy === 'object') { resolvedPreviousStrategy = msg.strategy; break; }
      }
    }

    // ── Multi-Turn Conversational Memory & Context Resolution ──
    const convoContext = resolveConversationalContext(promptText, messages, resolvedPreviousStrategy);
    const effectivePromptText = convoContext.contextualPrompt;

    // ── Semantic Intent Synthesis: Routing Questions vs Strategy Mutations ──
    const isRebalance = isRebalancePrompt(effectivePromptText || promptText);
    const promptIntent = isRebalance
      ? 'FORGE_STRATEGY'
      : await classifyPromptIntentSemantic(effectivePromptText || promptText, {
          activeStrategy: resolvedPreviousStrategy,
          messages,
        });

    if (promptIntent === 'QUANT_QNA' || promptIntent === 'NON_FINANCE') {
      const qnaAttempt = activeAttempt;
      activeAttempt = null;
      if (qnaAttempt) {
        const released = await settleGenerationAttempt(qnaAttempt, {
          status: 200,
          payload: { success: true, is_qna: true },
        });
        if (!released.ok) {
          return NextResponse.json(
            { error: released.error, code: released.code },
            { status: released.status || 503, headers: { [GENERATION_ATTEMPT_HEADER]: qnaAttempt.attemptId } }
          );
        }
      }

      const prevForQnA = resolvedPreviousStrategy ? (resolvedPreviousStrategy.resolved_strategy || resolvedPreviousStrategy) : null;
      
      // Detect US market context from multiple sources: explicit body param, active strategy symbol, AND prompt text
      const isUs =
        body.market === 'US' ||
        body.marketRegime === 'US' ||
        isUsMarketSymbol(prevForQnA?.symbol || prevForQnA?.market?.symbol || '') ||
        /\b(SPY|QQQ|NVDA|AAPL|TSLA|MSFT|AMZN|META|GOOGL|IWM|DIA|VIX|SPX|NDX|DJI|NYSE|NASDAQ|CBOE|FINRA|SEC|PDT|Alpaca|IBKR|Interactive Brokers|Robinhood|Webull|0DTE|Fed Funds|FOMC|US Treasury|Reg T)\b/i.test(promptText);
      
      // Detect Indian market context from prompt or active strategy
      const isIndiaOnly =
        !isUs &&
        (/\b(nifty|banknifty|finnifty|sensex|reliance|hdfc|zerodha|angel|upstox|dhan|sebi|stt|ist)\b/i.test(promptText) ||
         (prevForQnA?.symbol && !isUsMarketSymbol(prevForQnA.symbol)));

      let marketContext: string;
      if (isUs) {
        marketContext = 'US Equities & Options (NYSE/NASDAQ/CBOE)';
      } else if (isIndiaOnly) {
        marketContext = 'Indian Equities & F&O (NSE/BSE)';
      } else {
        marketContext = 'Dual-Market: Indian Equities & F&O (NSE/BSE) and US Equities & Options (NYSE/NASDAQ/CBOE). Note: Crucible does not support MCX commodities or Crypto.';
      }

      const isMacroQuery = /\b(macro|crude|oil|brent|wti|interest\s*rate|rate\s*hike|rate\s*cut|fed|fomc|rbi|inflation|cpi|yield|10y|treasury|vix|dollar|dxy|usdinr|rupee|gold)\b/i.test(promptText);
      let macroGroundTruthNote = '';
      if (isMacroQuery && prevForQnA) {
        try {
          const portfolioAssets = Array.isArray(prevForQnA.portfolio_assets) && prevForQnA.portfolio_assets.length > 0
            ? prevForQnA.portfolio_assets.map((a: any) => ({
                sym: String(a.sym || a.symbol || '').toUpperCase(),
                weightPct: Number(a.weightPct ?? a.target_weight ?? 0),
              })).filter((a: any) => a.sym && a.weightPct > 0)
            : prevForQnA.market?.symbols?.[0]
            ? [{ sym: String(prevForQnA.market.symbols[0]).toUpperCase(), weightPct: 100 }]
            : [];

          if (portfolioAssets.length > 0) {
            const report = await computePortfolioMacroSensitivity({
              assets: portfolioAssets,
              isUS: isUs || ['NASDAQ', 'NYSE', 'NYSE_ARCA', 'NYSE_AMERICAN', 'BATS', 'US_EQUITY'].includes(String(prevForQnA.market?.exchange || '').toUpperCase()),
              lookback: '5y',
            });
            const lines = report.factors.map((f) => {
              const shockText = f.median_portfolio_return_during_shock_pct !== null
                ? `median 20d return ${f.median_portfolio_return_during_shock_pct >= 0 ? '+' : ''}${f.median_portfolio_return_during_shock_pct}% (worst ${f.worst_portfolio_return_during_shock_pct}%) across ${f.shock_episodes_count} episodes`
                : `${f.shock_episodes_count} shock episodes observed`;
              return `• **${f.label}** (latest ${f.latest_value} on ${f.latest_date}): correlation \`${f.portfolio_correlation}\`, beta \`${f.portfolio_beta}\` | *${f.shock_label}*: ${shockText}`;
            });
            macroGroundTruthNote = `\n\n---\n**Verified Historical Macro Sensitivity (${report.sample_start} to ${report.sample_end}, ${report.aligned_trading_days} trading days):**\n${lines.join('\n')}\n\n_${report.non_advisory_notice}_`;
          }
        } catch {
          // Non-fatal: continue with QnA if macro upstream is temporarily unreachable
        }
      }

      const qnaResponse = await generateQuantQnAResponse({
        prompt: promptText,
        activeStrategy: prevForQnA,
        messages,
        marketContext,
      });

      return respond({
        success: true,
        is_qna: true,
        explanation: `${qnaResponse.answer}${macroGroundTruthNote}`,
        disclaimer: qnaResponse.disclaimer,
        quotes: qnaResponse.quotes || [],
        suggested_refinements: qnaResponse.suggestedRefinements || [],
        suggested_action: qnaResponse.suggestedAction || null,
        // Preserve active strategy unchanged
        strategy: prevForQnA,
        synthesis_spec: resolvedPreviousStrategy || null,
      }, 200);
    }

    // A client Q&A hint can bypass only Q&A quota, never strategy quota. If the
    // semantic server classification selects generation, reserve before any cache
    // refinement or provider path is allowed to produce a strategy.
    if (!activeAttempt) {
      const reservation = await beginGuestGenerationAttempt(req, { prompt: promptText });
      responseAttemptId = reservation.attemptId;
      if (!reservation.ok) {
        return NextResponse.json(quotaErrorResponse(reservation, reservation.status), {
          status: reservation.status,
          ...(reservation.attemptId
            ? { headers: { [GENERATION_ATTEMPT_HEADER]: reservation.attemptId } }
            : {}),
        });
      }
      activeAttempt = reservation.attempt;
    }

    function isExplicitRefinement(pText: string): boolean {
      const lp = pText.trim().toLowerCase();
      if (pText.length > 120 || /\b(1\.|2\.|3\.|step\s*1|step\s*2|entry:|exit:|to\s+model|follow\s+these\s+steps)\b/i.test(lp)) {
        return false;
      }

      // If prompt specifies entry conditions, technical indicators, or standalone archetypes, it is a NEW strategy
      const isStandaloneStrategy =
        /\b(straddle|strangle|condor|butterfly|iron\s*fly|orb|opening\s*range|vcp|pairs\s*trad|crossover|golden\s*cross|death\s*cross)\b/i.test(lp) ||
        (/\b(when|if)\b/i.test(lp) && /\b(crosses|below|above|rsi|macd|supertrend|vwap|bollinger)\b/i.test(lp)) ||
        /^(buy|sell|short|trade)\s+(banknifty|nifty|finnifty|sensex|spy|qqq|reliance|tcs|tatamotors|hdfc|nvda|aapl|tsla)\b/i.test(lp);
      if (isStandaloneStrategy) {
        return false;
      }

      return (
        // Conversational corrections and clarifications: "no, the option buying strategy", "not stocks, options", "i meant option buying"
        /^(no|not|nah|nope|wait|actually|i meant|rather|instead)\b/i.test(lp) ||
        // Conversions to options or equity: require explicit command verbs: "convert to options", "make it option buying", "switch to options"
        /\b(convert\s+to|switch\s+to|change\s+to|make\s+(?:it|this)\s+(?:an?\s+)?)(option\s*buying|option\s*scalping|calls?|puts?|ce|pe)\b/i.test(lp) ||
        // Direct parameter tweaks
        /^(change|set|update|modify|increase|decrease|adjust|tweak|trail|add)\s+(the\s+)?(sl|stop\s*loss|target|tp|take\s*profit|timeframe|time\s*frame|tf|candle|lot\s*size|lots?|capital|risk|period|entry\s*time|square[\s-]?off|exit\s*time|filter|indicator|\d+\s*ema|\d+\s*sma|ema|sma|rsi|vwap|macd|supertrend)/i.test(lp) ||
        /^(square[-\s]*off|exit\s*time|auto\s*exit)\s*(to|at|is|=)?\s*(0?[9]|1[0-5]):([0-5][0-9])/i.test(lp) ||
        /^(entry|enter|start)\s*(time\s*)?(to|at|is|=)?\s*(0?[9]|1[0-5]):([0-5][0-9])/i.test(lp) ||
        /^(add\s+)?(\d+\s*)?(ema|sma|rsi|vwap|macd|supertrend)\s*(filter|indicator)?/i.test(lp) ||
        /^(use defaults|proceed|confirm|run backtest|execute)$/i.test(lp) ||
        /^(sl|tp|stop\s*loss|target|take\s*profit)\s*(to|at|is|=)?\s*(\d+(\.\d+)?%?|\d+\s*pts?)/i.test(lp) ||
        /^(timeframe|time\s*frame|tf|candle)\s*(to|at|is|=)?\s*(1m|3m|5m|10m|15m|30m|1h|4h|1d|daily)/i.test(lp) ||
        /\b(test|switch|change|run)\s+(this|it)?\s*(on|to|with)\s*(1m|3m|5m|10m|15m|30m|1h|4h|1d|daily)\b/i.test(lp) ||
        /^(lots?|quantity)\s*(to|at|is|=)?\s*\d+/i.test(lp) ||
        /^(for|on|in|with)\s+(banknifty|nifty|finnifty|sensex|spy|qqq)\s*$/i.test(lp)
      );
    }

    const isRefinement = !!resolvedPreviousStrategy && Object.keys(resolvedPreviousStrategy).length > 0 && (isExplicitRefinement(promptText) || convoContext.isFollowUp);

    // Extract existing baseline from previous strategy to preserve context during refinements
    const prev = resolvedPreviousStrategy ? (resolvedPreviousStrategy.resolved_strategy || resolvedPreviousStrategy) : null;
    const prevAsset = prev?.market?.symbol || prev?.market?.symbols?.[0] || prev?.symbol || prev?.asset || asset;
    const prevTimeframe = prev?.timeframe?.candle_interval || (typeof prev?.timeframe === 'string' ? prev?.timeframe : null) || prev?.timeframeDisplay || timeframe;

    // Parse NLP signals from the prompt with fallback to previousStrategy defaults
    const parsedSignals = parsePromptSignals(promptText, {
      asset: prevAsset || 'NIFTY50',
      timeframe: prevTimeframe || '15m',
      indicators: prev?.entry_condition?.indicators,
    });

    // When refining an existing strategy: lock asset & timeframe to the strategy's values unless
    // the user's prompt explicitly names a DIFFERENT asset or timeframe.
    // This prevents short refinement phrases ("change sl to 2%") from accidentally switching instruments.
    const promptMentionsNewAsset = prevAsset
      ? parsedSignals.asset !== prevAsset && parsedSignals.asset !== 'NIFTY50'
      : false;
    const promptMentionsNewTf = prevTimeframe
      ? parsedSignals.timeframe !== prevTimeframe && parsedSignals.timeframe !== '15m'
      : false;

    const prevSquareOff = prev?.timeframe?.mandatory_square_off || prev?.timeframe?.square_off_time || prev?.exit_condition?.square_off_time || square_off_time;
    const effectiveSquareOff = (isRefinement && prevSquareOff && !promptText.match(/square[-\s]*off|exit\s*(?:time|at)|auto\s*exit/i))
      ? prevSquareOff
      : (square_off_time || prevSquareOff);

    const effectiveAsset = (isRefinement && !promptMentionsNewAsset && prevAsset)
      ? prevAsset
      : parsedSignals.asset;
    const effectiveTimeframe = (isRefinement && !promptMentionsNewTf && prevTimeframe)
      ? prevTimeframe
      : parsedSignals.timeframe;

    // Check guardrails & contradictory constraints
    const guardrails = validateInputGuardrails({
      prompt: promptText,
      asset: effectiveAsset,
      timeframe: effectiveTimeframe,
      period,
      entry_time,
      square_off_time: effectiveSquareOff,
      initial_capital: initial_capital !== undefined ? initial_capital : capital,
    });

    if (!guardrails.valid) {
      return respond(
        {
          error: guardrails.errors.join('; '),
          validation_errors: guardrails.errors,
        },
        422
      );
    }

    // Let the AI synthesizer interpret the prompt directly without blocking on keyword heuristics.

    const promptCacheKey = `${(effectivePromptText || promptText).trim().toLowerCase()}__${effectiveAsset.toUpperCase()}__${effectiveTimeframe}__${period}__${capital ?? initial_capital ?? 100000}__${entry_time ?? ''}__${square_off_time ?? ''}`;
    let spec: any = null;

    // Skip cache for refinements — resolvedPreviousStrategy changes the output entirely
    if (!resolvedPreviousStrategy && PROMPT_SPEC_CACHE.has(promptCacheKey)) {
      const cached = PROMPT_SPEC_CACHE.get(promptCacheKey);
      if (cached) {
        try {
          spec = JSON.parse(JSON.stringify(cached));
        } catch {
          spec = { ...cached };
        }
      }
    }

    // ── Tier 0A: Refinement Parameter Engine (< 1ms, 0 tokens) ──
    // If the user is refining an existing strategy (e.g. "change sl to 10 points", "switch to banknifty", "test on 5m"):
    // Deterministically update the strategy slots without invoking hallucinating LLMs.
    if (isRefinement && resolvedPreviousStrategy && !spec) {
      const refinedStrategy = applyRefinementToStrategy(resolvedPreviousStrategy, promptText, parsedSignals);
      if (refinedStrategy) {
        const symbol = refinedStrategy.market?.symbols?.[0] || effectiveAsset;
        const timeframe = refinedStrategy.timeframe?.candle_interval || effectiveTimeframe;
        const slDisplay = refinedStrategy.risk_management?.stop_loss_points
          ? `${refinedStrategy.risk_management.stop_loss_points} pts`
          : refinedStrategy.risk_management?.stop_loss_pct != null
          ? `${refinedStrategy.risk_management.stop_loss_pct}%`
          : 'None (Signal Reversal / Session Close)';
        const tpDisplay = refinedStrategy.risk_management?.take_profit_points
          ? `${refinedStrategy.risk_management.take_profit_points} pts`
          : refinedStrategy.risk_management?.take_profit_pct != null
          ? `${refinedStrategy.risk_management.take_profit_pct}%`
          : 'None (Trailing / Signal Exit)';

        const conversationalSummary = buildConversationalStrategyResponse({
          strategy: refinedStrategy,
          userPrompt: promptText,
          isRefinement: true,
          isConversion: /\b(option\s*buying|option\s*scalp|options?|calls?|puts?|ce|pe)\b/i.test(promptText),
          priorStrategyName: prev?.meta?.name || prev?.name,
        });

        spec = buildSynthesisSpecResponse({
          identified_archetype: refinedStrategy.meta?.archetype || 'REFINED_QUANTITATIVE_STRATEGY',
          plain_english_summary: conversationalSummary,
          resolved_strategy: refinedStrategy,
        }, {
          prompt: promptText,
          asset: symbol,
          timeframe,
          period,
          initial_capital: initial_capital !== undefined ? initial_capital : capital,
          isRefinement: true,
          previousStrategy: resolvedPreviousStrategy,
        });

        spec._meta = {
          provider: 'Crucible Certified Blueprint Engine',
          source: 'BLUEPRINT_REFINEMENT',
          latency_ms: 1,
          tokens: 0,
          cost: '$0.00 (Zero API Token Hit)',
          confidence_score: 1.0,
        };
      }
    }

    // Tier -1 (viral registry) and Tier 0B (blueprint registry) bypassed so all new prompts go directly to the LLM pipeline.

    // ── Direct Quantitative Synthesis Pipeline (Tier 1: Bedrock -> Tier 2: Azure AI -> Tier 3: Gemini/Groq -> Tier 4: Furnace-1) ──
    if (!spec) {
      spec = await runWithLLMConcurrencyLimit(() =>
        synthesizeStrategyWithFallback({
          prompt: effectivePromptText,
          asset: effectiveAsset,
          timeframe: effectiveTimeframe,
          period,
          initial_capital: initial_capital !== undefined ? initial_capital : capital,
          entry_time,
          square_off_time,
          messages: messages.length > 0 ? messages : conversation,
          previousStrategy: resolvedPreviousStrategy || null,
          isRefinement,
        })
      );
    }

    // ── Furnace-1 Closed-Loop Self-Healing: Pre-flight AST normalization ──
    if (spec?.resolved_strategy) {
      try {
        const healingResult = healStrategyPayload(spec.resolved_strategy);
        if (healingResult.repaired) {
          spec.resolved_strategy = healingResult.healedStrategy;
          spec._furnace_self_healed = true;
          spec._furnace_fixes_applied = healingResult.fixesApplied;
        }
      } catch (healErr) {
        console.warn('[AI Builder] Pre-flight self-healing warning:', healErr);
      }

      if (isFibonacciPrompt(promptText) && specLooksLikeEma921(spec.resolved_strategy)) {
        const fibMatch = classifyPromptToBlueprint(promptText, parsedSignals);
        if (fibMatch.blueprintId === 'PRICE_ACTION_FIBONACCI_PULLBACK' && fibMatch.synthesizedSpec) {
          spec.resolved_strategy = fibMatch.synthesizedSpec;
          spec.identified_archetype = 'CUSTOM';
          spec.plain_english_summary = `🎯 **${fibMatch.blueprint.name}**\n\n${fibMatch.blueprint.description}`;
          spec._meta = {
            ...(spec._meta || {}),
            source: 'BLUEPRINT_REGISTRY',
            blueprint_id: fibMatch.blueprintId,
            identity_restored: 'FIBONACCI',
          };
        }
      }
    }

    // Pre-validation schema normalization: sanitize LLM synthesis output so valid models don't fail Zod validation
    if (spec) {
      spec.identified_archetype = mapToPydanticArchetype(
        spec.identified_archetype || spec.resolved_strategy?.meta?.archetype || 'CUSTOM'
      );

      let conf = typeof spec.confidence_score === 'number' ? spec.confidence_score : parseFloat(String(spec.confidence_score || '0.85'));
      if (isNaN(conf)) conf = 0.85;
      if (conf > 1 && conf <= 100) conf = conf / 100;
      spec.confidence_score = Math.max(0, Math.min(1, conf));

      if (!spec.plain_english_summary || typeof spec.plain_english_summary !== 'string' || spec.plain_english_summary.trim().length < 10) {
        const desc = spec.resolved_strategy?.meta?.description || spec.resolved_strategy?.meta?.name;
        spec.plain_english_summary = (desc && desc.trim().length >= 10)
          ? desc.trim()
          : `Quantitative algorithmic trading strategy synthesized for ${spec.resolved_strategy?.market?.symbols?.[0] || effectiveAsset || 'NIFTY'}.`;
      }

      if (!spec.parsed_parameters || typeof spec.parsed_parameters !== 'object') {
        spec.parsed_parameters = {};
      }
      const sym = spec.resolved_strategy?.market?.symbols?.[0] || effectiveAsset || 'NIFTY50';
      const tf = typeof spec.resolved_strategy?.timeframe === 'string'
        ? spec.resolved_strategy.timeframe
        : (spec.resolved_strategy?.timeframe?.candle_interval || effectiveTimeframe || '15m');

      spec.parsed_parameters = {
        assets: Array.isArray(spec.parsed_parameters.assets) && spec.parsed_parameters.assets.length > 0
          ? spec.parsed_parameters.assets
          : [sym],
        timeframes: Array.isArray(spec.parsed_parameters.timeframes) && spec.parsed_parameters.timeframes.length > 0
          ? spec.parsed_parameters.timeframes
          : [tf],
        entry_conditions_summary: String(spec.parsed_parameters.entry_conditions_summary || 'Algorithmic quantitative entry rules.'),
        exit_conditions_summary: String(spec.parsed_parameters.exit_conditions_summary || 'Defined risk parameters and target profit collar.'),
        leg_structure_summary: String(spec.parsed_parameters.leg_structure_summary || 'Order execution leg configuration.'),
        risk_rules_summary: String(spec.parsed_parameters.risk_rules_summary || 'Parametric risk management constraints.'),
        square_off_rule: String(spec.parsed_parameters.square_off_rule || 'Mandatory intraday square-off.'),
      };

      if (Array.isArray(spec.ambiguities_detected)) {
        spec.ambiguities_detected = spec.ambiguities_detected
          .filter((item: any) => item !== null && item !== undefined)
          .map((item: any) => ({
            field: item?.field != null ? String(item.field) : 'parameters',
            question: item?.question != null ? String(item.question) : 'Please specify value.',
            suggestion: item?.suggestion != null ? String(item.suggestion) : '',
            default_value: item?.default_value ?? null,
          }));
      } else {
        spec.ambiguities_detected = [];
      }

      if (Array.isArray(spec.assumptions_and_clarifications)) {
        spec.assumptions_and_clarifications = spec.assumptions_and_clarifications
          .filter((item: any) => item !== null && item !== undefined)
          .map((item: any) => ({
            field: item?.field != null ? String(item.field) : 'parameters',
            question: item?.question != null ? String(item.question) : 'Please specify value.',
            suggestion: item?.suggestion != null ? String(item.suggestion) : '',
            default_value: item?.default_value ?? null,
          }));
      } else {
        spec.assumptions_and_clarifications = [];
      }

      if (!Array.isArray(spec.unset_required_fields)) spec.unset_required_fields = [];
      if (!spec.compliance || typeof spec.compliance !== 'object') {
        spec.compliance = { all_fields_user_specified: false, field_source_log: {} };
      }

      if (spec.resolved_strategy) {
        if (!spec.resolved_strategy.meta) spec.resolved_strategy.meta = {};
        spec.resolved_strategy.meta.archetype = mapToPydanticArchetype(
          spec.resolved_strategy.meta.archetype || spec.identified_archetype || 'CUSTOM'
        );
        if (!spec.resolved_strategy.meta.name) {
          spec.resolved_strategy.meta.name = `Strategy_${sym}_${tf}`;
        }
      }
    }

    // Safe validate with Zod — reject invalid specs instead of silently continuing
    const isPortfolio = spec.resolved_strategy?.config_type === 'PORTFOLIO_REBALANCE' || Array.isArray(spec.resolved_strategy?.portfolio_assets);
    if (!isPortfolio) {
      if (spec.resolved_strategy?.market?.asset_class && String(spec.resolved_strategy.market.asset_class).toLowerCase() === 'etfs') {
        spec.resolved_strategy.market.asset_class = 'EQUITY';
      }
      const parseResult = SynthesisSpecSchema.safeParse(spec);
      if (!parseResult.success) {
        const validationErrors = parseResult.error.flatten();
        console.error('[SynthesisSpec Validation Failed]:', JSON.stringify(validationErrors, null, 2));
        return respond({
          error: 'Strategy validation failed',
          details: validationErrors,
          issues: parseResult.error.issues,
          hint: 'The generated strategy specification does not conform to the required schema. Please refine your prompt.',
        }, 422);
      }
    }

    // Only cache fresh (non-refinement) specs — refinements depend on strategy context
    if (!resolvedPreviousStrategy && spec) {
      if (PROMPT_SPEC_CACHE.size >= 100) {
        const oldestKey = PROMPT_SPEC_CACHE.keys().next().value;
        if (oldestKey) PROMPT_SPEC_CACHE.delete(oldestKey);
      }
      try {
        PROMPT_SPEC_CACHE.set(promptCacheKey, JSON.parse(JSON.stringify(spec)));
      } catch {
        // Fallback: don't cache un-serializable objects
      }
    }

    const plainSummary = spec.plain_english_summary || 'Institutional quant strategy synthesized.';
    const resolvedStrategy = spec.resolved_strategy || {};

    const STAGE_1_EXECUTION_SCOPE_NOTE =
      'Drafted on canvas for inspection. Note: Backtest, Paper, and Live execution are currently restricted to single-symbol NSE/BSE cash equities (Stage 1); options/derivatives execution is queued for Stage 2.';
    const preflightCheck = preflightStrategy(resolvedStrategy, 'BACKTEST');
    const isOutsideStage1Execution =
      isPortfolio ||
      (!preflightCheck.ok && preflightCheck.code === 'SEMANTICS_UNSUPPORTED') ||
      (resolvedStrategy?.market?.asset_class &&
        String(resolvedStrategy.market.asset_class).toUpperCase() !== 'EQUITY') ||
      (Array.isArray(resolvedStrategy?.execution_legs) &&
        resolvedStrategy.execution_legs.some(
          (leg: any) => leg?.instrument_type && String(leg.instrument_type).toUpperCase() !== 'EQUITY'
        ));
    const chatSummary =
      isOutsideStage1Execution && !plainSummary.includes('Stage 1')
        ? `${plainSummary}\n\n${STAGE_1_EXECUTION_SCOPE_NOTE}`
        : plainSummary;

    // Detect which required fields are not yet set in the resolved strategy
    const unsetFieldPaths = getUnsetFieldsFromStrategy(resolvedStrategy);

    // Annotate spec with compliance metadata
    if (spec) {
      spec.unset_required_fields = unsetFieldPaths;
      spec.compliance = {
        all_fields_user_specified: unsetFieldPaths.length === 0,
        field_source_log: {},
      };
    }

    const specAmbiguities = spec.ambiguities_detected || spec.assumptions_and_clarifications || [];
    const promptClarifications: any[] = [];

    // Required-field clarifications — prepended to ambiguities, deduplicated
    const existingAmbiguityFields = new Set(
      [...promptClarifications, ...specAmbiguities].map((c: any) => c.field)
    );
    const complianceClarifications = unsetFieldPaths
      .map((path) => REQUIRED_FIELD_BY_PATH[path])
      .filter(Boolean)
      .filter((f) => !existingAmbiguityFields.has(f.path))
      .map((f) => ({
        field: f.path,
        question: f.question,
        suggestion: 'Parameter required by user before running backtest.',
        default_value: null,
        is_required: true,
      }));

    const ambiguities = [...complianceClarifications, ...promptClarifications, ...specAmbiguities];

    const specMeta = (spec as any)._meta || { provider: 'unknown', fallback_used: false };

    return respond({
      success: true,
      synthesis_spec: spec,
      synthesisSpec: spec,
      identified_archetype: spec.identified_archetype,
      unset_required_fields: unsetFieldPaths,
      is_backtest_ready: unsetFieldPaths.length === 0,
      assumptions_and_clarifications: ambiguities,
      ambiguities_detected: ambiguities,
      _meta: specMeta,
      fallback_warning: specMeta.fallback_used ? specMeta.warning : null,
      data: {
        ...resolvedStrategy,
        synthesis_spec: spec,
        synthesisSpec: spec,
        explanation: chatSummary,
        description: chatSummary,
        strategyName: resolvedStrategy.meta?.name || 'Synthesized Quantitative Strategy',
        strategy_name: resolvedStrategy.meta?.name || 'Synthesized Quantitative Strategy',
        symbol: resolvedStrategy.market?.symbols?.[0] || effectiveAsset || 'NIFTY50',
        asset: resolvedStrategy.market?.symbols?.[0] || effectiveAsset || 'NIFTY50',
        timeframe: resolvedStrategy.timeframe?.candle_interval || effectiveTimeframe || '15m',
      },
      explanation: chatSummary,
      message: chatSummary,
      requires_confirmation: true,
    });
  } catch (err: any) {
    if (activeAttempt) {
      const released = await settleGenerationAttempt(activeAttempt, {
        status: Number(err?.status || err?.statusCode) || 500,
        payload: { error: 'Generation failed' },
      });
      activeAttempt = null;
      if (!released.ok) {
        return NextResponse.json(
          { error: released.error, code: released.code },
          { status: released.status || 503, headers: { [GENERATION_ATTEMPT_HEADER]: responseAttemptId || '' } }
        );
      }
    }
    console.error('[AI Builder Synthesis Error]:', err);
    const status = err.status || err.statusCode || 500;
    return NextResponse.json(
      {
        error: err.message,
        validation_errors: err.validationErrors || [err.message],
      },
      {
        status,
        ...(responseAttemptId ? { headers: { [GENERATION_ATTEMPT_HEADER]: responseAttemptId } } : {}),
      }
    );
  }
}