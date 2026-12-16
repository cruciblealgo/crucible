/**
 * Crucible Strategy Zoo (Curated Institutional Strategy Blueprints)
 * 
 * High-performance, in-memory catalog of pre-validated JSON AST strategy blueprints.
 * Dual-regime quantitative catalog covering:
 *   - 🇮🇳 Indian Markets (NSE/BSE Cash MIS/CNC, Options & Futures)
 *   - 🇺🇸 US Markets (Equities, Sector ETFs, Index Options & Futures)
 * 
 * Partitioned strictly into 4 Institutional Segments:
 *   1. Options (Sensibull / CBOE model: Bullish, Bearish, Range-Bound / Neutral, Volatile, Hedging)
 *   2. Futures (Trend Following, Open Interest Analytics, Basis Carry Arbitrage, Cointegrated Pairs)
 *   3. Stocks & Scanners (Trade Ideas 5 Universal Quantitative Pillars with SEBI RA Non-Advisory Safe-Harbor)
 *   4. ETFs / Systematic Allocations (Composer.trade / Bridgewater model: Sector Rotation, Dual Momentum, Risk Parity)
 * 
 * Pure static TypeScript dictionary — 0 MB added server memory, < 1ms resolution.
 */

import STRATEGY_MANIFEST from '../../docs/schemas/strategies/_manifest.json';

export interface StrategyArchetypeMetadata {
  strategy_id: string;
  name: string;
  market: 'us_equities' | 'india_equity_fo';
  style: 'intraday' | 'swing' | 'positional' | 'scalping' | 'options';
  mechanism: string;
  direction: 'long' | 'short' | 'both' | 'neutral';
  valid: boolean;
  file: string;
  blueprint_id?: string;
  empirical_edge?: string;
  resolved_strategy?: any;
}

export type StrategyAssetClass = 'options' | 'futures' | 'stocks' | 'etfs';

export type OptionsOutlook = 'all' | 'bullish' | 'bearish' | 'neutral' | 'volatile' | 'hedging';
export type FuturesCategory =
  | 'all'
  | 'trend'
  | 'oi_analytics'
  | 'hedging'
  | 'calendar_spread'
  | 'futures_options_combo'
  | 'stat_arb';
export type StockPillar = 'all' | 'momentum_gap' | 'breakout_orb' | 'vwap_pullback' | 'trend_following' | 'factor_rotation';
export type EtfCategory = 'all' | 'sector_rotation' | 'all_weather' | 'index_timing';

/**
 * Clean institutional names & 1-sentence plain-English descriptions.
 * Eliminates awkward titles, code variable syntax, and raw semicolons.
 */
