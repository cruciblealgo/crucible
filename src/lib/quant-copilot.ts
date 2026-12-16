/**
 * Crucible Furnace Quantitative Financial Master Copilot
 * 
 * World-class institutional quantitative intelligence assistant.
 * Handles financial Q&A, indicator math, options Greeks, capital risk modeling,
 * and market mechanics while preserving active strategy context and enforcing strict
 * SEBI non-advisory compliance & anti-misuse domain guardrails.
 */

import { GoogleGenerativeAI } from '@google/generative-ai';
import { invokeByokLlm, resolveSavedByokConfig } from '@/lib/byok-llm';
import { matchViralStrategy } from '@/lib/viral-strategies';
import { unifiedMarketService } from '@/lib/mcp/unified-market-service';

export type UserPromptIntent = 'FORGE_STRATEGY' | 'QUANT_QNA' | 'NON_FINANCE';

export interface QuantQnARequest {
  prompt: string;
  activeStrategy?: any;
  messages?: any[];
  marketContext?: string;
}

export interface QuantQnAResponse {
  isFinanceRelated: boolean;
  intent: UserPromptIntent;
  answer: string;
  suggestedAction?: {
    label: string;
    promptToGenerate: string;
  } | null;
  suggestedRefinements?: string[];
  disclaimer: string;
  quotes?: Array<{
    symbol: string;
    source: string;
    quote_timestamp: string;
    retrieved_at: string;
    stale: boolean;
    age_ms: number | null;
  }>;
}

const SEBI_EDUCATIONAL_DISCLAIMER = 
  '**Crucible Regulatory & Compliance Disclaimer**: *Quantitative analysis and mathematical risk modeling only. Not investment advice, research recommendation, or trading solicitation under SEBI (Investment Advisers) Regulations, 2013.*';

// Instant zero-latency regex (< 0.1ms) for questions vs imperative mutations
const FAST_INTERROGATIVE_REGEX = /^(why\b|what\b|how\b|explain\b|analyze\b|is this\b|can you\b|tell me\b|clarify\b|difference between|compare\b|calculate\b|what if\b|does\b|should i\b|why did\b)/i;
const FAST_MUTATION_COMMAND_REGEX = /^(change\b|set\b|add\b|remove\b|replace\b|modify\b|switch\b|buy\b|sell\b|create\b|build\b|make\b|put\b|use\b|proceed\b|confirm\b)/i;

/**
 * Robust Financial Domain & Intent Classifier
 */
export function isFinanceRelatedQuery(prompt: string): boolean {
  const lp = prompt.trim().toLowerCase();

  // Exclude false-positive phrases (e.g. "capital of", "capital city")
  const isGeographicOrPoliticalCapital = /\b(capital\s+(city|of\s+[a-z]+)|national\s+capital|state\s+capital)\b/i.test(lp);

  // 1. Explicit Non-Finance Indicators
  const isExplicitNonFinance = 
    /\b(poem|poetry|rhyme|joke|funny|movie|song|actor|actress|singer|cricket|football|soccer|fifa|ipl|tennis|olympics|recipe|cook|baking|chef|food|diet|dinner|lunch|breakfast|president|prime\s*minister|politician|politics|parliament|election|homework|essay|story|novel|fairy\s*tale|girlfriend|boyfriend|love\s*letter|dating|horoscope|astrology|zodiac|weather|climate|rain|snow|vacation|hotel|flight|airline|car\s+repair|engine\s+oil|plumbing|gardening)\b/i.test(lp) ||
    (/\b(code|build|make|program)\b/i.test(lp) && /\b(game|snake|website|tic\s*tac\s*toe|calculator|todo\s*app)\b/i.test(lp) && !/\b(trading|algo|backtest|finance|stock|indicator|strategy)\b/i.test(lp));

  if (isExplicitNonFinance && !isStrongFinance(lp)) {
    return false;
  }

  // If prompt is only asking about capital of a country
  if (isGeographicOrPoliticalCapital && !isStrongFinance(lp)) {
    return false;
  }

  // 2. Comprehensive Financial Lexicon Check
  return isFinanceLexiconMatch(lp);
}

function isStrongFinance(lp: string): boolean {
  return /\b(algo|backtest|trading|nifty|banknifty|sensex|equity|options?|derivatives?|futures?|pnl|drawdown|sharpe|sortino|portfolio|position\s*sizing|stop\s*loss|\bsl\b|\btp\b|take\s*profit|indicator|sma|ema|rsi|macd|vwap|supertrend|fibonacci|\bfib\b|retracement|cpr|atr|bollinger|delta|gamma|theta|vega|iv|implied\s*volatility|sebi|broker|demat|stt|margin|timeframe|candle(\s*interval)?|1m|3m|5m|15m|30m|1h|2h|4h|1d|daily|weekly)\b/i.test(lp);
}

function isFinanceLexiconMatch(lp: string): boolean {
  const financePatterns = [
    // Technical & Quantitative Indicators
    /\b(sma|ema|dema|tema|wma|hma|rsi|macd|vwap|mvwap|supertrend|cpr|camarilla|pivot\s*points?|atr|bollinger(\s*bands?)?|adx|keltner|stochastic|ichimoku|fibonacci|heikin\s*ashi|obv|mfi|cci|roc|donchian|parabolic\s*sar|kalman\s*filter|market\s*profile|order\s*block|fair\s*value\s*gap|fvg|liquidity\s*pool|smart\s*money)\b/i,
    // Options & Derivatives
    /\b(options?|futures?|derivatives?|calls?|puts?|strike(\s*price)?|expiry|0-?dte|weekly|monthly|premium|greeks?|delta|gamma|theta|vega|rho|vanna|charm|implied\s*volatility|iv(\s*rank|\s*percentile)?|volatility\s*smile|skew|pcr|put\s*call\s*ratio|max\s*pain|open\s*interest|oi|straddle|strangle|iron\s*condor|butterfly|ratio\s*spread|spread|zebra|box\s*spread|collar|protective\s*put|covered\s*call|gamma\s*scalp(ing)?)\b/i,
    // Risk, Portfolio & Math
    /\b(position\s*sizing|capital(\s*allocation|\s*risk|\s*protection|\s*employed)?|risk(\s*management|\s*tolerance|\s*free|\s*reward|\s*to\s*reward)?|drawdown|max\s*drawdown|mdd|sharpe(\s*ratio)?|sortino|calmar|treynor|cagr|roi|roe|irr|var|value\s*at\s*risk|cvar|expected\s*shortfall|kelly\s*criterion|monte\s*carlo|backtest(ing)?|walk\s*forward|slippage|latency|transaction\s*costs?|win\s*rate|profit\s*factor|expectancy|\bsl\b|\btp\b)\b/i,
    // Equities, Markets & Instruments
    /\b(equities|equity|stocks?|shares?|ipo|fpo|dividends?|pe\s*ratio|p\/e|pb\s*ratio|eps|earnings|revenue|ebitda|balance\s*sheet|cash\s*flow|dcf|valuation|market\s*cap|large\s*cap|mid\s*cap|small\s*cap|blue\s*chip|nifty|banknifty|finnifty|midcpnifty|sensex|bankex|spy|qqq|nvda|aapl|tsla|msft|amzn|iwm|dia|vix|spx|ndx|dji|forex|usdinr|eurinr|gbpinr|crypto|bitcoin|btc|ethereum|eth|solana|usdt|stablecoin|perp(etual)?|funding\s*rate|basis\s*trade|arbitrage)\b/i,
    // Microstructure, Execution & Orders
    /\b(bid|ask|spread|order\s*book|level\s*[123]|depth|iceberg|slippage|fill\s*ratio|limit\s*order|market\s*order|stop\s*loss|\bsl\b|\btp\b|sl-?m|gtt|bracket\s*order|cover\s*order|trailing\s*stop|target|take\s*profit|liquidity|maker|taker|hft|algorithmic|quant|quantitative|systematic\s*trading)\b/i,
    // Regulations, Tax & Brokerage
    /\b(sebi|rbi|sec|cftc|finra|pdt|pattern day trader|exchange|nse|bse|nyse|nasdaq|cboe|stt|ctt|stamp\s*duty|gst|turnover\s*tax|tax[-\s]*loss(?:\s*harvesting)?|tax[-\s]*harvesting|loss\s*harvesting|brokerage|dp\s*charges|ltcg|stcg|capital\s*gains|margin|peak\s*margin|pledge|unpledge|mtf|haircut|demat|trading\s*account|zerodha|upstox|groww|angel(\s*one)?|dhan|fyers|kotak|icici\s*direct|shoonya|alpaca|interactive brokers|ibkr|robinhood|webull)\b/i,
    // Macroeconomics & General Finance
    /\b(inflation|cpi|wpi|interest\s*rates?|repo\s*rate|monetary\s*policy|rbi\s*mpc|federal\s*reserve|fomc|treasury|bonds?|yield\s*curve|macroeconomics?|recession|bull\s*market|bear\s*market|correction|rally|consolidation|support|resistance|trendline|breakout|breakdown|mean\s*reversion|momentum)\b/i,
    // Crucible Strategy Studio Context
    /\b(bot|algo|strategy|signal|entry\s*rule|exit\s*rule|dag|node|backtest|canvas|workflow|pipeline|parameter|hyperparameter|optimization|timeframe|candle(\s*interval)?|1m|3m|5m|15m|30m|1h|2h|4h|1d|daily|weekly)\b/i
  ];

  return financePatterns.some(pat => pat.test(lp));
}

