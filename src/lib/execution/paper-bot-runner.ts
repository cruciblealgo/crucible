/**
 * src/lib/execution/paper-bot-runner.ts
 *
 * Authentic Paper Trading Engine for both:
 * 1. Single-stock / multi-symbol equity strategies (evaluated on real OHLCV + live market prices)
 * 2. Systematic portfolio rebalancing strategies (drift-triggered whole-share rebalances on real prices)
 *
 * Uses zero fabricated prices. All quotes are fetched from live Yahoo Finance market endpoints
 * (or verified broker quotes when broker-routed), and all statutory fees use `calculateMarketFees`.
 */

import { createServiceClient } from '@/lib/supabase/service';
import { calculateMarketFees } from './fee-calculator';
import { evaluateConditionBlocks, fetchYahooOhlcv, resolveYahooSymbol, type OhlcBar } from './ohlcv-strategy-backtest';

const US_VENUES = new Set(['NASDAQ', 'NYSE', 'NYSE_ARCA', 'NYSE_AMERICAN', 'BATS', 'US_EQUITY']);

export interface PaperPosition {
  symbol: string;
  side: 'BUY' | 'SELL';
  shares: number;
  entry_price: number;
  entry_date: string;
  last_price: number;
  market_value: number;
  unrealized_pnl: number;
}

export interface PaperTradeRecord {
  id: string;
  symbol: string;
  type: 'BUY' | 'SELL';
  entryDate: string;
  exitDate: string;
  entryPrice: number;
  exitPrice: number;
  shares: number;
  gross_pnl: number;
  cost_fees: number;
  pnl: number;
  pnlPct: number;
  exitReason: string;
}

export interface PaperRunnerState {
  strategy_ir: Record<string, any>;
  execution_manifest?: Record<string, any>;
  strategy_id?: string | null;
  strategy_revision?: number | null;
  execution: {
    capital: number;
    timeframe: string;
    broker: string;
    max_position_pct?: number;
  };
  execution_engine: string;
  cash: number;
  positions: Record<string, PaperPosition>;
  current_position?: PaperPosition | null;
  trades: PaperTradeRecord[];
  realized_pnl: number;
  unrealized_pnl: number;
  live_pnl: number;
  last_quotes: Record<string, { price: number; timestamp: string; source: string }>;
  last_evaluated_at: string;
  last_rebalance_at?: string | null;
  position_source: string;
}

async function fetchLatestMarketQuote(symbol: string, isUS: boolean): Promise<{ price: number; bars: OhlcBar[]; timestamp: string }> {
  const ySym = resolveYahooSymbol(symbol, isUS);
  const bars = await fetchYahooOhlcv(ySym, '1y', '1d');
  if (bars.length === 0) {
    throw new Error(`No live market bars available for ${symbol}`);
  }
  const latestBar = bars[bars.length - 1];
  return {
    price: latestBar.close,
    bars,
    timestamp: new Date().toISOString(),
  };
}

function isRebalanceIR(strategyIR: Record<string, any>): boolean {
  return Boolean(
    Array.isArray(strategyIR?.portfolio_assets) ||
    strategyIR?.config_type === 'PORTFOLIO_REBALANCE' ||
    strategyIR?.schema_version === 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1',
  );
}

function isUsStrategyIR(strategyIR: Record<string, any>): boolean {
  const exchange = String(strategyIR?.market?.exchange || '').toUpperCase();
  const syms: string[] = Array.isArray(strategyIR?.market?.symbols) ? strategyIR.market.symbols : [];
  if (US_VENUES.has(exchange) || strategyIR?.market_regime === 'US') return true;
  if (Array.isArray(strategyIR?.portfolio_assets)) {
    return strategyIR.portfolio_assets.some((a: any) =>
      ['SPY', 'QQQ', 'VOO', 'IVV', 'TLT', 'GLD', 'SHY', 'AGG', 'NVDA', 'AAPL', 'MSFT'].includes(String(a.sym || a.symbol || '').toUpperCase()),
    );
  }
  return syms.some((s) => ['SPY', 'QQQ', 'NVDA', 'AAPL', 'MSFT', 'TSLA', 'AMZN', 'META', 'GOOGL', 'IWM', 'DIA', 'GLD', 'TLT'].includes(String(s).toUpperCase()));
}

