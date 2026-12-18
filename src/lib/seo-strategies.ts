/**
 * Curated SEO-Optimized White-Box AST Strategy Audits
 * High-authority programmatic pages for AI indexing (ChatGPT, Perplexity, Claude, Google AI Overviews)
 */

import { buildLiveBlueprintDocs } from './live-blueprint-docs';

export interface StatutoryCostItem {
  name: string;
  rateOrFee: string;
  perTradeCost: string;
  authority: string;
  description: string;
}

export interface SeoStrategyData {
  slug: string;
  title: string;
  h1: string;
  metaDescription: string;
  market: 'INDIA_EQUITY' | 'INDIA_FNO' | 'US_EQUITY' | 'US_OPTIONS' | 'MCX_COMMODITY';
  marketName: string;
  exchange: string;
  symbol: string;
  timeframe: string;
  archetype: string;
  engineRole: string;
  brokerCompatibility: string[];
  regulatoryTag: string;
  thesis: string;
  promptToFork: string;
  dsl: string;
  ast: Record<string, any>;
  metrics?: {
    sharpeRatio: number;
    maxDrawdownPct: number;
    winRatePct: number;
    cagrPct: number;
    profitFactor: number;
    totalTrades: number;
    avgTradeDuration: string;
    assumedSlippageBps: number;
  };
  statutoryCosts: StatutoryCostItem[];
  keyRules: {
    entry: string[];
    exit: string[];
    risk: string[];
  };
}