/**
 * Fast & Robust Intent Classifier (Synchronous heuristic fallback)
 */
export function classifyPromptIntent(prompt: string): UserPromptIntent {
  const lp = (prompt || '').trim().toLowerCase();

  // 1. Identity, Capabilities, Greetings & Studio Help
  const isCapabilitiesOrIdentity = 
    /\b(which|what)\s+(ai\s+)?(agent|bot|model|assistant|llm)\s+(are\s+you|is\s+this|powering\s+you)\b/i.test(lp) ||
    /\b(who\s+(are\s+you|made\s+you|built\s+you)|what\s+is\s+crucible|what\s+are\s+you|tell\s+me\s+about\s+yourself|what\s+is\s+your\s+name|your\s+name)\b/i.test(lp) ||
    /\b(what\s+can\s+you\s+(do|help|assist|provide)|how\s+can\s+you\s+help|what\s+are\s+your\s+capabilities|what\s+do\s+you\s+do|what\s+services|what\s+can\s+i\s+do\s+here)\b/i.test(lp);
  if (isCapabilitiesOrIdentity) return 'QUANT_QNA';

  const isGreeting = /^(hi|hello|hey|greetings|good\s*(morning|afternoon|evening)|sup|yo|hola)(\s+there|\s+crucible|\s+bot)?[\s!.]*$/i.test(lp);
  if (isGreeting) return 'QUANT_QNA';

  const isHelp = /^(help|guide|how\s+do\s+i\s+use|how\s+does\s+this\s+work|what\s+is\s+this|how\s+to\s+use)(\s+crucible|\s+this)?[\s?!.]*$/i.test(lp);
  if (isHelp) return 'QUANT_QNA';

  // Explicit strategy mutations are finance commands, even when they contain
  // no ticker/indicator (e.g. "Square-off at 15:00").
  if (/^(?:square[-\s]*off|exit)\b/i.test(lp)) return 'FORGE_STRATEGY';

  // 2. Quarterly financial metrics detection (PAT growth, revenue growth, margin, debt/equity)
  const isQuarterlyFinancialPrompt = /\b(quarterly|q[1-4]|financials?|earnings?|results?)\b/i.test(lp) && /\b(pat|profit|revenue|sales|margin|ebitda|debt.*equity|d[e/]e)\b/i.test(lp);
  if (isQuarterlyFinancialPrompt) {
    return 'FORGE_STRATEGY';
  }

  // 3. Non-finance validation
  if (!isFinanceRelatedQuery(prompt)) {
    return 'NON_FINANCE';
  }

  // 4. Questions / Inquiries vs Imperative Strategy Commands
  const isQuestion = lp.endsWith('?') || /^(what\b|why\b|how\b|explain\b|difference\s+between|compare\b|calculate\b|clarify\b|can\s+(?:you|i)\b|could\s+you\b|tell\s+me\b|review\b|thoughts\s+on\b|opinion\s+on\b|is\s+it\b|does\b|should\s+i\b)/i.test(lp);
  const isImperativeCommand = /^(buy\b|sell\b|short\b|trade\b|create\b|build\b|change\b|set\b|switch\b|convert\b|make\b|add\b|modify\b|update\b|run\b|simulate\b|backtest\b)/i.test(lp);

  if (isQuestion && !isImperativeCommand) {
    return 'QUANT_QNA';
  }

  return 'FORGE_STRATEGY';
}

/**
 * Institutional Semantic LLM Intent Classifier.
 * Synthesizes the user's ENTIRE prompt in conversation context without regex word traps.
 */
