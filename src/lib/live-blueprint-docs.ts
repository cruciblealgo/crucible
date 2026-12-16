import type { SeoStrategyData, StatutoryCostItem } from './seo-strategies';
import { STRATEGY_ZOO_CATALOG, getStrategyAssetClass } from './strategy-zoo';
import { REBALANCE_POLICY_CATALOG } from './rebalance-policy-catalog';
import { getTradingBlueprintPresentation } from './trading-blueprint-catalog';
import { getRebalanceBlueprintPresentation } from './rebalance-blueprint-catalog';

const US_COSTS: StatutoryCostItem[] = [
  {
    name: 'SEC Section 31 Fee',
    rateOrFee: '$0.0000278 per dollar sold',
    perTradeCost: '~$0.28 per $10k',
    authority: 'SEC',
    description: 'Regulatory fee on US equity/ETF sales.',
  },
  {
    name: 'FINRA TAF',
    rateOrFee: '$0.000166 per share',
    perTradeCost: '~$0.17 per 1,000 shares',
    authority: 'FINRA',
    description: 'Trading Activity Fee on equity sells.',
  },
  {
    name: 'Broker Commission',
    rateOrFee: '$0.00 (Alpaca / Public.com / Tradier Pro)',
    perTradeCost: '$0.00',
    authority: 'BYOK Broker',
    description: 'Non-custodial zero-commission US equity/ETF execution.',
  },
];

const INDIA_COSTS: StatutoryCostItem[] = [
  {
    name: 'STT (Securities Transaction Tax)',
    rateOrFee: '0.1% Delivery / 0.025% Intraday Sell',
    perTradeCost: 'Statutory',
    authority: 'Govt of India',
    description: 'Securities Transaction Tax applied to NSE/BSE equity trades.',
  },
  {
    name: 'Exchange + SEBI + Stamp + GST',
    rateOrFee: 'NSE/BSE + 18% GST on Brokerage',
    perTradeCost: 'Modeled per leg',
    authority: 'NSE / SEBI',
    description: 'Statutory exchange turnover, stamp duty, and GST.',
  },
];

