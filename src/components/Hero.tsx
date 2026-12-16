'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  ShieldCheck,
  Zap,
  Activity,
  Terminal,
  Layers,
  ChevronRight,
  Sparkles,
  Flame,
  Code2,
  Lock,
  CheckCircle2,
  Monitor,
  Server,
  Database,
  Key,
} from 'lucide-react';

const tabs = [
  { id: 'AI_COMPILER', label: '[AI Builder]', icon: Code2, status: 'COMPILED_SUCCESSFULLY', statusIcon: CheckCircle2 },
  { id: 'COMMAND_CENTER', label: '[Command Center]', icon: Activity, status: 'LIVE', statusIcon: Zap },
  { id: 'AUDIT_VAULT', label: '[SEBI Compliance]', icon: Lock, status: 'WORM LOCKED', statusIcon: ShieldCheck },
  { id: 'RMS_MONITOR', label: '[System Status]', icon: Flame, status: 'OPERATIONAL', statusIcon: Server },
] as const;

type TabId = typeof tabs[number]['id'];

const chipVariants = {
  hidden: { opacity: 0, y: 8, scale: 0.96 },
  show: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring' as const, stiffness: 120, damping: 18 } },
};

function MicroChip({ children, icon: Icon, color = 'zinc', pulse = false, className = '' }: {
  children: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  color?: 'zinc' | 'emerald' | 'amber' | 'rose' | 'indigo';
  pulse?: boolean;
  className?: string;
}) {
  const colorMap = {
    zinc: 'bg-zinc-900/60 border-zinc-700 text-zinc-300',
    emerald: 'bg-emerald-950/60 border-emerald-800/80 text-emerald-400',
    amber: 'bg-amber-950/60 border-amber-800/80 text-amber-400',
    rose: 'bg-rose-950/60 border-rose-800/80 text-rose-400',
    indigo: 'bg-indigo-950/60 border-indigo-800/80 text-indigo-400',
  };

  return (
    <motion.span
      variants={chipVariants}
      initial="hidden"
      animate="show"
      className={`inline-flex items-center gap-1.5 font-sans text-[11px] tracking-wider px-2.5 py-1 rounded-full border ${colorMap[color]} ${className}`}
    >
      {pulse && <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />}
      {Icon && <Icon className="w-3 h-3 shrink-0" />}
      {children}
    </motion.span>
  );
}

function TabButton({ tab, isActive, onClick }: { tab: typeof tabs[number]; isActive: boolean; onClick: () => void }) {
  return (
    <motion.button
      onClick={onClick}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      className={`relative flex items-center gap-2 px-4 py-2.5 rounded-xl transition-all font-sans text-xs ${
        isActive
          ? 'bg-zinc-900 text-zinc-100 border border-zinc-700 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]'
          : 'bg-zinc-950 text-zinc-500 hover:text-zinc-300 border border-zinc-800 hover:border-zinc-700'
      }`}
    >
      <tab.icon className="w-3.5 h-3.5 shrink-0" />
      <span>{tab.label}</span>
      {isActive && (
        <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-6 h-0.5 bg-zinc-200 text-zinc-900 rounded-full" />
      )}
    </motion.button>
  );
}

