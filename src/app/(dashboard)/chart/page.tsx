'use client';

import React, { useEffect, useRef, useState, useMemo, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  CandlestickChart,
  Clock,
  TrendingUp,
  TrendingDown,
  Activity,
  Target,
  BarChart3,
  Play,
  Rocket,
  Sparkles,
  Search,
  Check,
  Code2,
  Layers,
  Maximize2,
  Minimize2,
  RotateCcw,
  BookOpen,
  RefreshCw,
  Building2,
  Lock,
  ShieldCheck,
  Zap,
  ArrowRight,
  ArrowLeft,
  PanelLeft,
  Radio,
  ExternalLink,
  ChevronRight,
  ChevronLeft,
  ChevronUp,
  Calendar,
  MousePointer,
  Minus,
  Trash2,
  Eye,
  EyeOff,
  Copy,
  X,
  AlertTriangle,
  SlidersHorizontal,
  ChevronDown,
  Edit3,
  LayoutGrid,
  Undo2,
  Paintbrush,
  Type,
  Smile,
  Ruler,
  ZoomIn,
  Magnet,
  Settings,
  Plus,
  Crosshair,
  Triangle,
  Scale,
} from 'lucide-react';
import { UserManualModal } from '@/components/manual/UserManualModal';
import { DeployBrokerModal } from '@/components/deploy/DeployBrokerModal';
import { ConnectBrokerButton } from '@/components/broker/ConnectBrokerButton';
import { CrucibleIcon } from '@/components/brand/CrucibleLogo';
import { ENABLE_LEGACY_MARKETS } from '@/config/features';
import ChartDrawingCanvas, { type DrawingTool, type DrawingItem } from '@/components/chart/ChartDrawingCanvas';
import {
  IndicatorsModal,
  type ChartIndicatorConfig,
} from '@/components/chart/IndicatorsModal';
import {
  calculateEMA,
  calculateSMA,
  calculateVWAP,
  calculateRSI,
  calculateBollingerBands,
  calculateSupertrend,
} from '@/lib/chart-indicators';
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  createSeriesMarkers,
  ColorType,
  CrosshairMode,
  PriceScaleMode,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type SeriesMarker,
  type Time,
  type ISeriesMarkersPluginApi,
} from 'lightweight-charts';
import { useApp } from '@/context/AppContext';
import { useAuth } from '@/components/providers/AuthProvider';
import { usePaperTrading } from '@/context/PaperTradingContext';
import { useBroker } from '@/context/BrokerContext';
import { STOCK_DICTIONARY } from '@/lib/stockDictionary';
import { isMarketSessionOpen, isUsMarketSymbol, getMarketSessionInfo } from '@/lib/market-hours';

const POPULAR_SYMBOLS = [
  'NSE:NIFTY',
  'NSE:BANKNIFTY',
  'NSE:FINNIFTY',
  'BSE:SENSEX',
  'US:SPY',
  'US:QQQ',
  'US:NVDA',
  'US:AAPL',
  'US:MSFT',
  'US:TSLA',
  'NSE:RELIANCE',
  'NSE:HDFCBANK',
  'NSE:TCS',
];

const TIMEFRAMES = ['1m', '3m', '5m', '15m', '1H', '1D'] as const;

interface RangePreset {
  label: string;
  timeframe: '1m' | '5m' | '15m' | '1H' | '1D';
  days: number;
}

const RANGE_PRESETS: RangePreset[] = [
  { label: '1D', timeframe: '1m', days: 1 },
  { label: '5D', timeframe: '5m', days: 5 },
  { label: '1M', timeframe: '5m', days: 30 },
  { label: '3M', timeframe: '15m', days: 90 },
  { label: '6M', timeframe: '1H', days: 180 },
  { label: '1Y', timeframe: '1D', days: 365 },
  { label: '5Y', timeframe: '1D', days: 1825 },
  { label: 'ALL', timeframe: '1D', days: 3650 },
];

interface CandleItem {
  time: number; // Unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface NormalizedTrade {
  id: number | string;
  type: 'BUY' | 'SELL';
  entryTime: number; // Unix seconds
  entryPrice: number;
  exitTime?: number;
  exitPrice?: number;
  pnl: number;
  netPnl: number;
  pnlPct: number;
  holdingBars: number;
  symbol: string;
  barIndex?: number;
  exitBarIndex?: number;
}

const DEFAULT_PINESCRIPT = `//@version=5
strategy("Crucible Institutional Strategy", overlay=true, initial_capital=1000000)

// Indicators
fastEma = ta.ema(close, 9)
slowEma = ta.ema(close, 21)
rsiVal = ta.rsi(close, 14)

// Entry Conditions
longCondition = ta.crossover(fastEma, slowEma) and rsiVal > 50
if (longCondition)
    strategy.entry("Quant Buy", strategy.long)

// Exit Conditions
exitCondition = ta.crossunder(fastEma, slowEma) or rsiVal < 40
if (exitCondition)
    strategy.close("Quant Buy")

// Risk Management
strategy.exit("TP/SL", "Quant Buy", stop=close*0.99, limit=close*1.025)
plot(fastEma, color=color.gray, title="Fast EMA")
plot(slowEma, color=color.orange, title="Slow EMA")
`;

interface MarketSymbolItem {
  symbol: string;
  name: string;
  category: 'Indices' | 'Stocks' | 'Crypto' | 'Commodities';
  exchange: string;
}

const FREE_BENCHMARK_SYMBOLS = new Set([
  'NSE:NIFTY',
  'NSE:BANKNIFTY',
  'NSE:FINNIFTY',
  'BSE:SENSEX',
  'NSE:RELIANCE',
  'NSE:HDFCBANK',
  'NSE:TCS',
  'US:SPY',
  'US:QQQ',
  'US:NVDA',
  'US:AAPL',
  'US:MSFT',
  'US:TSLA',
  'US:GLD',
  'US:USO',
  'US:TLT',
]);

function isFreeBenchmarkSymbol(symbol: string): boolean {
  if (!symbol) return false;
  const upper = symbol.toUpperCase().trim();
  if (FREE_BENCHMARK_SYMBOLS.has(upper)) return true;
  if (upper.startsWith('US:') || upper.startsWith('NASDAQ:') || upper.startsWith('NYSE:')) return true;
  const stripped = upper.replace(/^NSE:|^BSE:|^MCX:|^BINANCE:|^US:|^NASDAQ:|^NYSE:/i, '').trim();
  const benchmarkKeys = [
    'SPY',
    'QQQ',
    'NVDA',
    'AAPL',
    'MSFT',
    'TSLA',
    'GLD',
    'USO',
    'TLT',
    'NIFTY',
    'NIFTY50',
    'NIFTY 50',
    'BANKNIFTY',
    'BANK NIFTY',
    'NIFTY BANK',
    'FINNIFTY',
    'NIFTY FIN SERVICE',
    'SENSEX',
    'BSE SENSEX',
    'RELIANCE',
    'HDFCBANK',
    'TCS',
    'CRUDEOIL',
    'CRUDE OIL',
    'CRUDE',
    'GOLD',
    'SILVER',
  ];
  return benchmarkKeys.includes(stripped);
}

function normalizeSymbol(sym: string, regime?: 'INDIA' | 'US'): string {
  if (!sym) return regime === 'US' ? 'US:SPY' : 'NSE:NIFTY';
  const clean = sym.toUpperCase().trim();
  if (
    clean === 'NIFTY' ||
    clean === 'NIFTY50' ||
    clean === 'NIFTY 50' ||
    clean === 'NSE:NIFTY50' ||
    clean === 'NSE:NIFTY 50'
  ) {
    return 'NSE:NIFTY';
  }
  if (
    clean === 'BANKNIFTY' ||
    clean === 'BANK NIFTY' ||
    clean === 'NSE:BANK NIFTY' ||
    clean === 'NSE:BANKNIFTY'
  ) {
    return 'NSE:BANKNIFTY';
  }
  if (clean === 'FINNIFTY' || clean === 'FIN NIFTY' || clean === 'NSE:FINNIFTY') {
    return 'NSE:FINNIFTY';
  }
  if (clean === 'SENSEX' || clean === 'BSE:SENSEX') {
    return 'BSE:SENSEX'; // ✅ FIX: SENSEX is a BSE index, not NSE
  }
  // US Equities and ETFs
  if (
    clean === 'SPY' ||
    clean === 'US:SPY' ||
    clean === 'NYSE:SPY' ||
    clean === 'QQQ' ||
    clean === 'US:QQQ' ||
    clean === 'NASDAQ:QQQ' ||
    clean === 'NVDA' ||
    clean === 'US:NVDA' ||
    clean === 'NASDAQ:NVDA' ||
    clean === 'AAPL' ||
    clean === 'US:AAPL' ||
    clean === 'NASDAQ:AAPL' ||
    clean === 'MSFT' ||
    clean === 'US:MSFT' ||
    clean === 'NASDAQ:MSFT' ||
    clean === 'TSLA' ||
    clean === 'US:TSLA' ||
    clean === 'NASDAQ:TSLA' ||
    clean === 'GLD' ||
    clean === 'US:GLD' ||
    clean === 'NYSE:GLD' ||
    clean === 'USO' ||
    clean === 'US:USO' ||
    clean === 'NYSE:USO' ||
    clean === 'TLT' ||
    clean === 'US:TLT' ||
    clean === 'NASDAQ:TLT'
  ) {
    return clean.startsWith('US:') ? clean : `US:${clean.replace(/^(NASDAQ:|NYSE:)/, '')}`;
  }


  // US Equities & ETFs (NYSE / NASDAQ)
  if (
    regime === 'US' ||
    isUsMarketSymbol(clean) ||
    clean.startsWith('US:') ||
    clean.startsWith('NASDAQ:') ||
    clean.startsWith('NYSE:') ||
    clean.startsWith('AMEX:')
  ) {
    const stripped = clean.replace(/^US:|^NASDAQ:|^NYSE:|^AMEX:/i, '').trim();
    return `US:${stripped}`;
  }
  if (!clean.includes(':')) {
    return `NSE:${clean}`;
  }
  return clean;
}

function sanitizeCandleItems(rawList: any[]): CandleItem[] {
  if (!rawList || !Array.isArray(rawList)) return [];
  const parsed = rawList
    .map((c: any) => {
      let tSec: number;
      if (typeof c.timestamp === 'number' && c.timestamp > 0) {
        tSec = c.timestamp > 1e11 ? Math.floor(c.timestamp / 1000) : c.timestamp;
      } else if (typeof c.time === 'number' && c.time > 0) {
        tSec = c.time > 1e11 ? Math.floor(c.time / 1000) : c.time;
      } else if (c.date && c.time && typeof c.time === 'string') {
        tSec = Math.floor(new Date(`${c.date}T${c.time}:00Z`).getTime() / 1000);
      } else if (typeof c.time === 'string' && !isNaN(Number(c.time))) {
        const num = Number(c.time);
        tSec = num > 1e11 ? Math.floor(num / 1000) : num;
      } else {
        tSec = 0;
      }
      return {
        time: tSec,
        open: Number(c.open) || 0,
        high: Number(c.high) || 0,
        low: Number(c.low) || 0,
        close: Number(c.close) || 0,
        volume: Number(c.volume) || 0,
      };
    })
    .filter((c: CandleItem) => c.time > 0 && c.close > 0);

  // Deduplicate and sort chronologically
  const map = new Map<number, CandleItem>();
  for (const c of parsed) {
    map.set(c.time, c);
  }
  return Array.from(map.values()).sort((a, b) => a.time - b.time);
}

const MARKET_SYMBOLS: MarketSymbolItem[] = [
  // ── Open Benchmark Feeds (Free For All Users) ──
  // 🇺🇸 US Equities & Benchmark ETFs
  { symbol: 'US:SPY', name: 'SPDR S&P 500 ETF Trust', category: 'Indices', exchange: 'NYSE' },
  { symbol: 'US:QQQ', name: 'Invesco QQQ Trust (Nasdaq-100)', category: 'Indices', exchange: 'NASDAQ' },
  { symbol: 'US:DIA', name: 'SPDR Dow Jones Industrial Average ETF', category: 'Indices', exchange: 'NYSE' },
  { symbol: 'US:IWM', name: 'iShares Russell 2000 ETF', category: 'Indices', exchange: 'NYSE' },
  { symbol: 'US:NVDA', name: 'NVIDIA Corporation', category: 'Stocks', exchange: 'NASDAQ' },
  { symbol: 'US:AAPL', name: 'Apple Inc.', category: 'Stocks', exchange: 'NASDAQ' },
  { symbol: 'US:MSFT', name: 'Microsoft Corporation', category: 'Stocks', exchange: 'NASDAQ' },
  { symbol: 'US:AMZN', name: 'Amazon.com, Inc.', category: 'Stocks', exchange: 'NASDAQ' },
  { symbol: 'US:META', name: 'Meta Platforms, Inc.', category: 'Stocks', exchange: 'NASDAQ' },
  { symbol: 'US:GOOGL', name: 'Alphabet Inc. (Google)', category: 'Stocks', exchange: 'NASDAQ' },
  { symbol: 'US:TSLA', name: 'Tesla, Inc.', category: 'Stocks', exchange: 'NASDAQ' },
  { symbol: 'US:AMD', name: 'Advanced Micro Devices, Inc.', category: 'Stocks', exchange: 'NASDAQ' },
  { symbol: 'US:PLTR', name: 'Palantir Technologies Inc.', category: 'Stocks', exchange: 'NYSE' },
  { symbol: 'US:COIN', name: 'Coinbase Global, Inc.', category: 'Stocks', exchange: 'NASDAQ' },
  { symbol: 'US:NFLX', name: 'Netflix, Inc.', category: 'Stocks', exchange: 'NASDAQ' },
  { symbol: 'US:AVGO', name: 'Broadcom Inc.', category: 'Stocks', exchange: 'NASDAQ' },
  { symbol: 'US:GLD', name: 'SPDR Gold Trust ETF', category: 'Commodities', exchange: 'NYSE' },
  { symbol: 'US:USO', name: 'United States Oil Fund LP', category: 'Commodities', exchange: 'NYSE' },
  { symbol: 'US:TLT', name: 'iShares 20+ Year Treasury Bond ETF', category: 'Indices', exchange: 'NASDAQ' },

  // 🇮🇳 Indian Benchmark Indices & Top Equities
  { symbol: 'NSE:NIFTY', name: 'Nifty 50 Benchmark Index', category: 'Indices', exchange: 'NSE' },
  { symbol: 'NSE:BANKNIFTY', name: 'Nifty Bank Index', category: 'Indices', exchange: 'NSE' },
  { symbol: 'NSE:FINNIFTY', name: 'Financial Services Index', category: 'Indices', exchange: 'NSE' },
  { symbol: 'BSE:SENSEX', name: 'BSE Sensex 30 Index', category: 'Indices', exchange: 'BSE' },
  { symbol: 'NSE:RELIANCE', name: 'Reliance Industries Ltd', category: 'Stocks', exchange: 'NSE' },
  { symbol: 'NSE:HDFCBANK', name: 'HDFC Bank Ltd', category: 'Stocks', exchange: 'NSE' },
  { symbol: 'NSE:TCS', name: 'Tata Consultancy Services', category: 'Stocks', exchange: 'NSE' },
  // ── Entire Indian Stock Market (Nifty 50, Next 50, Midcap 150, Smallcaps) ──
  ...STOCK_DICTIONARY
    .filter(s => !['NIFTY50', 'BANKNIFTY', 'FINNIFTY', 'SENSEX', 'RELIANCE', 'HDFCBANK', 'TCS'].includes(s.symbol))
    .map(s => ({
      symbol: `${s.exchange === 'NFO' ? 'NSE' : s.exchange}:${s.symbol}`,
      name: s.name,
      category: (s.assetClass === 'INDEX' || s.assetClass === 'INDEX_FUTURES' || s.assetClass === 'INDEX_OPTIONS'
        ? 'Indices'
        : s.assetClass === 'COMMODITY'
        ? 'Commodities'
        : 'Stocks') as 'Indices' | 'Stocks' | 'Commodities',
      exchange: s.exchange === 'NFO' ? 'NSE' : s.exchange,
    }))
];

function getSymbolBasePrice(sym: string): number {
  const s = sym.toUpperCase();
  if (s.includes('SPY')) return 585;
  if (s.includes('QQQ')) return 495;
  if (s.includes('NVDA')) return 135;
  if (s.includes('AAPL')) return 230;
  if (s.includes('MSFT')) return 420;
  if (s.includes('TSLA')) return 220;
  if (s.includes('GLD')) return 245;
  if (s.includes('USO')) return 78;
  if (s.includes('TLT')) return 92;
  if (s.includes('BANKNIFTY')) return 55913.6;
  if (s.includes('FINNIFTY')) return 25580.6;
  if (s.includes('SENSEX')) return 77100.0;
  if (s.includes('NIFTY')) return 23960.6;
  if (s.includes('CRUDE')) return 6480;
  if (s.includes('GOLD')) return 74350;
  if (s.includes('SILVER')) return 88600;
  if (s.includes('RELIANCE')) return 1311.0;
  if (s.includes('HDFC')) return 736.7;
  if (s.includes('TCS')) return 4260;
  if (s.includes('INFY')) return 1890;
  if (s.includes('ICICI')) return 1260;
  if (s.includes('SBIN')) return 820;
  if (s.includes('TATAMOTORS')) return 960;
  if (s.includes('BAJFINANCE')) return 7340;
  if (s.includes('ITC')) return 495;
  if (s.includes('LT')) return 3620;
  if (s.includes('MARUTI')) return 12400;
  if (s.includes('KOTAK')) return 1780;
  if (s.includes('WIPRO')) return 540;
  if (s.includes('TATASTEEL')) return 155;
  if (s.includes('ADANI')) return 3120;
  return 1250;
}

function getTimeframeSeconds(tf: string): number {
  switch (tf) {
    case '1m': return 60;
    case '3m': return 180;
    case '5m': return 300;
    case '15m': return 900;
    case '1H': return 3600;
    case '1D': return 86400;
    default: return 300;
  }
}


function parseTradeTimestamp(timeVal: any, dateVal?: any): number {
  if (!timeVal) return 0;
  if (typeof timeVal === 'number') {
    return timeVal > 1e11 ? Math.floor(timeVal / 1000) : timeVal;
  }
  let str = String(timeVal).trim();
  if (/^\d{1,2}:\d{2}/.test(str) && dateVal) {
    str = `${dateVal} ${str}`;
  }
  const isoStr = str.includes(' ') && !str.includes('T') ? str.replace(' ', 'T') : str;
  const parsed = new Date(isoStr).getTime();
  if (!isNaN(parsed) && parsed > 0) {
    return Math.floor(parsed / 1000);
  }
  return 0;
}

function findClosestCandleTime(targetTime: number, candles: CandleItem[]): Time | null {
  if (!candles || candles.length === 0 || targetTime <= 0) return null;
  const firstTime = candles[0].time;
  const lastTime = candles[candles.length - 1].time;

  // Allow reasonable tolerance (within 2 days of bounds)
  if (targetTime < firstTime - 86400 * 2 || targetTime > lastTime + 86400 * 2) {
    return null;
  }

  let closest = candles[0].time;
  let minDiff = Math.abs(candles[0].time - targetTime);

  for (let i = 1; i < candles.length; i++) {
    const diff = Math.abs(candles[i].time - targetTime);
    if (diff < minDiff) {
      minDiff = diff;
      closest = candles[i].time;
    }
  }

  if (minDiff > 86400 * 3) {
    return null;
  }

  return closest as Time;
}