function toSlug(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildLiveBlueprintDocs(existingSlugs: Set<string>): Record<string, SeoStrategyData> {
  const docs: Record<string, SeoStrategyData> = {};

  // 1. Every live Stock & ETF blueprint from STRATEGY_ZOO_CATALOG
  for (const s of STRATEGY_ZOO_CATALOG) {
    const ac = getStrategyAssetClass(s);
    if (ac !== 'stocks' && ac !== 'etfs') continue;

    const slug = `blueprint-${toSlug(s.strategy_id)}`;
    if (existingSlugs.has(slug) || docs[slug]) continue;

    const isUS = s.market === 'us_equities' || (s.market as string) === 'us_equity';
    const symbols: string[] = s.resolved_strategy?.market?.symbols?.length
      ? s.resolved_strategy.market.symbols
      : isUS
      ? ['SPY', 'QQQ']
      : ['NIFTYBEES', 'RELIANCE'];
    const tf = s.resolved_strategy?.timeframe?.candle_interval || (s.style === 'intraday' ? '5m' : '1d');
    const presentation =
      ac === 'etfs' ? getRebalanceBlueprintPresentation(s) : getTradingBlueprintPresentation(s);
    const summaryText =
      'summary' in presentation ? presentation.summary : presentation.plainEnglish;
    const titleText = 'title' in presentation ? presentation.title : s.name;

    docs[slug] = {
      slug,
      title: `${titleText} (${isUS ? 'US' : 'India'}) | Crucible Blueprint`,
      h1: `${titleText} — Deterministic ${isUS ? 'US Equity/ETF' : 'India NSE'} Blueprint`,
      metaDescription: `${summaryText} Compile to deterministic IR, backtest with real fees & slippage, or run via Crucible CLI & Zero-Auth MCP.`,
      market: isUS ? 'US_EQUITY' : 'INDIA_EQUITY',
      marketName: isUS ? 'US Equities & ETFs (NYSE / NASDAQ)' : 'National Stock Exchange of India (NSE Cash)',
      exchange: isUS ? 'NASDAQ / NYSE' : 'NSE',
      symbol: symbols.slice(0, 4).join(', '),
      timeframe: tf,
      archetype: ac === 'etfs' ? 'PORTFOLIO_REBALANCE' : `${s.style.toUpperCase()}_${s.mechanism.toUpperCase()}`,
      engineRole: ac === 'etfs' ? 'Crucible Portfolio Rebalance Engine' : 'Crucible Deterministic Equity Engine',
      brokerCompatibility: isUS
        ? ['Tradier (BYOK)', 'Alpaca (BYOK)', 'Public.com (BYOK)']
        : ['Zerodha Kite', 'Dhan', 'Upstox', 'Angel One', 'Kotak Neo', 'Fyers', 'Shoonya'],
      regulatoryTag: isUS
        ? 'Non-Custodial US BYOK • FINRA PDT Guard'
        : 'Non-Custodial India • Human-Approved Basket',
      thesis: s.empirical_edge || summaryText,
      promptToFork: `Run the ${s.name} blueprint on ${symbols.slice(0, 3).join(', ')} (${tf}) with deterministic risk controls.`,
      dsl: `BLUEPRINT ${s.strategy_id}
MARKET ${isUS ? 'US_EQUITY' : 'INDIA_CASH'}
INSTRUMENTS ${symbols.join(', ')}
TIMEFRAME ${tf}
STYLE ${s.style.toUpperCase()}
MECHANISM ${s.mechanism}
RISK_GUARD 1_BAR_LAG + SLIPPAGE_MODELING`,
      ast: s.resolved_strategy || {
        schema_version: isUS ? '3.1.0-US' : '3.1.0-IN',
        strategy_id: s.strategy_id,
        universe: { exchange: isUS ? 'NASDAQ' : 'NSE', underlying_symbols: symbols },
        timeframe: tf,
      },
      statutoryCosts: isUS ? US_COSTS : INDIA_COSTS,
      keyRules: {
        entry: [summaryText],
        exit: [`Enforces explicit stop-loss, target, or rebalance drift bands on ${tf} bars.`],
        risk: ['1-bar lag enforced (no lookahead bias)', 'Deterministic IR compilation (no arbitrary LLM code execution)'],
      },
    };
  }

  // 2. Every live Rebalance Policy from REBALANCE_POLICY_CATALOG (US & India variants)
  for (const policy of REBALANCE_POLICY_CATALOG) {
    for (const region of ['us', 'india'] as const) {
      const slug = `rule-${toSlug(policy.id)}-${region}`;
      if (existingSlugs.has(slug) || docs[slug]) continue;
      const isUS = region === 'us';
      const ex = policy.examples[0];
      const symbols = isUS ? ['SPY', 'QQQ', 'TLT', 'GLD'] : ex.assets.map((a) => a.sym);

      docs[slug] = {
        slug,
        title: `${policy.title} (${isUS ? 'US ETFs' : 'India ETFs'}) | Crucible Rebalance Rule`,
        h1: `${policy.title} — ${isUS ? 'US Portfolio Rebalance Rule' : 'India Portfolio Rebalance Rule'}`,
        metaDescription: `${policy.plainEnglish} Backtest with real fees and route human-approved rebalances to ${isUS ? 'Tradier, Alpaca & Public.com' : 'Zerodha & Dhan'}.`,
        market: isUS ? 'US_EQUITY' : 'INDIA_EQUITY',
        marketName: isUS ? 'US ETFs (NYSE / NASDAQ)' : 'Indian Demat ETFs (NSE)',
        exchange: isUS ? 'NYSE / NASDAQ' : 'NSE',
        symbol: symbols.join(', '),
        timeframe: '1D',
        archetype: `REBALANCE_${policy.id}`,
        engineRole: 'Crucible Portfolio Rebalance Engine',
        brokerCompatibility: isUS
          ? ['Tradier (BYOK)', 'Alpaca (BYOK)', 'Public.com (BYOK)']
          : ['Zerodha Kite', 'Dhan', 'Upstox'],
        regulatoryTag: isUS ? 'Non-Custodial US Rebalancing' : 'SEBI Non-Custodial Human-Approved Basket',
        thesis: `${policy.plainEnglish} Best for: ${policy.bestFor}`,
        promptToFork: `Rebalance ${symbols.join(', ')} using ${policy.title} (${ex.cadence.toLowerCase()}, ${ex.driftPct}% drift threshold).`,
        dsl: `REBALANCE_RULE ${policy.id}
MARKET ${isUS ? 'US_ETF' : 'INDIA_DEMAT_ETF'}
CADENCE ${ex.cadence}
DRIFT_THRESHOLD ${ex.driftPct}%
TREND_SHIELD ${ex.trendShield}
LOGIC ${policy.tradeLogic}`,
        ast: {
          schema_version: isUS ? '3.1.0-US' : '3.1.0-IN',
          rule_id: policy.id,
          cadence: ex.cadence,
          drift_pct: ex.driftPct,
          instruments: symbols,
        },
        statutoryCosts: isUS ? US_COSTS : INDIA_COSTS,
        keyRules: {
          entry: [policy.tradeLogic],
          exit: [policy.execution],
          risk: [`Drift tolerance: ${ex.driftPct}%`, `Cadence: ${ex.cadence}`],
        },
      };
    }
  }

  // 3. Top Stock & ETF CLI Backtest Docs (US & India)
  const tickerDocs: Array<{ sym: string; name: string; market: 'US' | 'INDIA' }> = [
    { sym: 'SPY', name: 'SPDR S&P 500 ETF', market: 'US' },
    { sym: 'QQQ', name: 'Invesco QQQ Nasdaq-100 ETF', market: 'US' },
    { sym: 'NVDA', name: 'NVIDIA Corp', market: 'US' },
    { sym: 'AAPL', name: 'Apple Inc', market: 'US' },
    { sym: 'TSLA', name: 'Tesla Inc', market: 'US' },
    { sym: 'MSFT', name: 'Microsoft Corp', market: 'US' },
    { sym: 'IWM', name: 'iShares Russell 2000 ETF', market: 'US' },
    { sym: 'TLT', name: 'iShares 20+ Year Treasury Bond ETF', market: 'US' },
    { sym: 'NIFTYBEES', name: 'Nippon India Nifty 50 ETF', market: 'INDIA' },
    { sym: 'RELIANCE', name: 'Reliance Industries Ltd', market: 'INDIA' },
    { sym: 'HDFCBANK', name: 'HDFC Bank Ltd', market: 'INDIA' },
    { sym: 'TCS', name: 'Tata Consultancy Services', market: 'INDIA' },
  ];

  for (const t of tickerDocs) {
    const isUS = t.market === 'US';
    const slug = `cli-backtest-${t.sym.toLowerCase()}-${t.market.toLowerCase()}`;
    if (existingSlugs.has(slug) || docs[slug]) continue;

    docs[slug] = {
      slug,
      title: `Backtest ${t.sym} (${t.name}) via CLI, MCP & Studio | Crucible`,
      h1: `Deterministic ${t.sym} (${t.name}) Backtesting via Crucible CLI & Zero-Auth MCP`,
      metaDescription: `Run deterministic historical backtests on ${t.sym} (${t.name}) with EMA Crossover, SMA Crossover, RSI Mean Reversion, and Momentum Breakout using npx crucible-quant-cli or Claude MCP.`,
      market: isUS ? 'US_EQUITY' : 'INDIA_EQUITY',
      marketName: isUS ? 'US Equities & ETFs (NYSE / NASDAQ)' : 'National Stock Exchange of India (NSE)',
      exchange: isUS ? 'NYSE / NASDAQ' : 'NSE',
      symbol: t.sym,
      timeframe: '1D',
      archetype: 'EMA_CROSSOVER / RSI_MEAN_REVERSION',
      engineRole: 'Crucible CLI & Zero-Auth MCP Engine',
      brokerCompatibility: isUS
        ? ['Tradier (BYOK)', 'Alpaca (BYOK)', 'Public.com (BYOK)']
        : ['Zerodha Kite', 'Dhan', 'Upstox', 'Angel One'],
      regulatoryTag: 'Zero-Auth Research CLI & MCP',
      thesis: `Test systematic strategies on ${t.sym} (${t.name}) without LLM hallucinations or lookahead bias. Run zero-auth backtests directly from your terminal (npx -y crucible-quant-cli backtest ${t.sym} --market ${t.market}) or inside Claude Desktop and Cursor via MCP.`,
      promptToFork: `Backtest ${t.sym} with a 20/50 EMA crossover, 3% stop loss, and 7% take profit.`,
      dsl: `# Terminal CLI (Zero Auth)
npx -y crucible-quant-cli backtest ${t.sym} --strategy EMA_CROSSOVER --period 5y --market ${t.market} --json
npx -y crucible-quant-cli snapshot ${t.sym} --market ${t.market}`,
      ast: {
        schema_version: isUS ? '3.1.0-US' : '3.1.0-IN',
        symbol: t.sym,
        market: t.market,
        supported_archetypes: ['EMA_CROSSOVER', 'SMA_CROSSOVER', 'RSI_MEAN_REVERSION', 'MOMENTUM_BREAKOUT'],
      },
      statutoryCosts: isUS ? US_COSTS : INDIA_COSTS,
      keyRules: {
        entry: [`Supports EMA_CROSSOVER, SMA_CROSSOVER, RSI_MEAN_REVERSION, and MOMENTUM_BREAKOUT on ${t.sym}.`],
        exit: ['Configurable stop_loss_pct and take_profit_pct risk controls.'],
        risk: ['Zero-auth public CLI & MCP access (30 req/min)', 'Human-in-the-loop 2FA required for broker execution'],
      },
    };
  }

  return docs;
}
