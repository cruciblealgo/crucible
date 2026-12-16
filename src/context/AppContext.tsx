'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';

export interface StrategyIndicator {
  name: string;
  period: number;
  params?: Record<string, unknown>;
}

export interface StrategyRules {
  entry: string[];
  exit: string[];
  stop_loss: string;
  take_profit: string;
}

export interface StrategyJSON {
  strategy_name: string;
  description?: string;
  timeframe: string;
  rules?: StrategyRules;
  python_code?: string;
  pinescript_code?: string;
  // Additional / backward-compatible properties
  symbol: string;
  indicators: StrategyIndicator[];
  entry_rules: string;
  exit_rules: string;
  stop_loss_pct: number;
  target_pct: number;
}

export interface EquityCurvePoint {
  time: string;
  value: number;
  date?: string;
  equity?: number;
  nifty50?: number;
  nifty500?: number;
  benchmark?: number;
  benchmark_label?: string;
}

export interface MonthlyReturnPoint {
  year: number;
  month: string;
  return_pct: number;
}

export interface TradeLogItem {
  trade_id: number;
  symbol: string;
  type: 'BUY' | 'SELL';
  entry_time: string;
  exit_time: string;
  entry_price: number;
  exit_price: number;
  pnl: number;
  net_pnl_after_fees: number;
  holding_period_bars: number;
  data_source?: 'bhav' | 'bs_synthetic' | string;
  iv_used?: number | null;
  spot_entry?: number | null;
  price_note?: string;
}

export interface BacktestResults {
  strategy_name: string;
  symbol: string;
  metrics?: {
    total_return_pct: number;
    win_rate_pct: number;
    max_drawdown_pct: number;
    sharpe_ratio: number;
    sortino_ratio: number;
    profit_factor: number;
    max_drawdown_duration: string;
    expectancy: number;
    total_trades: number;
    alpha_vs_nifty50?: number;
    alpha_vs_nifty500?: number;
    alpha_vs_benchmark?: number;
    nifty50_return_pct?: number;
    nifty500_return_pct?: number;
    benchmark_return_pct?: number;
  };
  time_series?: {
    equity_curve: EquityCurvePoint[];
    underwater_chart: EquityCurvePoint[];
    benchmarks?: {
      nifty50?: EquityCurvePoint[];
      nifty500?: EquityCurvePoint[];
      assetBenchmark?: EquityCurvePoint[];
      benchmarkLabel?: string;
    };
  };
  benchmarks?: {
    nifty50?: EquityCurvePoint[];
    nifty500?: EquityCurvePoint[];
    assetBenchmark?: EquityCurvePoint[];
    benchmarkLabel?: string;
    nifty50_return_pct?: number;
    nifty500_return_pct?: number;
    benchmark_return_pct?: number;
    alpha_vs_nifty50?: number;
    alpha_vs_nifty500?: number;
    alpha_vs_benchmark?: number;
  };
  monthly_returns?: MonthlyReturnPoint[];
  trade_log?: TradeLogItem[];
  total_return_pct: number;
  win_rate_pct: number;
  max_drawdown_pct: number;
  sharpe_ratio: number;
  sortino_ratio?: number;
  profit_factor: number;
  max_drawdown_duration?: string;
  expectancy?: number;
  total_trades: number;
  avg_trade_duration: string;
  equity_curve: EquityCurvePoint[];
  underwater_chart?: EquityCurvePoint[];
  trades?: {
    type: 'BUY' | 'SELL';
    date: string;
    pnl: number;
    trade_id?: number;
    symbol?: string;
    entryPrice?: number;
    entry_price?: number;
    exitPrice?: number;
    exit_price?: number;
    close?: number;
    net_pnl_after_fees?: number;
    holding_bars?: number;
    holding_period_bars?: number;
    entry_time?: string;
    exit_time?: string;
    entryDate?: string;
    entry_date?: string;
    exitDate?: string;
    exit_date?: string;
    entryTime?: string;
    exitTime?: string;
    side?: string;
    data_source?: string;
    iv_used?: number | null;
    spot_entry?: number | null;
  }[];
}

import {
  GlobalMarketRegime,
  toCanonicalRegime,
  getMicrostructureConfig,
  UsMicrostructureConfig,
  InMicrostructureConfig,
} from '@/config/marketMicrostructure';

export type MarketRegime = 'US' | 'INDIA' | 'US_EQUITIES' | 'IN_EQUITIES_FO';