function StatusBadge({ children, icon: Icon, color = 'emerald', pulse = false }: { children: React.ReactNode; icon?: React.ComponentType<{ className?: string }>; color?: 'emerald' | 'zinc' | 'cyan' | 'amber' | 'indigo' | 'rose'; pulse?: boolean }) {
  const colorMap = {
    emerald: 'bg-emerald-950/60 border-emerald-500/30 text-emerald-300',
    zinc: 'bg-zinc-900/60 border-zinc-700/60 text-zinc-300',
    cyan: 'bg-zinc-900/60 border-zinc-700/60 text-zinc-300',
    amber: 'bg-amber-950/60 border-amber-500/30 text-amber-300',
    indigo: 'bg-indigo-950/60 border-indigo-500/30 text-indigo-300',
    rose: 'bg-rose-950/60 border-rose-500/30 text-rose-300',
  };
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border font-sans text-[10px] font-bold ${colorMap[color]}`}>
      {pulse && <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />}
      {Icon && <Icon className="w-3 h-3 shrink-0" />}
      {children}
    </span>
  );
}

function KeyValue({ label, value, valueColor = 'zinc-100', labelColor = 'zinc-500' }: { label: string; value: React.ReactNode; valueColor?: string; labelColor?: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className={`text-[10px] font-medium uppercase tracking-wider font-sans ${labelColor}`}>{label}</span>
      <span className={`font-bold font-sans text-sm ${valueColor}`}>{value}</span>
    </div>
  );
}

export default function Hero() {
  const [activeTab, setActiveTab] = useState<TabId>('AI_COMPILER');
  const [isMarketOpen, setIsMarketOpen] = useState(false);
  const [currentTimeStr, setCurrentTimeStr] = useState('');

  useEffect(() => {
    const checkMarket = () => {
      const now = new Date();
      const utcTime = now.getTime() + now.getTimezoneOffset() * 60000;
      const istTime = new Date(utcTime + 3600000 * 5.5);
      const hours = istTime.getHours();
      const minutes = istTime.getMinutes();
      const day = istTime.getDay();
      const isWeekday = day >= 1 && day <= 5;
      const timeInMinutes = hours * 60 + minutes;
      setIsMarketOpen(isWeekday && timeInMinutes >= 9 * 60 + 15 && timeInMinutes <= 15 * 60 + 30);
      setCurrentTimeStr(istTime.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    };
    checkMarket();
    const interval = setInterval(checkMarket, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <section className="relative pt-12 pb-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
      
      {/* ─── Top Status Bar ─── */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.05 }}
        className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 rounded-xl bg-zinc-950 border border-zinc-800"
      >
        <div className="flex flex-wrap items-center gap-3">
          <MicroChip pulse={isMarketOpen} color={isMarketOpen ? 'emerald' : 'amber'} icon={Activity}>
            NSE/BSE: {isMarketOpen ? 'MARKET OPEN' : 'PRE-MARKET'}
          </MicroChip>
          <MicroChip color="zinc" icon={Monitor}>
            IST: {currentTimeStr}
          </MicroChip>
          <MicroChip color="zinc" icon={Zap}>
            Low-Latency Cloud Execution
          </MicroChip>
          <MicroChip color="emerald" icon={ShieldCheck}>
            SEBI-Ready Architecture
          </MicroChip>
        </div>
        <MicroChip color="indigo" icon={Key}>
          v2.6.1-crucible
        </MicroChip>
      </motion.div>

      {/* ─── Hero Text & CTA Section ─── */}
      <div className="text-center max-w-4xl mx-auto space-y-8 pt-4">
        
        {/* Announcement Pill */}
        <motion.div
          initial={{ opacity: 0, y: -15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.1 }}
          className="inline-flex items-center space-x-2 px-4 py-1.5 rounded-full bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 shadow-xl"
        >
          <span className="flex h-2 w-2 relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
          </span>
          <span className="font-semibold text-emerald-400">SEBI-Ready Architecture</span>
          <span className="text-zinc-600">·</span>
          <span className="text-zinc-400 font-sans">Low-Latency Pre-Trade RMS Engine</span>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-500" />
        </motion.div>

        {/* Kinetic Main Headline - Unified silver falloff gradient */}
        <motion.h1
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="text-4xl sm:text-5xl font-extrabold tracking-[-0.035em] leading-[1.05] font-display"
        >
          <span className="text-zinc-100 bg-gradient-to-b from-white via-zinc-100 to-zinc-400 bg-clip-text text-transparent">
            Institutional Quant Infrastructure
          </span>{' '}
          <span className="text-zinc-100 bg-gradient-to-b from-white via-zinc-100 to-zinc-400 bg-clip-text text-transparent">
            For Retail Traders.
          </span>
        </motion.h1>

        {/* Sub-headline */}
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.3 }}
          className="text-base sm:text-lg md:text-xl text-zinc-400 max-w-2xl mx-auto font-normal leading-relaxed"
        >
          Write algorithmic strategies in plain English or Python. Vectorize backtests on authentic historical candles with zero synthetic data, and route live trades to Zerodha, Dhan, and Alpaca.
        </motion.p>

        {/* Primary CTA Cluster - Linear-style buttons */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.4 }}
          className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2"
        >
          {/* Primary: Deep obsidian with rim lighting */}
          <Link
            href="/builder"
            className="relative w-full sm:w-auto group inline-flex items-center justify-center gap-2 px-8 py-4 rounded-xl font-bold text-sm text-zinc-100
              bg-zinc-900 hover:bg-zinc-850
              border border-white/10
              shadow-[inset_0_1px_0_0_rgba(255,255,255,0.15),0_0_0_1px_rgba(255,255,255,0.05)]
              hover:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.2),0_0_24px_-4px_rgba(255,255,255,0.15)]
              active:scale-[0.98]
              transition-all duration-200
              outline-none focus-visible:ring-2 focus-visible:ring-zinc-600/50 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
          >
            <span>Launch Strategy Builder</span>
            <ArrowRight className="w-4 h-4 text-zinc-300 group-hover:translate-x-1 transition-transform" />
          </Link>

          {/* Secondary: Glassmorphic dark slate */}
          <Link
            href="/deployments"
            className="relative w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-4 rounded-xl font-medium text-sm text-zinc-300
              bg-zinc-900
              border border-white/5
              hover:border-white/20
              hover:bg-zinc-800
              hover:text-zinc-100
              active:scale-[0.98]
              transition-all duration-200
              outline-none focus-visible:ring-2 focus-visible:ring-white/20 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
          >
            <Zap className="w-4 h-4 text-zinc-300" />
            <span>Command Center</span>
          </Link>
        </motion.div>
      </div>

      {/* ─── Interactive Terminal Window (Centerpiece) ─── */}
      <motion.div
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 0.5 }}
        className="relative max-w-5xl mx-auto"
      >
        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl shadow-[0_0_60px_-10px_rgba(0,0,0,0.8)] overflow-hidden p-4 lg:p-6 space-y-5">
          
          {/* Top Window Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800/60 pb-4">
            <div className="flex items-center space-x-3">
              <div className="flex items-center space-x-1.5">
                <span className="w-3 h-3 rounded-full bg-rose-500/80" />
                <span className="w-3 h-3 rounded-full bg-amber-500/80" />
                <span className="w-3 h-3 rounded-full bg-emerald-500/80" />
              </div>
              <div className="flex items-center space-x-2 border-l border-zinc-800/60 pl-3">
                <Terminal className="w-4 h-4 text-zinc-300" />
                <span className="text-xs font-sans font-bold text-zinc-300 tracking-wide">
                  Crucible Terminal Core v2.6
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px] font-sans">
              <StatusBadge pulse color="emerald">LOW LATENCY</StatusBadge>
              <MicroChip color="zinc" icon={Server}>
                Gateway: <strong className="text-zinc-100">Zerodha / Dhan / Alpaca</strong>
              </MicroChip>
            </div>
          </div>

          {/* Interactive Tab Switcher */}
          <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800/60 pb-3">
            {tabs.map((tab) => (
              <TabButton
                key={tab.id}
                tab={tab}
                isActive={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
              />
            ))}
          </div>

          {/* Dynamic Tab Body Content */}
          <div className="min-h-[280px] flex flex-col justify-between">
            <AnimatePresence mode="wait">
              
              {/* COMMAND_CENTER Tab */}
              {activeTab === 'COMMAND_CENTER' && (
                <motion.div
                  key="command_center"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3 }}
                  className="space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="text-xs text-zinc-500 font-sans tracking-wide">Live Paper Forward Execution Engine</span>
                      <h4 className="text-sm font-bold text-zinc-100 font-sans tracking-tight">Real-Time Market Data Stream (NSE 15m/30m Candles)</h4>
                    </div>
                    <StatusBadge color="emerald">Paper PnL: ₹0.00 (0.00%)</StatusBadge>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <KeyValue label="Initial Live PnL" value="₹0.00" valueColor="text-emerald-400" />
                    <KeyValue label="Execution Latency" value="Low Latency" valueColor="text-zinc-300" />
                    <KeyValue label="Algo-ID Tag" value="—" valueColor="text-indigo-300" />
                    <KeyValue label="Emergency Switch" value="READY" valueColor="text-emerald-400" />
                  </div>
                </motion.div>
              )}

              {/* AI_COMPILER Tab */}
              {activeTab === 'AI_COMPILER' && (
                <motion.div
                  key="ai"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3 }}
                  className="space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-sans text-zinc-500">Prompt: &ldquo;NIFTY 15-min Supertrend + RSI Divergence strategy&rdquo;</span>
                    <StatusBadge color="emerald" icon={CheckCircle2}>COMPILED_SUCCESSFULLY</StatusBadge>
                  </div>

                  <pre className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-indigo-300/90 overflow-x-auto tab-size-2">
{`{
  "strategy_name": "Nifty Supertrend & RSI Divergence",
  "classification": "WHITE_BOX",
  "entry_rule": "Supertrend(10, 3) == BUY AND RSI(14) > 50",
  "exit_rule": "Supertrend(10, 3) == SELL OR StopLoss(1.0%)",
  "ast_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "sebi_guardrails": "PASSED (No Unbounded Martingale)"
}`}
                  </pre>
                </motion.div>
              )}

              {/* AUDIT_VAULT Tab */}
              {activeTab === 'AUDIT_VAULT' && (
                <motion.div
                  key="audit"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3 }}
                  className="space-y-4 font-sans text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">AWS S3 / Cloudflare R2 Compliance Bucket: <strong className="text-zinc-100">crucible-sebi-audit-vault</strong></span>
                    <StatusBadge color="zinc" icon={Key}>DEDICATED STATIC IP GATEWAY</StatusBadge>
                  </div>

                  <div className="space-y-2">
                    <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex justify-between items-center">
                      <span className="text-zinc-300">sebi_incident_report.xml (Formatted Inquiry Spec)</span>
                      <StatusBadge color="emerald">WORM LOCKED 5-YRS</StatusBadge>
                    </div>
                    <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex justify-between items-center">
                      <span className="text-zinc-300">execution_audit.json (Timestamped Execution Fills)</span>
                      <span className="text-zinc-300 font-sans text-[10px]">SHA-256: 8f4e2c8a91b2...</span>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* RMS_MONITOR Tab */}
              {activeTab === 'RMS_MONITOR' && (
                <motion.div
                  key="rms"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3 }}
                  className="space-y-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-sans">
                    <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1">
                      <span className="text-xs text-zinc-500">P99 Pre-Trade Latency</span>
                      <span className="text-xl font-bold text-emerald-400">Low Latency</span>
                    </div>
                    <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1">
                      <span className="text-xs text-zinc-500">OPS Rate Limiter</span>
                      <span className="text-xl font-bold text-zinc-300">4 / 10 OPS</span>
                    </div>
                    <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1">
                      <span className="text-xs text-zinc-500">Kill Switch Status</span>
                      <span className="text-xl font-bold text-indigo-400">STANDBY / UNLOCKED</span>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-xs text-emerald-300 flex items-center space-x-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>All pre-trade risk controls (Max Position Size, Circuit Filter, Drawdown Guard) active and operational.</span>
                  </div>
                </motion.div>
              )}

            </AnimatePresence>
          </div>
        </div>
      </motion.div>
    </section>
  );
}