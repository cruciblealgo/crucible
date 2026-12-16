/**
 * Crucible Plain-English Blueprint Catalog & Trader Glossary
 * 
 * Maps curated institutional AST blueprints to intuitive, plain-English trader terminology.
 * Eliminates quantitative jargon intimidation for retail and systematic traders.
 */

import type { StrategyArchetypeMetadata } from './strategy-zoo';

export interface BlueprintDisplayInfo {
  blueprint_id: string;
  display_name: string;
  tagline: string;
  category: 'Breakout' | 'Mean Reversion' | 'Trend Following' | 'Options Income' | 'Volatility' | 'Momentum' | 'Arbitrage';
  target_asset: string;
  timeframe: string;
  entry_trigger: string;
  exit_rules: string;
  empirical_edge: string;
  risk_profile: 'Defined Risk' | 'Trailing SL' | 'Bracket Protected' | 'Hedged Spread' | 'Time Square-off';
}

export const BLUEPRINT_OVERRIDES: Record<string, Partial<BlueprintDisplayInfo>> = {
  // ── US Intraday & Swing Equities ──
  'US_INTRA_01_ORB_RVOL_VWAP': {
    display_name: 'Morning Opening Range Breakout (ORB)',
    tagline: 'Rides early volume explosions out of the first 15-30m opening candle.',
    category: 'Breakout',
    target_asset: 'SPY / QQQ / High-Beta Tech',
    timeframe: '15m',
    entry_trigger: 'Price breaks above 15m opening range with Relative Volume (RVOL) > 1.5x.',
    exit_rules: 'Trailing stop loss at 1.5 ATR or mandatory 16:00 EST square-off.',
    empirical_edge: 'Captures institutional opening liquidity sweeps and directional expansion.',
    risk_profile: 'Trailing SL',
  },
  'US_INTRA_02_VWAP_2SD_MEAN_REVERSION': {
    display_name: 'VWAP 2-Sigma Mean Reversion',
    tagline: 'Fades overextended moves when price stretches >2 standard deviations from VWAP.',
    category: 'Mean Reversion',
    target_asset: 'SPY / AAPL / MSFT',
    timeframe: '5m',
    entry_trigger: 'Candle touches lower VWAP 2.0σ envelope with RSI(14) < 30.',
    exit_rules: 'Exit at middle VWAP line or 1% stop loss collar.',
    empirical_edge: 'Institutional VWAP execution algorithms pull intraday prices back to volume mean.',
    risk_profile: 'Bracket Protected',
  },
  'US_INTRA_03_PRIOR_DAY_HIGH_LOW_TRAP': {
    display_name: 'Prior Day High/Low Liquidity Sweep',
    tagline: 'Catches false breakouts beyond yesterday\'s highs/lows for swift reversals.',
    category: 'Mean Reversion',
    target_asset: 'QQQ / TSLA / NVDA',
    timeframe: '15m',
    entry_trigger: 'Price pierces Prior Day High then closes back below with failing momentum.',
    exit_rules: 'Target Prior Day VWAP; 0.8% stop loss above swing high.',
    empirical_edge: 'Exploits retail breakout stop-hunts engineered by institutional market makers.',
    risk_profile: 'Defined Risk',
  },
  'US_INTRA_04_PARABOLIC_SHORT_VWAP_SNAP': {
    display_name: 'Parabolic Momentum Fade Short',
    tagline: 'Shorts parabolic tech runners after 3+ vertical expansion bars above VWAP.',
    category: 'Mean Reversion',
    target_asset: 'High-Beta US Equities',
    timeframe: '5m',
    entry_trigger: '3 consecutive parabolic 5m candles > 3 ATR above VWAP with RSI > 80.',
    exit_rules: 'Cover on VWAP touch; 1.5% hard stop above local peak.',
    empirical_edge: 'Exhaustion phase of momentum buyers followed by sudden liquidity air-pockets.',
    risk_profile: 'Trailing SL',
  },
  'US_MR_05_CONNORS_RSI2_PULLBACK': {
    display_name: 'Larry Connors 2-Period RSI Pullback',
    tagline: 'One of the highest-win-rate daily swing systems: buys extreme dips in uptrends.',
    category: 'Trend Following',
    target_asset: 'S&P 500 Large-Caps',
    timeframe: 'Daily (1D)',
    entry_trigger: 'Price > 200 SMA (primary uptrend) and 2-period RSI drops below 10.',
    exit_rules: 'Exit on close above 5-period SMA or 2.5% max stop loss.',
    empirical_edge: 'Documented 75%+ historical win rate in US equities over 30 years of data.',
    risk_profile: 'Bracket Protected',
  },

  // ── Indian Index & Options Strategies (NSE/BSE) ──
  'IN_SELL_01_0920_STRADDLE_COST_SHIFT': {
    display_name: '9:20 AM Intraday Straddle (Cost-SL Shift)',
    tagline: 'Classic Indian index theta decay strategy with automatic SL shift to cost.',
    category: 'Options Income',
    target_asset: 'NIFTY / BANKNIFTY Options',
    timeframe: '1m / Tick',
    entry_trigger: 'Sell ATM Call and Put simultaneously at exactly 09:20 AM IST.',
    exit_rules: '25% SL per leg; when one leg hits SL, move other leg SL to entry cost. Square off 15:15 IST.',
    empirical_edge: 'Captures daily implied volatility crush on weekly expiry cycles with protected profits.',
    risk_profile: 'Hedged Spread',
  },
  'IN_SELL_02_WAIT_AND_TRADE_BREAKDOWN_STRADDLE': {
    display_name: 'Wait & Trade 10% Decay Straddle',
    tagline: 'Waits for options premiums to decay 10% before triggering entry, avoiding opening spikes.',
    category: 'Options Income',
    target_asset: 'NIFTY / BANKNIFTY Options',
    timeframe: '1m',
    entry_trigger: 'At 09:20 IST note ATM premiums; enter short only when combined premium drops 10%.',
    exit_rules: '30% Stop loss with re-entry if premium reverts to original trigger.',
    empirical_edge: 'Filters out violent opening gap whipsaws before committing capital.',
    risk_profile: 'Defined Risk',
  },
  'IN_SELL_03_ROLLING_STRADDLE_RE_ASAP': {
    display_name: 'Dynamic Rolling ATM Straddle',
    tagline: 'Continuously rolls straddle strikes to the new ATM level during big trending moves.',
    category: 'Options Income',
    target_asset: 'NIFTY Options',
    timeframe: '5m',
    entry_trigger: 'Short ATM Call & Put at 09:25 IST; roll to new strike if index moves > 100 pts.',
    exit_rules: 'Combined MTM stop loss at 1.5% of deployed margin; 15:15 IST square-off.',
    empirical_edge: 'Maintains delta-neutrality through large intraday trending ranges.',
    risk_profile: 'Hedged Spread',
  },
  'IN_SELL_04_CLOSEST_PREMIUM_80_STRANGLE': {
    display_name: 'Balanced ₹80 Premium Strangle',
    tagline: 'Sells equal-value Out-of-the-Money wings for delta-neutral overnight & intraday decay.',
    category: 'Options Income',
    target_asset: 'NIFTY / BANKNIFTY Options',
    timeframe: '1m',
    entry_trigger: 'Sell OTM Call & Put closest to ₹80 premium at 09:30 AM IST.',
    exit_rules: '35% leg stop loss; trail remaining leg stop loss for every 15% decay.',
    empirical_edge: 'Wider breakeven boundaries than straddles with high statistical probability of profit.',
    risk_profile: 'Defined Risk',
  },
  'IN_SELL_05_STRADDLE_WIDTH_0_5_STRANGLE': {
    display_name: 'Volatility-Adaptive Strangle (0.5x Width)',
    tagline: 'Dynamically widens strangle strikes based on current market volatility and VIX.',
    category: 'Options Income',
    target_asset: 'NIFTY Options',
    timeframe: '5m',
    entry_trigger: 'Sell Call & Put at strikes = ATM ± 0.5x combined straddle price.',
    exit_rules: '40% leg SL; auto-shift untested leg closer when tested leg stops out.',
    empirical_edge: 'Adapts strike distance to high-VIX vs low-VIX market regimes.',
    risk_profile: 'Hedged Spread',
  },
  'IN_SELL_06_INTRADAY_IRON_FLY_MARGIN_HEDGED': {
    display_name: 'Margin-Optimized Iron Butterfly (Defined Risk)',
    tagline: '4-leg defined risk structure with bought wings to minimize margin requirements.',
    category: 'Options Income',
    target_asset: 'NIFTY / BANKNIFTY Options',
    timeframe: '15m',
    entry_trigger: 'Sell ATM Call & Put, buy OTM wings (ATM ± 300) for margin protection.',
    exit_rules: 'Exit at 50% max profit or square-off at 15:15 IST. Zero overnight gap risk.',
    empirical_edge: 'Cuts margin requirement by 70% while capping maximum possible loss.',
    risk_profile: 'Defined Risk',
  },

  // ── Indian Cash & Futures Breakouts ──
  'IN_INTRA_01_920_ORB': {
    display_name: '9:20 AM Opening Range Breakout (15m ORB)',
    tagline: 'Standard institutional breakout on Nifty & BankNifty 15-minute opening candle.',
    category: 'Breakout',
    target_asset: 'NIFTY50 Futures / Cash',
    timeframe: '15m',
    entry_trigger: 'Candle closes above 09:15-09:30 high with volume > 1.5x 20-period average.',
    exit_rules: '20% trailing stop loss; mandatory intraday square-off at 15:15 IST.',
    empirical_edge: 'Catches trending directional momentum initiated by institutional morning block orders.',
    risk_profile: 'Time Square-off',
  },
  'IN_INTRA_02_SUPERTREND_MOMENTUM': {
    display_name: 'Supertrend Dual-Confirmation Trend Rider',
    tagline: 'Follows strong intraday stock trends with Supertrend (10, 3) and EMA confirmation.',
    category: 'Trend Following',
    target_asset: 'RELIANCE / HDFCBANK / TATASTEEL',
    timeframe: '15m',
    entry_trigger: 'Supertrend turns green and price closes above 21 EMA on 15m candle.',
    exit_rules: 'Exit when Supertrend turns red or 1.5% trailing stop loss.',
    empirical_edge: 'Filters out choppy consolidation noise while catching multi-percent directional runs.',
    risk_profile: 'Trailing SL',
  },
  'IN_INTRA_03_VWAP_MEAN_REVERSION': {
    display_name: 'BankNifty VWAP Envelope Mean Reversion',
    tagline: 'Fades extreme morning deviations on BankNifty back to the institutional volume mean.',
    category: 'Mean Reversion',
    target_asset: 'BANKNIFTY Futures / Index',
    timeframe: '5m',
    entry_trigger: 'Price extends > 2.0σ below VWAP during 09:45-14:30 IST window.',
    exit_rules: 'Exit when price touches VWAP; stop loss capped at 1.5 ATR.',
    empirical_edge: 'High intraday mean-reverting tendency on Indian banking index.',
    risk_profile: 'Bracket Protected',
  },

  // ── Commodities & Crypto ──
  'COM_CRUDE_US_OPEN_BREAKOUT': {
    display_name: 'MCX Crude Oil US Open Breakout',
    tagline: 'Aligns with the 18:30 IST US NYMEX open when crude volume jumps 400%.',
    category: 'Breakout',
    target_asset: 'MCX CRUDEOIL / USO',
    timeframe: '15m',
    entry_trigger: 'Breakout of 18:00-18:30 IST range with volume spike.',
    exit_rules: '1.5 ATR trailing stop; mandatory square-off at 23:15 IST.',
    empirical_edge: 'Captures global liquidity influx during US morning trading session.',
    risk_profile: 'Time Square-off',
  },
  'CRYPTO_PERP_FUNDING_ARB': {
    display_name: 'Crypto Delta-Neutral Funding Rate Arbitrage',
    tagline: 'Harvests 8-hour perpetual funding yields with zero market directional risk.',
    category: 'Arbitrage',
    target_asset: 'BTC/USDT Spot & Perp',
    timeframe: '1h',
    entry_trigger: 'Enter long Spot BTC and short Perp BTC when funding rate > 0.03% per 8h.',
    exit_rules: 'Exit when funding rate drops below 0.005% or turns negative.',
    empirical_edge: 'Generates consistent annualized yields (15-35% APY) by collecting premium from perpetual longs.',
    risk_profile: 'Defined Risk',
  },
};

