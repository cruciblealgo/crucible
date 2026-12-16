'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { isSelfHosted } from '@/lib/self-hosted';

const DISMISS_KEY = 'crucible_oss_onboarding_dismissed_v1';

export function SelfHostedOnboardingBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isSelfHosted()) return;
    try {
      if (localStorage.getItem(DISMISS_KEY) === '1') return;
    } catch {
      // ignore storage errors
    }

    let cancelled = false;
    fetch('/api/broker', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const connections = Array.isArray(data?.connections)
          ? data.connections
          : Array.isArray(data?.brokers)
            ? data.brokers
            : Array.isArray(data?.data)
              ? data.data
              : [];
        const hasConfiguredBroker = connections.some(
          (c: any) => c?.connected || c?.is_active || c?.status === 'CONNECTED'
        );
        if (!hasConfiguredBroker) {
          setVisible(true);
        }
      })
      .catch(() => {
        if (!cancelled) setVisible(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (!visible) return null;

  const handleDismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore
    }
  };

  return (
    <div
      role="region"
      aria-label="Crucible Community Edition onboarding"
      className="w-full border-b border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-100 backdrop-blur-sm"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
            SELF-HOSTED · PAPER MODE
          </span>
          <span>
            Welcome to <strong>Crucible Community Edition</strong>. All 23 MCP tools and quant engines are unlocked locally.
            Connect a broker API key (Paper Trading enabled by default) to start testing strategies.
          </span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/settings/brokers"
            className="rounded-md bg-amber-500 px-3 py-1 font-medium text-zinc-950 transition hover:bg-amber-400"
          >
            Configure Broker in Settings
          </Link>
          <a
            href="https://github.com/groomingforguys-ux/crucible/blob/main/docs/GETTING_STARTED.md"
            target="_blank"
            rel="noreferrer"
            className="text-amber-300 underline underline-offset-2 hover:text-amber-200"
          >
            Self-Hosting Docs
          </a>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss onboarding banner"
            className="ml-1 rounded px-1.5 py-0.5 text-amber-300/80 hover:bg-amber-500/20 hover:text-amber-100"
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  );
}