function formatTradeDate(unixSeconds?: number): string {
  if (!unixSeconds) return '—';
  const d = new Date(unixSeconds * 1000);
  return d.toLocaleDateString('en-IN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function ChartContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const isInspectParam = searchParams.get('inspect') === '1' || searchParams.get('inspect') === 'true';
  const symbolParam = searchParams.get('symbol');

  const { user } = useAuth();
  const { backtestResults, currentStrategy, marketRegime, marketRegimeCode, detectedCountry } = useApp();
  const { tradeMarkers, executeBuy, executeSell } = usePaperTrading();
  const { isBrokerConnected, primaryBroker, refreshBrokers, isLoadingBrokers, isSessionActive } = useBroker();

  // Search & Navigation State (TradingView-Style Geolocation Defaulting)
  const isUsVisitorInitial = marketRegime === 'US' || marketRegimeCode === 'US_EQUITIES' || (detectedCountry && detectedCountry !== 'IN');
  const defaultInitialSymbol = isUsVisitorInitial ? 'US:SPY' : 'NSE:NIFTY';
  const initialSymbol = normalizeSymbol(symbolParam || currentStrategy?.symbol || defaultInitialSymbol, marketRegime);
  const [searchQuery, setSearchQuery] = useState(initialSymbol);
  const [activeSymbol, setActiveSymbol] = useState(initialSymbol);
  const [selectedTimeframe, setSelectedTimeframe] = useState<string>('5m');
  const [selectedDays, setSelectedDays] = useState<number | null>(null);
  const [activeRangePreset, setActiveRangePreset] = useState<string | null>(null);

  const userSelectedSymbolRef = useRef<boolean>(Boolean(symbolParam || currentStrategy?.symbol));

  const isUsdAsset =
    activeSymbol.startsWith('US:') ||
    activeSymbol.startsWith('NASDAQ:') ||
    activeSymbol.startsWith('NYSE:') ||
    activeSymbol.includes('SPY') ||
    activeSymbol.includes('QQQ') ||
    activeSymbol.includes('NVDA') ||
    activeSymbol.includes('AAPL') ||
    activeSymbol.includes('MSFT') ||
    activeSymbol.includes('TSLA') ||
    activeSymbol.includes('GLD') ||
    activeSymbol.includes('USO') ||
    activeSymbol.includes('TLT');

  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme !== 'light';

  // Multi-Symbol TradingView Tabs State
  interface SymbolTab {
    symbol: string;
    name: string;
    price: number;
    change: number;
    changePct: number;
  }

  const US_DEFAULT_TABS: SymbolTab[] = [
    { symbol: 'US:SPY', name: 'SPY (S&P 500)', price: 585.2, change: 2.3, changePct: 0.4 },
    { symbol: 'US:QQQ', name: 'QQQ (Nasdaq 100)', price: 495.5, change: 4.8, changePct: 0.98 },
    { symbol: 'US:NVDA', name: 'NVDA', price: 135.2, change: 3.1, changePct: 2.34 },
    { symbol: 'US:AAPL', name: 'AAPL', price: 232.1, change: 1.1, changePct: 0.48 },
    { symbol: 'US:TSLA', name: 'TSLA', price: 221.8, change: -2.3, changePct: -1.03 },
  ];

  const INDIA_DEFAULT_TABS: SymbolTab[] = [
    { symbol: 'NSE:NIFTY', name: 'NIFTY 50', price: 23960.6, change: 149.75, changePct: 0.63 },
    { symbol: 'NSE:BANKNIFTY', name: 'BANKNIFTY', price: 55913.6, change: 373.55, changePct: 0.67 },
    { symbol: 'NSE:FINNIFTY', name: 'FINNIFTY', price: 25580.6, change: 222.7, changePct: 0.88 },
    { symbol: 'NSE:RELIANCE', name: 'RELIANCE', price: 1311.0, change: 3.1, changePct: 0.24 },
    { symbol: 'NSE:HDFCBANK', name: 'HDFCBANK', price: 736.7, change: 11.2, changePct: 1.54 },
  ];

  const [openTabs, setOpenTabs] = useState<SymbolTab[]>(() => {
    return isUsVisitorInitial ? US_DEFAULT_TABS : INDIA_DEFAULT_TABS;
  });

  // Synchronize trading chart tabs and symbol priority with global marketRegime
  useEffect(() => {
    if (marketRegime === 'US') {
      if (!userSelectedSymbolRef.current || activeSymbol.startsWith('NSE:') || activeSymbol.startsWith('BSE:')) {
        setActiveSymbol('US:SPY');
        setSearchQuery('US:SPY');
      }
      setOpenTabs(US_DEFAULT_TABS);
    } else if (marketRegime === 'INDIA') {
      if (!userSelectedSymbolRef.current || activeSymbol.startsWith('US:') || activeSymbol.startsWith('NASDAQ:') || activeSymbol.startsWith('NYSE:')) {
        setActiveSymbol('NSE:NIFTY');
        setSearchQuery('NSE:NIFTY');
      }
      setOpenTabs(INDIA_DEFAULT_TABS);
    }
  }, [marketRegime]);

  // Bottom Status Bar & Scale State
  const [liveIstTime, setLiveIstTime] = useState<string>('');
  const [isDateRangeMenuOpen, setIsDateRangeMenuOpen] = useState<boolean>(false);
  const [scaleMode, setScaleMode] = useState<'normal' | 'percent' | 'log'>('normal');
  const [isAutoScale, setIsAutoScale] = useState<boolean>(true);

  // Smart initial zoom: show last 50-80 candles by default (not all data)
  // Prevents the "chart opens zoomed-out with invisible candles" UX friction
  const smartInitialZoom = useCallback((chart: IChartApi, candleCount: number) => {
    if (candleCount <= 1) return;
    const timeScale = chart.timeScale();
    // For intraday timeframes (1m/5m/15m/1H), show last 60 candles (~1-5 hours)
    // For daily/weekly, show last 40 candles (~2 months)
    const isIntraday = selectedTimeframe !== '1D' && selectedTimeframe !== '1W' && selectedTimeframe !== '1M';
    const visibleBars = isIntraday ? Math.min(60, candleCount) : Math.min(40, candleCount);
    const from = Math.max(0, candleCount - visibleBars);
    const to = candleCount - 1;
    try {
      timeScale.setVisibleLogicalRange({ from, to });
    } catch {
      timeScale.fitContent();
    }
  }, [selectedTimeframe]);
  const [isVolumeVisible, setIsVolumeVisible] = useState<boolean>(true);

  // Left-Docked 14-Tool Drawing Sidebar State
  const [isLeftDrawingBarOpen, setIsLeftDrawingBarOpen] = useState<boolean>(true);
  const [isDrawingLocked, setIsDrawingLocked] = useState<boolean>(false);
  const [areDrawingsHidden, setAreDrawingsHidden] = useState<boolean>(false);
  const [isMagnetMode, setIsMagnetMode] = useState<boolean>(false);

  const [copiedPine, setCopiedPine] = useState(false);
  const [paperTradeExecuted, setPaperTradeExecuted] = useState(false);
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [isBrokerModalOpen, setIsBrokerModalOpen] = useState(false);

  // Mobile TradingView Picker State
  const [isMobileSymbolSheetOpen, setIsMobileSymbolSheetOpen] = useState(false);
  const [isTimeframeDropdownOpen, setIsTimeframeDropdownOpen] = useState(false);
  const timeframeDropdownRef = useRef<HTMLDivElement>(null);
  const lastCandleRef = useRef<CandleItem | null>(null);
  const [mobileSymbolSearch, setMobileSymbolSearch] = useState('');
  const [mobileSymbolCategory, setMobileSymbolCategory] = useState<'All' | 'Indices' | 'Stocks' | 'Commodities'>('All');
  const [mobileLotSize, setMobileLotSize] = useState<number>(50);
  const [mobileOrderToast, setMobileOrderToast] = useState<string | null>(null);
  const [isMobileDrawingMenuOpen, setIsMobileDrawingMenuOpen] = useState<boolean>(false);

  // Close timeframe dropdown when clicked outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        timeframeDropdownRef.current &&
        !timeframeDropdownRef.current.contains(event.target as Node)
      ) {
        setIsTimeframeDropdownOpen(false);
      }
    }
    if (isTimeframeDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isTimeframeDropdownOpen]);

  // Mobile Polish: Auto-collapse left drawing toolbar on screen widths < 768px
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsLeftDrawingBarOpen(false);
    }
  }, []);


  const filteredMobileSymbols = useMemo(() => {
    const list = MARKET_SYMBOLS.filter((item) => {
      const matchCat = mobileSymbolCategory === 'All' || item.category === mobileSymbolCategory;
      const matchSearch =
        !mobileSymbolSearch.trim() ||
        item.symbol.toLowerCase().includes(mobileSymbolSearch.toLowerCase()) ||
        item.name.toLowerCase().includes(mobileSymbolSearch.toLowerCase());
      return matchCat && matchSearch;
    });

    // Prioritize active market regime symbols at top of search results
    return [...list].sort((a, b) => {
      const aIsUS = a.symbol.startsWith('US:') || a.exchange === 'NYSE' || a.exchange === 'NASDAQ';
      const bIsUS = b.symbol.startsWith('US:') || b.exchange === 'NYSE' || b.exchange === 'NASDAQ';
      if (marketRegime === 'US') {
        if (aIsUS && !bIsUS) return -1;
        if (!aIsUS && bIsUS) return 1;
      } else {
        if (!aIsUS && bIsUS) return -1;
        if (aIsUS && !bIsUS) return 1;
      }
      return 0;
    });
  }, [mobileSymbolCategory, mobileSymbolSearch, marketRegime]);

  // Drawing Tools State
  const [activeDrawingTool, setActiveDrawingTool] = useState<DrawingTool>('cursor');
  const [drawings, setDrawings] = useState<DrawingItem[]>([]);

  // Strategy Inspection State
  const [isInspectionMode, setIsInspectionMode] = useState<boolean>(() => isInspectParam);
  const [inspectedStrategyPayload, setInspectedStrategyPayload] = useState<any>(() => {
    if (typeof window !== 'undefined' && isInspectParam) {
      try {
        const stored = sessionStorage.getItem('crucible_chart_strategy');
        if (stored) return JSON.parse(stored);
      } catch {}
    }
    return null;
  });
  const [currentTradeIndex, setCurrentTradeIndex] = useState<number>(0);
  const [showPineScriptDrawer, setShowPineScriptDrawer] = useState<boolean>(false);
  const [tradeMarkerStyle, setTradeMarkerStyle] = useState<'pine' | 'arrows' | 'detailed'>('pine');

  // Dynamic Indicators State - STRICTLY CLEAN CANVAS DEFAULT (Empty array for all new & returning users)
  const [activeIndicators, setActiveIndicators] = useState<ChartIndicatorConfig[]>([]);
  const [isIndicatorsModalOpen, setIsIndicatorsModalOpen] = useState<boolean>(false);

  // Real Candle Data & Live Telemetry State
  const [candles, setCandles] = useState<CandleItem[]>(() => {
    if (typeof window !== 'undefined' && isInspectParam) {
      try {
        const stored = sessionStorage.getItem('crucible_chart_strategy');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed.candles && Array.isArray(parsed.candles) && parsed.candles.length > 0) {
            return sanitizeCandleItems(parsed.candles);
          }
        }
      } catch {}
    }
    return [];
  });
  const [loadingCandles, setLoadingCandles] = useState<boolean>(false);
  const [currentPrice, setCurrentPrice] = useState<number | null>(null);
  const [liveCandle, setLiveCandle] = useState<CandleItem | null>(null);
  const [hoverCandle, setHoverCandle] = useState<{
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
  } | null>(null);
  const sessionInfo = useMemo(() => getMarketSessionInfo(activeSymbol), [activeSymbol]);
  const hasReceivedWsTickRef = useRef<boolean>(false);

  const [priceChange, setPriceChange] = useState<number>(0); // Points change
  const [priceChangePct, setPriceChangePct] = useState<number>(0); // Percentage change
  const [prevClose, setPrevClose] = useState<number | null>(null);
  const [marketDataProvider, setMarketDataProvider] = useState<string>('');
  const [brokerError, setBrokerError] = useState<string | null>(null);
  const [isHistoricalPreview, setIsHistoricalPreview] = useState<boolean>(false);
  const [isBrokerDrawerOpen, setIsBrokerDrawerOpen] = useState<boolean>(false);
  const isFreeBenchmark = isFreeBenchmarkSymbol(activeSymbol);
  const isLiveActive = Boolean(isBrokerConnected || isFreeBenchmark || !isHistoricalPreview);
  const hasAutoOpenedDrawerRef = useRef<boolean>(false);
  const isFirstLoadRef = useRef<boolean>(true);
  const activeSymbolRef = useRef<string>(activeSymbol);
  activeSymbolRef.current = activeSymbol;
  const candlesSymbolRef = useRef<string>(''); // Symbol corresponding to current `candles` state
  const canvasDrawnSymbolRef = useRef<string>(''); // Symbol currently rendered on chart canvas
  const lastCandleTrackedSymbolRef = useRef<string>(''); // Symbol of `lastCandleRef.current`
  const prevLoadedSymbolRef = useRef<string>('');
  const prevLoadedTimeframeRef = useRef<string>('');
  const prevLoadedCandlesCountRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef<boolean>(true);

  // Fullscreen container ref & state
  const chartRootRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Lightweight Charts Refs
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const indicatorSeriesMapRef = useRef<Map<string, ISeriesApi<any>[]>>(new Map());
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const tradeConnectorSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const isUsdAssetRef = useRef(isUsdAsset);
  isUsdAssetRef.current = isUsdAsset;
  const selectedTimeframeRef = useRef(selectedTimeframe);
  selectedTimeframeRef.current = selectedTimeframe;
  const candlesRef = useRef(candles);
  candlesRef.current = candles;
  const [chartReady, setChartReady] = useState(false);

  // Unmount guard: prevent setState on unmounted component + abort pending fetches
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  // Real-time Market Clock ticking every second (shows EST for US assets, IST for Indian assets)
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const isUs = isUsdAsset || isUsMarketSymbol(activeSymbol) || marketRegime === 'US';
      const tz = isUs ? 'America/New_York' : 'Asia/Kolkata';
      const label = isUs ? 'EST' : 'IST';
      const timeStr = now.toLocaleTimeString('en-GB', {
        timeZone: tz,
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setLiveIstTime(`${timeStr} ${label}`);
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, [isUsdAsset, activeSymbol, marketRegime]);

  // When market regime or geo-detected country resolves asynchronously, align default symbol and tabs if user hasn't selected a custom symbol
  useEffect(() => {
    if (userSelectedSymbolRef.current) return;
    const isUs = marketRegime === 'US' || marketRegimeCode === 'US_EQUITIES' || (detectedCountry && detectedCountry !== 'IN');
    const target = isUs ? 'US:SPY' : 'NSE:NIFTY';
    if (activeSymbol !== target) {
      setActiveSymbol(target);
      setSearchQuery(target);
      setOpenTabs(isUs ? US_DEFAULT_TABS : INDIA_DEFAULT_TABS);
    }
  }, [marketRegime, marketRegimeCode, detectedCountry, activeSymbol]);

  // Multi-Symbol Tab Switch & Close Handlers
  const handleSelectTab = (sym: string) => {
    userSelectedSymbolRef.current = true;
    const norm = normalizeSymbol(sym, marketRegime);
    if (norm === activeSymbol) return;

    // ✅ FIX: Clear stale state before switching to prevent cross-symbol contamination
    activeSymbolRef.current = norm;
    candlesSymbolRef.current = ''; // Clear candle symbol ref - will be reset after fetch
    canvasDrawnSymbolRef.current = ''; // Clear canvas symbol ref
    lastCandleTrackedSymbolRef.current = ''; // Clear tracking ref

    setActiveSymbol(norm);
    setSearchQuery(norm);
    lastCandleRef.current = null;
    setLiveCandle(null);
    setCandles([]); // Clear stale candles immediately
    setCurrentPrice(null); // Clear stale price
    setPriceChange(0);
    setPriceChangePct(0);

    setLoadingCandles(true);
    fetchCandles(norm, selectedTimeframe, selectedDays, false);
  };

  const handleCloseTab = (e: React.MouseEvent, symToClose: string) => {
    e.stopPropagation();
    if (openTabs.length <= 1) return; // Keep at least one active tab
    const newTabs = openTabs.filter((t) => t.symbol !== symToClose);
    setOpenTabs(newTabs);
    if (activeSymbol === symToClose) {
      const nextTab = newTabs[0];
      userSelectedSymbolRef.current = true;
      activeSymbolRef.current = nextTab.symbol;
      setActiveSymbol(nextTab.symbol);
      setSearchQuery(nextTab.symbol);
      lastCandleTrackedSymbolRef.current = '';
      lastCandleRef.current = null;
      setLiveCandle(null);
      setLoadingCandles(true);
      fetchCandles(nextTab.symbol, selectedTimeframe, selectedDays, false);
    }
  };

  // Sync openTabs with activeSymbol and live price updates
  useEffect(() => {
    setOpenTabs((prev) => {
      const cleanSym = activeSymbol.replace(/^(NSE:|MCX:|BINANCE:|US:|NASDAQ:|NYSE:)/i, '');
      const displayName =
        cleanSym === 'NIFTY'
          ? 'NIFTY 50'
          : cleanSym === 'SPY'
          ? 'SPY (S&P 500)'
          : cleanSym === 'QQQ'
          ? 'QQQ (Nasdaq 100)'
          : cleanSym;
      const exists = prev.find((t) => t.symbol === activeSymbol);
      if (exists) {
        return prev.map((t) =>
          t.symbol === activeSymbol
            ? {
                ...t,
                name: displayName,
                price: currentPrice !== null ? currentPrice : t.price,
                change: priceChange,
                changePct: priceChangePct,
              }
            : t
        );
      }
      return [
        ...prev,
        {
          symbol: activeSymbol,
          name: displayName,
          price: currentPrice ?? getSymbolBasePrice(activeSymbol),
          change: priceChange,
          changePct: priceChangePct,
        },
      ];
    });
  }, [activeSymbol, currentPrice, priceChange, priceChangePct]);

  // Continuously synchronize live authentic quotes for all open tabs
  const openTabSymbolsKey = useMemo(() => openTabs.map((t) => t.symbol).join(','), [openTabs]);

  useEffect(() => {
    let isMounted = true;
    const symbolsList = openTabSymbolsKey.split(',').filter(Boolean);
    if (symbolsList.length === 0) return;

    const fetchAllTabsQuotes = async () => {
      try {
        let url = `/api/chart/live-tick?symbols=${encodeURIComponent(symbolsList.join(','))}`;
        if (user?.id) url += `&user_id=${encodeURIComponent(user.id)}`;

        const res = await fetch(url);
        if (!res.ok || !isMounted) return;
        const data = await res.json();
        if (data.success && data.ticks && typeof data.ticks === 'object') {
          setOpenTabs((prev) =>
            prev.map((tab) => {
              const tick = data.ticks[tab.symbol];
              if (!tick || typeof tick.price !== 'number' || tick.price <= 0) return tab;
              return {
                ...tab,
                price: tick.price,
                change: typeof tick.change === 'number' ? tick.change : tab.change,
                changePct: typeof tick.changePct === 'number' ? tick.changePct : tab.changePct,
              };
            })
          );
        }
      } catch {
        // Silent catch for tab quotes synchronization
      }
    };

    fetchAllTabsQuotes();
    const interval = setInterval(fetchAllTabsQuotes, 4000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [openTabSymbolsKey, user?.id]);

  // Scale Mode Toggles
  const togglePercentScale = () => {
    if (!chartRef.current) return;
    const next = scaleMode === 'percent' ? 'normal' : 'percent';
    setScaleMode(next);
    chartRef.current.priceScale('right').applyOptions({
      mode: next === 'percent' ? PriceScaleMode.Percentage : PriceScaleMode.Normal,
    });
  };

  const toggleLogScale = () => {
    if (!chartRef.current) return;
    const next = scaleMode === 'log' ? 'normal' : 'log';
    setScaleMode(next);
    chartRef.current.priceScale('right').applyOptions({
      mode: next === 'log' ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
    });
  };

  const toggleAutoScale = () => {
    if (!chartRef.current) return;
    const next = !isAutoScale;
    setIsAutoScale(next);
    chartRef.current.priceScale('right').applyOptions({
      autoScale: next,
    });
  };

  const toggleVolumeVisibility = () => {
    const next = !isVolumeVisible;
    setIsVolumeVisible(next);
    if (volumeSeriesRef.current) {
      volumeSeriesRef.current.applyOptions({
        visible: next,
      });
    }
  };

  // ── Full Screen Toggle & Keyboard Listeners ──
  const toggleFullScreen = useCallback(() => {
    if (!document.fullscreenElement && !isFullscreen) {
      setIsFullscreen(true);
      if (chartRootRef.current?.requestFullscreen) {
        chartRootRef.current.requestFullscreen().catch(() => {});
      }
    } else {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      setIsFullscreen(false);
    }
  }, [isFullscreen]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullScreen();
      } else if (e.key === 'Escape' && isFullscreen) {
        if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
        setIsFullscreen(false);
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [toggleFullScreen, isFullscreen]);

  // Sync chart size immediately upon fullscreen change
  useEffect(() => {
    const timer = setTimeout(() => {
      if (chartContainerRef.current && chartRef.current) {
        const w = chartContainerRef.current.clientWidth;
        const h = chartContainerRef.current.clientHeight;
        if (w > 0 && h > 0) {
          chartRef.current.applyOptions({ width: w, height: h });
        }
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [isFullscreen]);

  // Magnet Mode synchronization
  useEffect(() => {
    if (chartRef.current) {
      chartRef.current.applyOptions({
        crosshair: {
          mode: isMagnetMode ? CrosshairMode.Magnet : CrosshairMode.Normal,
        },
      });
    }
  }, [isMagnetMode]);

  // Dynamic Theme Switching (Light / Dark) via applyOptions (instant zero-flicker GPU update)
  useEffect(() => {
    if (!chartRef.current) return;
    const dark = resolvedTheme !== 'light';
    chartRef.current.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: dark ? '#070709' : '#FFFFFF' },
        textColor: dark ? '#a1a1aa' : '#787B86',
      },
      grid: {
        vertLines: { color: dark ? 'rgba(255, 255, 255, 0.04)' : '#F0F3FA' },
        horzLines: { color: dark ? 'rgba(255, 255, 255, 0.04)' : '#F0F3FA' },
      },
      crosshair: {
        vertLine: {
          color: dark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.2)',
          labelBackgroundColor: dark ? '#18181c' : '#18181b',
        },
        horzLine: {
          color: dark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.2)',
          labelBackgroundColor: dark ? '#18181c' : '#18181b',
        },
      },
      rightPriceScale: {
        borderColor: dark ? 'rgba(255, 255, 255, 0.08)' : '#E0E3EB',
      },
      timeScale: {
        borderColor: dark ? 'rgba(255, 255, 255, 0.08)' : '#E0E3EB',
      },
    });
    if (candleSeriesRef.current) {
      candleSeriesRef.current.applyOptions({
        upColor: dark ? '#10B981' : '#089981',
        downColor: dark ? '#EF4444' : '#F23645',
        wickUpColor: dark ? '#10B981' : '#089981',
        wickDownColor: dark ? '#EF4444' : '#F23645',
        priceLineColor: dark ? 'rgba(244, 244, 245, 0.7)' : '#09090b',
      });
    }
  }, [resolvedTheme]);

  // Dynamic Timeframe TimeScale update (1D hides intraday clock, intraday shows clock)
  useEffect(() => {
    if (!chartRef.current) return;
    const isDaily = selectedTimeframe === '1D';
    chartRef.current.timeScale().applyOptions({
      timeVisible: !isDaily,
    });
  }, [selectedTimeframe]);

  // Read Session Storage Strategy ONLY if in explicit Inspection Mode (?inspect=1)
  // Otherwise strictly purge any lingering backtest strategy to ensure a 100% clean canvas
  useEffect(() => {
    if (isInspectParam) {
      setIsInspectionMode(true);
      try {
        const stored = sessionStorage.getItem('crucible_chart_strategy');
        if (stored) {
          const parsed = JSON.parse(stored);
          setInspectedStrategyPayload(parsed);
          if (parsed.candles && Array.isArray(parsed.candles) && parsed.candles.length > 0) {
            const sanitized = sanitizeCandleItems(parsed.candles);
            if (sanitized.length > 0) {
              setCandles(sanitized);
              lastCandleRef.current = { ...sanitized[sanitized.length - 1] };
            }
          }
          if (parsed.strategy?.symbol && !symbolParam) {
            const norm = normalizeSymbol(parsed.strategy.symbol, marketRegime);
            setActiveSymbol(norm);
            setSearchQuery(norm);
          }
        }
      } catch (err) {
        console.warn('[SessionStorage Strategy Read Error]:', err);
      }
    } else {
      // ✅ FIX: Clean canvas completely - purge ALL backtest state to prevent strategy hijacking
      try {
        sessionStorage.removeItem('crucible_chart_strategy');
      } catch {}
      setIsInspectionMode(false);
      setInspectedStrategyPayload(null);
      // Clear stale candles if not in inspection mode
      if (!isInspectParam) {
        setCandles([]);
        lastCandleRef.current = null;
      }
    }
  }, [isInspectParam, symbolParam]);

  // Indicator Toggle & Visibility Handlers
  const handleToggleIndicator = useCallback((indicator: Omit<ChartIndicatorConfig, 'isVisible'>) => {
    setActiveIndicators((prev) => {
      const exists = prev.find((ind) => ind.id === indicator.id);
      if (exists) {
        return prev.filter((ind) => ind.id !== indicator.id);
      } else {
        return [...prev, { ...indicator, isVisible: true }];
      }
    });
  }, []);

  const handleToggleVisibility = useCallback((id: string) => {
    setActiveIndicators((prev) =>
      prev.map((ind) => (ind.id === id ? { ...ind, isVisible: !ind.isVisible } : ind))
    );
  }, []);

  const handleRemoveIndicator = useCallback((id: string) => {
    setActiveIndicators((prev) => prev.filter((ind) => ind.id !== id));
  }, []);

  // Exit backtest inspection mode & clean canvas
  const handleExitInspection = useCallback(() => {
    try {
      sessionStorage.removeItem('crucible_chart_strategy');
    } catch {}
    setIsInspectionMode(false);
    setInspectedStrategyPayload(null);
    router.replace(`/chart?symbol=${encodeURIComponent(activeSymbol)}`);
  }, [router, activeSymbol]);

  // Sync symbol from query parameter if changed externally
  useEffect(() => {
    if (symbolParam && symbolParam !== activeSymbol) {
      // ✅ FIX: Clear stale state when symbol changes via URL param
      const norm = normalizeSymbol(symbolParam, marketRegime);
      activeSymbolRef.current = norm;
      candlesSymbolRef.current = '';
      canvasDrawnSymbolRef.current = '';
      setActiveSymbol(symbolParam);
      setSearchQuery(symbolParam);
      // Clear stale strategy data to prevent cross-symbol contamination
      if (!isInspectParam) {
        setInspectedStrategyPayload(null);
      }
    }
  }, [symbolParam, activeSymbol, isInspectParam]);

  // Extract Inspected Strategy & Normalized Trades
  const inspectedStrategy = useMemo(() => {
    if (inspectedStrategyPayload?.strategy) return inspectedStrategyPayload.strategy;
    return currentStrategy;
  }, [inspectedStrategyPayload, currentStrategy]);

  const activeBacktestResults = useMemo(() => {
    if (inspectedStrategyPayload?.backtestResults) return inspectedStrategyPayload.backtestResults;
    if (inspectedStrategyPayload?.backtest_results) return inspectedStrategyPayload.backtest_results;
    if (inspectedStrategyPayload?.results) return inspectedStrategyPayload.results;
    if (inspectedStrategyPayload?.trade_log || inspectedStrategyPayload?.trades) return inspectedStrategyPayload;
    return backtestResults;
  }, [inspectedStrategyPayload, backtestResults]);

  const inspectedTrades: NormalizedTrade[] = useMemo(() => {
    if (!isInspectionMode) return [];
    const sourceTrades =
      activeBacktestResults?.trade_log ||
      activeBacktestResults?.trades ||
      activeBacktestResults?.tradeHistory ||
      activeBacktestResults?.fills ||
      [];

    if (!Array.isArray(sourceTrades) || sourceTrades.length === 0) return [];

    return sourceTrades.map((t: any, idx: number) => {
      const entryTimeRaw = t.entry_timestamp || t.entryTimestamp || t.entry_time || t.entryDate || t.entry_date || t.date || t.timestamp;
      const exitTimeRaw = t.exit_timestamp || t.exitTimestamp || t.exit_time || t.exitDate || t.exit_date;
      const entryTime = parseTradeTimestamp(entryTimeRaw);
      const exitTime = exitTimeRaw ? parseTradeTimestamp(exitTimeRaw) : undefined;

      const entryPrice = Number(t.entry_price ?? t.entryPrice ?? t.spot_entry ?? t.close ?? 0);
      const exitPrice = Number(t.exit_price ?? t.exitPrice ?? 0);
      const pnl = Number(t.pnl ?? t.net_pnl_after_fees ?? 0);
      const netPnl = Number(t.net_pnl_after_fees ?? t.pnl ?? 0);
      const pnlPct = entryPrice > 0 && pnl !== 0 ? (pnl / entryPrice) * 100 : 0;
      const holdingBars = Number(t.holding_period_bars ?? t.holding_bars ?? 0);

      return {
        id: t.trade_id ?? idx + 1,
        type: (t.type || t.side || 'BUY').toUpperCase() as 'BUY' | 'SELL',
        entryTime,
        entryPrice,
        exitTime,
        exitPrice,
        pnl,
        netPnl,
        pnlPct,
        holdingBars,
        symbol: t.symbol || activeSymbol,
        barIndex: t.bar_index ?? t.barIndex,
        exitBarIndex: t.exit_bar_index ?? t.exitBarIndex,
      };
    });
  }, [isInspectionMode, activeBacktestResults, activeSymbol]);

  const currentTrade = inspectedTrades[currentTradeIndex];

  const inspectedMetrics = useMemo(() => {
    if (!activeBacktestResults) return null;
    return (
      activeBacktestResults.metrics || {
        win_rate_pct: activeBacktestResults.win_rate_pct ?? activeBacktestResults.winRate ?? 0,
        total_return_pct: activeBacktestResults.total_return_pct ?? activeBacktestResults.totalReturn ?? activeBacktestResults.netProfitPct ?? 0,
        sharpe_ratio: activeBacktestResults.sharpe_ratio ?? activeBacktestResults.sharpe ?? 0,
        profit_factor: activeBacktestResults.profit_factor ?? activeBacktestResults.profitFactor ?? 0,
        max_drawdown_pct: activeBacktestResults.max_drawdown_pct ?? activeBacktestResults.maxDrawdown ?? 0,
        total_trades: activeBacktestResults.total_trades ?? activeBacktestResults.totalTrades ?? 0,
      }
    );
  }, [activeBacktestResults]);

  // Fetch authentic real-time candles from `/api/chart/candles`, or fallback to historical archive
  const fetchCandles = useCallback(
    async (symbolToFetch: string, tfToFetch: string, daysToFetch?: number | null, isBackgroundPoll = false) => {
      // Abort any in-flight request from a previous call (race condition fix)
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const { signal } = controller;

      try {
        if (!isBackgroundPoll) {
          setLoadingCandles(true);
        }
        setBrokerError(null);
        let url = `/api/chart/candles?symbol=${encodeURIComponent(symbolToFetch)}&timeframe=${encodeURIComponent(
          tfToFetch
        )}`;
        if (daysToFetch && daysToFetch > 0) {
          url += `&days=${daysToFetch}`;
        }
        if (user?.id) {
          url += `&user_id=${encodeURIComponent(user.id)}`;
        }

        const res = await fetch(url, { signal });
        // Discard stale response if component unmounted, aborted, or if active symbol changed while in-flight
        if (signal.aborted || !mountedRef.current || activeSymbolRef.current !== symbolToFetch) return;
        const data = await res.json();
        if (signal.aborted || !mountedRef.current || activeSymbolRef.current !== symbolToFetch) return;

        if (!res.ok) {
          if (!isBackgroundPoll) {
            setCandles([]);
            candlesSymbolRef.current = '';
            lastCandleTrackedSymbolRef.current = '';
            lastCandleRef.current = null;
            setCurrentPrice(null);
            setPriceChange(0);
            setPriceChangePct(0);
            setPrevClose(null);
            setMarketDataProvider('Offline');
          }
          if (data.error === 'NO_BROKER_CONNECTED') {
            setBrokerError('Broker offline. Please authenticate your broker session.');
          } else {
            setBrokerError(data.message || 'Market data feed temporarily unavailable.');
          }
          return;
        }

        if (data.candles && Array.isArray(data.candles) && data.candles.length > 0) {
          const currentLast = lastCandleTrackedSymbolRef.current === symbolToFetch ? lastCandleRef.current : null;
          let latestBar: CandleItem;
          if (isBackgroundPoll && currentLast) {
            const serverCandles: CandleItem[] = [...data.candles];
            const serverLast = serverCandles[serverCandles.length - 1];
            if (serverLast.time < currentLast.time) {
              serverCandles.push({ ...currentLast });
              latestBar = { ...currentLast };
            } else if (serverLast.time === currentLast.time) {
              serverCandles[serverCandles.length - 1] = {
                time: currentLast.time,
                open: serverLast.open || currentLast.open,
                high: Math.max(serverLast.high, currentLast.high),
                low: Math.min(serverLast.low, currentLast.low),
                close: currentLast.close,
                volume: Math.max(serverLast.volume || 0, currentLast.volume || 0),
              };
              latestBar = { ...serverCandles[serverCandles.length - 1] };
              lastCandleRef.current = latestBar;
              lastCandleTrackedSymbolRef.current = symbolToFetch;
            } else {
              latestBar = { ...serverLast };
              lastCandleRef.current = latestBar;
              lastCandleTrackedSymbolRef.current = symbolToFetch;
            }
            candlesSymbolRef.current = symbolToFetch;
            setCandles(serverCandles);
          } else {
            candlesSymbolRef.current = symbolToFetch;
            setCandles(data.candles);
            latestBar = { ...data.candles[data.candles.length - 1] };
            lastCandleRef.current = latestBar;
            lastCandleTrackedSymbolRef.current = symbolToFetch;
          }
          setLiveCandle(latestBar);
          const latestPrice = data.currentPrice ?? latestBar.close ?? null;
          setCurrentPrice(latestPrice);

          const computedPointsChange =
            typeof data.change === 'number'
              ? data.change
              : latestPrice !== null && data.prevClose
              ? latestPrice - data.prevClose
              : 0;
          setPriceChange(computedPointsChange);
          setPriceChangePct(typeof data.changePct === 'number' ? data.changePct : 0);
          setPrevClose(data.prevClose ?? null);

          const isFree = isFreeBenchmarkSymbol(symbolToFetch);
          const isUs = isUsMarketSymbol(symbolToFetch);
          const isLiveFeed = data.isHistoricalPreview === true ? false : data.isLive === true;
          setIsHistoricalPreview(!isLiveFeed);
          setMarketDataProvider(
            data.provider ||
              (isLiveFeed
                ? isUs
                  ? 'NYSE/NASDAQ Live Gateway (Open Benchmark)'
                  : 'NSE Live Exchange Gateway (Open Benchmark)'
                : isUs
                ? 'US Historical Archive'
                : 'NSE Historical Archive')
          );
        } else if (!isBackgroundPoll) {
          setCandles([]);
          setCurrentPrice(null);
          setPriceChange(0);
          setPriceChangePct(0);
          setPrevClose(null);
          setMarketDataProvider('No Data');
          setBrokerError('No candle data returned for this asset and timeframe.');
        }
      } catch (err: any) {
        // AbortError on purpose — ignore silently (race condition fix)
        if (err?.name === 'AbortError') return;
        console.error('[Authentic Candles Fetch Error]:', err);
        if (!isBackgroundPoll && mountedRef.current) {
          setCandles([]);
          setCurrentPrice(null);
          setPriceChange(0);
          setPriceChangePct(0);
          setPrevClose(null);
          setMarketDataProvider('Connection Error');
        }
      } finally {
        if (!isBackgroundPoll && mountedRef.current) {
          setLoadingCandles(false);
        }
      }
    },
    [isBrokerConnected, user?.id]
  );

  useEffect(() => {
    // If in backtest inspection mode with custom strategy candles, skip polling live candles only if candles are sufficiently populated AND match activeSymbol
    if (isInspectParam) {
      const stored = typeof window !== 'undefined' ? sessionStorage.getItem('crucible_chart_strategy') : null;
      if (stored) {
        try {
          const p = JSON.parse(stored);
          const stratSym = p?.strategy?.symbol ? normalizeSymbol(p.strategy.symbol, marketRegime) : null;
          const currentSym = normalizeSymbol(activeSymbol, marketRegime);
          if ((!stratSym || stratSym === currentSym) && p?.candles && Array.isArray(p.candles) && p.candles.length > 0) {
            const sanitized = sanitizeCandleItems(p.candles);
            if (sanitized.length > 0) {
              lastCandleRef.current = { ...sanitized[sanitized.length - 1] };
              return;
            }
          }
        } catch {}
      }
    }

    lastCandleTrackedSymbolRef.current = '';
    lastCandleRef.current = null;
    setLiveCandle(null);
    fetchCandles(activeSymbol, selectedTimeframe, selectedDays, false);

    // Background candle reconciliation every 10s (silent background poll, no loading flicker)
    const backgroundTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) {
        return;
      }
      if (isInspectionMode && inspectedStrategyPayload?.candles && inspectedStrategyPayload.candles.length > 0) {
        return;
      }
      fetchCandles(activeSymbol, selectedTimeframe, selectedDays, true);
    }, 10000);

    return () => clearInterval(backgroundTimer);
  }, [activeSymbol, selectedTimeframe, selectedDays, fetchCandles, isInspectionMode, inspectedStrategyPayload, isInspectParam]);

  // Real-time live candle ticking engine (Native Binance WebSocket for Crypto + Exchange LTP Gateway for Equities)
  useEffect(() => {
    // If inspecting an archived historical backtest whose last candle is older than 7 days, skip live ticking
    if (isInspectionMode && inspectedStrategyPayload?.candles && inspectedStrategyPayload.candles.length > 0) {
      const lastPayloadCandle = inspectedStrategyPayload.candles[inspectedStrategyPayload.candles.length - 1];
      const nowSec = Math.floor(Date.now() / 1000);
      if (lastPayloadCandle && nowSec - lastPayloadCandle.time > 7 * 86400) {
        return;
      }
    }

    let isSubscribed = true;
    let tickTimer: NodeJS.Timeout | null = null;

    const getBarIntervalSec = (tf: string): number => {
      switch (tf.toLowerCase()) {
        case '1m': return 60;
        case '3m': return 180;
        case '5m': return 300;
        case '15m': return 900;
        case '30m': return 1800;
        case '1h':
        case '60m': return 3600;
        case '4h': return 14400;
        case '1d': return 86400;
        default: return 300;
      }
    };

    // Helper to apply authentic price tick directly to Lightweight Charts
    const applyTickPrice = (price: number, tickVolumeIncrement: number = 0, isOpenSession: boolean = true) => {
      const candleSeries = candleSeriesRef.current;
      if (!candleSeries) return;

      // GUARD 1: Canvas must be showing the currently active symbol
      if (canvasDrawnSymbolRef.current !== activeSymbol) return;

      // GUARD 2: lastCandleRef must belong to activeSymbol
      if (lastCandleTrackedSymbolRef.current !== activeSymbol) return;

      const last = lastCandleRef.current;
      if (!last) return;

      // GUARD 3: Anomaly circuit protection against cross-symbol blowout or bad feeds
      if (last.close > 0 && Math.abs(price - last.close) / last.close > 0.15) {
        console.warn(`[Chart Sentinel] Rejected anomalous tick for ${activeSymbol}: tick=${price} vs lastClose=${last.close} (>15% jump)`);
        fetchCandles(activeSymbol, selectedTimeframe, selectedDays, false);
        return;
      }

      const isDaily = selectedTimeframe === '1D';
      const barSec = getBarIntervalSec(selectedTimeframe);
      const nowSec = Math.floor(Date.now() / 1000);

      const hasVolume = Boolean(last.volume && last.volume > 0);
      const volumeInc = hasVolume ? tickVolumeIncrement : 0;

      // Check if current candle interval has finished during an active trading session
      if (isOpenSession && nowSec >= last.time + barSec) {
        const nextTime = Math.max(
          isDaily
            ? Math.floor((nowSec + 19800) / 86400) * 86400 - 19800
            : Math.floor(nowSec / barSec) * barSec,
          last.time + barSec
        );
        const newBar: CandleItem = {
          time: nextTime,
          open: price,
          high: price,
          low: price,
          close: price,
          volume: volumeInc,
        };
        lastCandleRef.current = newBar;
        lastCandleTrackedSymbolRef.current = activeSymbol;
        setLiveCandle(newBar);
        candleSeries.update({
          time: newBar.time as Time,
          open: newBar.open,
          high: newBar.high,
          low: newBar.low,
          close: newBar.close,
        });
        if (hasVolume && volumeSeriesRef.current) {
          volumeSeriesRef.current.update({
            time: newBar.time as Time,
            value: volumeInc,
            color: '#10B981',
          });
        }
      } else {
        // Update the active candle in real time: dynamically expand wicks, body, and update bar color
        const currentVol = (last.volume || 0) + volumeInc;
        const updatedBar: CandleItem = {
          time: last.time,
          open: last.open,
          high: Math.max(last.high, price),
          low: Math.min(last.low, price),
          close: price,
          volume: currentVol,
        };
        lastCandleRef.current = updatedBar;
        lastCandleTrackedSymbolRef.current = activeSymbol;
        setLiveCandle(updatedBar);
        candleSeries.update({
          time: updatedBar.time as Time,
          open: updatedBar.open,
          high: updatedBar.high,
          low: updatedBar.low,
          close: updatedBar.close,
        });
        if (hasVolume && volumeSeriesRef.current) {
          volumeSeriesRef.current.update({
            time: updatedBar.time as Time,
            value: currentVol,
            color: updatedBar.close >= updatedBar.open ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)',
          });
        }
      }
    };

    // ── LIVE TICK POLLING (For Equities / Indices / Commodities) ──
    const sessionInfoInitial = getMarketSessionInfo(activeSymbol);
    const isSessionOpenInitial = sessionInfoInitial.isOpen;
    const pollIntervalMs = isSessionOpenInitial ? 1000 : 30000;

    tickTimer = setInterval(async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!isSubscribed) return;

      try {
        let tickUrl = `/api/chart/live-tick?symbol=${encodeURIComponent(activeSymbol)}`;
        if (user?.id) tickUrl += `&user_id=${encodeURIComponent(user.id)}`;

        const tickRes = await fetch(tickUrl);
        if (!tickRes.ok || !isSubscribed) return;
        const tickData = await tickRes.json();
        const price = tickData.price;
        if (typeof price !== 'number' || isNaN(price) || price <= 0) return;

        // If crypto WebSocket is actively streaming, keep price in sync
        setCurrentPrice(price);
        const effectivePrev = tickData.prevClose && tickData.prevClose > 0 ? tickData.prevClose : prevClose;
        if (effectivePrev && effectivePrev > 0 && effectivePrev !== prevClose) {
          setPrevClose(effectivePrev);
        }
        if (typeof tickData.change === 'number') {
          setPriceChange(tickData.change);
        } else if (effectivePrev && effectivePrev > 0) {
          setPriceChange(Math.round((price - effectivePrev) * 100) / 100);
        }
        if (typeof tickData.changePct === 'number') {
          setPriceChangePct(tickData.changePct);
        } else if (effectivePrev && effectivePrev > 0) {
          setPriceChangePct(Math.round(((price - effectivePrev) / effectivePrev) * 10000) / 100);
        }

        // Apply price tick
        const isSessionOpen = tickData.isMarketOpen ?? sessionInfo.isOpen;
        if (isSessionOpen) {
          applyTickPrice(price, 0, true);
        } else {
          const last = lastCandleRef.current;
          if (last && Math.abs(last.close - price) > 0.001) {
            applyTickPrice(price, 0, false);
          }
        }
      } catch {
        // Silent catch for live tick loop
      }
    }, pollIntervalMs);

    return () => {
      isSubscribed = false;
      if (tickTimer) {
        clearInterval(tickTimer);
        tickTimer = null;
      }
    };
  }, [activeSymbol, selectedTimeframe, user?.id, prevClose, isInspectionMode, inspectedStrategyPayload]);

  // Escape key handler to cancel drawing tool or close Pine drawer
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeDrawingTool !== 'cursor') {
          setActiveDrawingTool('cursor');
        }
        if (showPineScriptDrawer) {
          setShowPineScriptDrawer(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeDrawingTool, showPineScriptDrawer]);

  // Dynamic Indicator Series Synchronization
  const syncIndicatorSeries = useCallback(
    (chart: IChartApi, candleList: CandleItem[], indicators: ChartIndicatorConfig[]) => {
      if (!chart || !candleList || candleList.length === 0) return;

      const currentMap = indicatorSeriesMapRef.current;

      // 1. Remove series that are no longer active or are toggled hidden
      currentMap.forEach((seriesList, id) => {
        const indConfig = indicators.find((i) => i.id === id);
        if (!indConfig || !indConfig.isVisible) {
          seriesList.forEach((s) => {
            try {
              chart.removeSeries(s);
            } catch {}
          });
          currentMap.delete(id);
        }
      });

      // 2. Add or update active and visible indicators
      indicators.forEach((ind) => {
        if (!ind.isVisible) return;

        let seriesList = currentMap.get(ind.id);

        if (!seriesList || seriesList.length === 0) {
          seriesList = [];
          if (ind.type === 'EMA' || ind.type === 'SMA' || ind.type === 'VWAP') {
            const s = chart.addSeries(LineSeries, {
              color: ind.color,
              lineWidth: 2,
              title: ind.shortLabel,
              priceLineVisible: false,
              crosshairMarkerVisible: true,
            });
            seriesList.push(s);
          } else if (ind.type === 'BOLLINGER') {
            const upper = chart.addSeries(LineSeries, {
              color: ind.color,
              lineWidth: 1,
              lineStyle: 2,
              title: `${ind.shortLabel} Upper`,
              priceLineVisible: false,
            });
            const mid = chart.addSeries(LineSeries, {
              color: ind.color,
              lineWidth: 1,
              title: `${ind.shortLabel} Mid`,
              priceLineVisible: false,
            });
            const lower = chart.addSeries(LineSeries, {
              color: ind.color,
              lineWidth: 1,
              lineStyle: 2,
              title: `${ind.shortLabel} Lower`,
              priceLineVisible: false,
            });
            seriesList.push(upper, mid, lower);
          } else if (ind.type === 'SUPERTREND') {
            const s = chart.addSeries(LineSeries, {
              color: ind.color,
              lineWidth: 2,
              title: ind.shortLabel,
              priceLineVisible: false,
            });
            seriesList.push(s);
          } else if (ind.type === 'RSI') {
            const s = chart.addSeries(LineSeries, {
              color: ind.color,
              lineWidth: 2,
              title: ind.shortLabel,
              priceLineVisible: false,
              priceScaleId: 'rsi_scale',
            });
            s.priceScale().applyOptions({
              scaleMargins: { top: 0.8, bottom: 0.02 },
            });
            seriesList.push(s);
          }
          currentMap.set(ind.id, seriesList);
        }

        // Compute and feed indicator data
        try {
          if (ind.type === 'EMA') {
            const data = calculateEMA(candleList, ind.period || 9);
            seriesList[0].setData(data);
          } else if (ind.type === 'SMA') {
            const data = calculateSMA(candleList, ind.period || 20);
            seriesList[0].setData(data);
          } else if (ind.type === 'VWAP') {
            const data = calculateVWAP(candleList);
            seriesList[0].setData(data);
          } else if (ind.type === 'BOLLINGER') {
            const bb = calculateBollingerBands(candleList, ind.period || 20, ind.multiplier || 2);
            if (seriesList[0]) seriesList[0].setData(bb.upper);
            if (seriesList[1]) seriesList[1].setData(bb.middle);
            if (seriesList[2]) seriesList[2].setData(bb.lower);
          } else if (ind.type === 'SUPERTREND') {
            const st = calculateSupertrend(candleList, ind.period || 10, ind.multiplier || 3);
            seriesList[0].setData(st.map((p) => ({ time: p.time, value: p.value })));
          } else if (ind.type === 'RSI') {
            const rsi = calculateRSI(candleList, ind.period || 14);
            seriesList[0].setData(rsi);
          }
        } catch (err) {
          console.warn(`[Indicator Calculation Warning for ${ind.id}]:`, err);
        }
      });
    },
    []
  );

  // Memoized latest indicator values for the in-chart legend
  const latestIndicatorValues = useMemo(() => {
    if (!candles || candles.length === 0) return {};
    const values: Record<string, number | null> = {};
    activeIndicators.forEach((ind) => {
      try {
        if (ind.type === 'EMA') {
          const data = calculateEMA(candles, ind.period || 9);
          values[ind.id] = data.length > 0 ? data[data.length - 1].value : null;
        } else if (ind.type === 'SMA') {
          const data = calculateSMA(candles, ind.period || 20);
          values[ind.id] = data.length > 0 ? data[data.length - 1].value : null;
        } else if (ind.type === 'VWAP') {
          const data = calculateVWAP(candles);
          values[ind.id] = data.length > 0 ? data[data.length - 1].value : null;
        } else if (ind.type === 'RSI') {
          const data = calculateRSI(candles, ind.period || 14);
          values[ind.id] = data.length > 0 ? data[data.length - 1].value : null;
        } else if (ind.type === 'BOLLINGER') {
          const bb = calculateBollingerBands(candles, ind.period || 20, ind.multiplier || 2);
          values[ind.id] = bb.middle.length > 0 ? bb.middle[bb.middle.length - 1].value : null;
        } else if (ind.type === 'SUPERTREND') {
          const st = calculateSupertrend(candles, ind.period || 10, ind.multiplier || 3);
          values[ind.id] = st.length > 0 ? st[st.length - 1].value : null;
        }
      } catch {
        values[ind.id] = null;
      }
    });
    return values;
  }, [candles, activeIndicators]);

  // Synchronize indicators dynamically when active indicators change
  useEffect(() => {
    if (chartRef.current && candles.length > 0) {
      syncIndicatorSeries(chartRef.current, candles, activeIndicators);
    }
  }, [activeIndicators, candles, syncIndicatorSeries]);

  // Initialize Lightweight Chart Canvas and Series once on container mount
  useEffect(() => {
    if (!chartContainerRef.current) return;
    const container = chartContainerRef.current;
    const isCurrentDark = resolvedTheme !== 'light';
    // High-value Indian indices (48k+ absolute prices): force percentage scale
    // so candles render with visible bodies instead of flat horizontal lines
    const isHighValueIndex =
      activeSymbol.includes('NSE:BANKNIFTY') ||
      activeSymbol.includes('NSE:FINNIFTY') ||
      activeSymbol.includes('NSE:NIFTY') ||
      activeSymbol.includes('BSE:SENSEX');

    if (chartRef.current) {
      try {
        chartRef.current.remove();
      } catch {}
      chartRef.current = null;
    }

    candleSeriesRef.current = null;
    volumeSeriesRef.current = null;
    indicatorSeriesMapRef.current.clear();
    markersPluginRef.current = null;
    tradeConnectorSeriesRef.current = null;

    let resizeObserver: ResizeObserver | null = null;

    try {
      const chart = createChart(container, {
        layout: {
          background: { type: ColorType.Solid, color: isCurrentDark ? '#070709' : '#FFFFFF' },
          textColor: isCurrentDark ? '#a1a1aa' : '#787B86',
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: 11,
          attributionLogo: false,
        },
        handleScroll: {
          mouseWheel: true,
          pressedMouseMove: true,
          horzTouchDrag: true,
          vertTouchDrag: true,
        },
        handleScale: {
          axisPressedMouseMove: {
            time: true,
            price: true,
          },
          axisDoubleClickReset: {
            time: true,
            price: true,
          },
          mouseWheel: true,
          pinch: true,
        },
        localization: {
          locale: 'en-IN',
          dateFormat: 'dd MMM yyyy',
          timeFormatter: (time: number) => {
            const tz = isUsdAssetRef.current ? 'America/New_York' : 'Asia/Kolkata';
            const date = new Date(time * 1000);
            if (selectedTimeframeRef.current === '1D') {
              return date.toLocaleDateString('en-IN', {
                timeZone: tz,
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              });
            }
            const dateStr = date.toLocaleDateString('en-IN', {
              timeZone: tz,
              day: '2-digit',
              month: 'short',
            });
            const timeStr = date.toLocaleTimeString('en-IN', {
              timeZone: tz,
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            });
            return `${dateStr} ${timeStr} ${isUsdAssetRef.current ? 'ET' : 'IST'}`;
          },
        },
        grid: {
          vertLines: { color: isCurrentDark ? 'rgba(255, 255, 255, 0.04)' : '#F0F3FA' },
          horzLines: { color: isCurrentDark ? 'rgba(255, 255, 255, 0.04)' : '#F0F3FA' },
        },
        crosshair: {
          mode: isMagnetMode ? CrosshairMode.Magnet : CrosshairMode.Normal,
          vertLine: {
            width: 1,
            color: isCurrentDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.2)',
            style: 3,
            labelBackgroundColor: isCurrentDark ? '#18181c' : '#18181b',
          },
          horzLine: {
            width: 1,
            color: isCurrentDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.2)',
            style: 3,
            labelBackgroundColor: isCurrentDark ? '#18181c' : '#18181b',
          },
        },
        rightPriceScale: {
          borderColor: isCurrentDark ? 'rgba(255, 255, 255, 0.08)' : '#E0E3EB',
          autoScale: isAutoScale,
          mode:
            scaleMode === 'percent'
              ? PriceScaleMode.Percentage
              : scaleMode === 'log'
              ? PriceScaleMode.Logarithmic
              : PriceScaleMode.Normal,
          scaleMargins: isHighValueIndex
            ? { top: 0.02, bottom: 0.05 }
            : { top: 0.1, bottom: 0.25 },
        },
        timeScale: {
          borderColor: isCurrentDark ? 'rgba(255, 255, 255, 0.08)' : '#E0E3EB',
          timeVisible: selectedTimeframeRef.current !== '1D',
          secondsVisible: false,
          tickMarkFormatter: (time: Time, tickMarkType: number) => {
            const tz = isUsdAssetRef.current ? 'America/New_York' : 'Asia/Kolkata';
            let date: Date;
            if (typeof time === 'number') {
              date = new Date(time * 1000);
            } else if (typeof time === 'object' && time !== null && 'year' in time) {
              date = new Date(Date.UTC(time.year, time.month - 1, time.day));
            } else {
              return null;
            }

            if (selectedTimeframeRef.current === '1D') {
              return date.toLocaleDateString('en-IN', {
                timeZone: tz,
                day: '2-digit',
                month: 'short',
              });
            }

            if (tickMarkType === 0) {
              return date.toLocaleDateString('en-IN', { timeZone: tz, year: 'numeric' });
            }
            if (tickMarkType === 1) {
              return date.toLocaleDateString('en-IN', { timeZone: tz, month: 'short' });
            }
            if (tickMarkType === 2) {
              return date.toLocaleDateString('en-IN', { timeZone: tz, day: '2-digit', month: 'short' });
            }
            return date.toLocaleTimeString('en-IN', {
              timeZone: tz,
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            });
          },
        },
      });

      chartRef.current = chart;

      const candleSeries = chart.addSeries(CandlestickSeries, {
        upColor: isCurrentDark ? '#10B981' : '#089981',
        downColor: isCurrentDark ? '#EF4444' : '#F23645',
        borderVisible: false,
        wickUpColor: isCurrentDark ? '#10B981' : '#089981',
        wickDownColor: isCurrentDark ? '#EF4444' : '#F23645',
        priceLineVisible: true,
        priceLineColor: isCurrentDark ? 'rgba(244, 244, 245, 0.7)' : '#09090b',
        priceLineWidth: 1,
        priceLineStyle: LineStyle.Dotted,
        lastValueVisible: true,
      });
      candleSeriesRef.current = candleSeries;

      // Subscribe to crosshair hover for real-time OHLC inspection
      chart.subscribeCrosshairMove((param) => {
        if (!param || !param.time || !param.point) {
          setHoverCandle(null);
          return;
        }
        const candleData = param.seriesData.get(candleSeries) as any;
        if (candleData && typeof candleData.close === 'number') {
          setHoverCandle({
            time: Number(param.time),
            open: candleData.open,
            high: candleData.high,
            low: candleData.low,
            close: candleData.close,
          });
        } else {
          setHoverCandle(null);
        }
      });

      const volumeSeries = chart.addSeries(HistogramSeries, {
        color: '#26a69a',
        priceFormat: {
          type: 'volume',
        },
        priceScaleId: '',
        priceLineVisible: false,
        lastValueVisible: false,
      });
      volumeSeries.applyOptions({
        visible: isVolumeVisible,
      });
      volumeSeries.priceScale().applyOptions({
        scaleMargins: {
          top: 0.8,
          bottom: 0,
        },
      });
      volumeSeriesRef.current = volumeSeries;

      const markersPlugin = createSeriesMarkers(candleSeries);
      markersPluginRef.current = markersPlugin;

      // TradingView Pine Strategy Trade Connector Line
      const tradeConnectorSeries = chart.addSeries(LineSeries, {
        color: '#F59E0B',
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      tradeConnectorSeriesRef.current = tradeConnectorSeries;

      // Immediately populate with existing candles if already in memory
      if (candlesRef.current && candlesRef.current.length > 0) {
        try {
          const validCandles = sanitizeCandleItems(candlesRef.current);
          if (validCandles.length > 0) {
            candleSeries.setData(validCandles.map((c) => ({
              time: c.time as Time,
              open: c.open,
              high: c.high,
              low: c.low,
              close: c.close,
            })));
            volumeSeries.setData(validCandles.map((c) => ({
              time: c.time as Time,
              value: c.volume,
              color: c.close >= c.open ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.4)',
            })));
          }
        } catch (err) {
          console.warn('[Initial Candle Load Error]:', err);
        }
      }
      setChartReady(true);

      // Handle user scrolling back into historical archive
      const timeScale = chart.timeScale();
      const handleLogicalRangeChange = (logicalRange: any) => {
        if (!logicalRange) return;
        const isFree = isFreeBenchmarkSymbol(activeSymbol);
        if (!isBrokerConnected && !isFree && !isInspectionMode) {
          if (candles.length > 20 && logicalRange.to < candles.length - 6 && !hasAutoOpenedDrawerRef.current) {
            hasAutoOpenedDrawerRef.current = true;
            setIsBrokerDrawerOpen(true);
          }
        }
      };
      timeScale.subscribeVisibleLogicalRangeChange(handleLogicalRangeChange);

      resizeObserver = new ResizeObserver((entries) => {
        if (!entries || entries.length === 0) return;
        const { width, height } = entries[0].contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width, height });
        }
      });
      resizeObserver.observe(container);
    } catch (err) {
      console.warn('[Lightweight Chart Mount Warning]:', err);
    }

    return () => {
      if (resizeObserver) resizeObserver.disconnect();
      if (chartRef.current) {
        try {
          indicatorSeriesMapRef.current.forEach((seriesList) => {
            seriesList.forEach((s) => {
              try {
                chartRef.current?.removeSeries(s);
              } catch {}
            });
          });
          indicatorSeriesMapRef.current.clear();
          chartRef.current.remove();
        } catch {}
        chartRef.current = null;
      }
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      markersPluginRef.current = null;
      tradeConnectorSeriesRef.current = null;
      setChartReady(false);
    };
  }, []);

  // Smooth Candle Data & Markers Synchronization without canvas teardown
  useEffect(() => {
    const chart = chartRef.current;
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    const markersPlugin = markersPluginRef.current;

    if (!chart || !candleSeries || !volumeSeries || !candles || candles.length === 0) return;

    // GUARD: Ensure candles actually belong to the current activeSymbol before drawing
    if (candlesSymbolRef.current && candlesSymbolRef.current !== activeSymbol) {
      return;
    }

    try {
      const validCandles = sanitizeCandleItems(candles);
      if (validCandles.length === 0) return;

      const formattedCandles = validCandles.map((c) => ({
        time: c.time as Time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }));

      const formattedVolume = validCandles.map((c) => ({
        time: c.time as Time,
        value: c.volume,
        color: c.close >= c.open ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.25)',
      }));

      const isSymbolChanged = canvasDrawnSymbolRef.current !== activeSymbol;
      const isTimeframeChanged = prevLoadedTimeframeRef.current !== selectedTimeframe;
      const countDiff = Math.abs(validCandles.length - prevLoadedCandlesCountRef.current);
      const isCountJump = countDiff > 1;

      if (isFirstLoadRef.current || isSymbolChanged || isTimeframeChanged || isCountJump || prevLoadedCandlesCountRef.current === 0) {
        candleSeries.setData(formattedCandles);
        volumeSeries.setData(formattedVolume);
        try {
          // Zoom first, THEN autoScale — so price scale recalculates from visible candles
          smartInitialZoom(chart, formattedCandles.length);
          const isHighIdx =
            activeSymbol.includes('NSE:BANKNIFTY') ||
            activeSymbol.includes('NSE:FINNIFTY') ||
            activeSymbol.includes('NSE:NIFTY') ||
            activeSymbol.includes('BSE:SENSEX');
          chart.priceScale('right').applyOptions({
            autoScale: true,
            scaleMargins: isHighIdx
              ? { top: 0.02, bottom: 0.05 }
              : { top: 0.1, bottom: 0.25 },
          });
        } catch {}
        canvasDrawnSymbolRef.current = activeSymbol;
        prevLoadedSymbolRef.current = activeSymbol;
        prevLoadedTimeframeRef.current = selectedTimeframe;
        prevLoadedCandlesCountRef.current = validCandles.length;
        isFirstLoadRef.current = false;
      } else {
        // Reconcile background updates smoothly without wiping out active candle wiggles
        const lastBar = formattedCandles[formattedCandles.length - 1];
        if (lastBar) {
          candleSeries.update(lastBar);
        }
        const lastVol = formattedVolume[formattedVolume.length - 1];
        if (lastVol) {
          volumeSeries.update(lastVol);
        }
        prevLoadedCandlesCountRef.current = validCandles.length;
      }

      if (candles.length > 0) {
        lastCandleRef.current = { ...candles[candles.length - 1] };
        lastCandleTrackedSymbolRef.current = activeSymbol;
      }

      // Dynamic Technical Indicators Sync
      syncIndicatorSeries(chart, candles, activeIndicators);

      // Trade Execution Markers Sync
      if (markersPlugin) {
        const chartMarkers: SeriesMarker<Time>[] = [];

        if (isInspectionMode && inspectedTrades.length > 0) {
          const placedCountByTime = new Map<number, number>();
          const totalTrades = inspectedTrades.length;
          const isDense = totalTrades > 25;
          const currencySym = isUsdAsset ? '$' : '₹';

          inspectedTrades.forEach((t, idx) => {
            const isSelected = idx === currentTradeIndex;
            let entryCandleTime: Time | null = null;
            if (t.entryTime && t.entryTime > 0) {
              entryCandleTime = findClosestCandleTime(t.entryTime, candles);
            }
            if (!entryCandleTime && t.barIndex !== undefined && t.barIndex >= 0 && t.barIndex < candles.length) {
              entryCandleTime = candles[t.barIndex].time as Time;
            }

            const isProfit = t.pnl >= 0;

            if (entryCandleTime) {
              const timeKey = Number(entryCandleTime);
              const count = placedCountByTime.get(timeKey) || 0;
              if (count < 2) {
                placedCountByTime.set(timeKey, count + 1);

                let entryText: string | undefined = undefined;
                if (tradeMarkerStyle === 'detailed') {
                  entryText = `${t.type === 'BUY' ? 'BUY' : 'SELL'} @ ${currencySym}${t.entryPrice.toLocaleString('en-IN')}`;
                } else if (tradeMarkerStyle === 'pine') {
                  if (isSelected) {
                    entryText = `★ ${t.type === 'BUY' ? 'Buy' : 'Sell'}`;
                  } else if (!isDense) {
                    entryText = t.type === 'BUY' ? 'Buy' : 'Sell';
                  } else {
                    entryText = undefined;
                  }
                } else {
                  // 'arrows'
                  entryText = undefined;
                }

                chartMarkers.push({
                  time: entryCandleTime,
                  position: t.type === 'BUY' ? 'belowBar' : 'aboveBar',
                  color: isSelected
                    ? '#F59E0B'
                    : t.type === 'BUY'
                    ? '#10B981'
                    : '#EF4444',
                  shape: t.type === 'BUY' ? 'arrowUp' : 'arrowDown',
                  text: entryText,
                });
              }
            }

            let exitCandleTime: Time | null = null;
            if (t.exitTime && t.exitTime > 0) {
              exitCandleTime = findClosestCandleTime(t.exitTime, candles);
            }
            if (!exitCandleTime && t.exitBarIndex !== undefined && t.exitBarIndex >= 0 && t.exitBarIndex < candles.length) {
              exitCandleTime = candles[t.exitBarIndex].time as Time;
            }

            if (exitCandleTime) {
              const timeKey = Number(exitCandleTime);
              const count = placedCountByTime.get(timeKey) || 0;
              if (count < 2) {
                placedCountByTime.set(timeKey, count + 1);

                let exitText: string | undefined = undefined;
                if (tradeMarkerStyle === 'detailed') {
                  exitText = `EXIT: ${isProfit ? '+' : ''}${currencySym}${t.pnl.toLocaleString('en-IN')}`;
                } else if (tradeMarkerStyle === 'pine') {
                  if (isSelected) {
                    exitText = `★ Exit (${isProfit ? '+' : ''}${currencySym}${Math.round(t.pnl).toLocaleString('en-IN')})`;
                  } else if (!isDense) {
                    exitText = 'Exit';
                  } else {
                    exitText = undefined;
                  }
                } else {
                  exitText = undefined;
                }

                chartMarkers.push({
                  time: exitCandleTime,
                  position: t.type === 'BUY' ? 'aboveBar' : 'belowBar',
                  color: isSelected
                    ? '#F59E0B'
                    : isProfit
                    ? '#10B981'
                    : '#EF4444',
                  shape: 'circle',
                  text: exitText,
                });
              }
            }
          });
        } else if (tradeMarkers && tradeMarkers.length > 0) {
          tradeMarkers.forEach((tm) => {
            chartMarkers.push({
              time: tm.time as Time,
              position: tm.position,
              color: tm.color,
              shape: tm.shape,
              text: tm.text,
            });
          });
        }

        if (chartMarkers.length > 0) {
          chartMarkers.sort((a, b) => Number(a.time) - Number(b.time));
          markersPlugin.setMarkers(chartMarkers);
        } else {
          markersPlugin.setMarkers([]);
        }

        // Update TradingView Pine Style Trade Execution Connector Line for Active Selected Trade
        if (tradeConnectorSeriesRef.current) {
          if (isInspectionMode && currentTrade && candles.length > 0) {
            let entryCandleTime: Time | null = null;
            if (currentTrade.entryTime && currentTrade.entryTime > 0) {
              entryCandleTime = findClosestCandleTime(currentTrade.entryTime, candles);
            }
            if (!entryCandleTime && currentTrade.barIndex !== undefined && currentTrade.barIndex >= 0 && currentTrade.barIndex < candles.length) {
              entryCandleTime = candles[currentTrade.barIndex].time as Time;
            }

            let exitCandleTime: Time | null = null;
            if (currentTrade.exitTime && currentTrade.exitTime > 0) {
              exitCandleTime = findClosestCandleTime(currentTrade.exitTime, candles);
            }
            if (!exitCandleTime && currentTrade.exitBarIndex !== undefined && currentTrade.exitBarIndex >= 0 && currentTrade.exitBarIndex < candles.length) {
              exitCandleTime = candles[currentTrade.exitBarIndex].time as Time;
            }

            if (
              entryCandleTime &&
              exitCandleTime &&
              Number(entryCandleTime) < Number(exitCandleTime) &&
              currentTrade.entryPrice > 0 &&
              currentTrade.exitPrice !== undefined &&
              currentTrade.exitPrice > 0
            ) {
              const isProfit = currentTrade.pnl >= 0;
              tradeConnectorSeriesRef.current.applyOptions({
                color: isProfit ? '#10B981' : '#EF4444',
                lineStyle: LineStyle.Dashed,
                lineWidth: 2,
              });
              tradeConnectorSeriesRef.current.setData([
                { time: entryCandleTime, value: currentTrade.entryPrice },
                { time: exitCandleTime, value: currentTrade.exitPrice },
              ]);
            } else {
              tradeConnectorSeriesRef.current.setData([]);
            }
          } else {
            tradeConnectorSeriesRef.current.setData([]);
          }
        }
      }

      // Smooth Viewport Range Alignment
      const isSymbolOrTfChanged =
        activeSymbol !== prevLoadedSymbolRef.current ||
        selectedTimeframe !== prevLoadedTimeframeRef.current ||
        isFirstLoadRef.current;

      if (isSymbolOrTfChanged) {
        prevLoadedSymbolRef.current = activeSymbol;
        prevLoadedTimeframeRef.current = selectedTimeframe;
        isFirstLoadRef.current = false;

        try {
          const totalCandles = formattedCandles.length;
          // Zoom first, THEN autoScale — so price scale recalculates from visible candles
          if (isInspectionMode && inspectedTrades.length > 0) {
            chart.timeScale().fitContent();
          } else {
            smartInitialZoom(chart, totalCandles);
          }
          const isHighIdx =
            activeSymbol.includes('NSE:BANKNIFTY') ||
            activeSymbol.includes('NSE:FINNIFTY') ||
            activeSymbol.includes('NSE:NIFTY') ||
            activeSymbol.includes('BSE:SENSEX');
          chart.priceScale('right').applyOptions({
            autoScale: true,
            scaleMargins: isHighIdx
              ? { top: 0.02, bottom: 0.05 }
              : { top: 0.1, bottom: 0.25 },
          });
        } catch {}
      }
    } catch (err) {
      console.warn('[Data Sync Warning]:', err);
    }
  }, [candles, tradeMarkers, isInspectionMode, inspectedTrades, syncIndicatorSeries, activeIndicators, activeSymbol, selectedTimeframe, isUsdAsset, currentTradeIndex, currentTrade, tradeMarkerStyle, chartReady]);

  // Jump Chart Visible Range to Selected Trade
  const handleJumpToTrade = useCallback(
    (tradeIdx: number) => {
      if (tradeIdx < 0 || tradeIdx >= inspectedTrades.length) return;
      setCurrentTradeIndex(tradeIdx);
      const trade = inspectedTrades[tradeIdx];
      if (!trade || !chartRef.current || candles.length === 0) return;

      let targetIdx = -1;
      if (trade.barIndex !== undefined && trade.barIndex >= 0 && trade.barIndex < candles.length) {
        targetIdx = trade.barIndex;
      } else if (trade.entryTime > 0) {
        let minDiff = Infinity;
        for (let i = 0; i < candles.length; i++) {
          const diff = Math.abs(candles[i].time - trade.entryTime);
          if (diff < minDiff) {
            minDiff = diff;
            targetIdx = i;
          }
        }
      }

      if (targetIdx >= 0) {
        chartRef.current.timeScale().setVisibleLogicalRange({
          from: Math.max(0, targetIdx - 30),
          to: Math.min(candles.length - 1, targetIdx + 30),
        });
      }
    },
    [inspectedTrades, candles]
  );

  const handlePrevTrade = useCallback(() => {
    if (currentTradeIndex > 0) {
      handleJumpToTrade(currentTradeIndex - 1);
    }
  }, [currentTradeIndex, handleJumpToTrade]);

  const handleNextTrade = useCallback(() => {
    if (currentTradeIndex < inspectedTrades.length - 1) {
      handleJumpToTrade(currentTradeIndex + 1);
    }
  }, [currentTradeIndex, inspectedTrades.length, handleJumpToTrade]);

  // Keyboard navigation for Strategy Inspector (TradingView Pine style shortcuts)
  useEffect(() => {
    if (!isInspectionMode || inspectedTrades.length === 0) return;
    const handleInspectionKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === '[' || (e.altKey && e.key === 'ArrowLeft')) {
        e.preventDefault();
        handlePrevTrade();
      } else if (e.key === ']' || (e.altKey && e.key === 'ArrowRight')) {
        e.preventDefault();
        handleNextTrade();
      } else if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setTradeMarkerStyle((prev) => (prev === 'pine' ? 'arrows' : prev === 'arrows' ? 'detailed' : 'pine'));
      }
    };
    window.addEventListener('keydown', handleInspectionKeyDown);
    return () => window.removeEventListener('keydown', handleInspectionKeyDown);
  }, [isInspectionMode, inspectedTrades.length, handlePrevTrade, handleNextTrade]);

  const handleCopyPineScript = () => {
    const pineCode = inspectedStrategy?.pinescript_code || currentStrategy?.pinescript_code || DEFAULT_PINESCRIPT;
    navigator.clipboard.writeText(pineCode);
    setCopiedPine(true);
    setTimeout(() => setCopiedPine(false), 2500);
  };

  const handleRunPaperSimulator = () => {
    const tradePrice = currentPrice ?? candles[candles.length - 1]?.close ?? 23270;
    executeBuy(activeSymbol, 50, tradePrice);
    setPaperTradeExecuted(true);
    setTimeout(() => setPaperTradeExecuted(false), 3000);
  };

  const handleQuickSell = () => {
    const tradePrice = currentPrice ?? candles[candles.length - 1]?.close ?? 24950;
    executeSell(activeSymbol, mobileLotSize, tradePrice);
    setMobileOrderToast(`SELL ${mobileLotSize} ${activeSymbol.replace('NSE:', '').replace('MCX:', '')} @ ${isUsdAsset ? '$' : '₹'}${tradePrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
    setTimeout(() => setMobileOrderToast(null), 3500);
  };

  const handleQuickBuy = () => {
    const tradePrice = currentPrice ?? candles[candles.length - 1]?.close ?? 24950;
    executeBuy(activeSymbol, mobileLotSize, tradePrice);
    setMobileOrderToast(`BUY ${mobileLotSize} ${activeSymbol.replace('NSE:', '').replace('MCX:', '')} @ ${isUsdAsset ? '$' : '₹'}${tradePrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
    setTimeout(() => setMobileOrderToast(null), 3500);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      const norm = normalizeSymbol(searchQuery.trim().toUpperCase(), marketRegime);
      setActiveSymbol(norm);
      fetchCandles(norm, selectedTimeframe, selectedDays);
    }
  };

  const handleFitAll = () => {
    if (chartRef.current) {
      chartRef.current.timeScale().fitContent();
    }
  };

  const handleResetZoom = () => {
    if (chartRef.current && candles.length > 0) {
      const total = candles.length;
      chartRef.current.timeScale().setVisibleLogicalRange({
        from: Math.max(0, total - 120),
        to: total + 5,
      });
    }
  };

  // Date span of currently loaded candles
  const historyDateSpan = useMemo(() => {
    if (!candles || candles.length < 2) return '';
    const first = new Date(candles[0].time * 1000);
    const last = new Date(candles[candles.length - 1].time * 1000);
    const opts: Intl.DateTimeFormatOptions = { month: 'short', year: 'numeric', day: 'numeric' };
    return `${first.toLocaleDateString('en-IN', opts)} – ${last.toLocaleDateString('en-IN', opts)}`;
  }, [candles]);

  return (
    <div
      ref={chartRootRef}
      className={`w-full font-sans select-none overflow-hidden transition-colors ${
        isFullscreen
          ? 'fixed inset-0 z-[99999] w-screen h-[100dvh] bg-white dark:bg-[#070709] flex flex-col'
          : 'w-full h-full flex flex-col'
      }`}
    >
      {/* Broker Session Prompt when disconnected */}
      {!isSessionActive && (
        <div className="hidden md:flex items-center justify-between gap-2 px-3 py-1 border-b border-[var(--qp-border)] text-xs text-[var(--qp-text)] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
            <span className="text-[11px] text-[var(--qp-text-muted)] truncate">
              Connect your broker API to stream live low-latency tick data &amp; execute orders.
            </span>
          </div>
          <Link
            href="/brokers"
            className="text-[11px] font-medium text-[var(--qp-text)] underline shrink-0 cursor-pointer"
          >
            Connect Broker →
          </Link>
        </div>
      )}

      {/* ── ROW 1: TOP HEADER / MULTI-SYMBOL TABS STRIP (Desktop Only) ── */}
      <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 bg-[var(--qp-surface)] border-b border-[var(--qp-border)] shrink-0">
        {/* Back Arrow to Dashboard */}
        <button
          type="button"
          onClick={() => router.push('/dashboard')}
          className="p-1.5 rounded-md text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-colors shrink-0 cursor-pointer"
          title="Back to Dashboard"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        {/* Scrollable Symbol Tabs Container */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-1 py-0.5">
          {openTabs.map((tab) => {
            const isActive = tab.symbol === activeSymbol;
            const isPos = tab.changePct >= 0;
            return (
              <div
                key={tab.symbol}
                onClick={() => handleSelectTab(tab.symbol)}
                className={`flex items-center justify-between gap-2.5 px-2.5 py-1 rounded-md border text-left cursor-pointer transition-all shrink-0 ${
                  isActive
                    ? 'border-[var(--qp-text)] bg-[var(--qp-bg)] text-[var(--qp-text)] font-semibold'
                    : 'border-[var(--qp-border)] bg-[var(--qp-surface)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-bold font-sans tracking-tight leading-none truncate">
                    {tab.name}
                  </div>
                  <div className="text-[9px] font-sans mt-0.5 flex items-center gap-1">
                    <span className="font-bold tabular-nums">
                      {tab.price.toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                    <span className={`font-semibold tabular-nums ${isPos ? 'text-emerald-500' : 'text-rose-500'}`}>
                      {isPos ? '▲' : '▼'} {isPos ? '+' : ''}
                      {tab.change.toFixed(2)} ({isPos ? '+' : ''}
                      {tab.changePct.toFixed(2)}%)
                    </span>
                  </div>
                </div>

                {/* Close Tab Button (shows if more than 1 tab exists) */}
                {openTabs.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => handleCloseTab(e, tab.symbol)}
                    className="p-0.5 rounded text-[var(--qp-text-dim)] hover:text-rose-500 transition-colors shrink-0"
                    title={`Close ${tab.name}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          {/* Add Tab Button (+) */}
          <button
            type="button"
            onClick={() => {
              setMobileSymbolSearch('');
              setIsMobileSymbolSheetOpen(true);
            }}
            className="w-7 h-7 rounded-md border border-dashed border-[var(--qp-border)] bg-[var(--qp-bg)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:border-[var(--qp-border-hover)] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            title="Add Symbol Tab"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right Quick Actions */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowPineScriptDrawer(true)}
            className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] text-xs font-sans font-medium transition-colors cursor-pointer"
            title="Furnace Strategy Studio"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Studio</span>
          </button>
          <button
            type="button"
            onClick={handleFitAll}
            className="p-1.5 rounded-md text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer"
            title="Fit Visible Range"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={toggleFullScreen}
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              isFullscreen
                ? 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text)]'
                : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]'
            }`}
            title={isFullscreen ? 'Exit Full Screen (Esc)' : 'Full Screen Chart (F)'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* ── ROW 2: HORIZONTAL ACTION TOOLBAR ── */}
      <div className="relative z-30 flex items-center justify-between px-2.5 py-1 bg-[var(--qp-surface)] border-b border-[var(--qp-border)] text-xs text-[var(--qp-text)] shrink-0 overflow-visible">
        <div className="flex items-center gap-1 sm:gap-2 py-0.5 overflow-visible">
          {/* Mobile Drawer Trigger (accessible anytime on any tab) */}
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('open-app-sidebar-drawer'))}
            className="md:hidden p-1.5 rounded-md text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] transition-colors shrink-0 cursor-pointer"
            title="Open Navigation Drawer"
            aria-label="Open Navigation Drawer"
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          {/* Search Icon */}
          <button
            type="button"
            onClick={() => {
              setMobileSymbolSearch('');
              setIsMobileSymbolSheetOpen(true);
            }}
            className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
            title="Search Symbol"
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Timeframe Dropdown */}
          <div className="relative" ref={timeframeDropdownRef}>
            <button
              type="button"
              id="chart-timeframe-btn"
              onClick={() => setIsTimeframeDropdownOpen((prev) => !prev)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-md font-sans font-bold text-xs text-[var(--qp-text)] bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer"
              title="Change Timeframe"
            >
              <span>{selectedTimeframe}</span>
              <ChevronDown className={`w-3 h-3 opacity-70 transition-transform duration-150 ${isTimeframeDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {isTimeframeDropdownOpen && (
              <div
                id="chart-timeframe-dropdown"
                className="absolute top-full left-0 mt-1.5 z-50 w-44 rounded-xl bg-white dark:bg-[#111114] border border-slate-200 dark:border-white/10 shadow-2xl py-1.5"
              >
                <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 font-sans">
                  Timeframe
                </div>
                {TIMEFRAMES.map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => {
                      setSelectedTimeframe(tf);
                      setSelectedDays(null);
                      setActiveRangePreset(null);
                      setIsTimeframeDropdownOpen(false);
                      fetchCandles(activeSymbol, tf, null);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 text-xs font-sans font-medium transition-colors hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer min-h-[38px] ${
                      selectedTimeframe === tf && !activeRangePreset
                        ? 'text-zinc-950 dark:text-white font-bold bg-zinc-100 dark:bg-white/10'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-7 text-left font-bold">{tf}</span>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500 font-sans">
                        {tf === '1m' && '1 Minute'}
                        {tf === '3m' && '3 Minutes'}
                        {tf === '5m' && '5 Minutes'}
                        {tf === '15m' && '15 Minutes'}
                        {tf === '1H' && '1 Hour'}
                        {tf === '1D' && '1 Day'}
                      </span>
                    </div>
                    {selectedTimeframe === tf && !activeRangePreset && (
                      <Check className="w-3.5 h-3.5 text-zinc-950 dark:text-white" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Candlestick Style Icon */}
          <button
            type="button"
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title="Candlestick Chart"
          >
            <CandlestickChart className="w-4 h-4 text-emerald-500" />
          </button>

          {/* fx Indicators Button */}
          <button
            type="button"
            onClick={() => setIsIndicatorsModalOpen(true)}
            className="relative flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold transition-colors cursor-pointer"
            title="Technical Indicators (fx)"
          >
            <span className="font-serif italic font-black text-sm text-amber-500 dark:text-amber-400 leading-none">fx</span>
            <span className="text-[11px] hidden sm:inline">Indicators</span>
            {activeIndicators.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-[var(--qp-text)] text-[var(--qp-surface)] text-[9px] font-sans font-bold leading-tight">
                {activeIndicators.length}
              </span>
            )}
          </button>

          <div className="w-px h-4 bg-slate-200 dark:bg-slate-800 my-auto" />

          {/* Multi-Chart Layout Icon (⊞) */}
          <button
            type="button"
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title="Multi-Chart Layout"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>

          {/* Drawing Tools Toggle */}
          <button
            type="button"
            onClick={() => setIsLeftDrawingBarOpen((prev) => !prev)}
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              isLeftDrawingBarOpen
                ? 'text-[var(--qp-text)] bg-[var(--qp-surface-hover)]'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title="Toggle Drawing Toolbar"
          >
            <Edit3 className="w-4 h-4" />
          </button>

          {/* Refresh / Replay */}
          <button
            type="button"
            onClick={() => fetchCandles(activeSymbol, selectedTimeframe, selectedDays)}
            disabled={loadingCandles}
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
            title="Refresh Market Data"
          >
            <RotateCcw className={`w-4 h-4 ${loadingCandles ? 'animate-spin text-amber-500' : ''}`} />
          </button>

          {/* Furnace AI Strategy Studio */}
          <button
            type="button"
            onClick={() => setShowPineScriptDrawer(true)}
            className="p-1.5 rounded-md text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title="Furnace Strategy Pine Script Studio"
          >
            <Sparkles className="w-4 h-4" />
          </button>

          {/* Undo Drawing */}
          <button
            type="button"
            onClick={() => setDrawings((prev) => prev.slice(0, -1))}
            disabled={drawings.length === 0}
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 transition-colors cursor-pointer"
            title="Undo Drawing"
          >
            <Undo2 className="w-4 h-4" />
          </button>
        </div>

        {/* Right Status Badge */}
        <div className="flex items-center gap-2 shrink-0 text-[11px] font-sans">
          {isLiveActive ? (
            <div
              className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-medium ${
                sessionInfo.isHoliday
                  ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
                  : sessionInfo.isOpen
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
              }`}
              title={
                sessionInfo.isHoliday
                  ? `Exchange Holiday: ${sessionInfo.holidayName} · ${sessionInfo.exchange}`
                  : sessionInfo.isOpen
                  ? marketDataProvider || 'Real-Time Streaming'
                  : `Market Session Closed · ${sessionInfo.sessionText}`
              }
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  sessionInfo.isHoliday
                    ? 'bg-rose-500'
                    : sessionInfo.isOpen
                    ? 'bg-emerald-500'
                    : 'bg-amber-500'
                }`}
              />
              <span className="hidden sm:inline">
                {sessionInfo.isHoliday
                  ? `HOLIDAY (${sessionInfo.holidayName?.toUpperCase()})`
                  : sessionInfo.isOpen
                  ? 'LIVE'
                  : 'CLOSED'}
              </span>
              <span className="font-semibold">{isBrokerConnected ? 'Broker' : 'Exchange'}</span>
            </div>
          ) : !isInspectionMode ? (
            <button
              type="button"
              onClick={() => setIsBrokerDrawerOpen(true)}
              className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 transition-all cursor-pointer text-[10px] font-medium"
              title="Historical market archive loaded. Click to connect broker for live ticks."
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              <span className="hidden sm:inline">Archive</span>
              <span className="font-medium underline ml-0.5">Go Live</span>
            </button>
          ) : null}

          {/* Mobile Fullscreen Button */}
          <button
            type="button"
            onClick={toggleFullScreen}
            className="md:hidden p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
            title={isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <div className="flex items-center gap-1.5">
            <span className={`w-1.5 h-1.5 rounded-full ${isLiveActive ? 'bg-emerald-500' : 'bg-amber-500'}`} />
            <span className="font-semibold text-slate-800 dark:text-slate-200 hidden sm:inline">
              {activeSymbol.replace('NSE:', '').replace('MCX:', '').replace('BINANCE:', '')}
            </span>
            <span className="text-slate-700 dark:text-slate-200 font-bold tabular-nums">
              {currentPrice !== null
                ? (isUsdAsset ? '$' : '₹') + currentPrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                : '—'}
            </span>
            {currentPrice !== null && (
              <span className={`text-[10px] font-semibold tabular-nums hidden sm:inline ${priceChangePct >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                {priceChangePct >= 0 ? '+' : ''}{priceChange.toFixed(2)} ({priceChangePct >= 0 ? '+' : ''}{priceChangePct.toFixed(2)}%)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ── Seamless Broker Connection Prompt Banner for Specific Stocks / Indices ── */}
      {!isFreeBenchmark && !isBrokerConnected && (
        <div className="flex items-center justify-between gap-3 px-3.5 py-1.5 bg-amber-500/10 border-b border-amber-500/20 text-xs font-sans shrink-0 z-20">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0" />
            <span className="text-[var(--qp-text)] truncate text-[11px] font-medium">
              To stream real-time charts and execute orders for <strong>{activeSymbol}</strong>, connect your broker account.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsBrokerModalOpen(true)}
            className="px-2.5 py-0.5 rounded-md bg-amber-500 hover:bg-amber-400 text-black text-[11px] font-bold shrink-0 transition cursor-pointer"
          >
            Connect Broker →
          </button>
        </div>
      )}

      {/* ── Visual Strategy Inspector Bar (TradingView Pine Script™ Strategy Tester HUD) ── */}
      {isInspectionMode && inspectedStrategy && (
        <div className="bg-slate-50 dark:bg-[#070709] border-y border-slate-200 dark:border-white/10 px-3 py-1.5 text-slate-800 dark:text-slate-100 shadow-xs flex flex-wrap items-center justify-between gap-2.5 z-20 transition-colors">
          {/* Left: Strategy Identity & Pine Badges */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-medium text-[var(--qp-text-dim)] shrink-0">
              <span>PINE v5</span>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm font-sans truncate">
                {inspectedStrategy.strategy_name || 'TradingView Pine Strategy'}
              </span>
              <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 hidden lg:inline">
                ({inspectedTrades.length} trades)
              </span>
            </div>

            {/* Performance KPIs Pill Summary (TradingView Style) */}
            {inspectedMetrics && (
              <div className="hidden xl:flex items-center gap-3 pl-3 border-l border-slate-200 dark:border-white/10 font-sans text-[11px]">
                <div className="flex items-center gap-1">
                  <span className="text-slate-500 dark:text-slate-400">Net Return:</span>
                  <span className={`font-bold ${(inspectedMetrics.total_return_pct ?? 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    {(inspectedMetrics.total_return_pct ?? 0) >= 0 ? '+' : ''}
                    {(inspectedMetrics.total_return_pct ?? 0).toFixed(1)}%
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-slate-500 dark:text-slate-400">Win Rate:</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    {(inspectedMetrics.win_rate_pct ?? 0).toFixed(1)}%
                  </span>
                </div>
                {inspectedMetrics.profit_factor !== undefined && (
                  <div className="flex items-center gap-1">
                    <span className="text-slate-500 dark:text-slate-400">Profit Factor:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      {inspectedMetrics.profit_factor.toFixed(2)}
                    </span>
                  </div>
                )}
                {inspectedMetrics.max_drawdown_pct !== undefined && (
                  <div className="flex items-center gap-1">
                    <span className="text-slate-500 dark:text-slate-400">Max DD:</span>
                    <span className="font-bold text-rose-600 dark:text-rose-400">
                      -{Math.abs(inspectedMetrics.max_drawdown_pct).toFixed(1)}%
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Center: Active Selected Trade Spotlight Card (TradingView Trade Trace) */}
          <div className="flex items-center gap-2 bg-white dark:bg-[#111114] border border-slate-200 dark:border-white/10 rounded-lg px-2.5 py-1 text-xs font-sans shadow-xs">
            <button
              onClick={handlePrevTrade}
              disabled={currentTradeIndex <= 0}
              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer transition-colors"
              title="Previous Trade (Keyboard: [ or Alt+Left)"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <span className="text-amber-500 dark:text-amber-400 font-bold text-[11px] whitespace-nowrap">
              Trade #{inspectedTrades.length > 0 ? `${currentTradeIndex + 1}/${inspectedTrades.length}` : '0/0'}
            </span>

            {currentTrade && (
              <div className="flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-slate-700">
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                    currentTrade.type === 'BUY'
                      ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40'
                      : 'bg-rose-100 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-500/40'
                  }`}
                >
                  {currentTrade.type === 'BUY' ? '▲ LONG' : '▼ SHORT'}
                </span>

                <div className="hidden sm:flex items-center gap-1.5 text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">Entry:</span>
                  <span className="font-bold text-slate-900 dark:text-white font-sans">
                    {isUsdAsset ? '$' : '₹'}
                    {currentTrade.entryPrice.toLocaleString('en-IN')}
                  </span>
                  <ArrowRight className="w-3 h-3 text-slate-400" />
                  <span className="text-slate-500 dark:text-slate-400">Exit:</span>
                  <span className="font-bold text-slate-900 dark:text-white font-sans">
                    {currentTrade.exitPrice
                      ? `${isUsdAsset ? '$' : '₹'}${currentTrade.exitPrice.toLocaleString('en-IN')}`
                      : 'Open'}
                  </span>
                </div>

                <div
                  className={`font-bold text-[11px] font-sans ${
                    currentTrade.pnl >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {currentTrade.pnl >= 0 ? '+' : ''}
                  {isUsdAsset ? '$' : '₹'}
                  {Math.round(currentTrade.pnl).toLocaleString('en-IN')}
                  <span className="text-[10px] ml-1 opacity-80 font-normal">
                    ({currentTrade.pnlPct >= 0 ? '+' : ''}
                    {currentTrade.pnlPct.toFixed(2)}%)
                  </span>
                </div>

                {currentTrade.holdingBars > 0 && (
                  <span className="text-slate-400 text-[10px] hidden md:inline">
                    · {currentTrade.holdingBars} bars
                  </span>
                )}
              </div>
            )}

            <button
              onClick={handleNextTrade}
              disabled={currentTradeIndex >= inspectedTrades.length - 1}
              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer transition-colors"
              title="Next Trade (Keyboard: ] or Alt+Right)"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Right: Marker Style Switcher & Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Display Mode Toggle */}
            <div className="flex items-center bg-slate-200/80 dark:bg-slate-800/80 border border-slate-300/80 dark:border-slate-700/80 rounded-lg p-0.5 text-[10px] font-sans">
              <button
                type="button"
                onClick={() => setTradeMarkerStyle('pine')}
                className={`px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                  tradeMarkerStyle === 'pine'
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium border border-transparent'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="TradingView Pine Script Clean Style (Clean arrows & dots, execution trace line, zero text clutter)"
              >
                TV Pine
              </button>
              <button
                type="button"
                onClick={() => setTradeMarkerStyle('arrows')}
                className={`px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                  tradeMarkerStyle === 'arrows'
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium border border-transparent'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Arrows Only (No text tags)"
              >
                Arrows
              </button>
              <button
                type="button"
                onClick={() => setTradeMarkerStyle('detailed')}
                className={`px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                  tradeMarkerStyle === 'detailed'
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium border border-transparent'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Detailed (Full price and P&L tags on each fill)"
              >
                Detailed
              </button>
            </div>

            {/* Pine Code Button */}
            <button
              type="button"
              onClick={() => setShowPineScriptDrawer(true)}
              className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white text-[11px] font-sans transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
              title="View Pine Script Code"
            >
              <Code2 className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
              <span className="hidden sm:inline">Pine Script</span>
            </button>

            {/* Back to Studio */}
            <Link
              href="/builder"
              className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 transition-colors flex items-center gap-1.5 shadow-2xs"
              title="Return to Furnace Strategy Studio"
            >
              <ArrowLeft className="w-3 h-3" />
              <span className="hidden sm:inline">Studio</span>
            </Link>

            {/* Exit Inspection Mode */}
            <button
              onClick={handleExitInspection}
              className="p-1 rounded-lg bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-200/60 dark:border-transparent transition-colors cursor-pointer"
              title="Exit Strategy Inspection"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ── MIDDLE WORKSPACE: LEFT 14-TOOL DRAWING COLUMN + CANDLESTICK CANVAS ── */}
      <div className="relative w-full flex-1 min-h-0 flex flex-row bg-white dark:bg-[#070709] border-y border-slate-200 dark:border-white/10 overflow-hidden">
        {/* 1. Left Vertical Drawing Tools Column */}
        {isLeftDrawingBarOpen ? (
          <div className="w-12 sm:w-13 shrink-0 flex flex-col items-center justify-between py-2 border-r border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#070709]/95 z-20 select-none overflow-y-auto no-scrollbar shadow-xs">
            {/* Tool Buttons */}
            <div className="flex flex-col items-center gap-1 w-full justify-start px-1">
              {/* 1. Crosshair */}
              <button
                type="button"
                onClick={() => setActiveDrawingTool('cursor')}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                  activeDrawingTool === 'cursor'
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
                title="Crosshair / Select (Esc)"
              >
                <Crosshair className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </button>

              {/* 2. Trendline */}
              <button
                type="button"
                onClick={() => setActiveDrawingTool('trendline')}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                  activeDrawingTool === 'trendline'
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
                title="Trendline"
              >
                <TrendingUp className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </button>

              {/* 3. Fib Retracement */}
              <button
                type="button"
                onClick={() => setActiveDrawingTool('fib')}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                  activeDrawingTool === 'fib'
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
                title="Fib Retracement & Pitchfork"
              >
                <Scale className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </button>

              {/* 4. Geometric Patterns / Box */}
              <button
                type="button"
                onClick={() => setActiveDrawingTool('geometric')}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                  activeDrawingTool === 'geometric'
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
                title="Geometric Patterns / Zone Box"
              >
                <Triangle className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </button>

              {/* 5. Long / Short Position */}
              <button
                type="button"
                onClick={() => setActiveDrawingTool('position')}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                  activeDrawingTool === 'position'
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
                title="Long/Short Target Projection"
              >
                <Target className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </button>

              {/* 6. Brush */}
              <button
                type="button"
                onClick={() => setActiveDrawingTool('brush')}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                  activeDrawingTool === 'brush'
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
                title="Brush Freehand"
              >
                <Paintbrush className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </button>

              {/* 7. Text */}
              <button
                type="button"
                onClick={() => setActiveDrawingTool('text')}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                  activeDrawingTool === 'text'
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
                title="Text Annotation"
              >
                <Type className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </button>

              {/* 8. Icons / Emojis */}
              <button
                type="button"
                onClick={() => setActiveDrawingTool('icons')}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                  activeDrawingTool === 'icons'
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
                title="Icons & Emojis"
              >
                <Smile className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </button>

              {/* 9. Measurement Ruler */}
              <button
                type="button"
                onClick={() => setActiveDrawingTool('measure')}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                  activeDrawingTool === 'measure'
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
                title="Measurement Ruler"
              >
                <Ruler className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </button>

              {/* 10. Zoom In */}
              <button
                type="button"
                onClick={() => setActiveDrawingTool('zoom')}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                  activeDrawingTool === 'zoom'
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
                title="Zoom Mode"
              >
                <ZoomIn className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </button>

              {/* Separator */}
              <div className="w-6 h-px bg-slate-200 dark:bg-slate-800 my-0.5" />

              {/* 11. Magnet Mode */}
              <button
                type="button"
                onClick={() => setIsMagnetMode((prev) => !prev)}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                  isMagnetMode
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
                title={isMagnetMode ? 'Magnet Mode Active (Snaps to OHLC)' : 'Magnet Mode Disabled'}
              >
                <Magnet className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </button>

              {/* 12. Horizontal Support / Resistance Level */}
              <button
                type="button"
                onClick={() => setActiveDrawingTool('horizontal')}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                  activeDrawingTool === 'horizontal'
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
                title="Horizontal Support/Resistance Line"
              >
                <Minus className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </button>

              {/* 13. Drawing Lock */}
              <button
                type="button"
                onClick={() => setIsDrawingLocked((prev) => !prev)}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                  isDrawingLocked
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
                title={isDrawingLocked ? 'Drawings Locked' : 'Drawings Unlocked'}
              >
                <Lock className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </button>

              {/* 14. Hide / Show Drawings */}
              <button
                type="button"
                onClick={() => setAreDrawingsHidden((prev) => !prev)}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                  areDrawingsHidden
                    ? 'bg-amber-500 text-white ring-1 ring-amber-500/30'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
                title={areDrawingsHidden ? 'Show Drawings' : 'Hide Drawings'}
              >
                {areDrawingsHidden ? (
                  <EyeOff className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                ) : (
                  <Eye className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                )}
              </button>

              {/* Separator */}
              <div className="w-6 h-px bg-slate-200 dark:bg-slate-800 my-0.5" />

              {/* 15. Undo Last Drawing */}
              <button
                type="button"
                onClick={() => setDrawings((prev) => prev.slice(0, -1))}
                disabled={drawings.length === 0}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-all ${
                  drawings.length > 0
                    ? 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70 cursor-pointer'
                    : 'text-slate-300 dark:text-slate-700 cursor-not-allowed opacity-50'
                }`}
                title={drawings.length > 0 ? 'Undo Last Drawing' : 'No drawings to undo'}
              >
                <Undo2 className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </button>

              {/* 16. Clear All Drawings (Trash2) */}
              <button
                type="button"
                onClick={() => {
                  setDrawings([]);
                  setActiveDrawingTool('cursor');
                }}
                disabled={drawings.length === 0}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-all relative ${
                  drawings.length > 0
                    ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer'
                    : 'text-slate-300 dark:text-slate-700 cursor-not-allowed opacity-50'
                }`}
                title={drawings.length > 0 ? `Delete All Drawings (${drawings.length})` : 'No drawings to delete'}
              >
                <Trash2 className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                {drawings.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center shadow-xs">
                    {drawings.length}
                  </span>
                )}
              </button>
            </div>

            {/* Bottom Collapse Button (<) */}
            <div className="pt-1 pb-0.5 flex flex-col items-center">
              <button
                type="button"
                onClick={() => setIsLeftDrawingBarOpen(false)}
                className="w-6 h-6 rounded-full bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] flex items-center justify-center transition-colors cursor-pointer"
                title="Collapse Drawing Bar"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          /* Expand Tab Button (>) when collapsed */
          <button
            type="button"
            onClick={() => setIsLeftDrawingBarOpen(true)}
            className="absolute left-0 top-1/2 -translate-y-1/2 z-30 w-5 h-10 rounded-r-lg bg-[var(--qp-surface)] border-r border-y border-[var(--qp-border)] text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] flex items-center justify-center hover:w-6 transition-all cursor-pointer shadow-md"
            title="Expand Drawing Bar"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}

        {/* 2. Candlestick Canvas & Overlays */}
        <div className="flex-1 relative h-full overflow-hidden">
          {/* Top-Left In-Chart OHLC Overlay Header */}
          <div className="absolute top-2 left-3 z-10 flex flex-col gap-0.5 pointer-events-auto select-none">
            {/* Symbol & Live Quote Row */}
            <div className="flex items-center gap-1.5 flex-wrap text-xs font-sans font-bold text-slate-800 dark:text-slate-100 drop-shadow-xs">
              <span>{activeSymbol.replace(/^US:|^NSE:|^MCX:|^BINANCE:/i, '')}</span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">
                · {isUsdAsset || activeSymbol.startsWith('US:') ? 'NYSE/NASDAQ' : 'NSE'}
              </span>
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  sessionInfo.isHoliday
                    ? 'bg-rose-500'
                    : sessionInfo.isOpen
                    ? 'bg-emerald-500'
                    : 'bg-amber-500'
                }`}
                title={
                  sessionInfo.isHoliday
                    ? `Exchange Holiday: ${sessionInfo.holidayName} · ${sessionInfo.exchange}`
                    : sessionInfo.isOpen
                    ? 'Market Active · Real-time Tick Feed'
                    : `Market Closed · Official Exchange Closing Level`
                }
              />
              {sessionInfo.isHoliday ? (
                <span className="px-1.5 py-0.5 rounded text-[9px] font-sans font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25">
                  Holiday ({sessionInfo.holidayName})
                </span>
              ) : !sessionInfo.isOpen ? (
                <span className="px-1.5 py-0.5 rounded text-[9px] font-sans font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                  Closed ({sessionInfo.sessionText})
                </span>
              ) : (
                <span className="px-1.5 py-0.5 rounded text-[9px] font-sans font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                  Live
                </span>
              )}
              <span className="tabular-nums font-sans">
                {currentPrice !== null
                  ? (isUsdAsset ? '$' : '₹') +
                    currentPrice.toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })
                  : '—'}
              </span>
              {currentPrice !== null && (
                <span className={`text-[11px] font-semibold tabular-nums ${priceChangePct >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                  {priceChangePct >= 0 ? '+' : ''}
                  {priceChange.toFixed(2)} ({priceChangePct >= 0 ? '+' : ''}
                  {priceChangePct.toFixed(2)}%)
                </span>
              )}
            </div>

            {/* In-Chart Real-Time Dynamic OHLC Row (TradingView Standard) */}
            {(() => {
              const activeBar = hoverCandle || liveCandle || (candles.length > 0 ? candles[candles.length - 1] : null);
              if (!activeBar) return null;
              const barDiff = activeBar.close - activeBar.open;
              const barDiffPct = activeBar.open > 0 ? (barDiff / activeBar.open) * 100 : 0;
              const isUp = barDiff >= 0;
              const curSym = isUsdAsset ? '$' : '₹';
              const fmt = (v: number) => v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

              return (
                <div className="flex items-center gap-2 text-[11px] font-sans flex-wrap">
                  <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <span>O <span className="font-semibold text-slate-700 dark:text-slate-200">{curSym}{fmt(activeBar.open)}</span></span>
                    <span>H <span className="font-semibold text-slate-700 dark:text-slate-200">{curSym}{fmt(activeBar.high)}</span></span>
                    <span>L <span className="font-semibold text-slate-700 dark:text-slate-200">{curSym}{fmt(activeBar.low)}</span></span>
                    <span>C <span className={`font-semibold ${isUp ? 'text-emerald-500' : 'text-rose-500'}`}>{curSym}{fmt(activeBar.close)}</span></span>
                    <span className={`font-semibold ${isUp ? 'text-emerald-500' : 'text-rose-500'}`}>
                      {isUp ? '+' : ''}{barDiff.toFixed(2)} ({isUp ? '+' : ''}{barDiffPct.toFixed(2)}%)
                    </span>
                    {hoverCandle && (
                      <span className="text-[9px] px-1 py-0.2 rounded bg-white/10 text-zinc-300 border border-white/15 font-sans">
                        Hover
                      </span>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Volume Row with Toggle Chevron */}
            <div className="flex items-center gap-1 text-[11px] font-sans text-slate-500 dark:text-slate-400">
              <span>Vol:</span>
              <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                {candles.length > 0 && candles[candles.length - 1]?.volume !== undefined
                  ? candles[candles.length - 1].volume.toLocaleString()
                  : '—'}
              </span>
              <button
                type="button"
                onClick={toggleVolumeVisibility}
                className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                title={isVolumeVisible ? 'Hide Volume' : 'Show Volume'}
              >
                {isVolumeVisible ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            </div>
          </div>

          {/* Active Indicators Legend */}
          {activeIndicators.length > 0 && (
            <div className="absolute top-12 left-3 z-10 flex flex-col gap-1 pointer-events-auto bg-white/90 dark:bg-[#111114]/95 px-2 py-1 rounded-md border border-slate-200 dark:border-white/10 text-[10px] font-sans shadow-xs">
              {activeIndicators.map((ind) => {
                const val = latestIndicatorValues[ind.id];
                return (
                  <div key={ind.id} className="flex items-center gap-1.5 group">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: ind.color }} />
                    <span className={`font-semibold ${ind.isVisible ? 'text-slate-700 dark:text-slate-200' : 'text-slate-400 line-through'}`}>
                      {ind.shortLabel}
                    </span>
                    {val !== null && val !== undefined && ind.isVisible && (
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        {val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleToggleVisibility(ind.id)}
                      className="opacity-0 group-hover:opacity-100 p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400"
                    >
                      {ind.isVisible ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveIndicator(ind.id)}
                      className="opacity-0 group-hover:opacity-100 p-0.5 hover:bg-rose-500/10 rounded text-rose-500"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* TradingView Lightweight Charts canvas */}

          {/* ── TradingView Pine Script Strategy Tester Floating Trade HUD ── */}
          {isInspectionMode && currentTrade && (
            <div className="absolute bottom-4 right-4 z-20 bg-slate-900/90 dark:bg-[#111114]/95 border border-slate-700/80 dark:border-white/10 rounded-xl p-3 shadow-2xl max-w-[280px] sm:max-w-xs text-xs font-sans text-slate-200 select-none animate-in fade-in slide-in-from-bottom-2 duration-300">
              <div className="flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-slate-700/60">
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--qp-text-dim)]" />
                  <span className="font-bold text-white text-[11px]">
                    Trade #{currentTradeIndex + 1} of {inspectedTrades.length}
                  </span>
                </div>
                <span
                  className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${
                    currentTrade.type === 'BUY'
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                      : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                  }`}
                >
                  {currentTrade.type === 'BUY' ? '▲ LONG' : '▼ SHORT'}
                </span>
              </div>

              <div className="space-y-1.5 text-[11px] mb-2.5">
                <div className="flex justify-between items-center text-slate-400">
                  <span>Entry Price:</span>
                  <span className="font-bold text-white font-sans">
                    {isUsdAsset ? '$' : '₹'}{currentTrade.entryPrice.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between items-center text-slate-400">
                  <span>Exit Price:</span>
                  <span className="font-bold text-white font-sans">
                    {currentTrade.exitPrice
                      ? `${isUsdAsset ? '$' : '₹'}${currentTrade.exitPrice.toLocaleString('en-IN')}`
                      : '—'}
                  </span>
                </div>
                <div className="flex justify-between items-center text-slate-400">
                  <span>Net P&amp;L:</span>
                  <span
                    className={`font-bold font-sans ${
                      currentTrade.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {currentTrade.pnl >= 0 ? '+' : ''}{isUsdAsset ? '$' : '₹'}
                    {Math.round(currentTrade.pnl).toLocaleString('en-IN')}{' '}
                    <span className="text-[10px]">
                      ({currentTrade.pnlPct >= 0 ? '+' : ''}{currentTrade.pnlPct.toFixed(2)}%)
                    </span>
                  </span>
                </div>
                {currentTrade.holdingBars > 0 && (
                  <div className="flex justify-between items-center text-slate-400">
                    <span>Holding:</span>
                    <span className="text-slate-300 font-sans">{currentTrade.holdingBars} bars</span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 pt-1.5 border-t border-slate-700/60">
                <button
                  type="button"
                  onClick={handlePrevTrade}
                  disabled={currentTradeIndex <= 0}
                  className="flex-1 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 disabled:opacity-30 disabled:hover:bg-slate-800 text-[10px] font-bold transition-colors cursor-pointer"
                  title="Previous Trade (Shortcut: [ )"
                >
                  ◀ Prev
                </button>
                <button
                  type="button"
                  onClick={() => handleJumpToTrade(currentTradeIndex)}
                  className="px-2.5 py-1 rounded border border-[var(--qp-border)] text-[var(--qp-text)] text-[10px] font-medium transition-colors cursor-pointer"
                  title="Center Chart on this Trade"
                >
                  Focus
                </button>
                <button
                  type="button"
                  onClick={handleNextTrade}
                  disabled={currentTradeIndex >= inspectedTrades.length - 1}
                  className="flex-1 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 disabled:opacity-30 disabled:hover:bg-slate-800 text-[10px] font-bold transition-colors cursor-pointer"
                  title="Next Trade (Shortcut: ] )"
                >
                  Next ▶
                </button>
              </div>
            </div>
          )}

          {/* ── BUTTERY SMOOTH SLIDE-IN "CONNECT BROKER" DRAWER ── */}
          {!isLiveActive && !isInspectionMode && (
            <div
              className={`absolute top-2 right-2 bottom-2 z-30 w-[92vw] sm:w-[410px] transition-all duration-700 cubic-bezier(0.16, 1, 0.3, 1) pointer-events-none flex flex-col ${
                isBrokerDrawerOpen
                  ? 'translate-x-0 opacity-100 pointer-events-auto'
                  : 'translate-x-[calc(100%+24px)] opacity-0 pointer-events-none'
              }`}
            >
              <div className="h-full flex flex-col justify-between rounded-2xl bg-white/95 dark:bg-[#111114] border border-slate-200/90 dark:border-white/10 shadow-2xl p-5 sm:p-6 text-left relative overflow-hidden group select-none">
                <div>
                  {/* Top Row: Mode Badge + Close/Dismiss button */}
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <div className="inline-flex items-center gap-1.5 text-[10px] font-medium text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                      Historical feed
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsBrokerDrawerOpen(false)}
                      className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      title="Collapse Drawer (Keep exploring chart)"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Icon & Title */}
                  <div className="flex items-center gap-3 mb-2.5">
                    <div className="w-10 h-10 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-center text-[var(--qp-text-muted)] shrink-0">
                      <CrucibleIcon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white leading-tight font-sans">
                        Stream Live Ticks &amp; Trade
                      </h3>
                      <p className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
                        {activeSymbol} · Interactive Market Archive
                      </p>
                    </div>
                  </div>

                  {/* Explanatory description */}
                  <p className="text-xs text-slate-600 dark:text-slate-400 mb-4 leading-relaxed">
                    You can freely zoom, pan, draw, and run indicators on this authentic historical dataset. To unlock <strong>zero-latency real-time tick streaming</strong> and <strong>automated strategy execution</strong>, connect your broker API.
                  </p>

                  {/* Institutional Feature Highlights */}
                  <div className="space-y-2 mb-4 text-xs font-sans">
                    <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                      <span className="w-4 h-4 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                        <Check className="w-2.5 h-2.5" />
                      </span>
                      <span>Direct real-time WebSocket tick stream</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                      <span className="w-4 h-4 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                        <Check className="w-2.5 h-2.5" />
                      </span>
                      <span>One-click automated algo execution</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                      <span className="w-4 h-4 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                        <Check className="w-2.5 h-2.5" />
                      </span>
                      <span>Multi-leg F&amp;O options Greeks &amp; depth</span>
                    </div>
                  </div>
                </div>

                {/* Bottom Action Area */}
                <div>
                  <div className="flex flex-col gap-2 mb-3">
                    <button
                      type="button"
                      onClick={() => setIsBrokerModalOpen(true)}
                      className="w-full px-4 py-2.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5 text-white" />
                      <span>Connect Broker API</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveSymbol(ENABLE_LEGACY_MARKETS ? 'BINANCE:BTCUSDT' : 'US:SPY');
                        setIsBrokerDrawerOpen(false);
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium text-xs border border-slate-200 dark:border-slate-700/80 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Radio className="w-3.5 h-3.5 text-emerald-500" />
                      <span>{ENABLE_LEGACY_MARKETS ? 'View 24/7 Crypto Live Feed' : 'View US Markets Live Feed (SPY)'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsBrokerDrawerOpen(false)}
                      className="w-full text-center py-1 text-[11px] font-sans text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors cursor-pointer"
                    >
                      ← Keep Exploring Historical Chart
                    </button>
                  </div>

                  {/* Supported Brokers */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 text-center">
                    <div className="flex flex-wrap items-center justify-center gap-1 text-[10px] text-slate-600 dark:text-slate-400">
                      {['Alpaca', 'Zerodha', 'Dhan'].map((name) => (
                        <span
                          key={name}
                          className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-slate-700 dark:text-slate-300"
                        >
                          {name}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── FLOATING PILL ON RIGHT TO RE-OPEN BROKER DRAWER ── */}
          {!isLiveActive && !isInspectionMode && !isBrokerDrawerOpen && (
            <button
              type="button"
              onClick={() => setIsBrokerDrawerOpen(true)}
              className="absolute right-14 top-14 z-20 hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-medium transition-colors cursor-pointer"
              title="Click to connect broker for 0ms live tick streaming"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              <span className="text-[11px]">Connect Broker for Live Feed</span>
              <ChevronLeft className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
            </button>
          )}

          {/* Floating Drawing Manager Pill on Canvas (Clear All & Undo) */}
          {drawings.length > 0 && !areDrawingsHidden && (
            <div className="absolute top-2.5 right-14 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/95 dark:bg-[#111114]/95 border border-slate-200 dark:border-white/10 shadow-md text-xs select-none animate-in fade-in zoom-in-95">
              <div className="flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300">
                <Scale className="w-3.5 h-3.5 text-zinc-800 dark:text-zinc-200" />
                <span>{drawings.length} {drawings.length === 1 ? 'Drawing' : 'Drawings'}</span>
              </div>
              <div className="w-px h-3.5 bg-slate-200 dark:bg-slate-700 mx-0.5" />
              <button
                type="button"
                onClick={() => setDrawings((prev) => prev.slice(0, -1))}
                className="px-1.5 py-0.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors flex items-center gap-1 cursor-pointer text-[11px]"
                title="Undo last drawing"
              >
                <Undo2 className="w-3 h-3" />
                <span className="hidden sm:inline">Undo</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawings([]);
                  setActiveDrawingTool('cursor');
                }}
                className="px-1.5 py-0.5 rounded-md hover:bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 transition-colors flex items-center gap-1 cursor-pointer text-[11px] font-medium"
                title="Clear all drawings"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear All</span>
              </button>
            </div>
          )}

          {/* Floating Bottom-Right Reset Zoom Button (↺) */}
          <button
            type="button"
            onClick={handleResetZoom}
            className="absolute bottom-4 right-14 z-20 w-7 h-7 rounded-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:text-zinc-950 dark:hover:text-white shadow-md hover:scale-105 active:scale-95 transition-all cursor-pointer"
            title="Reset Zoom / Recent View"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>


          {/* Lightweight Charts DOM node */}
          <div ref={chartContainerRef} className="w-full h-full relative overscroll-none touch-none" />

          {/* Locked / Empty State when Broker Connection Needed (never flash during initial load) */}
          {chartReady && !isLoadingBrokers && candles.length === 0 && !loadingCandles && (brokerError || !isFreeBenchmarkSymbol(activeSymbol)) && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-6 bg-white/95 dark:bg-[#070709]/95 backdrop-blur-xs text-center select-none">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 mb-3">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-[var(--qp-text)] font-sans">
                Connect Broker to Access {activeSymbol}
              </h3>
              <p className="text-xs text-[var(--qp-text-muted)] max-w-md mt-1.5 leading-relaxed font-sans">
                Real-time candlestick charts, order flow, and 1-click execution for this particular stock/index are routed through authorized broker gateways (Zerodha &amp; Dhan for India · Alpaca for US).
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 mt-4">
                <button
                  type="button"
                  onClick={() => setIsBrokerModalOpen(true)}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold transition shadow-sm cursor-pointer"
                >
                  Connect Broker to Stream Live →
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const defaultSym = marketRegime === 'US' ? 'US:SPY' : 'NSE:NIFTY';
                    setActiveSymbol(defaultSym);
                    setSearchQuery(defaultSym);
                    fetchCandles(defaultSym, selectedTimeframe, selectedDays);
                  }}
                  className="px-3 py-2 rounded-xl border border-[var(--qp-border)] hover:bg-[var(--qp-surface)] text-xs text-[var(--qp-text-muted)] transition cursor-pointer font-medium"
                >
                  Switch to Free Benchmark ({marketRegime === 'US' ? 'SPY' : 'NIFTY 50'})
                </button>
              </div>
            </div>
          )}

          {/* HTML5 Transparent Drawing Canvas Overlay */}
          <ChartDrawingCanvas
            chart={chartRef.current}
            candleSeries={candleSeriesRef.current}
            activeTool={isDrawingLocked ? 'cursor' : activeDrawingTool}
            onToolChange={setActiveDrawingTool}
            drawings={areDrawingsHidden ? [] : drawings}
            onDrawingsChange={setDrawings}
            isUsdAsset={isUsdAsset}
            isDrawingLocked={isDrawingLocked}
          />
        </div>
      </div>

      {/* ── ROW 3: BOTTOM HORIZONTAL FOOTER (TIME SCALE STATUS BAR) ── */}
      <div className="relative flex items-center justify-between px-3 py-1.5 bg-slate-50 dark:bg-[#070709] border-b border-slate-200 dark:border-white/10 text-[11px] font-sans text-slate-600 dark:text-slate-400 select-none shrink-0">
        {/* Left: Date Range Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setIsDateRangeMenuOpen((prev) => !prev)}
            className="flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
          >
            <Calendar className="w-3 h-3 text-[var(--qp-text-muted)]" />
            <span className="font-semibold">{activeRangePreset || 'Date Range'}</span>
            <ChevronDown className="w-3 h-3" />
          </button>

          {/* Date Range Presets Dropdown Menu */}
          {isDateRangeMenuOpen && (
            <div className="absolute bottom-full left-0 mb-1 z-30 flex items-center gap-1 p-1 bg-white dark:bg-[#111114] border border-slate-200 dark:border-white/10 rounded-xl shadow-xl animate-in fade-in zoom-in-95">
              {RANGE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setActiveRangePreset(preset.label);
                    setSelectedTimeframe(preset.timeframe);
                    setSelectedDays(preset.days);
                    setIsDateRangeMenuOpen(false);
                    fetchCandles(activeSymbol, preset.timeframe, preset.days);
                  }}
                  className={`px-2 py-1 rounded-lg text-[10px] font-sans font-bold transition-colors cursor-pointer ${
                    activeRangePreset === preset.label
                      ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Center: Real-Time Live IST Clock */}
        <div className="flex items-center gap-1.5 text-xs font-sans font-bold text-slate-800 dark:text-slate-200 tabular-nums">
          <Clock className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
          <span>{liveIstTime || '21:21:29 IST'}</span>
        </div>

        {/* Right: Scale Mode Toggles (%, log, auto, ⚙) */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={togglePercentScale}
            className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-bold transition-colors cursor-pointer ${
              scaleMode === 'percent'
                ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
            title="Toggle Percentage Scale"
          >
            %
          </button>

          <button
            type="button"
            onClick={toggleLogScale}
            className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-bold transition-colors cursor-pointer ${
              scaleMode === 'log'
                ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
            title="Toggle Logarithmic Scale"
          >
            log
          </button>

          <button
            type="button"
            onClick={toggleAutoScale}
            className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-bold transition-colors cursor-pointer ${
              isAutoScale
                ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                : 'text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
            title="Toggle Auto Scale"
          >
            auto
          </button>

          <button
            type="button"
            onClick={() => setIsIndicatorsModalOpen(true)}
            className="p-1 rounded text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title="Chart Settings"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>

          {/* Full Screen Toggle Button */}
          <button
            type="button"
            onClick={toggleFullScreen}
            className={`p-1 rounded transition-colors cursor-pointer ${
              isFullscreen
                ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
            title={isFullscreen ? 'Exit Full Screen (Esc)' : 'Full Screen Chart (F)'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* ── Symbol Picker Bottom Sheet ── */}
      {isMobileSymbolSheetOpen && (
        <div className="fixed inset-0 z-50">
          <div
            className="fixed inset-0 bg-black/90 transition-opacity"
            onClick={() => setIsMobileSymbolSheetOpen(false)}
          />
          <div className="fixed inset-x-0 bottom-0 z-50 max-h-[82dvh] rounded-t-3xl bg-[var(--qp-surface)] border-t border-[var(--qp-border)] shadow-2xl flex flex-col animate-in slide-in-from-bottom duration-200">
            {/* Sheet Handle */}
            <div className="flex justify-center pt-3 pb-1">
              <div className="w-10 h-1.5 rounded-full bg-[var(--qp-border)]" />
            </div>

            {/* Header */}
            <div className="px-4 py-2 border-b border-[var(--qp-border)] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[var(--qp-text)] font-sans">Select Market Symbol</h3>
                <p className="text-[11px] text-[var(--qp-text-muted)]">Live charts & institutional order routing</p>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileSymbolSheetOpen(false)}
                className="p-1 rounded-lg hover:bg-[var(--qp-bg)] text-[var(--qp-text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search Input */}
            <div className="p-3 border-b border-[var(--qp-border)]">
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--qp-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={mobileSymbolSearch}
                  onChange={(e) => setMobileSymbolSearch(e.target.value)}
                  placeholder="Search symbol (e.g. NIFTY, SPY, RELIANCE)..."
                  className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-xl pl-9 pr-3 py-2 text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-muted)] focus:outline-none focus:border-[var(--qp-border-hover)] font-sans"
                  autoFocus
                />
              </div>

              {/* Category Pills */}
              <div className="flex items-center gap-1.5 mt-2.5 overflow-x-auto no-scrollbar">
                {(['All', 'Indices', 'Stocks', 'Commodities'] as const).map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setMobileSymbolCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-sans font-semibold shrink-0 transition-colors cursor-pointer ${
                      mobileSymbolCategory === cat
                        ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                        : 'bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text-muted)]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Recommendation Prompt for Custom Stocks when no broker is connected */}
            {!isBrokerConnected && (
              <div className="mx-3 my-2 p-3 rounded-lg border border-[var(--qp-border)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
                <div className="flex items-start gap-2 min-w-0">
                  <ShieldCheck className="w-4 h-4 text-[var(--qp-text-muted)] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-medium text-[var(--qp-text)]">
                      {marketRegime === 'US' ? 'US Open Market Access Active (Free)' : 'Open Benchmark Feeds Active (Free)'}
                    </div>
                    <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed mt-0.5">
                      {marketRegime === 'US'
                        ? 'All 10,000+ NYSE, NASDAQ & AMEX equities and ETFs stream live for free. Connect your Alpaca broker account for 1-click execution and automated trading.'
                        : 'Nifty, Bank Nifty, Sensex, Reliance, HDFC Bank, TCS, SPY, QQQ, NVDA, AAPL, MSFT, TSLA, GLD, USO, & TLT stream free for all users. Connect your broker (Zerodha, Dhan, or Alpaca) to stream live sub-second ticks & execute orders for custom equities.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileSymbolSheetOpen(false);
                    setIsBrokerModalOpen(true);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] text-xs font-medium shrink-0 transition cursor-pointer whitespace-nowrap"
                >
                  {marketRegime === 'US' ? 'Connect Alpaca to Trade →' : 'Connect Broker →'}
                </button>
              </div>
            )}

            {/* Symbol List */}
            <div className="flex-1 overflow-y-auto p-2 divide-y divide-[var(--qp-border)]/50">
              {/* 🌟 Direct Searched Ticker Quick-Launch Card (Always Top Match) */}
              {mobileSymbolSearch.trim() && (() => {
                const customSym = normalizeSymbol(mobileSymbolSearch.trim(), marketRegime);
                const isUs = customSym.startsWith('US:');
                const isExactInList = filteredMobileSymbols.some(
                  i => i.symbol.toUpperCase() === customSym.toUpperCase()
                );

                if (isExactInList) return null;

                return (
                  <div className={`p-3 my-1.5 rounded-xl border text-left space-y-2 ${
                    isUs 
                      ? 'border-emerald-500/30 bg-emerald-500/5' 
                      : 'border-amber-500/30 bg-amber-500/5'
                  }`}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-sans font-bold text-[var(--qp-text)]">
                            {customSym}
                          </span>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded font-sans font-bold ${
                            isUs ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' : 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
                          }`}>
                            {isUs ? 'US Live Gateway' : 'NSE Equity'}
                          </span>
                          {isUs ? (
                            <span className="text-[9px] text-emerald-500 font-medium font-sans">
                              Free Real-Time Chart
                            </span>
                          ) : !isBrokerConnected ? (
                            <span className="text-[9px] text-amber-500 font-medium font-sans">
                              Connect Broker for Live
                            </span>
                          ) : (
                            <span className="text-[9px] text-emerald-500 font-medium font-sans">
                              Broker Connected
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--qp-text-muted)] mt-1 leading-relaxed">
                          {isUs
                            ? `Stream real-time candlestick charts and technical indicators for ${customSym} across all timeframes (Free).`
                            : `To stream sub-second ticks and execute live orders for ${customSym}, connect your broker account.`}
                        </p>
                      </div>
                    </div>

                    <div className="pt-1 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          userSelectedSymbolRef.current = true;
                          setActiveSymbol(customSym);
                          setSearchQuery(customSym);
                          setIsMobileSymbolSheetOpen(false);
                          fetchCandles(customSym, selectedTimeframe, selectedDays);
                        }}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                          isUs
                            ? 'bg-emerald-500 hover:bg-emerald-400 text-black'
                            : 'bg-amber-500 hover:bg-amber-400 text-black'
                        }`}
                      >
                        Open {customSym} Chart →
                      </button>
                      {!isBrokerConnected && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsMobileSymbolSheetOpen(false);
                            setIsBrokerModalOpen(true);
                          }}
                          className="px-3 py-1.5 rounded-lg border border-[var(--qp-border)] hover:bg-[var(--qp-bg)] text-xs text-[var(--qp-text-muted)] transition cursor-pointer"
                        >
                          {isUs ? 'Connect Alpaca to Trade' : 'Connect Broker'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              {filteredMobileSymbols.map((item) => {
                const isSelected = activeSymbol === item.symbol;
                const isFree = isFreeBenchmarkSymbol(item.symbol);
                return (
                  <button
                    key={item.symbol}
                    onClick={() => {
                      userSelectedSymbolRef.current = true;
                      if (!isFree && !isBrokerConnected) {
                        setBrokerError(`Viewing historical preview for ${item.name}. Connect your broker (Zerodha, Dhan, or Alpaca) to stream live sub-second ticks & execute orders.`);
                      }
                      setActiveSymbol(item.symbol);
                      setSearchQuery(item.symbol);
                      setIsMobileSymbolSheetOpen(false);
                      fetchCandles(item.symbol, selectedTimeframe, selectedDays);
                    }}
                    className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]'
                        : 'hover:bg-[var(--qp-bg)]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-sans font-bold text-[var(--qp-text)]">
                          {item.symbol}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] font-sans">
                          {item.exchange}
                        </span>
                        {isFree ? (
                          <span className="text-[9px] text-[var(--qp-text-dim)] font-medium">
                            Free
                          </span>
                        ) : !isBrokerConnected ? (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 font-medium border border-amber-500/20">
                            Connect Broker
                          </span>
                        ) : (
                          <span className="text-[9px] text-emerald-500 font-medium">
                            Live
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">{item.name}</p>
                      {!isFree && !isBrokerConnected && (
                        <p className="text-[10px] text-amber-600/90 dark:text-amber-400/90 font-sans mt-0.5">
                          Connect broker to stream live charts &amp; execute orders
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-[var(--qp-text-dim)] font-medium">{item.category}</span>
                      {isSelected && <Check className="w-4 h-4 text-[var(--qp-text)] shrink-0" />}
                    </div>
                  </button>
                );
              })}

              {filteredMobileSymbols.length === 0 && !mobileSymbolSearch.trim() && (
                <div className="p-8 text-center text-xs text-[var(--qp-text-muted)] font-sans">
                  No symbols found. Type any stock ticker or index name to search.
                </div>
              )}
            </div>
          </div>
        </div>
      )}



      {/* ── Slide-Out Pine Script v5 Drawer ── */}
      {showPineScriptDrawer && (
        <div className="fixed inset-y-0 right-0 z-50 w-full max-w-xl bg-[#111114] border-l border-[var(--qp-border)] shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
          <div className="p-4 border-b border-[var(--qp-border)] flex items-center justify-between bg-[var(--qp-surface)]">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-[var(--qp-text-muted)]" />
              <h4 className="text-sm font-bold text-[var(--qp-text)] font-sans">
                Pine Script v5 Strategy Source
              </h4>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleCopyPineScript}
                className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] text-xs font-medium transition-colors cursor-pointer"
              >
                {copiedPine ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedPine ? 'Copied!' : 'Copy Code'}</span>
              </button>
              <button
                onClick={() => setShowPineScriptDrawer(false)}
                className="p-1 rounded-lg hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-4 flex-1 overflow-auto font-sans text-xs text-zinc-300 leading-relaxed bg-[#070709] select-text">
            <pre className="whitespace-pre-wrap font-mono">
              {inspectedStrategy?.pinescript_code || currentStrategy?.pinescript_code || DEFAULT_PINESCRIPT}
            </pre>
          </div>

          <div className="p-3 border-t border-[var(--qp-border)] bg-[var(--qp-surface)] text-[11px] font-sans text-[var(--qp-text-muted)] flex items-center justify-between">
            <span>Ready to paste directly into TradingView Pine Editor</span>
            <span className="text-emerald-400">TradingView v5 Strategy</span>
          </div>
        </div>
      )}

      {/* Deploy / Connect Broker Modal */}
      <DeployBrokerModal
        isOpen={isBrokerModalOpen}
        onClose={() => {
          setIsBrokerModalOpen(false);
          refreshBrokers();
        }}
      />

      <UserManualModal
        isOpen={isManualOpen}
        onClose={() => setIsManualOpen(false)}
        initialSection="chart"
      />

      {/* 🌟 fx Technical Indicators Selection Modal */}
      <IndicatorsModal
        isOpen={isIndicatorsModalOpen}
        onClose={() => setIsIndicatorsModalOpen(false)}
        activeIndicators={activeIndicators}
        onToggleIndicator={handleToggleIndicator}
      />
    </div>
  );
}

export default function ChartPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-screen-2xl mx-auto space-y-6 animate-pulse p-4">
          <div className="h-10 bg-[var(--qp-surface)] rounded-2xl border border-[var(--qp-border)]" />
          <div className="h-14 bg-[var(--qp-surface)] rounded-2xl border border-[var(--qp-border)]" />
          <div className="h-[540px] bg-[var(--qp-surface)] rounded-2xl border border-[var(--qp-border)]" />
        </div>
      }
    >
      <ChartContent />
    </Suspense>
  );
}
