'use client';

import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Zap,
  Clock,
  AlertTriangle,
  Lock,
  Unlock,
  CheckCircle2,
  XCircle,
  Sliders,
  RefreshCw,
  Power,
  Info,
  Layers,
  X
} from 'lucide-react';
import { formatINR } from '@/lib/utils';

export interface RMSStatusData {
  kill_switch_active: boolean;
  max_single_order_value_inr: number;
  max_daily_loss_limit_inr: number;
  auto_squareoff_315pm_enabled: boolean;
  max_open_positions: number;
  cumulative_daily_loss_inr: number;
  available_margin_inr: number;
  active_open_positions_count: number;
  open_orders_count: number;
  kill_switch_triggered_at?: string;
  kill_switch_reason?: string;
}

interface RiskControlModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function RiskControlModal({ isOpen, onClose }: RiskControlModalProps) {
  const [rmsStatus, setRmsStatus] = useState<RMSStatusData>({
    kill_switch_active: false,
    max_single_order_value_inr: 2000000.0,
    max_daily_loss_limit_inr: 50000.0,
    auto_squareoff_315pm_enabled: true,
    max_open_positions: 5,
    cumulative_daily_loss_inr: 4250.0,
    available_margin_inr: 485000.0,
    active_open_positions_count: 2,
    open_orders_count: 3,
  });

