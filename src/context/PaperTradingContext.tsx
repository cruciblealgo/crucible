'use client';

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
} from 'react';
import { useDashboard } from '@/components/providers/DashboardContext';
import { logPaperTradeResult } from '@/lib/telemetry';
import { createClient, type CrucibleBrowserClient as SupabaseClient } from '@/lib/supabase/browser';

/* ═══════════════════════════════════════════ */
/*  Types                                      */
/* ═══════════════════════════════════════════ */

export type OrderType = 'MARKET' | 'LIMIT' | 'SL' | 'TP';
export type OrderSide = 'BUY' | 'SELL';
export type OrderStatus = 'OPEN' | 'CLOSED' | 'SL-HIT' | 'TP-HIT';

export interface TradeFees {
  slippage: number;
  stt: number;
  exchangeTurnover: number;
  total: number;
}

export interface PaperOrder {
  id: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  qty: number;
  entryPrice: number;
  executedPrice: number; // after slippage
  currentPrice: number;
  sl?: number;
  tp?: number;
  pnl: number;
  fees: TradeFees;
  status: OrderStatus;
  timestamp: string; // ISO string for serialization
}

export interface TradeMarker {
  time: number; // Unix timestamp in seconds
  position: 'aboveBar' | 'belowBar';
  color: string;
  shape: 'arrowUp' | 'arrowDown';
  text: string;
}

export interface ExecuteOptions {
  sl?: number;
  tp?: number;
  type?: OrderType;
}

interface PaperTradingContextType {
  positions: PaperOrder[];
  openPositions: PaperOrder[];
  closedPositions: PaperOrder[];
  tradeMarkers: TradeMarker[];
  totalPnl: number;
  todayPnl: number;
  totalFees: number;
  executeBuy: (symbol: string, qty: number, price: number, options?: ExecuteOptions) => PaperOrder | null;
  executeSell: (symbol: string, qty: number, price: number, options?: ExecuteOptions) => PaperOrder | null;
  squareOffAll: () => void;
  updatePositionPrices: (symbol: string, newPrice: number) => void;
  clearHistory: () => void;
}

/* ═══════════════════════════════════════════ */
/*  Constants                                  */
/* ═══════════════════════════════════════════ */

const SLIPPAGE_RATE = 0.0005; // 0.05%
const STT_RATE = 0.00025; // 0.025% on sell side
const EXCHANGE_TURNOVER_RATE = 0.0000345; // 0.00345%

const STORAGE_KEY = 'qp-paper-positions';
const MARKERS_KEY = 'qp-trade-markers';

/* ═══════════════════════════════════════════ */
/*  Fee Calculation                            */
/* ═══════════════════════════════════════════ */

function calculateFees(
  side: OrderSide,
  qty: number,
  price: number
): TradeFees {
  const tradeValue = qty * price;
  const slippage = tradeValue * SLIPPAGE_RATE;
  // STT is only on sell side for intraday equity
  const stt = side === 'SELL' ? tradeValue * STT_RATE : 0;
  const exchangeTurnover = tradeValue * EXCHANGE_TURNOVER_RATE;
  const total = slippage + stt + exchangeTurnover;

  return {
    slippage: Math.round(slippage * 100) / 100,
    stt: Math.round(stt * 100) / 100,
    exchangeTurnover: Math.round(exchangeTurnover * 100) / 100,
    total: Math.round(total * 100) / 100,
  };
}

function applySlippage(price: number, side: OrderSide): number {
  // Buy: price goes slightly up; Sell: price goes slightly down
  const slippageMultiplier = side === 'BUY' ? 1 + SLIPPAGE_RATE : 1 - SLIPPAGE_RATE;
  return Math.round(price * slippageMultiplier * 100) / 100;
}

