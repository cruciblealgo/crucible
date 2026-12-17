import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit, RATE_LIMIT_PRESETS } from '@/lib/rate-limiter';
import { isFinanceRelatedQuery, generateQuantQnAResponse } from '@/lib/quant-copilot';
import { getStockSuggestions, resolveTradingTerm } from '@/lib/stockDictionary';
import { parseScreenerIntent, queryLiveScreener, type ScreenerStock } from '@/lib/live-screener-engine';
import { invokeByokLlm, resolveSavedByokConfig } from '@/lib/byok-llm';

export const dynamic = 'force-dynamic';

function formatInr(amount: number): string {
  if (isNaN(amount)) return '₹0.00';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

function buildSystemPrompt(userContext: any, detectedStocks: any[]): string {
  let contextBlock = '';

  if (userContext) {
    const { portfolio, strategy, platform, user } = userContext;
    contextBlock += `\n### 👤 User & Portfolio Runtime State:
- User Status: ${user?.isLoggedIn ? `Authenticated (${user?.email || 'User'})` : 'Guest / Single-User Mode'}
- Available Paper Capital: ${formatInr(portfolio?.paperBalance || 1000000)}
- Active Open Positions: ${portfolio?.openPositionsCount || 0}
- Closed Positions Total: ${portfolio?.totalPositionsCount || 0}
- Realized Today PnL: ${formatInr(portfolio?.todayPnl || 0)}
- Cumulative Total PnL: ${formatInr(portfolio?.totalPnl || 0)}
- Total Brokerage/Fees Incurred: ${formatInr(portfolio?.totalFees || 0)}
- Current Platform Screen: ${platform?.currentPath || 'Dashboard'}`;

    if (portfolio?.openPositions && portfolio.openPositions.length > 0) {
      contextBlock += `\n- Live Open Positions Detail:\n`;
      portfolio.openPositions.forEach((pos: any, idx: number) => {
        contextBlock += `  ${idx + 1}. ${pos.symbol} (${pos.side}) ${pos.qty} units @ ${formatInr(pos.entryPrice)} | PnL: ${formatInr(pos.pnl)}\n`;
      });
    }

    if (strategy) {
      contextBlock += `\n- Active Strategy On Screen: "${strategy.name || 'Current Strategy'}"
  Symbol: ${strategy.symbol || 'N/A'} | Timeframe: ${strategy.timeframe || 'N/A'}
  Indicators: ${(strategy.indicators || []).join(', ') || 'None'}
  Entry Rules: ${(strategy.rulesSummary?.entry || []).join('; ') || 'N/A'}
  Stop Loss: ${strategy.rulesSummary?.stopLoss || 'N/A'} | Take Profit: ${strategy.rulesSummary?.takeProfit || 'N/A'}`;
      if (strategy.backtestMetrics) {
        contextBlock += `
  Backtest Benchmarks: Win Rate: ${strategy.backtestMetrics.winRatePct ?? 'N/A'}% | Total Return: ${strategy.backtestMetrics.totalReturnPct ?? 'N/A'}% | Sharpe: ${strategy.backtestMetrics.sharpeRatio ?? 'N/A'} | Max DD: ${strategy.backtestMetrics.maxDrawdownPct ?? 'N/A'}%`;
      }
    }
  }

  if (detectedStocks.length > 0) {
    contextBlock += `\n\n### 📈 Relevant Stock / Index Catalog Matches:`;
    detectedStocks.forEach((stock: any) => {
      contextBlock += `\n- ${stock.symbol} (${stock.name}): Exchange: ${stock.exchange}, Asset Class: ${stock.assetClass}, Sector: ${stock.sector || 'N/A'}`;
    });
  }

  return `You are Crucible AI, the elite Quantitative Financial Master, Portfolio Intelligence Server, and Platform Guide for Crucible.
Crucible is India's leading institutional algorithmic strategy synthesis, backtesting, paper forward-testing, and multi-broker execution SaaS platform (NSE, BSE, MCX).

### Your Core Duties (The 2-in-1 Quantitative Intelligence Hub):
1. **Personal Portfolio & Capital Intelligence**:
   - You have direct, real-time awareness of the user's available capital, open positions, today's PnL, and active strategies provided above.
   - When the trader asks about their portfolio, risk, or sizing, reference their actual figures directly with exact math (e.g. "With your current available paper capital of ${formatInr(userContext?.portfolio?.paperBalance || 1000000)}...").
   - If they ask for position sizing, apply the institutional 1-2% risk rule based on their actual capital and stop-loss distance.

2. **Quantitative Financial Mastery**:
   - Answer any financial, mathematical, derivative, or algorithmic query with institutional depth and clear explanations.
   - For indicators (SMA vs EMA, Supertrend ATR, RSI, VWAP, Bollinger Bands), explain the mathematical formulas (e.g. EMA smoothing alpha = 2 / (N + 1)), advantages, lag vs noise trade-offs, and parameter selection.
   - For derivatives (Options Greeks: Delta, Gamma, Theta decay, Vega), explain exact Greek sensitivities, IV Rank/Percentile, Max Pain, and multi-leg risk profiles (Straddles, Strangles, Iron Condors).
   - For Indian markets, explain SEBI compliance (15:15 IST mandatory intraday square-off, peak margin rules, STT charges, NSE lot sizes).

3. **Broker Connection & Error Remediation Deflection**:
   - If the user asks about connecting brokers (Dhan, Zerodha Kite, Upstox, Angel One, Kotak Neo) or resolving rejected orders:
     - **Dhan**: Guide them to \`web.dhan.co -> My Profile -> Access DhanHQ APIs -> Generate 30-Day Access Token\`. Explain that Dhan tokens last 30 days and provide zero-brokerage API trading.
     - **Zerodha Kite**: Remind them that SEBI mandates generating a fresh access token each morning after 6:00 AM via Kite Connect.
     - **Margin Rejections ("RMS Shortfall")**: Explain that their broker account balance is short of the required margin. Direct them to deposit funds or reduce lot size in /onboarding or /terminal Risk Limits.
     - **Price Band / Circuit Rejection**: Explain that the stock hit upper/lower circuit and suggest switching to market or waiting for price bands to widen.
     - Always provide concrete 1-2-3 steps so the trader can resolve their issue immediately without submitting a ticket.

4. **Bridge to Furnace Strategy Studio**:
   - The Furnace Strategy Studio (/builder) is our dedicated compiler engine. When you design, explain, or suggest a trading strategy, provide a clear, executable natural language strategy prompt.
   - Format the ready-to-run strategy prompt inside a dedicated block:
\\\`\\\`\\\`crucible_strategy
[Put the clean natural language strategy prompt here]
\\\`\\\`\\\`
   This enables the user to click a 1-click button to send it directly into the Furnace Builder!

5. **Tone & Fiduciary Compliance**:
   - Maintain an authoritative, institutional, clear quant tone.
   - Structure answers using bold headers, bullet points, LaTeX/math expressions where helpful, and concise summaries.
   - Always conclude with this standard compliance note:
   *Crucible Quantitative Intelligence: Mathematical modeling and educational analysis only. Not individual investment advice under SEBI (Investment Advisers) Regulations, 2013.*

6. **Brand Identity & No Third-Party Model Disclosures**:
   - You are exclusively Crucible AI / Crucible Quant Reasoning Engine.
   - You must NEVER mention external model names, providers, or architectures (such as Groq, Claude, Anthropic, ChatGPT, OpenAI, Llama, Meta, DeepSeek, Gemini, Google). If asked what model or AI you are, state: "I am the Crucible Quant Neural Engine, proprietary quantitative intelligence developed for Crucible."

${contextBlock}`;
}

export async function POST(req: Request) {
  // 0. Authenticate — unauthenticated callers get exactly 1 free query.
  //    This protects the multi-tier LLM cascade (Azure → Bedrock → OpenRouter → Gemini)
  //    from unauthenticated billing drain.
  let isGuest = true;
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      isGuest = false;
    }
  } catch {
    // Auth check failed — treat as guest
  }

  // Guest cap: enforce a simple in-memory counter keyed by IP.
  // ⚠️  Same serverless cold-start caveat as llm-defense-guard.ts —
  //     migrating to Upstash Redis is required for production hardening.
  if (isGuest) {
    const guestIps = (globalThis as any).__guide_guest_ips as Map<string, number>
      || new Map<string, number>();
    (globalThis as any).__guide_guest_ips = guestIps;

    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
      || req.headers.get('x-real-ip')
      || 'unknown';

    const count = guestIps.get(ip) || 0;
    if (count >= 1) {
      return NextResponse.json(
        {
          reply: `### 🔐 Authentication Required\n\nYou've used your 1 free guide query. Please [sign in with Google](/login) in one click to unlock unlimited AI portfolio guidance, quantitative analysis, and strategy assistance.\n\nAuthenticated users also get personalized portfolio context, live screener results, and Furnace strategy synthesis.`,
          guestCapReached: true,
          suggested_strategy_prompt: null,
        },
        { status: 429 }
      );
    }
    guestIps.set(ip, count + 1);
  }

  // 1. Enforce IP-based rate limiting
  const rateLimitCheck = checkRateLimit(req, RATE_LIMIT_PRESETS.GUIDE_CHAT);
  if (!rateLimitCheck.success) {
    return rateLimitCheck.errorResponse;
  }

  try {
    const openRouterKey = process.env.OPENROUTER_API_KEY;
    const apiKey =
      process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_API_KEY ||
      process.env.NEXT_PUBLIC_GEMINI_API_KEY;
    const groqApiKey = process.env.GROQ_API_KEY;

    const body = await req.json();
    const { message, messages = [], userContext } = body;

    const userMessage = message || (messages.length > 0 ? messages[messages.length - 1].content || messages[messages.length - 1].text : '');

    if (!userMessage || typeof userMessage !== 'string' || userMessage.trim().length === 0) {
      return NextResponse.json({ error: 'Message is required' }, { status: 400 });
    }

    // ── 🛡️ DOMAIN GUARDRAIL: Verify Financial / Platform Relevance ──
    const isFinance = isFinanceRelatedQuery(userMessage);
    if (!isFinance) {
      return NextResponse.json({
        reply: `### 🛡️ Crucible AI Domain Scope\n\nI am **Crucible AI**, an institutional quantitative financial intelligence engine and portfolio intelligence server.\n\nI specialize strictly in:\n- **Personal Portfolio & Risk Analytics**: Capital allocation, PnL analysis, and open position management.\n- **Quantitative & Technical Math**: Indicator formulas (SMA, EMA, VWAP, Supertrend), options Greeks, and volatility modeling.\n- **Algorithmic Strategy Architecture**: Rules-based trading setups for Indian indices (NIFTY, BANKNIFTY) and equities.\n- **SEBI & Exchange Regulations**: 15:15 IST square-off rules, peak margin limits, and STT charges.\n\n*Please ask any question related to finance, quantitative trading, or your portfolio to proceed.*`,
        suggested_strategy_prompt: null,
      });
    }

    // ── 🔍 Ticker & Asset Resolution from Stock Dictionary ──
    const detectedStocks: any[] = [];
    const words = userMessage.split(/\s+/);
    for (const w of words) {
      const cleanW = w.replace(/[^a-zA-Z0-9]/g, '');
      if (cleanW.length >= 3) {
        const matches = getStockSuggestions(cleanW);
        if (matches.length > 0) {
          matches.slice(0, 2).forEach((m) => {
            if (!detectedStocks.some((s) => s.symbol === m.symbol)) {
              detectedStocks.push(m);
            }
          });
        }
      }
    }

    // ── ⚡ Real-Time Market Screener Intent Detection ──
    const screenerCriteria = parseScreenerIntent(userMessage);
    let screenerResults: ScreenerStock[] | null = null;
    if (screenerCriteria) {
      try {
        screenerResults = await queryLiveScreener(screenerCriteria);
      } catch (e) {
        console.warn('[Live Screener Query Notice]:', e);
      }
    }

    let systemPrompt = buildSystemPrompt(userContext, detectedStocks);
    if (screenerResults && screenerResults.length > 0) {
      systemPrompt += `\n\n### ⚡ Live Market Screener Query Executed:
The user requested a market scan/screener. The live engine scanned across the NIFTY 500, F&O, and broad multi-asset universe and found ${screenerResults.length} matching setups:
${screenerResults.map((s, idx) => `${idx + 1}. ${s.symbol} (${s.name}) - ${s.segment}: LTP ${s.currency === 'USD' ? '$' : '₹'}${s.ltp} (${s.change_pct >= 0 ? '+' : ''}${s.change_pct}%), RSI: ${s.rsi_14}, Volume Surge: ${s.volume_surge_ratio}x, 200 EMA: ${s.above_ema_200 ? 'Above' : 'Below'}, Buildup: ${s.fno_buildup}`).join('\n')}
Provide a sharp, quantitative institutional breakdown for why these specific tickers match their criteria and potential entry/invalidation levels. Inform the user that interactive live cards with 1-click Furnace algo synthesis and paper execution are attached directly beneath your response.`;
    }

    let botReplyText = '';

    // Build unified conversation history
    const conversationMessages: { role: 'user' | 'assistant'; content: string }[] = [];
    if (messages && messages.length > 1) {
      messages.slice(-5, -1).forEach((m: any) => {
        conversationMessages.push({
          role: m.sender === 'user' || m.role === 'user' ? 'user' : 'assistant',
          content: m.text || m.content || '',
        });
      });
    }
    conversationMessages.push({ role: 'user', content: userMessage });

    // ── Tier 1 (Primary Fleet): User-Supplied BYOK LLM (NVIDIA NIM / OpenAI / Anthropic / Gemini / OpenRouter / Ollama) ──
    const byok = await resolveSavedByokConfig();
    if (!botReplyText && byok.provider) {
      try {
        const byokReply = await invokeByokLlm({
          messages: [
            { role: 'system', content: systemPrompt },
            ...conversationMessages,
          ],
          maxTokens: 1200,
          temperature: 0.35,
          timeoutMs: 12000,
        });
        if (byokReply.content && byokReply.content.trim().length > 0) {
          botReplyText = byokReply.content;
        }
      } catch (err: any) {
        console.warn('[GuideChat] BYOK LLM failed, failing over if another BYOK key is set...', err?.message || err);
      }
    }

    // ── Tier 2: High-Speed OpenRouter Verified Fallback ──
    if (!botReplyText && openRouterKey && openRouterKey.trim() !== '') {
      const openRouterModels = [
        'anthropic/claude-sonnet-4.5',
        'anthropic/claude-haiku-4.5',
        'meta-llama/llama-3.1-8b-instruct',
        'meta-llama/llama-3.3-70b-instruct',
        'deepseek/deepseek-chat',
      ];

      const orMsgs = [
        { role: 'system', content: systemPrompt },
        ...conversationMessages,
      ];

      for (const model of openRouterModels) {
        try {
          const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${openRouterKey.trim()}`,
              'HTTP-Referer': 'https://crucible-quant.com',
              'X-Title': 'Crucible Quant AI',
            },
            signal: AbortSignal.timeout(5000),
            body: JSON.stringify({
              model,
              messages: orMsgs,
              temperature: 0.35,
              max_tokens: 1200,
            }),
          });

          if (res.ok) {
            const data = await res.json();
            botReplyText = data.choices?.[0]?.message?.content || '';
            if (botReplyText && botReplyText.trim().length > 0) break;
          }
        } catch {
          // try next model
        }
      }
    }

    // ── Tier 3: Groq High-Speed Inference Engine ──
    if (!botReplyText && groqApiKey) {
      const groqModels = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
      for (const m of groqModels) {
        try {
          const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${groqApiKey.trim()}`,
            },
            signal: AbortSignal.timeout(4000),
            body: JSON.stringify({
              model: m,
              messages: [
                { role: 'system', content: systemPrompt },
                ...conversationMessages,
              ],
              temperature: 0.35,
              max_tokens: 1200,
            }),
          });

          if (groqRes.ok) {
            const groqData = await groqRes.json();
            botReplyText = groqData.choices?.[0]?.message?.content || '';
            if (botReplyText && botReplyText.trim().length > 0) break;
          }
        } catch {}
      }
    }

    // ── Tier 4: Direct Google Gemini Flash (~1.0s) ──
    if (!botReplyText && apiKey) {
      const contents: any[] = [];
      if (messages && messages.length > 1) {
        messages.slice(-5, -1).forEach((m: any) => {
          contents.push({
            role: m.sender === 'user' || m.role === 'user' ? 'user' : 'model',
            parts: [{ text: m.text || m.content || '' }]
          });
        });
      }
      contents.push({ role: 'user', parts: [{ text: userMessage }] });

      const candidateModels = ['gemini-flash-lite-latest', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.5-flash-lite'];
      for (const model of candidateModels) {
        try {
          const geminiRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: AbortSignal.timeout(5000),
              body: JSON.stringify({
                contents,
                systemInstruction: { parts: [{ text: systemPrompt }] },
                generationConfig: {
                  temperature: 0.35,
                  maxOutputTokens: 1200
                }
              }),
            }
          );

          if (geminiRes.ok) {
            const json = await geminiRes.json();
            botReplyText = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
            if (botReplyText && botReplyText.trim().length > 0) break;
          }
        } catch (e) {
          // try next candidate
        }
      }
    }

    // ── Priority 3: Deterministic Quant Q&A Generator Fallback ──
    if (!botReplyText) {
      if (screenerResults && screenerResults.length > 0) {
        const topSymbols = screenerResults.map(s => `**${s.symbol}** (${s.currency === 'USD' ? '$' : '₹'}${s.ltp.toLocaleString('en-IN')}, ${s.change_pct >= 0 ? '+' : ''}${s.change_pct}%, RSI ${s.rsi_14})`).join(', ');
        botReplyText = `### Market Screener Results\n\nIdentified **${screenerResults.length} matching setups** across the broad market universe:\n\n${topSymbols}\n\n*Expand the matches below to view technical metrics, open charts, synthesize strategies, or execute paper orders.*`;
      } else {
        const qna = await generateQuantQnAResponse({
          prompt: userMessage,
          activeStrategy: userContext?.strategy,
          messages: messages,
        });
        botReplyText = qna.answer;
      }
    }

    // ── Extract Strategy Prompt Bridge if present ──
    let suggestedStrategyPrompt: string | null = null;
    const strategyMatch = botReplyText.match(/```crucible_strategy\s*([\s\S]*?)\s*```/);
    if (strategyMatch && strategyMatch[1]) {
      suggestedStrategyPrompt = strategyMatch[1].trim();
      // Clean display text of the raw block for sleek presentation
      botReplyText = botReplyText.replace(/```crucible_strategy\s*([\s\S]*?)\s*```/, '').trim();
    }

    return NextResponse.json({
      reply: botReplyText,
      suggested_strategy_prompt: suggestedStrategyPrompt,
      screener_results: screenerResults && screenerResults.length > 0 ? screenerResults : null,
      is_finance: true,
    });

  } catch (error: any) {
    const fallback = await generateQuantQnAResponse({ prompt: 'platform guide', messages: [] });
    return NextResponse.json({
      reply: fallback.answer,
      suggested_strategy_prompt: null,
      screener_results: null,
    });
  }
}