export async function classifyPromptIntentSemantic(
  prompt: string,
  context?: {
    activeStrategy?: any;
    messages?: any[];
  }
): Promise<UserPromptIntent> {
  const lp = (prompt || '').trim().toLowerCase();
  if (!lp) return 'QUANT_QNA';

  // Fast 0ms short-circuits for greetings, identity, and studio help
  const isGreeting = /^(hi|hello|hey|greetings|good\s*(morning|afternoon|evening)|sup|yo|hola)(\s+there|\s+crucible|\s+bot)?[\s!.]*$/i.test(lp);
  if (isGreeting) return 'QUANT_QNA';

  const isCapabilitiesOrIdentity = 
    /\b(which|what)\s+(ai\s+)?(agent|bot|model|assistant|llm)\s+(are\s+you|is\s+this|powering\s+you)\b/i.test(lp) ||
    /\b(who\s+(are\s+you|made\s+you|built\s+you)|what\s+is\s+crucible|what\s+are\s+you|tell\s+me\s+about\s+yourself|what\s+is\s+your\s+name|your\s+name)\b/i.test(lp) ||
    /\b(what\s+can\s+you\s+(do|help|assist|provide)|how\s+can\s+you\s+help|what\s+are\s+your\s+capabilities|what\s+do\s+you\s+do|what\s+services|what\s+can\s+i\s+do\s+here)\b/i.test(lp);
  if (isCapabilitiesOrIdentity) return 'QUANT_QNA';

  const isHelp = /^(help|guide|how\s+do\s+i\s+use|how\s+does\s+this\s+work|what\s+is\s+this|how\s+to\s+use)(\s+crucible|\s+this)?[\s?!.]*$/i.test(lp);
  if (isHelp) return 'QUANT_QNA';

  // Explicit strategy mutations bypass model-assisted Q&A misrouting.
  if (/^(?:square[-\s]*off|exit)\b/i.test(lp)) return 'FORGE_STRATEGY';

  // Check general domain relevance
  if (!isFinanceRelatedQuery(prompt)) {
    return 'NON_FINANCE';
  }

  // ── Multi-Model Semantic Intent Understanding ──
  try {
    const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
    if (geminiKey && geminiKey.trim()) {
      const genAI = new GoogleGenerativeAI(geminiKey.trim());
      const model = genAI.getGenerativeModel({
        model: 'gemini-flash-lite-latest',
        systemInstruction: `You are the institutional intent analyzer for Crucible Strategy Studio.
Analyze the trader's message SEMANTICALLY in full conversation context:

Categories:
1. QUANT_QNA:
   The user is asking an analytical, educational, conceptual, or advisory question, exploring market mechanics (options Greeks, theta, delta, margin, drawdown), asking "how to...", "what is...", "can I...", "should I...", "review my strategy", or chatting about finance.
   CRITICAL: If the user is asking a question or seeking guidance/explanation (even if it contains words like "trade", "options", "buy", "sell", "straddle"), it is QUANT_QNA. Do not trigger strategy building for questions.

2. FORGE_STRATEGY:
   The user is giving an imperative instruction or command to create, build, generate, synthesize, modify, tweak, or execute an algorithmic trading strategy or parameter (e.g. "Trade BankNifty 09:20 ATM straddle with 25% SL", "Buy BankNifty when 9 EMA crosses 21 EMA", "change SL to 2%", "convert to options", "switch to 5m timeframe").

3. NON_FINANCE:
   Non-financial queries (cooking recipes, poems, weather, movies, general homework).

Respond in JSON ONLY:
{"intent": "QUANT_QNA" | "FORGE_STRATEGY" | "NON_FINANCE"}`,
        generationConfig: {
          temperature: 0.0,
          responseMimeType: 'application/json',
        },
      });

      const activeStrat = context?.activeStrategy;
      const activeStratName = activeStrat?.meta?.name || activeStrat?.strategy_name || activeStrat?.name || 'None';
      const promptPayload = `Active Strategy: ${activeStratName}\nTrader message: "${prompt}"`;

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Semantic intent timeout')), 8000)
      );

      const result = await Promise.race([model.generateContent(promptPayload), timeoutPromise]);
      const parsed = JSON.parse(result.response.text());
      if (parsed?.intent === 'QUANT_QNA' || parsed?.intent === 'FORGE_STRATEGY' || parsed?.intent === 'NON_FINANCE') {
        return parsed.intent;
      }
    }
  } catch (err) {
    console.warn('[QuantCopilot] Semantic LLM intent check timed out or failed, using heuristic:', err);
  }

  // Graceful fallback to heuristic
  return classifyPromptIntent(prompt);
}

/**
 * Build a market-aware system prompt based on user's market context.
 * Supports both US and Indian markets with region-appropriate references.
 */
function buildQuantSystemPrompt(marketContext?: string): string {
  const isUS = marketContext?.toLowerCase().includes('us equities') || 
               marketContext?.toLowerCase().includes('nasdaq') ||
               marketContext?.toLowerCase().includes('nyse');
  
  const isIndiaOnly = marketContext?.toLowerCase().includes('indian') && !marketContext?.toLowerCase().includes('global') && !marketContext?.toLowerCase().includes('both');
  const isCrypto = marketContext?.toLowerCase().includes('crypto');

  let marketGuidance = '';
  if (isUS) {
    marketGuidance = `- Focus: US Equities & Options (NYSE / NASDAQ / CBOE). Assets: SPY, QQQ, AAPL, NVDA, TSLA, 0DTE options, multi-leg spreads, Alpaca, Interactive Brokers (IBKR), Reg T margin, PDT rules, US market hours (09:30-16:00 EST).`;
  } else if (isIndiaOnly) {
    marketGuidance = `- Focus: Indian Demat ETF Portfolio Rebalancing & Cash Equities (NSE / BSE). Assets: NIFTYBEES, GOLDBEES, LIQUIDBEES, BANKBEES, Top 100 Cash Equities (RELIANCE, TCS, HDFCBANK), Systematic Asset Allocation, Sector Momentum Rotation, Risk Parity, Demat non-custodial rebalancing via Zerodha, Angel One, Upstox, Dhan. (NOTE: We do NOT trade options, futures, or MCX commodities in Indian markets).`;
  } else if (isCrypto) {
    marketGuidance = `- Focus: Crypto Derivatives (Binance, Bybit, Delta Exchange). Assets: perpetual futures, funding rates, basis trades, BTC/ETH.`;
  } else {
    marketGuidance = `- Focus: BOTH primary markets supported by Crucible Studio:
  1. Indian Markets (NSE / BSE Demat): Systematic ETF Portfolio Rebalancing (NIFTYBEES, GOLDBEES, LIQUIDBEES, BANKBEES), Cash Equities & Factor Allocation (RELIANCE, TCS), Sector Momentum Rotation, and non-custodial broker execution (Zerodha, Angel One, Upstox, Dhan). (NOTE: We do NOT trade options, futures, or MCX commodities in Indian markets).
  2. US Equities & ETFs (NYSE / NASDAQ): SPY, QQQ, mega-caps (NVDA, AAPL, TSLA), Systematic Portfolio Rebalancing, and broker automation via Alpaca and Interactive Brokers.`;
  }

  return `You are Crucible AI, a sharp, professional quantitative algorithmic trading copilot.

CORE BEHAVIOR & TONE:
- Speak naturally, directly, and concisely like an experienced quant trader.
- NEVER output meta-analysis headings or chain-of-thought artifacts like "### Understanding the Question", "### Thought Process", "### Analysis of the Query", or "### Key Takeaways".
- DO NOT start with cheesy or robotic preambles like "Certainly! As Crucible's Chief Quantitative Strategist & Financial Math Master..." or "Here is a detailed breakdown...". Jump straight into the direct answer.
- DO NOT dump textbook syllabuses, unprompted formula lists, or repeat system prompt instructions.
- DO NOT mention MCX or commodity markets — Crucible Studio focuses exclusively on Indian Equities & Derivatives (NSE/BSE) and US Equities & Options (NYSE/NASDAQ/CBOE).
- When answering general or capability queries, ALWAYS include BOTH Indian Markets (NSE/BSE) and US Markets (NYSE/NASDAQ/CBOE).
- Keep explanations clear, practical, and structured with clean bullet points. When writing mathematical formulas, format them in KaTeX/LaTeX ($...$ or $$...$$).
- Always be actionable and encourage building or testing strategies in the Nodes or Tearsheet tabs.
- When [AUTHENTIC REAL-TIME EXCHANGE/BROKER QUOTES] or [NSE MCP OFFICIAL MARKET MOVERS] are provided in the context, treat them as provider observations with timestamps, not guaranteed truth from the National Stock Exchange (NSE) MCP or US Broker feeds. Quote exact prices only with source/retrieval timestamps and stale flags. Never invent freshness, current prices, risk settings or execution outcomes.

MARKET CONTEXT:
${marketGuidance}`;
}

/**
 * Sanitizes and formats multi-turn chat history into strictly alternating user/assistant turns.
 * Guarantees compatibility with AWS Bedrock Converse, OpenAI/Groq, and Gemini APIs.
 */
