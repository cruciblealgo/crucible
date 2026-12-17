'use client';

import {
  FileText,
  ClipboardList,
  BarChart3,
  ArrowUpRight,
  ArrowDownRight,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Target,
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { useDashboard } from '@/components/providers/DashboardContext';
import { usePaperTrading, type PaperOrder } from '@/context/PaperTradingContext';
import { useApp } from '@/context/AppContext';

/* ═══════════════════════════════════════════ */
/*  Active Paper Orders (live from context)    */
/* ═══════════════════════════════════════════ */

function ActiveOrders() {
  const { positions } = usePaperTrading();

  // Show most recent first, open positions at top
  const sorted = [...positions].sort((a, b) => {
    if (a.status === 'OPEN' && b.status !== 'OPEN') return -1;
    if (a.status !== 'OPEN' && b.status === 'OPEN') return 1;
    return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
  });

  if (sorted.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-qp-text-dim">
        <ClipboardList className="w-8 h-8 mb-3 opacity-40" />
        <p className="text-sm">No paper trades yet</p>
        <p className="text-xs mt-1">Execute a buy or sell from the Strategy Control Tower</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-qp-border">
            <th className="text-left py-2.5 px-3 text-qp-text-dim font-medium">Time</th>
            <th className="text-left py-2.5 px-3 text-qp-text-dim font-medium">Symbol</th>
            <th className="text-left py-2.5 px-3 text-qp-text-dim font-medium">Side</th>
            <th className="text-right py-2.5 px-3 text-qp-text-dim font-medium">Qty</th>
            <th className="text-right py-2.5 px-3 text-qp-text-dim font-medium">Entry</th>
            <th className="text-right py-2.5 px-3 text-qp-text-dim font-medium">LTP</th>
            <th className="text-right py-2.5 px-3 text-qp-text-dim font-medium">
              <InfoTooltip
                term="P&L"
                explanation="Profit and Loss — the unrealized gain or loss on this position based on the current Last Traded Price, net of fees (slippage + STT + exchange charges)."
              >
                <span className="text-qp-text-dim font-medium">P&L</span>
              </InfoTooltip>
            </th>
            <th className="text-right py-2.5 px-3 text-qp-text-dim font-medium">Fees</th>
            <th className="text-center py-2.5 px-3 text-qp-text-dim font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, 20).map((order) => (
            <OrderRow key={order.id} order={order} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OrderRow({ order }: { order: PaperOrder }) {
  const timeStr = new Date(order.timestamp).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const statusConfig: Record<string, { icon: React.ReactNode; classes: string }> = {
    OPEN: {
      icon: <CheckCircle2 className="w-3 h-3" />,
      classes: 'bg-zinc-800/50 text-[var(--qp-text)]',
    },
    CLOSED: {
      icon: <XCircle className="w-3 h-3" />,
      classes: 'bg-qp-text-dim/10 text-qp-text-dim',
    },
    'SL-HIT': {
      icon: <AlertCircle className="w-3 h-3" />,
      classes: 'bg-qp-rose/10 text-qp-rose',
    },
    'TP-HIT': {
      icon: <Target className="w-3 h-3" />,
      classes: 'bg-qp-emerald/10 text-qp-emerald',
    },
  };

  const sc = statusConfig[order.status] ?? statusConfig['CLOSED'];

  return (
    <tr className="border-b border-qp-border/30 hover:bg-qp-card/40 transition-fast">
      <td className="py-2.5 px-3 font-sans text-qp-text-dim">{timeStr}</td>
      <td className="py-2.5 px-3 font-medium text-qp-text">{order.symbol}</td>
      <td className="py-2.5 px-3">
        <span
          className={`inline-flex items-center gap-1 font-semibold ${
            order.side === 'BUY' ? 'text-qp-emerald' : 'text-qp-rose'
          }`}
        >
          {order.side === 'BUY' ? (
            <ArrowUpRight className="w-3 h-3" />
          ) : (
            <ArrowDownRight className="w-3 h-3" />
          )}
          {order.side}
        </span>
      </td>
      <td className="py-2.5 px-3 text-right font-sans text-qp-text">{order.qty}</td>
      <td className="py-2.5 px-3 text-right font-sans text-qp-text">
        ₹{order.executedPrice.toLocaleString('en-IN')}
      </td>
      <td className="py-2.5 px-3 text-right font-sans text-qp-text">
        ₹{order.currentPrice.toLocaleString('en-IN')}
      </td>
      <td
        className={`py-2.5 px-3 text-right font-sans font-semibold ${
          order.pnl >= 0 ? 'text-qp-emerald' : 'text-qp-rose'
        }`}
      >
        {order.pnl >= 0 ? '+' : ''}₹{order.pnl.toFixed(2)}
      </td>
      <td className="py-2.5 px-3 text-right font-sans text-qp-text-dim">
        ₹{order.fees.total.toFixed(2)}
      </td>
      <td className="py-2.5 px-3 text-center">
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${sc.classes}`}
        >
          {sc.icon}
          {order.status}
        </span>
      </td>
    </tr>
  );
}

/* ═══════════════════════════════════════════ */
/*  Execution Logs (live + mock combined)      */
/* ═══════════════════════════════════════════ */

function ExecutionLogs() {
  const { mode } = useDashboard();
  const { positions } = usePaperTrading();

  // Generate log entries from real positions
  const logs = positions
    .slice()
    .reverse()
    .slice(0, 15)
    .map((p) => {
      const time = new Date(p.timestamp).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        fractionalSecondDigits: 3,
      });
      const level = p.status === 'SL-HIT' ? 'ERROR' : p.status === 'CLOSED' ? 'WARN' : 'INFO';
      const message =
        p.status === 'SL-HIT'
          ? `Stop-loss triggered: ${p.symbol} closed at ₹${p.currentPrice.toFixed(2)} (PnL: ₹${p.pnl.toFixed(2)})`
          : p.status === 'TP-HIT'
          ? `Target hit: ${p.symbol} closed at ₹${p.currentPrice.toFixed(2)} (PnL: +₹${p.pnl.toFixed(2)})`
          : p.status === 'CLOSED'
          ? `Position squared off: ${p.side} ${p.qty}x ${p.symbol} (PnL: ₹${p.pnl.toFixed(2)})`
          : `Order executed: ${p.side} ${p.qty}x ${p.symbol} @ ₹${p.executedPrice.toFixed(2)}`;

      const raw = JSON.stringify(
        {
          action: p.side,
          symbol: p.symbol,
          qty: p.qty,
          price: p.executedPrice,
          slippage: p.fees.slippage,
          stt: p.fees.stt,
          exchange_charges: p.fees.exchangeTurnover,
          status: p.status,
          pnl: p.pnl,
          ts: new Date(p.timestamp).getTime(),
        },
        null,
        2
      );

      return { id: p.id, time, level, message, raw };
    });

  if (logs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-qp-text-dim">
        <FileText className="w-8 h-8 mb-3 opacity-40" />
        <p className="text-sm">No execution logs yet</p>
        <p className="text-xs mt-1">Trade executions will appear here in real-time</p>
      </div>
    );
  }

  return (
    <div className="space-y-1.5 max-h-[300px] overflow-y-auto">
      {logs.map((log) => (
        <div key={log.id} className="group">
          <div
            className={`flex items-start gap-2 px-3 py-2 rounded-lg hover:bg-qp-card/40 transition-fast ${
              log.level === 'ERROR'
                ? 'border-l-2 border-qp-rose'
                : log.level === 'WARN'
                ? 'border-l-2 border-qp-amber'
                : 'border-l-2 border-transparent'
            }`}
          >
            <span className="text-[10px] font-sans text-qp-text-dim flex-shrink-0 min-w-[95px]">
              {log.time}
            </span>
            <span
              className={`text-[10px] font-sans font-semibold flex-shrink-0 min-w-[40px] ${
                log.level === 'ERROR'
                  ? 'text-qp-rose'
                  : log.level === 'WARN'
                  ? 'text-qp-amber'
                  : 'text-qp-emerald'
              }`}
            >
              {log.level}
            </span>
            <div className="flex-1 min-w-0">
              {mode === 'simple' ? (
                <p className="text-xs text-qp-text-muted leading-relaxed">{log.message}</p>
              ) : (
                <pre className="text-[10px] font-mono text-qp-text-dim whitespace-pre-wrap break-all leading-relaxed">
                  {log.raw}
                </pre>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ═══════════════════════════════════════════ */
/*  Backtest Reports (Live from session)       */
/* ═══════════════════════════════════════════ */

function BacktestReports() {
  const { backtestResults } = useApp();

  if (!backtestResults) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-qp-text-dim">
        <BarChart3 className="w-8 h-8 mb-3 opacity-40" />
        <p className="text-sm">No backtest execution records</p>
        <p className="text-xs mt-1">Run a backtest in the AI Strategy Builder to generate authentic reports</p>
      </div>
    );
  }

  const res = backtestResults as any;
  const metrics = res.metrics || {};
  const totalReturn = typeof metrics.totalReturn === 'number' ? `${metrics.totalReturn >= 0 ? '+' : ''}${metrics.totalReturn}%` : (res.total_return_pct ? `${res.total_return_pct >= 0 ? '+' : ''}${res.total_return_pct}%` : '—');
  const sharpe = metrics.sharpeRatio ?? res.sharpe_ratio ?? '—';
  const maxDD = metrics.maxDrawdown ? `${metrics.maxDrawdown}%` : (res.max_drawdown_pct ? `${res.max_drawdown_pct}%` : '—');
  const winRate = metrics.winRate ? `${metrics.winRate}%` : (res.win_rate_pct ? `${res.win_rate_pct}%` : '—');
  const trades = metrics.totalTrades ?? res.trades?.length ?? 0;
  const profitFactor = metrics.profitFactor ?? res.profit_factor ?? '—';

  return (
    <div className="glass-card-solid p-4">
      <div className="flex items-start justify-between mb-3">
        <div>
          <h4 className="text-sm font-semibold text-qp-text">{res.strategyName || res.symbol || 'Executed Strategy'}</h4>
          <p className="text-[10px] text-qp-text-dim mt-0.5">{res.timeframe || 'Active Session'}</p>
        </div>
        <span className="text-lg font-bold font-sans text-qp-emerald">{totalReturn}</span>
      </div>

      <div className="grid grid-cols-3 gap-3 p-2 bg-qp-bg/50 rounded-lg border border-qp-border/30">
        <div>
          <p className="text-[9px] text-qp-text-dim">
            <InfoTooltip
              term="Sharpe Ratio"
              explanation="Measures return generated per unit of risk. Scores above 1.5 indicate strong risk-adjusted performance."
            >
              <span className="text-[9px] text-qp-text-dim">Sharpe</span>
            </InfoTooltip>
          </p>
          <p className="text-sm font-semibold font-sans text-[var(--qp-text)]">{sharpe}</p>
        </div>
        <div>
          <p className="text-[9px] text-qp-text-dim">
            <InfoTooltip
              term="Max Drawdown"
              explanation="Largest peak-to-trough decline. Lower is better — it means the strategy held up well during market downturns."
            >
              <span className="text-[9px] text-qp-text-dim">Max DD</span>
            </InfoTooltip>
          </p>
          <p className="text-sm font-semibold font-sans text-qp-rose">{maxDD}</p>
        </div>
        <div>
          <p className="text-[9px] text-qp-text-dim">
            <InfoTooltip
              term="Profit Factor"
              explanation="Ratio of gross profits to gross losses. A value above 1.5 is considered good. Above 2.0 is excellent."
            >
              <span className="text-[9px] text-qp-text-dim">Profit Factor</span>
            </InfoTooltip>
          </p>
          <p className="text-sm font-semibold font-sans text-qp-emerald">{profitFactor}</p>
        </div>
      </div>

      <div className="flex items-center justify-between mt-3 text-[11px] text-qp-text-dim">
        <span>
          Win Rate: <span className="text-qp-text font-sans">{winRate}</span>
        </span>
        <span>
          Trades: <span className="text-qp-text font-sans">{trades}</span>
        </span>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════ */
/*  Main Export                                */
/* ═══════════════════════════════════════════ */

export default function OrdersAndLogs() {
  const { openPositions } = usePaperTrading();

  return (
    <div className="glass-card p-4 flex flex-col h-full">
      <Tabs defaultValue="orders" className="flex-1 flex flex-col">
        <TabsList className="w-full bg-qp-bg rounded-lg p-1 border border-qp-border mb-3 h-auto flex">
          <TabsTrigger
            value="orders"
            className="flex-1 text-xs py-2 rounded-md data-[state=active]:bg-qp-card data-[state=active]:text-[var(--qp-text)] data-[state=active]:shadow-sm text-qp-text-dim cursor-pointer"
          >
            <ClipboardList className="w-3.5 h-3.5 mr-1.5" />
            Active Orders
            {openPositions.length > 0 && (
              <span className="ml-1.5 bg-zinc-800/60 text-[var(--qp-text)] text-[10px] font-sans px-1.5 py-0.5 rounded-full">
                {openPositions.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger
            value="logs"
            className="flex-1 text-xs py-2 rounded-md data-[state=active]:bg-qp-card data-[state=active]:text-[var(--qp-text)] data-[state=active]:shadow-sm text-qp-text-dim cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 mr-1.5" />
            Execution Logs
          </TabsTrigger>
          <TabsTrigger
            value="backtest"
            className="flex-1 text-xs py-2 rounded-md data-[state=active]:bg-qp-card data-[state=active]:text-[var(--qp-text)] data-[state=active]:shadow-sm text-qp-text-dim cursor-pointer"
          >
            <BarChart3 className="w-3.5 h-3.5 mr-1.5" />
            Backtest Reports
          </TabsTrigger>
        </TabsList>

        <div className="flex-1 overflow-y-auto">
          <TabsContent value="orders" className="mt-0">
            <ActiveOrders />
          </TabsContent>
          <TabsContent value="logs" className="mt-0">
            <ExecutionLogs />
          </TabsContent>
          <TabsContent value="backtest" className="mt-0">
            <BacktestReports />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