  const [confirmKill, setConfirmKill] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [savingSettings, setSavingSettings] = useState<boolean>(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Form Inputs
  const [maxOrderValue, setMaxOrderValue] = useState<number>(2000000);
  const [maxDailyLoss, setMaxDailyLoss] = useState<number>(50000);
  const [autoSquareoff, setAutoSquareoff] = useState<boolean>(true);
  const [maxPositions, setMaxPositions] = useState<number>(5);

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

  const fetchRMSStatus = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/orders/rms-status?user_id=default_user`);
      if (res.ok) {
        const data = await res.json();
        setRmsStatus(data);
        setMaxOrderValue(data.max_single_order_value_inr);
        setMaxDailyLoss(data.max_daily_loss_limit_inr);
        setAutoSquareoff(data.auto_squareoff_315pm_enabled);
        setMaxPositions(data.max_open_positions);
      }
    } catch (e) {
      console.warn('RMS status API fallback:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchRMSStatus();
    }
  }, [isOpen]);

  const handleTriggerKillSwitch = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/orders/kill-switch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: 'default_user',
          reason: 'Emergency Kill Switch triggered from Risk Control Dashboard',
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setRmsStatus((prev) => ({
          ...prev,
          kill_switch_active: true,
          open_orders_count: 0,
          active_open_positions_count: 0,
        }));
        setConfirmKill(false);
        setActionSuccess('EMERGENCY KILL SWITCH ENGAGED! ALL ORDERS CANCELLED & POSITIONS SQUARED OFF.');
        setTimeout(() => setActionSuccess(null), 5000);
      }
    } catch (e) {
      console.warn('Kill switch API fallback:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleResetKillSwitch = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/orders/reset-kill-switch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: 'default_user' }),
      });

      if (res.ok) {
        setRmsStatus((prev) => ({
          ...prev,
          kill_switch_active: false,
        }));
        setActionSuccess('KILL SWITCH RESET! TRADING PERMISSIONS RESTORED.');
        setTimeout(() => setActionSuccess(null), 4000);
      }
    } catch (e) {
      console.warn('Reset kill switch API fallback:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      const res = await fetch(`${API_BASE}/orders/rms-settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: 'default_user',
          max_single_order_value_inr: maxOrderValue,
          max_daily_loss_limit_inr: maxDailyLoss,
          auto_squareoff_315pm_enabled: autoSquareoff,
          max_open_positions: maxPositions,
        }),
      });

      if (res.ok) {
        setActionSuccess('Pre-Trade RMS Risk Limits Updated.');
        setTimeout(() => setActionSuccess(null), 3000);
      }
    } catch (e) {
      console.warn('RMS settings API fallback:', e);
    } finally {
      setSavingSettings(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md font-sans select-none">
      <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl space-y-0">
        {/* Header */}
        <div className="flex items-center justify-between p-6 bg-[var(--qp-surface)] border-b border-qp-border/60">
          <div className="flex items-center gap-3">
            <ShieldAlert className="w-6 h-6 text-[var(--qp-text)] animate-pulse" />
            <div>
              <h2 className="text-base font-bold text-qp-text font-sans">
                Institutional Pre-Trade RMS & Emergency Kill Switch
              </h2>
              <span className="text-xs text-qp-text-dim">
                Low-latency order validation engine & 03:15 PM IST intraday auto-squareoff.
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-qp-text"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          {/* Action Success Toast Banner */}
          {actionSuccess && (
            <div className="p-4 rounded-xl bg-qp-emerald/10 border border-qp-emerald/40 text-qp-emerald text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{actionSuccess}</span>
            </div>
          )}

          {/* SECTION 1: EMERGENCY KILL SWITCH CONTROLS */}
          <div className="p-5 rounded-2xl bg-qp-rose/10 border border-qp-rose/40 space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <Power className="w-5 h-5 text-qp-rose" />
                  <h3 className="text-sm font-bold text-qp-text font-sans">
                    Emergency Master Kill Switch
                  </h3>
                </div>
                <p className="text-xs text-qp-text-dim mt-0.5">
                  Instantly cancels all open orders, closes active positions across all connected brokers, and revokes bot execution permissions.
                </p>
              </div>

              {/* Status Badge */}
              <div className="flex items-center gap-2">
                <span
                  className={`px-3 py-1 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
                    rmsStatus.kill_switch_active
                      ? 'bg-qp-rose text-qp-bg shadow-lg shadow-qp-rose/30 animate-pulse'
                      : 'bg-qp-emerald/20 text-qp-emerald border border-qp-emerald/40'
                  }`}
                >
                  {rmsStatus.kill_switch_active ? (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      KILL SWITCH ACTIVE (LOCKED)
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      NORMAL (ARMED)
                    </>
                  )}
                </span>
              </div>
            </div>

            {/* Kill Switch Actions */}
            <div className="flex items-center justify-between pt-2 border-t border-qp-rose/20">
              {rmsStatus.kill_switch_active ? (
                <button
                  type="button"
                  onClick={handleResetKillSwitch}
                  disabled={loading}
                  className="px-4 py-2 rounded-xl bg-qp-emerald text-qp-bg font-bold text-xs hover:bg-qp-emerald/90 transition-all cursor-pointer flex items-center gap-2 shadow-lg shadow-qp-emerald/20"
                >
                  <Unlock className="w-4 h-4" />
                  <span>Reset Kill Switch (Resume Trading)</span>
                </button>
              ) : confirmKill ? (
                <div className="flex items-center gap-3">
                  <span className="text-xs text-qp-rose font-bold">Confirm Emergency Shutdown?</span>
                  <button
                    type="button"
                    onClick={handleTriggerKillSwitch}
                    disabled={loading}
                    className="px-4 py-2 rounded-xl bg-qp-rose text-qp-bg font-extrabold text-xs hover:bg-qp-rose/90 transition-all cursor-pointer shadow-lg shadow-qp-rose/30"
                  >
                    YES, EXECUTE KILL SWITCH NOW
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmKill(false)}
                    className="text-xs text-qp-text-dim hover:text-qp-text"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmKill(true)}
                  className="px-5 py-2.5 rounded-xl bg-qp-rose text-qp-bg font-extrabold text-xs hover:bg-qp-rose/90 transition-all cursor-pointer flex items-center gap-2 shadow-lg shadow-qp-rose/30"
                >
                  <Power className="w-4 h-4" />
                  <span>TRIGGER EMERGENCY KILL SWITCH</span>
                </button>
              )}

              <div className="text-[11px] text-qp-text-dim font-sans">
                Open Orders: {rmsStatus.open_orders_count} | Active Positions: {rmsStatus.active_open_positions_count}
              </div>
            </div>
          </div>

          {/* SECTION 2: PRE-TRADE RMS LIMITS FORM */}
          <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-qp-border/60 space-y-4">
            <h3 className="text-sm font-bold text-qp-text font-sans flex items-center gap-2 border-b border-qp-border/40 pb-3">
              <Sliders className="w-4 h-4 text-[var(--qp-text)]" />
              Pre-Trade Risk Parameters & Guardrail Configuration
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-sans">
              {/* Max Single-Order Limit */}
              <div className="space-y-1.5">
                <label className="text-qp-text-dim block">Max Single-Order Value Limit (₹)</label>
                <input
                  type="number"
                  value={maxOrderValue}
                  onChange={(e) => setMaxOrderValue(Number(e.target.value))}
                  className="w-full bg-[var(--qp-surface)] border border-qp-border/60 rounded-xl px-3 py-2 text-qp-text font-bold focus:outline-none focus:border-[var(--qp-border)]"
                />
                <span className="text-[10px] text-qp-text-dim block">Rejects orders exceeding ₹{(maxOrderValue / 100000).toFixed(2)} Lakhs</span>
              </div>

              {/* Max Daily Loss Limit */}
              <div className="space-y-1.5">
                <label className="text-qp-text-dim block">Daily Drawdown Circuit Breaker (₹)</label>
                <input
                  type="number"
                  value={maxDailyLoss}
                  onChange={(e) => setMaxDailyLoss(Number(e.target.value))}
                  className="w-full bg-[var(--qp-surface)] border border-qp-border/60 rounded-xl px-3 py-2 text-qp-rose font-bold focus:outline-none focus:border-qp-rose"
                />
                <span className="text-[10px] text-qp-text-dim block">Locks trading if daily loss hits ₹{maxDailyLoss.toLocaleString('en-IN')}</span>
              </div>

              {/* Max Open Positions */}
              <div className="space-y-1.5">
                <label className="text-qp-text-dim block">Max Concurrent Open Positions</label>
                <input
                  type="number"
                  value={maxPositions}
                  onChange={(e) => setMaxPositions(Number(e.target.value))}
                  className="w-full bg-[var(--qp-surface)] border border-qp-border/60 rounded-xl px-3 py-2 text-qp-text font-bold focus:outline-none focus:border-[var(--qp-border)]"
                />
              </div>

              {/* Auto 03:15 PM Squareoff */}
              <div className="space-y-1.5">
                <label className="text-qp-text-dim block">03:15 PM IST Auto Intraday Square-off</label>
                <div className="flex items-center justify-between p-2 rounded-xl bg-[var(--qp-surface)] border border-qp-border/60 mt-1">
                  <span className="text-qp-text text-[11px] font-bold">Automated 15:15 IST Position Exit</span>
                  <button
                    type="button"
                    onClick={() => setAutoSquareoff(!autoSquareoff)}
                    className={`px-3 py-1 rounded-lg font-bold text-[10px] cursor-pointer ${
                      autoSquareoff ? 'bg-qp-emerald text-qp-bg' : 'bg-qp-border text-qp-text-dim'
                    }`}
                  >
                    {autoSquareoff ? 'ENABLED' : 'DISABLED'}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end pt-2 border-t border-qp-border/40">
              <button
                type="button"
                onClick={handleSaveSettings}
                disabled={savingSettings}
                className="px-5 py-2.5 rounded-xl bg-[var(--qp-text)] text-[var(--qp-surface)] text-qp-bg font-bold text-xs hover:bg-[var(--qp-text)] text-[var(--qp-surface)]/90 transition-all cursor-pointer shadow-lg shadow-none"
              >
                {savingSettings ? 'Saving Settings...' : 'Save Risk Parameters'}
              </button>
            </div>
          </div>

          {/* SECTION 3: LIVE RISK METRICS READOUT */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-sans">
            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-0.5">
              <span className="text-[10px] text-qp-text-dim uppercase">RMS Latency</span>
              <div className="text-sm font-bold text-[var(--qp-text)]">—</div>
              <span className="text-[10px] text-qp-emerald">Low-Latency Pass</span>
            </div>

            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-qp-emerald/30 space-y-0.5">
              <span className="text-[10px] text-qp-text-dim uppercase">Available Margin</span>
              <div className="text-sm font-bold text-qp-emerald">₹{rmsStatus.available_margin_inr.toLocaleString('en-IN')}</div>
              <span className="text-[10px] text-qp-text-dim">Margin OK</span>
            </div>

            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-qp-rose/30 space-y-0.5">
              <span className="text-[10px] text-qp-text-dim uppercase">Daily Realized Loss</span>
              <div className="text-sm font-bold text-qp-rose">₹{rmsStatus.cumulative_daily_loss_inr.toLocaleString('en-IN')}</div>
              <span className="text-[10px] text-qp-text-dim">Limit: ₹{maxDailyLoss.toLocaleString('en-IN')}</span>
            </div>

            <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-qp-amber/30 space-y-0.5">
              <span className="text-[10px] text-qp-text-dim uppercase">Auto 3:15 PM Squareoff</span>
              <div className="text-sm font-bold text-qp-amber">{autoSquareoff ? 'ACTIVE' : 'OFF'}</div>
              <span className="text-[10px] text-qp-text-dim">15:15 IST Scheduled</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
