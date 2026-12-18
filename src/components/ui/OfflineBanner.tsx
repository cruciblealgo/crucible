'use client';

import React, { useState, useEffect } from 'react';
import { WifiOff, Wifi, RefreshCw, X } from 'lucide-react';

export function OfflineBanner() {
  const [isOffline, setIsOffline] = useState(false);
  const [justReconnected, setJustReconnected] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOffline = () => {
      setIsOffline(true);
      setJustReconnected(false);
    };

    const handleOnline = () => {
      setIsOffline(false);
      setJustReconnected(true);
      const timer = setTimeout(() => setJustReconnected(false), 3500);
      return () => clearTimeout(timer);
    };

    if (!navigator.onLine) {
      setIsOffline(true);
    }

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  if (!isOffline && !justReconnected) return null;

  return (
    <div
      className={`fixed top-0 left-0 right-0 z-50 p-2.5 text-xs font-sans select-none flex items-center justify-between shadow-2xl transition-all animate-in slide-in-from-top-full duration-300 ${
        isOffline
          ? 'bg-qp-rose text-white border-b border-white/20'
          : 'bg-qp-emerald text-qp-bg border-b border-black/20 font-bold'
      }`}
    >
      <div className="max-w-7xl mx-auto w-full flex items-center justify-between px-4">
        <div className="flex items-center gap-2">
          {isOffline ? (
            <>
              <WifiOff className="w-4 h-4 animate-pulse" />
              <span>
                <strong>No Internet Connection:</strong> Real-time broker WebSocket streams &amp; live order routing are suspended.
              </span>
            </>
          ) : (
            <>
              <Wifi className="w-4 h-4" />
              <span>
                <strong>Connection Re-established:</strong> Reconnected to Crucible execution cluster &amp; market feeds.
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isOffline && (
            <button
              onClick={() => window.location.reload()}
              className="px-2.5 py-1 rounded bg-black/30 hover:bg-black/50 text-white text-[11px] font-bold transition flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" /> Reconnect
            </button>
          )}
          <button
            onClick={() => {
              setIsOffline(false);
              setJustReconnected(false);
            }}
            className="p-1 hover:bg-black/20 rounded transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default OfflineBanner;