export const CLEAN_METADATA_OVERRIDES: Record<string, { name: string; empirical_edge: string; outlook?: OptionsOutlook }> = {
  // ── Indian Options: Bullish ──
  'IN_OPT_BULL_CALL_SPREAD': {
    name: 'Bull Call Spread',
    empirical_edge: 'Buys an ATM Call and sells a higher OTM Call to capture upside momentum with capped risk.',
    outlook: 'bullish',
  },
  'IN_OPT_BULL_PUT_SPREAD': {
    name: 'Bull Put Spread',
    empirical_edge: 'Sells an OTM Put and buys a lower Put to collect premium as long as the market stays above support.',
    outlook: 'bullish',
  },
  'IN_BUY_12_SUPERTREND_ON_OPTION_CHART_BUYER': {
    name: 'Supertrend Call Breakout',
    empirical_edge: 'Buys ATM Calls when price breaks above the Supertrend line with volume confirmation.',
    outlook: 'bullish',
  },
  'IN_BUY_09_ORB_15M_VWAP_RVOL_OPTION_BUYER': {
    name: 'Opening Range Call Breakout',
    empirical_edge: 'Buys ATM Calls when the 15-minute opening high is broken on above-average volume.',
    outlook: 'bullish',
  },
  'IN_POS_26_NIFTYBEES_COVERED_CALL_WHEEL': {
    name: 'Covered Call (Nifty ETF)',
    empirical_edge: 'Holds index ETF shares and sells monthly OTM Calls to generate regular income.',
    outlook: 'bullish',
  },
  'IN_OPT_CASH_SECURED_PUT': {
    name: 'Cash-Secured Put',
    empirical_edge: 'Sells OTM Puts backed by cash to buy quality stocks at a discount or pocket the premium.',
    outlook: 'bullish',
  },

  // ── Indian Options: Bearish ──
  'IN_OPT_BEAR_PUT_SPREAD': {
    name: 'Bear Put Spread',
    empirical_edge: 'Buys an ATM Put and sells a lower OTM Put to profit from down moves with strictly limited risk.',
    outlook: 'bearish',
  },
  'IN_OPT_BEAR_CALL_SPREAD': {
    name: 'Bear Call Spread',
    empirical_edge: 'Sells an OTM Call and buys a higher Call to collect premium as long as the index stays below resistance.',
    outlook: 'bearish',
  },
  'IN_BUY_15_PDH_PDL_LIQUIDITY_TRAP_REVERSAL_BUYER': {
    name: 'Breakdown Put Scalper',
    empirical_edge: 'Buys ATM Puts when price sweeps below previous day low and fails to bounce.',
    outlook: 'bearish',
  },

  // ── Indian Options: Neutral / Range-Bound ──
  'IN_SELL_01_0920_STRADDLE_COST_SHIFT': {
    name: '09:20 Short Straddle',
    empirical_edge: 'Sells ATM Call and Put at 09:20 with stop losses, moving the winning leg to breakeven if hit.',
    outlook: 'neutral',
  },
  'IN_SELL_04_CLOSEST_PREMIUM_80_STRANGLE': {
    name: 'Short Strangle (₹80 Premium)',
    empirical_edge: 'Sells matching OTM Call and Put around ₹80 premium to capture daily time decay.',
    outlook: 'neutral',
  },
  'IN_SELL_06_INTRADAY_IRON_FLY_MARGIN_HEDGED': {
    name: 'Iron Butterfly',
    empirical_edge: 'Sells an ATM straddle and buys outer wings to cap risk and lower required margin.',
    outlook: 'neutral',
  },
  'IN_POS_24_MONTHLY_IRON_CONDOR_FIREFIGHTING': {
    name: 'Monthly Iron Condor',
    empirical_edge: 'Sells out-of-the-money Call and Put spreads to profit from sideways monthly market action.',
    outlook: 'neutral',
  },
  'IN_POS_22_WEEKLY_DOUBLE_CALENDAR_THETA_VEGA': {
    name: 'Calendar Spread',
    empirical_edge: 'Sells near-week options and buys far-week options to profit from time decay.',
    outlook: 'neutral',
  },

  // ── Indian Options: Volatility ──
  'IN_OPT_LONG_STRADDLE': {
    name: 'Long Straddle (Earnings / Event)',
    empirical_edge: 'Buys both Call and Put before major budget or earnings events to capture sharp moves in either direction.',
    outlook: 'volatile',
  },
  'IN_EXP_17_1330_GAMMA_BLAST_LONG_STRANGLE': {
    name: 'Expiry Day Gamma Strangle',
    empirical_edge: 'Buys cheap out-of-the-money options at 13:30 on expiry day to catch afternoon short-covering moves.',
    outlook: 'volatile',
  },

  // ── Indian Options: Hedging ──
  'IN_OPT_PROTECTIVE_PUT': {
    name: 'Protective Put',
    empirical_edge: 'Buys out-of-the-money Put options to protect an equity stock portfolio against severe market crashes.',
    outlook: 'hedging',
  },
  'IN_OPT_PROTECTIVE_COLLAR': {
    name: 'Protective Collar',
    empirical_edge: 'Holds shares, buys a Put for downside protection, and sells a Call to pay for the Put.',
    outlook: 'hedging',
  },

  // ── US Options: Bullish ──
  'US_OPT_BULL_CALL_SPREAD': {
    name: 'Bull Call Spread (SPY)',
    empirical_edge: 'Buys an ATM Call and sells a higher OTM Call on SPY to capture upside with defined risk.',
    outlook: 'bullish',
  },
  'US_OPT_23_0DTE_ORB_TREND_CREDIT_SPREAD': {
    name: '0DTE Bull Put Spread',
    empirical_edge: 'Sells same-day expiration Put spreads below support after morning trend confirmation.',
    outlook: 'bullish',
  },
  'US_OPT_LONG_CALL': {
    name: 'Momentum Call Breakout',
    empirical_edge: 'Buys ATM Calls when price breaks above the opening range with strong institutional volume.',
    outlook: 'bullish',
  },
  'US_OPT_28_PMCC_LEAPS_DIAGONAL': {
    name: 'Poor Man’s Covered Call',
    empirical_edge: 'Replaces owning 100 shares with a deep-in-the-money LEAPS Call and sells short-term Calls against it.',
    outlook: 'bullish',
  },
  'US_OPT_27_SYSTEMATIC_WHEEL_CSP_TO_CC': {
    name: 'The Wheel Strategy',
    empirical_edge: 'Sells cash-secured Puts to collect income, switching to covered Calls if shares are assigned.',
    outlook: 'bullish',
  },

  // ── US Options: Bearish ──
  'US_OPT_BEAR_PUT_SPREAD': {
    name: 'Bear Put Spread (SPY)',
    empirical_edge: 'Buys an ATM Put and sells a lower OTM Put on SPY to profit from market sell-offs with limited risk.',
    outlook: 'bearish',
  },
  'US_OPT_BEAR_CALL_SPREAD': {
    name: 'Bear Call Spread',
    empirical_edge: 'Sells an OTM Call and buys a higher Call to collect premium when the index is falling or flat.',
    outlook: 'bearish',
  },
  'US_OPT_LONG_PUT': {
    name: 'Breakdown Put Scalper',
    empirical_edge: 'Buys ATM Puts when price drops below the previous day low on heavy selling volume.',
    outlook: 'bearish',
  },

  // ── US Options: Neutral ──
  'US_OPT_22_0DTE_MEIC_IRON_CONDOR': {
    name: '0DTE Iron Condor',
    empirical_edge: 'Sells out-of-the-money Call and Put spreads on same-day expiring SPX to harvest rapid intraday time decay.',
    outlook: 'neutral',
  },
  'US_OPT_26_45DTE_HIGH_IVR_IRON_CONDOR': {
    name: '45-DTE Iron Condor',
    empirical_edge: 'Sells 45-day out-of-the-money Call and Put spreads during high implied volatility, closing at 21 days.',
    outlook: 'neutral',
  },
  'US_OPT_24_0DTE_IRON_BUTTERFLY_PIN': {
    name: '0DTE Iron Butterfly',
    empirical_edge: 'Sells ATM straddles with protective wings on expiry afternoons when prices pin to key strike levels.',
    outlook: 'neutral',
  },
  'US_OPT_29_EARNINGS_IV_CRUSH_CALENDAR': {
    name: 'Earnings Calendar Spread',
    empirical_edge: 'Sells expensive earnings-week options and buys longer-dated options to profit from the post-earnings IV crush.',
    outlook: 'neutral',
  },

  // ── US Options: Volatile ──
  'US_OPT_25_0DTE_GAMMA_EXPANSION_STRADDLE': {
    name: '0DTE Long Straddle',
    empirical_edge: 'Buys same-day Call and Put before afternoon economic releases to catch explosive moves.',
    outlook: 'volatile',
  },
  'US_OPT_32_DISPERSION_CORRELATION_ARB': {
    name: 'Index Dispersion Arbitrage',
    empirical_edge: 'Sells index volatility while buying single-stock volatility on tech leaders.',
    outlook: 'volatile',
  },

  // ── US Options: Hedging ──
  'US_OPT_30_SKEW_PUT_RATIO_BACKSPREAD': {
    name: 'Put Ratio Backspread',
    empirical_edge: 'Buys downside Puts funded by selling higher Puts to get low-cost crash protection.',
    outlook: 'hedging',
  },
  'US_OPT_PROTECTIVE_COLLAR': {
    name: 'Protective Collar (SPY)',
    empirical_edge: 'Owns SPY shares, buys Put protection, and sells Call options to offset the cost.',
    outlook: 'hedging',
  },

  // ── Futures: India (5 Core Pillars + Pairs) ──
  'IN_FUT_TREND_PRICE_ACTION': {
    name: 'Supertrend Breakout (Nifty Futures)',
    empirical_edge: 'Rides multi-timeframe 15-minute and 1-hour Supertrend breakouts on index futures with trailing stops.',
  },
  'IN_FUT_30_VOLUME_PROFILE_POC_VAH_BREAKOUT': {
    name: 'Volume Profile Breakout',
    empirical_edge: 'Trades breakouts above the prior day value area when high volume confirms acceptance.',
  },
  'IN_FUT_31_STOCK_FUTURES_OI_LONG_SHORT_BUILDUP': {
    name: 'Open Interest Buildup Breakout',
    empirical_edge: 'Enters when price rises together with a 5% surge in open interest, signaling institutional accumulation.',
  },
  'IN_ARB_39_CASH_FUTURES_BASIS_CARRY': {
    name: 'Cash & Carry Arbitrage',
    empirical_edge: 'Locks in risk-free yield by buying cash shares and shorting the corresponding futures until expiry.',
  },
  'IN_FUT_PORTFOLIO_BETA_HEDGE': {
    name: 'Portfolio Beta Hedge (Nifty Short)',
    empirical_edge: 'Shorts beta-weighted Nifty futures when the index falls below its 20-day average to protect an equity portfolio.',
  },
  'IN_FUT_CALENDAR_ROLL_SPREAD': {
    name: 'Futures Calendar Spread (Roll Yield)',
    empirical_edge: 'Buys current month futures and sells next month futures to capture roll yield with low exchange margin.',
  },
  'IN_FUT_OPT_COVERED_FUTURES_COMBO': {
    name: 'Covered Futures (Long Future + Short Call)',
    empirical_edge: 'Holds long index futures and sells weekly out-of-the-money Calls to generate consistent income.',
  },
  'IN_FUT_OPT_PROTECTIVE_FUTURES_COLLAR': {
    name: 'Futures Collar (Long Future + Put + Call)',
    empirical_edge: 'Combines long futures with a protective Put, funded by selling an out-of-the-money Call for capped risk.',
  },
  'IN_ARB_40_BANKING_IT_COINTEGRATED_FUTURES_PAIRS': {
    name: 'Pairs Trading (HDFC Bank vs ICICI Bank)',
    empirical_edge: 'Trades temporary price divergences between closely correlated banking leaders, betting on mean reversion.',
  },

  // ── Futures: US (5 Core Pillars + Pairs) ──
  'US_FUT_TREND_DONCHIAN_BREAKOUT': {
    name: 'Donchian Breakout (20-Day Trend)',
    empirical_edge: 'Buys 20-day high breakouts on CME E-mini S&P 500 futures when above the 200-day moving average.',
  },
  'US_EVENT_18_OVERNIGHT_DRIFT_MOC_TO_MOO': {
    name: 'Overnight Drift (Market Close to Open)',
    empirical_edge: 'Buys index futures at market close and exits at next morning open to capture structural overnight gains.',
  },
  'US_INTRA_04_PARABOLIC_SHORT_VWAP_SNAP': {
    name: 'VWAP Parabolic Fade Short',
    empirical_edge: 'Shorts extreme overextended intraday rallies that stretch far above VWAP when volume dries up.',
  },
  'US_FUT_OI_ORDER_FLOW_MOMENTUM': {
    name: 'Order Flow Momentum (Micro E-mini)',
    empirical_edge: 'Enters when trading volume surges over 2.5 times average with aggressive buyer market orders.',
  },
  'US_FUT_PORTFOLIO_BETA_HEDGE': {
    name: 'S&P 500 Portfolio Hedge (Short ES)',
    empirical_edge: 'Shorts E-mini or Micro S&P futures to protect a US stock portfolio from broader market downturns.',
  },
  'US_FUT_CALENDAR_ROLL_SPREAD': {
    name: 'Futures Calendar Spread (E-mini / Crude)',
    empirical_edge: 'Trades front-month against second-month futures contracts to monetize term structure roll yield.',
  },
  'US_FUT_OPT_COVERED_FUTURES_COMBO': {
    name: 'Covered Futures (E-mini + Short Call)',
    empirical_edge: 'Holds long E-mini futures and sells 30-Delta Call options to collect regular cash premium.',
  },
  'US_FUT_OPT_PROTECTIVE_FUTURES_COLLAR': {
    name: 'E-mini Futures Collar (Downside Floor)',
    empirical_edge: 'Pairs long futures with a protective Put and sells an out-of-the-money Call to eliminate downside risk.',
  },
  'US_STATARB_09_SEMICONDUCTOR_COINTEGRATED_PAIRS': {
    name: 'Pairs Trading (NVDA vs AMD)',
    empirical_edge: 'Trades temporary valuation spreads between Nvidia and AMD, profiting when the spread returns to average.',
  },
  'US_STATARB_10_PAYMENT_RAILS_PAIRS': {
    name: 'Pairs Trading (Visa vs Mastercard)',
    empirical_edge: 'Trades mean-reverting valuation divergences between Visa and Mastercard with zero market direction risk.',
  },
  'US_STATARB_11_ENERGY_MAJORS_SPREAD': {
    name: 'Pairs Trading (Exxon vs Chevron)',
    empirical_edge: 'Removes oil price direction risk by longing the stronger energy major and shorting the weaker peer.',
  },
  'US_STATARB_12_ETF_VS_LEADER_BASIS': {
    name: 'ETF vs Stock Pairs (SMH vs NVDA)',
    empirical_edge: 'Trades short-term intraday divergences between the semiconductor ETF and its largest holding.',
  },

  // ── Stocks: India (Trade Ideas 5 Universal Quantitative Pillars) ──
  'IN_EQ_27_NIFTY100_ORB_RVOL_5X_MIS': {
    name: 'Opening Range Breakout (15-Min ORB)',
    empirical_edge: 'Enters liquid Nifty 100 stocks that break above their 15-minute opening high on 5x average volume.',
  },
  'IN_EQ_28_OPEN_HIGH_OPEN_LOW_SECTOR_ALIGNED': {
    name: 'Open High Low (OHL) Momentum',
    empirical_edge: 'Buys stocks where Open equals Low and shorts stocks where Open equals High when aligned with sector trend.',
  },
  'IN_EQ_29_VWAP_2SD_MEAN_REVERSION_CASH': {
    name: 'VWAP Mean Reversion (Overbought / Oversold)',
    empirical_edge: 'Fades extreme intraday price extensions back toward the volume-weighted average price benchmark.',
  },
  'IN_SWING_32_VCP_VOLATILITY_CONTRACTION_BREAKOUT': {
    name: 'Volatility Contraction Breakout (VCP)',
    empirical_edge: 'Scans for stocks consolidating into progressively tighter price ranges before breaking out into stage-2 uptrends.',
  },
  'IN_SWING_33_MANSFIELD_RS_52W_HIGH_BREAKOUT': {
    name: '52-Week High Breakout',
    empirical_edge: 'Buys stocks making new 52-week highs with strong relative performance compared to the broader index.',
  },
  'IN_SWING_34_NIFTY100_CONNORS_RSI2_PULLBACK': {
    name: 'RSI(2) Oversold Dip Buyer',
    empirical_edge: 'Buys short-term 2-day oversold dips on leading large-cap stocks that remain in strong long-term uptrends.',
  },
  'IN_SWING_35_INDIAN_PEAD_EARNINGS_GAP_DRIFT': {
    name: 'Earnings Gap Drift',
    empirical_edge: 'Buys stocks with strong positive quarterly earnings surprises that gap up on heavy delivery volume.',
  },
  'IN_SWING_36_ANCHORED_VWAP_BUDGET_EARNINGS_PULLBACK': {
    name: 'Anchored VWAP Support Bounce',
    empirical_edge: 'Buys pullbacks that test institutional support at VWAP anchored to key earnings or budget dates.',
  },

  // ── Stocks: US (Trade Ideas 5 Universal Quantitative Pillars) ──
  'US_INTRA_01_ORB_RVOL_VWAP': {
    name: 'Opening Range Breakout (15-Min ORB)',
    empirical_edge: 'Trades morning range breakouts on liquid US stocks accompanied by above-average volume and VWAP support.',
  },
  'US_INTRA_02_VWAP_2SD_MEAN_REVERSION': {
    name: 'VWAP Mean Reversion',
    empirical_edge: 'Trades mean-reversion when stock prices deviate sharply away from institutional VWAP.',
  },
  'US_INTRA_03_PRIOR_DAY_HIGH_LOW_TRAP': {
    name: 'Previous Day High / Low Sweep',
    empirical_edge: 'Enters reversal trades when false breakouts above or below the prior day range fail and snap back.',
  },
  'US_MR_05_CONNORS_RSI2_PULLBACK': {
    name: 'RSI(2) Oversold Dip Buyer',
    empirical_edge: 'Buys temporary 2-day oversold pullbacks on S&P 500 stocks trading comfortably above their 200-day average.',
  },
  'US_MR_06_INTERNAL_BAR_STRENGTH_IBS': {
    name: 'Daily Dip Buyer (IBS Reversal)',
    empirical_edge: 'Buys stocks closing near their daily lows within an established primary uptrend, exiting on the next bounce.',
  },
  'US_MR_08_CONNORS_CRSI_COMPOSITE': {
    name: 'ConnorsRSI Extreme Rebound',
    empirical_edge: 'Combines short-term RSI and streak length to identify deeply oversold mega-cap stocks due for a sharp rebound.',
  },
  'US_EVENT_17_PEAD_EARNINGS_DRIFT': {
    name: 'Earnings Gap Drift',
    empirical_edge: 'Rides multi-week price drift following significant quarterly earnings and revenue beats.',
  },
  'US_INTRA_31_ANCHORED_VWAP_PULLBACK': {
    name: 'Anchored VWAP Support Bounce',
    empirical_edge: 'Enters long positions at institutional defense lines anchored to earnings gaps or major market lows.',
  },
  'US_EVENT_19_EXHAUSTION_GAP_FADE': {
    name: 'Morning Gap Fade',
    empirical_edge: 'Shorts weak morning gaps on index ETFs that lack institutional volume participation, targeting a gap fill.',
  },

  // ── ETFs: India (Asset Allocation & Trend Shield) ──
  'IN_REBALANCE_01_CRUDE_SECTOR_ROTATION': {
    name: 'Crude Oil Macro Sector Rotator',
    empirical_edge: 'Monitors crude oil price shocks (>15%); shifts equity exposure from raw-material paint stocks (Asian Paints) to upstream energy (Reliance, ONGC).',
  },
  'IN_FACTOR_38_NSE_SECTOR_ETF_DUAL_MOMENTUM': {
    name: 'NSE Sector ETF Momentum Rotation',
    empirical_edge: 'Rotates monthly across top-performing Indian sector ETFs (IT, Banking, Auto) with capital parked in Liquid/Gold during bear markets.',
  },
  'IN_FACTOR_37_NIFTY200_MOMENTUM_30_REPLICA': {
    name: 'Nifty Momentum Leaders (Top-15 Rotation)',
    empirical_edge: 'Holds the 15 strongest momentum stocks from the Nifty 200, rebalancing monthly with a 200-DMA index trend shield.',
  },
  'IN_ETF_ALL_WEATHER_RISK_PARITY': {
    name: 'Classical All-Weather Portfolio (India)',
    empirical_edge: 'The Golden Triangle: 50% Nifty 50, 25% Gold BeES, 25% Liquid Cash with quarterly rebalancing and ±5% drift corridor.',
  },
  'IN_ETF_200_DAY_TREND_SHIELD': {
    name: '200-DMA Trend Shield (Core Equity & Cash)',
    empirical_edge: 'Holds 80% Nifty & Bank ETFs in bull regimes; shifts 100% to Liquid/Gold cash preservation when index closes below its 200-day moving average.',
  },

  // ── ETFs: US (Composer.trade / Bridgewater Model) ──
  'US_FACTOR_13_ANTonacci_DUAL_MOMENTUM_GEM': {
    name: 'Global Dual Momentum (Gary Antonacci GEM)',
    empirical_edge: 'Rotates between US S&P 500 (SPY) and International Equities (EFA) based on 12-month relative strength, moving to T-Bills (BIL) in downtrends.',
  },
  'US_FACTOR_14_SPDR_11_SECTOR_MOMENTUM': {
    name: 'S&P 500 Top-3 Sector Rotation',
    empirical_edge: 'Holds equal-weight positions in the 3 highest momentum SPDR sector ETFs rebalanced monthly.',
  },
  'US_FACTOR_16_ALL_WEATHER_RISK_PARITY': {
    name: 'Ray Dalio All-Weather Portfolio (US)',
    empirical_edge: 'Institutional risk parity: 30% Equities (SPY), 40% Long Treasuries (TLT), 15% Intermediate (IEF), 7.5% Gold (GLD), 7.5% Commodities (DBC).',
  },
  'US_FACTOR_15_NASDAQ100_FAMA_MOMENTUM': {
    name: 'Nasdaq-100 High-Beta Momentum Leaders',
    empirical_edge: 'Systematically holds the top 5 momentum tech stocks from the Nasdaq-100 rebalanced monthly with a 200-SMA regime shield.',
  },
  'US_VOL_20_VIX_CONTANGO_CARRY_HARVEST': {
    name: 'VIX Contango Roll-Yield Rebalancer',
    empirical_edge: 'Harvests structural volatility roll-yield across VIX futures ETF structures, moving to short-term treasuries during volatility spikes.',
  },
  'US_VOL_21_TQQQ_SQQQ_REGIME_COLLAR': {
    name: 'Leveraged Trend Shield (3x Tech & Cash)',
    empirical_edge: 'Holds 50% 3x Leveraged Nasdaq (TQQQ) and 50% Cash, rotating 100% to Cash when QQQ closes below its 200-day moving average.',
  },
};

