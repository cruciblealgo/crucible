'use client';

import React, { useRef, useEffect, useState, useCallback } from 'react';
import type { IChartApi, ISeriesApi, Time } from 'lightweight-charts';
import { Trash2, X } from 'lucide-react';

export type DrawingTool =
  | 'cursor'
  | 'trendline'
  | 'horizontal'
  | 'measure'
  | 'fib'
  | 'geometric'
  | 'position'
  | 'brush'
  | 'text'
  | 'icons'
  | 'zoom';

export interface TrendlineDrawing {
  id: string;
  type: 'trendline';
  t1: number; // Unix timestamp in seconds
  p1: number; // Price
  t2: number;
  p2: number;
  color: string;
}

export interface HorizontalLineDrawing {
  id: string;
  type: 'horizontal';
  price: number;
  color: string;
}

export interface MeasurementDrawing {
  id: string;
  type: 'measure';
  t1: number;
  p1: number;
  t2: number;
  p2: number;
  bars: number;
}

export interface FibDrawing {
  id: string;
  type: 'fib';
  t1: number;
  p1: number;
  t2: number;
  p2: number;
  color?: string;
}

export interface GeometricBoxDrawing {
  id: string;
  type: 'geometric';
  t1: number;
  p1: number;
  t2: number;
  p2: number;
  color?: string;
}

export type DrawingItem =
  | TrendlineDrawing
  | HorizontalLineDrawing
  | MeasurementDrawing
  | FibDrawing
  | GeometricBoxDrawing;

interface TransientMeasurement {
  step: 'measuring' | 'frozen';
  t1: number;
  p1: number;
  t2: number;
  p2: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  bars: number;
}

interface ChartDrawingCanvasProps {
  chart: IChartApi | null;
  candleSeries: ISeriesApi<'Candlestick'> | null;
  activeTool: DrawingTool;
  onToolChange: (tool: DrawingTool) => void;
  drawings: DrawingItem[];
  onDrawingsChange: (drawings: DrawingItem[]) => void;
  isUsdAsset?: boolean;
  isDrawingLocked?: boolean;
}