function generateOrderId(): string {
  return `PO-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

/* ═══════════════════════════════════════════ */
/*  Context                                    */
/* ═══════════════════════════════════════════ */

const PaperTradingContext = createContext<PaperTradingContextType | undefined>(undefined);

export function PaperTradingProvider({ children }: { children: React.ReactNode }) {
  const { paperBalance, updatePaperBalance, resetPaperBalance } = useDashboard();
  const [positions, setPositions] = useState<PaperOrder[]>([]);
  const [tradeMarkers, setTradeMarkers] = useState<TradeMarker[]>([]);
  const [mounted, setMounted] = useState(false);
  const [supabase, setSupabase] = useState<SupabaseClient | null>(null);

  useEffect(() => {
    // Only instantiates in the actual browser, never during build-time SSR
    setSupabase(createClient());
  }, []);

  // ── Hydrate from localStorage ──
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as PaperOrder[];
        setPositions(parsed);
      }
      const storedMarkers = localStorage.getItem(MARKERS_KEY);
      if (storedMarkers) {
        setTradeMarkers(JSON.parse(storedMarkers));
      }
    } catch (e) {
      console.error('[PaperTrading] Failed to hydrate positions:', e);
    }
    setMounted(true);
  }, []);

  // ── Persist positions ──
  useEffect(() => {
    if (mounted) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(positions));
    }
  }, [positions, mounted]);

  // ── Persist markers ──
  useEffect(() => {
    if (mounted) {
      localStorage.setItem(MARKERS_KEY, JSON.stringify(tradeMarkers));
    }
  }, [tradeMarkers, mounted]);

  // ── Computed values ──
  const openPositions = useMemo(
    () => positions.filter((p) => p.status === 'OPEN'),
    [positions]
  );

  const closedPositions = useMemo(
    () => positions.filter((p) => p.status !== 'OPEN'),
    [positions]
  );

  const totalPnl = useMemo(
    () => positions.reduce((sum, p) => sum + p.pnl, 0),
    [positions]
  );

  const todayPnl = useMemo(() => {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    return positions
      .filter((p) => new Date(p.timestamp) >= todayStart)
      .reduce((sum, p) => sum + p.pnl, 0);
  }, [positions]);

  const totalFees = useMemo(
    () => positions.reduce((sum, p) => sum + p.fees.total, 0),
    [positions]
  );

  // ── Add trade marker ──
  const addMarker = useCallback((side: OrderSide, price: number, symbol: string, qty: number) => {
    const marker: TradeMarker = {
      time: Math.floor(Date.now() / 1000),
      position: side === 'BUY' ? 'belowBar' : 'aboveBar',
      color: side === 'BUY' ? '#10B981' : '#F43F5E',
      shape: side === 'BUY' ? 'arrowUp' : 'arrowDown',
      text: `${side} ${qty}x @ ₹${price.toFixed(2)}`,
    };
    setTradeMarkers((prev) => [...prev, marker]);
  }, []);

  // ── Execute Buy ──
  const executeBuy = useCallback(
    (symbol: string, qty: number, price: number, options?: ExecuteOptions): PaperOrder | null => {
      const executedPrice = applySlippage(price, 'BUY');
      const fees = calculateFees('BUY', qty, executedPrice);
      const totalCost = qty * executedPrice + fees.total;

      if (paperBalance < totalCost) {
        console.warn('[PaperTrading] Insufficient balance for BUY order');
        return null;
      }

      const order: PaperOrder = {
        id: generateOrderId(),
        symbol,
        side: 'BUY',
        type: options?.type ?? 'MARKET',
        qty,
        entryPrice: price,
        executedPrice,
        currentPrice: executedPrice,
        sl: options?.sl,
        tp: options?.tp,
        pnl: -fees.total, // initial PnL is negative (fees)
        fees,
        status: 'OPEN',
        timestamp: new Date().toISOString(),
      };

      setPositions((prev) => [...prev, order]);
      updatePaperBalance(-totalCost);
      addMarker('BUY', executedPrice, symbol, qty);

      // Fire-and-forget telemetry
      logPaperTradeResult({
        symbol,
        side: 'BUY',
        qty,
        entryPrice: executedPrice,
        pnl: 0,
        fees: fees.total,
      });

      return order;
    },
    [paperBalance, updatePaperBalance, addMarker]
  );

  // ── Execute Sell ──
  const executeSell = useCallback(
    (symbol: string, qty: number, price: number, options?: ExecuteOptions): PaperOrder | null => {
      const executedPrice = applySlippage(price, 'SELL');
      const fees = calculateFees('SELL', qty, executedPrice);

      const order: PaperOrder = {
        id: generateOrderId(),
        symbol,
        side: 'SELL',
        type: options?.type ?? 'MARKET',
        qty,
        entryPrice: price,
        executedPrice,
        currentPrice: executedPrice,
        sl: options?.sl,
        tp: options?.tp,
        pnl: -fees.total,
        fees,
        status: 'OPEN',
        timestamp: new Date().toISOString(),
      };

      // For a sell, we credit the trade value minus fees
      const creditAmount = qty * executedPrice - fees.total;
      setPositions((prev) => [...prev, order]);
      updatePaperBalance(creditAmount);
      addMarker('SELL', executedPrice, symbol, qty);

      logPaperTradeResult({
        symbol,
        side: 'SELL',
        qty,
        entryPrice: executedPrice,
        pnl: 0,
        fees: fees.total,
      });

      return order;
    },
    [updatePaperBalance, addMarker]
  );

  // ── Square Off All Open Positions ──
  const squareOffAll = useCallback(() => {
    setPositions((prev) =>
      prev.map((p) => {
        if (p.status !== 'OPEN') return p;

        const closeFees = calculateFees(
          p.side === 'BUY' ? 'SELL' : 'BUY',
          p.qty,
          p.currentPrice
        );

        const rawPnl =
          p.side === 'BUY'
            ? (p.currentPrice - p.executedPrice) * p.qty
            : (p.executedPrice - p.currentPrice) * p.qty;

        const netPnl = rawPnl - p.fees.total - closeFees.total;

        // Credit back the position value + PnL
        const creditAmount = p.qty * p.currentPrice - closeFees.total;
        if (p.side === 'BUY') {
          updatePaperBalance(creditAmount);
        }

        addMarker(
          p.side === 'BUY' ? 'SELL' : 'BUY',
          p.currentPrice,
          p.symbol,
          p.qty
        );

        logPaperTradeResult({
          symbol: p.symbol,
          side: p.side === 'BUY' ? 'SELL' : 'BUY',
          qty: p.qty,
          entryPrice: p.executedPrice,
          exitPrice: p.currentPrice,
          pnl: netPnl,
          fees: p.fees.total + closeFees.total,
        });

        return {
          ...p,
          pnl: Math.round(netPnl * 100) / 100,
          fees: {
            slippage: p.fees.slippage + closeFees.slippage,
            stt: p.fees.stt + closeFees.stt,
            exchangeTurnover: p.fees.exchangeTurnover + closeFees.exchangeTurnover,
            total: Math.round((p.fees.total + closeFees.total) * 100) / 100,
          },
          status: 'CLOSED' as OrderStatus,
        };
      })
    );
  }, [updatePaperBalance, addMarker]);

  // ── Update Position Prices (for live price feeds) ──
  const updatePositionPrices = useCallback(
    (symbol: string, newPrice: number) => {
      setPositions((prev) =>
        prev.map((p) => {
          if (p.symbol !== symbol || p.status !== 'OPEN') return p;

          const rawPnl =
            p.side === 'BUY'
              ? (newPrice - p.executedPrice) * p.qty
              : (p.executedPrice - newPrice) * p.qty;

          const netPnl = rawPnl - p.fees.total;

          // Check SL/TP triggers
          let newStatus: OrderStatus = 'OPEN';
          if (p.sl !== undefined) {
            if (
              (p.side === 'BUY' && newPrice <= p.sl) ||
              (p.side === 'SELL' && newPrice >= p.sl)
            ) {
              newStatus = 'SL-HIT';
            }
          }
          if (p.tp !== undefined) {
            if (
              (p.side === 'BUY' && newPrice >= p.tp) ||
              (p.side === 'SELL' && newPrice <= p.tp)
            ) {
              newStatus = 'TP-HIT';
            }
          }

          if (newStatus !== 'OPEN') {
            // Auto-close
            const closeFees = calculateFees(
              p.side === 'BUY' ? 'SELL' : 'BUY',
              p.qty,
              newPrice
            );
            const closePnl = rawPnl - p.fees.total - closeFees.total;

            if (p.side === 'BUY') {
              updatePaperBalance(p.qty * newPrice - closeFees.total);
            }

            addMarker(
              p.side === 'BUY' ? 'SELL' : 'BUY',
              newPrice,
              p.symbol,
              p.qty
            );

            return {
              ...p,
              currentPrice: newPrice,
              pnl: Math.round(closePnl * 100) / 100,
              fees: {
                slippage: p.fees.slippage + closeFees.slippage,
                stt: p.fees.stt + closeFees.stt,
                exchangeTurnover: p.fees.exchangeTurnover + closeFees.exchangeTurnover,
                total: Math.round((p.fees.total + closeFees.total) * 100) / 100,
              },
              status: newStatus,
            };
          }

          return {
            ...p,
            currentPrice: newPrice,
            pnl: Math.round(netPnl * 100) / 100,
          };
        })
      );
    },
    [updatePaperBalance, addMarker]
  );

  // ── Clear all history ──
  const clearHistory = useCallback(() => {
    setPositions([]);
    setTradeMarkers([]);
  }, []);

  return (
    <PaperTradingContext.Provider
      value={{
        positions,
        openPositions,
        closedPositions,
        tradeMarkers,
        totalPnl,
        todayPnl,
        totalFees,
        executeBuy,
        executeSell,
        squareOffAll,
        updatePositionPrices,
        clearHistory,
      }}
    >
      {children}
    </PaperTradingContext.Provider>
  );
}

export function usePaperTrading() {
  const context = useContext(PaperTradingContext);
  if (!context) {
    throw new Error('usePaperTrading must be used within a PaperTradingProvider');
  }
  return context;
}
