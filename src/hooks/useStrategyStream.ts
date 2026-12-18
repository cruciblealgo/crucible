'use client';

import { useState, useEffect, useRef, useCallback } from 'react';

export type StreamStatus = 'idle' | 'connecting' | 'streaming' | 'completed' | 'error';

export interface StreamMetrics {
  total_return_pct?: number;
  win_rate_pct?: number;
  max_drawdown_pct?: number;
  sharpe_ratio?: number;
  sortino_ratio?: number;
  calmar_ratio?: number;
  equity_point?: { time: string; value: number };
  [key: string]: any;
}

export interface UseStrategyStreamReturn {
  progress: number;
  currentEquity: number | null;
  status: StreamStatus;
  latestMetrics: StreamMetrics | null;
  logs: string[];
  error: string | null;
  reconnect: () => void;
  disconnect: () => void;
}

const MAX_RECONNECT_ATTEMPTS = 6;
const BASE_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 30000;

export function useStrategyStream(strategyId: string | null): UseStrategyStreamReturn {
  const [progress, setProgress] = useState<number>(0);
  const [currentEquity, setCurrentEquity] = useState<number | null>(null);
  const [status, setStatus] = useState<StreamStatus>('idle');
  const [latestMetrics, setLatestMetrics] = useState<StreamMetrics | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const socketRef = useRef<WebSocket | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intentionalCloseRef = useRef<boolean>(false);
  const strategyIdRef = useRef<string | null>(strategyId);
  const statusRef = useRef<StreamStatus>('idle');

  // Keep strategyIdRef and statusRef in sync without triggering reconnect
  useEffect(() => {
    strategyIdRef.current = strategyId;
  }, [strategyId]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const updateStatus = useCallback((newStatus: StreamStatus) => {
    statusRef.current = newStatus;
    setStatus(newStatus);
  }, []);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const connect = useCallback(() => {
    const sid = strategyIdRef.current;
    if (!sid) {
      updateStatus('idle');
      return;
    }

    // Close any existing socket cleanly
    if (socketRef.current) {
      try { socketRef.current.close(); } catch (_) {}
      socketRef.current = null;
    }

    clearReconnectTimer();
    intentionalCloseRef.current = false;
    updateStatus('connecting');
    setError(null);

    const wsHost = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:8000/api/v1';
    const wsUrl = `${wsHost}/strategies/ws/backtest/${encodeURIComponent(sid)}`;

    try {
      const socket = new WebSocket(wsUrl);
      socketRef.current = socket;

      socket.onopen = () => {
        reconnectAttemptRef.current = 0; // reset backoff on successful connect
        updateStatus('connecting');
        setLogs((prev) => [...prev, `[WS] Connected — stream for ${sid}`]);
      };

      socket.onmessage = (event: MessageEvent) => {
        try {
          const payload = JSON.parse(event.data);

          if (payload.status === 'error') {
            updateStatus('error');
            setError(payload.error || 'Backtest stream error');
            return;
          }

          if (payload.progress !== undefined) setProgress(payload.progress);
          if (payload.current_equity !== undefined) setCurrentEquity(payload.current_equity);
          if (payload.latest_metrics) setLatestMetrics(payload.latest_metrics);
          if (payload.log) setLogs((prev) => [...prev, payload.log]);
          if (payload.status) updateStatus(payload.status as StreamStatus);
        } catch (err: any) {
          console.error('[WS] Message parse error:', err);
        }
      };

      socket.onerror = (evt) => {
        console.error('[WS] Connection error:', evt);
        setError('WebSocket connection error');
        updateStatus('error');
      };

      socket.onclose = (evt) => {
        setLogs((prev) => [...prev, `[WS] Connection closed (code ${evt.code})`]);

        // Terminal states or intentional closure — do NOT trigger reconnect loop
        if (
          intentionalCloseRef.current || 
          statusRef.current === 'completed' || 
          evt.code === 1000
        ) {
          return;
        }

        const attempt = reconnectAttemptRef.current;
        if (attempt >= MAX_RECONNECT_ATTEMPTS) {
          updateStatus('error');
          setError(`Stream lost after ${attempt} reconnect attempts`);
          return;
        }

        const delay = Math.min(BASE_BACKOFF_MS * Math.pow(2, attempt), MAX_BACKOFF_MS);
        reconnectAttemptRef.current = attempt + 1;

        updateStatus('connecting');
        setLogs((prev) => [
          ...prev,
          `[WS] Reconnecting in ${Math.round(delay / 1000)}s (attempt ${attempt + 1}/${MAX_RECONNECT_ATTEMPTS})...`,
        ]);

        reconnectTimerRef.current = setTimeout(() => {
          if (!intentionalCloseRef.current) connect();
        }, delay);
      };
    } catch (err: any) {
      setError(err.message || 'Failed to initialize WebSocket');
      updateStatus('error');
    }
  }, [clearReconnectTimer, updateStatus]); // stable — strategyId accessed via ref

  const disconnect = useCallback(() => {
    intentionalCloseRef.current = true;
    clearReconnectTimer();
    if (socketRef.current) {
      try { socketRef.current.close(1000, 'Client disconnected'); } catch (_) {}
      socketRef.current = null;
    }
    updateStatus('idle');
  }, [clearReconnectTimer, updateStatus]);

  // Connect when strategyId changes; disconnect on unmount
  useEffect(() => {
    if (strategyId) {
      reconnectAttemptRef.current = 0;
      connect();
    } else {
      disconnect();
    }

    return () => {
      intentionalCloseRef.current = true;
      clearReconnectTimer();
      if (socketRef.current) {
        try { socketRef.current.close(); } catch (_) {}
        socketRef.current = null;
      }
    };
  }, [strategyId]); // only re-run when strategyId changes

  return {
    progress,
    currentEquity,
    status,
    latestMetrics,
    logs,
    error,
    reconnect: connect,
    disconnect,
  };
}

export default useStrategyStream;