export function getStrategyAssetClass(strat: StrategyArchetypeMetadata): StrategyAssetClass {
  const sid = (strat.strategy_id || '').toUpperCase();

  // 1. Futures & Stat-Arb Pairs: Trend, Price+OI, Portfolio Hedge, Calendar Spreads, F&O Combos, Stat-Arb
  if (
    sid.includes('FUT_') ||
    sid.includes('ARB_') ||
    sid.includes('STATARB_') ||
    sid.includes('OVERNIGHT_DRIFT') ||
    sid.includes('PARABOLIC_SHORT') ||
    sid.includes('CALENDAR_ROLL') ||
    sid.includes('BETA_HEDGE')
  ) {
    return 'futures';
  }

  // 2. ETFs / Systematic Allocations (Composer.trade / Bridgewater model)
  if (
    sid.includes('FACTOR_38_NSE_SECTOR') ||
    sid.includes('FACTOR_37_NIFTY200') ||
    sid.includes('FACTOR_13_ANTONACCI') ||
    sid.includes('FACTOR_14_SPDR') ||
    sid.includes('FACTOR_15_NASDAQ100') ||
    sid.includes('FACTOR_16_ALL_WEATHER') ||
    sid.includes('VOL_20_VIX') ||
    sid.includes('VOL_21_TQQQ') ||
    sid.includes('_ETF_') ||
    sid.includes('REBALANCE')
  ) {
    return 'etfs';
  }

  // 3. Options: Selling, Buying, 0DTE & Positional (Sensibull / CBOE model)
  if (
    sid.startsWith('IN_SELL_') ||
    sid.startsWith('IN_BUY_') ||
    sid.startsWith('IN_EXP_') ||
    sid.startsWith('IN_POS_') ||
    sid.startsWith('IN_OPT_') ||
    sid.startsWith('US_OPT_')
  ) {
    return 'options';
  }

  // 4. Stocks: Intraday, Swing & Multi-Stock Factor Pools (Trade Ideas model)
  return 'stocks';
}