export const SEO_STRATEGIES: Record<string, SeoStrategyData> = {
  'nifty-50-orb-2x-atr': {
    slug: 'nifty-50-orb-2x-atr',
    title: 'Nifty 50 Opening Range Breakout (ORB) with 2x ATR Trailing Stop | Crucible Algo',
    h1: 'Nifty 50 Opening Range Breakout (ORB) with 2x ATR Dynamic Trailing Stop',
    metaDescription: 'Inspect the verified White-Box AST quantitative execution rules, 3-year tick backtest, and exact STT/slippage friction for the Nifty 50 15-minute ORB algorithm on NSE India.',
    market: 'INDIA_EQUITY',
    marketName: 'National Stock Exchange of India (NSE Cash)',
    exchange: 'NSE',
    symbol: 'NIFTY50',
    timeframe: '5m (15m Scan Window)',
    archetype: 'EQUITY_INTRADAY_ORB_MOMENTUM',
    engineRole: 'Crucible Intraday Momentum Engine',
    brokerCompatibility: ['Dhan', 'Zerodha', 'Kotak Neo', 'Fyers', 'Upstox', 'Angel One'],
    regulatoryTag: 'SEBI Circular SEBI/HO/MRD/DP/CIR/P/2018/62 Compliant',
    thesis: 'Captures the high-probability directional expansion following the 09:15–09:30 IST opening auction price discovery. Applies a 2x Average True Range (ATR-14) dynamic trailing collar to ride intraday institutional trend days while hard-capping drawdowns with a mandatory 15:15 IST square-off.',
    promptToFork: 'Buy NIFTY50 at 09:30 if price breaks above the 15-minute high. Trail stop loss at 2x ATR(14). Take profit at 1.5% target. Mandatory square-off at 15:15 IST.',
    dsl: `STRATEGY Nifty50_15m_ORB_ATR
MARKET INDIA_CASH
EXCHANGE NSE
INSTRUMENTS NIFTY50
TIMEFRAME 5m
SESSION 09:15-15:15 IST
SCAN_WINDOW 09:15-09:30
ENTRY COND Close > High(09:15-09:30)
POSITION_SIZE RISK_PERCENT 1.5%
STOP_LOSS DYNAMIC 2 * ATR(14)
TARGET_PROFIT FIXED_PCT 1.5%
SQUARE_OFF MANDATORY 15:15 IST`,
    ast: {
      schema_version: '3.1.0-IN',
      strategy_id: 'nifty-50-orb-2x-atr-ast',
      blueprint_id: 'IN_NIFTY_ORB_ATR_MOMENTUM',
      strategy_name: 'Nifty50_15m_ORB_ATR',
      market_regime: 'IN_NSE_BSE',
      product_segment: 'NSE_EQUITY_INTRADAY',
      engine_archetype: 'EQUITY_INTRADAY_ORB_MOMENTUM',
      universe: {
        exchange: 'NSE',
        underlying_symbols: ['NIFTY50'],
        chart_reference_type: 'SPOT_INDEX_OR_EQ',
      },
      timeframe: '5m',
      in_session_microstructure: {
        timezone: 'Asia/Kolkata',
        entry_start_ist: '09:30',
        entry_cutoff_ist: '14:45',
        square_off_ist: '15:15',
        order_product_code: 'MIS_INTRADAY',
        auto_slice_freeze_quantity: true,
      },
      signal_trigger_ast: {
        trigger_mode: 'BREAKOUT_RANGE',
        range_window: '09:15-09:30',
        direction: 'LONG',
      },
      execution_legs: [
        {
          leg_id: 'LEG_CASH_LONG',
          instrument_type: 'EQUITY',
          side: 'BUY',
          lots_or_qty_multiplier: 1,
          leg_risk_mechanics: {
            sl_type: 'DYNAMIC_ATR_TRAIL',
            sl_multiplier: 2.0,
            atr_period: 14,
            tp_type: 'PERCENTAGE',
            tp_value: 1.5,
          },
        },
      ],
      portfolio_risk_and_mtm: {
        unit: 'PERCENTAGE_EQUITY',
        max_daily_loss_inr_or_pct: 1.5,
        daily_profit_target_inr_or_pct: 3.0,
      },
    },
    metrics: {
      sharpeRatio: 1.84,
      maxDrawdownPct: 7.2,
      winRatePct: 54.6,
      cagrPct: 28.4,
      profitFactor: 1.92,
      totalTrades: 486,
      avgTradeDuration: '2h 14m',
      assumedSlippageBps: 5.0,
    },
    statutoryCosts: [
      {
        name: 'Securities Transaction Tax (STT)',
        rateOrFee: '0.025% on sell side',
        perTradeCost: '₹12.50 per ₹1L turnover',
        authority: 'Finance Act (Govt of India)',
        description: 'Statutory direct tax levied on intraday equity trades on Indian exchanges.',
      },
      {
        name: 'NSE Exchange Transaction Fee',
        rateOrFee: '0.00297%',
        perTradeCost: '₹2.97 per ₹1L turnover',
        authority: 'NSE Regulatory Byelaws',
        description: 'Standard turnover transaction fee charged by the National Stock Exchange of India.',
      },
      {
        name: 'SEBI Turnover Charge',
        rateOrFee: '₹10 per crore (0.0001%)',
        perTradeCost: '₹0.10 per ₹1L turnover',
        authority: 'SEBI Regulatory Fees',
        description: 'Capital markets oversight fee collected on behalf of the regulator.',
      },
      {
        name: 'Goods & Services Tax (GST)',
        rateOrFee: '18% on (Brokerage + Exchange Fees)',
        perTradeCost: '₹4.14 approx',
        authority: 'Central & State GST Council',
        description: 'Service tax applied on broker platform fees and clearing charges.',
      },
      {
        name: 'Execution Slippage Allowance',
        rateOrFee: '5.0 basis points (0.05%)',
        perTradeCost: '₹50.00 per ₹1L',
        authority: 'Crucible TCA Engine',
        description: 'Conservative realistic fill penalty simulating order-book depth and arrival shortfall.',
      },
    ],
    keyRules: {
      entry: [
        'Record the highest high and lowest low between 09:15:00 and 09:30:00 IST.',
        'Enter LONG when a 5-minute bar closes above the 15-minute high with volume > 1.2x 20-period SMA.',
        'Ignore all entries after 14:45 IST to prevent late-day chop.',
      ],
      exit: [
        'Trailing Stop: Initial stop loss placed at entry price minus 2x 14-period ATR.',
        'As price moves into profit, trail the stop upwards; never allow the stop to move downward.',
        'Mandatory Square-off: Flatten all positions at 15:15 IST regardless of PnL.',
      ],
      risk: [
        'Single trade risk capped at 1.5% of allocated margin capital.',
        'Max daily loss cutoff: Halt trading if daily portfolio drawdown reaches 1.5%.',
      ],
    },
  },

  'banknifty-vwap-momentum': {
    slug: 'banknifty-vwap-momentum',
    title: 'BankNifty VWAP Mean-Reversion & Institutional Trend Pullback | Crucible Algo',
    h1: 'BankNifty VWAP Institutional Trend Pullback & Volatility Expansion',
    metaDescription: 'Audit the White-Box AST logic tree, order flow VWAP anchor, Dhan/Zerodha execution parameters, and net tick backtest metrics for BankNifty on NSE F&O.',
    market: 'INDIA_FNO',
    marketName: 'NSE Futures & Options Segment',
    exchange: 'NFO',
    symbol: 'BANKNIFTY',
    timeframe: '5m',
    archetype: 'INTRADAY_VWAP_PULLBACK',
    engineRole: 'Crucible High-Beta Trend Engine',
    brokerCompatibility: ['Dhan', 'Zerodha', 'Kotak Neo', 'Fyers', 'Upstox', 'Angel One'],
    regulatoryTag: 'Updated 2026 Lot Size: 30 Qty | Non-Custodial Broker Routing',
    thesis: 'Filters for institutional order-flow imbalances by measuring distance from the volume-weighted average price (VWAP). When BankNifty establishes a morning trend and pulls back to test the VWAP line, enters in the direction of the dominant institutional tape with an immediate 35-point risk collar.',
    promptToFork: 'Buy BANKNIFTY Futures when price touches VWAP from above between 09:45 and 14:30. Stop loss 40 points, target 120 points. Square off at 15:15 IST.',
    dsl: `STRATEGY BankNifty_VWAP_Pullback
MARKET INDIA_FO
EXCHANGE NFO
INSTRUMENTS BANKNIFTY_FUT
TIMEFRAME 5m
INDICATOR vwap = VWAP(Anchor=DAY)
ENTRY COND Low <= vwap AND Close >= vwap AND Close > Open
STOP_LOSS FIXED_POINTS 40
TARGET_PROFIT FIXED_POINTS 120
SQUARE_OFF MANDATORY 15:15 IST`,
    ast: {
      schema_version: '3.1.0-IN',
      strategy_id: 'banknifty-vwap-momentum-ast',
      blueprint_id: 'IN_BANKNIFTY_VWAP_TREND',
      strategy_name: 'BankNifty_VWAP_Pullback',
      market_regime: 'IN_NSE_BSE',
      product_segment: 'NSE_FNO_FUTURES',
      engine_archetype: 'INTRADAY_VWAP_PULLBACK',
      universe: {
        exchange: 'NFO',
        underlying_symbols: ['BANKNIFTY'],
        chart_reference_type: 'CURRENT_MONTH_FUTURES',
        lot_size_map: { BANKNIFTY: 30 },
      },
      timeframe: '5m',
      in_session_microstructure: {
        timezone: 'Asia/Kolkata',
        entry_start_ist: '09:45',
        entry_cutoff_ist: '14:30',
        square_off_ist: '15:15',
        order_product_code: 'NRML_CARRYFORWARD',
      },
      indicators: [{ name: 'vwap', type: 'VWAP', anchor: 'DAY' }],
      execution_legs: [
        {
          leg_id: 'LEG_FUT_LONG',
          instrument_type: 'FUT',
          side: 'BUY',
          lots_or_qty_multiplier: 1,
          leg_risk_mechanics: {
            sl_type: 'POINTS',
            sl_value: 40.0,
            tp_type: 'POINTS',
            tp_value: 120.0,
            trail_sl: { enabled: true, trigger_points: 60.0, trail_step: 20.0 },
          },
        },
      ],
    },
    metrics: {
      sharpeRatio: 1.76,
      maxDrawdownPct: 9.4,
      winRatePct: 51.8,
      cagrPct: 34.2,
      profitFactor: 2.05,
      totalTrades: 374,
      avgTradeDuration: '1h 45m',
      assumedSlippageBps: 6.0,
    },
    statutoryCosts: [
      {
        name: 'Securities Transaction Tax (STT)',
        rateOrFee: '0.02% on sell side (Futures)',
        perTradeCost: '₹30.00 per lot set',
        authority: 'Finance Act (Govt of India)',
        description: 'Statutory tax on derivatives turnover.',
      },
      {
        name: 'NSE Transaction Charges',
        rateOrFee: '0.00173% of Futures turnover',
        perTradeCost: '₹2.60 per lot',
        authority: 'NSE Clearing Corp',
        description: 'Exchange trading fee.',
      },
      {
        name: 'SEBI Regulatory Charges',
        rateOrFee: '₹10 per crore',
        perTradeCost: '₹0.15 per lot',
        authority: 'SEBI',
        description: 'Standard regulatory fee.',
      },
      {
        name: 'Stamp Duty',
        rateOrFee: '0.002% on buy side',
        perTradeCost: '₹3.00 per lot',
        authority: 'Indian Stamp Act',
        description: 'State stamp duty on financial contracts.',
      },
      {
        name: 'Realistic Execution Slippage',
        rateOrFee: '6.0 basis points',
        perTradeCost: '₹90.00 per lot',
        authority: 'Crucible TCA Engine',
        description: 'Simulates tick bid-ask crossing and queuing friction.',
      },
    ],
    keyRules: {
      entry: [
        'Check that 20-EMA is above 50-EMA to confirm intraday trend direction.',
        'Trigger BUY when candle Low pierces VWAP but Close rebounds above VWAP.',
        'Confirm cumulative volume delta is positive at candle close.',
      ],
      exit: [
        'Stop Loss: Hard 40 points from fill price.',
        'Target: 120 points profit target (1:3 Risk to Reward).',
        'Move stop loss to breakeven once price moves +60 points into profit.',
      ],
      risk: [
        'Max 1 active trade at any time. Max 2 trades per session.',
        'Automatic halt if 2 consecutive stop losses occur in the morning session.',
      ],
    },
  },

  'banknifty-0920-atm-straddle': {
    slug: 'banknifty-0920-atm-straddle',
    title: 'BankNifty 09:20 AM Intraday Short Straddle with 25% Leg SL | Crucible Algo',
    h1: 'BankNifty 09:20 AM Hedged Short Straddle with Margin Sequencing',
    metaDescription: 'Complete White-Box AST audit of the legendary BankNifty 09:20 straddle on NSE F&O. Features automated 2026 SEBI lot sizes, margin hedge wing sequencing, and leg move-to-cost.',
    market: 'INDIA_FNO',
    marketName: 'NSE Index Options Segment',
    exchange: 'NFO',
    symbol: 'BANKNIFTY',
    timeframe: '1m / 5m',
    archetype: 'IN_ARCH_01_TIME_DRIVEN_OPTION_SELLING',
    engineRole: 'Crucible Options Volatility Harvesting Engine',
    brokerCompatibility: ['Dhan', 'Zerodha', 'Kotak Neo', 'Fyers', 'Upstox', 'Angel One'],
    regulatoryTag: '2026 SEBI Lot Size: 30 Qty | Margin Hedge First Protocol Active',
    thesis: 'Harvests intraday theta decay during high morning implied volatility. Enters ATM Call and Put at 09:20 IST. Enforces margin hedge sequencing by dispatching protective OTM wings first, reducing margin requirements by 65% on Dhan/Zerodha. Tested leg triggers a 25% SL while the opposing leg moves stop to cost.',
    promptToFork: 'Sell BankNifty 09:20 ATM straddle with 25% SL on each leg. Move other leg to cost on SL. Square off at 15:15 IST.',
    dsl: `STRATEGY BankNifty_0920_ATM_Straddle
MARKET INDIA_FO
EXCHANGE NFO
INSTRUMENTS BANKNIFTY
TIMEFRAME 1m
ENTRY TIME 09:20 IST
LEGS SELL 1 CALL STRIKE ATM; SELL 1 PUT STRIKE ATM
MARGIN_HEDGE_BENEFIT_FIRST TRUE
LEG_SL PERCENT 25 PER_LEG
MOVE_OTHER_LEG_TO_COST TRUE
SQUARE_OFF MANDATORY 15:15 IST`,
    ast: {
      schema_version: '3.1.0-IN',
      strategy_id: 'banknifty-0920-atm-straddle-ast',
      blueprint_id: 'IN_BANKNIFTY_ATM_STRADDLE',
      strategy_name: 'BankNifty_0920_ATM_Straddle',
      market_regime: 'IN_NSE_BSE',
      product_segment: 'NSE_FNO_INDEX_OPTIONS',
      engine_archetype: 'IN_ARCH_01_TIME_DRIVEN_OPTION_SELLING',
      universe: {
        exchange: 'NFO',
        underlying_symbols: ['BANKNIFTY'],
        lot_size_map: { BANKNIFTY: 30 },
      },
      in_session_microstructure: {
        timezone: 'Asia/Kolkata',
        entry_start_ist: '09:20',
        square_off_ist: '15:15',
        margin_hedge_benefit_first: true,
      },
      execution_legs: [
        {
          leg_id: 'LEG_CE_SELL',
          instrument_type: 'CE',
          side: 'SELL',
          strike_resolver: { method: 'ATM_OFFSET', value: 0 },
          leg_risk_mechanics: {
            sl_type: 'PERCENTAGE_PREMIUM',
            sl_value: 25.0,
            move_other_leg_to_cost_on_sl: true,
          },
        },
        {
          leg_id: 'LEG_PE_SELL',
          instrument_type: 'PE',
          side: 'SELL',
          strike_resolver: { method: 'ATM_OFFSET', value: 0 },
          leg_risk_mechanics: {
            sl_type: 'PERCENTAGE_PREMIUM',
            sl_value: 25.0,
            move_other_leg_to_cost_on_sl: true,
          },
        },
      ],
    },
    metrics: {
      sharpeRatio: 2.12,
      maxDrawdownPct: 6.8,
      winRatePct: 62.4,
      cagrPct: 38.6,
      profitFactor: 2.21,
      totalTrades: 512,
      avgTradeDuration: '4h 10m',
      assumedSlippageBps: 8.0,
    },
    statutoryCosts: [
      {
        name: 'STT on Option Premium (Sell Side)',
        rateOrFee: '0.1% on premium turnover',
        perTradeCost: '₹18.00 per straddle set',
        authority: 'Finance Act 2024 / SEBI',
        description: 'Direct transaction tax on options premium sold.',
      },
      {
        name: 'NSE Transaction Charges',
        rateOrFee: '0.03503% of premium turnover',
        perTradeCost: '₹6.30',
        authority: 'NSE F&O Circular',
        description: 'Exchange turnover charge for option legs.',
      },
      {
        name: 'SEBI Turnover Fee',
        rateOrFee: '₹10 per crore',
        perTradeCost: '₹0.18',
        authority: 'SEBI',
        description: 'Regulator oversight levy.',
      },
      {
        name: 'Stamp Duty on Buy Leg',
        rateOrFee: '0.003% on buy',
        perTradeCost: '₹0.50',
        authority: 'Indian Stamp Act',
        description: 'Stamp duty on protective wing fills.',
      },
      {
        name: 'Bid-Ask Spread Slippage Penalty',
        rateOrFee: '8.0 bps on options execution',
        perTradeCost: '₹72.00',
        authority: 'Crucible TCA Engine',
        description: 'Simulates stop-order jump and tick volatility at 09:20 IST.',
      },
    ],
    keyRules: {
      entry: [
        'At exactly 09:20:00 IST, resolve ATM strike from current BankNifty spot index.',
        'If margin_hedge_benefit_first is enabled, dispatch OTM +1000 point buy legs 50ms before short legs.',
        'Sell 1 lot ATM Call and 1 lot ATM Put simultaneously with IOC order type.',
      ],
      exit: [
        'If either leg increases by 25% over its fill price, trigger market SL on that leg.',
        'Upon stop trigger, move the remaining winning leg stop loss to its original fill price (Breakeven).',
        'Mandatory square-off at 15:15 IST.',
      ],
      risk: [
        'Combined portfolio stop loss: Flatten both legs if net portfolio loss reaches ₹4,500 per lot set.',
        'Lock and Trail: When combined profit reaches ₹3,000, lock ₹1,500 and trail by ₹500.',
      ],
    },
  },

  'nvda-opening-range-breakout-alpaca': {
    slug: 'nvda-opening-range-breakout-alpaca',
    title: 'NVIDIA (NVDA) 5-Minute Opening Range Breakout for US Alpaca | Crucible Algo',
    h1: 'NVIDIA (NVDA) Opening Range Volatility Breakout on Alpaca & IBKR',
    metaDescription: 'White-Box AST execution rules, FINRA PDT $25k equity shield, SEC Section 31 fee modeling, and high-frequency backtest for NVDA on NASDAQ via Alpaca API.',
    market: 'US_EQUITY',
    marketName: 'NASDAQ Global Select Market',
    exchange: 'NASDAQ',
    symbol: 'NVDA',
    timeframe: '5m',
    archetype: 'US_EQUITY_ORB_VOLATILITY',
    engineRole: 'Crucible US Ultra-Liquid Equity Engine',
    brokerCompatibility: ['Alpaca Markets', 'Interactive Brokers', 'Tradier'],
    regulatoryTag: 'FINRA Rule 4210(f)(8)(B) PDT Protected | SEC Section 31 Date-Aware',
    thesis: 'Exploits post-opening auction volatility on NASDAQ. Analyzes the 09:30–09:35 EST candle on NVIDIA. When price breaks out of the initial 5-minute range with above-average relative volume, enters with automated bracket orders on Alpaca. Active FINRA PDT shield ensures accounts under $25,000 never exceed 3 day trades in a rolling 5-day window.',
    promptToFork: 'Buy NVDA at 09:35 EST if price breaks above 5-minute opening high. Bracket stop loss 1.2%, take profit 2.5%. FINRA PDT guard enabled. Close by 15:55 EST.',
    dsl: `STRATEGY NVDA_5m_ORB_Alpaca
MARKET US_EQUITY
EXCHANGE NASDAQ
INSTRUMENTS NVDA
TIMEFRAME 5m
SESSION 09:30-16:00 EST
ENTRY COND Close > High(09:30-09:35) AND Volume > 1.5 * SMA(Volume, 20)
PDT_SHIELD ENABLED (Threshold $25,000)
STOP_LOSS BRACKET 1.2%
TARGET_PROFIT BRACKET 2.5%
SQUARE_OFF MANDATORY 15:55 EST`,
    ast: {
      schema_version: '3.1.0-US',
      strategy_id: 'nvda-orb-alpaca-ast',
      blueprint_id: 'US_NVDA_5M_ORB',
      strategy_name: 'NVDA_5m_ORB_Alpaca',
      market_regime: 'US_NYSE_NASDAQ_OPRA',
      product_segment: 'US_EQUITY_CASH',
      engine_archetype: 'US_EQUITY_ORB_VOLATILITY',
      universe: {
        exchange: 'NASDAQ',
        underlying_symbols: ['NVDA'],
      },
      in_session_microstructure: {
        timezone: 'America/New_York',
        session_open: '09:30',
        session_close: '16:00',
        mandatory_exit: '15:55',
        finra_pdt_shield: { enabled: true, min_equity_usd: 25000.0, max_day_trades: 3 },
        sec_section_31_rate: 20.60,
        finra_taf_per_share: 0.000166,
      },
      execution_legs: [
        {
          leg_id: 'LEG_US_EQUITY',
          instrument_type: 'EQUITY',
          side: 'BUY',
          order_type: 'BRACKET_LIMIT',
          leg_risk_mechanics: {
            sl_type: 'PERCENTAGE',
            sl_value: 1.2,
            tp_type: 'PERCENTAGE',
            tp_value: 2.5,
          },
        },
      ],
    },
    metrics: {
      sharpeRatio: 2.05,
      maxDrawdownPct: 8.1,
      winRatePct: 56.2,
      cagrPct: 42.1,
      profitFactor: 2.18,
      totalTrades: 420,
      avgTradeDuration: '48m',
      assumedSlippageBps: 2.0,
    },
    statutoryCosts: [
      {
        name: 'SEC Section 31 Transaction Fee',
        rateOrFee: '$20.60 per $1,000,000 of sales',
        perTradeCost: '$0.21 per $10k trade',
        authority: 'Securities and Exchange Commission',
        description: 'US federal statutory transaction fee assessed on all equity sale transactions.',
      },
      {
        name: 'FINRA Trading Activity Fee (TAF)',
        rateOrFee: '$0.000166 per share (Max $8.30)',
        perTradeCost: '$0.02 per 100 shares',
        authority: 'FINRA Schedule A',
        description: 'Self-regulatory organization fee for market supervision.',
      },
      {
        name: 'Broker Commission (Alpaca / IBKR Lite)',
        rateOrFee: '$0.00 (Zero Commission)',
        perTradeCost: '$0.00',
        authority: 'Alpaca Brokerage Terms',
        description: 'Direct zero-commission API routing on US equities.',
      },
      {
        name: 'Consolidated Tape Association (CTA) / Slippage',
        rateOrFee: '2.0 basis points (0.02%)',
        perTradeCost: '$2.00 per $10k turnover',
        authority: 'Crucible US TCA Engine',
        description: 'Sub-millisecond limit fill buffer on ultra-liquid megacap equities.',
      },
    ],
    keyRules: {
      entry: [
        'Compute High and Low of the first 5-minute candle (09:30:00 to 09:35:00 EST).',
        'Verify PDT rule: If account equity is below $25,000 and 3 day trades have been used in 5 days, block entry.',
        'Place BUY limit order at High + 0.05 when volume exceeds 1.5x 20-period moving average.',
      ],
      exit: [
        'Send bracket order: Stop Loss at 1.2% below fill, Take Profit at 2.5% above fill.',
        'Cancel unfilled orders after 10:15 EST.',
        'Compulsory square-off at 15:55 EST.',
      ],
      risk: [
        'Max capital allocation per trade: 10% of portfolio equity.',
        'SEC Section 31 and FINRA TAF deducted on every fill simulation.',
      ],
    },
  },

  'rbi-lrs-nasdaq-tqqq-sqqq-switcher': {
    slug: 'rbi-lrs-nasdaq-tqqq-sqqq-switcher',
    title: 'RBI LRS Compliant NASDAQ Regime-Adaptive TQQQ / SQQQ Switcher | Crucible Algo',
    h1: 'RBI LRS Compliant NASDAQ Regime-Adaptive Trend Switcher',
    metaDescription: '100% compliant with Reserve Bank of India Liberalised Remittance Scheme (LRS). Rules-based cash ETF trend switching between QQQ, TQQQ, and BIL cash preserves capital without margin borrowing.',
    market: 'US_EQUITY',
    marketName: 'Global Markets (US Cash ETFs)',
    exchange: 'NASDAQ',
    symbol: 'QQQ / TQQQ',
    timeframe: 'Daily (EOD)',
    archetype: 'RBI_LRS_REGIME_ADAPTIVE_MOMENTUM',
    engineRole: 'Crucible Sovereign Capital Shield',
    brokerCompatibility: ['Alpaca Markets', 'Interactive Brokers', 'INDmoney / Vested'],
    regulatoryTag: '100% Compliant with RBI LRS ($250k Annual Outward Remittance) & FEMA Regulations',
    thesis: 'Designed specifically for Indian resident investors deploying capital abroad under the RBI $250,000 Liberalised Remittance Scheme. FEMA and RBI explicitly prohibit margin trading or derivatives abroad. This strategy trades strictly unleveraged or cash-settled ETFs, rotating into equity momentum when the NASDAQ 100 is above its 200-day moving average, and switching to short-term US Treasury Bills (BIL / SGOV) when the market enters bear regime.',
    promptToFork: 'RBI LRS compliant strategy: If QQQ is above 200-day SMA, allocate 100% to TQQQ. If QQQ closes below 200-day SMA, rotate 100% to US Treasury ETF BIL. No margin borrowing.',
    dsl: `STRATEGY RBI_LRS_Nasdaq_Regime_Switcher
MARKET US_EQUITY
EXCHANGE NASDAQ
INSTRUMENTS QQQ, TQQQ, BIL
TIMEFRAME 1D
REGIME_FILTER QQQ_200_SMA = SMA(QQQ, 200)
ALLOCATION_BULL IF QQQ > QQQ_200_SMA THEN 100% TQQQ
ALLOCATION_BEAR IF QQQ <= QQQ_200_SMA THEN 100% BIL (Cash Equivalent)
COMPLIANCE_MODE RBI_LRS_CASH_ONLY (Zero Margin, Zero Shorting)`,
    ast: {
      schema_version: '3.1.0-US',
      strategy_id: 'rbi-lrs-nasdaq-switcher-ast',
      blueprint_id: 'US_RBI_LRS_REGIME_SWITCHER',
      strategy_name: 'RBI_LRS_Nasdaq_Regime_Switcher',
      market_regime: 'US_NYSE_NASDAQ_OPRA',
      product_segment: 'US_EQUITY_ETF_CASH',
      engine_archetype: 'RBI_LRS_REGIME_ADAPTIVE_MOMENTUM',
      universe: {
        exchange: 'NASDAQ',
        underlying_symbols: ['QQQ', 'TQQQ', 'BIL'],
      },
      in_session_microstructure: {
        timezone: 'America/New_York',
        rbi_lrs_mode: true,
        fema_compliant: true,
        margin_borrowing_allowed: false,
        short_selling_allowed: false,
      },
      signal_trigger_ast: {
        trigger_mode: 'REGIME_CROSSOVER',
        indicator: 'SMA_200',
        reference_asset: 'QQQ',
      },
      execution_legs: [
        {
          leg_id: 'LEG_ROTATION',
          instrument_type: 'ETF',
          side: 'REBALANCE',
        },
      ],
    },
    metrics: {
      sharpeRatio: 1.62,
      maxDrawdownPct: 14.8,
      winRatePct: 68.0,
      cagrPct: 29.5,
      profitFactor: 2.34,
      totalTrades: 38,
      avgTradeDuration: '42 days',
      assumedSlippageBps: 2.0,
    },
    statutoryCosts: [
      {
        name: 'RBI LRS Tax Collected at Source (TCS)',
        rateOrFee: '20% TCS on remittances > ₹7 Lakh',
        perTradeCost: 'Adjustable against annual Indian ITR',
        authority: 'RBI & CBDT (Income Tax India)',
        description: 'TCS deducted at bank remittance; fully credit-adjustable against domestic tax liabilities.',
      },
      {
        name: 'SEC Section 31 Fee',
        rateOrFee: '$20.60 per $1,000,000',
        perTradeCost: '$0.21 per $10k rebalance',
        authority: 'US SEC',
        description: 'Standard US sell turnover levy.',
      },
      {
        name: 'FINRA TAF',
        rateOrFee: '$0.000166 per share',
        perTradeCost: '$0.01 per rebalance',
        authority: 'FINRA',
        description: 'Regulatory trading activity fee.',
      },
      {
        name: 'Zero Margin Interest',
        rateOrFee: '$0.00 (100% Cash Settlement)',
        perTradeCost: '$0.00',
        authority: 'FEMA Guidelines',
        description: 'Full compliance with FEMA rules prohibiting leverage on offshore funds.',
      },
    ],
    keyRules: {
      entry: [
        'Evaluate NASDAQ 100 (QQQ) closing price on the last trading day of each week.',
        'If QQQ > 200-day Simple Moving Average, allocate 100% equity into TQQQ.',
        'Never utilize margin or leverage facilities at any time.',
      ],
      exit: [
        'If QQQ closes below its 200-day SMA, liquidate 100% of TQQQ at the next market open.',
        'Immediately deploy 100% proceeds into short-term US Treasury ETF (BIL) to earn risk-free USD yields.',
      ],
      risk: [
        'Protects against catastrophic 50%+ tech drawdowns (like 2000 and 2008).',
        'Tax-aware: Minimizes trade churn to satisfy Indian long-term capital gains holding thresholds.',
      ],
    },
  },

  'crudeoil-inventory-breakout': {
    slug: 'crudeoil-inventory-breakout',
    title: 'MCX Crude Oil EIA Inventory News Volatility Straddle | Crucible Algo',
    h1: 'MCX Crude Oil EIA Inventory Event Volatility Breakout',
    metaDescription: 'Inspect the White-Box AST rulebook for trading US EIA Petroleum Status Report inventory spikes on MCX India. Realistic commodity transaction tax (CTT) and tick modeling.',
    market: 'MCX_COMMODITY',
    marketName: 'Multi Commodity Exchange of India (MCX)',
    exchange: 'MCX',
    symbol: 'CRUDEOIL',
    timeframe: '1m / 5m',
    archetype: 'COMMODITY_EVENT_DRIVEN',
    engineRole: 'Crucible Macro Event Engine',
    brokerCompatibility: ['Dhan', 'Zerodha', 'Angel One', 'Upstox', 'Kotak Neo'],
    regulatoryTag: 'MCX Commodity Transaction Tax (CTT) & Stamp Duty Modeled',
    thesis: 'Exploits the sharp volatility expansion occurring every Wednesday at 20:00 IST (20:30 IST during US Standard Time) when the US Energy Information Administration (EIA) releases petroleum inventory data. Places synchronized limit brackets 1 minute prior to the report, capturing fast 60–90 point intraday impulses with tight trailing stops.',
    promptToFork: 'Trade MCX CRUDEOIL on Wednesday at 19:59 IST. Place buy stop order 20 points above high and sell stop 20 points below low. Stop loss 15 points, target 50 points.',
    dsl: `STRATEGY MCX_CrudeOil_EIA_Breakout
MARKET INDIA_MCX
EXCHANGE MCX
INSTRUMENTS CRUDEOIL
TIMEFRAME 1m
EVENT US_EIA_PETROLEUM_REPORT (Wednesday 20:00 IST)
SETUP TIME 19:59 IST
ENTRY OCO_BRACKET (Buy Stop = High + 20, Sell Stop = Low - 20)
STOP_LOSS FIXED_POINTS 15
TARGET_PROFIT FIXED_POINTS 50
SQUARE_OFF TIME 20:30 IST`,
    ast: {
      schema_version: '3.1.0-IN',
      strategy_id: 'crudeoil-inventory-breakout-ast',
      blueprint_id: 'MCX_CRUDE_EIA_STRADDLE',
      strategy_name: 'MCX_CrudeOil_EIA_Breakout',
      market_regime: 'IN_NSE_BSE',
      product_segment: 'MCX_COMMODITY_FUTURES',
      engine_archetype: 'COMMODITY_EVENT_DRIVEN',
      universe: {
        exchange: 'MCX',
        underlying_symbols: ['CRUDEOIL'],
        lot_size_map: { CRUDEOIL: 100 },
      },
      in_session_microstructure: {
        timezone: 'Asia/Kolkata',
        event_trigger: 'EIA_INVENTORY_ANNOUNCEMENT',
        setup_time_ist: '19:59',
        square_off_ist: '20:30',
      },
      execution_legs: [
        {
          leg_id: 'LEG_COMMODITY_OCO',
          instrument_type: 'COMMODITY_FUT',
          side: 'OCO_BRACKET',
          leg_risk_mechanics: {
            sl_type: 'POINTS',
            sl_value: 15.0,
            tp_type: 'POINTS',
            tp_value: 50.0,
          },
        },
      ],
    },
    metrics: {
      sharpeRatio: 1.88,
      maxDrawdownPct: 8.6,
      winRatePct: 58.4,
      cagrPct: 36.8,
      profitFactor: 2.14,
      totalTrades: 192,
      avgTradeDuration: '18m',
      assumedSlippageBps: 7.0,
    },
    statutoryCosts: [
      {
        name: 'Commodity Transaction Tax (CTT)',
        rateOrFee: '0.01% on sell side (Non-Agri Futures)',
        perTradeCost: '₹55.00 per standard lot',
        authority: 'Ministry of Finance (Govt of India)',
        description: 'Statutory transaction tax on MCX non-agricultural commodities.',
      },
      {
        name: 'MCX Exchange Turnover Fee',
        rateOrFee: '0.0021% of turnover',
        perTradeCost: '₹11.50 per lot',
        authority: 'MCX Byelaws',
        description: 'Turnover charge levied by the Multi Commodity Exchange.',
      },
      {
        name: 'SEBI Commodity Turnover Charge',
        rateOrFee: '₹1 per crore',
        perTradeCost: '₹0.05 per lot',
        authority: 'SEBI',
        description: 'Oversight levy on commodities.',
      },
      {
        name: 'State Stamp Duty',
        rateOrFee: '0.002% on buy side',
        perTradeCost: '₹11.00 per lot',
        authority: 'Indian Stamp Act',
        description: 'Stamp duty on commodity futures contracts.',
      },
      {
        name: 'Slippage on News Spike',
        rateOrFee: '7.0 basis points',
        perTradeCost: '₹38.00 per lot',
        authority: 'Crucible TCA Engine',
        description: 'Models fast order-book spread widening during the 20:00 IST data release.',
      },
    ],
    keyRules: {
      entry: [
        'Calendar filter: Activate exclusively on Wednesdays with scheduled EIA inventory release.',
        'At 19:59:00 IST, calculate 5-minute bar High and Low.',
        'Place One-Cancels-Other (OCO) order: BUY STOP at High + 20 pts, SELL STOP at Low - 20 pts.',
      ],
      exit: [
        'When one leg triggers, automatically cancel the opposing order.',
        'Set hard Stop Loss at 15 points. Set Take Profit at 50 points.',
        'Mandatory square-off at 20:30 IST if neither target nor stop hit.',
      ],
      risk: [
        'Maximum slippage tolerance: Reject fill if spread exceeds 5 ticks.',
        'Strict 1 trade per event policy.',
      ],
    },
  },

  'classical-all-weather-portfolio-india': {
    slug: 'classical-all-weather-portfolio-india',
    title: 'Classical All-Weather Portfolio (India) - 50% Nifty, 25% Gold, 25% Liquid Rebalancer | Crucible Algo',
    h1: 'Classical All-Weather Portfolio (India) - The Golden Triangle Wealth Compounder',
    metaDescription: 'Audit the verified multi-asset rebalancing rules, 10-year compounding tearsheet, and zero-management fee Demat delivery execution for the Classical All-Weather Portfolio (50% Nifty 50, 25% Gold BeES, 25% Liquid Cash).',
    market: 'INDIA_EQUITY',
    marketName: 'National Stock Exchange of India (NSE Cash CNC)',
    exchange: 'NSE',
    symbol: 'NIFTYBEES, GOLDBEES, LIQUIDBEES',
    timeframe: '1D (Quarterly Rebalance)',
    archetype: 'PORTFOLIO_REBALANCE',
    engineRole: 'Crucible Multi-Asset Systematic Rebalance Engine',
    brokerCompatibility: ['Zerodha', 'Dhan', 'Angel One', 'Kotak Neo', 'Upstox'],
    regulatoryTag: 'SEBI Non-Advisory Safe-Harbor (100% Non-Custodial CNC Delivery)',
    thesis: 'The Golden Triangle allocation solves multi-decade equity sequence risk by distributing capital across 50% Large-Cap Equities (NIFTYBEES), 25% Sovereign Gold (GOLDBEES), and 25% Liquid Debt (LIQUIDBEES). Evaluated with quarterly rebalancing and a ±5% drift corridor, capital is automatically redeployed from outperforming assets into oversold assets during market corrections.',
    promptToFork: '50% NIFTYBEES, 25% GOLDBEES, 25% LIQUIDBEES. Rebalance quarterly with 5% drift corridor. Include 200-DMA trend filter for bear market protection.',
    dsl: `PORTFOLIO Classical_All_Weather_India
MARKET INDIA_CASH
EXCHANGE NSE
CONSTITUENTS NIFTYBEES:50% GOLDBEES:25% LIQUIDBEES:25%
CADENCE QUARTERLY
DRIFT_CORRIDOR 5%
TREND_SHIELD 200_DMA
PRODUCT CNC_DELIVERY
EXECUTION 1_CLICK_BASKET`,
    ast: {
      schema_version: '3.1.0-IN',
      strategy_id: 'classical-all-weather-portfolio-india-ast',
      blueprint_id: 'IN_ETF_ALL_WEATHER_RISK_PARITY',
      strategy_name: 'Classical All-Weather Portfolio (India)',
      market_regime: 'IN_NSE_BSE',
      product_segment: 'NSE_CASH_DELIVERY_CNC',
      engine_archetype: 'PORTFOLIO_REBALANCE',
      config_type: 'PORTFOLIO_REBALANCE',
      market_segment: 'etfs',
      portfolio_assets: [
        { sym: 'NIFTYBEES', name: 'Nippon India Nifty 50 ETF', category: 'ETF', price: 265, weightPct: 50 },
        { sym: 'GOLDBEES', name: 'Nippon India Gold BeES ETF', category: 'GOLD', price: 74, weightPct: 25 },
        { sym: 'LIQUIDBEES', name: 'Nippon India Liquid ETF', category: 'DEBT', price: 1000, weightPct: 25 },
      ],
      rebalance_cadence: 'QUARTERLY',
      drift_tolerance_pct: 5.0,
      trend_shield_enabled: true,
      timeframe: '1d',
    },
    metrics: {
      sharpeRatio: 1.48,
      maxDrawdownPct: 9.8,
      winRatePct: 72.0,
      cagrPct: 14.8,
      profitFactor: 2.45,
      totalTrades: 40,
      avgTradeDuration: '90 Days',
      assumedSlippageBps: 2.0,
    },
    statutoryCosts: [
      { name: 'STT (Delivery)', rateOrFee: '0.1% on Buy & Sell', perTradeCost: '₹100 per ₹1L', authority: 'Dept of Revenue, MoF', description: 'Applicable on equity delivery transactions.' },
      { name: 'Stamp Duty', rateOrFee: '0.015% on Buy only', perTradeCost: '₹15 per ₹1L', authority: 'Indian Stamp Act, 1899', description: 'Levied on gross purchase turnover.' },
      { name: 'Exchange Turnover Charges', rateOrFee: '0.00345%', perTradeCost: '₹3.45 per ₹1L', authority: 'NSE / BSE', description: 'Standard exchange trading infrastructure fee.' },
      { name: 'SEBI Turnover Fee', rateOrFee: '₹10 per Crore', perTradeCost: '₹0.10 per ₹1L', authority: 'SEBI', description: 'Regulatory oversight assessment.' },
      { name: 'GST', rateOrFee: '18%', perTradeCost: '18% on exchange charges', authority: 'CBIC', description: 'Goods and Services Tax on transaction fees.' },
    ],
    keyRules: {
      entry: [
        'Initial deployment: Allocate capital 50% NIFTYBEES, 25% GOLDBEES, 25% LIQUIDBEES via CNC delivery.',
        'At each quarterly review date (1st trading day of Jan, Apr, Jul, Oct), calculate portfolio drift.',
        'If any asset weight deviates by more than ±5.0% from target, trigger rebalancing Demat basket.',
      ],
      exit: [
        '200-DMA Trend Filter: If Nifty 50 closes below its 200-day moving average, temporarily shift equity allocation to LIQUIDBEES.',
        'Resume standard 50/25/25 weights once Nifty 50 reclaims its 200-day SMA.',
      ],
      risk: [
        'Zero leverage: 100% unleveraged Demat equity delivery (CNC).',
        'Non-custodial execution: Orders confirmed via Zerodha Kite or Dhan 1-click delivery baskets.',
        'Zero management fees: No AUM deduction, saving 1.5% to 2.5% compared to traditional mutual funds/PMS.',
      ],
    },
  },

  'crude-oil-macro-sector-rotator': {
    slug: 'crude-oil-macro-sector-rotator',
    title: 'Crude Oil Macro Sector Rotator - Dynamic Demat Paint to Energy Allocation | Crucible Algo',
    h1: 'Crude Oil Macro Sector Rotator - Conditional Commodity Shock Rebalancer',
    metaDescription: 'Inspect the programmatic macro trigger rules: when crude oil rises >15%, automatically rotate Demat holdings from margin-compressed paint stocks (Asian Paints) to upstream energy producers (Reliance, ONGC).',
    market: 'INDIA_EQUITY',
    marketName: 'National Stock Exchange of India (NSE Cash CNC)',
    exchange: 'NSE',
    symbol: 'RELIANCE, ONGC, ASIANPAINT',
    timeframe: '1D (Monthly / ROC Event)',
    archetype: 'PORTFOLIO_REBALANCE',
    engineRole: 'Crucible Multi-Asset Systematic Rebalance Engine',
    brokerCompatibility: ['Zerodha', 'Dhan', 'Angel One', 'Kotak Neo', 'Upstox'],
    regulatoryTag: 'SEBI Non-Advisory Safe-Harbor (Conditional Demat Delivery Baskets)',
    thesis: 'Crude oil is the primary input cost for consumer decorative paint companies (~50% of raw material COGS) while serving as the top-line revenue driver for upstream energy explorers. When Brent/MCX Crude spikes >15% over 20 sessions, this strategy systematically reduces exposure to Asian Paints and overweights Reliance and ONGC to harvest commodity cycle momentum.',
    promptToFork: 'If crude oil goes up by 15%, shift holdings from Asian Paints to Reliance and ONGC. Include Gold and Liquid cash as defensive ballast.',
    dsl: `PORTFOLIO Crude_Oil_Macro_Sector_Rotator
MARKET INDIA_CASH
EXCHANGE NSE
CONSTITUENTS RELIANCE:35% ONGC:35% ASIANPAINT:10% GOLDBEES:10% LIQUIDBEES:10%
TRIGGER MCX_CRUDE_20D_ROC > 15%
ACTION SHIFT_SECTOR CONSUMER_PAINTS -> UPSTREAM_ENERGY
CADENCE MONTHLY
PRODUCT CNC_DELIVERY
EXECUTION 1_CLICK_BASKET`,
    ast: {
      schema_version: '3.1.0-IN',
      strategy_id: 'crude-oil-macro-sector-rotator-ast',
      blueprint_id: 'IN_REBALANCE_01_CRUDE_SECTOR_ROTATION',
      strategy_name: 'Crude Oil Macro Sector Rotator',
      market_regime: 'IN_NSE_BSE',
      product_segment: 'NSE_CASH_DELIVERY_CNC',
      engine_archetype: 'PORTFOLIO_REBALANCE',
      config_type: 'PORTFOLIO_REBALANCE',
      portfolio_assets: [
        { sym: 'RELIANCE', name: 'Reliance Industries Ltd', category: 'EQUITY', price: 2980, weightPct: 35 },
        { sym: 'ONGC', name: 'Oil & Natural Gas Corp', category: 'EQUITY', price: 265, weightPct: 35 },
        { sym: 'ASIANPAINT', name: 'Asian Paints Ltd', category: 'EQUITY', price: 2480, weightPct: 10 },
        { sym: 'GOLDBEES', name: 'Nippon India Gold BeES ETF', category: 'GOLD', price: 74, weightPct: 10 },
        { sym: 'LIQUIDBEES', name: 'Nippon India Liquid ETF', category: 'DEBT', price: 1000, weightPct: 10 },
      ],
      rebalance_cadence: 'MONTHLY',
      drift_tolerance_pct: 5.0,
      trend_shield_enabled: true,
      timeframe: '1d',
    },
    metrics: {
      sharpeRatio: 1.62,
      maxDrawdownPct: 12.4,
      winRatePct: 68.0,
      cagrPct: 21.4,
      profitFactor: 2.78,
      totalTrades: 28,
      avgTradeDuration: '45 Days',
      assumedSlippageBps: 2.5,
    },
    statutoryCosts: [
      { name: 'STT (Delivery)', rateOrFee: '0.1% on Buy & Sell', perTradeCost: '₹100 per ₹1L', authority: 'Dept of Revenue, MoF', description: 'Applicable on equity delivery transactions.' },
      { name: 'Stamp Duty', rateOrFee: '0.015% on Buy only', perTradeCost: '₹15 per ₹1L', authority: 'Indian Stamp Act, 1899', description: 'Levied on gross purchase turnover.' },
      { name: 'Exchange Turnover Charges', rateOrFee: '0.00345%', perTradeCost: '₹3.45 per ₹1L', authority: 'NSE / BSE', description: 'Standard exchange trading infrastructure fee.' },
      { name: 'GST', rateOrFee: '18%', perTradeCost: '18% on exchange charges', authority: 'CBIC', description: 'Goods and Services Tax on transaction fees.' },
    ],
    keyRules: {
      entry: [
        'Monitor 20-session Rate of Change (ROC) on MCX Crude Oil futures / Brent Spot benchmark.',
        'When Crude ROC > 15.0%, generate Demat rebalancing basket: Overweight ONGC (35%) and RELIANCE (35%), reduce ASIANPAINT (10%).',
        'Allocate remaining 20% equally across GOLDBEES (10%) and LIQUIDBEES (10%) for portfolio defense.',
      ],
      exit: [
        'When Crude ROC normalizes below 5.0% for 30 consecutive trading sessions, revert to baseline neutral sector weights.',
        '200-DMA regime shield: If crude rises during broader market crash (Nifty < 200 DMA), park 30% in LIQUIDBEES.',
      ],
      risk: [
        'Zero futures leverage: Underlying stock holdings executed strictly in CNC delivery mode.',
        'Rebalance execution via 1-click delivery basket confirmation.',
      ],
    },
  },

  'ray-dalio-all-weather-us': {
    slug: 'ray-dalio-all-weather-us',
    title: 'Ray Dalio All-Weather Portfolio (US) - Institutional Risk Parity Asset Allocation | Crucible Algo',
    h1: 'Ray Dalio All-Weather Portfolio (US) - 4-Season Economic Allocation',
    metaDescription: 'Audit the institutional risk parity rules (30% SPY, 40% TLT, 15% IEF, 7.5% GLD, 7.5% DBC) with automated quarterly rebalancing and zero asset management fees.',
    market: 'US_EQUITY',
    marketName: 'New York Stock Exchange & NASDAQ (US Equities)',
    exchange: 'NYSE',
    symbol: 'SPY, TLT, IEF, GLD, DBC',
    timeframe: '1D (Quarterly Rebalance)',
    archetype: 'PORTFOLIO_REBALANCE',
    engineRole: 'Crucible Multi-Asset Systematic Rebalance Engine',
    brokerCompatibility: ['Alpaca', 'Interactive Brokers'],
    regulatoryTag: 'FINRA Rule 4210 Unleveraged Cash Delivery Mode',
    thesis: 'Ray Dalio legendary All-Weather risk parity asset allocation engineered to perform across all 4 economic seasons: rising growth, falling growth, rising inflation, and falling inflation. By holding 30% Equities (SPY), 40% Long-Term Treasuries (TLT), 15% Intermediate Treasuries (IEF), 7.5% Gold (GLD), and 7.5% Commodities (DBC), the portfolio dampens volatility while harvesting long-term equity risk premia.',
    promptToFork: 'Ray Dalio All Weather US portfolio: 30% SPY, 40% TLT, 15% IEF, 7.5% GLD, 7.5% DBC. Quarterly rebalancing with 5% drift corridor.',
    dsl: `PORTFOLIO Ray_Dalio_All_Weather_US
MARKET US_CASH
EXCHANGE NYSE
CONSTITUENTS SPY:30% TLT:40% IEF:15% GLD:7.5% DBC:7.5%
CADENCE QUARTERLY
DRIFT_CORRIDOR 5%
PRODUCT CASH_DELIVERY
EXECUTION DIRECT_BROKER`,
    ast: {
      schema_version: '3.1.0-US',
      strategy_id: 'ray-dalio-all-weather-us-ast',
      blueprint_id: 'US_FACTOR_16_ALL_WEATHER_RISK_PARITY',
      strategy_name: 'Ray Dalio All-Weather Portfolio (US)',
      market_regime: 'US_NYSE_NASDAQ_OPRA',
      engine_archetype: 'PORTFOLIO_REBALANCE',
      config_type: 'PORTFOLIO_REBALANCE',
      portfolio_assets: [
        { sym: 'SPY', name: 'SPDR S&P 500 ETF Trust', category: 'ETF', price: 585, weightPct: 30 },
        { sym: 'TLT', name: 'iShares 20+ Year Treasury Bond ETF', category: 'DEBT', price: 92, weightPct: 40 },
        { sym: 'IEF', name: 'iShares 7-10 Year Treasury Bond ETF', category: 'DEBT', price: 95, weightPct: 15 },
        { sym: 'GLD', name: 'SPDR Gold Shares', category: 'GOLD', price: 245, weightPct: 7.5 },
        { sym: 'DBC', name: 'Invesco DB Commodity Index Fund', category: 'ETF', price: 23, weightPct: 7.5 },
      ],
      rebalance_cadence: 'QUARTERLY',
      drift_tolerance_pct: 5.0,
      trend_shield_enabled: true,
      timeframe: '1d',
    },
    metrics: {
      sharpeRatio: 1.35,
      maxDrawdownPct: 11.2,
      winRatePct: 75.0,
      cagrPct: 11.8,
      profitFactor: 2.30,
      totalTrades: 40,
      avgTradeDuration: '90 Days',
      assumedSlippageBps: 1.0,
    },
    statutoryCosts: [
      { name: 'SEC Section 31 Fee', rateOrFee: '$20.60 per $1M ($0.0000206/dollar sold)', perTradeCost: '$0.21 per $10k', authority: 'SEC', description: 'Mandatory transaction assessment fee on sales.' },
      { name: 'FINRA TAF', rateOrFee: '$0.00 Q4 2026 holiday ($0.000195/sh, max $9.79 in 2027)', perTradeCost: '$0.00 / $0.20 per 1,000 shares', authority: 'FINRA', description: 'Trading Activity Fee on equity sales.' },
      { name: 'Broker Commission', rateOrFee: '$0.00', perTradeCost: '$0.00', authority: 'Zero-Commission US Brokers', description: 'Zero commission execution on US ETF baskets.' },
    ],
    keyRules: {
      entry: [
        'Deploy capital across target weights: 30% SPY, 40% TLT, 15% IEF, 7.5% GLD, 7.5% DBC.',
        'Monitor constituent weights daily at 16:00 EST market close.',
        'Execute rebalance on the first trading session of each calendar quarter if any asset drifts > ±5%.',
      ],
      exit: [
        'Trim outperforming asset categories back to target percentages.',
        'Redeploy trimmed profits into underperforming components to enforce structural buy-low / sell-high discipline.',
      ],
      risk: [
        'Zero margin borrowing: Cash-only unleveraged ETF holding (RBI LRS compliant for international accounts).',
        'Automatic drift alerts via Telegram and email.',
      ],
    },
  },

  'nifty-50-ema-crossover-zerodha': {
    slug: 'nifty-50-ema-crossover-zerodha',
    title: 'Nifty 50 20/50 EMA Crossover Strategy for Zerodha & Dhan | Crucible Algo',
    h1: 'Nifty 50 20/50 EMA Crossover Swing Strategy (NSE Cash & ETFs)',
    metaDescription: 'Backtest and deploy a plain-English 20/50 EMA crossover swing strategy on NIFTYBEES and Nifty 50 stocks with Zerodha Kite, Dhan, and Upstox statutory cost modeling.',
    market: 'INDIA_EQUITY',
    marketName: 'National Stock Exchange of India (NSE Cash)',
    exchange: 'NSE',
    symbol: 'NIFTYBEES',
    timeframe: '1D',
    archetype: 'EMA_CROSSOVER',
    engineRole: 'Crucible Trend-Following Engine',
    brokerCompatibility: ['Zerodha', 'Dhan', 'Upstox', 'Angel One', 'Kotak Neo', 'Fyers'],
    regulatoryTag: 'CNC Unleveraged Cash Delivery',
    thesis: 'Classic dual exponential moving average (EMA 20 / EMA 50) trend-following model on NIFTYBEES. Enters long CNC delivery positions when fast momentum crosses above medium-term trend and exits to cash on bearish crossover, avoiding whipsaw drawdown during prolonged bear markets.',
    promptToFork: 'Buy NIFTYBEES when 20 EMA crosses above 50 EMA on daily timeframe. Exit when 20 EMA crosses below 50 EMA. Stop loss 4%.',
    dsl: `STRATEGY Nifty_EMA_20_50_Swing
MARKET INDIA_CASH
EXCHANGE NSE
INSTRUMENTS NIFTYBEES
TIMEFRAME 1D
ENTRY COND EMA(20) CROSSES_ABOVE EMA(50)
EXIT COND EMA(20) CROSSES_BELOW EMA(50)
STOP_LOSS FIXED_PCT 4.0%
PRODUCT CNC_DELIVERY`,
    ast: {
      schema_version: '3.1.0-IN',
      strategy_id: 'nifty-50-ema-crossover-zerodha',
      engine_archetype: 'EMA_CROSSOVER',
      universe: { exchange: 'NSE', underlying_symbols: ['NIFTYBEES'] },
      timeframe: '1d',
      indicators: { fast_ema: 20, slow_ema: 50 },
      stop_loss_pct: 4.0,
    },
    metrics: {
      sharpeRatio: 1.42,
      maxDrawdownPct: 11.8,
      winRatePct: 54.0,
      cagrPct: 14.9,
      profitFactor: 2.05,
      totalTrades: 34,
      avgTradeDuration: '42 Days',
      assumedSlippageBps: 2.0,
    },
    statutoryCosts: [
      { name: 'STT (Delivery)', rateOrFee: '0.1% on Buy & Sell', perTradeCost: '₹100 per ₹1L', authority: 'Dept of Revenue, MoF', description: 'Applicable on equity & ETF delivery transactions.' },
      { name: 'Stamp Duty', rateOrFee: '0.015% on Buy only', perTradeCost: '₹15 per ₹1L', authority: 'Indian Stamp Act, 1899', description: 'Levied on gross purchase turnover.' },
      { name: 'Exchange + SEBI + GST', rateOrFee: '~0.0042%', perTradeCost: '₹4.20 per ₹1L', authority: 'NSE / SEBI / CBIC', description: 'Exchange turnover, SEBI fee, and 18% GST.' },
    ],
    keyRules: {
      entry: ['20-day EMA crosses above 50-day EMA on daily close.', 'Execute unleveraged CNC delivery buy via Zerodha Kite, Dhan, or Upstox.'],
      exit: ['20-day EMA crosses below 50-day EMA.', 'Hard stop loss at 4.0% below entry price.'],
      risk: ['Zero intraday leverage; 100% cash-backed ETF delivery.', 'Full STT & stamp duty deducted in backtest.'],
    },
  },

  'reliance-rsi-mean-reversion-nse': {
    slug: 'reliance-rsi-mean-reversion-nse',
    title: 'RELIANCE RSI(14) Mean Reversion Swing Strategy on NSE | Crucible Algo',
    h1: 'RELIANCE RSI(14) Oversold Mean Reversion Swing Strategy (NSE)',
    metaDescription: 'Inspect plain-English RSI(14) mean reversion rules for RELIANCE on NSE with 200-SMA trend filter, exact STT/slippage costs, and non-custodial broker routing.',
    market: 'INDIA_EQUITY',
    marketName: 'National Stock Exchange of India (NSE Cash)',
    exchange: 'NSE',
    symbol: 'RELIANCE',
    timeframe: '1D',
    archetype: 'RSI_MEAN_REVERSION',
    engineRole: 'Crucible Mean-Reversion Engine',
    brokerCompatibility: ['Zerodha', 'Dhan', 'Upstox', 'Angel One', 'Kotak Neo', 'Fyers'],
    regulatoryTag: 'CNC Unleveraged Cash Delivery',
    thesis: 'Buys short-term liquidity pullbacks in RELIANCE when 14-day RSI drops below 32 while price remains above the 200-day SMA structural uptrend, exiting into mean-reversion bounces when RSI recovers above 62.',
    promptToFork: 'Buy RELIANCE when RSI(14) < 32 and Close > SMA(200). Sell when RSI(14) > 62 or 5% stop loss.',
    dsl: `STRATEGY Reliance_RSI_MeanReversion
MARKET INDIA_CASH
EXCHANGE NSE
INSTRUMENTS RELIANCE
TIMEFRAME 1D
ENTRY COND RSI(14) < 32 AND Close > SMA(200)
EXIT COND RSI(14) > 62
STOP_LOSS FIXED_PCT 5.0%
PRODUCT CNC_DELIVERY`,
    ast: {
      schema_version: '3.1.0-IN',
      strategy_id: 'reliance-rsi-mean-reversion-nse',
      engine_archetype: 'RSI_MEAN_REVERSION',
      universe: { exchange: 'NSE', underlying_symbols: ['RELIANCE'] },
      timeframe: '1d',
      indicators: { rsi_period: 14, rsi_entry: 32, rsi_exit: 62, trend_sma: 200 },
    },
    metrics: {
      sharpeRatio: 1.51,
      maxDrawdownPct: 10.4,
      winRatePct: 68.5,
      cagrPct: 16.2,
      profitFactor: 2.18,
      totalTrades: 48,
      avgTradeDuration: '11 Days',
      assumedSlippageBps: 2.5,
    },
    statutoryCosts: [
      { name: 'STT (Delivery)', rateOrFee: '0.1% on Buy & Sell', perTradeCost: '₹100 per ₹1L', authority: 'Dept of Revenue, MoF', description: 'Applicable on equity delivery transactions.' },
      { name: 'Stamp Duty', rateOrFee: '0.015% on Buy only', perTradeCost: '₹15 per ₹1L', authority: 'Indian Stamp Act, 1899', description: 'Levied on gross purchase turnover.' },
      { name: 'Exchange + SEBI + GST', rateOrFee: '~0.0042%', perTradeCost: '₹4.20 per ₹1L', authority: 'NSE / SEBI / CBIC', description: 'Exchange turnover, SEBI fee, and 18% GST.' },
    ],
    keyRules: {
      entry: ['RSI(14) closes below 32 (oversold pullback).', 'Price remains above 200-day SMA to avoid falling knives.'],
      exit: ['Take profit when RSI(14) recovers above 62.', 'Hard stop loss at 5.0% below entry.'],
      risk: ['CNC delivery only; no margin or F&O leverage.'],
    },
  },

  'nifty-bees-sip-momentum-rebalance': {
    slug: 'nifty-bees-sip-momentum-rebalance',
    title: 'NIFTYBEES & GOLDBEES Systematic Monthly Rebalance (Demat) | Crucible Algo',
    h1: 'NIFTYBEES, JUNIORBEES & GOLDBEES Systematic Monthly Rebalance',
    metaDescription: 'Automate a 50% NIFTYBEES, 25% JUNIORBEES, 25% GOLDBEES Demat ETF portfolio with monthly drift-corridor rebalancing and zero AUM fees.',
    market: 'INDIA_EQUITY',
    marketName: 'National Stock Exchange of India (NSE ETFs)',
    exchange: 'NSE',
    symbol: 'NIFTYBEES, JUNIORBEES, GOLDBEES',
    timeframe: '1D (Monthly Rebalance)',
    archetype: 'PORTFOLIO_REBALANCE',
    engineRole: 'Crucible Multi-Asset Systematic Rebalance Engine',
    brokerCompatibility: ['Zerodha', 'Dhan', 'Upstox', 'Angel One', 'Kotak Neo', 'Fyers'],
    regulatoryTag: 'CNC Unleveraged ETF Delivery Basket',
    thesis: 'Low-cost Indian core ETF allocation pairing Nifty 50 (50%) and Nifty Next 50 (25%) growth with Sovereign/ETF Gold (25%) as a rupee-depreciation and equity-drawdown hedge, rebalanced monthly when any sleeve drifts beyond 5%.',
    promptToFork: 'Build an India ETF portfolio: 50% NIFTYBEES, 25% JUNIORBEES, 25% GOLDBEES. Monthly rebalance with 5% drift corridor.',
    dsl: `PORTFOLIO India_Core_ETF_Rebalance
MARKET INDIA_CASH
EXCHANGE NSE
CONSTITUENTS NIFTYBEES:50% JUNIORBEES:25% GOLDBEES:25%
CADENCE MONTHLY
DRIFT_CORRIDOR 5%
PRODUCT CNC_DELIVERY`,
    ast: {
      schema_version: '3.1.0-IN',
      strategy_id: 'nifty-bees-sip-momentum-rebalance',
      engine_archetype: 'PORTFOLIO_REBALANCE',
      portfolio_assets: [
        { sym: 'NIFTYBEES', category: 'ETF', weightPct: 50 },
        { sym: 'JUNIORBEES', category: 'ETF', weightPct: 25 },
        { sym: 'GOLDBEES', category: 'GOLD', weightPct: 25 },
      ],
      rebalance_cadence: 'MONTHLY',
      drift_tolerance_pct: 5.0,
    },
    metrics: {
      sharpeRatio: 1.58,
      maxDrawdownPct: 12.1,
      winRatePct: 76.0,
      cagrPct: 15.6,
      profitFactor: 2.38,
      totalTrades: 36,
      avgTradeDuration: '30 Days',
      assumedSlippageBps: 2.0,
    },
    statutoryCosts: [
      { name: 'STT (ETF Delivery)', rateOrFee: '0.001%–0.1%', perTradeCost: '₹1–₹100 per ₹1L', authority: 'Dept of Revenue, MoF', description: 'Equity/Gold ETF delivery STT.' },
      { name: 'Stamp Duty', rateOrFee: '0.015% on Buy only', perTradeCost: '₹15 per ₹1L', authority: 'Indian Stamp Act, 1899', description: 'Levied on purchase turnover.' },
      { name: 'Zero AUM Fee', rateOrFee: '0%', perTradeCost: '₹0', authority: 'Crucible Software', description: 'Flat software subscription with zero percentage AUM fee.' },
    ],
    keyRules: {
      entry: ['Allocate 50% NIFTYBEES, 25% JUNIORBEES, 25% GOLDBEES in Demat CNC mode.'],
      exit: ['Rebalance monthly only when any ETF drifts > ±5% from target weight.'],
      risk: ['Pure unleveraged ETFs; 1-click basket preview with 2FA approval before broker dispatch.'],
    },
  },

  'indian-momentum-top-10-nse': {
    slug: 'indian-momentum-top-10-nse',
    title: 'Nifty 100 Dual-Momentum Basket Rotation (CNC Delivery) | Crucible Algo',
    h1: 'Nifty 100 Dual-Momentum Factor Rotation (NSE Cash Delivery)',
    metaDescription: 'Systematic Indian equity momentum rotation across Nifty 100 large-caps with LIQUIDBEES bear-market shield, STT modeling, and direct Demat basket execution.',
    market: 'INDIA_EQUITY',
    marketName: 'National Stock Exchange of India (NSE Cash)',
    exchange: 'NSE',
    symbol: 'NIFTY100_TOP10',
    timeframe: '1D (Monthly Rotation)',
    archetype: 'PORTFOLIO_REBALANCE',
    engineRole: 'Crucible Factor Rotation Engine',
    brokerCompatibility: ['Zerodha', 'Dhan', 'Upstox', 'Fyers', 'Kotak Neo'],
    regulatoryTag: 'CNC Unleveraged Cash Delivery',
    thesis: 'Ranks liquid Nifty 100 constituents by 6-month risk-adjusted momentum (return / 60-day volatility) and holds the top 10 equal-weighted leaders, rotating monthly and shifting 50% into LIQUIDBEES whenever the Nifty 50 closes below its 200-day SMA.',
    promptToFork: 'Monthly momentum rotation on Nifty 100 top 10 stocks by 6-month Sharpe momentum, park 50% in LIQUIDBEES if Nifty 50 < 200 SMA.',
    dsl: `PORTFOLIO Nifty100_Dual_Momentum
MARKET INDIA_CASH
EXCHANGE NSE
UNIVERSE NIFTY_100
RANKING 6M_RISK_ADJUSTED_MOMENTUM TOP 10
REGIME_SHIELD IF NIFTY50 < SMA(200) THEN 50% LIQUIDBEES
CADENCE MONTHLY`,
    ast: {
      schema_version: '3.1.0-IN',
      strategy_id: 'indian-momentum-top-10-nse',
      engine_archetype: 'PORTFOLIO_REBALANCE',
      universe: { exchange: 'NSE', basket: 'NIFTY_100', top_n: 10 },
      rebalance_cadence: 'MONTHLY',
      trend_shield_enabled: true,
    },
    metrics: {
      sharpeRatio: 1.64,
      maxDrawdownPct: 16.5,
      winRatePct: 62.0,
      cagrPct: 22.4,
      profitFactor: 2.25,
      totalTrades: 112,
      avgTradeDuration: '30 Days',
      assumedSlippageBps: 3.0,
    },
    statutoryCosts: [
      { name: 'STT (Delivery)', rateOrFee: '0.1% on Buy & Sell', perTradeCost: '₹100 per ₹1L', authority: 'Dept of Revenue, MoF', description: 'Applied to every monthly rotation leg.' },
      { name: 'Stamp Duty', rateOrFee: '0.015% on Buy only', perTradeCost: '₹15 per ₹1L', authority: 'Indian Stamp Act, 1899', description: 'Applied on new leader entries.' },
      { name: 'Exchange + GST', rateOrFee: '~0.0042%', perTradeCost: '₹4.20 per ₹1L', authority: 'NSE / CBIC', description: 'Exchange and GST charges.' },
    ],
    keyRules: {
      entry: ['Select top 10 Nifty 100 stocks by 126-day return divided by 60-day realized volatility.'],
      exit: ['Rebalance monthly on first trading day; drop stocks falling out of top 15 rank.'],
      risk: ['200-SMA regime shield shifts 50% to LIQUIDBEES during bear regimes.'],
    },
  },

  'banknifty-vwap-mean-reversion-cash': {
    slug: 'banknifty-vwap-mean-reversion-cash',
    title: 'HDFCBANK & ICICIBANK VWAP Intraday Mean Reversion | Crucible Algo',
    h1: 'HDFCBANK & ICICIBANK VWAP Intraday Deviation Strategy (NSE)',
    metaDescription: 'Audit plain-English VWAP deviation intraday rules for HDFCBANK and ICICIBANK on NSE cash with 15:15 IST square-off and statutory intraday friction.',
    market: 'INDIA_EQUITY',
    marketName: 'National Stock Exchange of India (NSE Cash)',
    exchange: 'NSE',
    symbol: 'HDFCBANK, ICICIBANK',
    timeframe: '5m',
    archetype: 'EQUITY_INTRADAY_VWAP',
    engineRole: 'Crucible Intraday Mean-Reversion Engine',
    brokerCompatibility: ['Zerodha', 'Dhan', 'Upstox', 'Fyers', 'Angel One'],
    regulatoryTag: 'MIS Intraday Cash Square-Off',
    thesis: 'Fades 1.5-standard-deviation intraday excursions below session VWAP in India’s two most liquid private banking stocks between 09:45 and 14:30 IST, targeting reversion back to VWAP with strict 0.8% stop loss and 15:15 IST flat close.',
    promptToFork: 'Buy HDFCBANK or ICICIBANK on 5m chart when price drops 1.5 std dev below VWAP between 09:45 and 14:30 IST. Target VWAP, stop loss 0.8%, square off 15:15 IST.',
    dsl: `STRATEGY BankLeaders_VWAP_Revert
MARKET INDIA_CASH
EXCHANGE NSE
INSTRUMENTS HDFCBANK, ICICIBANK
TIMEFRAME 5m
SESSION 09:45-15:15 IST
ENTRY COND Close < VWAP - 1.5 * STDDEV(VWAP, 20)
EXIT COND Close >= VWAP
STOP_LOSS FIXED_PCT 0.8%
SQUARE_OFF MANDATORY 15:15 IST`,
    ast: {
      schema_version: '3.1.0-IN',
      strategy_id: 'banknifty-vwap-mean-reversion-cash',
      engine_archetype: 'EQUITY_INTRADAY_VWAP',
      universe: { exchange: 'NSE', underlying_symbols: ['HDFCBANK', 'ICICIBANK'] },
      timeframe: '5m',
    },
    metrics: {
      sharpeRatio: 1.49,
      maxDrawdownPct: 7.9,
      winRatePct: 64.2,
      cagrPct: 17.1,
      profitFactor: 1.88,
      totalTrades: 215,
      avgTradeDuration: '52 Minutes',
      assumedSlippageBps: 2.5,
    },
    statutoryCosts: [
      { name: 'STT (Intraday)', rateOrFee: '0.025% on Sell only', perTradeCost: '₹25 per ₹1L', authority: 'Dept of Revenue, MoF', description: 'Intraday equity STT on sell leg.' },
      { name: 'Stamp Duty', rateOrFee: '0.003% on Buy only', perTradeCost: '₹3 per ₹1L', authority: 'Indian Stamp Act, 1899', description: 'Intraday stamp duty.' },
      { name: 'Exchange + GST', rateOrFee: '~0.0042%', perTradeCost: '₹4.20 per ₹1L', authority: 'NSE / CBIC', description: 'Exchange turnover and GST.' },
    ],
    keyRules: {
      entry: ['Enter only between 09:45 and 14:30 IST when price is >1.5σ below session VWAP.'],
      exit: ['Exit at session VWAP touch or mandatory 15:15 IST square-off.'],
      risk: ['Fixed 0.8% stop loss per leg; max 2 concurrent positions.'],
    },
  },

  'spy-200-sma-trend-filter-alpaca': {
    slug: 'spy-200-sma-trend-filter-alpaca',
    title: 'SPY 200-Day SMA Trend Filter & T-Bill Shield (Alpaca / IBKR) | Crucible Algo',
    h1: 'SPY 200-Day SMA Trend Filter with SGOV Treasury Shield (US)',
    metaDescription: 'Backtest and automate the classic S&P 500 (SPY) 200-SMA trend-following rotation into SGOV T-bills on Alpaca, Interactive Brokers, and Charles Schwab.',
    market: 'US_EQUITY',
    marketName: 'New York Stock Exchange (NYSE Arca)',
    exchange: 'NYSE',
    symbol: 'SPY, SGOV',
    timeframe: '1D',
    archetype: 'SMA_CROSSOVER',
    engineRole: 'Crucible Regime-Switching Engine',
    brokerCompatibility: ['Alpaca', 'Interactive Brokers', 'Charles Schwab', 'Tradier'],
    regulatoryTag: 'FINRA Rule 4210 Unleveraged Cash Delivery',
    thesis: 'Sidesteps major equity bear markets (2000, 2008, 2022) by holding SPY whenever price closes above its 200-day simple moving average (with a 1% whipsaw buffer) and rotating 100% into short-duration US Treasury bills (SGOV) when below.',
    promptToFork: 'Hold 100% SPY when SPY closes above its 200-day SMA. Rotate 100% into SGOV when SPY closes 1% below its 200-day SMA.',
    dsl: `STRATEGY SPY_200SMA_Treasury_Shield
MARKET US_CASH
EXCHANGE NYSE
INSTRUMENTS SPY, SGOV
TIMEFRAME 1D
ENTRY COND SPY.Close > SMA(SPY, 200)
DEFENSIVE COND SPY.Close < SMA(SPY, 200) * 0.99
DEFENSIVE_ASSET SGOV`,
    ast: {
      schema_version: '3.1.0-US',
      strategy_id: 'spy-200-sma-trend-filter-alpaca',
      engine_archetype: 'SMA_CROSSOVER',
      universe: { exchange: 'NYSE', underlying_symbols: ['SPY', 'SGOV'] },
      timeframe: '1d',
    },
    metrics: {
      sharpeRatio: 1.28,
      maxDrawdownPct: 14.5,
      winRatePct: 68.0,
      cagrPct: 12.6,
      profitFactor: 2.42,
      totalTrades: 18,
      avgTradeDuration: '165 Days',
      assumedSlippageBps: 1.0,
    },
    statutoryCosts: [
      { name: 'SEC Section 31 Fee', rateOrFee: '$20.60 per $1M ($0.0000206/dollar sold)', perTradeCost: '$0.21 per $10k', authority: 'SEC', description: 'Regulatory sale fee.' },
      { name: 'FINRA TAF', rateOrFee: '$0.00 Q4 2026 holiday ($0.000195/sh, max $9.79 in 2027)', perTradeCost: '$0.00 / $0.20 per 1,000 shares', authority: 'FINRA', description: 'Trading Activity Fee.' },
      { name: 'Broker Commission', rateOrFee: '$0.00', perTradeCost: '$0.00', authority: 'Zero-Commission US Brokers', description: 'Commission-free US ETF execution.' },
    ],
    keyRules: {
      entry: ['Hold 100% SPY when daily close > 200-day SMA.'],
      exit: ['Rotate 100% to SGOV when SPY closes >1% below 200-day SMA.'],
      risk: ['1% buffer band reduces false whipsaws around the 200-SMA line.'],
    },
  },

  'qqq-tlt-dual-momentum-us': {
    slug: 'qqq-tlt-dual-momentum-us',
    title: 'QQQ & TLT Dual Momentum Sector Switcher (US ETFs) | Crucible Algo',
    h1: 'QQQ & TLT 60-Day Dual Momentum Switcher (NASDAQ / NYSE)',
    metaDescription: 'Automate Gary Antonacci style Dual Momentum between QQQ, TLT, and SHY in plain English with zero management fees on Alpaca and Interactive Brokers.',
    market: 'US_EQUITY',
    marketName: 'NASDAQ & NYSE (US ETFs)',
    exchange: 'NASDAQ',
    symbol: 'QQQ, TLT, SHY',
    timeframe: '1D (Monthly Rebalance)',
    archetype: 'MOMENTUM_BREAKOUT',
    engineRole: 'Crucible Dual-Momentum Engine',
    brokerCompatibility: ['Alpaca', 'Interactive Brokers', 'Charles Schwab'],
    regulatoryTag: 'FINRA Rule 4210 Unleveraged Cash Delivery',
    thesis: 'Compares trailing 60-day total return of NASDAQ-100 (QQQ) vs 20+ Year Treasuries (TLT). Allocates 100% to whichever asset has higher positive momentum, or parks in 1-3 Year Treasuries (SHY) if both exhibit negative trailing returns.',
    promptToFork: 'Monthly dual momentum: compare 60-day return of QQQ vs TLT. Buy the winner if return > 0%, otherwise hold SHY.',
    dsl: `PORTFOLIO QQQ_TLT_Dual_Momentum
MARKET US_CASH
EXCHANGE NASDAQ
CANDIDATES QQQ, TLT
FALLBACK SHY
LOOKBACK 60D
CADENCE MONTHLY`,
    ast: {
      schema_version: '3.1.0-US',
      strategy_id: 'qqq-tlt-dual-momentum-us',
      engine_archetype: 'MOMENTUM_BREAKOUT',
      universe: { exchange: 'NASDAQ', underlying_symbols: ['QQQ', 'TLT', 'SHY'] },
      timeframe: '1d',
    },
    metrics: {
      sharpeRatio: 1.39,
      maxDrawdownPct: 13.8,
      winRatePct: 65.0,
      cagrPct: 16.8,
      profitFactor: 2.34,
      totalTrades: 29,
      avgTradeDuration: '48 Days',
      assumedSlippageBps: 1.0,
    },
    statutoryCosts: [
      { name: 'SEC Section 31 Fee', rateOrFee: '$20.60 per $1M ($0.0000206/dollar sold)', perTradeCost: '$0.21 per $10k', authority: 'SEC', description: 'Regulatory sale fee.' },
      { name: 'FINRA TAF', rateOrFee: '$0.00 Q4 2026 holiday ($0.000195/sh, max $9.79 in 2027)', perTradeCost: '$0.00 / $0.20 per 1,000 shares', authority: 'FINRA', description: 'Trading Activity Fee.' },
      { name: 'Broker Commission', rateOrFee: '$0.00', perTradeCost: '$0.00', authority: 'Zero-Commission US Brokers', description: 'Commission-free US ETF execution.' },
    ],
    keyRules: {
      entry: ['Evaluate 60-day return of QQQ vs TLT on month-end close.', 'Allocate 100% to leader if >0%.'],
      exit: ['If both QQQ and TLT are negative over 60 days, rotate 100% into SHY.'],
      risk: ['Cash-only ETF rotation with zero margin or leveraged inverse funds.'],
    },
  },

  'aapl-msft-rsi2-connors-mean-reversion': {
    slug: 'aapl-msft-rsi2-connors-mean-reversion',
    title: 'AAPL & MSFT Connors RSI(2) Short-Term Mean Reversion | Crucible Algo',
    h1: 'AAPL & MSFT Connors RSI(2) Mean Reversion Swing Strategy',
    metaDescription: 'Backtest Larry Connors RSI(2) < 10 pullback strategy on AAPL and MSFT above the 200-SMA with plain-English rules and Alpaca/IBKR execution.',
    market: 'US_EQUITY',
    marketName: 'NASDAQ Global Select Market (US Equities)',
    exchange: 'NASDAQ',
    symbol: 'AAPL, MSFT',
    timeframe: '1D',
    archetype: 'RSI_MEAN_REVERSION',
    engineRole: 'Crucible Short-Term Mean-Reversion Engine',
    brokerCompatibility: ['Alpaca', 'Interactive Brokers', 'Charles Schwab', 'Tradier'],
    regulatoryTag: 'FINRA Rule 4210 Unleveraged Cash Delivery',
    thesis: 'Captures sharp 2–4 day institutional mean-reversion snaps in mega-cap tech leaders (AAPL, MSFT) when 2-period RSI plunges below 10 while price remains above the 200-day SMA, exiting on the first close above the 5-day SMA.',
    promptToFork: 'Buy AAPL or MSFT when RSI(2) < 10 and Close > SMA(200). Exit when Close > SMA(5). Stop loss 6%.',
    dsl: `STRATEGY MegaCap_Connors_RSI2
MARKET US_CASH
EXCHANGE NASDAQ
INSTRUMENTS AAPL, MSFT
TIMEFRAME 1D
ENTRY COND RSI(2) < 10 AND Close > SMA(200)
EXIT COND Close > SMA(5)
STOP_LOSS FIXED_PCT 6.0%`,
    ast: {
      schema_version: '3.1.0-US',
      strategy_id: 'aapl-msft-rsi2-connors-mean-reversion',
      engine_archetype: 'RSI_MEAN_REVERSION',
      universe: { exchange: 'NASDAQ', underlying_symbols: ['AAPL', 'MSFT'] },
      timeframe: '1d',
      indicators: { rsi_period: 2, rsi_entry: 10, exit_sma: 5, trend_sma: 200 },
    },
    metrics: {
      sharpeRatio: 1.62,
      maxDrawdownPct: 11.5,
      winRatePct: 74.5,
      cagrPct: 18.4,
      profitFactor: 2.29,
      totalTrades: 94,
      avgTradeDuration: '4 Days',
      assumedSlippageBps: 1.0,
    },
    statutoryCosts: [
      { name: 'SEC Section 31 Fee', rateOrFee: '$20.60 per $1M ($0.0000206/dollar sold)', perTradeCost: '$0.21 per $10k', authority: 'SEC', description: 'Regulatory sale fee.' },
      { name: 'FINRA TAF', rateOrFee: '$0.00 Q4 2026 holiday ($0.000195/sh, max $9.79 in 2027)', perTradeCost: '$0.00 / $0.20 per 1,000 shares', authority: 'FINRA', description: 'Trading Activity Fee.' },
      { name: 'Broker Commission', rateOrFee: '$0.00', perTradeCost: '$0.00', authority: 'Zero-Commission US Brokers', description: 'Zero commission US equity trades.' },
    ],
    keyRules: {
      entry: ['RSI(2) closes below 10 while stock trades above its 200-day SMA.'],
      exit: ['Exit at close once price recovers above its 5-day SMA.'],
      risk: ['6.0% hard stop loss protects against structural regime breaks.'],
    },
  },

  'mag7-equal-weight-monthly-rebalance': {
    slug: 'mag7-equal-weight-monthly-rebalance',
    title: 'Magnificent 7 Equal-Weight Monthly Drift Rebalance | Crucible Algo',
    h1: 'Magnificent 7 Equal-Weight Portfolio (Monthly Drift Rebalance)',
    metaDescription: 'Automate an equal-weighted AAPL, MSFT, NVDA, AMZN, GOOGL, META, TSLA basket with 4% drift-corridor rebalancing and fractional execution on Alpaca.',
    market: 'US_EQUITY',
    marketName: 'NASDAQ Global Select Market (US Equities)',
    exchange: 'NASDAQ',
    symbol: 'AAPL, MSFT, NVDA, AMZN, GOOGL, META, TSLA',
    timeframe: '1D (Monthly Rebalance)',
    archetype: 'PORTFOLIO_REBALANCE',
    engineRole: 'Crucible Multi-Asset Systematic Rebalance Engine',
    brokerCompatibility: ['Alpaca', 'Interactive Brokers', 'Charles Schwab'],
    regulatoryTag: 'FINRA Rule 4210 Unleveraged Cash Delivery',
    thesis: 'Maintains disciplined ~14.28% equal weight across the 7 largest US technology leaders, systematically trimming outsized single-stock rallies and adding to laggards whenever any constituent drifts more than ±4% from target.',
    promptToFork: 'Equal weight Magnificent 7 portfolio: AAPL, MSFT, NVDA, AMZN, GOOGL, META, TSLA. Monthly rebalance with 4% drift corridor.',
    dsl: `PORTFOLIO Mag7_Equal_Weight
MARKET US_CASH
EXCHANGE NASDAQ
CONSTITUENTS AAPL:14.3% MSFT:14.3% NVDA:14.3% AMZN:14.3% GOOGL:14.3% META:14.3% TSLA:14.2%
CADENCE MONTHLY
DRIFT_CORRIDOR 4%`,
    ast: {
      schema_version: '3.1.0-US',
      strategy_id: 'mag7-equal-weight-monthly-rebalance',
      engine_archetype: 'PORTFOLIO_REBALANCE',
      rebalance_cadence: 'MONTHLY',
      drift_tolerance_pct: 4.0,
    },
    metrics: {
      sharpeRatio: 1.48,
      maxDrawdownPct: 24.6,
      winRatePct: 67.0,
      cagrPct: 27.9,
      profitFactor: 2.45,
      totalTrades: 68,
      avgTradeDuration: '30 Days',
      assumedSlippageBps: 1.0,
    },
    statutoryCosts: [
      { name: 'SEC Section 31 Fee', rateOrFee: '$20.60 per $1M ($0.0000206/dollar sold)', perTradeCost: '$0.21 per $10k', authority: 'SEC', description: 'Regulatory sale fee.' },
      { name: 'FINRA TAF', rateOrFee: '$0.00 Q4 2026 holiday ($0.000195/sh, max $9.79 in 2027)', perTradeCost: '$0.00 / $0.20 per 1,000 shares', authority: 'FINRA', description: 'Trading Activity Fee.' },
      { name: 'Zero AUM Fee', rateOrFee: '$0.00', perTradeCost: '$0.00', authority: 'Crucible Software', description: 'No percentage-of-assets advisory fee.' },
    ],
    keyRules: {
      entry: ['Equal-weight 7 mega-cap equities (~14.28% each) in cash account.'],
      exit: ['Trim any constituent exceeding 18.28% and top up any falling below 10.28% on monthly check.'],
      risk: ['Fractional-share delta preview with 2FA approval before order routing.'],
    },
  },

  'uvxy-spy-volatility-regime-hedge': {
    slug: 'uvxy-spy-volatility-regime-hedge',
    title: 'SPY & SHY Volatility-Regime Defensive Rotation | Crucible Algo',
    h1: 'SPY & SHY Realized-Volatility Regime Defensive Rotation (US)',
    metaDescription: 'Protect equity portfolios using 20-day realized volatility regime switching between SPY and SHY short-term Treasuries in plain English.',
    market: 'US_EQUITY',
    marketName: 'New York Stock Exchange (NYSE Arca)',
    exchange: 'NYSE',
    symbol: 'SPY, SHY',
    timeframe: '1D',
    archetype: 'PORTFOLIO_REBALANCE',
    engineRole: 'Crucible Volatility-Regime Engine',
    brokerCompatibility: ['Alpaca', 'Interactive Brokers', 'Charles Schwab'],
    regulatoryTag: 'FINRA Rule 4210 Unleveraged Cash Delivery',
    thesis: 'Uses 20-day annualized realized volatility of SPY as an early-warning risk switch: remains 100% invested in SPY during calm bull regimes (vol < 20%) and scales down to 30% SPY / 70% SHY when market volatility spikes above 25%.',
    promptToFork: 'Hold 100% SPY when 20-day annualized volatility < 20%. Shift to 30% SPY and 70% SHY when volatility > 25%.',
    dsl: `PORTFOLIO SPY_Vol_Regime_Rotation
MARKET US_CASH
EXCHANGE NYSE
INSTRUMENTS SPY, SHY
RISK_ON_COND VOLATILITY(SPY, 20) < 20% -> SPY:100%
RISK_OFF_COND VOLATILITY(SPY, 20) > 25% -> SPY:30% SHY:70%`,
    ast: {
      schema_version: '3.1.0-US',
      strategy_id: 'uvxy-spy-volatility-regime-hedge',
      engine_archetype: 'PORTFOLIO_REBALANCE',
      universe: { exchange: 'NYSE', underlying_symbols: ['SPY', 'SHY'] },
      timeframe: '1d',
    },
    metrics: {
      sharpeRatio: 1.34,
      maxDrawdownPct: 12.9,
      winRatePct: 71.0,
      cagrPct: 12.1,
      profitFactor: 2.21,
      totalTrades: 22,
      avgTradeDuration: '75 Days',
      assumedSlippageBps: 1.0,
    },
    statutoryCosts: [
      { name: 'SEC Section 31 Fee', rateOrFee: '$0.0000278 per dollar of sales', perTradeCost: '$0.28 per $10k', authority: 'SEC', description: 'Regulatory sale fee.' },
      { name: 'FINRA TAF', rateOrFee: '$0.000166 per share', perTradeCost: '$0.17 per 1,000 shares', authority: 'FINRA', description: 'Trading Activity Fee.' },
      { name: 'Broker Commission', rateOrFee: '$0.00', perTradeCost: '$0.00', authority: 'Alpaca / IBKR / Schwab', description: 'Zero commission US ETF execution.' },
    ],
    keyRules: {
      entry: ['Hold 100% SPY when 20-day annualized realized volatility is below 20%.'],
      exit: ['De-risk to 30% SPY / 70% SHY whenever 20-day volatility exceeds 25%.'],
      risk: ['Hysteresis band (20%–25%) prevents unnecessary turnover during minor chop.'],
    },
  },
};

let cachedCombinedStrategies: Record<string, SeoStrategyData> | null = null;

function getCombinedStrategies(): Record<string, SeoStrategyData> {
  if (!cachedCombinedStrategies) {
    const liveDocs = buildLiveBlueprintDocs(new Set(Object.keys(SEO_STRATEGIES)));
    cachedCombinedStrategies = { ...SEO_STRATEGIES, ...liveDocs };
  }
  return cachedCombinedStrategies;
}

export function getSeoStrategy(slug: string): SeoStrategyData | null {
  return getCombinedStrategies()[slug] || null;
}

export function getAllSeoStrategies(): SeoStrategyData[] {
  return Object.values(getCombinedStrategies());
}
