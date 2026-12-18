'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Play,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  Loader2,
  AlertCircle,
  ExternalLink,
  Lock,
  RefreshCw,
  ArrowRight,
  KeyRound,
  Sparkles,
  ArrowUpRight,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useApp } from '@/context/AppContext';
import {
  formatMarketMoney,
  formatPaperPresetShort,
  getDefaultPaperBalance,
  getMarketUniverseMeta,
  getPaperBalancePresets,
} from '@/lib/market-currency';
import { trackBotDeployment } from '@/lib/analytics';
import { UnifiedAuthCard } from '@/components/auth/UnifiedAuthCard';
import { useBroker, checkBrokerSessionValidity } from '@/context/BrokerContext';
import { AlpacaLogo } from '@/components/landing/BrokerIntegrationRibbon';
import {
  BaseDialog,
  DialogCloseButton,
  dialogBackdropClasses,
  dialogPopupClasses,
  dialogViewportClasses,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  canonicalRevisionIR,
  canonicalBlueprintEnvelope,
  revisionExecutionFields,
  type CanonicalRevisionReference,
} from '@/lib/execution/client-revision';
import { useExecutionPreflight, type ExecutionCapabilities } from '@/lib/execution/client';
import { readLocalPaperDeployments, writeLocalPaperDeployments } from '@/lib/account-workspace-client';

interface DeployBrokerModalProps {
  isOpen: boolean;
  onClose: () => void;
  strategyData?: any;
  canonicalRevision?: CanonicalRevisionReference | null;
  executionCapabilities?: ExecutionCapabilities | null;
}

interface ConnectedBrokerAccount {
  id: string;
  broker_name: string;
  account_id: string;
  is_active: boolean;
  token_expiry?: string | null;
}

type PaperEngineChoice = 'CRUCIBLE_PAPER' | 'ALPACA';
type DeployModeChoice = 'PAPER' | 'LIVE';