export function getStrategyAssetClassLabel(ac: StrategyAssetClass): string {
  switch (ac) {
    case 'options':
      return 'Options';
    case 'futures':
      return 'Futures';
    case 'stocks':
      return 'Stocks & Scanners';
    case 'etfs':
      return 'ETFs & Systematic';
  }
}

/**
 * Options Outlook Classifier (Sensibull / CBOE / Zerodha Architecture)
 */
export function getOptionsOutlook(strat: StrategyArchetypeMetadata): OptionsOutlook {
  const sid = (strat.strategy_id || '').toUpperCase();

  // 1. Check clean override first
  if (CLEAN_METADATA_OVERRIDES[sid]?.outlook) {
    return CLEAN_METADATA_OVERRIDES[sid].outlook!;
  }

  // 2. Hedging
  if (sid.includes('PROTECTIVE') || sid.includes('COLLAR') || sid.includes('SKEW_PUT_RATIO')) {
    return 'hedging';
  }

  // 3. Volatility
  if (sid.includes('GAMMA_BLAST') || sid.includes('GAMMA_EXPANSION') || sid.includes('LONG_STRADDLE') || sid.includes('DISPERSION')) {
    return 'volatile';
  }

  // 4. Bearish
  if (
    sid.includes('BEAR_PUT') ||
    sid.includes('BEAR_CALL') ||
    sid.includes('PUT_BREAKDOWN') ||
    sid.includes('PDH_PDL_LIQUIDITY_TRAP') ||
    sid.includes('LONG_PUT')
  ) {
    return 'bearish';
  }

  // 5. Bullish
  if (
    sid.includes('BULL_CALL') ||
    sid.includes('BULL_PUT') ||
    sid.includes('CASH_SECURED_PUT') ||
    sid.includes('COVERED_CALL') ||
    sid.includes('PMCC') ||
    sid.includes('LONG_CALL') ||
    sid.includes('ORB_TREND_CREDIT_SPREAD') ||
    sid.includes('SUPERTREND_ON_OPTION_CHART') ||
    sid.includes('ORB_15M_VWAP_RVOL')
  ) {
    return 'bullish';
  }

  // 6. Neutral / Range-bound
  return 'neutral';
}

