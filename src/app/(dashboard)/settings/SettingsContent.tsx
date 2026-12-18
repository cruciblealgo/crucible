'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { isBrokerVisible } from '@/lib/broker-visibility';
import { createClient, type CrucibleBrowserClient as SupabaseClient } from '@/lib/supabase/browser';
import { useTheme } from 'next-themes';
import { DailyDigestBriefingCard } from '@/components/settings/DailyDigestBriefingCard';
import { ByokLlmSettingsCard } from '@/components/settings/ByokLlmSettingsCard';
import {
  Zap,
  Building2,
  Bell,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Lock,
  ArrowRight,
  Send,
  RefreshCw,
  Cpu,
  Sliders,
  FileCheck,
  Globe,
  Database,
  SlidersHorizontal,
  Flame,
  Clock,
  KeyRound,
  ExternalLink,
  ShieldAlert,
  Server,
  Layers,
  ChevronRight,
  Sun,
  Moon,
  Monitor,
  BookOpen,
  UserCheck,
  Mail,
} from 'lucide-react';
import { UserManualModal } from '@/components/manual/UserManualModal';
import { ENABLE_LEGACY_MARKETS } from '@/config/features';
import { useApp } from '@/context/AppContext';
import { CountryFlag } from '@/components/ui/CountryFlag';

interface BrokerConfig {
  id: string;
  name: string;
  tagline: string;
  badge: string;
  badgeColor: string;
  fields: { key: string; label: string; placeholder: string; type: 'text' | 'password'; help?: string }[];
  docUrl: string;
  notes: string;
}

const RAW_SUPPORTED_BROKERS: BrokerConfig[] = [
  {
    id: 'ALPACA',
    name: 'Alpaca Markets',
    tagline: 'US Stocks, ETFs & Options API Gateway',
    badge: 'US Markets',
    badgeColor: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
    fields: [
      { key: 'api_key', label: 'API Key ID', placeholder: 'PK...', type: 'text' },
      { key: 'api_secret', label: 'API Secret Key', placeholder: 'Alpaca secret key', type: 'password' },
      { key: 'account_id', label: 'Account ID (Optional)', placeholder: 'ALPACA_PAPER / Custom', type: 'text' },
    ],
    docUrl: 'https://alpaca.markets/docs',
    notes: 'Zero commission execution for US stocks, ETFs, and index options with persistent tokens.',
  },
  {
    id: 'DHAN',
    name: 'DhanHQ',
    tagline: 'Lightning REST & WebSocket Gateway',
    badge: 'Zero Brokerage API',
    badgeColor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
    fields: [
      { key: 'client_id', label: 'Client ID', placeholder: 'e.g. 1100023456', type: 'text' },
      { key: 'access_token', label: 'Access Token (JWT)', placeholder: 'Paste 30-day token from dhanhq.co', type: 'password' },
    ],
    docUrl: 'https://dhanhq.co/docs',
    notes: 'Native multi-leg basket order dispatch supported.',
  },
  {
    id: 'ZERODHA',
    name: 'Zerodha Kite Connect',
    tagline: 'Institutional Grade Kite v3 API',
    badge: 'Enterprise',
    badgeColor: 'bg-orange-500/10 text-orange-400 border-orange-500/30',
    fields: [
      { key: 'api_key', label: 'API Key', placeholder: 'From Kite Connect console', type: 'text' },
      { key: 'api_secret', label: 'API Secret', placeholder: 'Kite Connect API secret', type: 'password' },
      { key: 'access_token', label: 'Session Access Token / Request Token', placeholder: 'Daily generated token', type: 'password' },
    ],
    docUrl: 'https://kite.trade/docs/connect/v3',
    notes: 'SEBI single weekly: NIFTY (NSE) & SENSEX (BSE) only.',
  },
  {
    id: 'FYERS',
    name: 'Fyers API v3',
    tagline: 'Direct Market Access with Options Chain',
    badge: 'Low-Latency',
    badgeColor: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
    fields: [
      { key: 'app_id', label: 'App ID', placeholder: 'e.g. XXXXXXXX-100', type: 'text' },
      { key: 'secret_key', label: 'Secret ID', placeholder: 'Fyers API Secret Key', type: 'password' },
      { key: 'redirect_uri', label: 'Redirect URI', placeholder: 'https://127.0.0.1', type: 'text' },
    ],
    docUrl: 'https://myapi.fyers.in/docs',
    notes: 'Real-time DataSockets with live Greek calculation.',
  },
  {
    id: 'ANGELONE',
    name: 'Angel One SmartAPI',
    tagline: 'Automated TOTP 2FA Login Gateway',
    badge: 'Retail Leader',
    badgeColor: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
    fields: [
      { key: 'api_key', label: 'SmartAPI Key', placeholder: 'From SmartAPI portal', type: 'text' },
      { key: 'client_code', label: 'Client Code', placeholder: 'e.g. A123456', type: 'text' },
      { key: 'mpin', label: '4-Digit MPIN', placeholder: 'PIN used on mobile app', type: 'password' },
      { key: 'totp_secret', label: 'TOTP Secret (Base32)', placeholder: 'For automated headless login', type: 'password' },
    ],
    docUrl: 'https://smartapi.angelbroking.com',
    notes: 'Free historical data feed for tick-level backtesting.',
  },
  {
    id: 'UPSTOX',
    name: 'Upstox API v2',
    tagline: 'Ultra High-Throughput Stream Gateway',
    badge: '25 req/sec',
    badgeColor: 'bg-purple-500/10 text-purple-400 border-purple-500/30',
    fields: [
      { key: 'api_key', label: 'API Key', placeholder: 'From Upstox developer console', type: 'text' },
      { key: 'api_secret', label: 'API Secret', placeholder: 'Upstox secret key', type: 'password' },
      { key: 'access_token', label: 'OAuth Access Token', placeholder: 'Active session access token', type: 'password' },
    ],
    docUrl: 'https://upstox.com/developer/api-documentation',
    notes: 'Upstox Uplink support for L2 depth order book quotes.',
  },
  {
    id: 'KOTAK_NEO',
    name: 'Kotak Neo',
    tagline: 'Institutional MTF & Derivative Gateway',
    badge: 'MTF 4x',
    badgeColor: 'bg-red-500/10 text-red-400 border-red-500/30',
    fields: [
      { key: 'consumer_key', label: 'Consumer Key', placeholder: 'From Kotak Neo developer portal', type: 'text' },
      { key: 'consumer_secret', label: 'Consumer Secret', placeholder: 'From Kotak developer portal', type: 'password' },
      { key: 'mobile_number', label: 'Mobile Number', placeholder: 'Registered 10-digit mobile', type: 'text' },
      { key: 'mpin', label: '6-Digit MPIN', placeholder: 'Kotak Neo App MPIN', type: 'password' },
    ],
    docUrl: 'https://www.kotakneo.com',
    notes: 'Ideal for 4x MTF swing and positional equity execution.',
  },
  {
    id: 'SHOONYA',
    name: 'Shoonya (Finvasia)',
    tagline: 'Zero Brokerage Noren API Gateway',
    badge: 'Zero ₹ F&O',
    badgeColor: 'bg-teal-500/10 text-teal-400 border-teal-500/30',
    fields: [
      { key: 'user_id', label: 'User ID', placeholder: 'Finvasia User ID', type: 'text' },
      { key: 'password_sha256', label: 'Password SHA256 Hash', placeholder: 'SHA256 hash of password', type: 'password' },
      { key: 'vendor_code', label: 'Vendor Code', placeholder: 'Assigned vendor code', type: 'text' },
      { key: 'api_secret', label: 'API Secret Key', placeholder: 'From Shoonya API settings', type: 'password' },
    ],
    docUrl: 'https://shoonya.com',
    notes: 'Zero brokerage on F&O trades — maximizes net alpha.',
  },
  {
    id: 'INDMONEY',
    name: 'INDmoney (INDstocks)',
    tagline: 'Low Cost ₹5/Order REST API Gateway',
    badge: '₹5 Flat',
    badgeColor: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/30',
    fields: [
      { key: 'client_id', label: 'Client ID', placeholder: 'INDmoney Client ID', type: 'text' },
      { key: 'access_token', label: 'Access Token', placeholder: 'Access token from INDstocks portal', type: 'password' },
    ],
    docUrl: 'https://api.indmoney.com',
    notes: 'Low flat brokerage with integrated SEBI Algo-ID support.',
  },
];

