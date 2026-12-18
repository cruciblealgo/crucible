'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Activity,
  Lock,
  Clock,
  RefreshCw,
  CheckCircle2,
  Building2,
  Power,
  ExternalLink,
  Sparkles,
  ArrowRight,
  X,
  AlertTriangle,
  Zap,
  KeyRound,
  Coins,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Terminal,
  Layers,
  Smartphone,
  BookOpen,
} from 'lucide-react';
import { UserManualModal } from '@/components/manual/UserManualModal';
import { useAuth } from '@/components/providers/AuthProvider';
import { AuthModal } from '@/components/auth/AuthModal';
import { checkBrokerSessionValidity } from '@/context/BrokerContext';
import { trackBrokerAction, trackKillSwitch } from '@/lib/analytics';
import { MarketRegimeToggle } from '@/components/ui/MarketRegimeToggle';
import { BROKER_AFFILIATE_LINKS, BROKER_PERKS } from '@/config/brokerLinks';
import { ENABLE_LEGACY_MARKETS } from '@/config/features';
import { isBrokerVisible } from '@/lib/broker-visibility';
import { isSelfHosted } from '@/lib/self-hosted';
import {
  DhanLogo,
  KotakNeoLogo,
  ZerodhaLogo,
  UpstoxLogo,
  AngelOneLogo,
  FyersLogo,
  ShoonyaLogo,
  AlpacaLogo,
  IBKRLogo,
  TradierLogo,
  SchwabLogo,
} from '@/components/landing/BrokerIntegrationRibbon';
import { CountryFlag } from '@/components/ui/CountryFlag';
import { useApp } from '@/context/AppContext';

export type MarketSegment = 'US_MARKETS' | 'EQUITY' | 'COMMODITY';
export type MarketFilterTab = 'ALL' | 'US_MARKETS' | 'EQUITY' | 'COMMODITY';
export type LoginProcedureType = 'OAUTH_1CLICK' | 'BYOK_API_KEY' | 'CLIENT_SSO';

interface BrokerGatewayInfo {
  id: string;
  name: string;
  code: keyof typeof BROKER_AFFILIATE_LINKS;
  marketSegments: MarketSegment[];
  logoNode: React.ReactNode;
  badge: string;
  subTitle: string;
  description: string;
  perks: string;
  supportsOAuth: boolean;
  isBYOK?: boolean;
  loginProcedure: LoginProcedureType;
  loginProcedureLabel: string;
  supportsMCX?: boolean;
  fiuCompliant?: boolean;
  hasTotpAutoRenewal?: boolean;
  tokenValidityDays?: number;
  hasZeroBrokerage?: boolean;
  hasFreeDeveloperApi?: boolean;
  referralHighlight?: string;
}

const RAW_SUPPORTED_BROKERS: BrokerGatewayInfo[] = [
  // 🇺🇸 US Programmatic Brokers (Alpaca & Interactive Brokers)
  {
    id: 'alpaca',
    name: 'Alpaca Markets',
    code: 'ALPACA' as any,
    marketSegments: ['US_MARKETS', 'EQUITY'],
    logoNode: <AlpacaLogo className="w-6 h-6" />,
    badge: 'US Markets • Zero Brokerage',
    subTitle: 'REST & Stream • $100k Paper Sandbox',
    loginProcedure: 'BYOK_API_KEY',
    loginProcedureLabel: 'API Key & Secret',
    isBYOK: true,
    description: 'Gold standard for US programmatic trading. Direct REST and WebSocket routing for US Stocks, ETFs & Options with persistent API tokens.',
    perks: BROKER_PERKS.ALPACA,
    supportsOAuth: true,
    hasFreeDeveloperApi: true,
    hasZeroBrokerage: true,
    tokenValidityDays: 365,
    referralHighlight: 'Global Access: Open a free Alpaca paper-trading developer account in 60 seconds with no US SSN.',
  },
  {
    id: 'interactive_brokers',
    name: 'Interactive Brokers (IBKR)',
    code: 'IBKR' as any,
    marketSegments: ['US_MARKETS', 'EQUITY'],
    logoNode: <IBKRLogo className="w-6 h-6" />,
    badge: 'Global Institutional',
    subTitle: 'OAuth 2.0 Web API • 150+ Markets',
    loginProcedure: 'OAUTH_1CLICK',
    loginProcedureLabel: 'IBKR OAuth 2.0 Web API',
    isBYOK: false,
    description: 'The global standard for professional quantitative funds. Trade US stocks, fractional shares, and global equities via IBKR OAuth 2.0 Web API.',
    perks: BROKER_PERKS.IBKR,
    supportsOAuth: true,
    hasFreeDeveloperApi: true,
    tokenValidityDays: 1,
    referralHighlight: 'Institutional Grade: Direct OAuth 2.0 Web API routing with fractional US equity support.',
  },
  {
    id: 'tradier',
    name: 'Tradier Brokerage',
    code: 'TRADIER' as any,
    marketSegments: ['US_MARKETS', 'EQUITY'],
    logoNode: <TradierLogo className="w-6 h-6" />,
    badge: 'US Stocks & ETFs API',
    subTitle: 'Personal API Token • Sandbox & Live (OAuth Ready)',
    loginProcedure: 'BYOK_API_KEY',
    loginProcedureLabel: 'Personal Token / OAuth',
    isBYOK: true,
    description: 'Premier US Equity & ETF API. Connect with your personal Tradier Access Token (Sandbox or Live) — OAuth 2.0 ready for platform accounts.',
    perks: BROKER_PERKS.TRADIER,
    supportsOAuth: true,
    hasFreeDeveloperApi: true,
    tokenValidityDays: 90,
    referralHighlight: 'US Equities & ETFs: Free developer sandbox + flat-fee or zero-commission personal API access.',
  },
  {
    id: 'public',
    name: 'Public.com',
    code: 'PUBLIC' as any,
    marketSegments: ['US_MARKETS', 'EQUITY'],
    logoNode: (
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-indigo-500/15 text-[11px] font-bold text-indigo-400">
        P
      </span>
    ),
    badge: 'US BYOK • Self-Serve API',
    subTitle: 'Personal Secret Key • Stocks, ETFs & Options',
    loginProcedure: 'BYOK_API_KEY',
    loginProcedureLabel: 'Secret Key (BYOK)',
    isBYOK: true,
    description: 'Connect your Public.com brokerage account using a self-serve API Secret Key generated in your Public account settings.',
    perks: BROKER_PERKS.PUBLIC,
    supportsOAuth: false,
    hasFreeDeveloperApi: true,
    hasZeroBrokerage: true,
    tokenValidityDays: 365,
    referralHighlight: 'Instant BYOK: Generate a personal API Secret Key inside Public.com settings with zero partner approval.',
  },
  {
    id: 'schwab',
    name: 'Charles Schwab',
    code: 'SCHWAB' as any,
    marketSegments: ['US_MARKETS', 'EQUITY'],
    logoNode: <SchwabLogo className="w-6 h-6" />,
    badge: 'US Retail • Zero Commission',
    subTitle: 'Trader API v1 • Whole-Share Routing',
    loginProcedure: 'OAUTH_1CLICK',
    loginProcedureLabel: 'Schwab OAuth 2.0',
    isBYOK: false,
    description: 'Connect your Charles Schwab brokerage account via official OAuth 2.0 with automatic refresh-token rotation and whole-share portfolio rebalancing.',
    perks: BROKER_PERKS.SCHWAB,
    supportsOAuth: true,
    hasFreeDeveloperApi: true,
    hasZeroBrokerage: true,
    tokenValidityDays: 7,
    referralHighlight: 'Keep Your Schwab Account: Automate portfolios directly on Schwab with zero account transfers.',
  },

  // 🇮🇳 Indian Equities & Multi-Segment Brokers (1-Click OAuth)
  {
    id: 'upstox',
    name: 'Upstox Pro API v2',
    code: 'UPSTOX',
    marketSegments: ['EQUITY'],
    logoNode: <UpstoxLogo className="w-6 h-6" />,
    badge: '1-Click OAuth',
    subTitle: '1-Click OAuth • NSE / BSE',
    loginProcedure: 'OAUTH_1CLICK',
    loginProcedureLabel: 'Mobile + OTP',
    description: 'Direct order router with tick-by-tick streams across Equity Cash & F&O. Authenticate via mobile number & OTP.',
    perks: BROKER_PERKS.UPSTOX,
    supportsOAuth: true,
    supportsMCX: false,
    tokenValidityDays: 1,
    hasFreeDeveloperApi: true,
  },
  {
    id: 'kotak_neo',
    name: 'Kotak Neo',
    code: 'KOTAK_NEO',
    marketSegments: ['EQUITY'],
    logoNode: <KotakNeoLogo className="w-6 h-6" />,
    badge: 'Auto-Pilot 2FA',
    subTitle: 'Zero-Touch 2FA • Zero Brokerage Gateway',
    loginProcedure: 'CLIENT_SSO',
    loginProcedureLabel: 'Auto-Pilot TOTP / Daily',
    isBYOK: false,
    description: 'Kotak Neo Trade API v2 execution gateway. Instant 2FA authentication with KMS-encrypted TOTP Auto-Pilot for zero daily logins.',
    perks: BROKER_PERKS.KOTAK_NEO,
    supportsOAuth: false,
    tokenValidityDays: 1,
    hasTotpAutoRenewal: true,
    hasZeroBrokerage: true,
    referralHighlight: 'Auto-Pilot: Crucible silently re-authenticates Kotak at 8:30 AM via KMS TOTP',
  },
  {
    id: 'angelone',
    name: 'Angel One (SmartAPI)',
    code: 'ANGELONE',
    marketSegments: ['EQUITY'],
    logoNode: <AngelOneLogo className="w-6 h-6" />,
    badge: 'Auto-Pilot SmartAPI',
    subTitle: 'Auto-Pilot TOTP • SmartAPI v2',
    loginProcedure: 'CLIENT_SSO',
    loginProcedureLabel: 'Auto-Pilot TOTP / OAuth',
    description: 'Enterprise execution pipeline with SmartAPI — supports automated TOTP headless login and NSE/BSE Equity F&O.',
    perks: BROKER_PERKS.ANGELONE,
    supportsOAuth: true,
    supportsMCX: false,
    tokenValidityDays: 1,
    hasTotpAutoRenewal: true,
    referralHighlight: 'Auto-Pilot: Crucible silently refreshes your session at 8:30 AM using KMS TOTP',
  },
  {
    id: 'dhan',
    name: 'Dhan (DhanHQ)',
    code: 'DHAN',
    marketSegments: ['EQUITY'],
    logoNode: <DhanLogo className="w-6 h-6" />,
    badge: 'Daily 24h Session (SEBI)',
    subTitle: 'Client ID + Daily Access Token',
    loginProcedure: 'CLIENT_SSO',
    loginProcedureLabel: 'Client ID + Access Token',
    description: 'Ultra-low latency developer APIs with direct order routing to NSE and BSE. Seamlessly connects live marketfeed and execution via DhanHQ v2.',
    perks: BROKER_PERKS.DHAN,
    supportsOAuth: false,
    supportsMCX: false,
    tokenValidityDays: 1,
    hasZeroBrokerage: true,
    hasFreeDeveloperApi: true,
    referralHighlight: 'SEBI Compliance: Dhan session tokens expire daily. Generate your 24h token from web.dhan.co',
  },
  // 🇮🇳 Zerodha Kite (BYOK)
  {
    id: 'zerodha',
    name: 'Zerodha Kite',
    code: 'ZERODHA',
    marketSegments: ['EQUITY'],
    logoNode: <ZerodhaLogo className="w-6 h-6" />,
    badge: 'BYOK • Personal Key',
    subTitle: 'Bring Your Own Key • kite.trade',
    loginProcedure: 'BYOK_API_KEY',
    loginProcedureLabel: 'Bring Your Own Key',
    isBYOK: true,
    description: 'KiteConnect v3 execution. Connect your personal Kite developer credentials from kite.trade with zero platform markups.',
    perks: BROKER_PERKS.ZERODHA,
    supportsOAuth: false,
    supportsMCX: false,
    tokenValidityDays: 1,
    referralHighlight: 'BYOK: Enter your personal kite.trade credentials — no extra platform API charges',
  },
  {
    id: 'fyers',
    name: 'Fyers API v3',
    code: 'FYERS',
    marketSegments: ['EQUITY'],
    logoNode: <FyersLogo className="w-6 h-6" />,
    badge: 'API v3 Gateway',
    subTitle: 'Full-Tab OAuth / Auth Code • API v3',
    loginProcedure: 'OAUTH_1CLICK',
    loginProcedureLabel: 'Full-Tab OAuth / Auth Code',
    description: 'High-speed WebSocket data and low-latency REST execution endpoints with native NSE & BSE options support.',
    perks: BROKER_PERKS.FYERS,
    supportsOAuth: false,
    supportsMCX: false,
    tokenValidityDays: 1,
  },
  {
    id: 'shoonya',
    name: 'Finvasia Shoonya',
    code: 'SHOONYA',
    marketSegments: ['EQUITY'],
    logoNode: <ShoonyaLogo className="w-6 h-6" />,
    badge: 'Zero Brokerage',
    subTitle: 'Client SSO • Lifetime Zero Brokerage',
    loginProcedure: 'CLIENT_SSO',
    loginProcedureLabel: 'Client ID + TOTP SSO',
    description: 'Zero brokerage intraday trading with Noren API — lifetime free brokerage across NSE & BSE Equity and F&O.',
    perks: BROKER_PERKS.SHOONYA,
    supportsOAuth: false,
    supportsMCX: false,
    hasZeroBrokerage: true,
    tokenValidityDays: 1,
  },
];