export default function ChartDrawingCanvas({
  chart,
  candleSeries,
  activeTool,
  onToolChange,
  drawings,
  onDrawingsChange,
  isUsdAsset = false,
  isDrawingLocked = false,
}: ChartDrawingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [, setRenderTick] = useState<number>(0);

  // Mutable state refs — used by redraw to avoid re-creating ResizeObserver
  // and chart range subscriptions on every drawing change (performance fix)
  const drawingsRef = useRef(drawings);
  drawingsRef.current = drawings;
  const selectedDrawingIdRef = useRef(selectedDrawingId);
  selectedDrawingIdRef.current = selectedDrawingId;

  const [drawingState, setDrawingState] = useState<{
    step: 'idle' | 'start';
    startPoint?: { x: number; y: number; time: number; price: number };
    currentPoint?: { x: number; y: number; time: number; price: number };
  }>({ step: 'idle' });
  const drawingStateRef = useRef(drawingState);
  drawingStateRef.current = drawingState;
  const activeToolRef = useRef(activeTool);
  activeToolRef.current = activeTool;

  // Transient TradingView-style measurement state
  const [transientMeasure, setTransientMeasure] = useState<TransientMeasurement | null>(null);
  const transientMeasureRef = useRef(transientMeasure);
  transientMeasureRef.current = transientMeasure;
  const isUsdAssetRef = useRef(isUsdAsset);
  isUsdAssetRef.current = isUsdAsset;

  // Clear selection if drawings change or tool switches
  useEffect(() => {
    if (selectedDrawingId && !drawings.some((d) => d.id === selectedDrawingId)) {
      setSelectedDrawingId(null);
    }
  }, [drawings, selectedDrawingId]);

  useEffect(() => {
    if (activeTool !== 'cursor' || isDrawingLocked) {
      setSelectedDrawingId(null);
    }
  }, [activeTool, isDrawingLocked]);

  // Redraw all elements on canvas — reads mutable state from refs to keep
  // callback reference stable (prevents ResizeObserver/subscription rebuilds)
  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !chart || !candleSeries) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const timeScale = chart.timeScale();
    const _drawings = drawingsRef.current;
    const _selectedId = selectedDrawingIdRef.current;
    const _drawingState = drawingStateRef.current;
    const _activeTool = activeToolRef.current;
    const _measure = transientMeasureRef.current;
    const _isUsd = isUsdAssetRef.current;

    // 1. Render Saved Drawings
    for (const d of _drawings) {
      const isSelected = d.id === _selectedId;

      if (d.type === 'trendline') {
        const x1 = timeScale.timeToCoordinate(d.t1 as Time);
        const y1 = candleSeries.priceToCoordinate(d.p1);
        const x2 = timeScale.timeToCoordinate(d.t2 as Time);
        const y2 = candleSeries.priceToCoordinate(d.p2);

        if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) {
          // Selected glow halo
          if (isSelected) {
            ctx.beginPath();
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
            ctx.lineWidth = 6;
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
          }

          ctx.beginPath();
          ctx.strokeStyle = d.color || '#38BDF8';
          ctx.lineWidth = isSelected ? 2.5 : 2;
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          // Anchor points
          ctx.fillStyle = isSelected ? '#FFFFFF' : (d.color || '#38BDF8');
          ctx.strokeStyle = d.color || '#38BDF8';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x1, y1, isSelected ? 5 : 4, 0, Math.PI * 2);
          ctx.arc(x2, y2, isSelected ? 5 : 4, 0, Math.PI * 2);
          ctx.fill();
          if (isSelected) ctx.stroke();

          // Slope % label
          const priceDiff = d.p2 - d.p1;
          const pct = d.p1 > 0 ? (priceDiff / d.p1) * 100 : 0;
          ctx.fillStyle = pct >= 0 ? '#10B981' : '#EF4444';
          ctx.font = '10px monospace';
          ctx.fillText(`${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`, (x1 + x2) / 2 + 6, (y1 + y2) / 2 - 6);
        }
      } else if (d.type === 'horizontal') {
        const y = candleSeries.priceToCoordinate(d.price);
        if (y !== null) {
          if (isSelected) {
            ctx.beginPath();
            ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
            ctx.lineWidth = 6;
            ctx.moveTo(0, y);
            ctx.lineTo(canvas.width, y);
            ctx.stroke();
          }

          ctx.beginPath();
          ctx.strokeStyle = d.color || '#F59E0B';
          ctx.lineWidth = isSelected ? 2 : 1.5;
          ctx.setLineDash([5, 4]);
          ctx.moveTo(0, y);
          ctx.lineTo(canvas.width, y);
          ctx.stroke();
          ctx.setLineDash([]);

          // Price Tag Pill
          const priceStr = `${_isUsd ? '$' : '₹'}${d.price.toLocaleString('en-IN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}`;
          ctx.font = 'bold 10px monospace';
          const textWidth = ctx.measureText(priceStr).width;
          const px = canvas.width - textWidth - 24;

          ctx.fillStyle = isSelected ? '#FBBF24' : '#F59E0B';
          ctx.beginPath();
          ctx.roundRect(px, y - 9, textWidth + 14, 18, 4);
          ctx.fill();

          if (isSelected) {
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }

          ctx.fillStyle = '#0F172A';
          ctx.fillText(priceStr, px + 7, y + 3);
        }
      } else if (d.type === 'fib') {
        const x1 = timeScale.timeToCoordinate(d.t1 as Time);
        const x2 = timeScale.timeToCoordinate(d.t2 as Time);
        if (x1 !== null && x2 !== null) {
          drawFibRetracement(ctx, x1, x2, d.p1, d.p2, candleSeries, _isUsd, false, isSelected);
        }
      } else if (d.type === 'geometric') {
        const x1 = timeScale.timeToCoordinate(d.t1 as Time);
        const y1 = candleSeries.priceToCoordinate(d.p1);
        const x2 = timeScale.timeToCoordinate(d.t2 as Time);
        const y2 = candleSeries.priceToCoordinate(d.p2);
        if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) {
          drawGeometricBox(ctx, x1, y1, x2, y2, d.color || '#38BDF8', false, isSelected);
        }
      }
    }

    // 2. Render In-Progress Active Drawing
    if (_drawingState.step === 'start' && _drawingState.startPoint && _drawingState.currentPoint) {
      const sp = _drawingState.startPoint;
      const cp = _drawingState.currentPoint;

      if (_activeTool === 'trendline') {
        ctx.beginPath();
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 2]);
        ctx.moveTo(sp.x, sp.y);
        ctx.lineTo(cp.x, cp.y);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 4, 0, Math.PI * 2);
        ctx.arc(cp.x, cp.y, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (_activeTool === 'horizontal') {
        ctx.beginPath();
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.moveTo(0, cp.y);
        ctx.lineTo(canvas.width, cp.y);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (_activeTool === 'fib') {
        drawFibRetracement(ctx, sp.x, cp.x, sp.price, cp.price, candleSeries, _isUsd, true, false);
      } else if (_activeTool === 'geometric') {
        drawGeometricBox(ctx, sp.x, sp.y, cp.x, cp.y, '#38BDF8', true, false);
      }
    }

    // 3. Render Dynamic / Frozen Transient Measurement Ruler (TradingView-style)
    if (_measure) {
      const x1 = timeScale.timeToCoordinate(_measure.t1 as Time) ?? _measure.x1;
      const y1 = candleSeries.priceToCoordinate(_measure.p1) ?? _measure.y1;
      const x2 = timeScale.timeToCoordinate(_measure.t2 as Time) ?? _measure.x2;
      const y2 = candleSeries.priceToCoordinate(_measure.p2) ?? _measure.y2;

      if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) {
        drawMeasurementBox(
          ctx,
          x1,
          y1,
          x2,
          y2,
          _measure.p1,
          _measure.p2,
          _measure.bars,
          _isUsd
        );
      }
    }
  }, [chart, candleSeries]); // stable deps — mutable state read from refs, not dependencies

  // Sync canvas size with chart container
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !chart) return;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      canvas.width = parent.clientWidth;
      canvas.height = parent.clientHeight;
      redraw();
    };

    resize();
    const observer = new ResizeObserver(resize);
    if (canvas.parentElement) observer.observe(canvas.parentElement);

    return () => observer.disconnect();
  }, [chart, redraw]);

  // Subscribe to chart visible range change to update drawings on zoom/pan
  useEffect(() => {
    if (!chart) return;
    const timeScale = chart.timeScale();
    const handleRangeChange = () => {
      setRenderTick((prev) => (prev + 1) % 10000);
      requestAnimationFrame(redraw);
    };

    timeScale.subscribeVisibleTimeRangeChange(handleRangeChange);
    timeScale.subscribeVisibleLogicalRangeChange(handleRangeChange);

    return () => {
      timeScale.unsubscribeVisibleTimeRangeChange(handleRangeChange);
      timeScale.unsubscribeVisibleLogicalRangeChange(handleRangeChange);
    };
  }, [chart, redraw]);

  // Deselect on empty chart click via lightweight-charts subscribeClick
  useEffect(() => {
    if (!chart) return;
    const handleClick = () => {
      setSelectedDrawingId(null);
    };
    chart.subscribeClick(handleClick);
    return () => {
      chart.unsubscribeClick(handleClick);
    };
  }, [chart]);

  // Handle Esc to deselect / cancel, and Delete / Backspace to delete selected drawing
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedDrawingId(null);
        if (transientMeasure) {
          setTransientMeasure(null);
        }
        if (drawingState.step !== 'idle') {
          setDrawingState({ step: 'idle' });
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedDrawingId) {
        // Do not intercept if user is typing in an input or textarea
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable)
        ) {
          return;
        }
        onDrawingsChange(drawings.filter((d) => d.id !== selectedDrawingId));
        setSelectedDrawingId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [transientMeasure, drawingState, selectedDrawingId, drawings, onDrawingsChange]);

  // Global dismiss for frozen measurement box on next click anywhere on page
  useEffect(() => {
    if (transientMeasure?.step !== 'frozen') return;
    const handleGlobalDismiss = () => {
      setTransientMeasure(null);
    };
    const timer = setTimeout(() => {
      window.addEventListener('pointerdown', handleGlobalDismiss, { once: true });
    }, 50);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', handleGlobalDismiss);
    };
  }, [transientMeasure?.step]);

  // Unified Pointer Down (Supports Mouse & Touch screen on Mobile)
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (transientMeasure?.step === 'frozen') {
      setTransientMeasure(null);
      return;
    }

    if (activeTool === 'cursor' || !chart || !candleSeries) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const time = chart.timeScale().coordinateToTime(x) as number | null;
    const price = candleSeries.coordinateToPrice(y) as number | null;

    if (time === null || price === null) return;

    if (activeTool === 'horizontal') {
      const newDrawing: HorizontalLineDrawing = {
        id: `h_${Date.now()}`,
        type: 'horizontal',
        price,
        color: '#F59E0B',
      };
      onDrawingsChange([...drawings, newDrawing]);
      onToolChange('cursor');
      return;
    }

    if (activeTool === 'measure') {
      if (!transientMeasure) {
        setTransientMeasure({
          step: 'measuring',
          t1: time,
          p1: price,
          t2: time,
          p2: price,
          x1: x,
          y1: y,
          x2: x,
          y2: y,
          bars: 1,
        });
      } else {
        const barsEstimate = Math.max(1, Math.round(Math.abs(x - transientMeasure.x1) / 8));
        setTransientMeasure({
          ...transientMeasure,
          step: 'frozen',
          t2: time,
          p2: price,
          x2: x,
          y2: y,
          bars: barsEstimate,
        });
        onToolChange('cursor');
      }
      return;
    }

    // 2-point drawing tools
    if (drawingState.step === 'idle') {
      setDrawingState({
        step: 'start',
        startPoint: { x, y, time, price },
        currentPoint: { x, y, time, price },
      });
    } else if (drawingState.step === 'start' && drawingState.startPoint) {
      const sp = drawingState.startPoint;
      if (activeTool === 'trendline') {
        const newDrawing: TrendlineDrawing = {
          id: `tl_${Date.now()}`,
          type: 'trendline',
          t1: sp.time,
          p1: sp.price,
          t2: time,
          p2: price,
          color: '#38BDF8',
        };
        onDrawingsChange([...drawings, newDrawing]);
      } else if (activeTool === 'fib') {
        const newDrawing: FibDrawing = {
          id: `fib_${Date.now()}`,
          type: 'fib',
          t1: sp.time,
          p1: sp.price,
          t2: time,
          p2: price,
          color: '#38BDF8',
        };
        onDrawingsChange([...drawings, newDrawing]);
      } else if (activeTool === 'geometric') {
        const newDrawing: GeometricBoxDrawing = {
          id: `box_${Date.now()}`,
          type: 'geometric',
          t1: sp.time,
          p1: sp.price,
          t2: time,
          p2: price,
          color: '#38BDF8',
        };
        onDrawingsChange([...drawings, newDrawing]);
      }

      setDrawingState({ step: 'idle' });
      onToolChange('cursor');
    }
  };

  // Unified Pointer Move (Supports Mouse & Touch screen on Mobile)
  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !chart || !candleSeries) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const time = chart.timeScale().coordinateToTime(x) as number | null;
    const price = candleSeries.coordinateToPrice(y) as number | null;

    // 1. Update In-Progress Measurement
    if (activeTool === 'measure' && transientMeasure?.step === 'measuring') {
      if (time !== null && price !== null) {
        const barsEstimate = Math.max(1, Math.round(Math.abs(x - transientMeasure.x1) / 8));
        setTransientMeasure((prev) =>
          prev
            ? {
                ...prev,
                t2: time,
                p2: price,
                x2: x,
                y2: y,
                bars: barsEstimate,
              }
            : null
        );
        redraw();
      }
      return;
    }

    // 2. Update In-Progress Active Drawing
    if (activeTool === 'cursor' || drawingState.step !== 'start') return;

    if (time !== null && price !== null) {
      setDrawingState((prev) => ({
        ...prev,
        currentPoint: { x, y, time, price },
      }));
      redraw();
    }
  };

  // Compute selected drawing floating action bar position
  const selectedDrawing = drawings.find((d) => d.id === selectedDrawingId);
  let selectedFloatingPos: { x: number; y: number; label: string } | null = null;
  if (selectedDrawing && chart && candleSeries) {
    const timeScale = chart.timeScale();
    if (selectedDrawing.type === 'trendline') {
      const x1 = timeScale.timeToCoordinate(selectedDrawing.t1 as Time);
      const y1 = candleSeries.priceToCoordinate(selectedDrawing.p1);
      const x2 = timeScale.timeToCoordinate(selectedDrawing.t2 as Time);
      const y2 = candleSeries.priceToCoordinate(selectedDrawing.p2);
      if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) {
        selectedFloatingPos = {
          x: (x1 + x2) / 2,
          y: Math.min(y1, y2) - 38,
          label: 'Trendline',
        };
      }
    } else if (selectedDrawing.type === 'horizontal') {
      const y = candleSeries.priceToCoordinate(selectedDrawing.price);
      if (y !== null) {
        selectedFloatingPos = {
          x: 140,
          y: y - 38,
          label: 'Horizontal Line',
        };
      }
    } else if (selectedDrawing.type === 'geometric') {
      const x1 = timeScale.timeToCoordinate(selectedDrawing.t1 as Time);
      const x2 = timeScale.timeToCoordinate(selectedDrawing.t2 as Time);
      const y1 = candleSeries.priceToCoordinate(selectedDrawing.p1);
      const y2 = candleSeries.priceToCoordinate(selectedDrawing.p2);
      if (x1 !== null && x2 !== null && y1 !== null && y2 !== null) {
        selectedFloatingPos = {
          x: (x1 + x2) / 2,
          y: Math.min(y1, y2) - 38,
          label: 'Zone Box',
        };
      }
    } else if (selectedDrawing.type === 'fib') {
      const x1 = timeScale.timeToCoordinate(selectedDrawing.t1 as Time);
      const x2 = timeScale.timeToCoordinate(selectedDrawing.t2 as Time);
      const y1 = candleSeries.priceToCoordinate(selectedDrawing.p1);
      const y2 = candleSeries.priceToCoordinate(selectedDrawing.p2);
      if (x1 !== null && x2 !== null && y1 !== null && y2 !== null) {
        selectedFloatingPos = {
          x: (x1 + x2) / 2,
          y: Math.min(y1, y2) - 38,
          label: 'Fib Retracement',
        };
      }
    }
  }

  const isInteractiveOverlay =
    activeTool !== 'cursor' || transientMeasure?.step === 'frozen';

  return (
    <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        className={`absolute inset-0 touch-none ${
          isInteractiveOverlay
            ? transientMeasure?.step === 'frozen'
              ? 'pointer-events-auto cursor-default'
              : 'pointer-events-auto cursor-crosshair'
            : 'pointer-events-none'
        }`}
      />

      {/* SVG Interactive Hit Zones for Drawings (Active in Cursor mode) */}
      {activeTool === 'cursor' && !isDrawingLocked && drawings.length > 0 && (
        <svg className="absolute inset-0 pointer-events-none w-full h-full overflow-visible">
          {drawings.map((d) => {
            if (!chart || !candleSeries) return null;
            const timeScale = chart.timeScale();
            const isSelected = d.id === selectedDrawingId;

            if (d.type === 'trendline') {
              const x1 = timeScale.timeToCoordinate(d.t1 as Time);
              const y1 = candleSeries.priceToCoordinate(d.p1);
              const x2 = timeScale.timeToCoordinate(d.t2 as Time);
              const y2 = candleSeries.priceToCoordinate(d.p2);
              if (x1 === null || y1 === null || x2 === null || y2 === null) return null;

              return (
                <g
                  key={d.id}
                  className="cursor-pointer pointer-events-auto"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedDrawingId(d.id);
                  }}
                >
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="transparent"
                    strokeWidth="18"
                  />
                  {isSelected && (
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="#38BDF8"
                      strokeWidth="2"
                      strokeDasharray="4 2"
                      className="pointer-events-none"
                    />
                  )}
                </g>
              );
            }

            if (d.type === 'horizontal') {
              const y = candleSeries.priceToCoordinate(d.price);
              if (y === null) return null;

              return (
                <g
                  key={d.id}
                  className="cursor-pointer pointer-events-auto"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedDrawingId(d.id);
                  }}
                >
                  <line
                    x1={0}
                    y1={y}
                    x2={canvasRef.current?.width ?? 1200}
                    y2={y}
                    stroke="transparent"
                    strokeWidth="18"
                  />
                </g>
              );
            }

            if (d.type === 'geometric') {
              const x1 = timeScale.timeToCoordinate(d.t1 as Time);
              const y1 = candleSeries.priceToCoordinate(d.p1);
              const x2 = timeScale.timeToCoordinate(d.t2 as Time);
              const y2 = candleSeries.priceToCoordinate(d.p2);
              if (x1 === null || y1 === null || x2 === null || y2 === null) return null;

              const minX = Math.min(x1, x2);
              const maxX = Math.max(x1, x2);
              const minY = Math.min(y1, y2);
              const maxY = Math.max(y1, y2);
              const w = Math.max(4, maxX - minX);
              const h = Math.max(4, maxY - minY);

              return (
                <g
                  key={d.id}
                  className="cursor-pointer pointer-events-auto"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedDrawingId(d.id);
                  }}
                >
                  <rect
                    x={minX - 4}
                    y={minY - 4}
                    width={w + 8}
                    height={h + 8}
                    fill="transparent"
                    stroke="transparent"
                    strokeWidth="8"
                  />
                  {isSelected && (
                    <rect
                      x={minX}
                      y={minY}
                      width={w}
                      height={h}
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth="1.5"
                      strokeDasharray="4 3"
                      className="pointer-events-none"
                    />
                  )}
                </g>
              );
            }

            if (d.type === 'fib') {
              const x1 = timeScale.timeToCoordinate(d.t1 as Time);
              const x2 = timeScale.timeToCoordinate(d.t2 as Time);
              const y1 = candleSeries.priceToCoordinate(d.p1);
              const y2 = candleSeries.priceToCoordinate(d.p2);
              if (x1 === null || x2 === null || y1 === null || y2 === null) return null;

              const minX = Math.min(x1, x2);
              const maxX = Math.max(x1, x2);
              const minY = Math.min(y1, y2);
              const maxY = Math.max(y1, y2);
              const w = Math.max(4, maxX - minX);
              const h = Math.max(4, maxY - minY);

              return (
                <g
                  key={d.id}
                  className="cursor-pointer pointer-events-auto"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedDrawingId(d.id);
                  }}
                >
                  <rect
                    x={minX}
                    y={minY}
                    width={w}
                    height={h}
                    fill="transparent"
                    stroke="transparent"
                    strokeWidth="12"
                  />
                  {isSelected && (
                    <rect
                      x={minX}
                      y={minY}
                      width={w}
                      height={h}
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth="1.5"
                      strokeDasharray="4 3"
                      className="pointer-events-none"
                    />
                  )}
                </g>
              );
            }

            return null;
          })}
        </svg>
      )}

      {/* Floating Mini Action Bar for Selected Drawing */}
      {selectedDrawing && selectedFloatingPos && (
        <div
          style={{
            left: Math.max(12, Math.min(selectedFloatingPos.x - 70, (canvasRef.current?.width || 300) - 200)),
            top: Math.max(12, selectedFloatingPos.y),
          }}
          className="absolute z-30 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900/95 dark:bg-[#0d1522]/95 text-white shadow-2xl border border-slate-700/80 backdrop-blur-md text-xs pointer-events-auto select-none animate-in fade-in zoom-in-95"
        >
          <span className="text-[11px] font-semibold text-slate-300">
            {selectedFloatingPos.label}
          </span>
          <div className="w-px h-3.5 bg-slate-700 mx-0.5" />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDrawingsChange(drawings.filter((d) => d.id !== selectedDrawing.id));
              setSelectedDrawingId(null);
            }}
            className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white transition-all text-xs font-semibold cursor-pointer"
            title="Delete Drawing (Del or Backspace)"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedDrawingId(null);
            }}
            className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded-lg transition-colors cursor-pointer"
            title="Deselect (Esc)"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