/**
 * Futures Sub-Category Classifier (5 Core Quantitative Pillars + Stat-Arb)
 */
export function getFuturesCategory(strat: StrategyArchetypeMetadata): FuturesCategory {
  const sid = (strat.strategy_id || '').toUpperCase();

  // 1. Multi-Leg Futures + Options Combinations
  if (sid.includes('FUT_OPT_') || sid.includes('COVERED_FUTURES') || sid.includes('FUTURES_COLLAR')) {
    return 'futures_options_combo';
  }

  // 2. Intra-Commodity / Inter-Month Calendar Spreads
  if (sid.includes('CALENDAR_ROLL') || sid.includes('CALENDAR_SPREAD')) {
    return 'calendar_spread';
  }

  // 3. Cash Portfolio Hedging
  if (sid.includes('BETA_HEDGE') || sid.includes('BASIS_CARRY') || sid.includes('PORTFOLIO_BETA')) {
    return 'hedging';
  }

  // 4. Cointegrated Stat-Arb Pairs
  if (sid.includes('STATARB_') || sid.includes('COINTEGRATED') || sid.includes('PAIRS')) {
    return 'stat_arb';
  }

  // 5. Price + OI Analytics & Order Flow
  if (
    sid.includes('FUT_31') ||
    sid.includes('OI_LONG_SHORT') ||
    sid.includes('OPEN_INTEREST') ||
    sid.includes('PARABOLIC_SHORT') ||
    sid.includes('ORDER_FLOW')
  ) {
    return 'oi_analytics';
  }

  // 6. Trend Following & Price Action
  return 'trend';
}

