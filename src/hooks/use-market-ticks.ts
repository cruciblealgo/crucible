'use client';

import { useState, useEffect, useRef, useCallback } from 'react';

export interface MarketTick {
  symbol: string;
  symbol_formatted: string;
  ltp: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  change: number;
  change_pct: number;
  currency: string;
  timestamp: string;
}

export interface UseMarketTicksReturn {
  ticks: Record<string, MarketTick>;
  latestTick: MarketTick | null;
  isConnected: boolean;
  error: string | null;
  reconnect: () => void;
}

export function useMarketTicks(wsUrl?: string): UseMarketTicksReturn {
  const [ticks, setTicks] = useState<Record<string, MarketTick>>({});
  const [latestTick, setLatestTick] = useState<MarketTick | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isComponentMountedRef = useRef(true);

  const defaultWsUrl = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:8000/api/v1/ws/market-data';
  const targetUrl = wsUrl || defaultWsUrl;

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    try {
      const ws = new WebSocket(targetUrl);

      ws.onopen = () => {
        if (!isComponentMountedRef.current) return;
        setIsConnected(true);
        setError(null);
      };

      ws.onmessage = (event) => {
        if (!isComponentMountedRef.current) return;
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'TICK') {
            const tick: MarketTick = data;
            setLatestTick(tick);
            setTicks((prev) => ({
              ...prev,
              [tick.symbol]: tick,
            }));
          }
        } catch (e) {
          console.warn('Failed to parse market tick payload:', e);
        }
      };

      ws.onerror = () => {
        if (!isComponentMountedRef.current) return;
        setError('Market data WebSocket connection error');
      };

      ws.onclose = () => {
        if (!isComponentMountedRef.current) return;
        setIsConnected(false);
        if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = setTimeout(() => {
          if (isComponentMountedRef.current) {
            connect();
          }
        }, 3000);
      };

      wsRef.current = ws;
    } catch (err) {
      if (!isComponentMountedRef.current) return;
      setError(`Failed to connect to market tick WebSocket: ${err}`);
      setIsConnected(false);
    }
  }, [targetUrl]);

  const reconnect = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
    }
    connect();
  }, [connect]);

  useEffect(() => {
    isComponentMountedRef.current = true;
    connect();

    return () => {
      isComponentMountedRef.current = false;
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [connect]);

  return {
    ticks,
    latestTick,
    isConnected,
    error,
    reconnect,
  };
}

export default useMarketTicks;