/**
 * Resolves clean, professional, human-readable display info for any strategy blueprint
 */
export function getBlueprintDisplayInfo(strat: StrategyArchetypeMetadata): BlueprintDisplayInfo {
  const override = BLUEPRINT_OVERRIDES[strat.strategy_id] || BLUEPRINT_OVERRIDES[strat.blueprint_id || ''];

  if (override) {
    return {
      blueprint_id: strat.strategy_id,
      display_name: override.display_name || strat.name,
      tagline: override.tagline || strat.empirical_edge || 'Institutional quantitative execution blueprint.',
      category: override.category || (strat.style === 'options' ? 'Options Income' : strat.style === 'swing' ? 'Trend Following' : 'Breakout'),
      target_asset: override.target_asset || (strat.market === 'us_equities' ? 'US Equities' : 'Indian NSE/BSE'),
      timeframe: override.timeframe || '15m',
      entry_trigger: override.entry_trigger || 'Rule-based quantitative signal trigger.',
      exit_rules: override.exit_rules || 'Automated risk-bracketed stop loss and profit target.',
      empirical_edge: override.empirical_edge || strat.empirical_edge || 'Statistical edge validated over multi-year tick history.',
      risk_profile: override.risk_profile || 'Defined Risk',
    };
  }

  // Fallback cleaner for un-mapped blueprints: strip underscores and convert to clean title
  const cleanName = strat.name
    .replace(/^US_INTRA_\d+_/i, '')
    .replace(/^IN_SELL_\d+_/i, '')
    .replace(/_/g, ' ')
    .replace(/\b([A-Z]{2,4})\b/g, (match) => match.toUpperCase());

  return {
    blueprint_id: strat.strategy_id,
    display_name: cleanName,
    tagline: strat.empirical_edge || 'Algorithmic strategy with deterministic execution logic.',
    category: strat.style === 'options' ? 'Options Income' : strat.style === 'swing' ? 'Trend Following' : 'Breakout',
    target_asset: strat.market === 'us_equities' ? 'US Equities' : 'Indian NSE/BSE',
    timeframe: '15m',
    entry_trigger: 'Verified indicator and microstructure trigger conditions.',
    exit_rules: 'Pre-set stop loss collar and automated time-based square-off.',
    empirical_edge: strat.empirical_edge || 'Historical edge validated across market regimes.',
    risk_profile: strat.style === 'options' ? 'Hedged Spread' : 'Trailing SL',
  };
}