interface AppContextType {
  isProMode: boolean;
  setIsProMode: (val: boolean) => void;
  toggleProMode: () => void;
  marketRegime: 'US' | 'INDIA';
  marketRegimeCode: GlobalMarketRegime;
  microstructureConfig: UsMicrostructureConfig | InMicrostructureConfig;
  setMarketRegime: (regime: MarketRegime) => void;
  toggleMarketRegime: () => void;
  resetMarketRegimeToAuto: () => Promise<void>;
  isManualMarketOverride: boolean;
  detectedCountry: string | null;
  detectedFlag: string;
  detectedIp: string | null;
  isGeoDetecting: boolean;
  theme: 'minimal' | 'neon';
  setTheme: (t: 'minimal' | 'neon') => void;
  toggleTheme: () => void;
  currentStrategy: StrategyJSON | null;
  setCurrentStrategy: React.Dispatch<React.SetStateAction<StrategyJSON | null>>;
  backtestResults: BacktestResults | null;
  setBacktestResults: React.Dispatch<React.SetStateAction<BacktestResults | null>>;
}

import { useAuth } from '@/components/providers/AuthProvider';

const STORAGE_KEY_MODE = 'qp-mode';
const STORAGE_KEY_THEME = 'qp-theme';
const STORAGE_KEY_REGIME = 'crucible_market_regime';
const STORAGE_KEY_REGIME_MANUAL = 'crucible_market_regime_manual';

