'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft, Lock, RefreshCw, Rocket, GitCompare } from 'lucide-react';
import { AnalyticsTearsheetView, TearsheetDataPayload } from '@/components/analytics/TearsheetView';
import DeployStrategyModal from '@/components/strategies/deploy-strategy-modal';
import BacktestCompareView from '@/components/analytics/BacktestCompareView';

interface CustomTearsheetClientFallbackProps {
  strategyId: string;
}

export function CustomTearsheetClientFallback({ strategyId }: CustomTearsheetClientFallbackProps) {
  const [tearsheetData, setTearsheetData] = useState<TearsheetDataPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDeployModalOpen, setIsDeployModalOpen] = useState(false);
  const [activeView, setActiveView] = useState<'tearsheet' | 'compare'>('tearsheet');

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

  const fetchTearsheet = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/strategies/${strategyId}/tearsheet`);
      if (res.ok) {
        const data = await res.json();
        setTearsheetData(data);
      } else {
        setTearsheetData(null);
      }
    } catch (err) {
      console.warn('Tearsheet fetch error:', err);
      setTearsheetData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTearsheet();
  }, [strategyId]);

  return (
    <div className="max-w-7xl mx-auto p-4 lg:p-6 space-y-6 font-sans text-[var(--qp-text)]">
      {/* Navigation Top Header */}
      <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-4 font-sans">
        <Link
          href="/strategies"
          className="text-xs text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] flex items-center gap-1.5 transition-colors font-sans"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Strategy Vault
        </Link>

        <div className="flex items-center gap-2 font-sans">
          <span className="px-2.5 py-1 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] text-xs font-sans flex items-center gap-1">
            <Lock className="w-3.5 h-3.5" />
            {tearsheetData?.sebi_algo_id ? 'Supplied audit identifier (not independently verified)' : 'Audit identifier unavailable'}
          </span>
          <div className="flex items-center gap-1 p-1 bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] rounded-xl">
            <button
              type="button"
              onClick={() => setActiveView('tearsheet')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer font-sans ${
                activeView === 'tearsheet'
                  ? 'bg-sky-500/20 text-sky-600 dark:text-sky-400 border border-sky-500/30'
                  : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] border border-transparent'
              }`}
            >
              Tearsheet
            </button>
            <button
              type="button"
              onClick={() => setActiveView('compare')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer font-sans ${
                activeView === 'compare'
                  ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                  : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] border border-transparent'
              }`}
            >
              <GitCompare className="w-3.5 h-3.5" />
              Compare
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsDeployModalOpen(true)}
            className="px-4 py-2 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs transition-colors cursor-pointer flex items-center gap-1.5 font-sans"
          >
            <Rocket className="w-4 h-4" />
            Deploy Strategy
          </button>
          <button
            type="button"
            onClick={fetchTearsheet}
            className="p-2 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] cursor-pointer transition-all"
            title="Refresh Diagnostics"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {activeView === 'tearsheet' ? (
        <AnalyticsTearsheetView tearsheetData={tearsheetData} loading={loading} />
      ) : (
        <BacktestCompareView
          strategyId={strategyId}
          baseStrategyConfig={{
            strategy_name: tearsheetData?.strategy_name || `Strategy ${strategyId}`,
            symbol: tearsheetData?.symbol || 'NIFTY50',
            timeframe: tearsheetData?.timeframe || '5m',
          }}
        />
      )}

      <DeployStrategyModal
        strategyId={strategyId}
        strategyName={tearsheetData?.strategy_name || `Strategy #${strategyId}`}
        isOpen={isDeployModalOpen}
        onClose={() => setIsDeployModalOpen(false)}
      />
    </div>
  );
}
