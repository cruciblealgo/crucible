'use client';

import React, { useState } from 'react';
import {
  X,
  ShieldCheck,
  Zap,
  ArrowRight,
  CheckCircle2,
  Lock,
  Sparkles,
  Layers,
  ChevronRight,
  Loader2,
  ExternalLink,
  Smartphone,
  Mail,
  TrendingUp,
  Cpu,
} from 'lucide-react';
import {
  DhanLogo,
  ZerodhaLogo,
  AlpacaLogo,
} from '@/components/landing/BrokerIntegrationRibbon';
import { isBrokerVisible } from '@/lib/broker-visibility';
import { useBroker } from '@/context/BrokerContext';

export interface SmartConversionModalProps {
  isOpen: boolean;
  onClose: () => void;
  triggerContext?: 'OPTION_EXECUTION' | 'CUSTOM_BACKTEST' | 'SCREENER_SWEEP' | 'STRATEGY_CUSTOMIZE' | 'GENERAL';
  hookContext?: 'OPTION_EXECUTION' | 'CUSTOM_BACKTEST' | 'SCREENER_SWEEP' | 'STRATEGY_CUSTOMIZE' | 'GENERAL';
  title?: string;
  subtitle?: string;
  strategyTitle?: string;
  onSuccess?: () => void;
}

const RAW_BROKER_OPTIONS = [
  { id: 'ZERODHA', name: 'Zerodha Kite', tag: 'BYOK API Key', logo: <ZerodhaLogo className="w-5 h-5" />, popular: true },
  { id: 'DHAN', name: 'DhanHQ', tag: 'DhanHQ v2 API', logo: <DhanLogo className="w-5 h-5" />, popular: true },
  { id: 'ALPACA', name: 'Alpaca Markets', tag: 'US BYOK API', logo: <AlpacaLogo className="w-5 h-5" />, popular: true },
];

const BROKER_OPTIONS = RAW_BROKER_OPTIONS.filter((b) => isBrokerVisible(b.id));