const AppContext = createContext<AppContextType | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { tier } = useAuth();
  const [isProModeManual, setIsProModeManual] = useState<boolean>(false);
  const [marketRegime, setMarketRegimeState] = useState<'US' | 'INDIA'>('INDIA');
  const [isManualMarketOverride, setIsManualMarketOverride] = useState<boolean>(false);
  const [detectedCountry, setDetectedCountry] = useState<string | null>(null);
  const [detectedFlag, setDetectedFlag] = useState<string>('🇮🇳');
  const [detectedIp, setDetectedIp] = useState<string | null>(null);
  const [isGeoDetecting, setIsGeoDetecting] = useState<boolean>(true);
  const [currentStrategy, setCurrentStrategy] = useState<StrategyJSON | null>(null);
  const [backtestResults, setBacktestResults] = useState<BacktestResults | null>(null);

  useEffect(() => {
    const storedMode = localStorage.getItem(STORAGE_KEY_MODE);
    if (storedMode === 'pro') {
      setIsProModeManual(true);
    } else if (storedMode === 'simple') {
      setIsProModeManual(false);
    }

    const storedRegime = localStorage.getItem(STORAGE_KEY_REGIME);
    const hasManualChoice = localStorage.getItem(STORAGE_KEY_REGIME_MANUAL) === 'true';
    setIsManualMarketOverride(hasManualChoice);

    // 1. Immediate synchronous timezone heuristic for instant zero-flicker render
    let initialHeuristicRegime: 'US' | 'INDIA' = 'INDIA';
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      const offset = new Date().getTimezoneOffset(); // -330 for IST (UTC+5:30)
      if (tz.includes('Calcutta') || tz.includes('Kolkata') || offset === -330) {
        initialHeuristicRegime = 'INDIA';
      } else {
        initialHeuristicRegime = 'US';
      }
    } catch {
      initialHeuristicRegime = 'INDIA';
    }

    if (hasManualChoice && storedRegime) {
      const canonical = toCanonicalRegime(storedRegime);
      const legacy: 'US' | 'INDIA' = canonical === 'US_EQUITIES' ? 'US' : 'INDIA';
      setMarketRegimeState(legacy);
      setDetectedFlag(canonical === 'US_EQUITIES' ? '🇺🇸' : '🇮🇳');
    } else {
      setMarketRegimeState(initialHeuristicRegime);
      setDetectedFlag(initialHeuristicRegime === 'US' ? '🇺🇸' : '🇮🇳');
    }

    // 2. Query server /api/geo to resolve real IP address country
    fetch('/api/geo')
      .then((res) => res.json())
      .then((geoData) => {
        if (geoData?.success && geoData.marketRegime) {
          setDetectedCountry(geoData.country || null);
          setDetectedFlag(geoData.flag || (geoData.marketRegime === 'INDIA' ? '🇮🇳' : '🇺🇸'));
          setDetectedIp(geoData.ip || null);

          // If the user hasn't explicitly clicked a manual override, align directly to their IP address
          const currentManual = localStorage.getItem(STORAGE_KEY_REGIME_MANUAL) === 'true';
          if (!currentManual) {
            setMarketRegimeState(geoData.marketRegime);
            try {
              localStorage.setItem(STORAGE_KEY_REGIME, geoData.marketRegime);
            } catch {}
          }
        }
      })
      .catch((err) => {
        console.warn('[GeoIP Detection Notice]:', err);
      })
      .finally(() => {
        setIsGeoDetecting(false);
      });
  }, []);

  const isProTier = tier === 'pro' || tier === 'institutional';
  const isProMode = isProTier || isProModeManual;

  const setIsProMode = useCallback((val: boolean) => {
    setIsProModeManual(val);
    localStorage.setItem(STORAGE_KEY_MODE, val ? 'pro' : 'simple');
  }, []);

  const toggleProMode = useCallback(() => {
    setIsProModeManual((prev) => {
      const next = !prev;
      localStorage.setItem(STORAGE_KEY_MODE, next ? 'pro' : 'simple');
      return next;
    });
  }, []);

  const setMarketRegime = useCallback((regime: MarketRegime) => {
    const canonical = toCanonicalRegime(regime);
    const legacy: 'US' | 'INDIA' = canonical === 'US_EQUITIES' ? 'US' : 'INDIA';
    setMarketRegimeState(legacy);
    setIsManualMarketOverride(true);
    setDetectedFlag(legacy === 'US' ? '🇺🇸' : '🇮🇳');
    try {
      localStorage.setItem(STORAGE_KEY_REGIME, canonical);
      localStorage.setItem(STORAGE_KEY_REGIME_MANUAL, 'true');
    } catch {
      // ignore
    }
  }, []);

  const resetMarketRegimeToAuto = useCallback(async () => {
    setIsManualMarketOverride(false);
    setIsGeoDetecting(true);
    try {
      localStorage.removeItem(STORAGE_KEY_REGIME_MANUAL);
    } catch {}

    let fallbackRegime: 'US' | 'INDIA' = 'INDIA';
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      const offset = new Date().getTimezoneOffset();
      fallbackRegime = tz.includes('Calcutta') || tz.includes('Kolkata') || offset === -330 ? 'INDIA' : 'US';
    } catch {}

    try {
      const res = await fetch('/api/geo', { cache: 'no-store' });
      const geoData = await res.json();
      if (geoData?.success && geoData.marketRegime) {
        setDetectedCountry(geoData.country || null);
        setDetectedFlag(geoData.flag || (geoData.marketRegime === 'INDIA' ? '🇮🇳' : '🇺🇸'));
        setDetectedIp(geoData.ip || null);
        setMarketRegimeState(geoData.marketRegime);
        try {
          localStorage.setItem(STORAGE_KEY_REGIME, geoData.marketRegime);
        } catch {}
        return;
      }
    } catch {
      // ignore and apply timezone heuristic
    } finally {
      setIsGeoDetecting(false);
    }

    setMarketRegimeState(fallbackRegime);
    setDetectedFlag(fallbackRegime === 'US' ? '🇺🇸' : '🇮🇳');
  }, []);

  const toggleMarketRegime = useCallback(() => {
    setMarketRegimeState((prev) => {
      const next: 'US' | 'INDIA' = prev === 'US' ? 'INDIA' : 'US';
      const canonical = next === 'US' ? 'US_EQUITIES' : 'IN_EQUITIES_FO';
      setIsManualMarketOverride(true);
      setDetectedFlag(next === 'US' ? '🇺🇸' : '🇮🇳');
      try {
        localStorage.setItem(STORAGE_KEY_REGIME, canonical);
        localStorage.setItem(STORAGE_KEY_REGIME_MANUAL, 'true');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const marketRegimeCode: GlobalMarketRegime = marketRegime === 'US' ? 'US_EQUITIES' : 'IN_EQUITIES_FO';
  const microstructureConfig = useMemo(() => getMicrostructureConfig(marketRegimeCode), [marketRegimeCode]);

  const theme: 'minimal' | 'neon' = 'minimal';

  const setTheme = useCallback((_t: 'minimal' | 'neon') => {}, []);
  const toggleTheme = useCallback(() => {}, []);

  return (
    <AppContext.Provider
      value={{
        isProMode,
        setIsProMode,
        toggleProMode,
        marketRegime,
        marketRegimeCode,
        microstructureConfig,
        setMarketRegime,
        toggleMarketRegime,
        resetMarketRegimeToAuto,
        isManualMarketOverride,
        detectedCountry,
        detectedFlag,
        detectedIp,
        isGeoDetecting,
        theme,
        setTheme,
        toggleTheme,
        currentStrategy,
        setCurrentStrategy,
        backtestResults,
        setBacktestResults,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