function calcSimpleSMA(closes: number[], period: number): number | null {
  if (closes.length < period) return null;
  const slice = closes.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / period;
}

export async function evaluatePaperBotTick(params: {
  initialState: Partial<PaperRunnerState>;
  strategyIR: Record<string, any>;
  capital: number;
  timeframe: string;
  broker: string;
  maxPositionPct?: number;
}): Promise<{
  runnerState: PaperRunnerState;
  realizedPnl: number;
  unrealizedPnl: number;
  livePnl: number;
  openPositionsCount: number;
}> {
  const { initialState, strategyIR, capital, timeframe, broker, maxPositionPct } = params;
  const isUS = isUsStrategyIR(strategyIR);
  const nowIso = new Date().toISOString();

  let cash = Number.isFinite(Number(initialState.cash)) ? Number(initialState.cash) : capital;
  const positions: Record<string, PaperPosition> = structuredClone(initialState.positions || {});
  const trades: PaperTradeRecord[] = Array.isArray(initialState.trades) ? [...initialState.trades] : [];
  let realizedPnl = Number.isFinite(Number(initialState.realized_pnl)) ? Number(initialState.realized_pnl) : 0;
  const lastQuotes: Record<string, { price: number; timestamp: string; source: string }> = {
    ...(initialState.last_quotes || {}),
  };

  if (isRebalanceIR(strategyIR)) {
    const assets: Array<{ sym: string; weightPct: number }> = (strategyIR.portfolio_assets || []).map((a: any) => ({
      sym: String(a.sym || a.symbol || '').toUpperCase().trim(),
      weightPct: Number(a.weightPct ?? a.target_weight ?? 0),
    })).filter((a: any) => a.sym && a.weightPct > 0);

    if (assets.length === 0) {
      assets.push({ sym: isUS ? 'SPY' : 'NIFTYBEES', weightPct: 100 });
    }

    const quotesBySym = new Map<string, { price: number; bars: OhlcBar[]; timestamp: string }>();
    await Promise.all(
      assets.map(async (a) => {
        const q = await fetchLatestMarketQuote(a.sym, isUS);
        quotesBySym.set(a.sym, q);
        lastQuotes[a.sym] = { price: q.price, timestamp: q.timestamp, source: 'LIVE_MARKET_OHLCV' };
      }),
    );

    // Mark current holdings to market
    let totalEquity = cash;
    for (const sym of Object.keys(positions)) {
      const pos = positions[sym];
      const livePx = quotesBySym.get(sym)?.price ?? pos.last_price;
      pos.last_price = livePx;
      pos.market_value = Number((pos.shares * livePx).toFixed(2));
      pos.unrealized_pnl = Number(((livePx - pos.entry_price) * pos.shares).toFixed(2));
      totalEquity += pos.market_value;
    }

    const driftThresholdPct = Number(strategyIR.drift_tolerance_pct ?? 5);
    const hasExistingPositions = Object.keys(positions).length > 0;

    // Optional trend shield (if enabled and primary asset below 200-SMA, stay conservative)
    let trendShieldDefensive = false;
    if (strategyIR.trend_shield_enabled) {
      const primaryBars = quotesBySym.get(assets[0].sym)?.bars || [];
      const sma200 = calcSimpleSMA(primaryBars.map((b) => b.close), 200);
      const latestPx = quotesBySym.get(assets[0].sym)?.price;
      if (sma200 !== null && latestPx !== undefined && latestPx < sma200) {
        trendShieldDefensive = true;
      }
    }

    let maxDriftPct = 0;
    for (const a of assets) {
      const targetWt = trendShieldDefensive ? 0 : a.weightPct;
      const curVal = positions[a.sym]?.market_value ?? 0;
      const curWt = totalEquity > 0 ? (curVal / totalEquity) * 100 : 0;
      maxDriftPct = Math.max(maxDriftPct, Math.abs(curWt - targetWt));
    }

    const shouldRebalance = !hasExistingPositions || maxDriftPct >= driftThresholdPct;

    if (shouldRebalance) {
      // 1. Execute sells first to free cash
      for (const a of assets) {
        const livePx = quotesBySym.get(a.sym)!.price;
        const targetWt = trendShieldDefensive ? 0 : a.weightPct;
        const targetValue = totalEquity * (targetWt / 100);
        const targetShares = Math.floor(targetValue / livePx);
        const curShares = positions[a.sym]?.shares ?? 0;

        if (curShares > targetShares) {
          const sellShares = curShares - targetShares;
          const sellNotional = sellShares * livePx;
          const feeCalc = await calculateMarketFees({
            market: isUS ? 'US' : 'INDIA',
            grossSellNotional: sellNotional,
            grossBuyNotional: 0,
            totalSellShares: sellShares,
          });
          const pos = positions[a.sym]!;
          const grossPnl = (livePx - pos.entry_price) * sellShares;
          const netPnl = grossPnl - feeCalc.total_fee_deducted;
          cash += sellNotional - feeCalc.total_fee_deducted;
          realizedPnl += netPnl;

          trades.push({
            id: `P-REB-${trades.length + 1}`,
            symbol: a.sym,
            type: 'SELL',
            entryDate: pos.entry_date,
            exitDate: nowIso.slice(0, 10),
            entryPrice: pos.entry_price,
            exitPrice: livePx,
            shares: sellShares,
            gross_pnl: Number(grossPnl.toFixed(2)),
            cost_fees: feeCalc.total_fee_deducted,
            pnl: Number(netPnl.toFixed(2)),
            pnlPct: pos.entry_price > 0 ? Number((((livePx - pos.entry_price) / pos.entry_price) * 100).toFixed(2)) : 0,
            exitReason: trendShieldDefensive ? 'TREND_SHIELD_EXIT' : 'DRIFT_REBALANCE',
          });

          if (targetShares <= 0) {
            delete positions[a.sym];
          } else {
            pos.shares = targetShares;
            pos.market_value = Number((targetShares * livePx).toFixed(2));
            pos.unrealized_pnl = Number(((livePx - pos.entry_price) * targetShares).toFixed(2));
          }
        }
      }

      // 2. Execute buys for underweight assets
      for (const a of assets) {
        if (trendShieldDefensive) continue;
        const livePx = quotesBySym.get(a.sym)!.price;
        const targetValue = totalEquity * (a.weightPct / 100);
        const targetShares = Math.floor(targetValue / livePx);
        const curShares = positions[a.sym]?.shares ?? 0;

        if (targetShares > curShares) {
          const desiredBuy = targetShares - curShares;
          const affordableShares = Math.min(desiredBuy, Math.floor(cash / livePx));
          if (affordableShares > 0) {
            const buyNotional = affordableShares * livePx;
            const feeCalc = await calculateMarketFees({
              market: isUS ? 'US' : 'INDIA',
              grossSellNotional: 0,
              grossBuyNotional: buyNotional,
              totalSellShares: 0,
            });
            if (buyNotional + feeCalc.total_fee_deducted <= cash) {
              cash -= buyNotional + feeCalc.total_fee_deducted;
              const existing = positions[a.sym];
              if (existing) {
                const newShares = existing.shares + affordableShares;
                const avgCost = ((existing.shares * existing.entry_price) + buyNotional) / newShares;
                existing.shares = newShares;
                existing.entry_price = Number(avgCost.toFixed(2));
                existing.last_price = livePx;
                existing.market_value = Number((newShares * livePx).toFixed(2));
                existing.unrealized_pnl = Number(((livePx - existing.entry_price) * newShares).toFixed(2));
              } else {
                positions[a.sym] = {
                  symbol: a.sym,
                  side: 'BUY',
                  shares: affordableShares,
                  entry_price: Number(livePx.toFixed(2)),
                  entry_date: nowIso.slice(0, 10),
                  last_price: livePx,
                  market_value: Number((affordableShares * livePx).toFixed(2)),
                  unrealized_pnl: 0,
                };
              }
            }
          }
        }
      }
    }

    const unrealizedPnl = Object.values(positions).reduce((s, p) => s + p.unrealized_pnl, 0);
    const livePnl = realizedPnl + unrealizedPnl;
    const posArray = Object.values(positions);

    const runnerState: PaperRunnerState = {
      strategy_ir: strategyIR,
      execution_manifest: initialState.execution_manifest,
      strategy_id: initialState.strategy_id ?? null,
      strategy_revision: initialState.strategy_revision ?? null,
      execution: { capital, timeframe, broker, max_position_pct: maxPositionPct },
      execution_engine: 'CRUCIBLE_PORTFOLIO_PAPER_V1',
      cash: Number(cash.toFixed(2)),
      positions,
      current_position: posArray[0] || null,
      trades,
      realized_pnl: Number(realizedPnl.toFixed(2)),
      unrealized_pnl: Number(unrealizedPnl.toFixed(2)),
      live_pnl: Number(livePnl.toFixed(2)),
      last_quotes: lastQuotes,
      last_evaluated_at: nowIso,
      last_rebalance_at: shouldRebalance ? nowIso : (initialState.last_rebalance_at ?? null),
      position_source: 'LIVE_MARKET_PAPER_LEDGER',
    };

    return {
      runnerState,
      realizedPnl: runnerState.realized_pnl,
      unrealizedPnl: runnerState.unrealized_pnl,
      livePnl: runnerState.live_pnl,
      openPositionsCount: posArray.length,
    };
  }

  // 2. Single-Stock & Multi-Symbol Strategy Path
  const rawSyms: string[] =
    Array.isArray(strategyIR?.market?.symbols) && strategyIR.market.symbols.length > 0
      ? strategyIR.market.symbols.map((s: any) => String(s).trim().toUpperCase()).filter(Boolean)
      : [String(strategyIR?.symbol || 'SPY').trim().toUpperCase()];
  const symbols = Array.from(new Set(rawSyms.map((s) => s.replace(/^US:|^NSE:|^BSE:/, ''))));

  const regimeBlocks = Array.isArray(strategyIR?.regime_filters) ? strategyIR.regime_filters : [];
  const regimeSyms = new Set<string>();
  for (const b of regimeBlocks) {
    for (const c of (b?.conditions || [])) {
      if (typeof c?.symbol === 'string' && c.symbol.trim()) {
        regimeSyms.add(c.symbol.trim().toUpperCase());
      }
    }
  }

  const allFetchSyms = Array.from(new Set([...symbols, ...regimeSyms]));
  const barsBySym = new Map<string, OhlcBar[]>();
  await Promise.all(
    allFetchSyms.map(async (sym) => {
      const q = await fetchLatestMarketQuote(sym, isUS);
      barsBySym.set(sym, q.bars);
      lastQuotes[sym] = { price: q.price, timestamp: q.timestamp, source: 'LIVE_MARKET_OHLCV' };
    }),
  );

  // Check cross-symbol regime filter on latest bar
  let regimeBlocked = false;
  if (regimeBlocks.length > 0) {
    const primaryBars = barsBySym.get(symbols[0])!;
    const regEval = evaluateConditionBlocks(regimeBlocks, primaryBars, barsBySym);
    regimeBlocked = !regEval.longSignal[primaryBars.length - 1];
  }

  const risk = strategyIR?.risk_management || {};
  const slPct = risk.stop_loss?.mode === 'PERCENTAGE' && Number(risk.stop_loss?.value) > 0 ? Number(risk.stop_loss.value) / 100 : 0.03;
  const tpPct = risk.target_profit?.mode === 'PERCENTAGE' && Number(risk.target_profit?.value) > 0 ? Number(risk.target_profit.value) / 100 : 0.08;
  const allocPct = Math.min(1, Math.max(0.05, Number(maxPositionPct ?? risk.position_size_value ?? (symbols.length > 1 ? 100 / symbols.length : 25)) / 100));

  for (const sym of symbols) {
    const symBars = barsBySym.get(sym)!;
    const latestBar = symBars[symBars.length - 1];
    const livePx = latestBar.close;

    const existingPos = positions[sym];
    if (existingPos) {
      existingPos.last_price = livePx;
      existingPos.market_value = Number((existingPos.shares * livePx).toFixed(2));
      existingPos.unrealized_pnl = Number(
        ((existingPos.side === 'BUY' ? livePx - existingPos.entry_price : existingPos.entry_price - livePx) * existingPos.shares).toFixed(2),
      );

      const exitEval = evaluateConditionBlocks(strategyIR?.exit_conditions || [], symBars, barsBySym);
      const latestExit = exitEval.longSignal[symBars.length - 1] || exitEval.shortSignal[symBars.length - 1];
      const slHit = existingPos.side === 'BUY'
        ? livePx <= existingPos.entry_price * (1 - slPct)
        : livePx >= existingPos.entry_price * (1 + slPct);
      const tpHit = existingPos.side === 'BUY'
        ? livePx >= existingPos.entry_price * (1 + tpPct)
        : livePx <= existingPos.entry_price * (1 - tpPct);

      if (regimeBlocked || slHit || tpHit || latestExit) {
        const entryNotional = existingPos.entry_price * existingPos.shares;
        const exitNotional = livePx * existingPos.shares;
        const grossPnl =
          existingPos.side === 'BUY'
            ? (livePx - existingPos.entry_price) * existingPos.shares
            : (existingPos.entry_price - livePx) * existingPos.shares;
        const feeCalc = await calculateMarketFees({
          market: isUS ? 'US' : 'INDIA',
          grossSellNotional: existingPos.side === 'BUY' ? exitNotional : entryNotional,
          grossBuyNotional: existingPos.side === 'BUY' ? entryNotional : exitNotional,
          totalSellShares: existingPos.shares,
        });
        const netPnl = grossPnl - feeCalc.total_fee_deducted;
        cash += entryNotional + netPnl;
        realizedPnl += netPnl;

        trades.push({
          id: `P-T-${trades.length + 1}`,
          symbol: sym,
          type: existingPos.side,
          entryDate: existingPos.entry_date,
          exitDate: nowIso.slice(0, 10),
          entryPrice: existingPos.entry_price,
          exitPrice: livePx,
          shares: existingPos.shares,
          gross_pnl: Number(grossPnl.toFixed(2)),
          cost_fees: feeCalc.total_fee_deducted,
          pnl: Number(netPnl.toFixed(2)),
          pnlPct: entryNotional > 0 ? Number(((netPnl / entryNotional) * 100).toFixed(2)) : 0,
          exitReason: regimeBlocked ? 'REGIME_EXIT' : slHit ? 'STOP_LOSS' : tpHit ? 'TARGET' : 'SIGNAL',
        });
        delete positions[sym];
      }
    } else if (!regimeBlocked) {
      const entryEval = evaluateConditionBlocks(strategyIR?.entry_conditions || [], symBars, barsBySym);
      const lastIdx = symBars.length - 1;
      const wantLong = entryEval.longSignal[lastIdx];
      const wantShort = entryEval.shortSignal[lastIdx];
      if (wantLong || wantShort) {
        const side: 'BUY' | 'SELL' = wantShort && !wantLong ? 'SELL' : 'BUY';
        const totalEquity = cash + Object.values(positions).reduce((s, p) => s + p.market_value, 0);
        const budget = Math.min(cash, totalEquity * allocPct);
        const shares = Math.floor(budget / livePx);
        if (shares >= 1 && shares * livePx <= cash) {
          cash -= shares * livePx;
          positions[sym] = {
            symbol: sym,
            side,
            shares,
            entry_price: Number(livePx.toFixed(2)),
            entry_date: nowIso.slice(0, 10),
            last_price: livePx,
            market_value: Number((shares * livePx).toFixed(2)),
            unrealized_pnl: 0,
          };
        }
      }
    }
  }

  const posArray = Object.values(positions);
  const unrealizedPnl = posArray.reduce((s, p) => s + p.unrealized_pnl, 0);
  const livePnl = realizedPnl + unrealizedPnl;

  const runnerState: PaperRunnerState = {
    strategy_ir: strategyIR,
    execution_manifest: initialState.execution_manifest,
    strategy_id: initialState.strategy_id ?? null,
    strategy_revision: initialState.strategy_revision ?? null,
    execution: { capital, timeframe, broker, max_position_pct: maxPositionPct },
    execution_engine: 'CRUCIBLE_OHLCV_PAPER_V1',
    cash: Number(cash.toFixed(2)),
    positions,
    current_position: posArray[0] || null,
    trades,
    realized_pnl: Number(realizedPnl.toFixed(2)),
    unrealized_pnl: Number(unrealizedPnl.toFixed(2)),
    live_pnl: Number(livePnl.toFixed(2)),
    last_quotes: lastQuotes,
    last_evaluated_at: nowIso,
    position_source: 'LIVE_MARKET_PAPER_LEDGER',
  };

  return {
    runnerState,
    realizedPnl: runnerState.realized_pnl,
    unrealizedPnl: runnerState.unrealized_pnl,
    livePnl: runnerState.live_pnl,
    openPositionsCount: posArray.length,
  };
}