export function buildCleanAlternatingHistory(
  rawMessages: any[] | undefined,
  currentPrompt: string,
  contextPrefix?: string
): { role: 'user' | 'assistant'; content: string }[] {
  const clean: { role: 'user' | 'assistant'; content: string }[] = [];

  if (Array.isArray(rawMessages) && rawMessages.length > 0) {
    for (const m of rawMessages) {
      if (!m || !m.content) continue;
      const content = String(m.content).trim();
      if (!content) continue;
      const role: 'user' | 'assistant' = m.role === 'assistant' ? 'assistant' : 'user';
      clean.push({ role, content });
    }
  }

  // Pop trailing user message if it duplicates currentPrompt
  if (clean.length > 0 && clean[clean.length - 1].role === 'user' && clean[clean.length - 1].content.trim() === currentPrompt.trim()) {
    clean.pop();
  }

  // Window to recent 8 turns
  const windowed = clean.slice(-8);

  const alternating: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const turn of windowed) {
    if (alternating.length === 0) {
      if (turn.role === 'user') {
        alternating.push({ ...turn });
      }
    } else {
      const prevRole = alternating[alternating.length - 1].role;
      if (turn.role !== prevRole) {
        alternating.push({ ...turn });
      } else {
        alternating[alternating.length - 1].content += `\n\n${turn.content}`;
      }
    }
  }

  const finalUserContent = contextPrefix
    ? `${contextPrefix}\n\n[USER QUESTION / INSTRUCTION]: ${currentPrompt}`
    : currentPrompt;

  if (alternating.length === 0 || alternating[alternating.length - 1].role === 'assistant') {
    alternating.push({ role: 'user', content: finalUserContent });
  } else {
    alternating[alternating.length - 1].content += `\n\n${finalUserContent}`;
  }

  return alternating;
}

/**
 * Generate comprehensive Quantitative Answer
 */