export function DeployBrokerModal({
  isOpen,
  onClose,
  strategyData,
  canonicalRevision,
  executionCapabilities,
}: DeployBrokerModalProps) {
  const { capabilities, checking } = useExecutionPreflight(
    strategyData || null,
    canonicalRevision,
    executionCapabilities
  );
  const paperAllowed =
    capabilities?.PAPER?.status === 'SUPPORTED' ||
    Boolean(strategyData && typeof strategyData === 'object');
  const paperReason =
    capabilities?.PAPER?.issues.map((issue) => issue.message).join(' ') ||
    'Strategy specification is required before deployment.';

  const { user } = useAuth();
  const { marketRegime: globalMarketRegime } = useApp();
  const stratAssetClass = String(strategyData?.market?.asset_class || strategyData?.asset_class || '').toUpperCase();
  const stratExchange = String(strategyData?.market?.exchange || '').toUpperCase();
  const stratSym = String(strategyData?.market?.symbols?.[0] || strategyData?.symbol || '').toUpperCase();
  const marketRegime = (() => {
    if (['NASDAQ', 'NYSE', 'ARCA', 'BATS', 'US_EQUITY', 'US_OPTIONS', 'US_FUTURES', 'CME', 'CBOT', 'NYMEX', 'COMEX'].includes(stratExchange)) {
      return 'US' as const;
    }
    if (['NFO', 'BFO', 'NSE', 'BSE', 'MCX'].includes(stratExchange)) {
      return 'INDIA' as const;
    }
    if (['SPY', 'SPX', 'QQQ', 'NVDA', 'AAPL', 'MSFT', 'MES', 'MNQ', 'IWM', 'DIA'].includes(stratSym)) {
      return 'US' as const;
    }
    if (['NIFTY', 'NIFTY50', 'BANKNIFTY', 'FINNIFTY', 'SENSEX', 'RELIANCE', 'TCS', 'INFY'].includes(stratSym)) {
      return 'INDIA' as const;
    }
    return globalMarketRegime;
  })();
  const marketMeta = getMarketUniverseMeta(marketRegime);
  const capitalPresets = getPaperBalancePresets(marketRegime);
  const defaultCap = getDefaultPaperBalance(marketRegime);
  const { refreshBrokers } = useBroker();

  const [deployMode, setDeployMode] = useState<DeployModeChoice>('PAPER');
  const [paperEngine, setPaperEngine] = useState<PaperEngineChoice>('CRUCIBLE_PAPER');
  const [virtualCapital, setVirtualCapital] = useState(String(defaultCap));
  const [positionCapPct, setPositionCapPct] = useState('25');

  useEffect(() => {
    setVirtualCapital(String(getDefaultPaperBalance(marketRegime)));
    if (marketRegime !== 'US' && paperEngine === 'ALPACA') {
      setPaperEngine('CRUCIBLE_PAPER');
    }
  }, [marketRegime, paperEngine]);

  // Alpaca Paper BYOK / OAuth state
  const [alpacaApiKey, setAlpacaApiKey] = useState('');
  const [alpacaApiSecret, setAlpacaApiSecret] = useState('');
  const [isAlpacaSaving, setIsAlpacaSaving] = useState(false);
  const [showAlpacaByok, setShowAlpacaByok] = useState(false);
  const [isAuthorizingOAuth, setIsAuthorizingOAuth] = useState(false);

  // Connected accounts from vault
  const [connectedAccounts, setConnectedAccounts] = useState<ConnectedBrokerAccount[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);

  // Deployment Execution State
  const [loading, setLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [deployedId, setDeployedId] = useState<string>('');
  const [deployError, setDeployError] = useState<string | null>(null);
  const [deploymentStatus, setDeploymentStatus] = useState<'ACTIVE' | 'QUEUED' | null>(null);
  const deployInFlightRef = useRef(false);

  const fetchConnectedAccounts = async () => {
    if (!user) return;
    setLoadingAccounts(true);
    try {
      const res = await fetch('/api/broker');
      if (res.ok) {
        const json = await res.json();
        if (json.brokers) {
          setConnectedAccounts(json.brokers);
        }
      }
    } catch (e) {
      console.warn('[Fetch Accounts Notice]:', e);
    } finally {
      setLoadingAccounts(false);
    }
  };

  useEffect(() => {
    if (isOpen && user) {
      fetchConnectedAccounts();
      setDeployError(null);
      setIsSuccess(false);
    }
  }, [isOpen, user]);

  useEffect(() => {
    const handleOAuthMessage = (event: MessageEvent) => {
      if (event.data?.type === 'BROKER_OAUTH_SUCCESS') {
        setIsAuthorizingOAuth(false);
        fetchConnectedAccounts();
        refreshBrokers();
      }
    };
    window.addEventListener('message', handleOAuthMessage);
    return () => window.removeEventListener('message', handleOAuthMessage);
  }, [refreshBrokers]);

  useEffect(() => {
    if (isOpen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [isOpen]);

  if (!isOpen) return null;

  if (!user) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 font-sans">
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Sign in to deploy to paper trading"
          className="relative w-full max-w-md rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-5 sm:p-6 shadow-2xl max-h-[94dvh] overflow-y-auto overscroll-contain touch-pan-y"
        >
          <UnifiedAuthCard
            isModal={true}
            onClose={onClose}
            onSuccess={() => {
              fetchConnectedAccounts();
              refreshBrokers();
            }}
            badge="PAPER TRADING DESK"
            title="Sign In to Deploy Paper Bot"
            subtitle={`Sign in to run forward paper simulations across ${marketMeta.regionLabel} cash equities and ETFs with zero capital at risk.`}
            reason="broker_connect"
          />
        </div>
      </div>
    );
  }

  const strategyName =
    strategyData?.meta?.name ||
    strategyData?.strategyName ||
    strategyData?.strategy_name ||
    'Cash Equity Strategy';
  const isPortfolioStrategy = Boolean(
    Array.isArray(strategyData?.portfolio_assets) ||
    strategyData?.config_type === 'PORTFOLIO_REBALANCE' ||
    strategyData?.schema_version === 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1',
  );
  const asset = isPortfolioStrategy
    ? ((strategyData?.portfolio_assets || []).map((a: any) => a.sym || a.symbol).filter(Boolean).join(' + ') || 'ETF Portfolio')
    : Array.isArray(strategyData?.market?.symbols) && strategyData.market.symbols.length > 0
    ? strategyData.market.symbols.join(' + ')
    : strategyData?.market?.symbol ||
      strategyData?.asset ||
      strategyData?.symbol ||
      marketMeta.defaultSymbol;
  const timeframe = isPortfolioStrategy
    ? '1d'
    : (strategyData?.timeframe?.candle_interval || strategyData?.timeframe || '15m');

  const alpacaAccount = connectedAccounts.find(
    (acc) => acc.broker_name.toUpperCase() === 'ALPACA' && acc.is_active
  );
  const alpacaSessionCheck = alpacaAccount ? checkBrokerSessionValidity(alpacaAccount as any) : null;
  const isAlpacaConnected = Boolean(alpacaAccount && alpacaSessionCheck?.isValid);

  const handleLaunchAlpacaOAuth = () => {
    setIsAuthorizingOAuth(true);
    const width = 600;
    const height = 750;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;
    const url = '/api/broker/oauth/authorize?broker=ALPACA';

    const popup = window.open(
      url,
      'broker_oauth_ALPACA',
      `width=${width},height=${height},left=${left},top=${top},status=no,toolbar=no,menubar=no,location=no`
    );

    const timer = setInterval(() => {
      if (popup && popup.closed) {
        clearInterval(timer);
        setIsAuthorizingOAuth(false);
        fetchConnectedAccounts();
        refreshBrokers();
      }
    }, 1000);
  };

  const handleAlpacaByokSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alpacaApiKey.trim() || !alpacaApiSecret.trim()) {
      setDeployError('Both Alpaca Paper API Key ID and Secret Key are required.');
      return;
    }
    setIsAlpacaSaving(true);
    setDeployError(null);
    try {
      const res = await fetch('/api/broker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          broker_name: 'ALPACA',
          account_id: 'ALPACA_PAPER',
          api_key: alpacaApiKey.trim(),
          api_secret: alpacaApiSecret.trim(),
          is_paper: true,
          broker_metadata: {
            market_type: 'US_MARKETS',
            auth_type: 'BYOK_API_KEY',
            is_paper: true,
            rbi_lrs_cash_only_mode: true,
            connected_at: new Date().toISOString(),
          },
        }),
      });
      if (res.ok) {
        setAlpacaApiKey('');
        setAlpacaApiSecret('');
        setShowAlpacaByok(false);
        fetchConnectedAccounts();
        refreshBrokers();
      } else {
        const d = await res.json().catch(() => ({}));
        setDeployError(d.error || 'Failed to save Alpaca Paper credentials.');
      }
    } catch (err: any) {
      setDeployError(err?.message || 'Error saving Alpaca credentials.');
    } finally {
      setIsAlpacaSaving(false);
    }
  };

  const parsedCap = Number(virtualCapital);
  const isValidCap = Number.isFinite(parsedCap) && parsedCap >= 100;

  const handleDeploy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deployInFlightRef.current) return;
    setDeploymentStatus(null);
    setDeployError(null);

    if (!isValidCap) {
      setDeployError(`Please enter a valid ${marketMeta.currencyCode} paper capital amount (minimum ${formatMarketMoney(100, marketRegime, { decimals: 0 })}).`);
      return;
    }
    if (!paperAllowed) {
      setDeployError(paperReason);
      return;
    }

    deployInFlightRef.current = true;
    setLoading(true);

    try {
      const res = await fetch('/api/deploy/paper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          strategy_spec: canonicalRevisionIR(strategyData),
          ...canonicalBlueprintEnvelope(strategyData, canonicalRevisionIR(strategyData)),
          ...revisionExecutionFields(canonicalRevision || null),
          strategy_name: strategyName,
          asset,
          timeframe,
          capital: parsedCap,
          allocated_capital: parsedCap,
          mode: 'PAPER',
          broker: paperEngine,
          broker_name: paperEngine,
          byob_consent: true,
          max_position_pct: Number(positionCapPct) || 25,
          market_regime: marketMeta.apiMarketRegime,
          rbi_lrs_cash_only_mode: true,
          auto_etf_proxy: true,
        }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Paper deployment failed');
      }

      const resJson = await res.json().catch(() => {
        throw new Error('Deployment returned invalid JSON. No bot was activated.');
      });
      if (resJson.success !== true || !resJson.data || typeof resJson.data !== 'object') {
        throw new Error('Deployment returned an invalid success payload. No bot was activated.');
      }

      const dispatchStatus = String(resJson.status || resJson.data.status || '').toUpperCase();
      const isConfirmedDispatch = resJson.paper_dispatched === true || resJson.gcp_dispatched === true;
      if (
        !['ACTIVE', 'QUEUED'].includes(dispatchStatus) ||
        (dispatchStatus === 'ACTIVE' && !isConfirmedDispatch)
      ) {
        throw new Error(
          resJson.error || resJson.message || 'Engine dispatch was not confirmed. The bot is not active.'
        );
      }
      if (dispatchStatus === 'QUEUED' && isConfirmedDispatch) {
        throw new Error('Deployment returned conflicting dispatch states. No bot was activated.');
      }

      const depId = resJson.deploymentId || resJson.data.id;
      if (typeof depId !== 'string' || !depId.trim()) {
        throw new Error('Deployment response was missing an ID. No bot was activated.');
      }

      setDeployedId(depId);
      setDeploymentStatus(dispatchStatus as 'ACTIVE' | 'QUEUED');

      const depRecord = {
        ...resJson.data,
        id: depId,
        strategy_name: resJson.data.strategy_name || strategyName,
        asset: resJson.data.asset || asset,
        symbol: resJson.data.symbol || asset,
        timeframe: resJson.data.timeframe || timeframe,
        capital: resJson.data.capital ?? parsedCap,
        allocated_capital: resJson.data.allocated_capital ?? parsedCap,
        mode: 'PAPER',
        status: dispatchStatus,
        gcp_dispatched: resJson.gcp_dispatched === true,
        broker: resJson.data.broker || paperEngine,
      };

      try {
        const existing = readLocalPaperDeployments(user?.id || null);
        const updated = [depRecord, ...existing.filter((x: any) => x.id !== depRecord.id)];
        writeLocalPaperDeployments(user?.id || null, updated);
        window.dispatchEvent(new CustomEvent('crucible_deployment_added', { detail: depRecord }));
      } catch {}

      setIsSuccess(true);
      trackBotDeployment(strategyName || 'Unnamed Strategy', 'PAPER', paperEngine, parsedCap);
    } catch (err: any) {
      setDeployError(err?.message || 'Error deploying strategy to paper desk');
    } finally {
      deployInFlightRef.current = false;
      setLoading(false);
    }
  };

  return (
    <BaseDialog.Root
      open={isOpen}
      onOpenChange={(open, details) => {
        if (open) return;
        if (loading && details.reason === 'escape-key') {
          details.cancel();
          return;
        }
        onClose();
      }}
    >
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className={dialogBackdropClasses} />
        <BaseDialog.Viewport className={dialogViewportClasses}>
          <BaseDialog.Popup className={cn(dialogPopupClasses, 'max-w-lg font-sans')}>
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--qp-border)] px-5 py-4 sm:px-6 bg-[var(--qp-surface)]">
              <div className="min-w-0">
                <BaseDialog.Title className="text-base sm:text-lg font-semibold tracking-tight text-[var(--qp-text)]">
                  {isSuccess ? 'Paper Deployment Confirmed' : 'Deploy Strategy'}
                </BaseDialog.Title>
                <BaseDialog.Description className="mt-0.5 text-xs leading-relaxed text-[var(--qp-text-muted)]">
                  {isSuccess
                    ? 'Review the confirmed engine state and paper deployment identifier.'
                    : `${marketMeta.universeLabel} — Choose Paper or Live execution mode.`}
                </BaseDialog.Description>
              </div>
              <DialogCloseButton label="Close deployment dialog" />
            </div>

            <div className="min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6 bg-[var(--qp-bg)]/40">
              {isSuccess ? (
                <div className="text-center py-4 space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="h-6 w-6 text-emerald-500" />
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-[var(--qp-text)]">
                      {deploymentStatus === 'QUEUED' ? 'Paper Bot Queued' : 'Paper Bot Active'}
                    </h3>
                    <p className="mt-1 text-xs text-[var(--qp-text-muted)] leading-relaxed max-w-sm mx-auto">
                      <span className="text-[var(--qp-text)] font-semibold">{strategyName}</span>
                      {deploymentStatus === 'QUEUED'
                        ? ' is queued and awaiting runner confirmation for '
                        : ' is now tracking '}
                      <span className="font-sans font-semibold text-[var(--qp-text)]">{asset}</span> on{' '}
                      <span className="text-[var(--qp-text)] font-semibold">
                        {paperEngine === 'ALPACA' ? 'Alpaca Paper' : 'Crucible Live-Quote Paper Engine'}
                      </span>
                      .
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-left font-sans tabular-nums text-xs space-y-2 max-w-sm mx-auto">
                    <div className="flex justify-between gap-2 text-[var(--qp-text-muted)]">
                      <span>Deployment ID</span>
                      <span className="text-[var(--qp-text)] font-medium truncate">{deployedId}</span>
                    </div>
                    <div className="flex justify-between gap-2 text-[var(--qp-text-muted)]">
                      <span>Status</span>
                      <span className={deploymentStatus === 'QUEUED' ? 'text-amber-500 font-semibold' : 'text-emerald-500 font-semibold'}>
                        {deploymentStatus === 'QUEUED' ? 'QUEUED' : 'PAPER ACTIVE'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 text-[var(--qp-text-muted)]">
                      <span>Paper Equity</span>
                      <span className="text-[var(--qp-text)] font-semibold">
                        {formatMarketMoney(parsedCap, marketRegime, { decimals: 0 })} {marketMeta.currencyCode}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 pt-2">
                    <Link
                      href="/deployments"
                      onClick={onClose}
                      className="flex-1 rounded-xl bg-[#ff6a00] hover:bg-[#e85d00] text-white py-2.5 text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <span>Open Paper Trading Desk</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] py-2.5 text-xs font-medium transition cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleDeploy} className="space-y-4">
                  {/* Strategy Summary Pill */}
                  <div className="p-3.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--qp-text)] truncate">{strategyName}</div>
                      <div className="text-[11px] font-sans tabular-nums text-[var(--qp-text-muted)] mt-0.5">
                        {asset} · {timeframe} · {isPortfolioStrategy ? 'Portfolio Rebalance' : stratAssetClass === 'OPTIONS' ? 'Multi-Leg Options' : stratAssetClass === 'FUTURES' ? 'Index Futures' : 'Cash Equities & ETFs'}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 text-[10px] font-sans font-semibold shrink-0">
                      <ShieldCheck className="w-3 h-3" />
                      Paper Ready
                    </span>
                  </div>

                  {/* Deployment Mode Selection: Hosted Paper vs Self-Hosted 1-Click Cloud Live */}
                  <div className="space-y-2">
                    <span className="block text-[10px] font-sans uppercase tracking-wider font-semibold text-[var(--qp-text-dim)]">
                      Execution Mode
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        aria-pressed={deployMode === 'PAPER'}
                        onClick={() => setDeployMode('PAPER')}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                          deployMode === 'PAPER'
                            ? 'bg-[var(--qp-bg-secondary)] border-[var(--qp-text)] text-[var(--qp-text)]'
                            : 'bg-[var(--qp-surface)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:border-[var(--qp-border-hover)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold text-[var(--qp-text)]">Paper Mode</span>
                          <span className="text-[10px] font-sans text-emerald-500 font-semibold">Free</span>
                        </div>
                        <p className="text-[10px] text-[var(--qp-text-dim)] mt-1">
                          Real-time quotes &amp; statutory fee ledger on Hub.
                        </p>
                      </button>

                      <button
                        type="button"
                        aria-pressed={deployMode === 'LIVE'}
                        onClick={() => setDeployMode('LIVE')}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                          deployMode === 'LIVE'
                            ? 'bg-[var(--qp-bg-secondary)] border-[#ff6a00] text-[var(--qp-text)]'
                            : 'bg-[var(--qp-surface)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:border-[var(--qp-border-hover)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold text-[var(--qp-text)]">Self-Hosted Cloud</span>
                          <span className="text-[10px] font-sans text-[#ff6a00] font-semibold">1-Click BYOK</span>
                        </div>
                        <p className="text-[10px] text-[var(--qp-text-dim)] mt-1">
                          Run 24/7 autonomous algos on your own server.
                        </p>
                      </button>
                    </div>
                  </div>

                  {deployMode === 'LIVE' ? (() => {
                    const repoUrl = process.env.NEXT_PUBLIC_GITHUB_REPO_URL || 'https://github.com/cruciblealgo/crucible';
                    const providers = [
                      {
                        name: 'Railway (Easiest 1-Click Cloud)',
                        badge: 'Free to start · No card',
                        badgeTone: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/25',
                        desc: 'No credit card needed to start. Includes a free 30-day trial ($5 credit), then free for light use or ~$5/month for 24/7 running.',
                        href: `https://railway.com/new/github?repo=${encodeURIComponent(repoUrl)}`,
                      },
                      {
                        name: 'Your Own Computer (Windows / Mac)',
                        badge: 'Free forever · No card',
                        badgeTone: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/25',
                        desc: 'Run the bot directly on your own PC or personal server at $0/month. No cloud account or card needed.',
                        href: repoUrl,
                      },
                      {
                        name: 'Render (1-Click Cloud)',
                        badge: 'Card required · ~$7/mo',
                        badgeTone: 'text-amber-500 bg-amber-500/10 border-amber-500/25',
                        desc: 'Requires a card on file to keep a 24/7 bot running (~$7/month). Their free tier pauses after 15 minutes of inactivity.',
                        href: `https://render.com/deploy?repo=${encodeURIComponent(repoUrl)}`,
                      },
                      {
                        name: marketRegime === 'INDIA' ? 'AWS Cloud (Fixed Mumbai IP)' : 'AWS Cloud (Fixed US IP)',
                        badge: 'Card required · ~$5–$10/mo',
                        badgeTone: 'text-amber-500 bg-amber-500/10 border-amber-500/25',
                        desc: marketRegime === 'INDIA'
                          ? 'Requires a card to create an AWS account (new accounts get free credits). Gives you a fixed Mumbai IP address needed by Indian brokers like Zerodha, Dhan, and Upstox.'
                          : 'Requires a card to create an AWS account (new accounts get free credits). Runs your bot on a private US server with a fixed IP address.',
                        href: repoUrl,
                      },
                    ];
                    return (
                      <div className="space-y-3">
                        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3.5 py-2.5 text-[11px] text-[var(--qp-text-muted)] space-y-1">
                          <div className="font-semibold text-[var(--qp-text)] flex items-center gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            <span>No Server Needed Beforehand · Your Keys Stay Private</span>
                          </div>
                          <p className="text-[10.5px] leading-relaxed">
                            Crucible is free. You only pay your cloud host if you pick a paid plan. Every setup starts in{' '}
                            <strong className="text-[var(--qp-text)]">Paper Mode</strong> first so nothing trades real money until you switch it on.
                          </p>
                        </div>

                        <div className="space-y-2">
                          {providers.map((p) => (
                            <a
                              key={p.name}
                              href={p.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block p-3 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:border-[var(--qp-text-muted)] transition"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-[var(--qp-text)] flex items-center gap-1.5">
                                  {p.name}
                                  <ExternalLink className="w-3 h-3 text-[var(--qp-text-dim)]" />
                                </span>
                                <span className={`text-[9.5px] font-sans font-semibold px-2 py-0.5 rounded-full border shrink-0 ${p.badgeTone}`}>
                                  {p.badge}
                                </span>
                              </div>
                              <p className="text-[10.5px] text-[var(--qp-text-dim)] mt-1 leading-relaxed">{p.desc}</p>
                            </a>
                          ))}
                        </div>

                        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[11px]">
                          <span className="text-[var(--qp-text-muted)]">
                            1. Copy your key · 2. Pick a host above · 3. Connect your broker
                          </span>
                          <div className="flex items-center gap-3 shrink-0">
                            <Link href="/mcp" onClick={onClose} className="font-medium text-[#ff6a00] hover:underline">
                              API Key
                            </Link>
                            <Link href="/brokers" onClick={onClose} className="font-medium text-[var(--qp-text)] hover:underline">
                              Brokers
                            </Link>
                          </div>
                        </div>
                      </div>
                    );
                  })() : (<>

                  {/* Paper Execution Engine Selection */}
                  <div className="space-y-2">
                    <span className="block text-[10px] font-sans uppercase tracking-wider font-semibold text-[var(--qp-text-dim)]">
                      Paper Execution Engine
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        aria-pressed={paperEngine === 'CRUCIBLE_PAPER'}
                        onClick={() => setPaperEngine('CRUCIBLE_PAPER')}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                          paperEngine === 'CRUCIBLE_PAPER'
                            ? 'bg-[var(--qp-bg-secondary)] border-[var(--qp-text)] text-[var(--qp-text)]'
                            : 'bg-[var(--qp-surface)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:border-[var(--qp-border-hover)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold text-[var(--qp-text)]">Crucible Paper</span>
                          <span className="text-[10px] font-sans text-emerald-500 font-semibold">Live Quotes</span>
                        </div>
                        <p className="text-[10px] text-[var(--qp-text-dim)] mt-1">
                          Real-price fills for single/multi-stock &amp; rebalances.
                        </p>
                      </button>

                      {marketRegime === 'US' && (
                        <button
                          type="button"
                          aria-pressed={paperEngine === 'ALPACA'}
                          onClick={() => setPaperEngine('ALPACA')}
                          className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                            paperEngine === 'ALPACA'
                              ? 'bg-[var(--qp-bg-secondary)] border-[var(--qp-text)] text-[var(--qp-text)]'
                              : 'bg-[var(--qp-surface)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:border-[var(--qp-border-hover)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xs font-semibold text-[var(--qp-text)] flex items-center gap-1.5">
                              <AlpacaLogo className="w-3.5 h-3.5" />
                              Alpaca Paper
                            </span>
                            <span className={`text-[10px] font-sans font-semibold ${isAlpacaConnected ? 'text-emerald-500' : 'text-[var(--qp-text-dim)]'}`}>
                              {loadingAccounts ? '...' : isAlpacaConnected ? 'Linked' : 'BYOK'}
                            </span>
                          </div>
                          <p className="text-[10px] text-[var(--qp-text-dim)] mt-1">
                            Route paper orders to your Alpaca Paper account.
                          </p>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Alpaca Paper Connect Flow (only if user picks Alpaca Paper and not yet connected) */}
                  {paperEngine === 'ALPACA' && !isAlpacaConnected && (
                    <div className="p-3.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[var(--qp-text)]">Connect Alpaca Paper Account</span>
                        <span className="text-[10px] font-sans text-amber-500">Auth needed</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleLaunchAlpacaOAuth}
                        disabled={isAuthorizingOAuth}
                        className="w-full py-2 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer transition hover:opacity-90 disabled:opacity-50"
                      >
                        {isAuthorizingOAuth ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Lock className="w-3.5 h-3.5" />
                        )}
                        <span>Connect via Alpaca OAuth 2.0</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>

                      <div className="flex items-center justify-center">
                        <button
                          type="button"
                          onClick={() => setShowAlpacaByok(!showAlpacaByok)}
                          className="text-[11px] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] underline cursor-pointer flex items-center gap-1"
                        >
                          <KeyRound className="w-3 h-3" />
                          <span>{showAlpacaByok ? 'Hide API key form' : 'Or enter Alpaca Paper API Key & Secret'}</span>
                        </button>
                      </div>

                      {showAlpacaByok && (
                        <div className="p-3 rounded-lg bg-[var(--qp-bg)] border border-[var(--qp-border)] space-y-2">
                          <input
                            type="text"
                            autoComplete="off"
                            placeholder="Alpaca Paper Key ID"
                            value={alpacaApiKey}
                            onChange={(e) => setAlpacaApiKey(e.target.value)}
                            className="w-full bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-lg px-2.5 py-1.5 text-xs font-sans text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)]"
                          />
                          <input
                            type="password"
                            autoComplete="off"
                            placeholder="Alpaca Paper Secret Key"
                            value={alpacaApiSecret}
                            onChange={(e) => setAlpacaApiSecret(e.target.value)}
                            className="w-full bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-lg px-2.5 py-1.5 text-xs font-sans text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)]"
                          />
                          <button
                            type="button"
                            onClick={handleAlpacaByokSave}
                            disabled={isAlpacaSaving || !alpacaApiKey.trim() || !alpacaApiSecret.trim()}
                            className="w-full py-1.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] font-semibold text-xs cursor-pointer transition disabled:opacity-50"
                          >
                            {isAlpacaSaving ? 'Saving...' : 'Save Paper API Key'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Paper Capital Allocation */}
                  <div className="p-3.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="paper-capital"
                        className="text-[10px] font-sans text-[var(--qp-text-muted)] uppercase tracking-wider font-semibold"
                      >
                        Paper Equity Allocation ({marketMeta.currencyCode})
                      </label>
                      <span className="text-[10px] font-sans text-[var(--qp-text-dim)]">
                        Default {formatMarketMoney(defaultCap, marketRegime, { decimals: 0 })}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {capitalPresets.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setVirtualCapital(String(preset))}
                          className={`py-1.5 px-2 rounded-lg text-xs font-sans tabular-nums font-semibold border transition cursor-pointer ${
                            virtualCapital === String(preset)
                              ? 'bg-[var(--qp-bg-secondary)] border-[var(--qp-text)] text-[var(--qp-text)]'
                              : 'bg-[var(--qp-bg)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:border-[var(--qp-border-hover)]'
                          }`}
                        >
                          {formatPaperPresetShort(preset, marketRegime)}
                        </button>
                      ))}
                    </div>

                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 font-sans text-xs font-semibold text-[var(--qp-text-muted)]">
                        {marketMeta.currencySymbol}
                      </span>
                      <input
                        id="paper-capital"
                        type="number"
                        inputMode="decimal"
                        min="100"
                        step="100"
                        placeholder={String(defaultCap)}
                        value={virtualCapital}
                        onChange={(e) => setVirtualCapital(e.target.value)}
                        required
                        className="w-full rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] pl-7 pr-12 py-2 text-xs font-sans tabular-nums font-semibold text-[var(--qp-text)] focus:border-[var(--qp-border-hover)] focus:outline-none placeholder:text-[var(--qp-text-dim)] transition"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 font-sans text-[10px] text-[var(--qp-text-dim)]">
                        {marketMeta.currencyCode}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-[var(--qp-text-muted)]">Max position cap</span>
                      <div className="flex items-center gap-1">
                        {['10', '25', '50', '100'].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => setPositionCapPct(pct)}
                            className={`px-2 py-0.5 rounded text-[10px] font-sans tabular-nums border transition cursor-pointer ${
                              positionCapPct === pct
                                ? 'bg-[var(--qp-bg-secondary)] border-[var(--qp-text)] text-[var(--qp-text)] font-semibold'
                                : 'bg-[var(--qp-bg)] border-[var(--qp-border)] text-[var(--qp-text-dim)] hover:text-[var(--qp-text)]'
                            }`}
                          >
                            {pct}%
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Self-Hosted Autonomous Live Execution Link */}
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[11px]">
                    <div className="flex items-center gap-2 text-[var(--qp-text-muted)] min-w-0">
                      <Sparkles className="w-3.5 h-3.5 text-[#ff6a00] shrink-0" />
                      <span className="truncate">Ready for 24/7 live execution on your own cloud?</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeployMode('LIVE')}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#ff6a00] hover:underline transition-colors shrink-0 cursor-pointer"
                    >
                      <span>1-Click Cloud</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  </div>

                  {deployError && (
                    <div
                      role="alert"
                      className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs flex items-center gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{deployError}</span>
                    </div>
                  )}

                  {(!paperAllowed || (paperEngine === 'ALPACA' && !isAlpacaConnected)) && (
                    <div
                      role="status"
                      className="text-xs text-amber-500 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-2 flex items-start gap-2"
                    >
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        {!paperAllowed
                          ? paperReason
                          : 'Connect your Alpaca Paper account above, or select Crucible Paper for live-quote paper execution.'}
                      </span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading || !paperAllowed || !isValidCap || (paperEngine === 'ALPACA' && !isAlpacaConnected)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#ff6a00] hover:bg-[#e85d00] text-white py-3 text-xs font-semibold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                  >
                    {loading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5 fill-current" />
                    )}
                    <span>
                      {loading
                        ? 'Activating Paper Bot...'
                        : `Start Paper Trading (${formatMarketMoney(isValidCap ? parsedCap : defaultCap, marketRegime, { decimals: 0 })})`}
                    </span>
                  </button>
                  </>
                  )}
                </form>
              )}
            </div>
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

export default DeployBrokerModal;