export function SmartConversionModal({
  isOpen,
  onClose,
  triggerContext,
  hookContext,
  title: customTitle,
  subtitle: customSubtitle,
  strategyTitle,
  onSuccess,
}: SmartConversionModalProps) {
  const { refreshBrokers } = useBroker();
  const [step, setStep] = useState<'HOOK' | 'BROKER_SELECT' | 'PAPER_ACTIVE'>('HOOK');
  const [selectedBroker, setSelectedBroker] = useState<string | null>('ZERODHA');
  const [isActivatingPaper, setIsActivatingPaper] = useState(false);

  if (!isOpen) return null;

  const effectiveContext = hookContext || triggerContext || 'GENERAL';

  const getContextContent = () => {
    let base = {
      badge: 'BYOB EXECUTION DESK',
      title: customTitle || 'Connect Your Broker Gateway',
      subtitle: customSubtitle || 'Trade non-custodially across India\'s premier brokers. Crucible holds ₹0 capital and ₹0 exchange feed fees.',
    };

    switch (effectiveContext) {
      case 'OPTION_EXECUTION':
        return {
          badge: 'DIRECT BROKER EXECUTION',
          title: customTitle || 'Connect Broker to Fire Orders',
          subtitle: customSubtitle || 'Orders execute directly into your personal Demat account with sub-10ms latency and SEBI ±10% risk collars.',
        };
      case 'CUSTOM_BACKTEST':
        return {
          badge: 'CUSTOM CONTRACT RESOLUTION',
          title: customTitle || 'Unlock Full Historical F&O Ticks',
          subtitle: customSubtitle || `Backtesting ${strategyTitle || 'custom strikes'} requires direct broker historical resolution. Connect once to test any contract.`,
        };
      case 'STRATEGY_CUSTOMIZE':
        return {
          badge: 'STRATEGY OPTIMIZER',
          title: customTitle || 'Customize, Backtest & Deploy',
          subtitle: customSubtitle || 'Connect your broker account to tune indicators, run multi-regime walk-forward optimization, and deploy automated bots.',
        };
      case 'SCREENER_SWEEP':
        return {
          badge: 'REAL-TIME TICK STREAMING',
          title: customTitle || 'Stream Real-Time Multi-Asset Sweeps',
          subtitle: customSubtitle || 'Real-time screener sweeps across 500 equities require an authenticated broker data session.',
        };
      default:
        return base;
    }
  };

  const content = getContextContent();

  const handleActivatePaperTrading = async () => {
    setIsActivatingPaper(true);
    try {
      // Set paper trading mode in local storage
      if (typeof window !== 'undefined') {
        localStorage.setItem('crucible_execution_mode', 'PAPER');
        localStorage.setItem('crucible_paper_capital', '1000000');
      }
      await new Promise(r => setTimeout(r, 600));
      setStep('PAPER_ACTIVE');
      setTimeout(() => {
        if (onSuccess) onSuccess();
        onClose();
      }, 1200);
    } catch {
      setIsActivatingPaper(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 animate-in fade-in duration-200">
      <div className="w-full max-w-md rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-2xl overflow-hidden relative">
        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer z-10"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Top Gradient Banner */}
        <div className="h-px bg-[var(--qp-border)]" />

        <div className="p-6">
          {step === 'HOOK' && (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-[10px] font-medium text-[var(--qp-text-dim)] uppercase">
                  <Zap className="w-3 h-3" />
                  <span>{content.badge}</span>
                </div>
                <h3 className="text-xl font-bold text-[var(--qp-text)] tracking-tight">
                  {content.title}
                </h3>
                <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                  {content.subtitle}
                </p>
              </div>

              {/* Primary: Connect Personal Broker */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => setStep('BROKER_SELECT')}
                  className="w-full py-3 px-4 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs flex items-center justify-between transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-white" />
                    <span>Connect Demat Broker (BYOB)</span>
                  </div>
                  <ArrowRight className="w-4 h-4 text-white" />
                </button>

                {/* Secondary Escape Hatch: Frictionless Paper Trading */}
                <button
                  type="button"
                  onClick={handleActivatePaperTrading}
                  disabled={isActivatingPaper}
                  className="w-full py-3 px-4 rounded-xl bg-[var(--qp-card)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] hover:border-amber-500/40 text-[var(--qp-text)] text-xs font-sans flex items-center justify-between transition-all cursor-pointer group"
                >
                  <div className="flex items-center gap-2">
                    {isActivatingPaper ? (
                      <Loader2 className="w-4 h-4 text-amber-400 animate-spin" />
                    ) : (
                      <Cpu className="w-4 h-4 text-amber-400 group-hover:scale-110 transition" />
                    )}
                    <div className="text-left">
                      <div className="font-bold">Try with Paper Trading First</div>
                      <div className="text-[10px] text-[var(--qp-text-dim)]">₹10,00,000 virtual capital · Zero API keys needed</div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--qp-text-dim)] group-hover:text-amber-400 transition" />
                </button>
              </div>

              {/* Trust Badges */}
              <div className="pt-4 border-t border-[var(--qp-border)]/60 grid grid-cols-3 gap-2 text-center">
                <div className="space-y-0.5">
                  <div className="text-[10px] font-sans text-[var(--qp-text-dim)]">Non-Custodial</div>
                  <div className="text-[11px] font-bold text-emerald-400">₹0 Capital Held</div>
                </div>
                <div className="space-y-0.5">
                  <div className="text-[10px] font-sans text-[var(--qp-text-dim)]">Security</div>
                  <div className="text-[11px] font-medium text-[var(--qp-text)]">AES-256 Vault</div>
                </div>
                <div className="space-y-0.5">
                  <div className="text-[10px] font-sans text-[var(--qp-text-dim)]">Compliance</div>
                  <div className="text-[11px] font-bold text-amber-400">SEBI 2025 Ready</div>
                </div>
              </div>
            </div>
          )}

          {step === 'BROKER_SELECT' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-[var(--qp-text)]">Select Your Broker</h4>
                  <p className="text-[11px] text-[var(--qp-text-dim)]">Connect with 1-click OAuth or your API key</p>
                </div>
                <button
                  onClick={() => setStep('HOOK')}
                  className="text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] underline cursor-pointer"
                >
                  Back
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                {BROKER_OPTIONS.map((broker) => (
                  <button
                    key={broker.id}
                    onClick={() => setSelectedBroker(broker.id)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                      selectedBroker === broker.id
                        ? 'bg-[var(--qp-bg-secondary)] border-[var(--qp-text)]'
                        : 'bg-[var(--qp-card)] border-[var(--qp-border)] hover:border-[var(--qp-border-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      {broker.logo}
                      {broker.popular && (
                        <span className="text-[8px] font-sans font-bold px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-400 uppercase">
                          Popular
                        </span>
                      )}
                    </div>
                    <div className="mt-2">
                      <div className="text-xs font-bold text-[var(--qp-text)]">{broker.name}</div>
                      <div className="text-[9px] text-[var(--qp-text-dim)] font-sans">{broker.tag}</div>
                    </div>
                  </button>
                ))}
              </div>

              {/* Connect action */}
              <a
                href={`/brokers?connect=${selectedBroker || 'ZERODHA'}`}
                className="w-full py-3 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>Authorize {selectedBroker} Connection</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

              {/* Or switch to paper */}
              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={handleActivatePaperTrading}
                  className="text-[11px] text-[var(--qp-text-dim)] hover:text-amber-400 underline font-sans cursor-pointer"
                >
                  Or activate Paper Trading without broker keys →
                </button>
              </div>
            </div>
          )}

          {step === 'PAPER_ACTIVE' && (
            <div className="py-8 text-center space-y-3 animate-in zoom-in-95 duration-200">
              <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/40">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h4 className="text-base font-bold text-[var(--qp-text)]">Paper Trading Simulator Active</h4>
              <p className="text-xs text-[var(--qp-text-muted)] max-w-xs mx-auto">
                ₹10,00,000 virtual balance credited. You can now execute trades, test custom strikes, and run unlimited backtests.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default SmartConversionModal;