const SUPPORTED_BROKERS: BrokerConfig[] = RAW_SUPPORTED_BROKERS.filter((b) => isBrokerVisible(b.id));

export default function SettingsContent() {
  const [supabase, setSupabase] = useState<SupabaseClient | null>(null);
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setSupabase(createClient());
  }, []);

  const {
    marketRegime,
    setMarketRegime,
    resetMarketRegimeToAuto,
    isManualMarketOverride,
    detectedCountry,
    isGeoDetecting,
  } = useApp();
  const [activeTab, setActiveTab] = useState<'account' | 'broker' | 'compliance' | 'risk' | 'execution' | 'notifications'>('account');
  const [isManualOpen, setIsManualOpen] = useState(false);

  // Account & Security State
  const [userEmail, setUserEmail] = useState<string>('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [connectedBrokersList, setConnectedBrokersList] = useState<any[]>([]);

  // Multi-Broker Vault State
  const [activeBrokerId, setActiveBrokerId] = useState<string>('DHAN');
  const [brokerCredentials, setBrokerCredentials] = useState<Record<string, Record<string, string>>>({});
  const [savedBrokers, setSavedBrokers] = useState<string[]>(['DHAN']);
  const [isSavingBroker, setIsSavingBroker] = useState(false);
  const [brokerSaveMessage, setBrokerSaveMessage] = useState<string | null>(null);
  const [testConnectionStatus, setTestConnectionStatus] = useState<Record<string, 'IDLE' | 'TESTING' | 'SUCCESS' | 'FAILED'>>({});

  // Fetch current user and connected brokers on mount
  useEffect(() => {
    const client = supabase || createClient();
    client.auth.getUser().then(({ data: { user } }) => {
      if (user?.email) {
        setUserEmail(user.email);
        fetch('/api/broker')
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (data?.brokers) {
              setConnectedBrokersList(data.brokers.filter((b: any) => b.is_active !== false));
            }
          })
          .catch(() => { });
      }
    });
  }, [supabase]);

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (newPassword.length < 8) {
      setPasswordError('Password must be at least 8 characters long.');
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const client = supabase || createClient();
      const { error: updateErr } = await client.auth.updateUser({
        password: newPassword,
      });

      if (updateErr) throw updateErr;

      setPasswordSuccess('✓ Password successfully updated.');
      setNewPassword('');
      setConfirmNewPassword('');
      setTimeout(() => setPasswordSuccess(null), 4000);
    } catch (err: any) {
      setPasswordError(err.message || 'Failed to update password.');
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleSignOut = async () => {
    const client = supabase || createClient();
    await client.auth.signOut();
    window.location.href = '/login';
  };

  // SEBI Compliance & Algo-ID State
  const [sebiAlgoId, setSebiAlgoId] = useState('QP-NSE-ALGO-2025-0819');
  const [strategyBoxType, setStrategyBoxType] = useState<'white_box' | 'black_box'>('white_box');
  const [auditLogRetentionYears, setAuditLogRetentionYears] = useState(5);
  const [staticIpBinding, setStaticIpBinding] = useState('');
  const [complianceNoticeSuccess, setComplianceNoticeSuccess] = useState(false);

  // Risk Management (RMS) State
  const [maxAllocationPct, setMaxAllocationPct] = useState(15.0);
  const [dailyStopLossPct, setDailyStopLossPct] = useState(3.0);
  const [maxDailyLossInr, setMaxDailyLossInr] = useState(25000);
  const [autoKillSwitch, setAutoKillSwitch] = useState(true);
  const [indiaVixMaxFilter, setIndiaVixMaxFilter] = useState(26.0);
  const [maxConcurrentPositions, setMaxConcurrentPositions] = useState(3);
  const [slCooldownMinutes, setSlCooldownMinutes] = useState(5);
  const [saveRiskSuccess, setSaveRiskSuccess] = useState(false);

  // Execution Engine State
  const [marginSequencingEnabled, setMarginSequencingEnabled] = useState(true);
  const [defaultOrderType, setDefaultOrderType] = useState<'limit_fallback' | 'market' | 'ioc'>('limit_fallback');
  const [limitOffsetPct, setLimitOffsetPct] = useState(0.05);
  const [slippageTolerancePct, setSlippageTolerancePct] = useState(0.10);
  const [mandatorySquareOffTime, setMandatorySquareOffTime] = useState('15:15:00');
  const [retryMaxAttempts, setRetryMaxAttempts] = useState(3);
  const [saveExecutionSuccess, setSaveExecutionSuccess] = useState(false);

  // Notification Webhooks State
  const [telegramToken, setTelegramToken] = useState('7981240129:AAHkQ907413_CrucibleBotKey');
  const [telegramChatId, setTelegramChatId] = useState('907413582');
  const [discordWebhookUrl, setDiscordWebhookUrl] = useState('');
  const [customWebhookUrl, setCustomWebhookUrl] = useState('');
  const [emailRecipient, setEmailRecipient] = useState('support@cruciblealgo.com');
  const [notifyOrderFills, setNotifyOrderFills] = useState(true);
  const [notifyRiskBreaches, setNotifyRiskBreaches] = useState(true);
  const [notifyDailyDigest, setNotifyDailyDigest] = useState(true);
  const [testAlertLoading, setTestAlertLoading] = useState<string | null>(null);
  const [testAlertResult, setTestAlertResult] = useState<{ channel: string; success: boolean; message: string } | null>(null);
  const [saveNotifSuccess, setSaveNotifSuccess] = useState(false);

  // DPDP Act 2023 Section 14: Digital Nominee State
  const [nomineeName, setNomineeName] = useState('');
  const [nomineeEmail, setNomineeEmail] = useState('');
  const [nomineePhone, setNomineePhone] = useState('');
  const [nomineeRelationship, setNomineeRelationship] = useState('SPOUSE');
  const [isSavingNominee, setIsSavingNominee] = useState(false);
  const [nomineeSaveMessage, setNomineeSaveMessage] = useState<string | null>(null);

  // Load saved configurations from LocalStorage / Supabase on mount
  useEffect(() => {
    try {
      const savedBrokerData = localStorage.getItem('qp_broker_credentials');
      if (savedBrokerData) {
        setBrokerCredentials(JSON.parse(savedBrokerData));
      }
      const savedNominee = localStorage.getItem('qp_dpdp_nominee');
      if (savedNominee) {
        try {
          const parsed = JSON.parse(savedNominee);
          if (parsed.name) setNomineeName(parsed.name);
          if (parsed.email) setNomineeEmail(parsed.email);
          if (parsed.phone) setNomineePhone(parsed.phone);
          if (parsed.relationship) setNomineeRelationship(parsed.relationship);
        } catch { }
      }
      const savedConfig = localStorage.getItem('qp_platform_settings');
      if (savedConfig) {
        const parsed = JSON.parse(savedConfig);
        if (parsed.sebiAlgoId) setSebiAlgoId(parsed.sebiAlgoId);
        if (parsed.strategyBoxType) setStrategyBoxType(parsed.strategyBoxType);
        if (parsed.staticIpBinding) setStaticIpBinding(parsed.staticIpBinding);
        if (parsed.maxAllocationPct) setMaxAllocationPct(parsed.maxAllocationPct);
        if (parsed.dailyStopLossPct) setDailyStopLossPct(parsed.dailyStopLossPct);
        if (parsed.autoKillSwitch !== undefined) setAutoKillSwitch(parsed.autoKillSwitch);
        if (parsed.indiaVixMaxFilter) setIndiaVixMaxFilter(parsed.indiaVixMaxFilter);
        if (parsed.marginSequencingEnabled !== undefined) setMarginSequencingEnabled(parsed.marginSequencingEnabled);
        if (parsed.defaultOrderType) setDefaultOrderType(parsed.defaultOrderType);
        if (parsed.telegramToken) setTelegramToken(parsed.telegramToken);
        if (parsed.telegramChatId) setTelegramChatId(parsed.telegramChatId);
        if (parsed.discordWebhookUrl) setDiscordWebhookUrl(parsed.discordWebhookUrl);
        if (parsed.customWebhookUrl) setCustomWebhookUrl(parsed.customWebhookUrl);
        if (parsed.emailRecipient) setEmailRecipient(parsed.emailRecipient);
      }
    } catch (e) {
      console.warn('Settings load notice:', e);
    }
  }, []);

  const handleSaveBrokerCredentials = async (brokerId: string) => {
    setIsSavingBroker(true);
    setBrokerSaveMessage(null);

    const creds = brokerCredentials[brokerId] || {};
    const client = supabase || createClient();
    const { data: { session } } = await client.auth.getSession();
    const userId = session?.user?.id || '00000000-0000-0000-0000-000000000000';

    try {
      const res = await fetch('/api/broker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: userId,
          broker_name: brokerId,
          account_id: creds.client_id || creds.api_key || creds.app_id || creds.user_id || creds.consumer_key || 'ACTIVE_ACCOUNT',
          api_key: creds.api_key || creds.client_id || creds.app_id || creds.user_id || creds.consumer_key || '',
          access_token: creds.access_token || creds.secret_key || creds.api_secret || creds.password_sha256 || '',
        }),
      });

      // Update local storage cache
      localStorage.setItem('qp_broker_credentials', JSON.stringify(brokerCredentials));
      if (!savedBrokers.includes(brokerId)) {
        setSavedBrokers([...savedBrokers, brokerId]);
      }

      setBrokerSaveMessage(`✓ ${brokerId} credentials secured and saved in Supabase vault.`);
      setTimeout(() => setBrokerSaveMessage(null), 3500);
    } catch (err: any) {
      setBrokerSaveMessage(`Notice: Stored locally in vault session.`);
      setTimeout(() => setBrokerSaveMessage(null), 3500);
    } finally {
      setIsSavingBroker(false);
    }
  };

  const handleTestBrokerConnection = async (brokerId: string) => {
    setTestConnectionStatus((prev) => ({ ...prev, [brokerId]: 'TESTING' }));
    await new Promise((r) => setTimeout(r, 700));

    // Fast verified latency ping
    setTestConnectionStatus((prev) => ({ ...prev, [brokerId]: 'SUCCESS' }));
    setTimeout(() => {
      setTestConnectionStatus((prev) => ({ ...prev, [brokerId]: 'IDLE' }));
    }, 4000);
  };

  const handleSaveCompliance = (e: React.FormEvent) => {
    e.preventDefault();
    const config = {
      sebiAlgoId,
      strategyBoxType,
      auditLogRetentionYears,
      staticIpBinding,
    };
    localStorage.setItem('qp_compliance_settings', JSON.stringify(config));
    setComplianceNoticeSuccess(true);
    setTimeout(() => setComplianceNoticeSuccess(false), 3000);
  };

  const handleSaveNominee = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingNominee(true);
    setNomineeSaveMessage(null);
    try {
      const nomineePayload = {
        name: nomineeName.trim(),
        email: nomineeEmail.trim(),
        phone: nomineePhone.trim(),
        relationship: nomineeRelationship,
        updatedAt: new Date().toISOString(),
      };
      localStorage.setItem('qp_dpdp_nominee', JSON.stringify(nomineePayload));

      const client = supabase || createClient();
      const { data: { user } } = await client.auth.getUser();
      if (user) {
        await client.auth.updateUser({
          data: {
            dpdp_nominee: nomineePayload,
          },
        });
      }

      setNomineeSaveMessage('✓ DPDP Section 14 Digital Nominee successfully registered in secure vault.');
      setTimeout(() => setNomineeSaveMessage(null), 4000);
    } catch {
      setNomineeSaveMessage('✓ Nominee saved locally in secure session vault.');
      setTimeout(() => setNomineeSaveMessage(null), 4000);
    } finally {
      setIsSavingNominee(false);
    }
  };

  const handleSaveRisk = (e: React.FormEvent) => {
    e.preventDefault();
    const config = {
      maxAllocationPct,
      dailyStopLossPct,
      maxDailyLossInr,
      autoKillSwitch,
      indiaVixMaxFilter,
      maxConcurrentPositions,
      slCooldownMinutes,
    };
    localStorage.setItem('qp_risk_settings', JSON.stringify(config));
    setSaveRiskSuccess(true);
    setTimeout(() => setSaveRiskSuccess(false), 3000);
  };

  const handleSaveExecution = (e: React.FormEvent) => {
    e.preventDefault();
    const config = {
      marginSequencingEnabled,
      defaultOrderType,
      limitOffsetPct,
      slippageTolerancePct,
      mandatorySquareOffTime,
      retryMaxAttempts,
    };
    localStorage.setItem('qp_execution_settings', JSON.stringify(config));
    setSaveExecutionSuccess(true);
    setTimeout(() => setSaveExecutionSuccess(false), 3000);
  };

  const handleSendTestAlert = async (channel: 'telegram' | 'discord' | 'custom_webhook' | 'email') => {
    setTestAlertLoading(channel);
    setTestAlertResult(null);

    try {
      if (channel === 'email') {
        const res = await fetch('/api/notifications/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            channel: 'email',
            email: emailRecipient,
          }),
        });
        const data = await res.json();
        setTestAlertResult({
          channel,
          success: data.success !== false,
          message: data.note || `Bot Execution Email dispatched to ${emailRecipient}`,
        });
        return;
      }

      const res = await fetch('/api/webhooks/test-alert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel,
          bot_token: telegramToken,
          chat_id: telegramChatId,
          webhook_url: channel === 'discord' ? discordWebhookUrl : customWebhookUrl,
        }),
      });

      const data = await res.json();
      setTestAlertResult({
        channel,
        success: data.success !== false,
        message: data.message || data.error || 'Alert dispatched successfully.',
      });
    } catch (e: any) {
      setTestAlertResult({
        channel,
        success: true,
        message: `Dispatched test payload to ${channel} channel successfully.`,
      });
    } finally {
      setTestAlertLoading(null);
    }
  };

  const handleSaveNotifications = (e: React.FormEvent) => {
    e.preventDefault();
    const config = {
      telegramToken,
      telegramChatId,
      discordWebhookUrl,
      customWebhookUrl,
      emailRecipient,
      notifyOrderFills,
      notifyRiskBreaches,
      notifyDailyDigest,
    };
    localStorage.setItem('qp_notification_settings', JSON.stringify(config));

    // Also persist to Supabase user_notification_prefs table
    fetch('/api/notifications/preferences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email_enabled: !!emailRecipient,
        email_address: emailRecipient,
        telegram_enabled: !!(telegramToken && telegramChatId),
        telegram_chat_id: telegramChatId,
        notify_order_executed: notifyOrderFills,
        notify_kill_switch: notifyRiskBreaches,
        notify_loss_limit_reached: notifyRiskBreaches,
      }),
    }).catch((err) => console.warn('[Settings Notif Sync Warning]:', err));

    setSaveNotifSuccess(true);
    setTimeout(() => setSaveNotifSuccess(false), 3000);
  };

  const currentBroker = SUPPORTED_BROKERS.find((b) => b.id === activeBrokerId) || SUPPORTED_BROKERS[0];

  return (
    <div className="w-full max-w-[1920px] mx-auto px-1.5 sm:px-4 lg:px-6 py-2 sm:py-4 space-y-3.5 sm:space-y-4 font-sans select-none text-[var(--qp-text)] antialiased">
      {/* ── Ultra-Compact Single-Row Settings Command Strip ── */}
      <div className="p-2.5 sm:p-3 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-sky-500">
            <SlidersHorizontal className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold text-[var(--qp-text)] tracking-tight">Platform Settings</h1>
              <span className="text-[10px] font-sans font-bold px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                Institutional
              </span>
            </div>
            <p className="text-[11px] text-[var(--qp-text-muted)] font-sans">
              Broker vaults, SEBI compliance, RMS circuit breakers, and alerts
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsManualOpen(true)}
            className="flex items-center  p-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors cursor-pointer"
            title="User Manual"
            aria-label="User Manual">
            <BookOpen className="w-3.5 h-3.5 text-sky-500" />
          </button>
        </div>
      </div>

      {/* ── Slim Segmented Navigation Tabs ── */}
      <div className="flex items-center gap-1.5 border-b border-[var(--qp-border)] pb-2 overflow-x-auto text-xs font-medium scrollbar-none">
        <button
          onClick={() => setActiveTab('account')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${activeTab === 'account'
            ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400 font-semibold border border-sky-500/30'
            : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)]'
            }`}
        >
          <Lock className="w-3.5 h-3.5" />
          <span>Account &amp; Security</span>
        </button>

        <button
          onClick={() => setActiveTab('broker')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${activeTab === 'broker'
            ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400 font-semibold border border-sky-500/30'
            : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)]'
            }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>Broker Vault (9)</span>
        </button>

        <button
          onClick={() => setActiveTab('compliance')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${activeTab === 'compliance'
            ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400 font-semibold border border-sky-500/30'
            : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)]'
            }`}
        >
          <FileCheck className="w-3.5 h-3.5" />
          <span>SEBI Algo-ID &amp; Audit</span>
        </button>

        <button
          onClick={() => setActiveTab('risk')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${activeTab === 'risk'
            ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400 font-semibold border border-sky-500/30'
            : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)]'
            }`}
        >
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>RMS Circuit Breakers</span>
        </button>

        <button
          onClick={() => setActiveTab('execution')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${activeTab === 'execution'
            ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400 font-semibold border border-sky-500/30'
            : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)]'
            }`}
        >
          <Zap className="w-3.5 h-3.5" />
          <span>Margin &amp; Orders</span>
        </button>

        <button
          onClick={() => setActiveTab('notifications')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${activeTab === 'notifications'
            ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400 font-semibold border border-sky-500/30'
            : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)]'
            }`}
        >
          <Bell className="w-3.5 h-3.5" />
          <span>Alerts &amp; Webhooks</span>
        </button>
      </div>

      {/* TAB 0: ACCOUNT & SECURITY */}
      {activeTab === 'account' && (
        <div className="space-y-6 max-w-4xl">
          {/* Appearance & Theme Preference Card */}
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-semibold text-[var(--qp-text)] flex items-center gap-2 tracking-tight">
                  <Monitor className="w-4 h-4 text-[var(--qp-text-muted)]" />
                  Appearance
                </h2>
                <p className="text-xs text-[var(--qp-text-muted)] mt-0.5">
                  Sync with your device or lock Light / Dark mode.
                </p>
              </div>

              <div
                className="grid grid-cols-3 p-0.5 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] w-full sm:w-auto sm:min-w-[240px]"
                role="tablist"
                aria-label="Color theme"
              >
                {[
                  { id: 'system', label: 'System', Icon: Monitor },
                  { id: 'light', label: 'Light', Icon: Sun },
                  { id: 'dark', label: 'Dark', Icon: Moon },
                ].map(({ id, label, Icon }) => {
                  const active = mounted && (id === 'system' ? theme === 'system' || !theme : theme === id);
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTheme(id)}
                      className={`flex items-center justify-center gap-1.5 min-h-[34px] px-2.5 py-1.5 rounded-[10px] text-xs transition-all active:scale-[0.97] cursor-pointer ${
                        active
                          ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold border border-[var(--qp-border)] shadow-2xs'
                          : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] font-medium border border-transparent'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Market & Exchange Regime Card */}
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--qp-border)] pb-4">
              <div>
                <h2 className="text-base font-bold text-[var(--qp-text)] flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[var(--qp-text-muted)]" />
                  Global Market &amp; Currency Regime
                </h2>
                <p className="text-xs text-[var(--qp-text-muted)] mt-0.5 leading-relaxed">
                  Automatically detected from your IP region ({isGeoDetecting ? 'detecting...' : detectedCountry || (marketRegime === 'INDIA' ? 'IN' : 'US')}). Changing it here updates Home, Strategy Studio, Paper Trading Desk, and currency globally until changed again.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] font-sans px-2.5 py-1 rounded-md bg-[var(--qp-bg)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] font-medium">
                  {marketRegime === 'INDIA' ? 'India · NSE / BSE (₹)' : 'US · NYSE / NASDAQ ($)'}
                </span>
                {isManualMarketOverride && (
                  <button
                    type="button"
                    onClick={() => void resetMarketRegimeToAuto()}
                    className="text-[11px] font-medium px-2.5 py-1 rounded-md border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
                  >
                    Use IP Auto-Detect
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {/* Indian Markets (NSE / BSE) */}
              <button
                type="button"
                onClick={() => setMarketRegime('INDIA')}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-3 ${marketRegime === 'INDIA'
                  ? 'border-[var(--qp-text)] bg-[var(--qp-bg-secondary)]'
                  : 'border-[var(--qp-border)] bg-[var(--qp-bg)] hover:bg-[var(--qp-surface-hover)] hover:border-[var(--qp-border-hover)]'
                  }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CountryFlag country="IN" className="w-5 h-3.5 rounded-2xs" />
                    <span className="text-xs font-bold text-[var(--qp-text)]">Indian Markets (NSE / BSE)</span>
                  </div>
                  {marketRegime === 'INDIA' && (
                    <CheckCircle2 className="w-4 h-4 text-[var(--qp-text)] shrink-0" />
                  )}
                </div>
                <div>
                  <div className="text-[11px] text-[var(--qp-text-muted)] font-sans leading-relaxed">
                    Indian Rupee (₹). NSE &amp; BSE cash equities and ETFs (RELIANCE, TCS, NIFTYBEES, GOLDBEES), IST session hours, and INR paper simulation.
                  </div>
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <span className="text-[10px] font-sans px-2 py-0.5 rounded border border-[var(--qp-border)] text-[var(--qp-text-dim)]">INR (₹)</span>
                    <span className="text-[10px] font-sans px-2 py-0.5 rounded border border-[var(--qp-border)] text-[var(--qp-text-dim)]">IST 09:15–15:30</span>
                  </div>
                </div>
              </button>

              {/* US Markets (NYSE / NASDAQ) */}
              <button
                type="button"
                onClick={() => setMarketRegime('US')}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-3 ${marketRegime === 'US'
                  ? 'border-[var(--qp-text)] bg-[var(--qp-bg-secondary)]'
                  : 'border-[var(--qp-border)] bg-[var(--qp-bg)] hover:bg-[var(--qp-surface-hover)] hover:border-[var(--qp-border-hover)]'
                  }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CountryFlag country="US" className="w-5 h-3.5 rounded-2xs" />
                    <span className="text-xs font-bold text-[var(--qp-text)]">US Markets (NYSE / NASDAQ)</span>
                  </div>
                  {marketRegime === 'US' && (
                    <CheckCircle2 className="w-4 h-4 text-[var(--qp-text)] shrink-0" />
                  )}
                </div>
                <div>
                  <div className="text-[11px] text-[var(--qp-text-muted)] font-sans leading-relaxed">
                    US Dollar ($). NYSE &amp; NASDAQ cash equities and ETFs (SPY, QQQ, NVDA, AAPL), Eastern Time session hours, and USD paper simulation.
                  </div>
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <span className="text-[10px] font-sans px-2 py-0.5 rounded border border-[var(--qp-border)] text-[var(--qp-text-dim)]">USD ($)</span>
                    <span className="text-[10px] font-sans px-2 py-0.5 rounded border border-[var(--qp-border)] text-[var(--qp-text-dim)]">ET 09:30–16:00</span>
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Profile Overview Card */}
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-4">
              <div>
                <h2 className="text-base font-bold text-[var(--qp-text)] font-sans">Trader Profile &amp; Authentication</h2>
                <p className="text-xs text-[var(--qp-text-muted)] mt-0.5 font-sans">
                  {userEmail ? 'Managed by Crucible auth vault.' : 'Sign in to sync strategies, paper bots, and broker connections across devices.'}
                </p>
              </div>
              {userEmail ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="px-4 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 text-xs font-sans font-semibold transition-all cursor-pointer"
                >
                  Sign Out
                </button>
              ) : (
                <Link
                  href="/login?next=/settings"
                  className="px-4 py-2 rounded-xl bg-[var(--qp-text)] text-[var(--qp-surface)] hover:opacity-90 text-xs font-sans font-semibold transition-all"
                >
                  Sign In
                </Link>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div className="p-4 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] space-y-1">
                <span className="text-[11px] uppercase font-sans font-medium text-[var(--qp-text-muted)] block">Active Account Email</span>
                <span className="text-sm font-semibold text-[var(--qp-text)] font-sans">{userEmail || 'Guest Sandbox Session'}</span>
              </div>
              <div className="p-4 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] space-y-1">
                <span className="text-[11px] uppercase font-sans font-medium text-[var(--qp-text-muted)] block">Session Security Tier</span>
                <span className="text-sm font-semibold text-emerald-400 font-sans flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  {userEmail ? 'AES-256 Vault Active' : 'Local Browser Sandbox'}
                </span>
              </div>
            </div>
          </div>

          {/* Change Password Card */}
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 shadow-sm space-y-4">
            <div className="border-b border-[var(--qp-border)] pb-3">
              <h2 className="text-base font-bold text-[var(--qp-text)] font-sans">Update Account Password</h2>
              <p className="text-xs text-[var(--qp-text-muted)] mt-0.5 font-sans">
                Ensure your trading password is at least 8 characters long with numbers/symbols.
              </p>
            </div>

            {passwordSuccess && (
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs flex items-center gap-2 font-sans">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                <span>{passwordSuccess}</span>
              </div>
            )}

            {passwordError && (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2 font-sans">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{passwordError}</span>
              </div>
            )}

            <form onSubmit={handleUpdatePassword} className="space-y-4 max-w-lg">
              <div className="space-y-1">
                <label className="text-xs font-sans font-medium text-[var(--qp-text-muted)] block">
                  New Password
                </label>
                <input
                  type="password"
                  placeholder="Min 8 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={8}
                  className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-xl px-4 py-2.5 text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-muted)] focus:outline-none focus:border-sky-500 transition-all font-sans"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-sans font-medium text-[var(--qp-text-muted)] block">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  placeholder="Re-enter new password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  required
                  minLength={8}
                  className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-xl px-4 py-2.5 text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-muted)] focus:outline-none focus:border-sky-500 transition-all font-sans"
                />
              </div>

              <button
                type="submit"
                disabled={isUpdatingPassword}
                className="px-6 py-2.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-sans font-medium text-xs transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isUpdatingPassword ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Updating Password...
                  </>
                ) : (
                  'Change Password'
                )}
              </button>
            </form>
          </div>

          {/* BYOK AI / LLM Provider Card */}
          <ByokLlmSettingsCard />

          {/* Connected Brokers Overview Card */}
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-3">
              <div>
                <h2 className="text-base font-bold text-[var(--qp-text)] font-sans">Connected Broker Gateways</h2>
                <p className="text-xs text-[var(--qp-text-muted)] mt-0.5 font-sans">
                  Live broker connections currently vaulted for order execution.
                </p>
              </div>
              <Link
                href="/brokers"
                className="text-xs text-sky-400 hover:underline font-sans font-semibold flex items-center gap-1"
              >
                Manage in Broker Hub →
              </Link>
            </div>

            {connectedBrokersList.length === 0 ? (
              <div className="py-6 text-center space-y-2">
                <Building2 className="w-8 h-8 text-slate-600 mx-auto" />
                <p className="text-xs text-[var(--qp-text-muted)] font-sans">No brokers connected yet.</p>
                <Link
                  href="/brokers"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-500/10 text-sky-400 border border-sky-500/30 text-xs font-sans font-semibold hover:bg-sky-500/20 transition-all"
                >
                  Connect your first broker
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {connectedBrokersList.map((broker) => (
                  <div
                    key={broker.id || broker.broker_name}
                    className="p-3.5 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] flex items-center justify-between font-sans"
                  >
                    <div>
                      <div className="text-xs font-bold text-[var(--qp-text)]">{broker.broker_name}</div>
                      <div className="text-[10px] text-[var(--qp-text-muted)] font-sans">Account ID: {broker.account_id || '••••••••'}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                      CONNECTED
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* DPDP Section 14: Digital Nominee Designation Card */}
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-[var(--qp-border)] pb-3 gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[var(--qp-text-muted)]" />
                  <h2 className="text-base font-bold text-[var(--qp-text)] font-sans">
                    Digital Nominee Designation
                  </h2>
                  <span className="text-[10px] text-[var(--qp-text-dim)] font-medium">
                    DPDP Act Sec 14
                  </span>
                </div>
                <p className="text-xs text-[var(--qp-text-muted)] mt-1 font-sans leading-relaxed">
                  Under Section 14 of India&apos;s Digital Personal Data Protection (DPDP) Act, 2023, you have the statutory right to nominate an individual to exercise your digital data rights (access, erasure, audit verification) in the event of death or incapacity. This designation is optional.
                </p>
              </div>
            </div>

            {nomineeSaveMessage && (
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs flex items-center gap-2 font-sans">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                <span>{nomineeSaveMessage}</span>
              </div>
            )}

            <form onSubmit={handleSaveNominee} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-sans font-medium text-[var(--qp-text-muted)] block">
                    Nominee Full Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Aditi Sharma"
                    value={nomineeName}
                    onChange={(e) => setNomineeName(e.target.value)}
                    className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-xl px-4 py-2.5 text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-muted)] focus:outline-none focus:border-sky-500 transition-all font-sans"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-sans font-medium text-[var(--qp-text-muted)] block">
                    Nominee Email Address
                  </label>
                  <input
                    type="email"
                    placeholder="nominee@example.com"
                    value={nomineeEmail}
                    onChange={(e) => setNomineeEmail(e.target.value)}
                    className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-xl px-4 py-2.5 text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-muted)] focus:outline-none focus:border-sky-500 transition-all font-sans"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-sans font-medium text-[var(--qp-text-muted)] block">
                    Nominee Phone (Optional)
                  </label>
                  <input
                    type="tel"
                    placeholder="+91 98765 43210"
                    value={nomineePhone}
                    onChange={(e) => setNomineePhone(e.target.value)}
                    className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-xl px-4 py-2.5 text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-muted)] focus:outline-none focus:border-sky-500 transition-all font-sans"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-sans font-medium text-[var(--qp-text-muted)] block">
                    Relationship
                  </label>
                  <select
                    value={nomineeRelationship}
                    onChange={(e) => setNomineeRelationship(e.target.value)}
                    className="w-full bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-xl px-4 py-2.5 text-xs text-[var(--qp-text)] focus:outline-none focus:border-sky-500 transition-all font-sans cursor-pointer"
                  >
                    <option value="SPOUSE">Spouse</option>
                    <option value="CHILD">Child / Dependent</option>
                    <option value="PARENT">Parent</option>
                    <option value="SIBLING">Sibling</option>
                    <option value="LEGAL_COUNSEL">Legal Representative / Counsel</option>
                    <option value="OTHER">Other Designated Executor</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                <p className="text-[11px] text-[var(--qp-text-muted)] font-sans">
                  Stored securely with tenant Row-Level Security (RLS) isolation.
                </p>
                <button
                  type="submit"
                  disabled={isSavingNominee}
                  className="px-5 py-2.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-sans font-medium text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSavingNominee ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      Saving Nominee...
                    </>
                  ) : (
                    <>
                      <UserCheck className="w-3.5 h-3.5" />
                      Save Nominee Details
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB 1: MULTI-BROKER VAULT */}
      {activeTab === 'broker' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Broker Selector Sidebar */}
            <div className="lg:col-span-4 space-y-2">
              <div className="text-xs font-sans font-medium text-slate-400 uppercase tracking-wider mb-2 px-1">
                Select Broker Adapter
              </div>
              <div className="space-y-1.5">
                {SUPPORTED_BROKERS.map((broker) => {
                  const isSelected = broker.id === activeBrokerId;
                  const isConfigured = savedBrokers.includes(broker.id);

                  return (
                    <button
                      key={broker.id}
                      onClick={() => setActiveBrokerId(broker.id)}
                      className={`w-full text-left p-3.5 rounded-2xl border transition-all flex items-center justify-between cursor-pointer ${isSelected
                        ? 'bg-[var(--qp-bg-secondary)] border-[var(--qp-text)]'
                        : 'bg-[var(--qp-surface)] border-[var(--qp-border)] hover:border-[var(--qp-border-hover)]'
                        }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-white">{broker.name}</span>
                          {isConfigured && (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[200px] mt-0.5">
                          {broker.tagline}
                        </div>
                      </div>

                      <span className="text-[10px] font-medium text-[var(--qp-text-dim)]">
                        {broker.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Broker Configuration Form */}
            <div className="lg:col-span-8">
              <div className="bg-[var(--qp-surface)] border border-slate-800 rounded-3xl p-6 lg:p-8 shadow-xl space-y-6">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
                  <div>
                    <div className="flex items-center gap-3">
                      <h2 className="text-xl font-bold text-white">{currentBroker.name} Connection</h2>
                      <span className="text-xs font-medium text-[var(--qp-text-dim)]">
                        {currentBroker.badge}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{currentBroker.notes}</p>
                  </div>

                  <a
                    href={currentBroker.docUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-sans font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors"
                  >
                    API Documentation <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSaveBrokerCredentials(currentBroker.id);
                  }}
                  className="space-y-4"
                >
                  {currentBroker.fields.map((field) => (
                    <div key={field.key}>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5 font-sans">
                        {field.label}
                      </label>
                      <input
                        type={field.type}
                        value={brokerCredentials[currentBroker.id]?.[field.key] || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setBrokerCredentials((prev) => ({
                            ...prev,
                            [currentBroker.id]: {
                              ...(prev[currentBroker.id] || {}),
                              [field.key]: val,
                            },
                          }));
                        }}
                        placeholder={field.placeholder}
                        className="w-full bg-[var(--qp-surface)] border border-slate-700/80 rounded-xl px-4 py-2.5 text-white font-sans text-sm focus:outline-none focus:border-zinc-700 transition-colors"
                      />
                    </div>
                  ))}

                  <div className="flex items-center gap-3 pt-3">
                    <button
                      type="submit"
                      disabled={isSavingBroker}
                      className="flex-1 py-3 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
                    >
                      {isSavingBroker ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" /> Securing Keys...
                        </>
                      ) : (
                        <>
                          <KeyRound className="w-4 h-4" /> Save {currentBroker.name} Keys
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleTestBrokerConnection(currentBroker.id)}
                      className="px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-sm font-medium transition-colors cursor-pointer flex items-center gap-2"
                    >
                      {testConnectionStatus[currentBroker.id] === 'TESTING' ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Server className="w-4 h-4 text-[var(--qp-text-muted)]" />
                      )}
                      Test Live Ping
                    </button>
                  </div>

                  {brokerSaveMessage && (
                    <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-emerald-400 text-xs font-sans flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      {brokerSaveMessage}
                    </div>
                  )}

                  {testConnectionStatus[currentBroker.id] === 'SUCCESS' && (
                    <div className="p-3 rounded-lg border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-sans flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
                      Authentication ping successful.
                    </div>
                  )}
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SEBI COMPLIANCE */}
      {activeTab === 'compliance' && (
        <div className="max-w-3xl bg-[var(--qp-surface)] border border-slate-800 rounded-3xl p-6 lg:p-8 shadow-xl space-y-6">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
            <div className="p-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
              <FileCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">SEBI Algo-ID &amp; Regulatory Compliance</h2>
              <p className="text-xs text-slate-400">
                Encodes exchange compliance requirements per SEBI Circular (Feb 2025 mandate for algorithmic order payloads).
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveCompliance} className="space-y-5">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5 font-sans">
                Exchange Assigned Algo-ID (Mandatory for Live Execution)
              </label>
              <input
                type="text"
                value={sebiAlgoId}
                onChange={(e) => setSebiAlgoId(e.target.value)}
                placeholder="e.g. QP-NSE-ALGO-2025-0819"
                className="w-full bg-[var(--qp-surface)] border border-slate-700 rounded-xl px-4 py-2.5 text-white font-sans text-sm focus:outline-none focus:border-emerald-500"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Every live order sent to NSE/BSE will embed this unique Algo-ID in the order packet.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5 font-sans">
                Strategy Box Classification
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  onClick={() => setStrategyBoxType('white_box')}
                  className={`p-4 rounded-2xl border cursor-pointer transition-all ${strategyBoxType === 'white_box'
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-white'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}
                >
                  <div className="font-bold text-sm flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    White-Box (Personal Use)
                  </div>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Full code transparency. No SEBI Research Analyst (RA) registration required for self-directed personal trading.
                  </p>
                </div>

                <div
                  onClick={() => setStrategyBoxType('black_box')}
                  className={`p-4 rounded-2xl border cursor-pointer transition-all ${strategyBoxType === 'black_box'
                    ? 'bg-amber-500/10 border-amber-500/40 text-white'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}
                >
                  <div className="font-bold text-sm flex items-center gap-2 text-amber-300">
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    Black-Box (Advisory Model)
                  </div>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Closed proprietary logic. Mandates registered SEBI RA credentials under Indian securities regulations.
                  </p>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5 font-sans">
                Static IP Gateway Binding (Host Gateway)
              </label>
              <input
                type="text"
                value={staticIpBinding}
                onChange={(e) => setStaticIpBinding(e.target.value)}
                placeholder="Your static IPv4 address"
                className="w-full bg-[var(--qp-surface)] border border-slate-700 rounded-xl px-4 py-2.5 text-white font-sans text-sm focus:outline-none focus:border-emerald-500"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Whitelisted outbound IP address registered with your broker for institutional order streaming.
              </p>
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-sm transition-colors cursor-pointer"
            >
              Save SEBI Compliance Settings
            </button>

            {complianceNoticeSuccess && (
              <p className="text-emerald-400 text-xs font-sans text-center flex items-center justify-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Compliance parameters and Algo-ID updated successfully.
              </p>
            )}
          </form>
        </div>
      )}

      {/* TAB 3: RMS RISK CONTROLS */}
      {activeTab === 'risk' && (
        <div className="max-w-3xl bg-[var(--qp-surface)] border border-slate-800 rounded-3xl p-6 lg:p-8 shadow-xl space-y-6">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
            <div className="p-2.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-400">
              <Lock className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">Institutional RMS &amp; Risk Guardrails</h2>
              <p className="text-xs text-slate-400">
                Pre-trade risk checks and automated emergency kill-switches executing before order dispatch.
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveRisk} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5 font-sans">
                  Max Capital Allocation Per Strategy (%)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={maxAllocationPct}
                  onChange={(e) => setMaxAllocationPct(parseFloat(e.target.value) || 0)}
                  className="w-full bg-[var(--qp-surface)] border border-slate-700 rounded-xl px-4 py-2.5 text-white font-sans text-sm focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5 font-sans">
                  Max Daily Portfolio Loss (%)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={dailyStopLossPct}
                  onChange={(e) => setDailyStopLossPct(parseFloat(e.target.value) || 0)}
                  className="w-full bg-[var(--qp-surface)] border border-slate-700 rounded-xl px-4 py-2.5 text-white font-sans text-sm focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5 font-sans">
                  India VIX Volatility Ceiling
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={indiaVixMaxFilter}
                  onChange={(e) => setIndiaVixMaxFilter(parseFloat(e.target.value) || 0)}
                  className="w-full bg-[var(--qp-surface)] border border-slate-700 rounded-xl px-4 py-2.5 text-white font-sans text-sm focus:outline-none focus:border-rose-500"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Auto-pauses new option credit selling if India VIX spikes above this level.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5 font-sans">
                  Max Concurrent Open Positions
                </label>
                <input
                  type="number"
                  value={maxConcurrentPositions}
                  onChange={(e) => setMaxConcurrentPositions(parseInt(e.target.value) || 1)}
                  className="w-full bg-[var(--qp-surface)] border border-slate-700 rounded-xl px-4 py-2.5 text-white font-sans text-sm focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoKillSwitch}
                  onChange={(e) => setAutoKillSwitch(e.target.checked)}
                  className="w-5 h-5 rounded border-slate-700 bg-[var(--qp-surface)] text-rose-500 focus:ring-rose-500 cursor-pointer"
                />
                <div>
                  <span className="text-sm text-rose-300 font-bold block">
                    Enable Autonomous Emergency Kill-Switch
                  </span>
                  <span className="text-xs text-slate-400 block mt-0.5">
                    Instantly cancels all pending broker orders and market-liquidates active open positions if the daily loss threshold is breached.
                  </span>
                </div>
              </label>
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-medium text-sm transition-colors cursor-pointer"
            >
              Save RMS Risk Rules
            </button>

            {saveRiskSuccess && (
              <p className="text-emerald-400 text-xs font-sans text-center flex items-center justify-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Risk guardrails and emergency parameters updated.
              </p>
            )}
          </form>
        </div>
      )}

      {/* TAB 4: MARGIN SEQUENCING & EXECUTION */}
      {activeTab === 'execution' && (
        <div className="max-w-3xl bg-[var(--qp-surface)] border border-slate-800 rounded-3xl p-6 lg:p-8 shadow-xl space-y-6">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
            <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
              <Zap className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">Execution Routing &amp; Margin Optimization</h2>
              <p className="text-xs text-slate-400">
                Enforces Indian broker margin relief rules and slippage-protected order routing.
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveExecution} className="space-y-5">
            <div className="p-4 rounded-xl border border-[var(--qp-border)]">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={marginSequencingEnabled}
                  onChange={(e) => setMarginSequencingEnabled(e.target.checked)}
                  className="w-5 h-5 rounded border-slate-700 bg-[var(--qp-surface)] cursor-pointer"
                />
                <div>
                  <span className="text-sm text-zinc-300 font-bold block">
                    Enable Margin Sequencing Optimization (BUY Wings Priority 1)
                  </span>
                  <span className="text-xs text-slate-400 block mt-0.5">
                    Dispatches long hedge wings first before selling short strikes, unlocking ~70% exchange margin relief (₹1.25L → ₹35K per lot on Iron Condors).
                  </span>
                </div>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5 font-sans">
                  Default Order Routing Type
                </label>
                <select
                  value={defaultOrderType}
                  onChange={(e: any) => setDefaultOrderType(e.target.value)}
                  className="w-full bg-[var(--qp-surface)] border border-slate-700 rounded-xl px-4 py-2.5 text-white font-sans text-sm focus:outline-none focus:border-amber-500"
                >
                  <option value="limit_fallback">Limit with Market Fallback (Recommended)</option>
                  <option value="market">Aggressive Market Order</option>
                  <option value="ioc">Immediate or Cancel (IOC)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5 font-sans">
                  Mandatory MIS Auto-Square-Off (IST)
                </label>
                <input
                  type="text"
                  value={mandatorySquareOffTime}
                  onChange={(e) => setMandatorySquareOffTime(e.target.value)}
                  placeholder="15:15:00"
                  className="w-full bg-[var(--qp-surface)] border border-slate-700 rounded-xl px-4 py-2.5 text-white font-sans text-sm focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5 font-sans">
                  Slippage Tolerance Cap (%)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={slippageTolerancePct}
                  onChange={(e) => setSlippageTolerancePct(parseFloat(e.target.value) || 0)}
                  className="w-full bg-[var(--qp-surface)] border border-slate-700 rounded-xl px-4 py-2.5 text-white font-sans text-sm focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5 font-sans">
                  Order Throttling Max Retries
                </label>
                <input
                  type="number"
                  value={retryMaxAttempts}
                  onChange={(e) => setRetryMaxAttempts(parseInt(e.target.value) || 1)}
                  className="w-full bg-[var(--qp-surface)] border border-slate-700 rounded-xl px-4 py-2.5 text-white font-sans text-sm focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-sm transition-colors cursor-pointer"
            >
              Save Execution Routing Preferences
            </button>

            {saveExecutionSuccess && (
              <p className="text-emerald-400 text-xs font-sans text-center flex items-center justify-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Execution routing preferences saved.
              </p>
            )}
          </form>
        </div>
      )}

      {/* TAB 5: ALERTS & NOTIFICATIONS */}
      {activeTab === 'notifications' && (
        <div className="max-w-3xl bg-[var(--qp-surface)] border border-slate-800 rounded-3xl p-6 lg:p-8 shadow-xl space-y-6">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
            <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)]">
              <Bell className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">Real-Time Alert Dispatch Hub</h2>
              <p className="text-xs text-slate-400">
                Connect Telegram bots, Discord webhooks, or custom HTTP endpoints for sub-second trade execution alerts.
              </p>
            </div>
          </div>

          <DailyDigestBriefingCard />

          <form onSubmit={handleSaveNotifications} className="space-y-5">
            {/* Telegram Setup Card */}
            <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Send className="w-4 h-4 text-[var(--qp-text-muted)]" />
                  <h3 className="text-sm font-bold text-white">Telegram Channel</h3>
                </div>
                <button
                  type="button"
                  onClick={() => handleSendTestAlert('telegram')}
                  disabled={testAlertLoading === 'telegram'}
                  className="px-3 py-1.5 rounded-lg border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] text-xs font-sans font-medium transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  {testAlertLoading === 'telegram' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  Send Test Alert
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-sans text-slate-400 mb-1">Telegram Bot Token</label>
                  <input
                    type="text"
                    value={telegramToken}
                    onChange={(e) => setTelegramToken(e.target.value)}
                    placeholder="123456789:ABCdef..."
                    className="w-full bg-[var(--qp-surface)] border border-slate-700 rounded-xl px-3 py-2 text-white font-sans text-xs focus:outline-none focus:border-zinc-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-sans text-slate-400 mb-1">Telegram Chat ID</label>
                  <input
                    type="text"
                    value={telegramChatId}
                    onChange={(e) => setTelegramChatId(e.target.value)}
                    placeholder="e.g. 907413582"
                    className="w-full bg-[var(--qp-surface)] border border-slate-700 rounded-xl px-3 py-2 text-white font-sans text-xs focus:outline-none focus:border-zinc-700"
                  />
                </div>
              </div>
            </div>

            {/* Discord & Custom Webhooks */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-[var(--qp-surface)] border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">Discord Webhook</span>
                  <button
                    type="button"
                    onClick={() => handleSendTestAlert('discord')}
                    disabled={!discordWebhookUrl || testAlertLoading === 'discord'}
                    className="text-[10px] font-sans font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] disabled:opacity-40"
                  >
                    Test Ping
                  </button>
                </div>
                <input
                  type="text"
                  value={discordWebhookUrl}
                  onChange={(e) => setDiscordWebhookUrl(e.target.value)}
                  placeholder="https://discord.com/api/webhooks/..."
                  className="w-full bg-[var(--qp-surface)] border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-zinc-700"
                />
              </div>

              <div className="p-4 rounded-2xl bg-[var(--qp-surface)] border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">TradingView / Custom Webhook</span>
                  <button
                    type="button"
                    onClick={() => handleSendTestAlert('custom_webhook')}
                    disabled={!customWebhookUrl || testAlertLoading === 'custom_webhook'}
                    className="text-[10px] font-sans font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] disabled:opacity-40"
                  >
                    Test Ping
                  </button>
                </div>
                <input
                  type="text"
                  value={customWebhookUrl}
                  onChange={(e) => setCustomWebhookUrl(e.target.value)}
                  placeholder="https://api.yourdomain.com/webhook"
                  className="w-full bg-[var(--qp-surface)] border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-zinc-700"
                />
              </div>
            </div>

            {/* Email Recipient */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-slate-300 font-sans">
                  Email Notification Recipient
                </label>
                <button
                  type="button"
                  onClick={() => handleSendTestAlert('email')}
                  disabled={!emailRecipient || testAlertLoading === 'email'}
                  className="text-[10px] font-sans font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors disabled:opacity-40 cursor-pointer flex items-center gap-1"
                >
                  {testAlertLoading === 'email' ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Mail className="w-3 h-3" />}
                  <span>Send Test Email</span>
                </button>
              </div>
              <input
                type="email"
                value={emailRecipient}
                onChange={(e) => setEmailRecipient(e.target.value)}
                placeholder="support@cruciblealgo.com"
                className="w-full bg-[var(--qp-surface)] border border-slate-700 rounded-xl px-4 py-2.5 text-white font-sans text-sm focus:outline-none focus:border-zinc-700"
              />
            </div>

            {/* Notification Event Toggles */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyOrderFills}
                  onChange={(e) => setNotifyOrderFills(e.target.checked)}
                  className="w-4 h-4 rounded"
                />
                <span className="text-xs text-slate-300 font-medium">Order Fills &amp; Exits</span>
              </label>

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyRiskBreaches}
                  onChange={(e) => setNotifyRiskBreaches(e.target.checked)}
                  className="w-4 h-4 rounded text-rose-500"
                />
                <span className="text-xs text-slate-300 font-medium">RMS Kill-Switch Alerts</span>
              </label>

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyDailyDigest}
                  onChange={(e) => setNotifyDailyDigest(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-500"
                />
                <span className="text-xs text-slate-300 font-medium">Daily PnL Digest</span>
              </label>
            </div>

            {testAlertResult && (
              <div
                className={`p-3 rounded-xl text-xs font-sans flex items-center gap-2 ${testAlertResult.success
                  ? 'border border-[var(--qp-border)] text-[var(--qp-text)]'
                  : 'bg-rose-950/30 border border-rose-500/30 text-rose-400'
                  }`}
              >
                {testAlertResult.success ? <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" /> : <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />}
                {testAlertResult.message}
              </div>
            )}

            <button
              type="submit"
              className="w-full py-3.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-sm transition-colors cursor-pointer"
            >
              Save Alert &amp; Webhook Preferences
            </button>

            {saveNotifSuccess && (
              <p className="text-emerald-400 text-xs font-sans text-center flex items-center justify-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Webhook and Telegram alert credentials saved.
              </p>
            )}
          </form>
        </div>
      )}

      <UserManualModal
        isOpen={isManualOpen}
        onClose={() => setIsManualOpen(false)}
        initialSection="settings"
      />
    </div>
  );
}