/**
 * Stocks 5 Universal Quantitative Pillars (Trade Ideas Model)
 */
export function getStockPillar(strat: StrategyArchetypeMetadata): 'momentum_gap' | 'breakout_orb' | 'vwap_pullback' | 'trend_following' | 'factor_rotation' {
  const sid = (strat.strategy_id || '').toUpperCase();

  if (
    sid.includes('ORB') ||
    sid.includes('HIGH_LOW_TRAP')
  ) {
    return 'breakout_orb';
  }
  if (
    sid.includes('OPEN_HIGH_OPEN_LOW') ||
    sid.includes('PEAD') ||
    sid.includes('EXHAUSTION_GAP')
  ) {
    return 'momentum_gap';
  }
  if (
    sid.includes('FACTOR_37') ||
    sid.includes('MOMENTUM_30') ||
    sid.includes('FACTOR_15') ||
    sid.includes('FAMA_MOMENTUM') ||
    sid.includes('MANSFIELD') ||
    sid.includes('CRSI')
  ) {
    return 'factor_rotation';
  }
  if (
    sid.includes('VCP') ||
    sid.includes('MINERVINI') ||
    sid.includes('INTERNAL_BAR') ||
    sid.includes('IBS')
  ) {
    return 'trend_following';
  }
  return 'vwap_pullback';
}