// ───────────────────── Fibonacci Retracement Renderer ─────────────────────
const FIB_LEVELS = [
  { level: 0.0, color: '#787B86' },
  { level: 0.236, color: '#EF4444' },
  { level: 0.382, color: '#F59E0B' },
  { level: 0.5, color: '#10B981' },
  { level: 0.618, color: '#A1A1AA' },
  { level: 0.786, color: '#3B82F6' },
  { level: 1.0, color: '#8B5CF6' },
];

function drawFibRetracement(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  p1: number,
  p2: number,
  candleSeries: ISeriesApi<'Candlestick'>,
  isUsdAsset: boolean,
  isPreview: boolean = false,
  isSelected: boolean = false
) {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);

  const y1 = candleSeries.priceToCoordinate(p1);
  const y2 = candleSeries.priceToCoordinate(p2);
  if (y1 === null || y2 === null) return;

  // Diagonal connecting line
  ctx.beginPath();
  ctx.strokeStyle = isPreview ? 'rgba(56, 189, 248, 0.6)' : 'rgba(56, 189, 248, 0.9)';
  ctx.lineWidth = isSelected ? 2 : 1.5;
  ctx.setLineDash([3, 2]);
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Selected dashed boundary
  if (isSelected) {
    const minY = Math.min(y1, y2);
    const maxY = Math.max(y1, y2);
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
    ctx.setLineDash([]);

    // Corner dots
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 1.5;
    [[minX, minY], [maxX, minY], [minX, maxY], [maxX, maxY]].forEach(([cx, cy]) => {
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
  }

  // Draw levels
  const currSym = isUsdAsset ? '$' : '₹';
  FIB_LEVELS.forEach(({ level, color }) => {
    const levelPrice = p1 + (p2 - p1) * level;
    const yCoord = candleSeries.priceToCoordinate(levelPrice);
    if (yCoord === null) return;

    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = level === 0.0 || level === 1.0 || level === 0.618 ? 1.5 : 1;
    ctx.setLineDash(level === 0.5 ? [4, 2] : []);
    ctx.moveTo(minX, yCoord);
    ctx.lineTo(maxX, yCoord);
    ctx.stroke();
    ctx.setLineDash([]);

    const label = `${level.toFixed(3)} (${currSym}${levelPrice.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })})`;

    ctx.font = 'bold 9px monospace';
    ctx.fillStyle = color;
    ctx.fillText(label, minX + 4, yCoord - 3);
  });
}

// ───────────────────── Geometric Box / Zone Renderer ─────────────────────
function drawGeometricBox(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string = '#38BDF8',
  isPreview: boolean = false,
  isSelected: boolean = false
) {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  const w = Math.max(2, maxX - minX);
  const h = Math.max(2, maxY - minY);

  ctx.fillStyle = isPreview ? 'rgba(56, 189, 248, 0.12)' : isSelected ? 'rgba(56, 189, 248, 0.25)' : 'rgba(56, 189, 248, 0.18)';
  ctx.fillRect(minX, minY, w, h);

  ctx.strokeStyle = isSelected ? '#38BDF8' : color;
  ctx.lineWidth = isSelected ? 2 : 1.5;
  if (isPreview || isSelected) ctx.setLineDash([4, 2]);
  ctx.strokeRect(minX, minY, w, h);
  ctx.setLineDash([]);

  // Corner anchor dots
  ctx.fillStyle = isSelected ? '#FFFFFF' : color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;

  const anchors = isSelected
    ? [[minX, minY], [maxX, minY], [minX, maxY], [maxX, maxY]]
    : [[minX, minY], [maxX, maxY]];

  anchors.forEach(([cx, cy]) => {
    ctx.beginPath();
    ctx.arc(cx, cy, isSelected ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
    if (isSelected) ctx.stroke();
  });
}

// ───────────────────── Measurement Box Renderer ─────────────────────
function drawMeasurementBox(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  p1: number,
  p2: number,
  bars: number,
  isUsdAsset: boolean
) {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  const width = Math.max(2, maxX - minX);
  const height = Math.max(2, maxY - minY);

  const priceDiff = p2 - p1;
  const pct = p1 > 0 ? (priceDiff / p1) * 100 : 0;
  const isGain = priceDiff >= 0;

  // 1. Shaded rectangle
  ctx.fillStyle = isGain ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)';
  ctx.strokeStyle = isGain ? 'rgba(16, 185, 129, 0.8)' : 'rgba(239, 68, 68, 0.8)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect(minX, minY, width, height);
  ctx.fillRect(minX, minY, width, height);
  ctx.setLineDash([]);

  // 2. Center Info Pill
  const priceText = `${priceDiff >= 0 ? '+' : ''}${isUsdAsset ? '$' : '₹'}${priceDiff.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
  const pctText = `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
  const barsText = `${bars} bar${bars > 1 ? 's' : ''}`;
  const lineText = `${priceText} (${pctText}) • ${barsText}`;

  ctx.font = 'bold 11px monospace';
  const tw = ctx.measureText(lineText).width;
  const cx = minX + width / 2;
  const cy = minY + height / 2;

  const pillW = tw + 20;
  const pillH = 26;
  const pillX = Math.max(10, Math.min(cx - pillW / 2, ctx.canvas.width - pillW - 10));
  const pillY = Math.max(10, Math.min(cy - pillH / 2, ctx.canvas.height - pillH - 10));

  ctx.fillStyle = isGain ? '#064E3B' : '#7F1D1D';
  ctx.strokeStyle = isGain ? '#10B981' : '#EF4444';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(lineText, pillX + 10, pillY + 17);
}
