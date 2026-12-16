'use client';

import { useEffect, useRef, useState } from 'react';
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  createSeriesMarkers,
  ColorType,
  CrosshairMode,
  type IChartApi,
  type ISeriesApi,
  type SeriesMarker,
  type Time,
  type ISeriesMarkersPluginApi,
} from 'lightweight-charts';
import { CandlestickChart, Clock, Loader2, AlertTriangle, WifiOff } from 'lucide-react';
import { usePaperTrading, type TradeMarker } from '@/context/PaperTradingContext';

/* ═══════════════════════════════════════════ */
/*  Instrument Registry & API Bridge           */
/* ═══════════════════════════════════════════ */

const TIMEFRAMES = ['1m', '5m', '15m', '1H', '4H', '1D'] as const;

interface InstrumentInfo {
  label: string;       // Display name
  apiSymbol: string;   // Symbol for API call
  flag?: string;       // Country flag emoji
}

const INSTRUMENTS: InstrumentInfo[] = [
  { label: 'NIFTY 50',   apiSymbol: 'NSE:NIFTY',       flag: '🇮🇳' },
  { label: 'BANKNIFTY',  apiSymbol: 'NSE:BANKNIFTY',    flag: '🇮🇳' },
  { label: 'SENSEX',     apiSymbol: 'NSE:SENSEX',       flag: '🇮🇳' },
  { label: 'SPY (S&P)',  apiSymbol: 'US:SPY',           flag: '🇺🇸' },
  { label: 'QQQ (Nasdaq)', apiSymbol: 'US:QQQ',         flag: '🇺🇸' },
  { label: 'BTC/USDT',   apiSymbol: 'BINANCE:BTCUSDT',  flag: '₿'  },
];

interface CandleItem {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

// ── fetch candles from real API ──
async function fetchCandles(
  apiSymbol: string,
  timeframe: string,
  signal?: AbortSignal
): Promise<{ candles: CandleItem[]; currentPrice: number; change: number; changePct: number }> {
  const params = new URLSearchParams({ symbol: apiSymbol, timeframe });
  const url = `/api/chart/candles?${params.toString()}`;
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`API error ${res.status}: ${res.statusText}`);
  }
  const json = await res.json();
  return {
    candles: json.candles || [],
    currentPrice: json.currentPrice ?? (json.candles?.length ? json.candles[json.candles.length - 1].close : 0),
    change: json.change ?? 0,
    changePct: json.changePct ?? 0,
  };
}

/* ═══════════════════════════════════════════ */
/*  Chart Component                            */
/* ═══════════════════════════════════════════ */

