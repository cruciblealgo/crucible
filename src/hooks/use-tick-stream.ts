'use client';

import { useState, useEffect, useRef, useCallback } from 'react';

export interface TickStreamPayload {
  symbol: string;
  token: number;
  ltp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  oi: number;
  timestamp: string;
  broker?: string;
  change?: number;
  change_pct?: number;
}

export type ConnectionStatus = 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED' | 'RECONNECTING';

export interface UseTickStreamResult {
  ticks: Record<string, TickStreamPayload>;
  latestTick: TickStreamPayload | null;
  connectionStatus: ConnectionStatus;
  subscribe: (symbols: string[]) => void;
  reconnect: () => void;
}

export function useTickStream(initialSymbols: string[] = ['NSE:NIFTY50', 'NSE:BANKNIFTY']): UseTickStreamResult {
  const [ticks, setTicks] = useState<Record<string, TickStreamPayload>>({});
  const [latestTick, setLatestTick] = useState<TickStreamPayload | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('CONNECTING');

  const symbolsRef = useRef<string[]>(initialSymbols);
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectDelayRef = useRef<number>(1000);
  const reconnectTimerRef = useRef<NodeJS.Timeout | null>(null);

  const getWsUrl = useCallback(() => {
    const syms = symbolsRef.current.join(',');
    const protocol = typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = process.env.NEXT_PUBLIC_WS_URL || 'localhost:8000';
    return `${protocol}//${host}/api/v1/ws/ticks?symbols=${encodeURIComponent(syms)}`;
  }, []);

  const connect = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.close();
    }

    setConnectionStatus((prev) => (prev === 'DISCONNECTED' ? 'RECONNECTING' : 'CONNECTING'));

    try {
      const url = getWsUrl();
      const ws = new WebSocket(url);
      socketRef.current = ws;

      ws.onopen = () => {
        setConnectionStatus('CONNECTED');
        reconnectDelayRef.current = 1000;
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);

          if (data.type === 'INITIAL_TICKS' && Array.isArray(data.data)) {
            const newMap: Record<string, TickStreamPayload> = {};
            data.data.forEach((t: TickStreamPayload) => {
              newMap[t.symbol] = t;
            });
            setTicks((prev) => ({ ...prev, ...newMap }));
          } else if (data.symbol && data.ltp !== undefined) {
            const tick: TickStreamPayload = data;
            setTicks((prev) => ({
              ...prev,
              [tick.symbol]: tick,
            }));
            setLatestTick(tick);
          }
        } catch (err) {
          console.warn('[useTickStream] JSON parse error:', err);
        }
      };

      ws.onerror = (err) => {
        console.warn('[useTickStream] WebSocket error:', err);
      };

      ws.onclose = () => {
        setConnectionStatus('DISCONNECTED');
        // Exponential backoff reconnect
        if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = setTimeout(() => {
          reconnectDelayRef.current = Math.min(reconnectDelayRef.current * 2, 16000);
          connect();
        }, reconnectDelayRef.current);
      };
    } catch (err) {
      console.warn('[useTickStream] Connection creation error:', err);
      setConnectionStatus('DISCONNECTED');
    }
  }, [getWsUrl]);

  const subscribe = useCallback((newSymbols: string[]) => {
    symbolsRef.current = newSymbols;
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ action: 'subscribe', symbols: newSymbols }));
    } else {
      connect();
    }
  }, [connect]);

  useEffect(() => {
    connect();

    return () => {
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (socketRef.current) {
        socketRef.current.close();
      }
    };
  }, [connect]);

  return {
    ticks,
    latestTick,
    connectionStatus,
    subscribe,
    reconnect: connect,
  };
}
