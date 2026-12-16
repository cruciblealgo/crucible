import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/backendProxy';

export const dynamic = 'force-dynamic';

const FALLBACK_SCENARIOS: Record<string, any[]> = {
  US_EQUITY: [
    {
      event_id: 'US_COVID_HALTS_2020',
      event_name: 'March 2020 US Market 4x Level-1 Circuit Breakers',
      asset_class: 'US Equities (NYSE/NASDAQ)',
      date_range: '2020-03-09 to 2020-03-18',
      benchmark_symbol: 'SPY / QQQ',
      market_benchmark_drop_pct: -33.92,
      volatility_vix: 82.69,
      volatility_surge_pct: 350.0,
      slippage_multiplier: 7.5,
      circuit_breaker_triggered: true,
      failure_mechanism: 'NYSE triggered four 15-minute Level 1 circuit breaker halts. Intraday bid-ask spreads widened 10x with severe queue latency across US brokers.',
      institutional_mitigation: 'Alpaca/IBKR algorithmic circuit pause: auto-suspend limit orders during exchange LULD halts and circuit breaker status.',
    },
    {
      event_id: 'US_FLASH_CRASH_2010',
      event_name: 'May 6, 2010 Dow 1,000-Point Flash Crash',
      asset_class: 'US Equities & Index ETFs',
      date_range: '2010-05-06 14:42 to 15:07 EST',
      benchmark_symbol: 'SPY / E-mini S&P',
      market_benchmark_drop_pct: -9.16,
      volatility_vix: 45.8,
      volatility_surge_pct: 31.7,
      slippage_multiplier: 12.0,
      circuit_breaker_triggered: true,
      failure_mechanism: 'Single algorithmic sell cascade of 75,000 E-mini contracts evaporated high-frequency market-maker bids across NYSE/NASDAQ bluechips.',
      institutional_mitigation: 'Implement SEC Limit-Up/Limit-Down (LULD) price bands and algorithmic liquidity withdrawal detection to halt trade execution.',
    },
    {
      event_id: 'VOLMAGEDDON_2018',
      event_name: 'Feb 5, 2018 Volmageddon XIV Inverse VIX Collapse',
      asset_class: 'US Volatility & Equities',
      date_range: '2018-02-05',
      benchmark_symbol: 'SPY / VIX',
      market_benchmark_drop_pct: -4.10,
      volatility_vix: 50.3,
      volatility_surge_pct: 115.6,
      slippage_multiplier: 6.5,
      circuit_breaker_triggered: false,
      failure_mechanism: 'VIX doubled in one afternoon; inverse volatility ETNs rebalanced at the 16:00 EST cash close, causing a catastrophic short-gamma squeeze.',
      institutional_mitigation: 'Strictly avoid unhedged short-volatility ETNs; utilize fixed-strike CBOE VIX call spreads for volatility suppression strategies.',
    },
    {
      event_id: 'TECH_VALUATION_RESET_2022',
      event_name: '2022 Fed Quantitative Tightening Tech Bear Market',
      asset_class: 'US Megacap Tech',
      date_range: '2022-01-03 to 2022-10-14',
      benchmark_symbol: 'QQQ / NVDA',
      market_benchmark_drop_pct: -33.10,
      volatility_vix: 34.88,
      volatility_surge_pct: 85.0,
      slippage_multiplier: 3.2,
      circuit_breaker_triggered: false,
      failure_mechanism: 'Aggressive 75 bps Fed rate hikes compressed tech multiples. Trend-following momentum algos suffered prolonged whipsaws with elevated cross-asset correlation.',
      institutional_mitigation: 'Cross-market regime switching: deploy cash/treasury allocations (TLT/BIL) when 10Y US Treasury yield velocity exceeds 2.0 standard deviations.',
    },
  ],
  OPTIONS_SELLING: [
    {
      event_id: 'ELECTION_DAY_2024',
      event_name: 'June 4, 2024 Lok Sabha Election Flash Crash',
      asset_class: 'Options Selling',
      date_range: '2024-06-03 to 2024-06-05',
      benchmark_symbol: 'NIFTY / BANKNIFTY',
      market_benchmark_drop_pct: -5.93,
      volatility_vix: 31.71,
      volatility_surge_pct: 39.0,
      slippage_multiplier: 4.8,
      circuit_breaker_triggered: false,
      failure_mechanism: 'OTM Call & Put option premiums exploded simultaneously (5x–15x). Short strangles & straddles experienced devastating two-sided delta and vega explosion before stop-loss limit orders could be matched in the exchange queue.',
      institutional_mitigation: 'Enforce defined-risk Iron Condor long wings (10-15 delta hedges) + hard VIX kill-switch above 26 to auto-freeze naked option writing.',
    },
    {
      event_id: 'COVID_CIRCUIT_2020',
      event_name: 'March 23, 2020 COVID Lower Circuit Breaker Halt',
      asset_class: 'Options Selling',
      date_range: '2020-03-20 to 2020-03-25',
      benchmark_symbol: 'NIFTY 50',
      market_benchmark_drop_pct: -12.98,
      volatility_vix: 86.63,
      volatility_surge_pct: 240.0,
      slippage_multiplier: 9.5,
      circuit_breaker_triggered: true,
      failure_mechanism: 'Exchange-wide trading halt on 10% lower circuit open. Deep ITM/OTM bid-ask spreads expanded to 200+ points; broker RMS auto-squared off naked short positions at peak implied volatility causing 100%+ margin deficit.',
      institutional_mitigation: 'Mandatory overnight gap hedges and cross-broker gross margin allocation capped at 30% of total collateral.',
    },
    {
      event_id: 'BUDGET_RALLY_2021',
      event_name: 'February 1, 2021 Post-Budget BankNifty Vertical Rally',
      asset_class: 'Options Selling',
      date_range: '2021-02-01 to 2021-02-03',
      benchmark_symbol: 'BANKNIFTY',
      market_benchmark_drop_pct: 8.30,
      volatility_vix: 23.3,
      volatility_surge_pct: 12.0,
      slippage_multiplier: 3.5,
      circuit_breaker_triggered: false,
      failure_mechanism: 'Uninterrupted 2,500-point vertical rally without a single 15-minute pullback. Short call legs sustained continuous gamma expansion with automated trailing stops triggered at massive slippage.',
      institutional_mitigation: 'Asymmetric delta hedging: enforce max short call delta threshold of 0.35 and trigger algorithmic futures hedge when delta exceeds 0.50.',
    },
    {
      event_id: 'RBI_FLASH_HIKE_2022',
      event_name: 'May 4, 2022 RBI Unscheduled 40 bps Midday Rate Hike',
      asset_class: 'Options Selling',
      date_range: '2022-05-04 14:00 to 15:30 IST',
      benchmark_symbol: 'NIFTY 50',
      market_benchmark_drop_pct: -2.30,
      volatility_vix: 22.8,
      volatility_surge_pct: 8.5,
      slippage_multiplier: 4.2,
      circuit_breaker_triggered: false,
      failure_mechanism: 'Surprise monetary policy announcement during market hours. High-frequency algo selling jammed broker gateways; stop-loss limit orders were jumped by 40-70 points due to lack of buyer depth.',
      institutional_mitigation: 'Dual-layer execution: pair exchange stop-limits with synthetic price-tick market order triggers generated by backend server.',
    },
  ],
  OPTIONS_BUYING: [
    {
      event_id: 'POST_EVENT_IV_CRUSH_2024',
      event_name: 'June 5, 2024 Post-Election Implied Volatility Implosion',
      asset_class: 'Options Buying',
      date_range: '2024-06-04 to 2024-06-06',
      benchmark_symbol: 'NIFTY 50',
      market_benchmark_drop_pct: 3.38,
      volatility_vix: 16.80,
      volatility_surge_pct: -47.0,
      slippage_multiplier: 2.1,
      circuit_breaker_triggered: false,
      failure_mechanism: 'Massive post-event volatility crush. Even traders who held winning directional calls lost 50%–70% of premium value as option extrinsic value evaporated overnight.',
      institutional_mitigation: 'Never hold unhedged long premium options across binary macro events; transition long calls into vertical bull call spreads before the event.',
    },
    {
      event_id: 'LOW_VOL_THETA_GRIND_2023',
      event_name: 'Dec 2023 - Jan 2024 Historic Low-Vol Theta Bleed',
      asset_class: 'Options Buying',
      date_range: '2023-12-01 to 2024-01-15',
      benchmark_symbol: 'NIFTY 50',
      market_benchmark_drop_pct: 1.20,
      volatility_vix: 9.80,
      volatility_surge_pct: -25.0,
      slippage_multiplier: 1.2,
      circuit_breaker_triggered: false,
      failure_mechanism: 'Extended low-volatility consolidation. Options buying momentum breakouts failed repeatedly; premium decayed day-over-day resulting in 30 consecutive losing trades.',
      institutional_mitigation: 'Incorporate an ATR / India VIX regime gate: disable options buying algorithms when India VIX drops below 11.5.',
    },
    {
      event_id: 'EXPIRY_DOUBLE_WHIPSAW',
      event_name: 'Expiry Day Double-Whipsaw Rangebound Trap',
      asset_class: 'Options Buying',
      date_range: 'Single Session Rangebound Expiry',
      benchmark_symbol: 'NIFTY 50',
      market_benchmark_drop_pct: -0.05,
      volatility_vix: 13.20,
      volatility_surge_pct: -5.0,
      slippage_multiplier: 2.8,
      circuit_breaker_triggered: false,
      failure_mechanism: 'Intraday fakeout breakout at 10:15 AM triggered long CE, instantly reversed to hit stop loss, then broke lower at 13:30 triggering long PE, reversed again to close flat. 100% premium capital destroyed on both legs.',
      institutional_mitigation: 'Max 1 breakout trade attempt per session per direction with strict time-decay cooldown.',
    },
  ],
  EQUITY: [
    {
      event_id: 'COVID_FREEZE_2020',
      event_name: 'Feb-March 2020 COVID Liquidity Freeze',
      asset_class: 'Equity',
      date_range: '2020-02-19 to 2020-03-24',
      benchmark_symbol: 'NIFTY 50 / MIDCAP',
      market_benchmark_drop_pct: -38.44,
      volatility_vix: 86.63,
      volatility_surge_pct: 520.0,
      slippage_multiplier: 6.2,
      circuit_breaker_triggered: true,
      failure_mechanism: 'Consecutive morning gap-downs opened below stop-loss trigger levels. Exit market orders executed 5–8% below intended stop price due to thin bid depth.',
      institutional_mitigation: 'Trend-following 200 EMA cash allocation filter: move 100% of equity capital to liquid overnight debt funds when Nifty breaks below 200 SMA.',
    },
    {
      event_id: 'SUBPRIME_CRASH_2008',
      event_name: 'January 21-22, 2008 Dalal Street Black Monday',
      asset_class: 'Equity',
      date_range: '2008-01-15 to 2008-01-23',
      benchmark_symbol: 'SENSEX / NIFTY',
      market_benchmark_drop_pct: -20.25,
      volatility_vix: 48.0,
      volatility_surge_pct: 180.0,
      slippage_multiplier: 8.0,
      circuit_breaker_triggered: true,
      failure_mechanism: 'Trading halted twice in 2 days. Broker margin liquidation cascades wiped out leveraged equity portfolios with millions of locked sell orders.',
      institutional_mitigation: 'Zero leverage on cash equity holdings and hard stop on total gross portfolio exposure.',
    },
    {
      event_id: 'ADANI_HINDENBURG_2023',
      event_name: 'Jan 24 - Feb 2, 2023 Adani Liquidity Vacuum',
      asset_class: 'Equity',
      date_range: '2023-01-24 to 2023-02-03',
      benchmark_symbol: 'MOMENTUM HIGH-BETA',
      market_benchmark_drop_pct: -55.00,
      volatility_vix: 18.2,
      volatility_surge_pct: 35.0,
      slippage_multiplier: 10.0,
      circuit_breaker_triggered: true,
      failure_mechanism: 'Single-stock consecutive lower circuit freezes (10% to 20% down per day) with zero buyers in the market depth. Momentum breakout stops could not execute for 5 sessions.',
      institutional_mitigation: 'Strict single-stock concentration cap (maximum 5% capital per equity symbol) + liquidity volume filter requiring minimum ₹50 Cr daily turnover.',
    },
    {
      event_id: 'ILFS_CREDIT_CRISIS_2018',
      event_name: 'Sept 2018 IL&FS Flash Collapse (Mean-Reversion Trap)',
      asset_class: 'Equity',
      date_range: '2018-09-18 to 2018-09-28',
      benchmark_symbol: 'FINANCIAL SERVICES',
      market_benchmark_drop_pct: -14.50,
      volatility_vix: 19.5,
      volatility_surge_pct: 42.0,
      slippage_multiplier: 5.4,
      circuit_breaker_triggered: false,
      failure_mechanism: 'Classic falling knife disaster: mean-reversion and RSI oversold buy signals fired repeatedly on structural credit failures, compounding drawdowns.',
      institutional_mitigation: 'Disable mean-reversion entries when prices are below 200 DMA and incorporate credit spread stress indicators.',
    },
  ],
  COMMODITY: [
    {
      event_id: 'CRUDE_NEGATIVE_OIL_2020',
      event_name: 'April 20, 2020 WTI / MCX Negative Oil Apocalypse',
      asset_class: 'MCX Commodities',
      date_range: '2020-04-18 to 2020-04-22',
      benchmark_symbol: 'MCX CRUDE OIL',
      market_benchmark_drop_pct: -306.00,
      volatility_vix: 325.1,
      volatility_surge_pct: 980.0,
      slippage_multiplier: 15.0,
      circuit_breaker_triggered: true,
      failure_mechanism: 'Physical storage exhaustion caused unprecedented negative pricing (-$37.63 / -₹2,884/bbl). Indian broker terminals and MCX risk software could not handle negative numbers, causing 100%+ balance wiping.',
      institutional_mitigation: 'Never trade front-month commodity futures into the final delivery expiration week; enforce automated rollover 5 days prior to expiry.',
    },
    {
      event_id: 'RUSSIA_UKRAINE_WAR_2022',
      event_name: 'March 2022 Russia-Ukraine War Energy Spike',
      asset_class: 'MCX Commodities',
      date_range: '2022-02-24 to 2022-03-08',
      benchmark_symbol: 'BRENT / MCX CRUDE',
      market_benchmark_drop_pct: 54.00,
      volatility_vix: 85.0,
      volatility_surge_pct: 140.0,
      slippage_multiplier: 6.0,
      circuit_breaker_triggered: true,
      failure_mechanism: 'Consecutive upper circuits on MCX Crude futures. Short trend-following and mean-reversion positions were locked without ability to square off or post required margin.',
      institutional_mitigation: 'Long volatility hedging during geopolitical conflicts; never hold unhedged short commodity futures.',
    },
    {
      event_id: 'SILVER_SUNDAY_MARGIN_2011',
      event_name: 'May 2011 Silver Sunday CME Margin Shock',
      asset_class: 'MCX Commodities',
      date_range: '2011-04-29 to 2011-05-06',
      benchmark_symbol: 'MCX SILVER',
      market_benchmark_drop_pct: -35.00,
      volatility_vix: 65.0,
      volatility_surge_pct: 90.0,
      slippage_multiplier: 7.2,
      circuit_breaker_triggered: false,
      failure_mechanism: 'Exchanges raised speculative margin requirements by 84% over 7 days, forcing automated mass liquidations of leveraged long positions.',
      institutional_mitigation: 'Maintain 200% surplus collateral over exchange initial margin requirements on all MCX commodity contracts.',
    },
    {
      event_id: 'NATGAS_POLAR_VORTEX_2021',
      event_name: 'Feb 2021 Texas Polar Vortex Natural Gas Gap',
      asset_class: 'MCX Commodities',
      date_range: '2021-02-12 to 2021-02-18',
      benchmark_symbol: 'MCX NATURAL GAS',
      market_benchmark_drop_pct: 65.00,
      volatility_vix: 120.0,
      volatility_surge_pct: 210.0,
      slippage_multiplier: 8.5,
      circuit_breaker_triggered: true,
      failure_mechanism: 'Production freeze caused massive overnight weekend gap exceeding exchange daily price limit collars. Stop losses opened 25% beyond stop price.',
      institutional_mitigation: 'Strict weekend flat rule: zero overnight exposure on highly weather-sensitive Natural Gas contracts.',
    },
  ],
  CRYPTO: [
    {
      event_id: 'CRYPTO_BLACK_WEDNESDAY_2021',
      event_name: 'May 19, 2021 $1 Trillion De-leveraging Cascade',
      asset_class: 'Crypto Perpetual Futures',
      date_range: '2021-05-18 to 2021-05-20',
      benchmark_symbol: 'BTC / ETH PERP',
      market_benchmark_drop_pct: -31.50,
      volatility_vix: 148.0,
      volatility_surge_pct: 180.0,
      slippage_multiplier: 8.0,
      circuit_breaker_triggered: false,
      failure_mechanism: '$8.6 Billion in perpetual futures auto-liquidated. Binance, Coinbase, and Kraken APIs returned 429 rate limit errors and WebSocket timeouts; bots were locked out from executing stop-loss orders.',
      institutional_mitigation: 'Isolated margin mode only; never use cross-margin on perpetual contracts, and cap leverage at 3x maximum.',
    },
    {
      event_id: 'LUNA_UST_DEATH_SPIRAL_2022',
      event_name: 'May 2022 Terra/LUNA Algorithmic Death Spiral',
      asset_class: 'Crypto Spot & Perps',
      date_range: '2022-05-08 to 2022-05-13',
      benchmark_symbol: 'LUNA / UST',
      market_benchmark_drop_pct: -99.99,
      volatility_vix: 250.0,
      volatility_surge_pct: 999.0,
      slippage_multiplier: 25.0,
      circuit_breaker_triggered: false,
      failure_mechanism: 'Hyperinflationary token minting loop. Delta-neutral arbitrage bots attempting to buy UST and short LUNA were completely drained as the peg collapsed.',
      institutional_mitigation: 'Strict asset whitelist: trade only top-tier collateral assets (BTC, ETH) with proven liquidity reserves.',
    },
    {
      event_id: 'FTX_INSOLVENCY_CRASH_2022',
      event_name: 'Nov 2022 FTX Exchange Collapse & Liquidity Freeze',
      asset_class: 'Crypto Perps',
      date_range: '2022-11-06 to 2022-11-12',
      benchmark_symbol: 'SOL / BTC PERP',
      market_benchmark_drop_pct: -25.50,
      volatility_vix: 115.0,
      volatility_surge_pct: 110.0,
      slippage_multiplier: 9.0,
      circuit_breaker_triggered: false,
      failure_mechanism: 'Counterparty exchange insolvency. Orders could not be canceled, withdrawals were frozen, and negative funding rates drained active short accounts.',
      institutional_mitigation: 'Decentralized non-custodial API execution with auto-sweep of excess profits to cold storage.',
    },
    {
      event_id: 'BLACK_THURSDAY_2020',
      event_name: 'March 12, 2020 Crypto Black Thursday Flash Crash',
      asset_class: 'Crypto Spot & Leverage',
      date_range: '2020-03-11 to 2020-03-13',
      benchmark_symbol: 'BTC / ETH SPOT',
      market_benchmark_drop_pct: -50.20,
      volatility_vix: 180.0,
      volatility_surge_pct: 310.0,
      slippage_multiplier: 10.0,
      circuit_breaker_triggered: false,
      failure_mechanism: 'Ethereum network gas prices spiked above 600 gwei; collateral top-up transactions remained pending in the mempool for hours while liquidation bots bought MakerDAO vaults for $0 bids.',
      institutional_mitigation: 'High-priority EIP-1559 gas tipping bots and dynamic liquidation buffers.',
    },
  ],
};

