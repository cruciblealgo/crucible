export interface ComparisonRow {
  capability: string;
  crucible: string;
  competitor: string;
}

export interface ComparisonFaq {
  q: string;
  a: string;
}

export interface ComparisonProfile {
  slug: string;
  competitorName: string;
  competitorTagline: string;
  marketFocus: 'US' | 'India' | 'US & India';
  title: string;
  description: string;
  headline: string;
  tldrVerdict: string;
  rows: ComparisonRow[];
  whoShouldPickCrucible: string[];
  whoShouldPickCompetitor: string[];
  faqs: ComparisonFaq[];
}

export const COMPARE_PROFILES: Record<string, ComparisonProfile> = {
  'crucible-vs-composer': {
    slug: 'crucible-vs-composer',
    competitorName: 'Composer',
    competitorTagline: 'Custodial automated ETF & stock portfolios (US)',
    marketFocus: 'US',
    title: 'Crucible vs Composer (2026): Non-Custodial BYOK & US/India Quant Comparison',
    description:
      'Objective comparison of Crucible vs Composer: non-custodial BYOK execution across 12 verified US & India brokers vs custodial Composer brokerage, intraday + daily rules, DSR overfit checks, and MCP integration.',
    headline: 'Crucible vs Composer',
    tldrVerdict:
      'Composer is a custodial US brokerage platform built around daily automated ETF symphonies, whereas Crucible is non-custodial quant infrastructure that connects to your own US (Alpaca, Tradier, Public, Schwab, IBKR) or India (Zerodha, Dhan, Upstox, Fyers, Angel One, Kotak Neo, Shoonya) broker account via BYOK, adds Deflated Sharpe (DSR) overfit guards, and exposes a Remote MCP Server for AI agents.',
    rows: [
      {
        capability: 'Markets Supported',
        crucible: 'US (NYSE/NASDAQ) + India (NSE/BSE)',
        competitor: 'US equities & ETFs only',
      },
      {
        capability: 'Verified Brokers',
        crucible: '7 India BYOK (Zerodha, Dhan, Upstox, Fyers, Angel One, Kotak Neo, Shoonya) & 5 US BYOK (Alpaca, Tradier, Public, Schwab, IBKR)',
        competitor: 'Custodial (Composer / Alpaca-backed internal account)',
      },
      {
        capability: 'BYOK Execution & Custody',
        crucible: '100% Non-custodial BYOK — capital stays in your own broker',
        competitor: 'Custodial — must open and fund a Composer account',
      },
      {
        capability: 'Approval vs Auto-Trading',
        crucible: 'Human-in-the-loop 1-click approval (India) & gated BYOK execution (US) with pre-trade risk limits',
        competitor: 'Automated daily rebalance near US market close',
      },
      {
        capability: 'MCP / AI Agent Integration',
        crucible: 'Remote MCP Server (9 tools over Streamable HTTP) for Claude, Cursor, ChatGPT & CLI',
        competitor: 'In-app AI assistant only; no public MCP server',
      },
      {
        capability: 'Overfit & Cost Modeling',
        crucible: 'Deflated Sharpe (DSR), PBO Overfit Shield, SEC/FINRA & Indian STT/GST fee modeling',
        competitor: 'Standard historical equity backtests',
      },
      {
        capability: 'Pricing Model',
        crucible: 'Starter $0/₹0 forever; Pro $29/mo (₹999/mo); Advisor $199/mo (₹4,999/mo)',
        competitor: 'Paid monthly/annual subscription tiers',
      },
    ],
    whoShouldPickCrucible: [
      'You want to keep your cash and securities in your own US or India brokerage account via BYOK without transferring custody.',
      'You trade or rebalance across both US and Indian equities from one workspace.',
      'You want statistical overfit checks (Deflated Sharpe Ratio & PBO) and Python/Pine Script source export.',
      'You use Claude, Cursor, or ChatGPT and want to run backtests or preview rebalances over MCP.',
    ],
    whoShouldPickCompetitor: [
      'You are a US-only investor who prefers an all-in-one custodial account with zero API key setup.',
      'You want to browse and copy community-shared daily ETF "symphonies" inside a single app.',
      'You only need daily close-of-day ETF rotation and do not need Indian market support or MCP tools.',
    ],
    faqs: [
      {
        q: 'Does Crucible require transferring my brokerage funds like Composer?',
        a: 'No. Crucible is non-custodial. Your funds stay in your own Alpaca (US), Zerodha, or Dhan (India) account, and orders are routed through encrypted API or OAuth credentials you control.',
      },
      {
        q: 'Can Crucible run daily portfolio rebalances like Composer symphonies?',
        a: 'Yes. Crucible supports systematic portfolio rebalancing with drift corridors and target weights alongside single-symbol equity strategies.',
      },
      {
        q: 'Which platform is better for Indian traders?',
        a: 'Composer only supports US accounts. Crucible supports both US (Alpaca) and Indian equities/ETFs (Zerodha and Dhan) with Indian statutory cost modeling (STT, stamp duty, SEBI fees, GST).',
      },
    ],
  },

  'crucible-vs-nexustrade': {
    slug: 'crucible-vs-nexustrade',
    competitorName: 'NexusTrade',
    competitorTagline: 'AI-powered US stock research, backtesting & Alpaca automation',
    marketFocus: 'US',
    title: 'Crucible vs NexusTrade (2026): US + India Quant Execution & MCP Comparison',
    description:
      'Factual comparison of Crucible vs NexusTrade: US + India market coverage, Alpaca/Zerodha/Dhan verified brokers, human-in-the-loop safety vs automated trading, and Remote MCP.',
    headline: 'Crucible vs NexusTrade',
    tldrVerdict:
      'NexusTrade focuses on US equity/crypto research and AI-assisted strategy building with Alpaca, while Crucible covers 5 US BYOK brokers and 7 India BYOK brokers with non-custodial execution, Options & Futures support, Deflated Sharpe (DSR) overfit guards, and a Remote MCP Server.',
    rows: [
      {
        capability: 'Markets Supported',
        crucible: 'US (NYSE/NASDAQ) + India (NSE/BSE)',
        competitor: 'US equities & crypto',
      },
      {
        capability: 'Verified Brokers',
        crucible: '7 India BYOK (Zerodha, Dhan, Upstox, Fyers, Angel One, Kotak Neo, Shoonya) & 5 US BYOK (Alpaca, Tradier, Public, Schwab, IBKR)',
        competitor: 'Alpaca (live/paper)',
      },
      {
        capability: 'BYOK Execution & Custody',
        crucible: 'Non-custodial BYOK with encrypted server-side credential vault',
        competitor: 'Non-custodial Alpaca link + in-app paper trading',
      },
      {
        capability: 'Approval vs Auto-Trading',
        crucible: 'Human-in-the-loop 1-click approval (India) & explicit opt-in gated execution (US)',
        competitor: 'Automated rule-based live/paper deployment',
      },
      {
        capability: 'MCP / AI Agent Integration',
        crucible: 'Remote MCP Server (9 tools: snapshots, backtests, staged rebalances, kill switch) + zero-auth public research tools',
        competitor: 'In-app AI chat assistant (Aurora) & web workflows',
      },
      {
        capability: 'Overfit & Cost Modeling',
        crucible: 'Deflated Sharpe (DSR), PBO Overfit Shield, Python/Pine Script export',
        competitor: 'Historical backtesting, genetic optimization & fundamental screeners',
      },
      {
        capability: 'Pricing Model',
        crucible: 'Starter $0/₹0 forever; Pro $29/mo (₹999/mo); Advisor $199/mo (₹4,999/mo)',
        competitor: 'Freemium with paid monthly tiers',
      },
    ],
    whoShouldPickCrucible: [
      'You trade Indian markets (Zerodha, Dhan, Upstox, Fyers, Angel One, Kotak Neo, Shoonya) alongside US markets (Alpaca, Tradier, Public, Schwab, IBKR) and want unified portfolio & strategy tooling.',
      'You want an external Remote MCP Server so Claude, Cursor, or ChatGPT can query market snapshots, run backtests, and stage rebalances.',
      'You require strict human-in-the-loop approval flows, FINRA PDT guards, and Deflated Sharpe (DSR) overfit checks.',
    ],
    whoShouldPickCompetitor: [
      'You focus exclusively on US stocks and crypto and want NexusTrade’s built-in fundamental screener and genetic optimizer.',
      'You prefer an in-app AI chat research workflow without needing Indian broker integrations or external MCP clients.',
    ],
    faqs: [
      {
        q: 'How does Crucible’s AI workflow differ from NexusTrade?',
        a: 'Both let you build strategies in plain English. Crucible compiles prompts into an inspectable 7-node execution graph with Deflated Sharpe (DSR) validation and also exposes a Remote MCP Server so external AI clients like Claude and Cursor can call Crucible tools directly.',
      },
      {
        q: 'Does Crucible support Indian brokers unlike NexusTrade?',
        a: 'Yes. Crucible supports Zerodha Kite and Dhan (DhanHQ) in India in addition to Alpaca Markets in the US.',
      },
      {
        q: 'Can I test Crucible before connecting a broker?',
        a: 'Yes. Crucible’s Strategy Studio (/builder) and public MCP research tools let you compile and backtest strategies without linking a live brokerage account.',
      },
    ],
  },

  'crucible-vs-quantconnect': {
    slug: 'crucible-vs-quantconnect',
    competitorName: 'QuantConnect',
    competitorTagline: 'Institutional open-source LEAN algorithmic trading engine (C# / Python)',
    marketFocus: 'US & India',
    title: 'Crucible vs QuantConnect (2026): No-Code + MCP vs Full LEAN IDE',
    description:
      'Balanced comparison of Crucible vs QuantConnect: plain-English + Python compilation, Alpaca/Zerodha/Dhan BYOK execution, and Remote MCP vs QuantConnect’s full C#/Python LEAN environment.',
    headline: 'Crucible vs QuantConnect',
    tldrVerdict:
      'QuantConnect is a full-featured institutional IDE built on the open-source LEAN engine for C# and Python engineers across global asset classes, while Crucible is faster for plain-English strategy synthesis, portfolio rebalancing, DSR overfit checks, and MCP-driven workflows on Alpaca, Zerodha, and Dhan.',
    rows: [
      {
        capability: 'Markets Supported',
        crucible: 'US (NYSE/NASDAQ) + India (NSE/BSE) cash equities & ETFs',
        competitor: 'US & global equities, options, futures, forex, crypto (multi-asset)',
      },
      {
        capability: 'Verified Brokers',
        crucible: '7 India BYOK (Zerodha, Dhan, Upstox, Fyers, Angel One, Kotak Neo, Shoonya) & 5 US BYOK (Alpaca, Tradier, Public, Schwab, IBKR)',
        competitor: 'Interactive Brokers, Alpaca, Tradier, Charles Schwab, Zerodha (via LEAN), and more',
      },
      {
        capability: 'BYOK Execution & Custody',
        crucible: 'Non-custodial BYOK with zero coding required to connect',
        competitor: 'Non-custodial BYOK; requires configuring LEAN brokerage models in code',
      },
      {
        capability: 'Approval vs Auto-Trading',
        crucible: 'Human-in-the-loop 1-click approval (India) & gated BYOK execution (US)',
        competitor: 'Fully automated headless LEAN container execution',
      },
      {
        capability: 'MCP / AI Agent Integration',
        crucible: 'Native Remote MCP Server (9 tools) + plain-English to node-graph compiler',
        competitor: 'QuantConnect MCP / Mia AI coding assistant inside the IDE',
      },
      {
        capability: 'Pricing Model',
        crucible: 'Starter $0/₹0 forever; Pro $29/mo (₹999/mo); Advisor $199/mo (₹4,999/mo)',
        competitor: 'Free research tier; paid researcher/team/trading node subscriptions',
      },
    ],
    whoShouldPickCrucible: [
      'You want to go from a plain-English idea to a backtested, DSR-graded strategy and rebalance plan in minutes without writing LEAN boilerplate.',
      'You trade Indian equities/ETFs via Zerodha or Dhan or US equities via Alpaca with simple BYOK setup.',
      'You want human-in-the-loop approval and built-in Indian/US statutory fee modeling out of the box.',
    ],
    whoShouldPickCompetitor: [
      'You are a quant developer writing custom C# or Python algorithms that require tick-level multi-asset data (futures, options chains, forex).',
      'You need institutional cloud compute clusters, custom Alpha Streams, or self-hosted open-source LEAN containers.',
    ],
    faqs: [
      {
        q: 'Is Crucible replacing QuantConnect for institutional multi-asset quants?',
        a: 'No. QuantConnect’s LEAN engine is purpose-built for programmatic C#/Python research across global asset classes. Crucible targets faster plain-English synthesis, Options & Futures + cash-equity/ETF strategies, and non-custodial BYOK execution across 7 India brokers (Zerodha, Dhan, Upstox, Fyers, Angel One, Kotak Neo, Shoonya) and 5 US brokers (Alpaca, Tradier, Public, Schwab, IBKR).',
      },
      {
        q: 'Can I export Python code from Crucible?',
        a: 'Yes. Crucible’s Pro Trader tier supports exporting your compiled strategy to standalone Python and Pine Script.',
      },
    ],
  },

  'crucible-vs-tradingview': {
    slug: 'crucible-vs-tradingview',
    competitorName: 'TradingView',
    competitorTagline: 'Global charting platform, Pine Script & webhook alerts',
    marketFocus: 'US & India',
    title: 'Crucible vs TradingView (2026): Native Execution & Rebalancing vs Charting',
    description:
      'Compare Crucible vs TradingView: native non-custodial execution on Alpaca, Zerodha & Dhan, portfolio rebalancing, and DSR overfit checks vs TradingView’s charting and Pine Script alerts.',
    headline: 'Crucible vs TradingView',
    tldrVerdict:
      'TradingView is the industry standard for interactive charting, social scripts, and discretionary technical analysis, but it relies on third-party webhook bridges for most algo execution; Crucible provides native BYOK execution across 12 US & India brokers, portfolio rebalancing, and statistical overfit checks (DSR/PBO).',
    rows: [
      {
        capability: 'Markets Supported',
        crucible: 'US (NYSE/NASDAQ) + India (NSE/BSE)',
        competitor: 'Global stocks, futures, forex, crypto & indices (charting)',
      },
      {
        capability: 'Verified Brokers',
        crucible: '7 India BYOK (Zerodha, Dhan, Upstox, Fyers, Angel One, Kotak Neo, Shoonya) & 5 US BYOK (Alpaca, Tradier, Public, Schwab, IBKR)',
        competitor: 'Select broker DOM panels (varies by region) + third-party webhooks',
      },
      {
        capability: 'BYOK Execution & Custody',
        crucible: 'Native non-custodial BYOK API/OAuth routing with pre-trade risk guards',
        competitor: 'Webhook alerts typically require external middleware to place algo orders',
      },
      {
        capability: 'Approval vs Auto-Trading',
        crucible: 'Human-in-the-loop 1-click approval (India) & gated BYOK execution (US)',
        competitor: 'Manual DOM order entry or unvalidated webhook firing',
      },
      {
        capability: 'MCP / AI Agent Integration',
        crucible: 'Remote MCP Server (9 tools) + plain-English strategy compiler + Pine Script export',
        competitor: 'No native MCP server; manual Pine Script authoring',
      },
      {
        capability: 'Pricing Model',
        crucible: 'Starter $0/₹0 forever; Pro $29/mo (₹999/mo); Advisor $199/mo (₹4,999/mo)',
        competitor: 'Free basic charting; Essential/Plus/Premium tiers for alerts & bars',
      },
    ],
    whoShouldPickCrucible: [
      'You want native non-custodial execution on Zerodha, Dhan, or Alpaca without maintaining third-party TradingView webhook servers.',
      'You need multi-stock portfolio rebalancing, drift corridors, and Deflated Sharpe (DSR) overfit validation.',
      'You want to describe strategies in plain English and export Pine Script or Python.',
    ],
    whoShouldPickCompetitor: [
      'Your primary workflow is discretionary multi-timeframe charting, drawing tools, and custom Pine Script indicators.',
      'You want access to TradingView’s massive community script library and global market screener.',
    ],
    faqs: [
      {
        q: 'Can Crucible export strategies to TradingView Pine Script?',
        a: 'Yes. Crucible Pro includes Pine Script and Python source export so you can inspect your logic on TradingView charts as well.',
      },
      {
        q: 'Why not just use TradingView webhooks for Zerodha or Dhan?',
        a: 'Webhooks fire blind alerts without portfolio-level cash/position reconciliation, drift checks, or Deflated Sharpe overfit grading. Crucible handles pre-trade risk checks, statutory cost modeling, and human-in-the-loop approval natively.',
      },
    ],
  },

  'crucible-vs-tradetron': {
    slug: 'crucible-vs-tradetron',
    competitorName: 'Tradetron',
    competitorTagline: 'India-focused multi-broker algo marketplace & options builder',
    marketFocus: 'India',
    title: 'Crucible vs Tradetron (2026): White-Box Quant & US+India vs Options Marketplace',
    description:
      'Factual comparison of Crucible vs Tradetron: white-box Python/DAG transparency, 12 verified US & India BYOK brokers, DSR overfit shield, and MCP integration vs Tradetron’s Indian F&O marketplace.',
    headline: 'Crucible vs Tradetron',
    tldrVerdict:
      'Tradetron is a popular Indian algo marketplace focused on copyable templates, whereas Crucible focuses on transparent white-box Options & Futures, equity, and ETF strategies across 7 India BYOK brokers and 5 US BYOK brokers, with DSR overfit validation and Remote MCP.',
    rows: [
      {
        capability: 'Markets Supported',
        crucible: 'India (NSE/BSE) + US (NYSE/NASDAQ)',
        competitor: 'Primarily India (NSE/BSE/MCX) + select global',
      },
      {
        capability: 'Verified Brokers',
        crucible: 'Zerodha, Dhan, Upstox, Fyers, Angel One, Kotak Neo, Shoonya (India); Alpaca, Tradier, Public, Schwab, IBKR (US)',
        competitor: 'Broad list of Indian retail brokers',
      },
      {
        capability: 'BYOK Execution & Custody',
        crucible: 'Non-custodial BYOK with encrypted credential vault',
        competitor: 'Non-custodial API token links to Indian brokers',
      },
      {
        capability: 'Approval vs Auto-Trading',
        crucible: 'Human-in-the-loop 1-click approval (India) & gated BYOK (US)',
        competitor: 'Fully automated cloud condition evaluation & order firing',
      },
      {
        capability: 'Strategy Transparency & Overfit Checks',
        crucible: 'White-box 7-node DAG, Python export, Deflated Sharpe (DSR) & PBO Overfit Shield',
        competitor: 'Visual condition builder + black-box marketplace strategy subscriptions',
      },
      {
        capability: 'MCP / AI Agent Integration',
        crucible: 'Remote MCP Server (9 tools) + plain-English compiler',
        competitor: 'No public MCP server or AI agent protocol',
      },
      {
        capability: 'Pricing Model',
        crucible: 'Starter $0/₹0 forever; Pro ₹999/mo ($29/mo); Advisor ₹4,999/mo ($199/mo)',
        competitor: 'Free paper tier; paid monthly execution tiers + marketplace profit-sharing',
      },
    ],
    whoShouldPickCrucible: [
      'You want plain-English strategy synthesis, white-box Python export, and Deflated Sharpe (DSR) overfit protection.',
      'You invest or trade across both Indian (7 BYOK brokers) and US (5 BYOK brokers) equities, ETFs, options, and futures.',
      'You want human-in-the-loop 1-click rebalance approval and Remote MCP integration for AI assistants.',
    ],
    whoShouldPickCompetitor: [
      'Your primary focus is live automated multi-leg NSE/NFO options selling (straddles, iron condors) using Tradetron’s condition builder.',
      'You want to subscribe to third-party creator strategies in an Indian algo marketplace.',
    ],
    faqs: [
      {
        q: 'Which Indian brokers does Crucible currently support?',
        a: 'Crucible supports Zerodha Kite, Dhan (DhanHQ), Upstox Pro v2, Fyers, Angel One, Kotak Neo, and Finvasia Shoonya in India (with full multi-leg options routing on Zerodha, Dhan, and Upstox), plus Alpaca, Tradier, Public.com, Charles Schwab, and IBKR in the US for self-hosted autonomous algorithm execution.',
      },
      {
        q: 'Does Crucible charge profit-sharing on winning trades like marketplace strategies?',
        a: 'No. Crucible charges a flat SaaS subscription (with a free Starter tier) and 0% AUM or profit-sharing fees.',
      },
    ],
  },

  'crucible-vs-streak': {
    slug: 'crucible-vs-streak',
    competitorName: 'Streak',
    competitorTagline: 'No-code technical scanner & backtester integrated with Zerodha',
    marketFocus: 'India',
    title: 'Crucible vs Streak (2026): US+India Quant & MCP vs Zerodha Technical Scanner',
    description:
      'Objective comparison of Crucible vs Streak: Zerodha + Dhan + US Alpaca support, portfolio rebalancing, DSR overfit checks, and MCP server vs Streak’s technical indicator scanner.',
    headline: 'Crucible vs Streak',
    tldrVerdict:
      'Streak is a fast, no-code technical scanner and alert tool tightly integrated with Zerodha Kite, while Crucible adds multi-broker support (Zerodha, Dhan, and US Alpaca), systematic portfolio rebalancing, Deflated Sharpe (DSR) overfit validation, Python export, and a Remote MCP Server.',
    rows: [
      {
        capability: 'Markets Supported',
        crucible: 'India (NSE/BSE) + US (NYSE/NASDAQ)',
        competitor: 'India (NSE/BSE/MCX) via Zerodha',
      },
      {
        capability: 'Verified Brokers',
        crucible: 'Zerodha, Dhan, Upstox, Fyers, Angel One, Kotak Neo, Shoonya (India); Alpaca, Tradier, Public.com, Schwab, IBKR (US BYOK)',
        competitor: 'Zerodha Kite (primary ecosystem)',
      },
      {
        capability: 'BYOK Execution & Custody',
        crucible: 'Non-custodial BYOK self-hosted on your own cloud server',
        competitor: 'Non-custodial Zerodha login',
      },
      {
        capability: 'Approval vs Auto-Trading',
        crucible: 'Self-hosted autonomous algorithm worker (Equities, ETFs, Options & Futures) with paper-first safety',
        competitor: 'Actionable one-click order notifications on triggers',
      },
      {
        capability: 'Overfit & Portfolio Features',
        crucible: 'Deflated Sharpe (DSR), PBO Overfit Shield, multi-stock portfolio rebalancing & Python export',
        competitor: 'Indicator-based single/multi-stock scanners and backtests',
      },
      {
        capability: 'MCP / AI Agent Integration',
        crucible: 'Remote MCP Server (9 tools) + plain-English compiler',
        competitor: 'No MCP server; form-based technical condition builder',
      },
      {
        capability: 'Pricing Model',
        crucible: 'Starter ₹0/$0 forever; Pro ₹999/mo ($29/mo); Advisor ₹4,999/mo ($199/mo)',
        competitor: 'Paid plans / Zerodha ecosystem pricing',
      },
    ],
    whoShouldPickCrucible: [
      'You want to build strategies in plain English, export Python code, and validate against overfitting with Deflated Sharpe (DSR).',
      'You need Dhan or US Alpaca support alongside Zerodha Kite.',
      'You want systematic portfolio rebalancing (drift corridors, tax/fee-aware sizing) or AI agent access via MCP.',
    ],
    whoShouldPickCompetitor: [
      'You exclusively use Zerodha Kite and want quick no-code technical indicator scanners (e.g., RSI/Supertrend alerts) inside the Kite ecosystem.',
      'You do not need US market access, portfolio rebalancing, Python export, or MCP integration.',
    ],
    faqs: [
      {
        q: 'Can I use Zerodha Kite with Crucible just like Streak?',
        a: 'Yes. Crucible supports Zerodha Kite via BYOK credentials for self-hosted autonomous equities and multi-leg options execution, alongside Dhan, Upstox, Fyers, Angel One, Kotak Neo, and Shoonya in India plus Alpaca, Tradier, Public.com, Schwab, and IBKR in the US.',
      },
      {
        q: 'What does Crucible offer that Streak does not?',
        a: 'Crucible adds US market support (Alpaca, Tradier, Public.com), Dhan support, multi-asset portfolio rebalancing, Deflated Sharpe (DSR) overfit detection, Python/Pine Script export, and a Remote MCP Server for Claude and Cursor.',
      },
    ],
  },

  'crucible-vs-tactfolio': {
    slug: 'crucible-vs-tactfolio',
    competitorName: 'Tactfolio',
    competitorTagline: 'Visual daily ETF blocks & Alpaca MCP workflow',
    marketFocus: 'US & India',
    title: 'Crucible vs Tactfolio (2026): US + India BYOK, Intraday + Daily & Remote MCP',
    description:
      'Compare Crucible vs Tactfolio: 12 verified BYOK brokers (7 India + 5 US), Options & Futures + intraday + daily strategies, Deflated Sharpe (DSR) overfit checks, and CLI + Remote MCP.',
    headline: 'Crucible vs Tactfolio',
    tldrVerdict:
      'Tactfolio offers visual daily ETF blocks and MCP support strictly for Alpaca accounts, whereas Crucible extends deterministic strategy compilation and human-gated MCP execution across 5 US BYOK brokers (Alpaca, Tradier, Public, Schwab, IBKR) and 7 India BYOK brokers (Zerodha, Dhan, Upstox, Fyers, Angel One, Kotak Neo, Shoonya)—adding Options & Futures, intraday rules, Deflated Sharpe (DSR) overfit detection, and a full headless CLI.',
    rows: [
      {
        capability: 'Markets Supported',
        crucible: 'US (NYSE/NASDAQ) + India (NSE/BSE)',
        competitor: 'US equities & ETFs (Alpaca)',
      },
      {
        capability: 'Verified Brokers',
        crucible: '7 India BYOK (Zerodha, Dhan, Upstox, Fyers, Angel One, Kotak Neo, Shoonya) & 5 US BYOK (Alpaca, Tradier, Public, Schwab, IBKR)',
        competitor: 'Alpaca only',
      },
      {
        capability: 'BYOK Execution & Custody',
        crucible: '100% Non-custodial BYOK — capital stays in your own broker',
        competitor: 'Non-custodial Alpaca link',
      },
      {
        capability: 'Approval vs Auto-Trading',
        crucible: 'Human-in-the-loop 1-click approval (India) & gated BYOK execution (US)',
        competitor: 'Daily ETF block execution via Alpaca',
      },
      {
        capability: 'MCP / AI Agent Integration',
        crucible: 'Remote MCP Server (22 tools) + full headless CLI with --json',
        competitor: 'MCP support for Alpaca daily blocks',
      },
      {
        capability: 'Pricing Model',
        crucible: 'Starter $0/₹0 forever; Pro $29/mo (₹999/mo); Advisor $199/mo (₹4,999/mo)',
        competitor: 'Freemium / paid tiers',
      },
    ],
    whoShouldPickCrucible: [
      'You want to trade or rebalance across Alpaca, Tradier, Public.com (US) and Zerodha or Dhan (India).',
      'You need Deflated Sharpe (DSR) & PBO overfit validation, Python/Pine export, and a full CLI.',
    ],
    whoShouldPickCompetitor: [
      'You only use Alpaca for daily ETF block rotations and prefer Tactfolio’s visual block interface.',
    ],
    faqs: [
      {
        q: 'Does Crucible support Alpaca BYOK API keys and OAuth?',
        a: 'Yes. You can connect an Alpaca Paper or Live account using your personal API Key & Secret today, alongside Tradier and Public.com in the US and Zerodha and Dhan in India.',
      },
    ],
  },
};

export const COMPARE_SLUGS = Object.keys(COMPARE_PROFILES);