export async function sweepActivePaperBots(userId?: string): Promise<{
  evaluated: number;
  updated: number;
  errors: Array<{ id: string; error: string }>;
}> {
  const sb = createServiceClient();
  let query = sb
    .from('active_bots')
    .select('*')
    .eq('mode', 'PAPER')
    .eq('status', 'ACTIVE');

  if (userId) {
    query = query.eq('user_id', userId);
  }

  const { data: bots, error } = await query;
  if (error) throw error;

  let evaluated = 0;
  let updated = 0;
  const errors: Array<{ id: string; error: string }> = [];

  for (const bot of bots || []) {
    const rs = (bot.runner_state && typeof bot.runner_state === 'object' ? bot.runner_state : {}) as Partial<PaperRunnerState>;
    const strategyIR = rs.strategy_ir;
    if (!strategyIR || typeof strategyIR !== 'object') continue;

    evaluated += 1;
    try {
      const capital = Number(rs.execution?.capital ?? bot.capital ?? 25000);
      const timeframe = String(rs.execution?.timeframe ?? bot.timeframe ?? '1d');
      const broker = String(rs.execution?.broker ?? bot.broker ?? 'CRUCIBLE_PAPER');
      const maxPosPct = rs.execution?.max_position_pct;

      const tick = await evaluatePaperBotTick({
        initialState: rs,
        strategyIR,
        capital,
        timeframe,
        broker,
        maxPositionPct: maxPosPct,
      });

      const { error: updErr } = await sb
        .from('active_bots')
        .update({
          runner_state: tick.runnerState,
          realized_pnl: tick.realizedPnl,
          unrealized_pnl: tick.unrealizedPnl,
          live_pnl: tick.livePnl,
          open_positions: tick.openPositionsCount,
          state_revision: Number(bot.state_revision || 0) + 1,
        })
        .eq('id', bot.id)
        .eq('user_id', bot.user_id);

      if (updErr) {
        errors.push({ id: bot.id, error: updErr.message });
      } else {
        updated += 1;
      }
    } catch (err: any) {
      errors.push({ id: bot.id, error: err?.message || String(err) });
    }
  }

  return { evaluated, updated, errors };
}
