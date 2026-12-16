'use client';

import { useState, useEffect } from 'react';
import { Lightbulb, X, Sparkles, TrendingUp, BarChart3 } from 'lucide-react';

interface Insight {
  id: string;
  icon: React.ReactNode;
  text: string;
  action?: string;
}

const INSIGHTS_POOL: Insight[] = [
  {
    id: 'ema-filter',
    icon: <TrendingUp className="w-4 h-4 text-[var(--qp-text)]" />,
    text: 'Adding a 200 EMA trend filter to momentum strategies historically reduced max drawdown by 14% on Nifty intraday charts.',
    action: 'Apply 200 EMA filter',
  },
  {
    id: 'timeframe',
    icon: <BarChart3 className="w-4 h-4 text-qp-emerald" />,
    text: 'Strategies tend to perform 23% better on 15m timeframes vs 5m for Indian markets due to reduced noise.',
    action: 'Switch to 15m',
  },
  {
    id: 'rsi-filter',
    icon: <Sparkles className="w-4 h-4 text-qp-amber" />,
    text: 'RSI filter between 40-60 as an entry zone improved win rate by 8% in recent EMA crossover backtests.',
    action: 'Add RSI zone filter',
  },
  {
    id: 'volume',
    icon: <BarChart3 className="w-4 h-4 text-[var(--qp-text)]" />,
    text: 'Adding volume confirmation (1.5x avg volume) to breakout entries reduced false signals by 31%.',
    action: 'Add volume filter',
  },
  {
    id: 'sl-optimization',
    icon: <TrendingUp className="w-4 h-4 text-qp-rose" />,
    text: 'ATR-based stop losses (1.5x ATR) outperform fixed percentage stops by 18% on volatile instruments like BANKNIFTY.',
    action: 'Use ATR stop loss',
  },
];

export default function AIInsightsCard() {
  const [insights, setInsights] = useState<Insight[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  // Show 2 random insights on mount
  useEffect(() => {
    const shuffled = [...INSIGHTS_POOL].sort(() => Math.random() - 0.5);
    setInsights(shuffled.slice(0, 2));
  }, []);

  const handleDismiss = (id: string) => {
    setDismissed((prev) => new Set([...prev, id]));
  };

  const visibleInsights = insights.filter((i) => !dismissed.has(i.id));

  if (visibleInsights.length === 0) return null;

  return (
    <div className="space-y-2 mt-4">
      <div className="flex items-center gap-1.5 mb-1">
        <Lightbulb className="w-3.5 h-3.5 text-qp-amber" />
        <span className="text-[11px] font-semibold text-qp-text-dim uppercase tracking-wide">
          AI Insights
        </span>
      </div>

      {visibleInsights.map((insight) => (
        <div
          key={insight.id}
          className="glass-card-solid p-3 group hover:border-[var(--qp-border)] transition-smooth"
        >
          <div className="flex items-start gap-2">
            <div className="flex-shrink-0 mt-0.5">{insight.icon}</div>
            <div className="flex-1 min-w-0">
              <p className="text-xs text-qp-text-muted leading-relaxed">{insight.text}</p>
              {insight.action && (
                <button className="mt-2 text-[11px] font-medium text-[var(--qp-text)] hover:text-[var(--qp-text)]/80 transition-colors cursor-pointer">
                  💡 {insight.action}
                </button>
              )}
            </div>
            <button
              onClick={() => handleDismiss(insight.id)}
              className="flex-shrink-0 p-1 rounded text-qp-text-dim hover:text-qp-text hover:bg-qp-card/60 opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
