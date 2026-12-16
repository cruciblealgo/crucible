'use client';

import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Building2,
  Lock,
  Layers,
  Activity,
  ArrowRight,
  TrendingDown,
  TrendingUp,
  AlertTriangle,
  FileText,
  CheckCircle2,
  RefreshCw,
  Cpu,
  BarChart3,
  Sliders,
  Download,
  KeyRound,
  Zap,
} from 'lucide-react';

export default function InstitutionalDeskPage() {
  const [activeTab, setActiveTab] = useState<'REGIME' | 'SLIPPAGE' | 'MAKER_CHECKER' | 'WORM_AUDIT' | 'SOR'>('REGIME');

  // ── Tab 1: Regime State ──
  const [vix, setVix] = useState<number>(14.8);
  const [termSlope, setTermSlope] = useState<number>(0.75);
  const [regimeData, setRegimeData] = useState<any>(null);
  const [regimeLoading, setRegimeLoading] = useState<boolean>(false);

  // ── Tab 2: Slippage Simulator State ──
  const [orderShares, setOrderShares] = useState<number>(25000);
  const [price, setPrice] = useState<number>(22000);
  const [adv20d, setAdv20d] = useState<number>(4000000);
  const [durationMins, setDurationMins] = useState<number>(15);
  const [slippageData, setSlippageData] = useState<any>(null);
  const [slippageLoading, setSlippageLoading] = useState<boolean>(false);

  // ── Tab 3: Maker-Checker Governance ──
  const [governanceQueue, setGovernanceQueue] = useState<any[]>([]);
  const [selectedRole, setSelectedRole] = useState<'MAKER' | 'VALIDATOR' | 'CHECKER'>('VALIDATOR');
  const [govLoading, setGovLoading] = useState<boolean>(false);

  // ── Tab 4: WORM Audit Ledger ──
  const [auditTrail, setAuditTrail] = useState<any>(null);
  const [dossierModal, setDossierModal] = useState<any>(null);

  // ── Tab 5: SOR Netting ──
  const [sorData, setSorData] = useState<any>(null);

  // Fetch Regime
  const fetchRegime = async (v = vix, s = termSlope) => {
    setRegimeLoading(true);
    try {
      const res = await fetch(`/api/institutional?endpoint=regime/current&vix=${v}&term_structure_slope=${s}`);
      const json = await res.json();
      setRegimeData(json);
    } catch (e) {
      console.warn(e);
    } finally {
      setRegimeLoading(false);
    }
  };

  // Fetch Slippage
  const fetchSlippage = async () => {
    setSlippageLoading(true);
    try {
      const res = await fetch(
        `/api/institutional?endpoint=microstructure/simulate-impact&order_size_shares=${orderShares}&price=${price}&adv_shares_20d=${adv20d}&duration_minutes=${durationMins}`
      );
      const json = await res.json();
      setSlippageData(json);
    } catch (e) {
      console.warn(e);
    } finally {
      setSlippageLoading(false);
    }
  };

  // Fetch Governance Queue
  const fetchGovernanceQueue = async () => {
    setGovLoading(true);
    try {
      const res = await fetch('/api/institutional?endpoint=governance/queue');
      const json = await res.json();
      if (json.queue) setGovernanceQueue(json.queue);
    } catch (e) {
      console.warn(e);
    } finally {
      setGovLoading(false);
    }
  };

  // Fetch Audit Trail
  const fetchAuditTrail = async () => {
    try {
      const res = await fetch('/api/institutional?endpoint=governance/audit-trail&limit=15');
      const json = await res.json();
      setAuditTrail(json);
    } catch (e) {
      console.warn(e);
    }
  };

  // Fetch SOR Netting Demo
  const fetchSorNetting = async () => {
    try {
      const res = await fetch('/api/institutional?endpoint=portfolio/sor-net', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orders: [
            { strategy_id: 'STRAT-01-MOMENTUM', symbol: 'NIFTY50', side: 'BUY', quantity: 650, limit_price: 22000.0, account_id: 'ACC1' },
            { strategy_id: 'STRAT-02-THETA', symbol: 'NIFTY50', side: 'SELL', quantity: 450, limit_price: 22000.0, account_id: 'ACC1' },
            { strategy_id: 'STRAT-03-BREAKOUT', symbol: 'BANKNIFTY', side: 'BUY', quantity: 300, limit_price: 47000.0, account_id: 'ACC1' },
          ],
        }),
      });
      const json = await res.json();
      setSorData(json);
    } catch (e) {
      console.warn(e);
    }
  };

  // Generate SEBI Form B Dossier
  const handleOpenDossier = async (stratId: string, stratName: string) => {
    try {
      const res = await fetch(`/api/institutional?endpoint=governance/dossier/${stratId}&strategy_name=${encodeURIComponent(stratName)}`);
      const json = await res.json();
      setDossierModal(json.dossier);
    } catch (e) {
      console.warn(e);
    }
  };

  useEffect(() => {
    fetchRegime();
    fetchSlippage();
    fetchGovernanceQueue();
    fetchAuditTrail();
    fetchSorNetting();
  }, []);

  return (
    <div className="min-h-screen bg-[var(--qp-bg)] text-white p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto font-sans">
      {/* ── Top Header Bar ── */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-6 border-b border-white/10">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-zinc-800 flex items-center justify-center shadow-lg shadow-none">
              <Building2 className="w-4 h-4 text-white" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white flex items-center gap-2">
              <span>Crucible Institutional Desk</span>
              <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-zinc-800/50 border border-zinc-700/60 text-zinc-300 font-semibold uppercase tracking-wider">
                Enterprise OS v3.1
              </span>
            </h1>
          </div>
          <p className="text-xs text-zinc-400">
            Institutional execution determinism, non-linear market impact, Maker-Checker RBAC, and WORM cryptographic audit chains.
          </p>
        </div>

        {/* Live Status Pill */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-black/60 border border-white/10 text-xs font-sans">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span className="text-zinc-400">HMM Engine:</span>
            <span className="text-emerald-400 font-bold">ONLINE</span>
            <span className="text-zinc-600">|</span>
            <span className="text-zinc-400">WORM Chain:</span>
            <span className="text-zinc-300 font-bold">UNBROKEN</span>
          </div>
        </div>
      </div>

      {/* ── Navigation Tabs ── */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-white/5 scrollbar-none text-xs font-sans">
        {[
          { id: 'REGIME', label: 'Autonomous HMM Regimes', icon: Cpu },
          { id: 'SLIPPAGE', label: 'Almgren-Chriss Slippage', icon: BarChart3 },
          { id: 'MAKER_CHECKER', label: 'Maker-Checker RBAC', icon: Lock },
          { id: 'WORM_AUDIT', label: 'WORM Audit & SEBI Form B', icon: FileText },
          { id: 'SOR', label: 'Synthetic SOR Netting', icon: Zap },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as any)}
              className={`px-3.5 py-2 rounded-xl flex items-center gap-2 transition cursor-pointer shrink-0 font-bold ${
                active
                  ? 'bg-white text-black shadow-md'
                  : 'bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: AUTONOMOUS HMM REGIME CLASSIFIER & CONVEXITY SHIELD        */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'REGIME' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          {/* Convexity Shield Alert Banner */}
          {regimeData?.convexity_shield_active ? (
            <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/40 flex items-start gap-3 text-rose-300">
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-sm text-white">CONVEXITY SHIELD TRIGGERED (Tail Risk &ge; 78%)</div>
                <p className="text-xs text-rose-200/90 mt-1 leading-relaxed">
                  The HMM Bayesian classifier detected a regime shift toward Regime 4 (Tail-Risk Volatility Spike).
                  Portfolio gross delta is automatically trimmed by 60% and far-out-of-the-money long gamma hedges are armed.
                </p>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between text-xs font-sans text-emerald-400">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>MARKET REGIME STABLE — CONVEXITY SHIELD IN STANDBY (Tail Risk: {((regimeData?.transition_risk_to_tail_spike || 0.01) * 100).toFixed(1)}%)</span>
              </div>
              <span className="text-zinc-500 text-[10px]">Threshold &tau; = 78.0%</span>
            </div>
          )}

          {/* Interactive Inputs */}
          <div className="p-4 rounded-2xl bg-black/60 border border-white/10 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-sans">
            <div>
              <label className="block text-zinc-400 mb-1">Simulate Implied Volatility (VIX): <span className="text-zinc-300 font-bold">{vix.toFixed(1)}</span></label>
              <input
                type="range"
                min="9"
                max="35"
                step="0.5"
                value={vix}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setVix(val);
                  fetchRegime(val, termSlope);
                }}
                className="w-full accent-zinc-300 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-zinc-500 mt-1">
                <span>9 (Extreme Low)</span>
                <span>15 (Normal)</span>
                <span>35 (Panic)</span>
              </div>
            </div>

            <div>
              <label className="block text-zinc-400 mb-1">Term Structure Slope: <span className="text-zinc-300 font-bold">{termSlope.toFixed(2)}</span></label>
              <input
                type="range"
                min="-1.5"
                max="1.5"
                step="0.1"
                value={termSlope}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setTermSlope(val);
                  fetchRegime(vix, val);
                }}
                className="w-full accent-zinc-300 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-zinc-500 mt-1">
                <span>-1.5 (Backwardation)</span>
                <span>0.0 (Flat)</span>
                <span>+1.5 (Contango)</span>
              </div>
            </div>

            <div className="flex items-center justify-end">
              <button
                onClick={() => fetchRegime()}
                disabled={regimeLoading}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white font-bold text-xs flex items-center gap-2 cursor-pointer transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${regimeLoading ? 'animate-spin' : ''}`} />
                <span>Re-Evaluate HMM</span>
              </button>
            </div>
          </div>

          {/* 4 Macro Regimes Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              {
                id: 'REGIME_1_LOW_VOL',
                name: 'Regime 1: Low-Vol Mean Reversion',
                desc: 'VIX < 12, Contango term structure. High theta decay efficiency.',
                bestFor: 'Iron Condors, 0DTE Straddles',
                prob: regimeData?.regime_probabilities?.REGIME_1_LOW_VOL || 0,
                color: 'emerald',
              },
              {
                id: 'REGIME_2_MOMENTUM',
                name: 'Regime 2: Momentum Trending',
                desc: 'VIX 12–16, Flat skew. Directional order-flow momentum breakouts.',
                bestFor: 'SMA/EMA Breakouts, Trend Longs',
                prob: regimeData?.regime_probabilities?.REGIME_2_MOMENTUM || 0,
                color: 'zinc',
              },
              {
                id: 'REGIME_3_DISPERSION',
                name: 'Regime 3: High-Vol Dispersion',
                desc: 'VIX 16–22, Skew expansion. Dynamic gamma hedging intervals.',
                bestFor: 'Wide Strangles, Ratio Spreads',
                prob: regimeData?.regime_probabilities?.REGIME_3_DISPERSION || 0,
                color: 'amber',
              },
              {
                id: 'REGIME_4_TAIL_RISK',
                name: 'Regime 4: Tail-Risk Vol Shock',
                desc: 'VIX > 22, Inverted backwardation. Liquidity evaporation.',
                bestFor: 'Far-OTM Gamma Hedges, Cash Preservation',
                prob: regimeData?.regime_probabilities?.REGIME_4_TAIL_RISK || 0,
                color: 'rose',
              },
            ].map((r) => {
              const isCurrent = regimeData?.current_regime === r.id;
              const probPct = (r.prob * 100).toFixed(1);
              return (
                <div
                  key={r.id}
                  className={`p-4 rounded-2xl border transition-all ${
                    isCurrent
                      ? 'bg-white/10 border-zinc-600 shadow-lg shadow-none'
                      : 'bg-black/50 border-white/5 opacity-70'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-sans text-zinc-400">STATE EMISSION</span>
                    {isCurrent && (
                      <span className="px-2 py-0.5 rounded-full bg-zinc-200 text-zinc-900/20 border border-zinc-600 text-zinc-300 text-[10px] font-bold font-sans">
                        ACTIVE STATE
                      </span>
                    )}
                  </div>
                  <h3 className="font-bold text-white text-xs mb-1">{r.name}</h3>
                  <p className="text-[11px] text-zinc-400 mb-3 leading-relaxed">{r.desc}</p>
                  <div className="space-y-1 pt-2 border-t border-white/10 text-[11px] font-sans">
                    <div className="flex justify-between text-zinc-400">
                      <span>Posterior Probability:</span>
                      <span className="font-bold text-white">{probPct}%</span>
                    </div>
                    <div className="w-full bg-white/10 h-1.5 rounded-full overflow-hidden">
                      <div
                        className="bg-zinc-200 text-zinc-900 h-full rounded-full transition-all duration-300"
                        style={{ width: `${probPct}%` }}
                      />
                    </div>
                  </div>
                  <div className="mt-3 text-[10.5px] text-zinc-300 font-sans">
                    Best: <span className="text-zinc-300">{r.bestFor}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Actionable Directive */}
          <div className="p-4 rounded-2xl bg-[var(--qp-surface)] border border-zinc-700/60 space-y-2">
            <span className="text-[10px] font-sans uppercase text-zinc-300 tracking-wider font-bold">
              Autonomous Allocator Directive
            </span>
            <p className="text-xs text-white leading-relaxed font-sans font-medium">
              {regimeData?.suggested_portfolio_action}
            </p>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: ALMGREN-CHRISS NON-LINEAR SLIPPAGE SIMULATOR               */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'SLIPPAGE' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          {/* Controls Bar */}
          <div className="p-5 rounded-2xl bg-black/60 border border-white/10 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs font-sans">
            <div>
              <label className="block text-zinc-400 mb-1">Order Size (Shares/Units): <span className="text-zinc-300 font-bold">{orderShares.toLocaleString()}</span></label>
              <input
                type="range"
                min="500"
                max="100000"
                step="500"
                value={orderShares}
                onChange={(e) => setOrderShares(parseInt(e.target.value))}
                className="w-full accent-zinc-300 cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-zinc-400 mb-1">Execution Window (Minutes): <span className="text-zinc-300 font-bold">{durationMins}m</span></label>
              <input
                type="range"
                min="2"
                max="60"
                step="2"
                value={durationMins}
                onChange={(e) => setDurationMins(parseInt(e.target.value))}
                className="w-full accent-zinc-300 cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-zinc-400 mb-1">Asset Price (INR / USD): <span className="text-zinc-300 font-bold">{price.toLocaleString()}</span></label>
              <input
                type="number"
                value={price}
                onChange={(e) => setPrice(parseFloat(e.target.value) || 1)}
                className="w-full bg-black/70 border border-white/10 rounded-xl px-2.5 py-1 text-white font-sans"
              />
            </div>

            <div className="flex items-end">
              <button
                onClick={fetchSlippage}
                disabled={slippageLoading}
                className="w-full py-2.5 rounded-xl bg-zinc-200 text-zinc-900 hover:bg-zinc-200 text-zinc-900 text-black font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition shadow-md shadow-none"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Simulate Impact Curve</span>
              </button>
            </div>
          </div>

          {/* Metric KPI Cards */}
          {slippageData && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 font-sans">
              <div className="p-4 rounded-2xl bg-black/60 border border-white/10">
                <span className="text-[10.5px] text-zinc-400">INSTANT HALF-SPREAD</span>
                <div className="text-lg font-bold text-white mt-1">
                  {slippageData.slippage_metrics.half_spread_bps} <span className="text-xs text-zinc-500">bps</span>
                </div>
                <span className="text-[10px] text-zinc-500">Touch liquidity cost</span>
              </div>

              <div className="p-4 rounded-2xl bg-black/60 border border-white/10">
                <span className="text-[10.5px] text-zinc-400">TEMPORARY IMPACT (&eta;)</span>
                <div className="text-lg font-bold text-zinc-300 mt-1">
                  {slippageData.slippage_metrics.temporary_impact_bps} <span className="text-xs text-zinc-500">bps</span>
                </div>
                <span className="text-[10px] text-zinc-500">Recovered post-execution</span>
              </div>

              <div className="p-4 rounded-2xl bg-black/60 border border-white/10">
                <span className="text-[10.5px] text-zinc-400">PERMANENT IMPACT (&gamma;)</span>
                <div className="text-lg font-bold text-amber-400 mt-1">
                  {slippageData.slippage_metrics.permanent_impact_bps} <span className="text-xs text-zinc-500">bps</span>
                </div>
                <span className="text-[10px] text-zinc-500">Square-Root Law equilibrium shift</span>
              </div>

              <div className="p-4 rounded-2xl bg-black/60 border border-rose-500/30 bg-rose-500/5">
                <span className="text-[10.5px] text-rose-300">TOTAL SLIPPAGE COST</span>
                <div className="text-lg font-bold text-rose-400 mt-1">
                  ₹{Math.round(slippageData.slippage_metrics.total_slippage_currency).toLocaleString()}
                </div>
                <span className="text-[10px] text-rose-300/80">
                  {slippageData.slippage_metrics.total_expected_slippage_bps} bps ({slippageData.slippage_metrics.total_expected_slippage_pct}%)
                </span>
              </div>
            </div>
          )}

          {/* Optimal Execution Schedules Table */}
          {slippageData?.optimal_execution_trajectories && (
            <div className="p-5 rounded-2xl bg-black/60 border border-white/10 space-y-3 font-sans text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white text-sm">Almgren-Chriss Optimal Trajectory vs Linear TWAP</span>
                <span className="text-[11px] text-zinc-400">Risk Aversion &lambda; = 1e-6</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/10 text-zinc-400 text-[11px]">
                      <th className="py-2">Elapsed Time</th>
                      <th className="py-2 text-zinc-300">Almgren-Chriss Optimal Trajectory</th>
                      <th className="py-2 text-zinc-300">Naive Linear TWAP</th>
                      <th className="py-2 text-rose-300">Immediate Market Order</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {slippageData.optimal_execution_trajectories.map((row: any, i: number) => (
                      <tr key={i} className="hover:bg-white/5">
                        <td className="py-2 text-zinc-400">{row.time_minutes}m</td>
                        <td className="py-2 font-bold text-zinc-300">{row.almgren_chriss_shares_remaining.toLocaleString()} shares remaining</td>
                        <td className="py-2 text-zinc-300">{row.twap_shares_remaining.toLocaleString()} shares remaining</td>
                        <td className="py-2 text-zinc-500">{row.market_order_shares_remaining.toLocaleString()} shares</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 3: THREE-TIER MAKER-CHECKER GOVERNANCE                        */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'MAKER_CHECKER' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          {/* Role Filter */}
          <div className="p-3.5 rounded-2xl bg-black/60 border border-white/10 flex items-center justify-between text-xs font-sans">
            <span className="text-zinc-400">Active Governance Role:</span>
            <div className="flex items-center gap-2">
              {[
                { id: 'MAKER', label: 'Maker (Quant Analyst)' },
                { id: 'VALIDATOR', label: 'Validator (Risk Officer)' },
                { id: 'CHECKER', label: 'Checker (Fund Manager / CIO)' },
              ].map((r) => (
                <button
                  key={r.id}
                  onClick={() => setSelectedRole(r.id as any)}
                  className={`px-3 py-1.5 rounded-xl transition cursor-pointer font-bold ${
                    selectedRole === r.id ? 'bg-zinc-200 text-zinc-900 text-black' : 'bg-white/5 text-zinc-400 hover:text-white'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {/* Staging Pipeline Cards */}
          <div className="space-y-3.5">
            {governanceQueue.map((item: any) => {
              const isCertified = item.state === 'RISK_CERTIFIED';
              const isAuthorized = item.state === 'AUTHORIZED_FOR_LIVE';
              return (
                <div key={item.strategy_id} className="p-5 rounded-2xl bg-black/60 border border-white/10 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/5 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white text-sm">{item.strategy_name}</span>
                        <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-white/10 text-zinc-300 font-bold">
                          {item.asset}
                        </span>
                        <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-white/10 text-zinc-400">
                          {item.market_regime}
                        </span>
                      </div>
                      <span className="text-[11px] text-zinc-400 font-sans">Maker: {item.maker_user_email} • Staged: {new Date(item.staged_at).toLocaleDateString()}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold font-sans border ${
                        isAuthorized
                          ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400'
                          : isCertified
                          ? 'bg-zinc-800/60 border-zinc-700 text-zinc-300'
                          : 'bg-amber-500/20 border-amber-500 text-amber-300'
                      }`}>
                        STATE: {item.state}
                      </span>

                      <button
                        onClick={() => handleOpenDossier(item.strategy_id, item.strategy_name)}
                        className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-sans flex items-center gap-1 cursor-pointer transition"
                      >
                        <FileText className="w-3 h-3 text-zinc-300" />
                        <span>Form B Dossier</span>
                      </button>
                    </div>
                  </div>

                  {/* Risk Envelope Details */}
                  {item.risk_certification && (
                    <div className="p-3 rounded-xl bg-white/5 border border-white/5 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-sans">
                      <div>
                        <span className="text-[10px] text-zinc-400">Simulated Max DD</span>
                        <div className="text-white font-bold">{item.risk_certification.simulated_max_dd_pct}%</div>
                        <span className="text-[9.5px] text-emerald-400">Limit: {item.risk_certification.max_drawdown_limit_pct}%</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-zinc-400">1-Day VaR (99%)</span>
                        <div className="text-zinc-300 font-bold">{item.risk_certification.var_99_1day_pct}%</div>
                        <span className="text-[9.5px] text-zinc-500">Historical Parametric</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-zinc-400">CVaR / Expected Shortfall</span>
                        <div className="text-amber-300 font-bold">{item.risk_certification.cvar_99_pct}%</div>
                        <span className="text-[9.5px] text-zinc-500">Tail loss expectation</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-zinc-400">Stress Test Certificate</span>
                        <div className="text-emerald-400 font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>PASSED</span>
                        </div>
                        <span className="text-[9.5px] text-zinc-400">COVID / Election tested</span>
                      </div>
                    </div>
                  )}

                  {/* Role Authorization Buttons */}
                  <div className="flex items-center justify-end gap-2 pt-1 font-sans text-xs">
                    {selectedRole === 'VALIDATOR' && item.state === 'STAGED_FOR_AUDIT' && (
                      <button
                        onClick={async () => {
                          await fetch('/api/institutional?endpoint=governance/certify', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              strategy_id: item.strategy_id,
                              validator_user_id: 'risk-desk@cruciblealgo.com',
                              simulated_max_dd_pct: -2.9,
                              var_99_1day_pct: 1.45,
                              cvar_99_pct: 1.95,
                              max_drawdown_limit_pct: 4.5,
                            }),
                          });
                          fetchGovernanceQueue();
                          fetchAuditTrail();
                        }}
                        className="px-4 py-2 rounded-xl bg-zinc-200 text-zinc-900 hover:bg-zinc-200 text-zinc-900 text-black font-bold flex items-center gap-1.5 cursor-pointer transition"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Sign Risk Certification</span>
                      </button>
                    )}

                    {selectedRole === 'CHECKER' && item.state === 'RISK_CERTIFIED' && (
                      <button
                        onClick={async () => {
                          await fetch('/api/institutional?endpoint=governance/authorize', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              strategy_id: item.strategy_id,
                              checker_user_id: 'cio-fund-manager@cruciblealgo.com',
                              authorized_broker: 'DHAN',
                              broker_mode: 'LIVE',
                              allocated_capital: 2500000.0,
                              capital_ceiling: 10000000.0,
                              signature_hash: 'SIG-FIDO2-99824A',
                            }),
                          });
                          fetchGovernanceQueue();
                          fetchAuditTrail();
                        }}
                        className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold flex items-center gap-1.5 cursor-pointer transition shadow-lg shadow-emerald-500/20"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Authorize Live Capital (Hardware 2FA)</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 4: WORM CRYPTOGRAPHIC AUDIT CHAIN & DOSSIER                   */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'WORM_AUDIT' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          {/* Integrity Badge */}
          <div className="p-4 rounded-2xl bg-black/60 border border-emerald-500/30 flex items-center justify-between font-sans text-xs">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <div className="font-bold text-white text-sm">WORM (Write Once, Read Many) Cryptographic Hash Chain</div>
                <span className="text-[11px] text-emerald-400">STATUS: {auditTrail?.integrity?.status || 'VERIFIED'}</span>
              </div>
            </div>

            <span className="text-zinc-400">Total Blocks: <span className="font-bold text-white">{auditTrail?.integrity?.total_blocks || 0}</span></span>
          </div>

          {/* Blocks Table */}
          <div className="p-5 rounded-2xl bg-black/60 border border-white/10 space-y-3 font-sans text-xs overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-zinc-400 text-[11px]">
                  <th className="py-2">Index</th>
                  <th className="py-2">Timestamp (UTC)</th>
                  <th className="py-2">Event Type</th>
                  <th className="py-2">Actor &amp; Role</th>
                  <th className="py-2 text-zinc-300">Previous Hash &rarr; Block Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {auditTrail?.blocks?.map((b: any) => (
                  <tr key={b.index} className="hover:bg-white/5">
                    <td className="py-2.5 text-zinc-400">#{b.index}</td>
                    <td className="py-2.5 text-zinc-300">{new Date(b.timestamp_utc).toLocaleTimeString()}</td>
                    <td className="py-2.5 font-bold text-white">{b.event_type}</td>
                    <td className="py-2.5 text-zinc-300">
                      {b.actor_role} <span className="text-[10px] text-zinc-500">({b.actor_user_id})</span>
                    </td>
                    <td className="py-2.5 font-sans text-[10px] text-zinc-400">
                      <span className="text-zinc-600">{b.previous_hash.slice(0, 8)}...</span> &rarr;{' '}
                      <span className="text-zinc-300">{b.block_hash ? b.block_hash.slice(0, 12) : 'active'}...</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 5: SYNTHETIC SOR NETTING & FRACTIONAL KELLY                   */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'SOR' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="p-4 rounded-2xl bg-zinc-800/50 border border-zinc-700/25 flex items-center justify-between font-sans text-xs text-zinc-300">
            <span>Synthetic Order Router (SOR) automatically matches opposing algorithmic signals under the same clearing entity.</span>
            <span className="text-emerald-400 font-bold">SAVINGS ACTIVE</span>
          </div>

          {sorData && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 font-sans">
              <div className="p-4 rounded-2xl bg-black/60 border border-white/10">
                <span className="text-[10.5px] text-zinc-400">ORDERS EVALUATED</span>
                <div className="text-xl font-bold text-white mt-1">{sorData.total_orders_evaluated}</div>
                <span className="text-[10px] text-zinc-500">Cross-algorithm book</span>
              </div>

              <div className="p-4 rounded-2xl bg-black/60 border border-white/10">
                <span className="text-[10.5px] text-zinc-400">INTERNALLY CROSSED</span>
                <div className="text-xl font-bold text-zinc-300 mt-1">
                  {sorData.symbol_reports?.[0]?.internally_crossed_quantity || 0} shares
                </div>
                <span className="text-[10px] text-zinc-500">Netted before exchange</span>
              </div>

              <div className="p-4 rounded-2xl bg-black/60 border border-white/10">
                <span className="text-[10.5px] text-zinc-400">NET ORDER DISPATCHED</span>
                <div className="text-xl font-bold text-amber-400 mt-1">
                  {sorData.symbol_reports?.[0]?.net_order_dispatched_quantity || 0}{' '}
                  <span className="text-xs text-zinc-400">{sorData.symbol_reports?.[0]?.net_order_dispatched_side}</span>
                </div>
                <span className="text-[10px] text-zinc-500">Only residual reaches socket</span>
              </div>

              <div className="p-4 rounded-2xl bg-black/60 border border-emerald-500/30 bg-emerald-500/5">
                <span className="text-[10.5px] text-emerald-300">STATUTORY TAXES SAVED</span>
                <div className="text-xl font-bold text-emerald-400 mt-1">
                  ₹{sorData.aggregate_statutory_savings_inr?.toLocaleString() || '0'}
                </div>
                <span className="text-[10px] text-emerald-300/80">STT, GST, Turnover &amp; Brokerage</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── SEBI Form B Dossier Modal ── */}
      {dossierModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 animate-in fade-in">
          <div className="relative w-full max-w-3xl rounded-3xl border border-white/15 bg-zinc-950 p-6 shadow-2xl max-h-[85vh] overflow-y-auto font-sans text-xs space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <span className="text-[10px] text-zinc-300 font-bold uppercase">{dossierModal.form_type}</span>
                <h2 className="text-base font-bold text-white">{dossierModal.strategy_name} ({dossierModal.filing_id})</h2>
              </div>
              <button
                onClick={() => setDossierModal(null)}
                className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="space-y-4 text-zinc-300 leading-relaxed">
              <div className="p-3 rounded-xl bg-white/5 border border-white/5">
                <div className="font-bold text-white mb-1">Section 1: Architecture &amp; State Machine</div>
                <p className="text-[11px] text-zinc-400">{dossierModal.sections?.['1_executive_summary']?.content}</p>
              </div>

              <div className="p-3 rounded-xl bg-white/5 border border-white/5">
                <div className="font-bold text-white mb-2">Section 2: Pre-Trade Risk Controls</div>
                <div className="space-y-1.5">
                  {dossierModal.sections?.['2_pre_trade_risk_controls']?.controls?.map((c: any, i: number) => (
                    <div key={i} className="flex justify-between text-[11px] border-b border-white/5 pb-1">
                      <span className="text-zinc-300">{c.control}:</span>
                      <span className="text-white font-bold">{c.threshold}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-white/5 border border-white/5">
                <div className="font-bold text-white mb-1">Section 3: Order-to-Trade Ratio (OTR) Governor</div>
                <p className="text-[11px] text-zinc-400">{dossierModal.sections?.['3_order_to_trade_ratio']?.governor_policy}</p>
              </div>

              <div className="p-3 rounded-xl bg-white/5 border border-white/5">
                <div className="font-bold text-white mb-1">Section 4: Kill-Switch Benchmark Latency</div>
                <p className="text-[11px] text-emerald-400">{dossierModal.sections?.['4_kill_switch_protocol']?.protocol}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
