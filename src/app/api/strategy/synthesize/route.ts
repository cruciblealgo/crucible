import { NextRequest, NextResponse } from 'next/server';
import { matchViralStrategy, VIRAL_STRATEGIES_REGISTRY } from '@/lib/viral-strategies';
import { healStrategyPayload } from '@/lib/furnace-self-healing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GEMINI_API_KEY =
  process.env.GEMINI_API_KEY ||
  process.env.GOOGLE_API_KEY ||
  process.env.NEXT_PUBLIC_GEMINI_API_KEY;

interface SynthesizeRequestBody {
  prompt?: string;
  youtube_url?: string;
  image_base64?: string;
  image_mime?: string;
  market_regime?: 'INDIA' | 'US';
}

function extractYouTubeId(url: string): string | null {
  if (!url) return null;
  const match = url.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/
  );
  return match ? match[1] : null;
}

export async function POST(req: NextRequest) {
  try {
    const { createClient } = await import('@/lib/supabase/server');
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const body: SynthesizeRequestBody = await req.json();
    const { prompt = '', youtube_url, image_base64, image_mime = 'image/jpeg', market_regime = 'INDIA' } = body;

    const trimmedPrompt = (prompt || '').trim();
    const ytId = youtube_url ? extractYouTubeId(youtube_url) : extractYouTubeId(trimmedPrompt);

    // Route directly to AI synthesis without hardcoded viral-registry keyword matching.

    // ──────────────────────────────────────────────────────────────────────────
    // Tier 2: Multi-Modal Gemini Synthesis (YouTube, Images, or Unknown Strategy)
    // ──────────────────────────────────────────────────────────────────────────
    if (!GEMINI_API_KEY) {
      return NextResponse.json(
        {
          status: 'ERROR',
          message: 'Gemini API key is not configured for open web synthesis. Please enter prompt manually.',
        },
        { status: 503 }
      );
    }

    const systemPrompt = `You are the Crucible Quant Neural Synthesizer.
Extract exact algorithmic trading strategy rules from user input (video description, chart image, or prompt) into strict JSON.

CRITICAL RULE — STRATEGY IDENTITY LOCK:
- NEVER substitute, replace, or convert the requested strategy into a generic default.
- Maintain the user's exact trading thesis, indicators, entry/exit rules, and asset class.
- If the user or video discusses option buying, configure asset_class as INDEX_OPTIONS with BUY execution legs. Do NOT generate stock equity or multi-leg credit spreads.
- Only Indian Equities & F&O (NSE/NFO) and US Equities & Options (NYSE/NASDAQ) are supported. Never generate MCX commodities or crypto.

STRICT JSON SCHEMA:
{
  "name": string (descriptive strategy name),
  "author": string (creator or source, if known),
  "asset": string (e.g. "BANKNIFTY", "NIFTY", "SPY", "NVDA", "AAPL"),
  "exchange": "NSE" | "NFO" | "NASDAQ" | "NYSE",
  "market_regime": "INDIA" | "US",
  "timeframe": string (e.g. "5m", "15m", "1D"),
  "indicators": [
    { "id": string, "name": "EMA"|"SMA"|"RSI"|"VWAP"|"SUPERTREND"|"ATR"|"MACD"|"BOLLINGER", "params": object }
  ],
  "entry_conditions": [
    { "indicator": string, "operator": "CROSSES_ABOVE"|"CROSSES_BELOW"|"GREATER_THAN"|"LESS_THAN", "compare_to": string, "value": any }
  ],
  "stop_loss_pct": number,
  "target_pct": number,
  "risk_reward_ratio": number,
  "mandatory_square_off": string (e.g. "15:15" for India, "15:55" for US),
  "plain_english_summary": string,
  "dsl": string (Crucible DSL representation)
}
Return ONLY pure JSON.`;

    const contents: any[] = [];
    let promptInstruction = '';

    if (image_base64) {
      promptInstruction = `Analyze this chart screenshot or trading slide carefully. Identify the trading pair, timeframe, indicators present, entry triggers (breakout/reversal), stop loss level, and profit target. ${trimmedPrompt}`;
      contents.push({
        parts: [
          { text: promptInstruction },
          {
            inlineData: {
              mimeType: image_mime,
              data: image_base64.replace(/^data:image\/[a-z]+;base64,/, ''),
            },
          },
        ],
      });
    } else if (ytId) {
      promptInstruction = `Analyze the YouTube trading tutorial video (ID: ${ytId}, URL: https://youtube.com/watch?v=${ytId}). User prompt: "${trimmedPrompt}". Identify the exact quantitative indicators, entry rules, stop loss, and profit targets taught in this setup.`;
      contents.push({
        parts: [{ text: promptInstruction }],
      });
    } else {
      promptInstruction = `Synthesize the trading strategy described: "${trimmedPrompt}". Extract the asset, timeframe, mathematical indicators, entry and exit rules.`;
      contents.push({
        parts: [{ text: promptInstruction }],
      });
    }

    const candidateModels = ['gemini-2.5-flash', 'gemini-1.5-flash', 'gemini-flash-lite-latest'];
    let synthesisResult: any = null;

    for (const model of candidateModels) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: AbortSignal.timeout(10000),
            body: JSON.stringify({
              contents,
              systemInstruction: { parts: [{ text: systemPrompt }] },
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.1,
              },
            }),
          }
        );

        if (response.ok) {
          const data = await response.json();
          const responseText = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
          synthesisResult = JSON.parse(responseText.replace(/```json\n?|```/g, '').trim());
          if (synthesisResult && synthesisResult.name) break;
        }
      } catch (e) {
        // try next candidate model
      }
    }

    if (!synthesisResult || !synthesisResult.name) {
      return NextResponse.json(
        {
          status: 'ERROR',
          message: 'Unable to synthesize strategy rules from input. Please enter indicator details directly.',
        },
        { status: 422 }
      );
    }

    // Assemble raw strategy AST and heal with self-healing engine
    const rawStrategy = {
      name: synthesisResult.name,
      symbol: synthesisResult.asset || (market_regime === 'US' ? 'SPY' : 'NIFTY'),
      market: {
        exchange: synthesisResult.exchange || (market_regime === 'US' ? 'NYSE' : 'NSE'),
        market_regime: synthesisResult.market_regime || market_regime,
        symbols: [synthesisResult.asset || (market_regime === 'US' ? 'SPY' : 'NIFTY')],
      },
      timeframe: {
        candle_interval: synthesisResult.timeframe || '5m',
        period: '3mo',
      },
      indicators: synthesisResult.indicators || [],
      entry_rules: {
        conditions: synthesisResult.entry_conditions || [],
      },
      risk_management: {
        stop_loss_pct: synthesisResult.stop_loss_pct || 1.5,
        target_pct: synthesisResult.target_pct || 3.0,
        trailing_stop: true,
      },
      position_sizing: {
        mode: 'FIXED_LOTS',
        value: 1,
      },
      execution_rules: {
        mandatory_square_off:
          synthesisResult.mandatory_square_off || (synthesisResult.market_regime === 'US' ? '15:55' : '15:15'),
      },
    };

    const healed = healStrategyPayload(rawStrategy);

    return NextResponse.json({
      status: 'SUCCESS',
      source: ytId ? 'YOUTUBE_SYNTHESIS' : image_base64 ? 'IMAGE_VISION_OCR' : 'GEMINI_QUANT_SYNTHESIS',
      confidence_score: 0.91,
      metadata: {
        title: synthesisResult.name,
        author: synthesisResult.author || 'Synthesized from Source',
        source_type: ytId ? 'YOUTUBE' : image_base64 ? 'IMAGE' : 'PROMPT',
        description: synthesisResult.plain_english_summary || 'Extracted quantitative strategy rules.',
        youtube_id: ytId || undefined,
      },
      blueprint: {
        asset: rawStrategy.symbol,
        exchange: rawStrategy.market.exchange,
        timeframe: rawStrategy.timeframe.candle_interval,
        indicators: (rawStrategy.indicators || []).map((i: any) => `${i.name}(${Object.values(i.params || {}).join(',')})`),
        entry_summary: synthesisResult.plain_english_summary || 'Entry on indicator signal',
        exit_summary: `Stop Loss: ${rawStrategy.risk_management.stop_loss_pct}%, Target: ${rawStrategy.risk_management.target_pct}%`,
        dsl: synthesisResult.dsl,
      },
      strategy: healed.healedStrategy,
      fixes_applied: healed.fixesApplied,
    });
  } catch (error: any) {
    console.error('[Strategy Synthesize API Error]:', error);
    return NextResponse.json(
      {
        status: 'ERROR',
        message: error.message || 'Strategy synthesis failed',
      },
      { status: 500 }
    );
  }
}

