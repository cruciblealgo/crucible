export interface GuideStep {
  title: string;
  detail: string;
  code?: string;
}

export interface GuideEntry {
  slug: string;
  category: string;
  readTime: string;
  title: string;
  description: string;
  intro: string;
  steps: GuideStep[];
  faqs: Array<{ q: string; a: string }>;
}

export const GUIDES: GuideEntry[] = [
  {
    slug: 'backtest-stocks-in-claude-mcp',
    category: 'CLAUDE + ZERO-AUTH MCP',
    readTime: '3 min read',
    title: 'How to Backtest US & Indian Stocks in Claude Desktop (Zero-Auth MCP)',
    description:
      'Connect Claude Desktop to Crucible MCP in 30 seconds with zero API keys to run deterministic equity and ETF backtests with real fees and slippage.',
    intro:
      'Large language models cannot compute historical equity curves or drawdowns accurately from memory. By connecting Claude Desktop to Crucible via Model Context Protocol (MCP), Claude delegates market lookups and historical simulations to a deterministic engine while keeping your brokerage credentials completely separate.',
    steps: [
      {
        title: '1. Add Crucible MCP to Claude Desktop',
        detail:
          'Open Claude Desktop → Settings → Developer → Edit Config (claude_desktop_config.json) and add the zero-auth Crucible MCP server:',
        code: `{
  "mcpServers": {
    "crucible": {
      "command": "npx",
      "args": ["-y", "crucible-quant-cli", "mcp"]
    }
  }
}`,
      },
      {
        title: '2. Restart Claude Desktop and Verify Tools',
        detail:
          'Restart Claude Desktop. Four tools appear automatically: get_market_snapshot and run_backtest work with zero authentication; get_portfolio_summary and preview_rebalance activate once you add CRUCIBLE_API_KEY.',
      },
      {
        title: '3. Ask Claude to Run a Deterministic Backtest',
        detail:
          'Prompt Claude: "Use Crucible run_backtest to test an EMA_CROSSOVER strategy on SPY over 5y in the US market and report CAGR, Sharpe, and max drawdown." Claude calls the Crucible backend and returns real computed metrics.',
      },
    ],
    faqs: [
      {
        q: 'Do I need an API key or OAuth login to backtest in Claude?',
        a: 'No. Public research tools (get_market_snapshot and run_backtest) work out-of-the-box with zero authentication (rate-limited at 30 requests/minute).',
      },
      {
        q: 'Can Claude place live broker orders directly through MCP?',
        a: 'No. Crucible MCP never executes live trades blindly. preview_rebalance only generates a staged preview with estimated deltas, fees, and a Crucible 2FA human-approval URL.',
      },
    ],
  },
  {
    slug: 'connect-cursor-to-tradier-alpaca-mcp',
    category: 'CURSOR + BROKERS',
    readTime: '4 min read',
    title: 'How to Connect Cursor to Tradier, Alpaca & Public.com Safely via MCP',
    description:
      'Use Cursor with Crucible MCP and BYOK broker connections so your coding agent can inspect balances and stage whole-share rebalance previews without holding raw broker keys.',
    intro:
      'Sharing raw Tradier or Alpaca secret keys inside local .env files or AI coding prompts creates unnecessary security risk. Crucible vaults your broker keys with KMS envelope encryption and exposes only read-only portfolio inspection and staged rebalance previews to Cursor over MCP.',
    steps: [
      {
        title: '1. Connect Your Broker Non-Custodially (BYOK)',
        detail:
          'Open cruciblealgo.com/brokers and connect Alpaca (API Key + Secret), Tradier (Personal Access Token), or Public.com (Secret Key). Your funds stay in your own brokerage account.',
      },
      {
        title: '2. Generate a Crucible MCP Connection Key',
        detail:
          'Visit cruciblealgo.com/mcp, create a Connection Key, and add Crucible to .cursor/mcp.json:',
        code: `{
  "mcpServers": {
    "crucible": {
      "command": "npx",
      "args": ["-y", "crucible-quant-cli", "mcp"],
      "env": {
        "CRUCIBLE_API_KEY": "your_connection_key_here"
      }
    }
  }
}`,
      },
      {
        title: '3. Stage a Rebalance Preview from Cursor',
        detail:
          'Ask Cursor to call preview_rebalance with target weights (e.g., {"SPY": 60, "QQQ": 40}). Crucible calculates whole-share BUY/SELL deltas and returns an approval URL for 2FA sign-off.',
      },
    ],
    faqs: [
      {
        q: 'Do I need to pay Tradier $500 for OAuth to test?',
        a: 'No. Crucible supports Tradier Personal Access Tokens (Sandbox and Live) directly via BYOK, alongside Alpaca and Public.com.',
      },
    ],
  },
  {
    slug: 'stop-llm-backtest-hallucinations',
    category: 'QUANT ACCURACY',
    readTime: '3 min read',
    title: 'How to Stop ChatGPT & Claude From Hallucinating Stock Backtest Returns',
    description:
      'Why raw LLM Python snippets introduce lookahead bias and fake Sharpe ratios—and how deterministic IR + Crucible CLI/MCP fixes it.',
    intro:
      'When you ask an LLM to "backtest a 20/50 EMA crossover on NVDA", it either invents plausible-looking performance numbers from memory or writes quick Python scripts that accidentally peek at same-bar close prices and omit commissions or slippage.',
    steps: [
      {
        title: '1. Never Let an LLM Invent Historical Metrics',
        detail:
          'Attach Crucible via Remote MCP (https://www.cruciblealgo.com/api/mcp/server) or CLI so the model must invoke a deterministic market data and execution engine.',
      },
      {
        title: '2. Run the Exact Same Setup From Your Terminal',
        detail:
          'Verify any strategy locally in seconds with --json output:',
        code: `npx -y crucible-quant-cli backtest NVDA --strategy EMA_CROSSOVER --period 5y --market US --json`,
      },
      {
        title: '3. Enforce 1-Bar Lag & Friction Inside Strategy Studio',
        detail:
          'For multi-rule strategies, open cruciblealgo.com/builder to compile rules into deterministic StrategyMasterSchema IR with 1-bar lag, statutory fees, and Deflated Sharpe (DSR) overfit warnings.',
      },
    ],
    faqs: [
      {
        q: 'Does Crucible execute arbitrary LLM-generated Python on user accounts?',
        a: 'No. Crucible compiles strategies into a strict deterministic Intermediate Representation (IR) DAG with explicit stop-loss and position constraints.',
      },
    ],
  },
  {
    slug: 'terminal-equity-backtesting-cli',
    category: 'CRUCIBLE CLI',
    readTime: '3 min read',
    title: 'How to Run US & India Equity Backtests From the Terminal (crucible-quant-cli)',
    description:
      'Use crucible-quant-cli with zero authentication to fetch live NYSE/NASDAQ & NSE quotes, run backtests with --json output, and stage portfolio rebalances.',
    intro:
      'crucible-quant-cli is a lightweight, open-source Node.js CLI and MCP bridge that talks to Crucible over HTTPS. It requires zero API keys for public market snapshots and backtesting, making it easy to pipe into scripts, CI checks, or AI coding agents.',
    steps: [
      {
        title: '1. Run a Zero-Auth Market Snapshot',
        detail: 'Check live US or Indian (NSE) prices directly in your terminal:',
        code: `npx -y crucible-quant-cli snapshot SPY --market US
npx -y crucible-quant-cli snapshot RELIANCE --market INDIA`,
      },
      {
        title: '2. Backtest Supported Archetypes with --json',
        detail:
          'Run EMA_CROSSOVER, SMA_CROSSOVER, RSI_MEAN_REVERSION, or MOMENTUM_BREAKOUT:',
        code: `npx -y crucible-quant-cli backtest SPY --strategy RSI_MEAN_REVERSION --period 2y --market US --json`,
      },
      {
        title: '3. Authenticate for Portfolio & Staged Rebalances',
        detail:
          'Save your Crucible Connection Key once to inspect holdings or stage rebalance previews:',
        code: `npx -y crucible-quant-cli login <your-connection-key>
npx -y crucible-quant-cli portfolio --market US --json
npx -y crucible-quant-cli rebalance '{"SPY": 60, "QQQ": 40}' --market US`,
      },
    ],
    faqs: [
      {
        q: 'What Node.js version is required for crucible-quant-cli?',
        a: 'Node.js 20 or higher (uses built-in fetch with zero third-party runtime dependencies).',
      },
    ],
  },
];

export function getGuideBySlug(slug: string): GuideEntry | undefined {
  return GUIDES.find((g) => g.slug === slug);
}
