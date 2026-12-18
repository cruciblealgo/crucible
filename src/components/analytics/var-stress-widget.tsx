'use client';

import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  TrendingDown,
  Activity,
  AlertCircle,
  Flame,
  Zap,
  RefreshCw,
  Sliders,
  CheckCircle2
} from 'lucide-react';

export interface VaRData {
  portfolio_value_inr: number;
  parametric_var: {
    var_1day_lakhs: number;
    var_5day_lakhs: number;
  };
  historical_var: {
    historical_1day_lakhs: number;
    historical_5day_lakhs: number;
  };
}

export default function VaRStressWidget() {
  const [varData, setVarData] = useState<VaRData | null>(null);
  const [gapDownPct, setGapDownPct] = useState<number>(-5.0);
  const [stressResult, setStressResult] = useState<any | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

  const fetchVaRAndStress = async () => {
    setLoading(true);
    try {
      const [varRes, stressRes] = await Promise.all([
        fetch(`${API_BASE}/risk-analytics/var`),
        fetch(`${API_BASE}/risk-analytics/stress-test`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ custom_gap_down_pct: gapDownPct }),
        }),
      ]);

      if (varRes.ok) setVarData(await varRes.json());
      if (stressRes.ok) setStressResult(await stressRes.json());
    } catch {
      setVarData(null);
      setStressResult(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVaRAndStress();
  }, [gapDownPct]);

  const portLakhs = varData ? (varData.portfolio_value_inr / 100000) : 0;
  const sliderLoss = stressResult?.scenarios?.custom_slider_shock?.projected_loss_lakhs || (portLakhs * (Math.abs(gapDownPct) / 100)).toFixed(2);
  const marginCallTriggered = Math.abs(gapDownPct) >= 8.0;

  return (
    <div className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-6">
      {/* Widget Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="p-2 rounded-xl bg-indigo-950/80 border border-indigo-500/30 text-indigo-400">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-100">Real-Time Portfolio VaR &amp; Stress Test Engine</h3>
            <p className="text-xs text-slate-400">99% Confidence Value at Risk &amp; Instantaneous Volatility Shocks</p>
          </div>
        </div>

        <button
          onClick={fetchVaRAndStress}
          disabled={loading}
          className="p-2 rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-300 transition-colors border border-slate-800"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {!varData && !loading ? (
        <div className="p-8 rounded-xl bg-slate-950/60 border border-dashed border-slate-800 text-center space-y-2">
          <div className="w-10 h-10 mx-auto rounded-full bg-indigo-950 border border-indigo-500/30 text-indigo-400 flex items-center justify-center">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <h4 className="text-sm font-bold text-slate-200">Awaiting Active Portfolio Positions</h4>
          <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            Value at Risk (VaR) and volatility stress testing require active deployed strategies or open broker positions. Connect a broker in Settings to stream live risk calculations.
          </p>
        </div>
      ) : varData ? (
        <>
          {/* VaR Gauge Meter & Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Card 1: 99% Parametric VaR */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>99% Parametric VaR (1-Day Max Loss)</span>
                <Activity className="w-4 h-4 text-rose-400" />
              </div>
              <div className="flex items-baseline space-x-2">
                <span className="text-2xl font-bold font-sans text-rose-400">₹{varData.parametric_var?.var_1day_lakhs} Lakhs</span>
                <span className="text-xs text-slate-400 font-sans">(₹{((varData.parametric_var?.var_1day_lakhs || 0) * 100000).toLocaleString('en-IN')})</span>
              </div>
              <div className="flex justify-between text-[11px] text-slate-400 border-t border-slate-800/80 pt-2">
                <span>5-Day Parametric VaR:</span>
                <span className="font-sans font-medium text-slate-200">₹{varData.parametric_var?.var_5day_lakhs} Lakhs</span>
              </div>
            </div>

            {/* Card 2: 99% Historical Empirical VaR */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>99% Historical Empirical VaR</span>
                <TrendingDown className="w-4 h-4 text-amber-400" />
              </div>
              <div className="flex items-baseline space-x-2">
                <span className="text-2xl font-bold font-sans text-amber-400">₹{varData.historical_var?.historical_1day_lakhs} Lakhs</span>
                <span className="text-xs text-slate-400 font-sans">(1,000+ Bars Analyzed)</span>
              </div>
              <div className="flex justify-between text-[11px] text-slate-400 border-t border-slate-800/80 pt-2">
                <span>5-Day Historical VaR:</span>
                <span className="font-sans font-medium text-slate-200">₹{varData.historical_var?.historical_5day_lakhs} Lakhs</span>
              </div>
            </div>
          </div>

          {/* Interactive Stress Test Scenario Slider */}
          <div className="p-5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Sliders className="w-4 h-4 text-zinc-300" />
                <h4 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">Instantaneous Market Shock Simulator</h4>
              </div>
              <span className="font-sans text-xs font-bold text-zinc-300 bg-zinc-900 px-2.5 py-1 rounded border border-zinc-700/60">
                {gapDownPct}% Index Gap Down
              </span>
            </div>

            <div className="space-y-2">
              <input
                type="range"
                min="-15"
                max="-1"
                step="0.5"
                value={gapDownPct}
                onChange={(e) => setGapDownPct(parseFloat(e.target.value))}
                className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-zinc-300"
              />
              <div className="flex justify-between text-[10px] font-sans text-slate-400">
                <span>-1% Minor Gap</span>
                <span>-5% Gap Down</span>
                <span>-10% Lower Circuit</span>
                <span>-15% Extreme Shock</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 flex justify-between items-center text-xs">
                <span className="text-slate-400">Projected Portfolio Loss:</span>
                <span className="font-sans font-bold text-rose-400">₹{sliderLoss} Lakhs</span>
              </div>

              <div className={`p-3 rounded-lg border flex justify-between items-center text-xs ${
                marginCallTriggered
                  ? 'bg-rose-950/80 border-rose-500/50 text-rose-200'
                  : 'bg-emerald-950/50 border-emerald-500/30 text-emerald-300'
              }`}>
                <span>Margin Call Status:</span>
                <span className="font-sans font-bold">
                  {marginCallTriggered ? '⚠️ MARGIN CALL TRIGGERED' : '✓ Margin Safe'}
                </span>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