/**
 * ETF Sub-Category Classifier (Composer.trade Model)
 */
export function getEtfCategory(strat: StrategyArchetypeMetadata): 'sector_rotation' | 'all_weather' | 'index_timing' {
  const sid = (strat.strategy_id || '').toUpperCase();
  if (sid.includes('SECTOR') || sid.includes('SPDR') || sid.includes('CRUDE') || sid.includes('REBALANCE')) {
    return 'sector_rotation';
  }
  if (sid.includes('ANTONACCI') || sid.includes('ALL_WEATHER') || sid.includes('RISK_PARITY')) {
    return 'all_weather';
  }
  return 'index_timing';
}

/**
 * Curated Canonical Institutional Strategy Blueprints
 * Partitioned strictly into the 4 Core Segments across Indian and US Regimes.
 */
export const CURATED_BLUEPRINT_IDS = new Set<string>([
  // ── 1. ETFs & Systematic Rebalancing (Demat 1-Click Confirmation & Asset Allocations) ──
  'IN_REBALANCE_01_CRUDE_SECTOR_ROTATION',
  'IN_FACTOR_38_NSE_SECTOR_ETF_DUAL_MOMENTUM',
  'IN_FACTOR_37_NIFTY200_MOMENTUM_30_REPLICA',
  'IN_ETF_ALL_WEATHER_RISK_PARITY',
  'IN_ETF_200_DAY_TREND_SHIELD',
  'US_FACTOR_13_ANTonacci_DUAL_MOMENTUM_GEM',
  'US_FACTOR_14_SPDR_11_SECTOR_MOMENTUM',
  'US_FACTOR_16_ALL_WEATHER_RISK_PARITY',
  'US_FACTOR_15_NASDAQ100_FAMA_MOMENTUM',
  'US_VOL_20_VIX_CONTANGO_CARRY_HARVEST',
  'US_VOL_21_TQQQ_SQQQ_REGIME_COLLAR',

  // ── 2. Stocks & Systematic Equities (Cash Factor Models & Long-Term Disciplined Rules) ──
  'IN_EQ_27_NIFTY100_ORB_RVOL_5X_MIS',
  'IN_EQ_28_OPEN_HIGH_OPEN_LOW_SECTOR_ALIGNED',
  'IN_EQ_29_VWAP_2SD_MEAN_REVERSION_CASH',
  'IN_SWING_32_VCP_VOLATILITY_CONTRACTION_BREAKOUT',
  'IN_SWING_33_MANSFIELD_RS_52W_HIGH_BREAKOUT',
  'IN_SWING_34_NIFTY100_CONNORS_RSI2_PULLBACK',
  'IN_SWING_35_INDIAN_PEAD_EARNINGS_GAP_DRIFT',
  'IN_SWING_36_ANCHORED_VWAP_BUDGET_EARNINGS_PULLBACK',
  'US_INTRA_01_ORB_RVOL_VWAP',
  'US_INTRA_02_VWAP_2SD_MEAN_REVERSION',
  'US_INTRA_03_PRIOR_DAY_HIGH_LOW_TRAP',
  'US_MR_05_CONNORS_RSI2_PULLBACK',
  'US_MR_06_INTERNAL_BAR_STRENGTH_IBS',
  'US_MR_08_CONNORS_CRSI_COMPOSITE',
  'US_EVENT_17_PEAD_EARNINGS_DRIFT',
  'US_INTRA_31_ANCHORED_VWAP_PULLBACK',
  'US_EVENT_19_EXHAUSTION_GAP_FADE',
]);

