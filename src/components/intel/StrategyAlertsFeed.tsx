'use client';

import React from 'react';
import { AlertTriangle, Activity, TrendingDown, Eye, CheckCircle } from 'lucide-react';

export interface Alert {
  id: string;
  strategy_id?: string;
  symbol?: string;
  alert_type: string;
  severity: string;
  title: string;
  description?: string;
  message?: string;
  is_read: boolean;
  created_at: string;
}

const alertIcons: Record<string, React.ReactNode> = {
  OI_BUILDUP_AT_STRIKE: <Eye className="w-3.5 h-3.5" />,
  PCR_EXTREME: <Activity className="w-3.5 h-3.5" />,
  FII_FLOW_REVERSAL: <TrendingDown className="w-3.5 h-3.5" />,
  VIX_SPIKE: <AlertTriangle className="w-3.5 h-3.5" />,
};

const severityStyles: Record<string, string> = {
  CRITICAL: 'border-l-rose-500 bg-rose-500/5',
  WARNING: 'border-l-amber-500 bg-amber-500/5',
  INFO: 'border-l-zinc-400 bg-zinc-200 text-zinc-900/5',
};

const severityBadge: Record<string, string> = {
  CRITICAL: 'bg-rose-500/20 text-rose-600 dark:text-rose-400',
  WARNING: 'bg-amber-500/20 text-amber-600 dark:text-amber-400',
  INFO: 'bg-zinc-800/60 text-zinc-400 dark:text-zinc-300',
};

export function StrategyAlertsFeed({
  alerts,
  onRefresh,
}: {
  alerts: Alert[];
  onRefresh?: () => void;
}) {
  async function markRead(alertId: string) {
    try {
      await fetch(`/api/intel?endpoint=alerts/${alertId}/read`, { method: 'PATCH' });
      onRefresh?.();
    } catch (err) {
      console.error('[Alerts] Mark read error:', err);
    }
  }

  if (!alerts.length) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <CheckCircle className="w-8 h-8 text-emerald-500/50 mb-3" />
        <p className="text-sm text-[var(--qp-text-muted)]">No active alerts</p>
        <p className="text-[11px] text-[var(--qp-text-dim)] mt-1">
          Alerts fire when market conditions conflict with your positions
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2 max-h-[460px] overflow-y-auto custom-scrollbar pr-1">
      {alerts.map((alert) => {
        const timeAgo = getTimeAgo(alert.created_at);

        return (
          <div
            key={alert.id}
            className={`p-3 rounded-lg border-l-[3px] border border-[var(--qp-border)] transition-all ${
              severityStyles[alert.severity] || severityStyles.INFO
            } ${alert.is_read ? 'opacity-60' : ''}`}
          >
            <div className="flex items-start gap-2">
              <span className={`mt-0.5 ${
                alert.severity === 'CRITICAL' ? 'text-rose-500' :
                alert.severity === 'WARNING' ? 'text-amber-500' : 'text-zinc-400'
              }`}>
                {alertIcons[alert.alert_type] || <Activity className="w-3.5 h-3.5" />}
              </span>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className={`px-1.5 py-0.5 rounded text-[8px] font-bold uppercase ${
                    severityBadge[alert.severity] || severityBadge.INFO
                  }`}>
                    {alert.severity}
                  </span>
                  <span className="text-[9px] text-[var(--qp-text-dim)] font-sans">{timeAgo}</span>
                </div>

                <h4 className="text-xs font-semibold text-[var(--qp-text)] leading-tight">{alert.title}</h4>
                <p className="text-[10px] text-[var(--qp-text-muted)] mt-1 leading-relaxed">{alert.description}</p>

                {alert.strategy_id && (
                  <span className="inline-block mt-1.5 px-1.5 py-0.5 rounded text-[8px] font-sans bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text-dim)]">
                    {alert.strategy_id.slice(0, 8)}
                  </span>
                )}
              </div>

              {!alert.is_read && (
                <button
                  onClick={() => markRead(alert.id)}
                  className="p-1 rounded hover:bg-[var(--qp-surface)] text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition shrink-0"
                  title="Mark as read"
                >
                  <CheckCircle className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function getTimeAgo(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffMs = now - then;
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  return `${diffDays}d ago`;
}
