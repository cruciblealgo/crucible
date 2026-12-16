'use client';

import { useState } from 'react';
import {
  TrendingUp,
  TrendingDown,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  Zap,
  Receipt,
} from 'lucide-react';
import { usePaperTrading } from '@/context/PaperTradingContext';
import { InfoTooltip } from '@/components/ui/InfoTooltip';

function formatINR(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return amount < 0 ? `-${formatted}` : `+${formatted}`;
}

export default function PnLCard() {
  const { openPositions, todayPnl, totalFees, squareOffAll } = usePaperTrading();
  const [killConfirm, setKillConfirm] = useState(false);
  const [feesExpanded, setFeesExpanded] = useState(false);

  const isPositive = todayPnl >= 0;
  const hasOpenPositions = openPositions.length > 0;

  const handleKillSwitch = () => {
    if (!hasOpenPositions) return;

    if (!killConfirm) {
      setKillConfirm(true);
      // Auto-reset after 3 seconds if not confirmed
      setTimeout(() => setKillConfirm(false), 3000);
      return;
    }

    squareOffAll();
    setKillConfirm(false);
  };

  // Aggregate unrealized PnL from open positions
  const unrealizedPnl = openPositions.reduce((sum, p) => sum + (p.pnl ?? 0), 0);

  return (
    <div
      className={`glass-card p-4 transition-all duration-500 ${
        hasOpenPositions
          ? isPositive
            ? 'border-qp-emerald/40'
            : 'border-qp-rose/40'
          : 'border-qp-border'
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <InfoTooltip
          term="Real-Time P&L"
          explanation="Shows your combined unrealized profit/loss across all open paper trading positions. Updates as prices change."
        >
          <span className="text-[11px] font-medium text-qp-text-dim uppercase tracking-wide">
            Real-Time P&L
          </span>
        </InfoTooltip>
        <div className={`p-1.5 rounded-lg ${isPositive ? 'bg-qp-emerald/10' : 'bg-qp-rose/10'}`}>
          {isPositive ? (
            <TrendingUp className="w-4 h-4 text-qp-emerald" />
          ) : (
            <TrendingDown className="w-4 h-4 text-qp-rose" />
          )}
        </div>
      </div>

      {/* PnL Value */}
      <p
        className={`text-xl font-bold font-sans mb-1 transition-colors ${
          isPositive ? 'text-qp-emerald' : 'text-qp-rose'
        }`}
      >
        {formatINR(unrealizedPnl)}
      </p>

      {/* Open positions count */}
      <div className="flex items-center gap-3 mb-3">
        <span className="text-[11px] text-qp-text-dim">
          <span className="text-qp-text font-sans font-semibold">{openPositions.length}</span> open
          position{openPositions.length !== 1 ? 's' : ''}
        </span>
        {todayPnl !== unrealizedPnl && (
          <span className="text-[11px] text-qp-text-dim">
            Today:{' '}
            <span className={`font-sans font-semibold ${todayPnl >= 0 ? 'text-qp-emerald' : 'text-qp-rose'}`}>
              {formatINR(todayPnl)}
            </span>
          </span>
        )}
      </div>

      {/* Fee Breakdown (collapsible) */}
      {totalFees > 0 && (
        <button
          onClick={() => setFeesExpanded(!feesExpanded)}
          className="w-full flex items-center justify-between text-[11px] text-qp-text-dim mb-2 px-2 py-1.5 rounded-lg bg-qp-bg/50 border border-qp-border/30 hover:border-qp-border-hover transition-smooth cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <Receipt className="w-3 h-3" />
            Total Fees Deducted
          </span>
          <span className="flex items-center gap-1">
            <span className="font-sans text-qp-text">₹{totalFees.toFixed(2)}</span>
            {feesExpanded ? (
              <ChevronUp className="w-3 h-3" />
            ) : (
              <ChevronDown className="w-3 h-3" />
            )}
          </span>
        </button>
      )}

      {feesExpanded && totalFees > 0 && (
        <div className="px-2 py-2 mb-2 rounded-lg bg-qp-bg/30 border border-qp-border/20 space-y-1 text-[10px] text-qp-text-dim font-sans">
          <div className="flex justify-between">
            <InfoTooltip term="Slippage" explanation="Simulated market impact — the difference between expected and executed price. Set at 0.05% per trade.">
              <span>Slippage (0.05%)</span>
            </InfoTooltip>
            <span className="text-qp-text">
              ₹{openPositions.reduce((s, p) => s + (p.fees?.slippage ?? 0), 0).toFixed(2)}
            </span>
          </div>
          <div className="flex justify-between">
            <InfoTooltip term="STT" explanation="Securities Transaction Tax — 0.025% charged on the sell side of intraday equity trades by the Indian government.">
              <span>STT (0.025%)</span>
            </InfoTooltip>
            <span className="text-qp-text">
              ₹{openPositions.reduce((s, p) => s + (p.fees?.stt ?? 0), 0).toFixed(2)}
            </span>
          </div>
          <div className="flex justify-between">
            <InfoTooltip term="Exchange Turnover" explanation="Exchange transaction charges — 0.00345% of trade value charged by NSE/BSE on all transactions.">
              <span>Exchange (0.00345%)</span>
            </InfoTooltip>
            <span className="text-qp-text">
              ₹{openPositions.reduce((s, p) => s + (p.fees?.exchangeTurnover ?? 0), 0).toFixed(2)}
            </span>
          </div>
        </div>
      )}

      {/* Emergency Kill Switch */}
      <button
        onClick={handleKillSwitch}
        disabled={!hasOpenPositions}
        className={`w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
          killConfirm
            ? 'bg-qp-rose border border-qp-rose text-white'
            : hasOpenPositions
            ? 'bg-qp-rose/10 border border-qp-rose/40 text-qp-rose hover:bg-qp-rose/20 hover:border-qp-rose/60'
            : 'bg-qp-bg border border-qp-border text-qp-text-dim opacity-50 cursor-not-allowed'
        }`}
      >
        <ShieldAlert className="w-4 h-4" />
        {killConfirm ? (
          <>
            <Zap className="w-3 h-3" />
            Confirm: Close All Positions
          </>
        ) : (
          'Emergency Kill Switch'
        )}
      </button>
    </div>
  );
}
