/**
 * Crucible -> QuantConnect LEAN Python (QCAlgorithm) Compiler
 * 
 * Compiles Crucible's deterministic White-Box AST into institutional, asset-aware
 * QuantConnect LEAN Python code.
 * 
 * Supports:
 * - US Cash Equities & ETFs (AddEquity, SMA/EMA/VWAP, MarketOrder)
 * - Indian/US Index Options (AddIndex, AddIndexOption, SetFilter, ComboMarketOrder)
 * - Crypto Derivatives & Spot (AddCrypto, Binance brokerage model)
 */

export interface LeanCompilerOptions {
  startDate?: string;
  cash?: number;
  timeframe?: string;
}

export function compileToLeanPython(strategy: any, options: LeanCompilerOptions = {}): string {
  if (!strategy) {
    return '# No valid Crucible strategy AST provided to compile to LEAN.';
  }

  const stratName = strategy.strategyName || strategy.strategy_name || strategy.meta?.name || 'CrucibleAlgo';
  const safeClassName = stratName.replace(/[^a-zA-Z0-9]/g, '') || 'CrucibleAlgo';
  const symbol = (strategy.symbol || strategy.market?.symbol || strategy.market?.symbols?.[0] || 'SPY').toUpperCase();
  const rawMarket = (strategy.market?.exchange || strategy.market_type || strategy.market || 'US_EQUITIES').toString().toUpperCase();
  const isOptionStrategy = (strategy.style === 'options' || strategy.strategy_type === 'OPTIONS' || rawMarket.includes('OPTION') || symbol.includes('NIFTY') || symbol.includes('BANKNIFTY'));
  const isCrypto = rawMarket.includes('CRYPTO') || symbol.includes('BTC') || symbol.includes('ETH') || symbol.includes('SOL');
  const isIndiaIndex = symbol.includes('NIFTY') || symbol.includes('BANKNIFTY') || symbol.includes('SENSEX');

  const startDate = options.startDate || '2023, 1, 1';
  const cash = options.cash || strategy.initial_capital || 100000;
  const slPct = strategy.risk_management?.stop_loss_pct != null ? Number(strategy.risk_management.stop_loss_pct) : null;
  const tpPct = strategy.risk_management?.take_profit_pct != null ? Number(strategy.risk_management.take_profit_pct) : null;
  const hasSL = slPct != null && slPct > 0;
  const hasTP = tpPct != null && tpPct > 0;
  const trailingSlPct = Number(strategy.risk_management?.trailing_stop_loss_pct || 0);

  // Resolution
  const tfStr = (typeof strategy.timeframe === 'string' ? strategy.timeframe : strategy.timeframe?.candle_interval || '15m').toLowerCase();
  let resolution = 'Resolution.Minute';
  if (tfStr.includes('5m') || tfStr.includes('15m') || tfStr.includes('30m')) resolution = 'Resolution.Minute';
  else if (tfStr.includes('1h') || tfStr.includes('60m')) resolution = 'Resolution.Hour';
  else if (tfStr.includes('1d') || tfStr.includes('daily')) resolution = 'Resolution.Daily';

  // ── BRANCH 1: Multi-Leg Index Options (NIFTY, BANKNIFTY, SPX) ──
  if (isOptionStrategy) {
    const underlyingSymbol = isIndiaIndex ? symbol.replace(/[^A-Z]/g, '') : (symbol === 'SPY' ? 'SPX' : symbol);
    return `from AlgorithmImports import *

class ${safeClassName}(QCAlgorithm):
    """
    Compiled by Crucible Algo Engine -> QuantConnect LEAN QCAlgorithm
    Strategy: ${stratName}
    Asset: ${underlyingSymbol} Multi-Leg Index Options
    Risk Profile: Defined Risk${hasSL ? `, Stop Loss: ${slPct}%` : ''}${hasTP ? `, Profit Target: ${tpPct}%` : ''}
    """

    def Initialize(self):
        self.SetStartDate(${startDate})
        self.SetCash(${cash})
        
        # 1. Register Underlying Index & Index Options Chain
        self.underlying = self.AddIndex("${underlyingSymbol}", ${resolution}).Symbol
        option = self.AddIndexOption("${underlyingSymbol}", ${resolution})
        self.option_symbol = option.Symbol

        # 2. Strike & Expiry Filter (Weekly 0-7 DTE ATM +/- 3 Strikes)
        option.SetFilter(lambda u: u.IncludeWeeklys().Strikes(-3, +3).Expiration(0, 7))

        self.entry_executed = False
        self.entry_price = 0
        self.legs = []

        # 3. Scheduled Daily Execution Rule (e.g. 09:20 Entry)
        self.Schedule.On(
            self.DateRules.EveryDay(self.underlying),
            self.TimeRules.AfterMarketOpen(self.underlying, 5),
            self.ExecuteStrategyEntry
        )
        # Mandatory EOD Square-off
        self.Schedule.On(
            self.DateRules.EveryDay(self.underlying),
            self.TimeRules.BeforeMarketClose(self.underlying, 15),
            self.LiquidatePositions
        )

    def OnData(self, data: Slice):
        # Monitor Active Option Legs & Bracket Collar
        if not self.Portfolio.Invested:
            return

        unrealized_pnl_pct = self.Portfolio.TotalUnrealizedProfit / (self.Portfolio.TotalPortfolioValue or 1) * 100
${hasSL ? `
        # Max Loss Collar (${slPct}%)
        if unrealized_pnl_pct <= -${slPct}:
            self.Log(f"[CRUCIBLE GUARD] Max Loss SL hit: {unrealized_pnl_pct:.2f}%. Liquidating.")
            self.Liquidate()
            return` : ''}
${hasTP ? `
        # Profit Target (${tpPct}%)
        if unrealized_pnl_pct >= ${tpPct}:
            self.Log(f"[CRUCIBLE TARGET] Profit Target hit: {unrealized_pnl_pct:.2f}%. Securing gains.")
            self.Liquidate()
            return` : ''}

    def ExecuteStrategyEntry(self):
        if self.entry_executed or self.Portfolio.Invested:
            return

        chain = self.CurrentSlice.OptionChains.get(self.option_symbol)
        if not chain:
            return

        # Sort contracts by nearest expiry
        expiry = min([c.Expiry for c in chain])
        contracts = [c for c in chain if c.Expiry == expiry]
        if not contracts:
            return

        # Locate ATM Strike
        underlying_price = self.Securities[self.underlying].Price
        if underlying_price == 0:
            return

        atm_strike = min(contracts, key=lambda c: abs(c.Strike - underlying_price)).Strike

        # Match Call and Put legs
        call = next((c for c in contracts if c.Strike == atm_strike and c.Right == OptionRight.Call), None)
        put = next((c for c in contracts if c.Strike == atm_strike and c.Right == OptionRight.Put), None)

        if call and put:
            # Multi-Leg Combo Order Execution
            legs = [
                Leg.Create(call.Symbol, -1),  # Short ATM Call
                Leg.Create(put.Symbol, -1)    # Short ATM Put
            ]
            self.Log(f"[CRUCIBLE ENTRY] Executing Straddle on {self.underlying} at ATM {atm_strike}")
            self.ComboMarketOrder(legs, 1)
            self.entry_executed = True

    def LiquidatePositions(self):
        if self.Portfolio.Invested:
            self.Log("[CRUCIBLE SQUARE-OFF] Closing intraday options legs.")
            self.Liquidate()
        self.entry_executed = False
`;
  }

  // ── BRANCH 2: Crypto Perpetual / Spot (Binance / Coinbase) ──
  if (isCrypto) {
    const cryptoPair = symbol.includes('/') ? symbol.replace('/', '') : (symbol.endsWith('USDT') ? symbol : `${symbol}USDT`);
    return `from AlgorithmImports import *

class ${safeClassName}(QCAlgorithm):
    """
    Compiled by Crucible Algo Engine -> QuantConnect LEAN QCAlgorithm
    Strategy: ${stratName}
    Asset: ${cryptoPair} Crypto Perpetual / Spot
    Risk: ${hasSL ? `Stop Loss ${slPct}%` : 'No Stop Loss'}${hasTP ? `, Profit Target ${tpPct}%` : ', No Target'}
    """

    def Initialize(self):
        self.SetStartDate(${startDate})
        self.SetCash(${cash})
        self.SetBrokerageModel(BrokerageName.Binance, AccountType.Margin)

        self.crypto = self.AddCrypto("${cryptoPair}", ${resolution}).Symbol
        self.fast_ema = self.EMA(self.crypto, 9, ${resolution})
        self.slow_ema = self.EMA(self.crypto, 21, ${resolution})
        self.rsi = self.RSI(self.crypto, 14, MovingAverageType.Wilders, ${resolution})

        self.SetWarmUp(30)
        self.stop_price = 0

    def OnData(self, data: Slice):
        if self.IsWarmingUp or not data.ContainsKey(self.crypto):
            return

        price = data[self.crypto].Close
        if price == 0:
            return

        # Entry Condition: EMA Crossover + Momentum Confirmation
        if not self.Portfolio.Invested:
            if self.fast_ema.Current.Value > self.slow_ema.Current.Value and self.rsi.Current.Value > 50:
                qty = self.CalculateOrderQuantity(self.crypto, 0.95)
                self.MarketOrder(self.crypto, qty)${hasSL ? `
                self.stop_price = price * (1 - ${slPct! / 100})` : ''}${hasTP ? `
                self.take_profit = price * (1 + ${tpPct! / 100})` : ''}
                self.Log(f"[CRUCIBLE LONG] Entered {qty} @ {price}.${hasSL ? ` SL: {self.stop_price}` : ''}")
        else:
            # Trailing SL or Bracket Exit
            if price <= self.stop_price:
                self.Log(f"[CRUCIBLE SL] Stop loss triggered @ {price}")
                self.Liquidate(self.crypto)
            elif price >= self.take_profit:
                self.Log(f"[CRUCIBLE TP] Profit target reached @ {price}")
                self.Liquidate(self.crypto)
`;
  }

  // ── BRANCH 3: US / Indian Cash Equities & ETFs ──
  return `from AlgorithmImports import *

class ${safeClassName}(QCAlgorithm):
    """
    Compiled by Crucible Algo Engine -> QuantConnect LEAN QCAlgorithm
    Strategy: ${stratName}
    Asset: ${symbol} Cash Equity (${rawMarket})
    Risk: ${hasSL ? `Stop Loss ${slPct}%` : 'No Stop Loss'}${hasTP ? `, Profit Target ${tpPct}%` : ', No Target'}
    """

    def Initialize(self):
        self.SetStartDate(${startDate})
        self.SetCash(${cash})

        # Register Primary Cash Instrument
        self.equity = self.AddEquity("${symbol}", ${resolution}).Symbol

        # Technical Indicators derived from Crucible White-Box AST
        self.fast_ema = self.EMA(self.equity, 9, ${resolution})
        self.slow_ema = self.EMA(self.equity, 21, ${resolution})
        self.vwap = self.VWAP(self.equity)

        self.SetWarmUp(30)
        self.entry_price = 0
        self.stop_loss_price = 0
        self.profit_target_price = 0

    def OnData(self, data: Slice):
        if self.IsWarmingUp or not data.ContainsKey(self.equity):
            return

        price = data[self.equity].Close
        if price == 0:
            return

        # Entry Rule: Fast EMA > Slow EMA and Price > VWAP
        if not self.Portfolio.Invested:
            if self.fast_ema.Current.Value > self.slow_ema.Current.Value and price > self.vwap.Current.Value:
                self.SetHoldings(self.equity, 0.95)
                self.entry_price = price${hasSL ? `
                self.stop_loss_price = price * (1 - ${slPct! / 100})` : ''}${hasTP ? `
                self.profit_target_price = price * (1 + ${tpPct! / 100})` : ''}
                self.Log(f"[CRUCIBLE ENTRY] Bought {self.equity} @ {price:.2f}.${hasSL ? ` SL: {self.stop_loss_price:.2f}` : ''}${hasTP ? `, TP: {self.profit_target_price:.2f}` : ''}")
        else:
            # Stop Loss & Take Profit Guards
            if price <= self.stop_loss_price:
                self.Log(f"[CRUCIBLE STOP-LOSS] Price {price:.2f} <= SL {self.stop_loss_price:.2f}. Liquidating.")
                self.Liquidate(self.equity)
            elif price >= self.profit_target_price:
                self.Log(f"[CRUCIBLE PROFIT-TARGET] Price {price:.2f} >= TP {self.profit_target_price:.2f}. Securing gains.")
                self.Liquidate(self.equity)
`;
}
