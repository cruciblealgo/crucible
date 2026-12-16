'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';

export interface BrokerAccount {
  id: string;
  broker_name: string;
  account_id: string;
  is_active: boolean;
  token_expiry?: string | null;
  broker_metadata?: Record<string, any>;
  created_at?: string;
  updated_at?: string;
}

export type BrokerSessionStatus = 'ACTIVE' | 'EXPIRING' | 'EXPIRED' | 'DISCONNECTED';

export interface SessionValidityResult {
  isValid: boolean;
  status: BrokerSessionStatus;
  message: string;
}

export function parseJwtExp(token?: string | null): number | null {
  if (!token || typeof token !== 'string') return null;
  try {
    const parts = token.split('.');
    if (parts.length === 3) {
      const base64Url = parts[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(
        atob(base64)
          .split('')
          .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join('')
      );
      const parsed = JSON.parse(jsonPayload);
      if (typeof parsed.exp === 'number') {
        return parsed.exp * 1000;
      }
    }
  } catch {}
  return null;
}

export function checkBrokerSessionValidity(broker: BrokerAccount): SessionValidityResult {
  if (broker.is_active === false) {
    return { isValid: false, status: 'DISCONNECTED', message: 'Broker disconnected' };
  }

  // 1. Explicit token expiry timestamp
  if (broker.token_expiry) {
    const expiryTime = new Date(broker.token_expiry).getTime();
    if (!isNaN(expiryTime)) {
      const diffMs = expiryTime - Date.now();
      if (diffMs <= 0) {
        return { isValid: false, status: 'EXPIRED', message: 'Session expired — Reconnect broker' };
      }
      if (diffMs < 2 * 60 * 60 * 1000) {
        return { isValid: true, status: 'EXPIRING', message: 'Session expiring in less than 2 hours' };
      }
      return { isValid: true, status: 'ACTIVE', message: 'Session active' };
    }
  }

  // 2. Check JWT exp if raw token is present in metadata
  const rawToken = broker.broker_metadata?.raw_access_token || broker.broker_metadata?.access_token;
  if (typeof rawToken === 'string' && rawToken.includes('.')) {
    const jwtExp = parseJwtExp(rawToken);
    if (jwtExp) {
      const diffMs = jwtExp - Date.now();
      if (diffMs <= 0) {
        return { isValid: false, status: 'EXPIRED', message: 'Token expired — Reconnect broker' };
      }
      if (diffMs < 2 * 60 * 60 * 1000) {
        return { isValid: true, status: 'EXPIRING', message: 'Session expiring in less than 2 hours' };
      }
      return { isValid: true, status: 'ACTIVE', message: 'Session active' };
    }
  }

  const bName = (broker.broker_name || '').toUpperCase();

  // 3. Crypto Exchanges (24/7 API keys)
  const isCrypto = ['DELTA_EXCHANGE', 'DELTA', 'BINANCE', 'BYBIT', 'COINDCX'].includes(bName);
  if (isCrypto) {
    return { isValid: true, status: 'ACTIVE', message: '24/7 API Key Active' };
  }

  // 4. US Programmatic Brokers (Alpaca, IBKR, Tradier)
  const isUSBroker = ['ALPACA', 'INTERACTIVE_BROKERS', 'IBKR', 'TRADIER'].includes(bName);
  if (isUSBroker) {
    const authTimeStr = broker.updated_at || broker.broker_metadata?.connected_at || broker.created_at;
    if (!authTimeStr) {
      return { isValid: false, status: 'EXPIRED', message: 'US Broker session expired — Re-authentication required' };
    }
    const authTime = new Date(authTimeStr).getTime();
    if (isNaN(authTime)) {
      return { isValid: false, status: 'EXPIRED', message: 'US Broker session invalid — Reconnect' };
    }
    // IBKR Client Portal Gateway: 24h session
    if (bName === 'INTERACTIVE_BROKERS' || bName === 'IBKR') {
      if (Date.now() - authTime > 24 * 60 * 60 * 1000) {
        return { isValid: false, status: 'EXPIRED', message: 'IBKR Gateway session expired (24h limit) — Reconnect' };
      }
    }
    // Tradier: 90 days max
    if (bName === 'TRADIER') {
      if (Date.now() - authTime > 90 * 24 * 60 * 60 * 1000) {
        return { isValid: false, status: 'EXPIRED', message: 'Tradier 90-day token expired — Re-authenticate' };
      }
    }
    // Alpaca: 365 days max before requiring key review
    if (bName === 'ALPACA') {
      if (Date.now() - authTime > 365 * 24 * 60 * 60 * 1000) {
        return { isValid: false, status: 'EXPIRED', message: 'Alpaca session expired — Reconnect API keys' };
      }
    }
    return { isValid: true, status: 'ACTIVE', message: 'Persistent US Broker Session Active' };
  }

  // 5. Indian Brokers (Angel One, Dhan, Zerodha, Upstox, Kotak Neo, Fyers, Shoonya, Groww, ICICI Direct, etc.)
  // Under SEBI rules, ALL access tokens are valid for maximum 24 hours and reset daily at 06:00 AM IST (00:30 UTC).
  const authTimeStr = broker.updated_at || broker.broker_metadata?.connected_at || broker.created_at;
  if (!authTimeStr) {
    return { isValid: false, status: 'EXPIRED', message: 'Session expired — Reconnect broker' };
  }

  const authTime = new Date(authTimeStr).getTime();
  if (isNaN(authTime)) {
    return { isValid: false, status: 'EXPIRED', message: 'Session expired — Reconnect broker' };
  }

  // Rule A: Max 24-hour absolute lifespan (SEBI mandated)
  if (Date.now() - authTime >= 24 * 60 * 60 * 1000) {
    return {
      isValid: false,
      status: 'EXPIRED',
      message: `${bName === 'DHAN' ? 'Dhan 24h token' : 'Session'} expired — Reconnect broker`,
    };
  }

  // Rule B: Daily 06:00 AM IST (00:30 UTC) reset
  const now = new Date();
  const istResetToday = new Date(now);
  istResetToday.setUTCHours(0, 30, 0, 0); // 06:00 AM IST

  if (now.getTime() >= istResetToday.getTime()) {
    if (authTime < istResetToday.getTime()) {
      return {
        isValid: false,
        status: 'EXPIRED',
        message: 'Daily morning reset (06:00 AM IST) — Re-authentication required',
      };
    }
  } else {
    const istResetYesterday = new Date(istResetToday.getTime() - 24 * 60 * 60 * 1000);
    if (authTime < istResetYesterday.getTime()) {
      return {
        isValid: false,
        status: 'EXPIRED',
        message: 'Previous session expired — Re-authentication required',
      };
    }
  }

  // Rule C: Approaching next 06:00 AM IST reset (< 2 hours)
  let nextReset = new Date(istResetToday);
  if (now.getTime() >= istResetToday.getTime()) {
    nextReset = new Date(istResetToday.getTime() + 24 * 60 * 60 * 1000);
  }
  const timeToReset = nextReset.getTime() - now.getTime();
  if (timeToReset > 0 && timeToReset < 2 * 60 * 60 * 1000) {
    return { isValid: true, status: 'EXPIRING', message: 'Session expiring in less than 2 hours (06:00 AM reset)' };
  }

  return {
    isValid: true,
    status: 'ACTIVE',
    message: bName === 'DHAN'
      ? 'Dhan 24h session active for today\'s market'
      : 'Authenticated for today\'s market session',
  };
}

export interface BrokerContextType {
  connectedBrokers: BrokerAccount[];
  activeBrokers: BrokerAccount[];
  expiredBrokers: BrokerAccount[];
  isBrokerConnected: boolean;
  isSessionActive: boolean;
  sessionStatus: BrokerSessionStatus;
  hasAngelOne: boolean;
  primaryBroker: string | null;
  activeBrokerSession: BrokerAccount | null;
  isLoadingBrokers: boolean;
  refreshBrokers: () => Promise<void>;
  disconnectBroker: (brokerName: string) => Promise<boolean>;
  validateBrokerSession: (broker: BrokerAccount) => SessionValidityResult;
}

const STORAGE_KEY_BROKERS = 'crucible_connected_brokers_cache';
const BROKER_CHANNEL_NAME = 'crucible_broker_sync_channel';

const BrokerContext = createContext<BrokerContextType | undefined>(undefined);

export function BrokerProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [connectedBrokers, setConnectedBrokers] = useState<BrokerAccount[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem(STORAGE_KEY_BROKERS);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {}
    }
    return [];
  });

  const [isLoadingBrokers, setIsLoadingBrokers] = useState(true);

  const fetchBrokers = useCallback(async () => {
    if (!user) {
      setConnectedBrokers([]);
      setIsLoadingBrokers(false);
      if (typeof window !== 'undefined') {
        try {
          localStorage.removeItem(STORAGE_KEY_BROKERS);
        } catch {}
      }
      return;
    }

    try {
      const res = await fetch('/api/broker', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        const brokersList: BrokerAccount[] = Array.isArray(json.brokers) ? json.brokers : [];
        setConnectedBrokers(brokersList);
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem(STORAGE_KEY_BROKERS, JSON.stringify(brokersList));
          } catch {}
        }
      } else if (res.status === 401) {
        setConnectedBrokers([]);
        if (typeof window !== 'undefined') {
          try {
            localStorage.removeItem(STORAGE_KEY_BROKERS);
          } catch {}
        }
      }
    } catch (err) {
      console.warn('[BrokerContext] Failed to fetch connected brokers:', err);
    } finally {
      setIsLoadingBrokers(false);
    }
  }, [user]);

  // Initial fetch and cross-tab/cross-window broadcast channel sync
  useEffect(() => {
    fetchBrokers();

    let channel: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        channel = new BroadcastChannel(BROKER_CHANNEL_NAME);
        channel.onmessage = (event) => {
          if (event.data?.type === 'BROKER_STATE_UPDATED') {
            fetchBrokers();
          }
        };
      } catch {}
    }

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY_BROKERS) {
        try {
          if (e.newValue) {
            const parsed = JSON.parse(e.newValue);
            if (Array.isArray(parsed)) setConnectedBrokers(parsed);
          }
        } catch {}
      }
    };

    const handleAuthSuccess = () => {
      fetchBrokers();
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('crucible-broker-connected', () => fetchBrokers());
    window.addEventListener('crucible-auth-success', handleAuthSuccess);

    return () => {
      if (channel) channel.close();
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('crucible-broker-connected', () => fetchBrokers());
      window.removeEventListener('crucible-auth-success', handleAuthSuccess);
    };
  }, [fetchBrokers]);

  const disconnectBroker = useCallback(async (brokerName: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/broker?broker_name=${encodeURIComponent(brokerName)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await fetchBrokers();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('crucible-broker-connected'));
          try {
            const ch = new BroadcastChannel(BROKER_CHANNEL_NAME);
            ch.postMessage({ type: 'BROKER_STATE_UPDATED' });
            ch.close();
          } catch {}
        }
        return true;
      }
      return false;
    } catch (err) {
      console.error('[BrokerContext] Disconnect failed:', err);
      return false;
    }
  }, [fetchBrokers]);

  const isBrokerConnected = useMemo(() => {
    return connectedBrokers.some((b) => b.is_active !== false);
  }, [connectedBrokers]);

  const activeBrokers = useMemo(() => {
    return connectedBrokers.filter((b) => {
      if (b.is_active === false) return false;
      const validity = checkBrokerSessionValidity(b);
      return validity.isValid;
    });
  }, [connectedBrokers]);

  const expiredBrokers = useMemo(() => {
    return connectedBrokers.filter((b) => {
      if (b.is_active === false) return false;
      const validity = checkBrokerSessionValidity(b);
      return !validity.isValid;
    });
  }, [connectedBrokers]);

  const isSessionActive = useMemo(() => {
    return activeBrokers.length > 0;
  }, [activeBrokers]);

  const activeBrokerSession = useMemo(() => {
    const priority = ['ANGELONE', 'ANGEL_ONE', 'UPSTOX', 'DHAN', 'ZERODHA', 'KOTAK_NEO', 'SHOONYA', 'ALPACA', 'INTERACTIVE_BROKERS', 'IBKR'];
    // 1. Look for an active broker matching priority first
    for (const code of priority) {
      const found = activeBrokers.find((b) => b.broker_name === code);
      if (found) return found;
    }
    if (activeBrokers.length > 0) return activeBrokers[0];

    // 2. If NO active brokers exist, fall back to top-priority connected broker (which will be expired)
    for (const code of priority) {
      const found = connectedBrokers.find((b) => b.broker_name === code && b.is_active !== false);
      if (found) return found;
    }
    return connectedBrokers.find((b) => b.is_active !== false) || null;
  }, [activeBrokers, connectedBrokers]);

  const primaryBroker = useMemo(() => {
    return activeBrokerSession?.broker_name || null;
  }, [activeBrokerSession]);

  const primaryBrokerValidity = useMemo(() => {
    if (!activeBrokerSession) return null;
    return checkBrokerSessionValidity(activeBrokerSession);
  }, [activeBrokerSession]);

  const sessionStatus = useMemo((): BrokerSessionStatus => {
    if (!isBrokerConnected || !activeBrokerSession) return 'DISCONNECTED';
    return primaryBrokerValidity?.status || 'EXPIRED';
  }, [isBrokerConnected, activeBrokerSession, primaryBrokerValidity]);

  const hasAngelOne = useMemo(() => {
    return connectedBrokers.some(
      (b) => (b.broker_name === 'ANGELONE' || b.broker_name === 'ANGEL_ONE') && b.is_active !== false
    );
  }, [connectedBrokers]);

  return (
    <BrokerContext.Provider
      value={{
        connectedBrokers,
        activeBrokers,
        expiredBrokers,
        isBrokerConnected,
        isSessionActive,
        sessionStatus,
        hasAngelOne,
        primaryBroker,
        activeBrokerSession,
        isLoadingBrokers,
        refreshBrokers: fetchBrokers,
        disconnectBroker,
        validateBrokerSession: checkBrokerSessionValidity,
      }}
    >
      {children}
    </BrokerContext.Provider>
  );
}

export function useBroker() {
  const context = useContext(BrokerContext);
  if (!context) {
    throw new Error('useBroker must be used within a BrokerProvider');
  }
  return context;
}