export async function GET(req: NextRequest) {
  try {
    const resp = await fetchBackend('/api/v1/analytics/stress-test/scenarios');
    if (resp.ok) {
      const data = await resp.json();
      return NextResponse.json(data);
    }
  } catch (err: any) {
    console.warn('[Stress Test Scenarios Proxy Error]:', err?.message);
  }

  return NextResponse.json({
    success: true,
    categories: Object.keys(FALLBACK_SCENARIOS),
    scenarios: FALLBACK_SCENARIOS,
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {
    const resp = await fetchBackend('/api/v1/analytics/stress-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (resp.ok) {
      const data = await resp.json();
      return NextResponse.json(data);
    }
  } catch (err: any) {
    console.warn('[Stress Test Run Proxy Error]:', err?.message);
  }

  // Fallback calculation in Node
  const category = (body.strategy_type || 'OPTIONS_SELLING').toUpperCase();
  const list = FALLBACK_SCENARIOS[category] || FALLBACK_SCENARIOS.OPTIONS_SELLING;
  const eventId = body.historical_event;
  const scenario = list.find((s) => s.event_id === eventId) || list[0];

  const baseCapital = Number(body.base_capital || 1000000);
  const stopLoss = Number(body.stop_loss_pct || 2.0);
  const isHedged = Boolean(body.is_hedged);

  const baseMultiplier = 3.5;
  const multiplier = isHedged ? baseMultiplier * 0.45 : baseMultiplier;
  const slippage = scenario.slippage_multiplier || 4.0;
  let effectiveDD = Math.min(99.5, Number((stopLoss * multiplier * (1 + slippage * 0.12)).toFixed(2)));

  if (scenario.event_id.includes('NEGATIVE') || scenario.event_id.includes('LUNA')) {
    effectiveDD = isHedged ? 42.0 : 95.0;
  }

  const simulatedPnl = -Math.round(baseCapital * (effectiveDD / 100));
  const survivalStatus =
    effectiveDD >= 75
      ? 'TOTAL_RUIN_MARGIN_CALL'
      : scenario.circuit_breaker_triggered && effectiveDD >= 40
      ? 'CIRCUIT_LOCKED'
      : effectiveDD >= 25
      ? 'SURVIVED_WITH_HAIRCUT'
      : 'ALPHA_RESILIENT';

  const recoveryDays = Math.min(365, Math.max(12, Math.round(effectiveDD * 3.2)));

  const trajectory = [];
  for (let i = 0; i < 15; i++) {
    const ratio = i <= 6 ? i / 6 : 1 - ((i - 6) / 9) * 0.35;
    const val = baseCapital - Math.abs(simulatedPnl) * (i <= 6 ? ratio ** 1.3 : ratio);
    trajectory.push({
      step: i + 1,
      equity_inr: Math.round(val),
      drawdown_pct: Number((((baseCapital - val) / baseCapital) * 100).toFixed(2)),
    });
  }


  return NextResponse.json({
    success: true,
    event_id: scenario.event_id,
    event_name: scenario.event_name,
    strategy_type: category,
    asset_class: scenario.asset_class,
    date_range: scenario.date_range,
    benchmark_symbol: scenario.benchmark_symbol,
    market_benchmark_drop_pct: scenario.market_benchmark_drop_pct,
    volatility_vix: scenario.volatility_vix,
    volatility_surge_pct: scenario.volatility_surge_pct,
    slippage_multiplier: scenario.slippage_multiplier,
    circuit_breaker_triggered: scenario.circuit_breaker_triggered,
    simulated_pnl_inr: simulatedPnl,
    simulated_return_pct: -effectiveDD,
    max_drawdown_pct: effectiveDD,
    drawdown_duration_days: recoveryDays,
    survival_status: survivalStatus,
    failure_mechanism: scenario.failure_mechanism,
    institutional_mitigation: scenario.institutional_mitigation,
    trajectory,
    base_capital: baseCapital,
  });
}