export default function TradingChartPanel() {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);

  const [selectedInstrumentIdx, setSelectedInstrumentIdx] = useState(0);
  const [selectedTimeframe, setSelectedTimeframe] = useState<string>('5m');

  // Real data state
  const [chartData, setChartData] = useState<CandleItem[]>([]);
  const [currentPrice, setCurrentPrice] = useState<number | null>(null);
  const [priceChange, setPriceChange] = useState(0);
  const [priceChangePct, setPriceChangePct] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const { tradeMarkers } = usePaperTrading();

  const instrument = INSTRUMENTS[selectedInstrumentIdx];

  // ── Fetch real candles when instrument / timeframe changes ──
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function load() {
      setIsLoading(true);
      setFetchError(null);
      try {
        const result = await fetchCandles(instrument.apiSymbol, selectedTimeframe, controller.signal);
        if (cancelled) return;
        setChartData(result.candles);
        setCurrentPrice(result.currentPrice);
        setPriceChange(result.change);
        setPriceChangePct(result.changePct);
        setIsLoading(false);
      } catch (err: any) {
        if (cancelled) return;
        setFetchError(err?.message || 'Failed to load chart data');
        setIsLoading(false);
      }
    }

    load();
    return () => { cancelled = true; controller.abort(); };
  }, [instrument.apiSymbol, selectedTimeframe]);

  // ── Create/destroy chart on instrument change ──
  useEffect(() => {
    if (!chartContainerRef.current) return;

    // Destroy previous chart
    if (chartRef.current) {
      chartRef.current.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      markersPluginRef.current = null;
    }

    const container = chartContainerRef.current;

    // Create chart
    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: '#070709' },
        textColor: '#a1a1aa',
        fontFamily: 'var(--font-geist-sans), Inter, system-ui, sans-serif',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(255, 255, 255, 0.04)' },
        horzLines: { color: 'rgba(255, 255, 255, 0.04)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: 'rgba(255, 255, 255, 0.15)',
          labelBackgroundColor: '#18181c',
        },
        horzLine: {
          color: 'rgba(255, 255, 255, 0.15)',
          labelBackgroundColor: '#18181c',
        },
      },
      rightPriceScale: {
        borderColor: 'rgba(255, 255, 255, 0.08)',
      },
      timeScale: {
        borderColor: 'rgba(255, 255, 255, 0.08)',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    chartRef.current = chart;

    // ── Candlestick Series ──
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10B981',
      downColor: '#F43F5E',
      borderUpColor: '#10B981',
      borderDownColor: '#F43F5E',
      wickUpColor: '#10B981',
      wickDownColor: '#F43F5E',
    });

    candleSeries.setData(
      chartData.map((d) => ({
        time: d.time as Time,
        open: d.open,
        high: d.high,
        low: d.low,
        close: d.close,
      }))
    );
    candleSeriesRef.current = candleSeries;

    // ── Volume Histogram Series ──
    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
    });

    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });

    volumeSeries.setData(
      chartData.map((d) => ({
        time: d.time as Time,
        value: d.volume,
        color: d.close >= d.open
          ? 'rgba(16, 185, 129, 0.25)'
          : 'rgba(244, 63, 94, 0.25)',
      }))
    );
    volumeSeriesRef.current = volumeSeries;

    // ── Series Markers (trade executions) ──
    const markersPlugin = createSeriesMarkers(candleSeries, []);
    markersPluginRef.current = markersPlugin;

    // Fit content
    chart.timeScale().fitContent();

    // ── ResizeObserver ──
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.resize(width, height);
        }
      }
    });

    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      markersPluginRef.current = null;
    };
  }, [chartData]);

  // ── Update markers when tradeMarkers change ──
  useEffect(() => {
    if (!markersPluginRef.current || !chartData.length) return;

    // Map trade markers to chart candle times — snap each marker to the nearest candle time
    const chartTimes = chartData.map((d) => d.time);
    const firstTime = chartTimes[0];
    const lastTime = chartTimes[chartTimes.length - 1];

    const mappedMarkers: SeriesMarker<Time>[] = tradeMarkers
      .filter((m) => m.time >= firstTime && m.time <= lastTime)
      .map((m) => {
        // Snap to nearest candle time
        let closest = chartTimes[0];
        let minDiff = Math.abs(m.time - chartTimes[0]);
        for (const ct of chartTimes) {
          const diff = Math.abs(m.time - ct);
          if (diff < minDiff) {
            minDiff = diff;
            closest = ct;
          }
        }

        return {
          time: closest as Time,
          position: m.position as 'aboveBar' | 'belowBar',
          color: m.color,
          shape: m.shape as 'arrowUp' | 'arrowDown',
          text: m.text,
        };
      })
      .sort((a, b) => (a.time as number) - (b.time as number));

    markersPluginRef.current.setMarkers(mappedMarkers);
  }, [tradeMarkers, chartData]);

  return (
    <div className="glass-card p-4 flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div className="flex items-center gap-3">
          <CandlestickChart className="w-5 h-5 text-[var(--qp-text)]" />
          <div>
            <h2 className="text-base font-bold text-qp-text flex items-center gap-2">
              {instrument.flag && <span className="text-sm">{instrument.flag}</span>}
              {instrument.label}
              {currentPrice != null && (
                <span
                  className={`text-sm font-sans ${
                    priceChange >= 0 ? 'text-qp-emerald' : 'text-qp-rose'
                  }`}
                >
                  {priceChange >= 0 ? '+' : ''}
                  {priceChangePct.toFixed(2)}%
                </span>
              )}
            </h2>
            <p className="text-xl font-sans font-bold text-qp-text">
              {isLoading
                ? '—'
                : fetchError
                  ? 'Unavailable'
                  : `₹${currentPrice?.toLocaleString('en-IN') ?? '—'}`}
            </p>
          </div>
        </div>

        {/* Instrument Selector */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {INSTRUMENTS.map((inst, i) => (
            <button
              key={inst.apiSymbol}
              onClick={() => setSelectedInstrumentIdx(i)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-smooth cursor-pointer ${
                selectedInstrumentIdx === i
                  ? 'bg-qp-card border-[var(--qp-border)] text-[var(--qp-text)]'
                  : 'bg-qp-bg border-qp-border text-qp-text-dim hover:border-qp-border-hover hover:text-qp-text'
              }`}
            >
              {inst.flag && <span className="mr-1">{inst.flag}</span>}
              {inst.label}
            </button>
          ))}
        </div>
      </div>

      {/* Timeframe Selector */}
      <div className="flex items-center gap-1 mb-3">
        <Clock className="w-3.5 h-3.5 text-qp-text-dim mr-1" />
        {TIMEFRAMES.map((tf) => (
          <button
            key={tf}
            onClick={() => setSelectedTimeframe(tf)}
            className={`px-2.5 py-1 rounded text-[11px] font-medium transition-smooth cursor-pointer ${
              selectedTimeframe === tf
                ? 'bg-zinc-800/50 text-[var(--qp-text)] border border-[var(--qp-border)]'
                : 'text-qp-text-dim hover:text-qp-text hover:bg-qp-card/60'
            }`}
          >
            {tf}
          </button>
        ))}
        {/* Live / Loading / Error indicator */}
        <div className="ml-auto flex items-center gap-1.5">
          {isLoading ? (
            <>
              <Loader2 className="w-3 h-3 text-amber-400 animate-spin" />
              <span className="text-[10px] font-sans text-amber-400">Loading…</span>
            </>
          ) : fetchError ? (
            <>
              <WifiOff className="w-3 h-3 text-qp-rose" />
              <span className="text-[10px] font-sans text-qp-rose">Offline</span>
            </>
          ) : (
            <>
              <div className="w-2 h-2 rounded-full bg-qp-emerald animate-pulse-dot" />
              <span className="text-[10px] font-sans text-qp-text-dim">LIVE</span>
            </>
          )}
        </div>
      </div>

      {/* Chart Container */}
      <div
        ref={chartContainerRef}
        className="flex-1 min-h-[250px] rounded-xl overflow-hidden border border-qp-border relative"
      >
        {/* Error overlay */}
        {fetchError && !isLoading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#070709]/90 z-10 gap-2">
            <AlertTriangle className="w-8 h-8 text-qp-rose" />
            <p className="text-xs text-qp-text-dim max-w-[280px] text-center">{fetchError}</p>
            <button
              onClick={() => {
                setFetchError(null);
                setIsLoading(true);
                fetchCandles(instrument.apiSymbol, selectedTimeframe)
                  .then((r) => {
                    setChartData(r.candles);
                    setCurrentPrice(r.currentPrice);
                    setPriceChange(r.change);
                    setPriceChangePct(r.changePct);
                    setIsLoading(false);
                  })
                  .catch((e) => {
                    setFetchError(e?.message || 'Retry failed');
                    setIsLoading(false);
                  });
              }}
              className="mt-2 px-3 py-1.5 rounded-lg bg-qp-card border border-qp-border text-xs text-qp-text hover:bg-qp-surface transition cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