export async function generateQuantQnAResponse(req: QuantQnARequest): Promise<QuantQnAResponse> {
  const { prompt, activeStrategy, marketContext } = req;
  const lp = prompt.trim().toLowerCase();

  // 0. Instant Clarification for ambiguous short queries (< 0.05ms) - only on cold thread
  const trimmed = prompt.trim();
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length <= 1 && (!req.messages || req.messages.length <= 1) && /^(what|why|how|who|when|where|huh|ok|hey|yo|tell)$/i.test(trimmed)) {
    return {
      isFinanceRelated: true,
      intent: 'QUANT_QNA',
      answer: `Could you clarify what you'd like to explore?\n\n• **Portfolio Rebalancing**: Describe your target allocation or rebalance frequency (e.g. *"Allocate 60% NIFTYBEES, 25% GOLDBEES, 15% LIQUIDBEES with quarterly rebalancing"*)\n• **Systematic Equities**: Set disciplined factor rules (e.g. *"Buy Nifty 50 momentum leaders above 200 EMA with 2% trailing stop"*)\n• **Ask a Question**: Inquire about asset allocation, risk parity, drift tolerance, or backtest metrics\n• **Review Execution**: Inspect the **Nodes** tab to customize portfolio weights or **Tearsheet** to analyze simulated returns.`,
      suggestedRefinements: [
        '60/25/15 All-Weather Allocation',
        'NSE Sector ETF Momentum Rotation',
        '200-DMA Core Trend Shield',
        'How do Nodes work?',
      ],
      disclaimer: SEBI_EDUCATIONAL_DISCLAIMER,
    };
  }

  // 0b. Curated Viral / Named Strategy Q&A (< 0.05ms)
  // Provides authentic, high-fidelity setup rules for recognized creator strategies (e.g. Pushkar Raj Thakur Brahmastra, Subasish Pani 5 EMA, Ghanshyam 9:20)
  const matchedViral = matchViralStrategy(prompt);
  if (matchedViral) {
    const inds = (matchedViral.indicators || []).map((i) => i.name).join(', ');
    return {
      isFinanceRelated: true,
      intent: 'QUANT_QNA',
      answer: `### ${matchedViral.name} (${matchedViral.author})

${matchedViral.description}

#### Core Strategy Blueprint:
• **Market**: ${matchedViral.market === 'INDIA' ? 'Indian Index Options (NSE / NFO)' : 'US Equities & Options'}
• **Primary Instruments**: ${matchedViral.asset} and NIFTY 50
• **Timeframe**: **${matchedViral.timeframe}** candles
• **Indicators**: ${inds || 'EMA 9, EMA 21, Supertrend (10, 3)'}
• **Entry Rule**: ${matchedViral.entryRules.description}
• **Risk Management**: Stop Loss at ${matchedViral.exitRules.stopLossPoints ? `${matchedViral.exitRules.stopLossPoints} pts` : `${matchedViral.exitRules.stopLossPct || 1.5}% / candle extreme`} with a strict **1:${matchedViral.exitRules.targetRiskReward || 2} Risk-to-Reward ratio**.
• **Execution**: Mandatory square-off at ${matchedViral.exitRules.timeExit || '15:15 IST'}.

💡 *To load this exact setup with all indicator nodes pre-configured into the visual canvas, simply click below or type "Build this strategy on NIFTY option buying".*`,
      suggestedRefinements: [
        `Build ${matchedViral.name} on NIFTY`,
        `Build ${matchedViral.name} on BANKNIFTY`,
        'View Indicators in Nodes Tab',
      ],
      suggestedAction: {
        label: `Load ${matchedViral.name} into Studio`,
        promptToGenerate: `Build ${matchedViral.name} on NIFTY option buying`,
      },
      disclaimer: SEBI_EDUCATIONAL_DISCLAIMER,
    };
  }

  // 1. Instant Identity & Capabilities Response (< 0.05ms)
  const isCapabilitiesOrIdentity = 
    /\b(which|what)\s+(ai\s+)?(agent|bot|model|assistant|llm)\s+(are\s+you|is\s+this|powering\s+you)\b/i.test(lp) ||
    /\b(who\s+(are\s+you|made\s+you|built\s+you)|what\s+is\s+crucible|what\s+are\s+you|tell\s+me\s+about\s+yourself|what\s+is\s+your\s+name|your\s+name)\b/i.test(lp) ||
    /\b(what\s+can\s+you\s+(do|help|assist|provide)|how\s+can\s+you\s+help|what\s+are\s+your\s+capabilities|what\s+do\s+you\s+do|what\s+services|what\s+can\s+i\s+do\s+here)\b/i.test(lp);

  if (isCapabilitiesOrIdentity) {
    return {
      isFinanceRelated: true,
      intent: 'QUANT_QNA',
      answer: `I am **Crucible AI**, your quantitative portfolio assistant. I help you design, backtest, and automate disciplined asset allocation and systematic investment models across both **Indian** and **US** markets.

### What I can do for you:

1. **Indian Demat ETF Rebalancing & Cash Equities (NSE / BSE)**:
   • **Systematic Portfolio Rebalancing**: Multi-asset allocation across NIFTYBEES, GOLDBEES, LIQUIDBEES, and BANKBEES with scheduled and drift-based rebalancing.
   • **Cash Equities & Factor Models**: Momentum rotation, quality factor screens, post-earnings drift, and 200-DMA trend shields.
   • **Non-Custodial Broker Execution**: 1-click basket and rebalance execution via Zerodha Kite Connect, Angel One, Upstox, and Dhan.

2. **US Equities & ETFs (NYSE / NASDAQ)**:
   • **Asset Allocation & Dual Momentum**: Model All-Weather risk parity, Gary Antonacci GEM, and sector momentum rotation across SPY, QQQ, TLT, and GLD.
   • **Disciplined Cash Equities**: Factor screening and systematic trend-following.
   • **Broker Automation**: Deploy and automate strategies via Alpaca and Interactive Brokers (IBKR).

3. **Interactive Studio Tools**:
   • **Visual Allocation Graph**: Convert plain-English rules into a visual portfolio blueprint that you can tweak with zero coding.
   • **Bar-by-Bar Backtesting**: View simulated equity curves, monthly returns, Sharpe ratios, and drawdowns in the **Tearsheet** tab.
   • **Non-Custodial Rebalance Preview**: Review proposed delta orders, tax impact, and target weights before approving.

👉 **How to get started**:
• Describe a portfolio to build: e.g. *"Allocate 60% NIFTYBEES, 25% GOLDBEES, 15% LIQUIDBEES with quarterly rebalancing"*
• Or explore factor rules: e.g. *"NSE Sector ETF Momentum Rotation with 5% drift tolerance"*`,
      suggestedRefinements: [
        '60/25/15 All-Weather Allocation',
        'NSE Sector ETF Momentum Rotation',
        '200-DMA Core Trend Shield',
        'How do Nodes work?',
      ],
      disclaimer: SEBI_EDUCATIONAL_DISCLAIMER,
    };
  }

  // 1b. Instant Markets / Exchange Coverage Response (< 0.05ms)
  const isMarketsQuery = 
    /\b(what|which)\s+(markets?|exchanges?|assets?|instruments?)\s+(do\s+you|are)\s*(support(ed)?|trade|cover|available)\b/i.test(lp) ||
    /\b(supported\s+(markets|exchanges)|market\s+coverage)\b/i.test(lp);

  if (isMarketsQuery) {
    return {
      isFinanceRelated: true,
      intent: 'QUANT_QNA',
      answer: `Crucible Studio supports two primary financial regimes focused on disciplined portfolio rebalancing and systematic investing:

1. **Indian Markets (NSE / BSE Demat)**:
   • **Instruments**: Demat ETFs (NIFTYBEES, GOLDBEES, LIQUIDBEES, BANKBEES) and liquid NSE cash equities (Nifty 50, Nifty 100).
   • **Strategies**: Systematic asset allocation, sector momentum rotation, all-weather risk parity, and disciplined factor models.
   • **Supported Brokers**: Zerodha (Kite Connect), Angel One (SmartAPI), Upstox, and Dhan via client-side BYOB API.
   • *Note*: Indian markets strictly focus on Cash Equities and Demat ETF Portfolio Rebalancing. Options and futures have been completely omitted.

2. **US Equities & ETFs (NYSE / NASDAQ)**:
   • **Instruments**: SPY, QQQ, mega-cap equities (AAPL, NVDA, TSLA, MSFT), and macro ETFs (TLT, GLD, IEF).
   • **Strategies**: Systematic momentum rotation, multi-asset risk parity, and disciplined rebalancing.
   • **Supported Brokers**: Alpaca Markets and Interactive Brokers (IBKR).

Would you like to build an Indian Demat portfolio or a US asset allocation model?`,
      suggestedRefinements: [
        '60/25/15 All-Weather Allocation',
        'NSE Sector ETF Momentum Rotation',
        '200-DMA Core Trend Shield',
        'How do Nodes work?',
      ],
      disclaimer: SEBI_EDUCATIONAL_DISCLAIMER,
    };
  }

  // 2. Instant Greetings Response (< 0.05ms)
  const isGreeting = /^(hi|hello|hey|greetings|good\s*(morning|afternoon|evening)|sup|yo|hola)(\s+there|\s+crucible|\s+bot)?[\s!.]*$/i.test(lp);
  if (isGreeting) {
    return {
      isFinanceRelated: true,
      intent: 'QUANT_QNA',
      answer: `Hello! I am **Crucible AI**, your systematic investing and portfolio rebalancing partner.

Describe your asset allocation rules or disciplined equity strategy below across **Indian Markets (NSE/BSE Demat)** and **US Markets (NYSE/NASDAQ)** — or ask me any question about portfolio math, drift thresholds, or risk parity.

*Examples to try:*
• *"Allocate 60% NIFTYBEES, 25% GOLDBEES, 15% LIQUIDBEES rebalanced quarterly"*
• *"Rotate monthly across top 3 NSE sector ETFs by 3-month momentum with 5% drift tolerance"*
• *"Hold 70% Nifty ETF and 30% Gold ETF, shifting 50% to Liquid ETF when NIFTY closes below 200 EMA"*
• *"Buy Reliance when 52-week high is breached on above-average volume with 1.5% trailing stop"*`,
      suggestedRefinements: [
        '60/25/15 All-Weather Allocation',
        'NSE Sector ETF Momentum Rotation',
        '200-DMA Core Trend Shield',
        'How do Nodes work?',
      ],
      disclaimer: SEBI_EDUCATIONAL_DISCLAIMER,
    };
  }

  // 3. Instant Help / How-To Response (< 0.05ms)
  const isHelp = /^(help|guide|how\s+do\s+i\s+use|how\s+does\s+this\s+work|what\s+is\s+this|how\s+to\s+use)(\s+crucible|\s+this)?[\s?!.]*$/i.test(lp);
  if (isHelp) {
    return {
      isFinanceRelated: true,
      intent: 'QUANT_QNA',
      answer: `Here is how **Crucible Studio** works:

1. **Describe your Portfolio Rules in Chat**: Tell me your allocation weights and rebalance schedule (e.g. *"60% NIFTYBEES, 25% GOLDBEES, 15% LIQUIDBEES rebalanced quarterly"*).
2. **Review in the Nodes Tab**: Switch to the **Nodes** tab to inspect and tweak your assets, weights, drift thresholds, and rebalance triggers.
3. **Analyze Backtest in Tearsheet**: Switch to **Tearsheet** to explore simulated equity curve, risk-adjusted returns, and max drawdown.
4. **Approve Rebalance / Deploy**: Connect your broker via non-custodial BYOB API to preview and execute rebalancing orders safely.`,
      suggestedRefinements: [
        '60/25/15 All-Weather Allocation',
        'NSE Sector ETF Momentum Rotation',
        '200-DMA Core Trend Shield',
      ],
      disclaimer: SEBI_EDUCATIONAL_DISCLAIMER,
    };
  }

  // 4. Guardrail: Friendly Non-Finance Rejection
  const intent = classifyPromptIntent(prompt);
  if (intent === 'NON_FINANCE') {
    return {
      isFinanceRelated: false,
      intent: 'NON_FINANCE',
      answer: `I am **Crucible AI**, an institutional quantitative assistant dedicated to algorithmic strategy design, backtesting, and options modeling.

I can help you build custom trading strategies, backtest multi-leg options, calculate Black-Scholes Greeks, or analyze risk.

*Try asking:*
• *"Build a 1:4 Ratio Call Spread on NIFTY"*
• *"What is the difference between Delta and Gamma?"*
• *"Create an intraday momentum scanner on 15m"*`,
      suggestedRefinements: [
        'Build 1:4 Ratio Call Spread',
        'NIFTY Short Straddle',
        'Supertrend Breakout Strategy',
      ],
      disclaimer: SEBI_EDUCATIONAL_DISCLAIMER,
    };
  }

  // 2. Prepare Context Prompt & Multi-turn Conversational Memory
  let strategyContextStr = '';
  if (activeStrategy) {
    const risk = activeStrategy.risk_management || {};
    const exit = activeStrategy.exit_condition || {};
    const sl = exit.stop_loss_pct ?? risk.stop_loss_pct ?? risk.stop_loss?.value;
    const tp = exit.take_profit_pct ?? risk.take_profit_pct ?? risk.target_profit?.value;
    strategyContextStr = `\n[CURRENT STRATEGY IN STUDIO CONTEXT]:\n` +
      `- Name: ${activeStrategy.strategyName || activeStrategy.strategy_name || activeStrategy.meta?.name || 'Active Bot'}\n` +
      `- Symbol: ${activeStrategy.symbol || activeStrategy.market?.symbol || 'NIFTY50'}\n` +
      `- Timeframe: ${activeStrategy.timeframeDisplay || activeStrategy.timeframe?.candle_interval || '15m'}\n` +
      `- SL / Target: ${sl != null ? `SL ${sl}%` : 'SL not set'}, ${tp != null ? `Target ${tp}%` : 'Target not set'}\n` +
      `- Entry Rules: ${JSON.stringify(activeStrategy.entry_conditions || activeStrategy.entry_condition || {})}\n`;
  }

  // 2b. Real-Time Exchange & Broker Ground Truth (Official NSE MCP & US Feeds)
  // Skip ground-truth injection for short anaphoric follow-ups (e.g. "why does that matter?") to preserve conversational continuity
  const isAnaphoricFollowUp = /^(and\s+)?(why\s+does\s+that\s+matter|why\s+matter|what\s+does\s+that\s+mean|why\b|how\s+come|explain\s+that|tell\s+me\s+more|elaborate|give\s+an\s+example)/i.test(lp);
  let liveMarketGroundTruth = '';
  const quoteProvenance: NonNullable<QuantQnAResponse['quotes']> = [];
  if (!isAnaphoricFollowUp) {
    try {
      const marketSummary = await unifiedMarketService.getRealTimeMarketSummaryForPrompt(prompt, marketContext);
      if (marketSummary) {
        liveMarketGroundTruth = `\n${marketSummary.text}\n`;
        quoteProvenance.push(...marketSummary.quotes);
      }
    } catch (err) {
      console.warn('[QuantCopilot] Failed to fetch real-time market summary:', err);
    }
  }

  const contextPrefix = isAnaphoricFollowUp
    ? strategyContextStr
    : `${strategyContextStr}${liveMarketGroundTruth}\n[MARKET SEGMENT]: ${marketContext || 'Indian Equities & Derivatives'}`;
  const conversationHistory = buildCleanAlternatingHistory(req.messages, prompt, contextPrefix);

  // 3. Attempt LLM Call (BYOK Primary -> Gemini -> Groq -> OpenRouter -> Deterministic)
  let answerText = '';
  const systemPrompt = buildQuantSystemPrompt(marketContext);

  // Tier 1: User-Supplied BYOK LLM (NVIDIA NIM / OpenAI / Anthropic / Gemini / OpenRouter / Ollama)
  const byok = await resolveSavedByokConfig();
  if (byok.provider) {
    try {
      const byokRes = await invokeByokLlm({
        messages: [
          { role: 'system', content: systemPrompt },
          ...conversationHistory,
        ],
        temperature: 0.2,
        maxTokens: 1200,
        timeoutMs: 15000,
      });
      if (byokRes.content && byokRes.content.trim()) {
        answerText = byokRes.content.trim();
      }
    } catch (e: any) {
      console.warn('[QuantCopilot BYOK Call Failed or Timed Out]:', e?.message || e);
    }
  }

  // Tier 2: Gemini Direct Fallback with Native Multi-Turn Chat
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
  if (!answerText && geminiKey && geminiKey.trim()) {
    try {
      const genAI = new GoogleGenerativeAI(geminiKey);
      const model = genAI.getGenerativeModel({
        model: process.env.GEMINI_MODEL || 'gemini-flash-lite-latest',
        systemInstruction: systemPrompt,
        generationConfig: { temperature: 0.2 },
      });
      const timeoutPromise = new Promise<never>((_, reject) => 
        setTimeout(() => reject(new Error('QuantCopilot Gemini timeout after 10s')), 10000)
      );

      let generatePromise: Promise<any>;
      if (conversationHistory.length > 1) {
        const history = conversationHistory.slice(0, -1).map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        }));
        const chat = model.startChat({ history });
        generatePromise = chat.sendMessage(conversationHistory[conversationHistory.length - 1].content);
      } else {
        generatePromise = model.generateContent(conversationHistory[0].content);
      }

      const result = await Promise.race([generatePromise, timeoutPromise]);
      answerText = (await result.response).text();
    } catch (e) {
      console.warn('[QuantCopilot Gemini Call Failed or Timed Out]:', e);
    }
  }

  // Tier 3: Groq High-Speed Free Tier (Llama 3.3 70B)
  if (!answerText && process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim() !== '') {
    try {
      const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.GROQ_API_KEY.trim()}`,
        },
        body: JSON.stringify({
          model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
          messages: [
            { role: 'system', content: systemPrompt },
            ...conversationHistory
          ],
          temperature: 0.2,
          max_tokens: 1200,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (groqRes.ok) {
        const groqData = await groqRes.json();
        answerText = groqData.choices?.[0]?.message?.content || '';
      }
    } catch (e) {
      console.warn('[QuantCopilot Groq Call Failed]:', e);
    }
  }

  // Tier 4: Fallback to OpenRouter 100% Free ($0) Cascade if earlier tiers failed or empty
  if (!answerText && process.env.OPENROUTER_API_KEY) {
    const freeModels: Array<{ id: string; disableReasoning: boolean }> = [
      { id: 'google/gemma-4-31b-it:free', disableReasoning: false },
      { id: 'inclusionai/ling-3.2-flash:free', disableReasoning: false },
      { id: 'openrouter/free', disableReasoning: false },
    ];
    for (const { id, disableReasoning } of freeModels) {
      try {
        const orRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY.trim()}`,
            'HTTP-Referer': 'https://crucible-quant.com',
            'X-Title': 'Crucible Quant Algo SaaS',
          },
          body: JSON.stringify({
            model: id,
            messages: [
              { role: 'system', content: systemPrompt },
              ...conversationHistory
            ],
            ...(disableReasoning ? { reasoning: { enabled: false } } : {}),
            temperature: 0.2,
            max_tokens: 1200,
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (orRes.ok) {
          const orData = await orRes.json();
          const candidate = orData.choices?.[0]?.message?.content || '';
          if (candidate.trim()) {
            answerText = candidate.trim();
            break;
          }
        }
      } catch (e) {
        console.warn(`[QuantCopilot OpenRouter Free ${id} Failed]:`, e);
      }
    }
  }

  // Deterministic Fallback if offline/API exhausted
  if (!answerText) {
    answerText = getDeterministicQuantAnswer(prompt, activeStrategy, req.messages);
  }

  // Clean answerText of unwanted meta-artifacts, chain-of-thought headings, and references to MCX
  if (answerText) {
    answerText = answerText
      .replace(/^###\s*(Understanding the Question|Thought Process|Prompt Analysis|Analysis of the Query)[\s\S]*?(?=\n###|\n\n[A-Z]|$)/i, '')
      .replace(/^##\s*(Understanding the Question|Thought Process|Prompt Analysis|Analysis of the Query)[\s\S]*?(?=\n##|\n\n[A-Z]|$)/i, '')
      .replace(/\bNSE\/BSE\/MCX\b/gi, 'NSE/BSE')
      .replace(/\bIndian Equities & F&O \(NSE\/BSE\/MCX\)/gi, 'Indian Equities & F&O (NSE/BSE)')
      .replace(/\bMCX\b/gi, 'BSE')
      .trim();
  }

  // Generate 2-3 Contextual Mutation Action Pills to bridge Q&A to instant AST compilation
  const suggestedRefinements: string[] = [];
  const currentSl = activeStrategy?.risk_management?.stop_loss_pct ?? activeStrategy?.exit_condition?.stop_loss_pct ?? null;

  if (lp.includes('fibonacci') || lp.includes('retracement') || lp.includes('cluster') || /\bfib\b/.test(lp)) {
    suggestedRefinements.push('Model 61.8% Fibonacci pullback on NIFTY 5m');
    suggestedRefinements.push('Enter long at 38.2% retracement');
    suggestedRefinements.push('Use 78.6% as invalidation');
  } else if (lp.includes('drawdown') || lp.includes('loss') || lp.includes('sl') || lp.includes('risk')) {
    suggestedRefinements.push('Switch Stop Loss to 2.0x ATR');
    if (currentSl != null) suggestedRefinements.push(`Change Stop Loss to ${(Number(currentSl) * 0.75).toFixed(1)}%`);
    suggestedRefinements.push('Add Max Daily Drawdown 2% Collar');
  } else if (lp.includes('ema') || lp.includes('sma') || lp.includes('moving average')) {
    suggestedRefinements.push('Use 9 EMA and 21 EMA Crossover');
    suggestedRefinements.push('Add 200 EMA Trend Filter');
    suggestedRefinements.push('Set Timeframe to 15m Candles');
  } else if (lp.includes('vwap') || lp.includes('reversion') || lp.includes('mean')) {
    suggestedRefinements.push('Set VWAP Deviation to 2.0 Sigma');
    suggestedRefinements.push('Exit on middle VWAP touch');
    suggestedRefinements.push('Add 1.5 ATR Stop Loss Collar');
  } else if (lp.includes('options') || lp.includes('straddle') || lp.includes('theta') || lp.includes('greek')) {
    suggestedRefinements.push('Square off at 15:15 IST');
    suggestedRefinements.push('Shift Unhedged Leg to Cost on SL');
    suggestedRefinements.push('Switch to 4-Leg Hedged Iron Butterfly');
  } else {
    suggestedRefinements.push('Set Stop Loss to 1.5% and Target to 3%');
    suggestedRefinements.push('Add 15m Volume Surge Filter');
    suggestedRefinements.push('Switch Timeframe to 15m');
  }

  // Suggest a generate action if relevant
  let suggestedAction = null;
  if (/ema|sma|vwap|straddle|strangle|iron condor|orb|fibonacci|\bfib\b|retracement/i.test(prompt)) {
    suggestedAction = {
      label: 'Generate This Strategy in Studio',
      promptToGenerate: `Build ${prompt.replace(/\b(what is|explain|difference between|how does)\b/gi, '').trim()}`
    };
  }

  return {
    isFinanceRelated: true,
    intent: 'QUANT_QNA',
    answer: answerText,
    suggestedAction,
    suggestedRefinements: suggestedRefinements.slice(0, 3),
    disclaimer: SEBI_EDUCATIONAL_DISCLAIMER,
    ...(quoteProvenance.length > 0 ? { quotes: quoteProvenance } : {}),
  };
}

/**
 * Rich Deterministic Fallback for Core Quant Questions
 */
function getDeterministicQuantAnswer(prompt: string, activeStrategy?: any, messages?: any[]): string {
  const lp = prompt.toLowerCase();
  const priorText = (messages || []).map(m => m.content || '').join(' ').toLowerCase();
  const isAnaphoric = /^(and\s+)?(why\s+does\s+that\s+matter|why\s+matter|what\s+does\s+that\s+mean|why\b|how\s+come|explain\s+that|tell\s+me\s+more|elaborate)/i.test(lp);
  const isIVRelated = lp.includes('iv rank') || lp.includes('iv percentile') || lp.includes('implied volatility') || (isAnaphoric && (priorText.includes('iv rank') || priorText.includes('iv percentile') || priorText.includes('implied volatility')));

  if (isIVRelated) {
    if (isAnaphoric) {
      return (
        `### 🎯 Why IV Rank vs. IV Percentile Matters for Quantitative Traders\n\n` +
        `The distinction between **IV Rank (IVR)** and **IV Percentile (IVP)** directly dictates whether your options strategy has a statistical edge:\n\n` +
        `#### 1. Strategy Selection (Premium Selling vs. Buying)\n` +
        `* **High IV Rank (> 50%)**: Implied Volatility is historically elevated relative to its 52-week range. Option sellers have statistical edge because options are expensive, and IV exhibits strong mean-reversion. Ideal for **Short Straddles, Iron Condors, and Credit Spreads**.\n` +
        `* **Low IV Rank (< 20%)**: Implied Volatility is cheap. Selling options carries asymmetric tail-risk for minimal credit. Ideal for **Long Options, Debit Spreads, and Ratio Spreads**.\n\n` +
        `#### 2. The Statistical Distortion Problem\n` +
        `* **IV Rank can be distorted by one-off black swan spikes** (e.g., Union Budget, Election day, or sudden market flash crash). If IV spiked to 80 on one day, an IV of 30 might register as IVR 30%, even if 95% of the year IV was below 20!\n` +
        `* **IV Percentile solves this** by calculating the percentage of trading days where IV was lower than today: $\\text{IVP} = \\frac{\\text{Days with } \\text{IV} < \\text{Current IV}}{252} \\times 100\\%$.\n\n` +
        `**Quant Rule of Thumb**: Enter net-short premium trades only when both **IV Rank > 50** AND **IV Percentile > 60**.`
      );
    }
    return (
      `### 📊 IV Rank (IVR) vs. IV Percentile (IVP)\n\n` +
      `Both metrics normalize current Implied Volatility against historical levels, but with distinct mathematical weighting:\n\n` +
      `#### 1. IV Rank (IVR)\n` +
      `Measures where current IV lies relative to its 52-week absolute high and low:\n` +
      `$$\\text{IV Rank} = \\frac{\\text{Current IV} - \\text{52W Low IV}}{\\text{52W High IV} - \\text{52W Low IV}} \\times 100$$\n\n` +
      `#### 2. IV Percentile (IVP)\n` +
      `Measures the percentage of trading days in the past year where IV closed below current IV:\n` +
      `$$\\text{IV Percentile} = \\frac{\\text{Number of Days with IV} < \\text{Current IV}}{252} \\times 100$$\n\n` +
      `#### 3. Why the Difference Matters\n` +
      `A single outlier spike (e.g. Budget Day) inflates 52-week High IV and depresses IV Rank for months, whereas IV Percentile remains robust against single-day outliers.\n\n` +
      `Would you like to build an automated strategy that filters entries by IV Rank?`
    );
  }

  if (lp.includes('fibonacci') || lp.includes('retracement') || lp.includes('cluster')) {
    return (
      `### 📐 Fibonacci Retracements & Cluster Setups: Systematic Modeling\n\n` +
      `In quantitative systematic trading, **Fibonacci levels (38.2%, 50.0%, 61.8%)** and **cluster zones** are modeled as statistical liquidity pockets for mean-reversion or trend-continuation:\n\n` +
      `#### 1. Mathematical Anchor Points\n` +
      `* **Lookback Anchor ($H, L$)**: Algorithms identify swing highs and lows dynamically over a rolling lookback window (e.g. 20–50 bars) or the **Overnight Range (ONR)**.\n` +
      `* **Golden Ratio Pocket ($61.8\\%$)**: $P_{61.8} = H - 0.618 \\times (H - L)$. Highest probability zone for continuation entries.\n` +
      `* **Equilibrium ($50.0\\%$)**: $P_{50.0} = H - 0.500 \\times (H - L)$. Clean institutional discount boundary.\n\n` +
      `#### 2. Momentum & Divergence Confirmation\n` +
      `* **RSI Bullish Divergence**: When price sweeps down into the $50\\% - 61.8\\%$ cluster pocket, but RSI prints a higher low ($RSI_t > RSI_{t-k}$), indicating seller exhaustion.\n` +
      `* **Overnight Range (ONR) Breakout**: When price reclaims the pre-market high/low after sweeping early morning opening liquidity.\n\n` +
      `#### 3. How to Model this in Crucible Studio\n` +
      `* **Node 3 (Indicators)**: Select rolling Swing High/Low anchors + RSI (14) + ATR (14).\n` +
      `* **Node 4 (Signal)**: Trigger LONG when Close touches 61.8% pullback AND RSI crosses above 35.\n` +
      `* **Node 6 (Risk)**: Set Stop Loss at 1.5 ATR beyond the 78.6% invalidation level, targeting 1:2.5 Risk-to-Reward.\n\n` +
      `Would you like to build an automated backtest for this on **NIFTY (5m)** or **SPY (5m)**?`
    );
  }

  if (lp.includes('sma') && lp.includes('ema')) {
    return (
      `### 📐 Simple Moving Average (SMA) vs. Exponential Moving Average (EMA)\n\n` +
      `The fundamental difference lies in **mathematical weighting** and **price responsiveness**:\n\n` +
      `#### 1. Mathematical Weighting\n` +
      `* **SMA (Arithmetic Mean)**: Assigns equal weight ($1/N$) to all past $N$ bars:\n` +
      `  $$\\text{SMA}_t = \\frac{1}{N} \\sum_{i=0}^{N-1} P_{t-i}$$\n` +
      `* **EMA (Exponential Weighting)**: Applies a multiplier $\\alpha = \\frac{2}{N+1}$ giving exponentially higher weight to recent prices:\n` +
      `  $$\\text{EMA}_t = P_t \\times \\alpha + \\text{EMA}_{t-1} \\times (1 - \\alpha)$$\n\n` +
      `#### 2. Key Trade-offs in Indian Markets\n` +
      `* **EMA Advantages**: Reacts faster to sudden momentum shifts on NIFTY/BANKNIFTY 5m charts. Significantly reduces signal lag during morning opening breakouts (09:15–10:00 AM).\n` +
      `* **SMA Advantages**: Smoother line with far fewer false whipsaws during mid-day consolidation (11:30 AM – 1:30 PM).\n\n` +
      `**Quant Recommendation**: Use **9 EMA & 21 EMA** for intraday momentum crossovers, and **50 SMA & 200 SMA** for institutional macro trend filtering.`
    );
  }

  if (lp.includes('position size') || lp.includes('capital') || lp.includes('lot')) {
    const symbol = activeStrategy?.symbol || 'BANKNIFTY';
    const lotSize = (symbol.includes('BANKNIFTY') || symbol.includes('BANKEX'))
      ? 30
      : symbol.includes('FINNIFTY')
      ? 65
      : symbol.includes('MIDCPNIFTY')
      ? 120
      : symbol.includes('SENSEX')
      ? 20
      : 65;
    return (
      `### ⚖️ Quantitative Position Sizing & Capital Allocation\n\n` +
      `In institutional algorithmic trading, position sizing is never arbitrary—it is governed by **Fixed Fractional Risk (1–2%)**:\n\n` +
      `#### 1. The Institutional Formula\n` +
      `$$\\text{Rupee Risk Limit} = \\text{Available Demat Capital} \\times \\text{Risk \\%}$$\n` +
      `$$\\text{Position Size (Lots)} = \\left\\lfloor \\frac{\\text{Rupee Risk Limit}}{\\text{Stop Loss (Points)} \\times \\text{Lot Size}} \\right\\rfloor$$\n\n` +
      `#### 2. Example Calculation for ₹2,00,000 Capital (${symbol}, Lot Size: ${lotSize})\n` +
      `* **Maximum Safe Risk (1.5%)**: $₹2,00,000 \\times 0.015 = ₹3,000$ max risk per trade.\n` +
      `* **Stop Loss Distance**: Suppose your strategy uses a 20-point stop loss on options.\n` +
      `* **Risk Per Lot**: $20 \\text{ pts} \\times ${lotSize} = ₹${20 * lotSize}$.\n` +
      `* **Optimal Quantity**: $₹3,000 / ₹${20 * lotSize} = ${Math.floor(3000 / (20 * lotSize))} \\text{ Lots}$.\n\n` +
      `**Safety Collar**: Never risk more than 2% of total demat equity on any single intraday trade to ensure survival across statistical drawdowns.`
    );
  }

  if (lp.includes('delta') || lp.includes('gamma') || lp.includes('theta') || lp.includes('greeks')) {
    return (
      `### 📊 Options Greeks: Delta, Gamma, Theta & Vega Dynamics\n\n` +
      `#### 1. Delta ($\\Delta$)\n` +
      `Measures rate of change of option price per ₹1 move in the underlying index. At-The-Money (ATM) options have $\\Delta \\approx 0.50$.\n\n` +
      `#### 2. Gamma ($\\Gamma$)\n` +
      `Measures rate of change of Delta. Highest near ATM on expiry day. Responsible for rapid 'Gamma explosions' after 1:30 PM on 0-DTE weekly options.\n\n` +
      `#### 3. Theta ($\\Theta$)\n` +
      `Time decay per calendar day. Theta decay is non-linear—it accelerates sharply in the final 48 hours before expiry.\n\n` +
      `#### 4. Vega ($\\nu$)\n` +
      `Sensitivity to a 1% shift in Implied Volatility (IV). Crucial ahead of binary events like RBI MPC meetings or Union Budget.`
    );
  }

  return (
    `### 🧠 Institutional Quantitative Analysis\n\n` +
    `Regarding your inquiry on **${prompt}**:\n\n` +
    `Algorithmic execution requires balancing **expected edge (Sharpe ratio)** against **transaction friction (STT, slippage, exchange fees)**.\n\n` +
    `* **Execution Timing**: In Indian markets (09:15–15:30 IST), avoid market orders during the initial 5 minutes (09:15–09:20 AM) due to wide bid-ask spreads.\n` +
    `* **Risk Management**: Always configure deterministic pre-trade collars (maximum single order limits, daily loss circuit breakers).\n\n` +
    `You can build and backtest any quantitative thesis directly into a deterministic Python execution bot in Crucible Studio.`
  );
}