const SUPPORTED_BROKERS: BrokerGatewayInfo[] = RAW_SUPPORTED_BROKERS.filter(
  (broker) => isBrokerVisible(String(broker.code))
);

export default function BrokerVaultPage() {
  const { user } = useAuth();
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [connectedBrokers, setConnectedBrokers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [authorizingBroker, setAuthorizingBroker] = useState<string | null>(null);
  const { marketRegime } = useApp();
  const isUS = marketRegime === 'US';
  const [missedTrades, setMissedTrades] = useState<any[]>([]);
  const [marketTab, setMarketTab] = useState<MarketFilterTab>(isUS ? 'US_MARKETS' : 'EQUITY');
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  useEffect(() => {
    setMarketTab(marketRegime === 'US' ? 'US_MARKETS' : 'EQUITY');
  }, [marketRegime]);

  // 🇺🇸 Alpaca Markets BYOK Modal
  const [showAlpacaModal, setShowAlpacaModal] = useState(false);
  const [alpacaApiKey, setAlpacaApiKey] = useState('');
  const [alpacaApiSecret, setAlpacaApiSecret] = useState('');
  const [alpacaIsPaper, setAlpacaIsPaper] = useState(true);
  const [alpacaAccountId, setAlpacaAccountId] = useState('');
  const [isAlpacaLoading, setIsAlpacaLoading] = useState(false);
  const [alpacaError, setAlpacaError] = useState<string | null>(null);

  // 🇺🇸 Tradier Personal Access Token Modal
  const [showTradierModal, setShowTradierModal] = useState(false);
  const [tradierToken, setTradierToken] = useState('');
  const [tradierAccountId, setTradierAccountId] = useState('');
  const [tradierIsPaper, setTradierIsPaper] = useState(true);
  const [isTradierLoading, setIsTradierLoading] = useState(false);
  const [tradierError, setTradierError] = useState<string | null>(null);

  // 🇺🇸 Public.com Secret Key Modal
  const [showPublicModal, setShowPublicModal] = useState(false);
  const [publicSecretKey, setPublicSecretKey] = useState('');
  const [publicAccountId, setPublicAccountId] = useState('');
  const [isPublicLoading, setIsPublicLoading] = useState(false);
  const [publicError, setPublicError] = useState<string | null>(null);

  // 🇺🇸 Interactive Brokers (IBKR) Modal
  const [showIbkrModal, setShowIbkrModal] = useState(false);
  const [ibkrHost, setIbkrHost] = useState('127.0.0.1');
  const [ibkrPort, setIbkrPort] = useState('7497');
  const [ibkrClientId, setIbkrClientId] = useState('1');
  const [isIbkrLoading, setIsIbkrLoading] = useState(false);
  const [ibkrError, setIbkrError] = useState<string | null>(null);

  // Zerodha BYOK Modal
  const [showZerodhaModal, setShowZerodhaModal] = useState(false);
  const [zerodhaUserId, setZerodhaUserId] = useState('');
  const [zerodhaApiKey, setZerodhaApiKey] = useState('');
  const [zerodhaApiSecret, setZerodhaApiSecret] = useState('');
  const [zerodhaAccessToken, setZerodhaAccessToken] = useState('');
  const [isZerodhaLoading, setIsZerodhaLoading] = useState(false);
  const [zerodhaError, setZerodhaError] = useState<string | null>(null);

  // Shoonya Vendor SSO Modal
  const [showShoonyaModal, setShowShoonyaModal] = useState(false);
  const [shoonyaUserId, setShoonyaUserId] = useState('');
  const [shoonyaPassword, setShoonyaPassword] = useState('');
  const [shoonyaTotp, setShoonyaTotp] = useState('');
  const [isShoonyaLoading, setIsShoonyaLoading] = useState(false);
  const [shoonyaError, setShoonyaError] = useState<string | null>(null);

  // Dhan Auto-Renew Modal
  const [showDhanModal, setShowDhanModal] = useState(false);
  const [dhanClientId, setDhanClientId] = useState('');
  const [dhanAccessToken, setDhanAccessToken] = useState('');
  const [isDhanLoading, setIsDhanLoading] = useState(false);
  const [dhanError, setDhanError] = useState<string | null>(null);

  // Fyers API v3 Modal
  const [showFyersModal, setShowFyersModal] = useState(false);
  const [fyersAuthCode, setFyersAuthCode] = useState('');
  const [fyersCustomRedirect, setFyersCustomRedirect] = useState('https://cruciblealgo.com/api/broker/oauth/callback');
  const [isFyersLoading, setIsFyersLoading] = useState(false);
  const [fyersError, setFyersError] = useState<string | null>(null);

  // Kotak Neo Modal
  const [showKotakModal, setShowKotakModal] = useState(false);
  const [kotakConsumerKey, setKotakConsumerKey] = useState('');
  const [kotakConsumerSecret, setKotakConsumerSecret] = useState('');
  const [kotakMobile, setKotakMobile] = useState('');
  const [kotakUcc, setKotakUcc] = useState('');
  const [kotakMpin, setKotakMpin] = useState('');
  const [kotakTotp, setKotakTotp] = useState('');
  const [kotakAccessToken, setKotakAccessToken] = useState('');
  const [kotakAuthMethod, setKotakAuthMethod] = useState<'AUTO_PILOT' | 'QUICK_DAILY'>('AUTO_PILOT');
  const [isKotakLoading, setIsKotakLoading] = useState(false);
  const [kotakError, setKotakError] = useState<string | null>(null);
  const [showKotakInstructions, setShowKotakInstructions] = useState(false);

  // Angel One Modal
  const [showAngelModal, setShowAngelModal] = useState(false);
  const [angelClientCode, setAngelClientCode] = useState('');
  const [angelMpin, setAngelMpin] = useState('');
  const [angelTotp, setAngelTotp] = useState('');
  const [angelApiKey, setAngelApiKey] = useState('');
  const [angelAuthMethod, setAngelAuthMethod] = useState<'AUTO_PILOT' | 'QUICK_DAILY'>('AUTO_PILOT');
  const [isAngelLoading, setIsAngelLoading] = useState(false);
  const [angelError, setAngelError] = useState<string | null>(null);
  const [showAngelInstructions, setShowAngelInstructions] = useState(false);

  // Kill Switch
  const [isKillSwitchModalOpen, setIsKillSwitchModalOpen] = useState(false);
  const [isDocsMenuOpen, setIsDocsMenuOpen] = useState(false);
  const [isKilling, setIsKilling] = useState(false);
  const [isManualOpen, setIsManualOpen] = useState(false);

  // Broker Developer Keys Modal State (Platform Admin)
  const [isDevConfigModalOpen, setIsDevConfigModalOpen] = useState(false);
  const [devConfigStatus, setDevConfigStatus] = useState<Record<string, boolean>>({});
  const [selectedDevBroker, setSelectedDevBroker] = useState<string>('ZERODHA');

  const fetchDevConfigStatus = async () => {
    try {
      const res = await fetch('/api/broker/developer-config');
      if (res.ok) {
        const json = await res.json();
        if (json.status) setDevConfigStatus(json.status);
      }
    } catch { /* ignore */ }
  };

  const fetchConnectedBrokers = async () => {
    if (!user) {
      setConnectedBrokers([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const res = await fetch('/api/broker');
      if (res.ok) {
        const json = await res.json();
        if (json.brokers) {
          setConnectedBrokers(json.brokers.filter((b: any) => isBrokerVisible(b.broker_name)));
        }
      }
    } catch (e) {
      console.warn('[Fetch Brokers Error]:', e);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchMissedTrades = async () => {
    try {
      const res = await fetch('/api/trades/missed');
      if (res.ok) {
        const json = await res.json();
        if (json.missed) setMissedTrades(json.missed.slice(0, 5));
      }
    } catch { /* ignore */ }
  };

  useEffect(() => {
    if (user) {
      fetchConnectedBrokers();
    }
  }, [user]);

  useEffect(() => {
    fetchConnectedBrokers();
    fetchMissedTrades();
    fetchDevConfigStatus();

    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === 'BROKER_OAUTH_SUCCESS') {
        setAuthorizingBroker(null);
        fetchConnectedBrokers();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const handleConnectBroker = (broker: BrokerGatewayInfo) => {
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }


    if (broker.code === 'ALPACA') {
      setShowAlpacaModal(true);
      setAlpacaApiKey('');
      setAlpacaApiSecret('');
      setAlpacaIsPaper(true);
      setAlpacaAccountId('');
      setAlpacaError(null);
      return;
    }

    if (broker.code === 'TRADIER') {
      setShowTradierModal(true);
      setTradierToken('');
      setTradierAccountId('');
      setTradierIsPaper(true);
      setTradierError(null);
      return;
    }

    if ((broker.code as string) === 'PUBLIC') {
      setShowPublicModal(true);
      setPublicSecretKey('');
      setPublicAccountId('');
      setPublicError(null);
      return;
    }

    if (broker.code === 'INTERACTIVE_BROKERS') {
      setShowIbkrModal(true);
      setIbkrError(null);
      return;
    }

    if (broker.code === 'ZERODHA') {
      setShowZerodhaModal(true);
      setZerodhaUserId('');
      setZerodhaApiKey('');
      setZerodhaApiSecret('');
      setZerodhaAccessToken('');
      setZerodhaError(null);
      return;
    }

    if (broker.code === 'SHOONYA') {
      setShowShoonyaModal(true);
      setShoonyaError(null);
      return;
    }

    if (broker.code === 'DHAN') {
      setShowDhanModal(true);
      setDhanError(null);
      return;
    }

    if (broker.code === 'FYERS') {
      setShowFyersModal(true);
      setFyersError(null);
      return;
    }

    if (broker.code === 'KOTAK_NEO') {
      setShowKotakModal(true);
      setKotakError(null);
      return;
    }

    if (broker.code === 'ANGELONE') {
      setShowAngelModal(true);
      setAngelError(null);
      return;
    }

    setAuthorizingBroker(broker.code);
    const width = 600;
    const height = 700;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;

    const popup = window.open(
      `/api/broker/oauth/authorize?broker=${broker.code}`,
      `Connect_${broker.name}`,
      `width=${width},height=${height},left=${left},top=${top},status=no,resizable=yes`
    );

    const checkClosed = setInterval(() => {
      if (!popup || popup.closed) {
        clearInterval(checkClosed);
        setAuthorizingBroker(null);
        fetchConnectedBrokers();
      }
    }, 1000);
  };

  const handleAlpacaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }
    if (!alpacaApiKey.trim() || !alpacaApiSecret.trim()) {
      setAlpacaError('Both Alpaca API Key ID and Secret Key are required.');
      return;
    }
    setIsAlpacaLoading(true);
    setAlpacaError(null);

    try {
      const res = await fetch('/api/broker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          broker_name: 'ALPACA',
          account_id: alpacaAccountId.trim().toUpperCase() || (alpacaIsPaper ? 'ALPACA_PAPER' : 'ALPACA_LIVE'),
          api_key: alpacaApiKey.trim(),
          api_secret: alpacaApiSecret.trim(),
          is_paper: alpacaIsPaper,
          broker_metadata: {
            market_type: 'US_MARKETS',
            auth_type: 'BYOK_API_KEY',
            is_paper: alpacaIsPaper,
            connected_at: new Date().toISOString(),
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setAlpacaError(data.error || 'Failed to save Alpaca credentials');
      } else {
        if (data?.broker) {
          setConnectedBrokers((prev) => [
            data.broker,
            ...prev.filter((b: any) => b.broker_name !== data.broker.broker_name),
          ]);
        }
        setShowAlpacaModal(false);
        await fetchConnectedBrokers();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('crucible-broker-connected'));
        }
      }
    } catch (err: any) {
      setAlpacaError(err.message || 'Network error saving Alpaca credentials');
    } finally {
      setIsAlpacaLoading(false);
    }
  };

  const handleTradierSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTradierError(null);

    if (!tradierToken.trim()) {
      setTradierError('Please enter your Tradier Personal Access Token.');
      return;
    }

    setIsTradierLoading(true);
    try {
      const res = await fetch('/api/broker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          broker_name: 'TRADIER',
          account_id: tradierAccountId.trim().toUpperCase() || (tradierIsPaper ? 'TRADIER_SANDBOX' : 'TRADIER_LIVE'),
          access_token: tradierToken.trim(),
          is_paper: tradierIsPaper,
          broker_metadata: {
            market_type: 'US_MARKETS',
            auth_type: 'PERSONAL_ACCESS_TOKEN',
            is_paper: tradierIsPaper,
            connected_at: new Date().toISOString(),
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setTradierError(data.error || 'Failed to verify Tradier Access Token.');
      } else {
        if (data?.broker) {
          setConnectedBrokers((prev) => [
            data.broker,
            ...prev.filter((b: any) => b.broker_name !== data.broker.broker_name),
          ]);
        }
        setShowTradierModal(false);
        await fetchConnectedBrokers();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('crucible-broker-connected'));
        }
      }
    } catch (err: any) {
      setTradierError(err.message || 'Network error saving Tradier token');
    } finally {
      setIsTradierLoading(false);
    }
  };

  const handlePublicSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPublicError(null);

    if (!publicSecretKey.trim()) {
      setPublicError('Please enter your Public.com API Secret Key.');
      return;
    }

    setIsPublicLoading(true);
    try {
      const res = await fetch('/api/broker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          broker_name: 'PUBLIC',
          account_id: publicAccountId.trim().toUpperCase() || 'PUBLIC_LIVE',
          api_secret: publicSecretKey.trim(),
          is_paper: false,
          broker_metadata: {
            market_type: 'US_MARKETS',
            auth_type: 'BYOK_SECRET_KEY',
            is_paper: false,
            connected_at: new Date().toISOString(),
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setPublicError(data.error || 'Failed to verify Public.com Secret Key.');
      } else {
        if (data?.broker) {
          setConnectedBrokers((prev) => [
            data.broker,
            ...prev.filter((b: any) => b.broker_name !== data.broker.broker_name),
          ]);
        }
        setShowPublicModal(false);
        await fetchConnectedBrokers();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('crucible-broker-connected'));
        }
      }
    } catch (err: any) {
      setPublicError(err.message || 'Network error saving Public.com credentials');
    } finally {
      setIsPublicLoading(false);
    }
  };

  const handleIbkrSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }
    setIsIbkrLoading(true);
    setIbkrError(null);

    try {
      const res = await fetch('/api/broker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          broker_name: 'IBKR',
          account_id: `IBKR_${ibkrClientId.trim() || 'CLIENT_1'}`,
          api_key: `${ibkrHost.trim()}:${ibkrPort.trim()}`,
          broker_metadata: {
            market_type: 'US_MARKETS',
            auth_type: 'TWS_GATEWAY',
            host: ibkrHost.trim(),
            port: Number(ibkrPort.trim()) || 7497,
            client_id: Number(ibkrClientId.trim()) || 1,
            connected_at: new Date().toISOString(),
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setIbkrError(data.error || 'Failed to save Interactive Brokers configuration');
      } else {
        setShowIbkrModal(false);
        fetchConnectedBrokers();
      }
    } catch (err: any) {
      setIbkrError(err.message || 'Network error saving Interactive Brokers configuration');
    } finally {
      setIsIbkrLoading(false);
    }
  };

  const handleZerodhaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }
    setIsZerodhaLoading(true);
    setZerodhaError(null);

    try {
      const res = await fetch('/api/broker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          broker_name: 'ZERODHA',
          account_id: zerodhaUserId.trim().toUpperCase() || 'ZERODHA_USER',
          api_key: zerodhaApiKey.trim(),
          api_secret: zerodhaApiSecret.trim(),
          access_token: zerodhaAccessToken.trim() || undefined,
          token_expiry: zerodhaAccessToken.trim() ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() : undefined,
          broker_metadata: {
            market_type: 'EQUITY',
            auth_type: 'BYOK_API_KEY',
            login_mode: 'PERSONAL_KITE_KEY',
            connected_at: new Date().toISOString(),
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setZerodhaError(data.error || 'Failed to save Zerodha credentials');
      } else {
        setShowZerodhaModal(false);
        fetchConnectedBrokers();
      }
    } catch (err: any) {
      setZerodhaError(err.message || 'Network error saving Zerodha credentials');
    } finally {
      setIsZerodhaLoading(false);
    }
  };


  const handleShoonyaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsShoonyaLoading(true);
    setShoonyaError(null);
    try {
      const res = await fetch('/api/broker/shoonya-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: shoonyaUserId,
          password: shoonyaPassword,
          totp: shoonyaTotp || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setShoonyaError(data.error || 'Shoonya Authentication Failed');
      } else {
        setShowShoonyaModal(false);
        fetchConnectedBrokers();
      }
    } catch (err: any) {
      setShoonyaError(err.message || 'Network Error during Shoonya login');
    } finally {
      setIsShoonyaLoading(false);
    }
  };

  const handleDhanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }
    if (!dhanClientId.trim()) {
      setDhanError('Please enter your 10-digit Dhan Client ID');
      return;
    }
    if (!dhanAccessToken.trim()) {
      setDhanError('Please enter your Dhan Access Token from the DhanHQ portal');
      return;
    }

    setIsDhanLoading(true);
    setDhanError(null);

    try {
      const res = await fetch('/api/broker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          broker_name: 'DHAN',
          account_id: dhanClientId.trim(),
          access_token: dhanAccessToken.trim(),
          token_expiry: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          broker_metadata: {
            market_type: 'EQUITY_COMMODITY',
            auth_type: 'DHAN_ACCESS_TOKEN',
            client_id: dhanClientId.trim(),
            session_duration: '24_HOURS',
            connected_at: new Date().toISOString(),
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setDhanError(data.error || 'Failed to save Dhan credentials');
      } else {
        setShowDhanModal(false);
        fetchConnectedBrokers();
      }
    } catch (err: any) {
      setDhanError(err.message || 'Network error saving Dhan credentials');
    } finally {
      setIsDhanLoading(false);
    }
  };

  const handleFyersSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }
    setIsFyersLoading(true);
    setFyersError(null);

    try {
      let rawInput = fyersAuthCode.trim();
      // If user pasted a full redirect URL (e.g. https://...?auth_code=XYZ&state=...)
      if (rawInput.includes('auth_code=')) {
        try {
          const match = rawInput.match(/[?&]auth_code=([^&]+)/);
          if (match && match[1]) {
            rawInput = decodeURIComponent(match[1]);
          }
        } catch {}
      }
      const isToken = rawInput.startsWith('eyJ') || rawInput.length > 150;

      const res = await fetch('/api/broker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          broker_name: 'FYERS',
          account_id: 'FYERS_USER',
          auth_code: !isToken ? rawInput : undefined,
          access_token: isToken ? rawInput : undefined,
          broker_metadata: {
            market_type: 'EQUITY_COMMODITY',
            auth_type: isToken ? 'DIRECT_ACCESS_TOKEN' : 'AUTH_CODE_EXCHANGE',
            connected_at: new Date().toISOString(),
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setFyersError(data.error || 'Failed to validate Fyers authorization code');
      } else {
        setShowFyersModal(false);
        fetchConnectedBrokers();
      }
    } catch (err: any) {
      setFyersError(err.message || 'Network error validating Fyers code');
    } finally {
      setIsFyersLoading(false);
    }
  };

  const handleLaunchFyersOAuth = () => {
    const redirectUrl = fyersCustomRedirect.trim() || 'https://cruciblealgo.com/api/broker/oauth/callback';
    const url = `/api/broker/oauth/authorize?broker=FYERS&redirect_uri=${encodeURIComponent(redirectUrl)}`;
    window.open(url, '_blank');
  };

  const handleKotakSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }

    if (!kotakMobile.trim()) {
      setKotakError('Please enter your registered 10-digit mobile number');
      return;
    }
    if (!kotakUcc.trim()) {
      setKotakError('Please enter your Kotak Neo UCC / Client Code (e.g. K12345)');
      return;
    }
    if (!kotakMpin.trim() || kotakMpin.trim().length !== 6) {
      setKotakError('Please enter your 6-digit Kotak Neo MPIN');
      return;
    }
    if (!kotakTotp.trim()) {
      setKotakError(
        kotakAuthMethod === 'AUTO_PILOT'
          ? 'Please paste your Authenticator TOTP Secret Key (from Kotak Security settings)'
          : 'Please enter today\'s 6-digit TOTP code from your Authenticator app'
      );
      return;
    }

    if (kotakAuthMethod === 'AUTO_PILOT' && kotakTotp.trim().length <= 6) {
      setKotakError(
        'For Auto-Pilot Zero-Touch mode, please paste your Base32 Authenticator Setup Key (e.g. JBSWY3DPEHPK3PXP), not a 6-digit temporary code. Select Option 2 if you only want to enter today\'s 6-digit code.'
      );
      return;
    }

    setIsKotakLoading(true);
    setKotakError(null);

    try {
      const payload: any = {
        consumer_key: kotakConsumerKey.trim() || undefined,
        consumer_secret: kotakConsumerSecret.trim() || undefined,
        mobile_number: kotakMobile.trim(),
        ucc: kotakUcc.trim().toUpperCase(),
        mpin: kotakMpin.trim(),
        totp: kotakTotp.trim(),
      };

      const res = await fetch('/api/broker/kotak-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setKotakError(data.error || 'Failed to authenticate Kotak Neo');
      } else {
        setShowKotakModal(false);
        fetchConnectedBrokers();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('crucible-broker-connected'));
        }
      }
    } catch (err: any) {
      setKotakError(err.message || 'Network error during Kotak Neo authentication');
    } finally {
      setIsKotakLoading(false);
    }
  };

  const handleAngelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }

    if (!angelClientCode.trim()) {
      setAngelError('Please enter your Angel One Client Code');
      return;
    }
    if (!angelMpin.trim()) {
      setAngelError('Please enter your Angel One 4-digit Trading PIN / MPIN');
      return;
    }
    if (!angelTotp.trim()) {
      setAngelError(
        angelAuthMethod === 'AUTO_PILOT'
          ? 'Please paste your Authenticator TOTP Secret Key from smartapi.angelone.in'
          : 'Please enter today\'s 6-digit TOTP code'
      );
      return;
    }

    if (angelAuthMethod === 'AUTO_PILOT' && angelTotp.trim().length <= 6) {
      setAngelError(
        'For Auto-Pilot Zero-Touch mode, please paste your Base32 TOTP Secret Key from SmartAPI portal, not a 6-digit temporary code.'
      );
      return;
    }

    setIsAngelLoading(true);
    setAngelError(null);

    try {
      const res = await fetch('/api/broker/angel-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_code: angelClientCode.trim().toUpperCase(),
          mpin: angelMpin.trim(),
          totp: angelTotp.trim(),
          api_key: angelApiKey.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setAngelError(data.error || 'Failed to authenticate Angel One');
      } else {
        setShowAngelModal(false);
        fetchConnectedBrokers();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('crucible-broker-connected'));
        }
      }
    } catch (err: any) {
      setAngelError(err.message || 'Network error during Angel One authentication');
    } finally {
      setIsAngelLoading(false);
    }
  };

  const handleLaunchAngelOAuth = () => {
    setShowAngelModal(false);
    setAuthorizingBroker('ANGELONE');
    const width = 600;
    const height = 700;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;

    const popup = window.open(
      `/api/broker/oauth/authorize?broker=ANGELONE`,
      `Connect_AngelOne`,
      `width=${width},height=${height},left=${left},top=${top},status=no,resizable=yes`
    );

    const checkClosed = setInterval(() => {
      if (!popup || popup.closed) {
        clearInterval(checkClosed);
        setAuthorizingBroker(null);
        fetchConnectedBrokers();
      }
    }, 1000);
  };

  const handleDisconnect = async (brokerName: string) => {
    if (!confirm(`Disconnect ${brokerName}? Active strategies using this broker will safely auto-pause.`)) return;
    try {
      trackBrokerAction('disconnect', brokerName);
      const res = await fetch(`/api/broker?broker_name=${encodeURIComponent(brokerName)}`, { method: 'DELETE' });
      if (res.ok) {
        await fetchConnectedBrokers();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('crucible-broker-connected'));
          try {
            const ch = new BroadcastChannel('crucible_broker_sync_channel');
            ch.postMessage({ type: 'BROKER_STATE_UPDATED' });
            ch.close();
          } catch {}
        }
      } else {
        const errJson = await res.json().catch(() => ({}));
        alert(errJson.error || 'Failed to disconnect broker');
      }
    } catch { alert('Error disconnecting broker'); }
  };

  const handleKillSwitch = async () => {
    setIsKilling(true);
    trackKillSwitch('execution_gateways_page');
    try {
      const res = await fetch('/api/kill-switch', { method: 'POST' });
      if (res.ok) {
        alert('EMERGENCY KILL SWITCH TRIGGERED: All active strategies halted.');
        setIsKillSwitchModalOpen(false);
      } else alert('Failed to trigger kill switch.');
    } catch { alert('Error triggering kill switch'); }
    finally { setIsKilling(false); }
  };

  const getSessionStatus = (connectedAcc: any): 'active' | 'expiring' | 'expired' | null => {
    if (!connectedAcc) return null;
    const validity = checkBrokerSessionValidity(connectedAcc);
    if (!validity.isValid || validity.status === 'EXPIRED' || validity.status === 'DISCONNECTED') return 'expired';
    if (validity.status === 'EXPIRING') return 'expiring';
    return 'active';
  };

  const getTimeRemainingStr = (connectedAcc?: any) => {
    if (!connectedAcc) return 'Not Connected';
    const validity = checkBrokerSessionValidity(connectedAcc);
    if (!validity.isValid || validity.status === 'EXPIRED') {
      return validity.message || 'Expired (Daily Morning Reset) — Reconnect';
    }
    if (connectedAcc.token_expiry) {
      const diffMs = new Date(connectedAcc.token_expiry).getTime() - Date.now();
      if (diffMs <= 0) return 'Expired — Reconnect';
      const hours = Math.floor(diffMs / (1000 * 60 * 60));
      const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
      if (hours >= 24 * 20) return `${Math.floor(hours / 24)}d left`;
      if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h left`;
      return `${hours}h ${mins}m left`;
    }
    const bName = connectedAcc.broker_name?.toUpperCase();
    if (bName === 'DHAN') {
      return 'Active (Daily Access Token)';
    }
    return 'Authenticated for Today\'s Session (Resets 06:00 AM IST)';
  };

  const filteredBrokers = SUPPORTED_BROKERS.filter(b => {
    if (isUS) return b.marketSegments.includes('US_MARKETS');
    if (marketTab === 'COMMODITY') return b.marketSegments.includes('COMMODITY');
    return b.marketSegments.includes('EQUITY') && !b.marketSegments.includes('US_MARKETS');
  });

  const expiredCount = connectedBrokers.filter(b => {
    const s = getSessionStatus(b);
    return s === 'expired';
  }).length;

  return (
    <div className="w-full max-w-screen-xl mx-auto px-4 lg:px-8 py-6 space-y-0 font-sans">
      {/* ── HOSTED HUB LIVE-KEY SAFETY BANNER ───────────────────── */}
      {!isSelfHosted() && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-100"
        >
          <strong className="text-amber-300">Never enter live trading keys here.</strong>{' '}
          Crucible&apos;s hosted Hub blocks live order execution (<code>403</code>) by design—keep live brokerage keys exclusively inside your own Render/EC2 worker or local <code>crucible.mcpb</code>.
        </div>
      )}

      {/* ── PAGE HEADER ─────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--qp-border)] mb-6">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-sm font-semibold text-[var(--qp-text)] tracking-tight">
            {isSelfHosted() ? 'Brokers' : 'Brokers · Optional — Paper / Read-Only Portfolio Sync'}
          </h1>
          <span className="text-[11px] text-[var(--qp-text-muted)]">
            {isSelfHosted()
              ? 'Connect your local brokerage API for Paper or Live order routing.'
              : 'Optional — Paper / Read-Only Portfolio Sync. Hosted Hub never executes live orders.'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsDocsMenuOpen((v) => !v)}
              className="px-2.5 py-1.5 rounded-md border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:border-[var(--qp-border-hover)] transition cursor-pointer flex items-center gap-1.5"
              title="API docs, auth specs, developer keys & guides"
              aria-expanded={isDocsMenuOpen}
              aria-haspopup="menu"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>API Docs &amp; Keys</span>
              <ChevronDown className={`w-3 h-3 transition-transform ${isDocsMenuOpen ? 'rotate-180' : ''}`} />
            </button>
            {isDocsMenuOpen && (
              <>
                <div className="fixed inset-0 z-40 cursor-default" onClick={() => setIsDocsMenuOpen(false)} aria-hidden="true" />
                <div className="absolute right-0 top-full mt-1.5 w-56 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] shadow-xl z-50 py-1 text-xs" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setIsGuideOpen(!isGuideOpen); setIsDocsMenuOpen(false); }}
                    className="w-full text-left px-3 py-2 flex items-center gap-2 text-[var(--qp-text-muted)] hover:bg-[var(--qp-surface-hover)] hover:text-[var(--qp-text)] cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>Auth Specs</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setIsDevConfigModalOpen(true); setIsDocsMenuOpen(false); }}
                    className="w-full text-left px-3 py-2 flex items-center gap-2 text-[var(--qp-text-muted)] hover:bg-[var(--qp-surface-hover)] hover:text-[var(--qp-text)] cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Developer Keys</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setIsManualOpen(true); setIsDocsMenuOpen(false); }}
                    className="w-full text-left px-3 py-2 flex items-center gap-2 text-[var(--qp-text-muted)] hover:bg-[var(--qp-surface-hover)] hover:text-[var(--qp-text)] cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>User Manual &amp; Docs</span>
                  </button>
                </div>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={fetchConnectedBrokers}
            disabled={isLoading}
            className="p-1.5 rounded-md border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:border-[var(--qp-border-hover)] transition cursor-pointer"
            title="Refresh Sessions"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* ── NOTIFICATIONS ────────────────────────────────────────── */}
      {!user && (
        <div className="mb-4 px-4 py-3 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-sky-500 shrink-0" />
            <div>
              <span className="font-semibold text-[var(--qp-text)]">Sign-in required for live routing:</span>{' '}
              <span className="text-[var(--qp-text-muted)]">Authenticate to link personal broker gateways and stream low-latency feeds.</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsAuthModalOpen(true)}
            className="px-3 py-1.5 rounded-md bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs hover:opacity-90 transition shrink-0 cursor-pointer"
          >
            Sign In / Register
          </button>
        </div>
      )}

      {missedTrades.length > 0 && (
        <div className="mb-4 px-4 py-2.5 rounded-md border border-amber-500/30 bg-amber-500/5 flex items-center gap-2.5 text-xs text-amber-600 dark:text-amber-400">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            <strong>{missedTrades.length} trade{missedTrades.length > 1 ? 's' : ''} skipped:</strong> Signals triggered while broker session was offline. Re-authenticate to resume.
          </span>
        </div>
      )}

      {!isUS && expiredCount > 0 && (
        <div className="mb-4 px-4 py-2.5 rounded-md border border-rose-500/30 bg-rose-500/5 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>{expiredCount} broker session{expiredCount > 1 ? 's' : ''} expired overnight:</strong> SEBI 24H token reset mandates morning re-authentication before 09:15 AM IST.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const firstExpired = connectedBrokers.find(b => getSessionStatus(b) === 'expired');
              if (firstExpired) {
                const matched = SUPPORTED_BROKERS.find(s => s.code === firstExpired.broker_name);
                if (matched) handleConnectBroker(matched);
              }
            }}
            className="px-2.5 py-1 rounded-md bg-rose-500 text-white font-medium text-xs hover:bg-rose-600 transition shrink-0 cursor-pointer"
          >
            Reconnect Expired ({expiredCount})
          </button>
        </div>
      )}

      {/* ── EXPANDABLE AUTH ARCHITECTURE SPECS ───────────────────── */}
      {isGuideOpen && (
        <div className="mb-6 p-4 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--qp-border)]">
            <div className="flex items-center gap-2">
              <Layers className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--qp-text)]">
                Authentication Architecture &amp; Security Specs
              </h2>
            </div>
            <span className="text-[11px] font-sans text-[var(--qp-text-dim)]">
              Encrypted Non-Custodial Broker Vault
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] space-y-1">
              <div className="font-semibold text-[var(--qp-text)] flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-sky-500" />
                <span>1. Platform 1-Click OAuth</span>
              </div>
              <p className="text-[11px] text-[var(--qp-text-muted)]">Upstox • Kotak Neo • Angel One • Dhan • Fyers</p>
              <p className="text-[11px] text-[var(--qp-text-dim)]">Official broker window opens. Users login via Mobile + OTP/MPIN. Zero developer API fees charged.</p>
            </div>
            <div className="p-3 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] space-y-1">
              <div className="font-semibold text-[var(--qp-text)] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-amber-500" />
                <span>2. Bring Your Own Key (BYOK)</span>
              </div>
              <p className="text-[11px] text-[var(--qp-text-muted)]">Zerodha Kite, Dhan, Upstox, Fyers, Angel One, Kotak Neo, Shoonya</p>
              <p className="text-[11px] text-[var(--qp-text-dim)]">Connect your own Indian broker API credentials in your self-hosted cloud worker.</p>
            </div>
            <div className="p-3 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] space-y-1">
              <div className="font-semibold text-[var(--qp-text)] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                <span>3. US &amp; Global API Brokers</span>
              </div>
              <p className="text-[11px] text-[var(--qp-text-muted)]">Alpaca, Tradier, Public, Charles Schwab, Interactive Brokers</p>
              <p className="text-[11px] text-[var(--qp-text-dim)]">Persistent tokens with zero daily resets. Free paper sandboxes and non-custodial BYOK execution.</p>
            </div>
          </div>
        </div>
      )}

      {/* ── SEGMENT TABS ─────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--qp-border)] mb-6">
        <div className="flex items-center gap-1">
        {isUS ? (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-xs font-semibold text-[var(--qp-text)] shrink-0 shadow-xs mb-1">
            <CountryFlag country="US" className="w-4 h-2.5 rounded-2xs" />
            <span>US Broker Gateways ({SUPPORTED_BROKERS.filter(b => b.marketSegments.includes('US_MARKETS')).length})</span>
          </div>
        ) : (
          (['EQUITY', ...(ENABLE_LEGACY_MARKETS ? ['COMMODITY'] : [])] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setMarketTab(tab as any)}
              className={`px-3.5 py-2 text-xs font-medium transition cursor-pointer border-b-2 -mb-[1px] ${
                marketTab === tab
                  ? 'border-[var(--qp-text)] text-[var(--qp-text)] font-semibold'
                  : 'border-transparent text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
              }`}
            >
              {tab === 'EQUITY' ? (
                <span className="flex items-center gap-1.5">
                  <CountryFlag country="IN" className="w-3.5 h-2.5 rounded-2xs" />
                  <span>Indian Brokers ({SUPPORTED_BROKERS.filter(b => b.marketSegments.includes('EQUITY') && !b.marketSegments.includes('US_MARKETS')).length})</span>
                </span>
              ) : (
                <span className="flex items-center gap-1.5">
                  <CountryFlag country="MCX" className="w-3.5 h-2.5 rounded-2xs" />
                  <span>MCX Commodities</span>
                </span>
              )}
            </button>
          ))
        )}
        </div>
        <MarketRegimeToggle variant="compact" className="mb-1" />
      </div>

      {/* ── CONTEXTUAL SEGMENT GUIDANCE ── */}
      {ENABLE_LEGACY_MARKETS && marketTab === 'COMMODITY' && (
        <div className="mb-6 p-3 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] text-xs text-[var(--qp-text-muted)] flex items-start gap-2.5">
          <Coins className="w-4 h-4 text-[var(--qp-text)] shrink-0 mt-0.5" />
          <div>
            <span className="text-[var(--qp-text)] font-semibold block mb-0.5">MCX Commodity Multi-Segment Demat Execution</span>
            Commodity strategies (Gold, Silver, Crude Oil, Natural Gas) execute via your connected multi-asset Indian broker (Upstox, Angel One, Zerodha, Dhan, Fyers) with the <span className="font-sans font-semibold text-[var(--qp-text)]">MCX</span> segment enabled.
          </div>
        </div>
      )}



      {/* ── BROKER CARDS GRID ────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 mb-8">
        {filteredBrokers.map((broker) => {
          const connectedAcc = connectedBrokers.find((b) => b.broker_name === broker.code && b.is_active);
          const isConnected = Boolean(connectedAcc);
          const sessionStatus = getSessionStatus(connectedAcc);
          const referralUrl = BROKER_AFFILIATE_LINKS[broker.code as keyof typeof BROKER_AFFILIATE_LINKS];
          const isAuthorizing = authorizingBroker === broker.code;

          return (
            <div
              key={broker.id}
              className={`border rounded-md p-4 bg-[var(--qp-surface)] flex flex-col justify-between transition-colors ${
                sessionStatus === 'expired'
                  ? 'border-rose-500/50'
                  : sessionStatus === 'expiring'
                  ? 'border-amber-500/50'
                  : isConnected
                  ? 'border-emerald-500/40 bg-emerald-500/[0.02]'
                  : 'border-[var(--qp-border)] hover:border-[var(--qp-border-hover)]'
              }`}
            >
              <div>
                {/* Header: Logo + Status */}
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="h-8 w-8 rounded-md bg-[var(--qp-bg)] border border-[var(--qp-border)] flex items-center justify-center shrink-0">
                    {broker.logoNode}
                  </div>
                  {sessionStatus === 'active' ? (
                    <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Connected
                    </span>
                  ) : sessionStatus === 'expiring' ? (
                    <span className="flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                      Expiring
                    </span>
                  ) : sessionStatus === 'expired' ? (
                    <span className="flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                      Expired
                    </span>
                  ) : user ? (
                    <span className="text-[11px] text-[var(--qp-text-dim)] flex items-center gap-1 font-sans">
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--qp-border)]" />
                      Not linked
                    </span>
                  ) : null}
                </div>

                {/* Name & crisp spec line */}
                <div className="mb-2">
                  <h3 className="text-xs font-semibold text-[var(--qp-text)] tracking-tight truncate">
                    {broker.name}
                  </h3>
                  <span className="text-[11px] font-sans text-[var(--qp-text-muted)] block truncate" title={broker.subTitle}>
                    {broker.subTitle}
                  </span>
                </div>

                {/* Active Session Info */}
                {isConnected && connectedAcc && (
                  <div className="p-2 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] text-[11px] font-sans space-y-1 mb-3">
                    <div className="flex justify-between items-center">
                      <span className="text-[var(--qp-text-dim)]">Account:</span>
                      <span className="font-semibold text-[var(--qp-text)]">{connectedAcc.account_id}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[var(--qp-text-dim)]">Session:</span>
                      <span className="text-[var(--qp-text)]">{getTimeRemainingStr(connectedAcc)}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 pt-2.5 border-t border-[var(--qp-border)]">
                {isConnected && sessionStatus === 'active' ? (
                  <div className="grid grid-cols-2 gap-1.5 flex-1">
                    <button
                      type="button"
                      onClick={() => handleConnectBroker(broker)}
                      disabled={isAuthorizing}
                      className="min-h-[34px] py-1.5 px-2.5 rounded-lg border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] text-xs font-medium transition active:scale-[0.97] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${isAuthorizing ? 'animate-spin' : ''}`} />
                      <span>{isAuthorizing ? 'Syncing...' : 'Sync'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDisconnect(broker.code)}
                      className="min-h-[34px] py-1.5 px-2.5 rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 text-xs font-medium transition active:scale-[0.97] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      <span>Disconnect</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleConnectBroker(broker)}
                    disabled={isAuthorizing}
                    className="flex-1 min-h-[36px] py-1.5 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-700 font-medium text-xs transition active:scale-[0.97] cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {isAuthorizing ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Zap className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isAuthorizing
                        ? 'Authorizing...'
                        : sessionStatus === 'expired'
                        ? `Reconnect ${broker.name}`
                        : `Connect ${broker.name}`}
                    </span>
                  </button>
                )}

                {referralUrl && (
                  <a
                    href={referralUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-2.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] text-[11px] text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition flex items-center justify-center gap-1 cursor-pointer shrink-0"
                    title={broker.marketSegments.includes('US_MARKETS') ? 'Open brokerage account' : 'Open Demat account'}
                  >
                    <span>{broker.marketSegments.includes('US_MARKETS') ? 'Account' : 'Demat'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* ── ACTIVE SESSIONS VAULT ────────────────────────────────── */}
      <div className="border border-[var(--qp-border)] rounded-md overflow-hidden mb-8">
        <div className="px-4 py-3 border-b border-[var(--qp-border)] bg-[var(--qp-surface)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--qp-text)]">
              Active Hardware-Isolated Sessions ({connectedBrokers.length})
            </h2>
          </div>
          <span className="text-[11px] font-sans text-[var(--qp-text-dim)]">AES-256 GCM Envelope Encryption</span>
        </div>

        {connectedBrokers.length === 0 ? (
          <div className="text-center py-8 text-[var(--qp-text-dim)] text-xs bg-[var(--qp-surface)]">
            <Lock className="w-5 h-5 mx-auto mb-1.5 opacity-50" />
            <p>No active broker sessions authenticated.</p>
            <p className="text-[11px] mt-0.5">Connect a gateway above to route live trades.</p>
          </div>
        ) : (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[var(--qp-bg)]">
            {connectedBrokers.filter((b) => isBrokerVisible(b.broker_name)).map((b) => {
              const matched = SUPPORTED_BROKERS.find((s) => s.code === b.broker_name);
              const sessionStatus = getSessionStatus(b);

              return (
                <div
                  key={b.id || b.broker_name}
                  className="p-3 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] flex items-center justify-between"
                >
                  <div className="flex items-center gap-2.5">
                    {matched && (
                      <div className="h-7 w-7 rounded-md bg-[var(--qp-bg)] border border-[var(--qp-border)] flex items-center justify-center shrink-0">
                        {matched.logoNode}
                      </div>
                    )}
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-[var(--qp-text)]">{b.broker_name}</span>
                        <span className={`text-[10px] font-sans px-1.5 py-0.2 rounded border ${
                          sessionStatus === 'expired'
                            ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                            : sessionStatus === 'expiring'
                            ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                            : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                        }`}>
                          {sessionStatus === 'expired' ? 'EXPIRED' : sessionStatus === 'expiring' ? 'EXPIRING' : 'ACTIVE'}
                        </span>
                      </div>
                      <p className="text-[11px] font-sans text-[var(--qp-text-dim)]">ID: {b.account_id}</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-sans text-[var(--qp-text-dim)]">AES-256</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── 🇺🇸 ALPACA MARKETS BYOK MODAL ── */}
      {showAlpacaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl max-w-lg w-full p-6 shadow-2xl space-y-4 relative text-slate-900 dark:text-zinc-100 max-h-[92vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setShowAlpacaModal(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-white p-1 rounded-md cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
                <AlpacaLogo className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white font-sans">
                    Connect Alpaca Markets
                  </h3>
                  <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 dark:text-amber-400 font-bold border border-amber-500/25 inline-flex items-center gap-1">
                    <CountryFlag country="US" className="w-3.5 h-2.5 rounded-2xs" />
                    <span>US BYOK</span>
                  </span>
                </div>
                <span className="text-[11px] font-sans text-slate-500 dark:text-zinc-400">
                  NYSE &amp; NASDAQ Equities &amp; Options • Direct REST &amp; WebSocket
                </span>
              </div>
            </div>

            {/* Trading Mode Toggle (Paper Sandbox vs Live) */}
            <div className="p-1 rounded-lg bg-[var(--qp-bg)] border border-[var(--qp-border)] grid grid-cols-2 gap-1 text-xs">
              <button
                type="button"
                onClick={() => setAlpacaIsPaper(true)}
                className={`py-2 rounded-md font-medium transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  alpacaIsPaper
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold border border-amber-500/30'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                }`}
              >
                <span>Paper Sandbox ($100k)</span>
              </button>
              <button
                type="button"
                onClick={() => setAlpacaIsPaper(false)}
                className={`py-2 rounded-md font-medium transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  !alpacaIsPaper
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/30'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Live Trading</span>
              </button>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] text-xs font-sans text-slate-600 dark:text-zinc-400 space-y-1.5 leading-relaxed">
              <p>
                Alpaca API keys are 100% persistent (no morning 2FA token resets). Paper trading developer accounts can be created in 60 seconds without a US SSN or US bank account.
              </p>
              <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-zinc-500">
                <span>Generate your keys at:</span>
                <a
                  href="https://app.alpaca.markets/signup"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-amber-600 dark:text-amber-400 underline font-bold inline-flex items-center gap-0.5"
                >
                  <span>app.alpaca.markets</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <form onSubmit={handleAlpacaSubmit} className="space-y-3 font-sans text-xs">
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                  API Key ID * ({alpacaIsPaper ? 'starts with PK...' : 'starts with AK...'})
                </label>
                <input
                  type="text"
                  required
                  placeholder={alpacaIsPaper ? 'e.g. PK0123456789ABCDEF' : 'e.g. AK0123456789ABCDEF'}
                  value={alpacaApiKey}
                  onChange={(e) => setAlpacaApiKey(e.target.value)}
                  className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                  API Secret Key *
                </label>
                <input
                  type="password"
                  required
                  placeholder="Paste your Alpaca API Secret Key"
                  value={alpacaApiSecret}
                  onChange={(e) => setAlpacaApiSecret(e.target.value)}
                  className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                  Account Nickname (Optional)
                </label>
                <input
                  type="text"
                  placeholder={alpacaIsPaper ? 'Alpaca US Paper Desk' : 'Alpaca US Live Account'}
                  value={alpacaAccountId}
                  onChange={(e) => setAlpacaAccountId(e.target.value)}
                  className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              {alpacaError && (
                <div className="p-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{alpacaError}</span>
                </div>
              )}

              <div className="p-3 rounded-md bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[11px] text-[var(--qp-text-muted)] leading-relaxed">
                <strong className="text-[var(--qp-text)]">Authorize Crucible:</strong> By allowing Crucible to access your Alpaca account, you are granting Crucible access to your account information and authorization to place transactions in your account at your direction. Alpaca does not warrant or guarantee that Crucible will work as advertised or expected. Before authorizing,{' '}
                <a href="/about" className="underline text-[var(--qp-text)]">learn more about Crucible</a>.
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowAlpacaModal(false)}
                  className="flex-1 py-2.5 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] text-slate-700 dark:text-zinc-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isAlpacaLoading || !alpacaApiKey.trim() || !alpacaApiSecret.trim()}
                  className="flex-1 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 text-amber-950 font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm"
                >
                  {isAlpacaLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                  <span>{isAlpacaLoading ? 'Verifying with Alpaca...' : 'Verify & Vault Keys'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 🇺🇸 TRADIER PERSONAL ACCESS TOKEN MODAL ── */}
      {showTradierModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl max-w-lg w-full p-6 shadow-2xl space-y-4 relative text-slate-900 dark:text-zinc-100 max-h-[92vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setShowTradierModal(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-white p-1 rounded-md cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                <TradierLogo className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white font-sans">
                    Connect Tradier Brokerage
                  </h3>
                  <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 dark:text-emerald-400 font-bold border border-emerald-500/25 inline-flex items-center gap-1">
                    <CountryFlag country="US" className="w-3.5 h-2.5 rounded-2xs" />
                    <span>US Equities &amp; ETFs</span>
                  </span>
                </div>
                <span className="text-[11px] font-sans text-slate-500 dark:text-zinc-400">
                  Personal API Access Token • 120 req/min REST • Regular + 2h Extended Hours
                </span>
              </div>
            </div>

            <div className="p-1 rounded-lg bg-[var(--qp-bg)] border border-[var(--qp-border)] grid grid-cols-2 gap-1 text-xs">
              <button
                type="button"
                onClick={() => setTradierIsPaper(true)}
                className={`py-2 rounded-md font-medium transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  tradierIsPaper
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold border border-amber-500/30'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                }`}
              >
                <span>Sandbox (Paper)</span>
              </button>
              <button
                type="button"
                onClick={() => setTradierIsPaper(false)}
                className={`py-2 rounded-md font-medium transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  !tradierIsPaper
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/30'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                }`}
              >
                <span>Live Brokerage</span>
              </button>
            </div>

            <form onSubmit={handleTradierSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  Tradier Personal Access Token *
                </label>
                <input
                  type="password"
                  value={tradierToken}
                  onChange={(e) => setTradierToken(e.target.value)}
                  placeholder="Paste Bearer Access Token from developer.tradier.com"
                  className="w-full px-3 py-2 rounded-md bg-[var(--qp-bg)] border border-[var(--qp-border)] text-xs font-mono focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  Account Number (Optional — auto-detected on verify)
                </label>
                <input
                  type="text"
                  value={tradierAccountId}
                  onChange={(e) => setTradierAccountId(e.target.value)}
                  placeholder="e.g. VA00000001"
                  className="w-full px-3 py-2 rounded-md bg-[var(--qp-bg)] border border-[var(--qp-border)] text-xs font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>

              {tradierError && (
                <div className="p-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{tradierError}</span>
                </div>
              )}

              <div className="p-3 rounded-md bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[11px] text-[var(--qp-text-muted)] leading-relaxed">
                Non-custodial connection: Your token is encrypted via envelope KMS and only used to read balances/positions and route human-approved equity &amp; ETF orders to Tradier.
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowTradierModal(false)}
                  className="flex-1 py-2.5 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] text-slate-700 dark:text-zinc-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isTradierLoading || !tradierToken.trim()}
                  className="flex-1 py-2.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-emerald-950 font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm"
                >
                  {isTradierLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                  <span>{isTradierLoading ? 'Verifying with Tradier...' : 'Verify & Vault Token'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 🇺🇸 PUBLIC.COM BYOK MODAL ── */}
      {showPublicModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl max-w-lg w-full p-6 shadow-2xl space-y-4 relative text-slate-900 dark:text-zinc-100 max-h-[92vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setShowPublicModal(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-white p-1 rounded-md cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0">
                <span className="text-base font-bold text-indigo-400">P</span>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white font-sans">
                    Connect Public.com
                  </h3>
                  <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400 font-bold border border-indigo-500/25 inline-flex items-center gap-1">
                    <CountryFlag country="US" className="w-3.5 h-2.5 rounded-2xs" />
                    <span>US BYOK</span>
                  </span>
                </div>
                <span className="text-[11px] font-sans text-slate-500 dark:text-zinc-400">
                  Self-Serve Secret Key • US Stocks, ETFs &amp; Options
                </span>
              </div>
            </div>

            <form onSubmit={handlePublicSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  Public.com API Secret Key *
                </label>
                <input
                  type="password"
                  value={publicSecretKey}
                  onChange={(e) => setPublicSecretKey(e.target.value)}
                  placeholder="Paste API Secret Key from Public.com Account Settings"
                  className="w-full px-3 py-2 rounded-md bg-[var(--qp-bg)] border border-[var(--qp-border)] text-xs font-mono focus:outline-none focus:border-indigo-500"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  Account ID (Optional — auto-detected on verify)
                </label>
                <input
                  type="text"
                  value={publicAccountId}
                  onChange={(e) => setPublicAccountId(e.target.value)}
                  placeholder="Auto-detected from Public.com"
                  className="w-full px-3 py-2 rounded-md bg-[var(--qp-bg)] border border-[var(--qp-border)] text-xs font-mono focus:outline-none focus:border-indigo-500"
                />
              </div>

              {publicError && (
                <div className="p-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{publicError}</span>
                </div>
              )}

              <div className="p-3 rounded-md bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[11px] text-[var(--qp-text-muted)] leading-relaxed">
                Non-custodial BYOK: Crucible exchanges your Secret Key via Public.com&apos;s personal token endpoint, encrypts it with KMS, and verifies your account before storing.
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowPublicModal(false)}
                  className="flex-1 py-2.5 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] text-slate-700 dark:text-zinc-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPublicLoading || !publicSecretKey.trim()}
                  className="flex-1 py-2.5 rounded-md bg-indigo-500 hover:bg-indigo-400 text-white font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm"
                >
                  {isPublicLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                  <span>{isPublicLoading ? 'Verifying with Public.com...' : 'Verify & Vault Key'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 🇺🇸 INTERACTIVE BROKERS (IBKR) MODAL ── */}
      {showIbkrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl max-w-lg w-full p-6 shadow-2xl space-y-4 relative text-slate-900 dark:text-zinc-100 max-h-[92vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setShowIbkrModal(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-white p-1 rounded-md cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center shrink-0">
                <IBKRLogo className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white font-sans">
                    Interactive Brokers (IBKR)
                  </h3>
                  <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-red-500/15 text-red-500 dark:text-red-400 font-bold border border-red-500/25">
                    Global Prime
                  </span>
                </div>
                <span className="text-[11px] font-sans text-slate-500 dark:text-zinc-400">
                  TWS API &amp; Client Portal Gateway • ib_async Bridge
                </span>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] text-xs font-sans text-slate-600 dark:text-zinc-400 space-y-1.5 leading-relaxed">
              <p>
                Crucible connects to your running <strong>Trader Workstation (TWS)</strong> or <strong>IB Gateway</strong> locally via async sockets (<code>ib_async</code>), or exports compiled institutional Python execution scripts.
              </p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-500">
                Ensure TWS &gt; Global Configuration &gt; API &gt; Settings &gt; &quot;Enable ActiveX and Socket Clients&quot; is checked.
              </p>
            </div>

            <form onSubmit={handleIbkrSubmit} className="space-y-3 font-sans text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                    Host / IP *
                  </label>
                  <input
                    type="text"
                    required
                    value={ibkrHost}
                    onChange={(e) => setIbkrHost(e.target.value)}
                    placeholder="127.0.0.1"
                    className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-red-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                    Port *
                  </label>
                  <input
                    type="text"
                    required
                    value={ibkrPort}
                    onChange={(e) => setIbkrPort(e.target.value)}
                    placeholder="7497 (Paper) / 7496 (Live)"
                    className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-red-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                  Socket Client ID (1–999)
                </label>
                <input
                  type="text"
                  value={ibkrClientId}
                  onChange={(e) => setIbkrClientId(e.target.value)}
                  placeholder="1"
                  className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-red-500"
                />
              </div>

              {ibkrError && (
                <div className="p-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{ibkrError}</span>
                </div>
              )}

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowIbkrModal(false)}
                  className="flex-1 py-2.5 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] text-slate-700 dark:text-zinc-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isIbkrLoading || !ibkrHost.trim() || !ibkrPort.trim()}
                  className="flex-1 py-2.5 rounded-md bg-red-600 hover:bg-red-500 text-white font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm"
                >
                  {isIbkrLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                  <span>{isIbkrLoading ? 'Saving...' : 'Save IBKR Config'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── ZERODHA KITE BYOK MODAL ── */}
      {showZerodhaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-md max-w-md w-full p-6 shadow-2xl space-y-4 relative text-slate-900 dark:text-zinc-100">
            <button
              onClick={() => setShowZerodhaModal(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-white p-1 rounded-md cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-md bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] flex items-center justify-center">
                <ZerodhaLogo className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white font-sans">Connect Zerodha Kite (BYOK)</h3>
                <span className="text-[11px] font-sans text-slate-500 dark:text-zinc-400">Personal KiteConnect Developer Credentials</span>
              </div>
            </div>

            <div className="p-3 rounded-md bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] text-xs font-sans text-slate-600 dark:text-zinc-400 space-y-1 leading-relaxed">
              <p>
                Zerodha requires a ₹2,000/month KiteConnect API subscription. To keep your platform fees zero, Crucible supports <strong>Bring-Your-Own-Key</strong>.
              </p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-500">
                Get your API Key &amp; Secret from{' '}
                <a href="https://kite.trade" target="_blank" rel="noopener noreferrer" className="text-sky-600 dark:text-sky-400 underline font-bold">
                  kite.trade
                </a>.
              </p>
            </div>

            <form onSubmit={handleZerodhaSubmit} className="space-y-3 font-sans text-xs">
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-zinc-400 uppercase mb-1">Zerodha Client ID *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. AB1234"
                  value={zerodhaUserId}
                  onChange={(e) => setZerodhaUserId(e.target.value)}
                  className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-white"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 dark:text-zinc-400 uppercase mb-1">Kite API Key *</label>
                <input
                  type="text"
                  required
                  placeholder="Paste KiteConnect API Key"
                  value={zerodhaApiKey}
                  onChange={(e) => setZerodhaApiKey(e.target.value)}
                  className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-white"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 dark:text-zinc-400 uppercase mb-1">Kite API Secret *</label>
                <input
                  type="password"
                  required
                  placeholder="Paste KiteConnect API Secret"
                  value={zerodhaApiSecret}
                  onChange={(e) => setZerodhaApiSecret(e.target.value)}
                  className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-white"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                  Active Access Token (Optional — Instant Connect)
                </label>
                <input
                  type="password"
                  placeholder="If you already generated today's session token"
                  value={zerodhaAccessToken}
                  onChange={(e) => setZerodhaAccessToken(e.target.value)}
                  className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-white"
                />
              </div>

              {zerodhaError && (
                <div className="p-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{zerodhaError}</span>
                </div>
              )}

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowZerodhaModal(false)}
                  className="flex-1 py-2.5 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] text-slate-700 dark:text-zinc-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isZerodhaLoading || !zerodhaApiKey || !zerodhaApiSecret}
                  className="flex-1 py-2.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm btn-solid-action text-always-white"
                >
                  {isZerodhaLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
                  <span>{isZerodhaLoading ? 'Vaulting...' : 'Save & Vault Keys'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}



      {/* ── FINVASIA SHOONYA SSO MODAL ── */}
      {showShoonyaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-md max-w-md w-full p-6 shadow-2xl space-y-4 relative text-slate-900 dark:text-zinc-100">
            <button onClick={() => setShowShoonyaModal(false)} className="absolute top-5 right-5 text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-white p-1 rounded-md cursor-pointer">
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-md bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] flex items-center justify-center">
                <ShoonyaLogo className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white font-sans">Connect Finvasia Shoonya</h3>
                <span className="text-[11px] font-sans text-slate-500 dark:text-zinc-400">Zero Brokerage SSO Authentication</span>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-zinc-400 font-sans leading-relaxed">
              Login securely with your Shoonya trading credentials. Crucible will encrypt your session credentials for automated daily renewal.
            </p>

            <form onSubmit={handleShoonyaSubmit} className="space-y-3 font-sans text-xs">
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-zinc-400 uppercase mb-1">Shoonya User ID / Client ID *</label>
                <input type="text" required placeholder="e.g. FA109284" value={shoonyaUserId} onChange={(e) => setShoonyaUserId(e.target.value)}
                  className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-white" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-zinc-400 uppercase mb-1">Trading Password *</label>
                <input type="password" required placeholder="Shoonya Password" value={shoonyaPassword} onChange={(e) => setShoonyaPassword(e.target.value)}
                  className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-white" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-zinc-400 uppercase mb-1">TOTP / PIN (Optional)</label>
                <input type="password" inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit TOTP / PIN" value={shoonyaTotp} onChange={(e) => setShoonyaTotp(e.target.value)}
                  className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-white" />
              </div>

              {shoonyaError && (
                <div className="p-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{shoonyaError}</span>
                </div>
              )}

              <div className="pt-2 flex gap-3">
                <button type="button" onClick={() => setShowShoonyaModal(false)}
                  className="flex-1 py-2.5 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] text-slate-700 dark:text-zinc-300 font-semibold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={isShoonyaLoading || !shoonyaUserId || !shoonyaPassword}
                  className="flex-1 py-2.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm btn-solid-action text-always-white">
                  {isShoonyaLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
                  <span>{isShoonyaLoading ? 'Authenticating...' : 'Connect Shoonya'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── DHAN AUTO-RENEWING 30-DAY MODAL ── */}
      {showDhanModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-md max-w-md w-full p-6 shadow-2xl space-y-4 relative text-slate-900 dark:text-zinc-100">
            <button
              onClick={() => setShowDhanModal(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-white p-1 rounded-md cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-md bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] flex items-center justify-center">
                <DhanLogo className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white font-sans">Connect Dhan (DhanHQ)</h3>
                <span className="text-[11px] font-sans text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  Daily 24h Session (SEBI Mandated)
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-md bg-emerald-500/[0.08] border border-emerald-500/20 text-xs text-slate-700 dark:text-emerald-300/90 space-y-1.5 leading-relaxed font-sans">
              <div className="font-bold flex items-center gap-1.5 text-emerald-800 dark:text-emerald-400 font-sans text-[11px] uppercase tracking-wide">
                <CheckCircle2 className="w-3.5 h-3.5" />
                SEBI Algorithmic Trading Compliance
              </div>
              <p className="text-[11px] text-slate-600 dark:text-zinc-300">
                Per SEBI cybersecurity regulations, DhanHQ session tokens are valid for 24 hours. Generate your access token from <strong>web.dhan.co</strong> and paste it below. Crucible immediately verifies your credentials and synchronizes live market data & execution.
              </p>
            </div>

            <div className="p-3 rounded-md bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] text-[11px] text-slate-600 dark:text-zinc-400 space-y-1.5 leading-relaxed">
              <span className="font-semibold text-slate-800 dark:text-zinc-200">How to get your token:</span>
              <ol className="list-decimal list-inside space-y-0.5 text-slate-600 dark:text-zinc-400">
                <li>Log in to <a href="https://web.dhan.co" target="_blank" rel="noopener noreferrer" className="text-sky-600 dark:text-sky-400 underline font-semibold">web.dhan.co</a></li>
                <li>Go to <strong>My Profile &gt; Access DhanHQ APIs</strong></li>
                <li>Click <strong>Generate new Access Token</strong> and paste below</li>
              </ol>
              <div className="pt-1 text-[10px] text-emerald-600 dark:text-emerald-400 border-t border-slate-200/60 dark:border-white/[0.06]">
                ✓ Free Trading APIs enabled. Crucible seamlessly blends official exchange data feeds for Market Intel, Option Chain, and OI analytics.
              </div>
            </div>

            <form onSubmit={handleDhanSubmit} className="space-y-3 font-sans text-xs">
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                  Dhan Client ID *
                </label>
                <input
                  type="text"
                  required
                  placeholder="10-digit Dhan Client ID (e.g. 1000000000)"
                  value={dhanClientId}
                  onChange={(e) => setDhanClientId(e.target.value)}
                  className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 font-sans"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                  Dhan Access Token (JWT) *
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Paste JWT Access Token from DhanHQ portal"
                  value={dhanAccessToken}
                  onChange={(e) => setDhanAccessToken(e.target.value)}
                  className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 font-sans text-[11px] resize-none"
                />
              </div>

              {dhanError && (
                <div className="p-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{dhanError}</span>
                </div>
              )}

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowDhanModal(false)}
                  className="flex-1 py-2.5 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] text-slate-700 dark:text-zinc-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isDhanLoading || !dhanClientId || !dhanAccessToken}
                  className="flex-1 py-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm btn-solid-action text-always-white"
                >
                  {isDhanLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
                  <span>{isDhanLoading ? 'Connecting...' : 'Connect & Auto-Renew'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── FYERS API V3 CONNECTION MODAL ── */}
      {showFyersModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-md max-w-md w-full p-6 shadow-2xl space-y-4 relative text-slate-900 dark:text-zinc-100">
            <button
              onClick={() => setShowFyersModal(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-white p-1 rounded-md cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-md bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] flex items-center justify-center">
                <FyersLogo className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white font-sans">Connect Fyers API v3</h3>
                <span className="text-[11px] font-sans text-slate-500 dark:text-zinc-400">Equity &amp; MCX Commodities</span>
              </div>
            </div>

            <div className="p-3.5 rounded-md bg-blue-500/[0.08] border border-blue-500/20 text-xs text-slate-700 dark:text-blue-300 space-y-2 leading-relaxed">
              <div className="font-bold flex items-center gap-1.5 text-blue-900 dark:text-blue-300 font-sans text-[11px] uppercase tracking-wide">
                <Zap className="w-3.5 h-3.5" />
                Method 1: Full-Window OAuth Login
              </div>
              <p className="text-[11px] text-slate-600 dark:text-zinc-300">
                To prevent Chrome popup cookie isolation and OTP/PIN reloading loops, launch Fyers in a full browser window:
              </p>
              <button
                type="button"
                onClick={handleLaunchFyersOAuth}
                className="w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer text-xs shadow-sm transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Fyers Login (New Tab)</span>
              </button>
            </div>

            <div className="relative flex py-1 items-center">
              <div className="flex-grow border-t border-slate-200 dark:border-white/[0.08]"></div>
              <span className="flex-shrink mx-2 text-[11px] font-sans uppercase text-slate-400 dark:text-zinc-500">
                or validate auth code
              </span>
              <div className="flex-grow border-t border-slate-200 dark:border-white/[0.08]"></div>
            </div>

            <form onSubmit={handleFyersSubmit} className="space-y-3 font-sans text-xs">
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                  Auth Code or Access Token *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Paste auth_code from redirect URL or token"
                  value={fyersAuthCode}
                  onChange={(e) => setFyersAuthCode(e.target.value)}
                  className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 font-sans text-[11px]"
                />
                <p className="text-[10px] text-slate-400 dark:text-zinc-500 mt-1">
                  If Fyers redirects to the callback or success page, copy the code from the URL bar (e.g. <code>?auth_code=...</code>) and paste it here.
                </p>
              </div>

              {fyersError && (
                <div className="p-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{fyersError}</span>
                </div>
              )}

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowFyersModal(false)}
                  className="flex-1 py-2.5 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] text-slate-700 dark:text-zinc-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isFyersLoading || !fyersAuthCode.trim()}
                  className="flex-1 py-2.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm btn-solid-action text-always-white"
                >
                  {isFyersLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
                  <span>{isFyersLoading ? 'Validating...' : 'Validate & Connect'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── KOTAK NEO TRADE API V2 MODAL ── */}
      {showKotakModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-3 sm:p-4">
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-md max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4 relative text-slate-900 dark:text-zinc-100 max-h-[92vh] overflow-y-auto">
            <button
              onClick={() => setShowKotakModal(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-white p-1 rounded-md cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-md bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] flex items-center justify-center shrink-0">
                <KotakNeoLogo className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white font-sans">Connect Kotak Neo</h3>
                <span className="text-[11px] font-sans text-emerald-600 dark:text-emerald-400 font-semibold">Trade API v2 &bull; Zero Brokerage Gateway</span>
              </div>
            </div>

            <form onSubmit={handleKotakSubmit} className="space-y-3.5 font-sans text-xs">
              {/* 🌟 OPTION 1: ZERO-TOUCH AUTO-PILOT (PRIORITIZED & MUCH BIGGER) */}
              <div
                onClick={() => setKotakAuthMethod('AUTO_PILOT')}
                className={`p-4 sm:p-4.5 rounded-md border-2 transition-all cursor-pointer space-y-3 ${
                  kotakAuthMethod === 'AUTO_PILOT'
                    ? 'border-[var(--qp-text)] bg-[var(--qp-bg-secondary)]'
                    : 'border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.15] bg-slate-50/50 dark:bg-white/[0.02]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center transition-colors ${
                        kotakAuthMethod === 'AUTO_PILOT'
                          ? 'border-[var(--qp-text)] bg-[var(--qp-text)]'
                          : 'border-slate-400 dark:border-zinc-500'
                      }`}
                    >
                      {kotakAuthMethod === 'AUTO_PILOT' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </div>
                    <span className="font-bold text-sm text-slate-900 dark:text-white font-sans">
                      Option 1: Zero-Touch Auto-Pilot
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-sans uppercase bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 whitespace-nowrap">
                    Recommended &bull; Never Log In Again
                  </span>
                </div>

                <p className="text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed pl-6">
                  Crucible securely stores your Authenticator Setup Key in a KMS-isolated vault. Every trading morning at <strong>08:30 AM IST</strong>, our engine silently re-authenticates your session. Your live strategies run uninterrupted without daily prompts.
                </p>

                {/* Step-by-Step Instructions Accordion */}
                <div className="pl-6 pt-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowKotakInstructions(!showKotakInstructions);
                    }}
                    className="text-[11px] font-sans font-semibold text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-1.5 cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>{showKotakInstructions ? 'Hide setup instructions' : 'Where do I find my Authenticator TOTP Secret Key in Kotak?'}</span>
                    {showKotakInstructions ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  {showKotakInstructions && (
                    <div className="mt-2.5 p-3 rounded-md bg-white dark:bg-black/40 border border-sky-500/25 space-y-2 text-[11px] text-slate-700 dark:text-zinc-300 font-sans animate-in fade-in duration-150">
                      <div className="font-bold font-sans text-[10px] uppercase text-sky-600 dark:text-sky-400">
                        Follow these 4 simple steps:
                      </div>
                      <ol className="list-decimal list-inside space-y-1.5 text-slate-600 dark:text-zinc-300">
                        <li>
                          Open <strong>Kotak Neo App</strong> or visit <a href="https://trade.kotakneo.com" target="_blank" rel="noreferrer" className="text-sky-600 dark:text-sky-400 underline font-semibold">trade.kotakneo.com</a> and click your <strong>Profile Icon</strong>.
                        </li>
                        <li>
                          Navigate to <strong>Settings &gt; Two-Factor Authentication (2FA) / Security</strong>.
                        </li>
                        <li>
                          Click <strong>"Setup Authenticator"</strong> (or "Regenerate Key"). When the QR code appears, tap <strong>"Can't scan QR? Copy Key"</strong>.
                        </li>
                        <li>
                          Copy that text key (Base32 format, e.g. <code>JBSWY3DPEHPK3PXP</code>) and paste it into the <em>TOTP Secret Key</em> field below.
                        </li>
                      </ol>
                      <div className="text-[10px] font-sans text-emerald-600 dark:text-emerald-400 pt-1 border-t border-slate-100 dark:border-white/[0.06]">
                        ✓ Once saved, you never have to re-enter OTP or login credentials again.
                      </div>
                    </div>
                  )}
                </div>

                {/* Fields for Option 1 */}
                {kotakAuthMethod === 'AUTO_PILOT' && (
                  <div className="space-y-2.5 pt-2 pl-6 font-sans text-xs animate-in fade-in duration-150">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                          Mobile Number *
                        </label>
                        <input
                          type="tel"
                          required
                          placeholder="10-digit mobile"
                          value={kotakMobile}
                          onChange={(e) => setKotakMobile(e.target.value)}
                          className="w-full bg-white dark:bg-black/40 border border-slate-200 dark:border-white/[0.12] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 font-sans text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                          Client Code (UCC) *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. K12345"
                          value={kotakUcc}
                          onChange={(e) => setKotakUcc(e.target.value.toUpperCase())}
                          className="w-full bg-white dark:bg-black/40 border border-slate-200 dark:border-white/[0.12] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 font-sans text-[11px]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                          6-Digit MPIN *
                        </label>
                        <input
                          type="password"
                          maxLength={6}
                          required
                          placeholder="6-digit MPIN"
                          value={kotakMpin}
                          onChange={(e) => setKotakMpin(e.target.value)}
                          className="w-full bg-white dark:bg-black/40 border border-slate-200 dark:border-white/[0.12] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 font-sans text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                          TOTP Secret Key (Seed) *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Base32 Authenticator Key"
                          value={kotakTotp}
                          onChange={(e) => setKotakTotp(e.target.value)}
                          className="w-full bg-white dark:bg-black/40 border border-slate-200 dark:border-white/[0.12] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 font-sans text-[11px]"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* ⚡ OPTION 2: SINGLE-DAY MANUAL SESSION (SECONDARY & COMPACT) */}
              <div
                onClick={() => setKotakAuthMethod('QUICK_DAILY')}
                className={`p-3.5 rounded-md border transition-all cursor-pointer space-y-2 ${
                  kotakAuthMethod === 'QUICK_DAILY'
                    ? 'border-slate-400 dark:border-zinc-400 bg-slate-100/60 dark:bg-white/[0.05]'
                    : 'border-slate-200 dark:border-white/[0.06] opacity-75 hover:opacity-100 bg-transparent'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center transition-colors ${
                        kotakAuthMethod === 'QUICK_DAILY'
                          ? 'border-slate-700 dark:border-white bg-slate-700 dark:bg-white'
                          : 'border-slate-400 dark:border-zinc-500'
                      }`}
                    >
                      {kotakAuthMethod === 'QUICK_DAILY' && <div className="w-1 h-1 rounded-full bg-white dark:bg-black" />}
                    </div>
                    <span className="font-semibold text-xs text-slate-800 dark:text-zinc-200 font-sans">
                      Option 2: Single-Day Quick Session
                    </span>
                  </div>
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-sans text-slate-500 dark:text-zinc-400 bg-slate-200/60 dark:bg-white/[0.06]">
                    Expires Tonight &bull; Manual Daily
                  </span>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed pl-5">
                  Enter today's temporary 6-digit TOTP code from Google Authenticator. Valid until 11:59 PM tonight (requires manual reconnect every morning).
                </p>

                {kotakAuthMethod === 'QUICK_DAILY' && (
                  <div className="space-y-2.5 pt-2 pl-5 font-sans text-xs animate-in fade-in duration-150">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                          Mobile Number *
                        </label>
                        <input
                          type="tel"
                          required
                          placeholder="10-digit mobile"
                          value={kotakMobile}
                          onChange={(e) => setKotakMobile(e.target.value)}
                          className="w-full bg-white dark:bg-black/40 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-1.5 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 font-sans text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                          Client Code (UCC) *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. K12345"
                          value={kotakUcc}
                          onChange={(e) => setKotakUcc(e.target.value.toUpperCase())}
                          className="w-full bg-white dark:bg-black/40 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-1.5 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 font-sans text-[11px]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                          6-Digit MPIN *
                        </label>
                        <input
                          type="password"
                          maxLength={6}
                          required
                          placeholder="6-digit MPIN"
                          value={kotakMpin}
                          onChange={(e) => setKotakMpin(e.target.value)}
                          className="w-full bg-white dark:bg-black/40 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-1.5 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 font-sans text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                          Today's 6-Digit TOTP *
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          required
                          placeholder="e.g. 849201"
                          value={kotakTotp}
                          onChange={(e) => setKotakTotp(e.target.value)}
                          className="w-full bg-white dark:bg-black/40 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-1.5 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 font-sans text-[11px]"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {kotakError && (
                <div className="p-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{kotakError}</span>
                </div>
              )}

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowKotakModal(false)}
                  className="flex-1 py-2.5 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] text-slate-700 dark:text-zinc-300 font-semibold cursor-pointer text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isKotakLoading || !kotakMobile.trim() || !kotakUcc.trim() || !kotakMpin.trim() || !kotakTotp.trim()}
                  className="flex-1 py-2.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 text-xs"
                >
                  {isKotakLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                  <span>
                    {isKotakLoading
                      ? 'Authenticating...'
                      : kotakAuthMethod === 'AUTO_PILOT'
                      ? 'Save & Arm Auto-Pilot'
                      : 'Connect for Today Only'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── ANGEL ONE SMARTAPI AUTO-PILOT MODAL ── */}
      {showAngelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-3 sm:p-4">
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-md max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4 relative text-slate-900 dark:text-zinc-100 max-h-[92vh] overflow-y-auto">
            <button
              onClick={() => setShowAngelModal(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-white p-1 rounded-md cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-md bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] flex items-center justify-center shrink-0">
                <AngelOneLogo className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white font-sans">Connect Angel One (SmartAPI)</h3>
                <span className="text-[11px] font-sans text-orange-500 font-semibold">Institutional SmartAPI &bull; NSE / BSE / MCX</span>
              </div>
            </div>

            <form onSubmit={handleAngelSubmit} className="space-y-3.5 font-sans text-xs">
              {/* 🌟 OPTION 1: ZERO-TOUCH AUTO-PILOT (PRIORITIZED & MUCH BIGGER) */}
              <div
                onClick={() => setAngelAuthMethod('AUTO_PILOT')}
                className={`p-4 sm:p-4.5 rounded-md border-2 transition-all cursor-pointer space-y-3 ${
                  angelAuthMethod === 'AUTO_PILOT'
                    ? 'border-orange-500 bg-orange-500/[0.06] dark:bg-orange-500/[0.08] shadow-lg shadow-orange-500/10'
                    : 'border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.15] bg-slate-50/50 dark:bg-white/[0.02]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center transition-colors ${
                        angelAuthMethod === 'AUTO_PILOT'
                          ? 'border-orange-500 bg-orange-500'
                          : 'border-slate-400 dark:border-zinc-500'
                      }`}
                    >
                      {angelAuthMethod === 'AUTO_PILOT' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </div>
                    <span className="font-bold text-sm text-slate-900 dark:text-white font-sans">
                      Option 1: Zero-Touch Auto-Pilot
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-sans uppercase bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 whitespace-nowrap">
                    Recommended &bull; Never Log In Again
                  </span>
                </div>

                <p className="text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed pl-6">
                  Crucible securely stores your SmartAPI TOTP Setup Key in KMS envelope encryption. Every trading morning at <strong>08:30 AM IST</strong>, our engine silently authenticates your session before market open.
                </p>

                {/* Step-by-Step Instructions Accordion */}
                <div className="pl-6 pt-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowAngelInstructions(!showAngelInstructions);
                    }}
                    className="text-[11px] font-sans font-semibold text-orange-600 dark:text-orange-400 hover:underline flex items-center gap-1.5 cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>{showAngelInstructions ? 'Hide setup instructions' : 'Where do I get my SmartAPI TOTP Secret Key in Angel One?'}</span>
                    {showAngelInstructions ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  {showAngelInstructions && (
                    <div className="mt-2.5 p-3 rounded-md bg-white dark:bg-black/40 border border-orange-500/25 space-y-2 text-[11px] text-slate-700 dark:text-zinc-300 font-sans animate-in fade-in duration-150">
                      <div className="font-bold font-sans text-[10px] uppercase text-orange-600 dark:text-orange-400">
                        Follow these 3 simple steps:
                      </div>
                      <ol className="list-decimal list-inside space-y-1.5 text-slate-600 dark:text-zinc-300">
                        <li>
                          Visit <a href="https://smartapi.angelone.in/enable-totp" target="_blank" rel="noreferrer" className="text-orange-600 dark:text-orange-400 underline font-semibold">smartapi.angelone.in/enable-totp</a> and log in with your Client Code and Trading PIN.
                        </li>
                        <li>
                          Angel One will display a QR code with your <strong>TOTP Secret Key</strong> clearly printed underneath.
                        </li>
                        <li>
                          Copy that text key (Base32 format) and paste it into the <em>TOTP Secret Key</em> field below.
                        </li>
                      </ol>
                      <div className="text-[10px] font-sans text-emerald-600 dark:text-emerald-400 pt-1 border-t border-slate-100 dark:border-white/[0.06]">
                        ✓ Crucible automatically generates fresh 6-digit TOTP tokens every morning at 8:30 AM IST.
                      </div>
                    </div>
                  )}
                </div>

                {/* Fields for Option 1 */}
                {angelAuthMethod === 'AUTO_PILOT' && (
                  <div className="space-y-2.5 pt-2 pl-6 font-sans text-xs animate-in fade-in duration-150">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                          Client Code *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. A123456"
                          value={angelClientCode}
                          onChange={(e) => setAngelClientCode(e.target.value.toUpperCase())}
                          className="w-full bg-white dark:bg-black/40 border border-slate-200 dark:border-white/[0.12] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 font-sans text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                          4-Digit Trading PIN *
                        </label>
                        <input
                          type="password"
                          maxLength={6}
                          required
                          placeholder="4-digit PIN"
                          value={angelMpin}
                          onChange={(e) => setAngelMpin(e.target.value)}
                          className="w-full bg-white dark:bg-black/40 border border-slate-200 dark:border-white/[0.12] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 font-sans text-[11px]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] text-slate-600 dark:text-zinc-400 uppercase mb-1">
                        TOTP Secret Key (Seed) *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Base32 Key from smartapi.angelone.in/enable-totp"
                        value={angelTotp}
                        onChange={(e) => setAngelTotp(e.target.value)}
                        className="w-full bg-white dark:bg-black/40 border border-slate-200 dark:border-white/[0.12] rounded-md px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 font-sans text-[11px]"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* ⚡ OPTION 2: 1-CLICK OAUTH (SECONDARY & COMPACT) */}
              <div
                onClick={() => setAngelAuthMethod('QUICK_DAILY')}
                className={`p-3.5 rounded-md border transition-all cursor-pointer space-y-2 ${
                  angelAuthMethod === 'QUICK_DAILY'
                    ? 'border-slate-400 dark:border-zinc-400 bg-slate-100/60 dark:bg-white/[0.05]'
                    : 'border-slate-200 dark:border-white/[0.06] opacity-75 hover:opacity-100 bg-transparent'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center transition-colors ${
                        angelAuthMethod === 'QUICK_DAILY'
                          ? 'border-slate-700 dark:border-white bg-slate-700 dark:bg-white'
                          : 'border-slate-400 dark:border-zinc-500'
                      }`}
                    >
                      {angelAuthMethod === 'QUICK_DAILY' && <div className="w-1 h-1 rounded-full bg-white dark:bg-black" />}
                    </div>
                    <span className="font-semibold text-xs text-slate-800 dark:text-zinc-200 font-sans">
                      Option 2: 1-Click SmartAPI OAuth Dialog
                    </span>
                  </div>
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-sans text-slate-500 dark:text-zinc-400 bg-slate-200/60 dark:bg-white/[0.06]">
                    Expires Tonight &bull; 1-Click
                  </span>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed pl-5">
                  Launch Angel One's official browser login dialog to authenticate for today. Valid for 24 hours.
                </p>

                {angelAuthMethod === 'QUICK_DAILY' && (
                  <div className="pt-2 pl-5 animate-in fade-in duration-150">
                    <button
                      type="button"
                      onClick={handleLaunchAngelOAuth}
                      className="py-2 px-4 rounded-md bg-orange-600 hover:bg-orange-500 text-white font-semibold flex items-center gap-2 cursor-pointer text-xs shadow-sm transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Launch Angel One OAuth (New Tab)</span>
                    </button>
                  </div>
                )}
              </div>

              {angelError && (
                <div className="p-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{angelError}</span>
                </div>
              )}

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowAngelModal(false)}
                  className="flex-1 py-2.5 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] text-slate-700 dark:text-zinc-300 font-semibold cursor-pointer text-xs"
                >
                  Cancel
                </button>
                {angelAuthMethod === 'AUTO_PILOT' && (
                  <button
                    type="submit"
                    disabled={isAngelLoading || !angelClientCode.trim() || !angelMpin.trim() || !angelTotp.trim()}
                    className="flex-1 py-2.5 rounded-md bg-orange-600 hover:bg-orange-500 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm btn-solid-action text-always-white text-xs"
                  >
                    {isAngelLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                    <span>{isAngelLoading ? 'Authenticating...' : 'Save & Arm Auto-Pilot'}</span>
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── DEVELOPER KEYS MODAL (PLATFORM ADMIN) ── */}
      {isDevConfigModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-md max-w-xl w-full p-6 shadow-2xl space-y-4 relative max-h-[90vh] overflow-y-auto text-slate-900 dark:text-zinc-100">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/[0.08] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] flex items-center justify-center">
                  <KeyRound className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white font-sans uppercase">
                    Platform Master Developer Keys
                  </h3>
                  <span className="text-[11px] font-sans text-slate-500 dark:text-zinc-400">
                    Powers 1-click login (Mobile + OTP) for retail subscribers
                  </span>
                </div>
              </div>
              <button
                onClick={() => setIsDevConfigModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-white transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {['UPSTOX', 'DHAN', 'FYERS', 'ANGELONE', 'ZERODHA', 'KOTAK_NEO'].map((bCode) => {
                const isConfigured = devConfigStatus[bCode];
                return (
                  <button
                    key={bCode}
                    onClick={() => setSelectedDevBroker(bCode)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-sans font-semibold transition flex items-center justify-between cursor-pointer border ${
                      selectedDevBroker === bCode
                        ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] border-[var(--qp-text)]'
                        : 'bg-slate-50 dark:bg-black/40 text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-white/[0.08] hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    <span>{bCode}</span>
                    {isConfigured ? (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    ) : (
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-zinc-600" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="space-y-3 font-sans text-xs">
              <div className="p-3 rounded-md bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300 leading-relaxed">
                Browser credential updates are unavailable. An operator must configure developer credentials in the deployment secret manager and restart the service. Secrets are never saved by this page.
              </div>
              <div className="p-3 rounded-md bg-slate-100 dark:bg-white/[0.05] text-slate-700 dark:text-zinc-300">
                {selectedDevBroker}: {devConfigStatus[selectedDevBroker] ? 'Configured in the server environment.' : 'Not configured in the server environment.'}
              </div>
              <button
                type="button"
                onClick={() => setIsDevConfigModalOpen(false)}
                className="w-full py-2 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] text-slate-700 dark:text-zinc-300 font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── EMERGENCY KILL SWITCH MODAL ── */}
      {isKillSwitchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
          <div className="bg-[var(--qp-surface)] border border-rose-500/30 rounded-md max-w-md w-full p-6 shadow-2xl space-y-4 text-slate-900 dark:text-zinc-100">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-md bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-600 dark:text-rose-400">
                <Power className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-rose-600 dark:text-rose-400 font-sans">Emergency Kill Switch</h3>
                <span className="text-[11px] font-sans text-slate-500 dark:text-zinc-400">Immediate Algorithmic Halt</span>
              </div>
            </div>
            <p className="text-xs text-slate-600 dark:text-zinc-400 font-sans leading-relaxed">
              This will immediately cancel all open limit orders across all brokers, close active intraday positions, and halt running strategies.
            </p>
            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setIsKillSwitchModalOpen(false)}
                className="flex-1 py-2.5 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] text-slate-700 dark:text-zinc-300 font-semibold text-xs font-sans"
              >
                Cancel
              </button>
              <button
                onClick={handleKillSwitch}
                disabled={isKilling}
                className="flex-1 py-2.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs font-sans flex items-center justify-center gap-2 shadow-lg btn-solid-action text-always-white"
              >
                {isKilling ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Power className="w-3.5 h-3.5" />}
                <span>{isKilling ? 'Halting...' : 'Confirm Halt'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <UserManualModal
        isOpen={isManualOpen}
        onClose={() => setIsManualOpen(false)}
        initialSection="broker"
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => {
          setIsAuthModalOpen(false);
          fetchConnectedBrokers();
        }}
        redirectTo="/brokers"
        reason="broker_connect"
        initialMode="signup"
        title="Connect Your Broker Gateway"
        subtitle="To link broker gateways and access live tick data, create your free account or sign in."
      />
    </div>
  );
}