/**
 * Filtered catalog enriched with clean display names and 1-sentence institutional descriptions.
 */
export const STRATEGY_ZOO_CATALOG: StrategyArchetypeMetadata[] = (
  STRATEGY_MANIFEST as StrategyArchetypeMetadata[]
)
  .filter((strat) => CURATED_BLUEPRINT_IDS.has(strat.strategy_id))
  .map((strat) => {
    const override = CLEAN_METADATA_OVERRIDES[strat.strategy_id];
    if (override) {
      return {
        ...strat,
        name: override.name,
        empirical_edge: override.empirical_edge,
      };
    }
    return strat;
  });

/**
 * Fast in-memory semantic blueprint matcher
 */
export function matchStrategyArchetype(
  prompt: string,
  marketHint?: 'us_equities' | 'india_equity_fo'
): StrategyArchetypeMetadata | null {
  if (!prompt || prompt.trim().length === 0) return null;
  const lp = prompt.toLowerCase();

  const scored = STRATEGY_ZOO_CATALOG.map((strat) => {
    let score = 0;
    const stratName = strat.name.toLowerCase();
    const stratId = strat.strategy_id.toLowerCase();
    const stratMech = strat.mechanism.toLowerCase();

    if (marketHint && strat.market === marketHint) {
      score += 30;
    }

    if ((lp.includes('spy') || lp.includes('s&p') || lp.includes('s&p 500')) && stratId.includes('spy')) score += 50;
    if ((lp.includes('qqq') || lp.includes('nasdaq')) && stratId.includes('qqq')) score += 50;
    if (lp.includes('nifty') && stratId.includes('nifty')) score += 50;
    if (lp.includes('banknifty') && stratId.includes('banknifty')) score += 55;

    if (lp.includes('bull call') && stratId.includes('bull_call')) score += 85;
    if (lp.includes('bull put') && stratId.includes('bull_put')) score += 85;
    if (lp.includes('bear put') && stratId.includes('bear_put')) score += 85;
    if (lp.includes('bear call') && stratId.includes('bear_call')) score += 85;
    if (lp.includes('cash secured') || lp.includes('csp')) score += 85;
    if (lp.includes('covered call')) score += 85;
    if (lp.includes('collar') && stratId.includes('collar')) score += 85;
    if (lp.includes('protective put') && stratId.includes('protective_put')) score += 85;
    if (lp.includes('long straddle') && stratId.includes('long_straddle')) score += 85;
    if (lp.includes('9:20') || lp.includes('09:20') || lp.includes('920')) {
      if (stratId.includes('0920') || stratName.includes('09:20')) score += 75;
    }
    if (lp.includes('straddle') && (stratMech.includes('straddle') || stratId.includes('straddle') || stratName.includes('straddle'))) score += 50;
    if (lp.includes('strangle') && (stratMech.includes('strangle') || stratId.includes('strangle') || stratName.includes('strangle'))) score += 50;
    if (lp.includes('iron condor') && (stratMech.includes('condor') || stratId.includes('condor') || stratName.includes('condor'))) score += 60;
    if (lp.includes('iron butterfly') || lp.includes('iron fly')) {
      if (stratMech.includes('butterfly') || stratId.includes('butterfly') || stratId.includes('fly')) score += 65;
    }
    if ((lp.includes('orb') || lp.includes('opening range')) && (stratMech.includes('orb') || stratId.includes('orb'))) score += 50;
    if (lp.includes('supertrend') && (stratId.includes('supertrend') || stratMech.includes('supertrend') || stratName.includes('supertrend'))) score += 85;
    if (lp.includes('vwap') && (stratMech.includes('vwap') || stratId.includes('vwap'))) score += 50;
    if (lp.includes('gamma blast') || lp.includes('13:30')) {
      if (stratId.includes('gamma_blast') || stratId.includes('1330')) score += 75;
    }
    if (lp.includes('0dte')) {
      if (stratId.includes('0dte') || stratMech.includes('0dte')) score += 55;
    }
    if (lp.includes('vcp') || lp.includes('minervini')) {
      if (stratId.includes('vcp') || stratName.includes('vcp')) score += 70;
    }
    if (lp.includes('wheel') && (stratId.includes('wheel') || stratName.includes('wheel'))) score += 70;
    if ((lp.includes('crude') || lp.includes('oil') || lp.includes('paint') || lp.includes('ongc')) && stratId.includes('crude')) score += 95;
    if (lp.includes('rebalance') && (stratId.includes('rebalance') || stratMech.includes('rotation') || stratName.includes('rebalance'))) score += 75;

    const promptWords = lp.split(/\s+/).filter((w) => w.length > 3);
    for (const word of promptWords) {
      if (stratName.includes(word)) score += 5;
      if (stratId.includes(word)) score += 8;
    }

    return { strat, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.score >= 60 ? scored[0].strat : null;
}

export const TOTAL_STRATEGY_COUNT = STRATEGY_ZOO_CATALOG.length;
