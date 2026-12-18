'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Zap,
  ShieldCheck,
  Copy,
  Check,
  Download,
  Printer,
  ArrowRight,
  ExternalLink,
  Smartphone,
  Layers,
  Building2,
  Lock,
  BookOpen,
  MessageSquare,
  Sparkles,
  FileText,
  Clock,
  ChevronRight,
} from 'lucide-react';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';
import { FurnaceIcon } from '@/components/brand/FurnaceIcon';
import { formatINR } from '@/lib/utils';
import { LEGAL_ENTITY } from '@/config/legalConfig';
import type { PaymentSuccessDetails } from './PaymentTerminal';

interface ThankYouViewProps {
  details?: PaymentSuccessDetails;
}

const DEFAULT_DETAILS: PaymentSuccessDetails = {
  planKey: 'pro',
  planName: 'Pro Trader',
  billingCycle: 'monthly',
  baseAmount: 999,
  gstAmount: 179.82,
  discountAmount: 0,
  totalAmount: 1178.82,
  paymentMethod: 'UPI Instant (Dynamic QR)',
  paymentId: 'pay_ALPHA8842',
  orderId: 'order_ALPHA8842',
  invoiceNumber: 'INV-2026-09-8842',
  licenseKey: 'CRUCIBLE-PRO-2026-ALPHA8842',
  timestamp: '2026-09-14T10:00:00.000Z',
  userEmail: 'trader@cruciblealgo.com',
};

export function ThankYouView({ details }: ThankYouViewProps) {
  const [data, setData] = useState<PaymentSuccessDetails>(details || DEFAULT_DETAILS);
  const [copiedLicense, setCopiedLicense] = useState(false);
  const [copiedInvoice, setCopiedInvoice] = useState(false);

  useEffect(() => {
    if (!details && typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('crucible_last_payment');
        if (saved) {
          setData(JSON.parse(saved));
        }
      } catch (e) {
        console.warn(e);
      }
    }
  }, [details]);

  const handleCopyLicense = () => {
    navigator.clipboard.writeText(data.licenseKey);
    setCopiedLicense(true);
    setTimeout(() => setCopiedLicense(false), 2000);
  };

  const handleCopyInvoice = () => {
    navigator.clipboard.writeText(data.invoiceNumber);
    setCopiedInvoice(true);
    setTimeout(() => setCopiedInvoice(false), 2000);
  };

  const handleDownloadLicenseJson = () => {
    const config = {
      product: 'Crucible Algorithmic Execution Infrastructure',
      tier: data.planName,
      tier_key: data.planKey,
      license_key: data.licenseKey,
      payment_id: data.paymentId,
      order_id: data.orderId,
      invoice_number: data.invoiceNumber,
      issued_to: data.userEmail,
      timestamp: data.timestamp,
      quotas: {
        daily_ai_prompts: data.planKey === 'institutional' ? 80 : 30,
        active_execution_bots: data.planKey === 'institutional' ? 5 : 1,
        historical_backtest_years: 3,
        sebi_mandate_enforced: true,
        master_child_routing: false,
      },
      status: 'ACTIVE',
      node_cluster: 'IN-MUM-ALPHA-01',
    };

    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `crucible-license-${data.licenseKey.slice(-8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintReceipt = () => {
    window.print();
  };

  return (
    <div className="w-full max-w-5xl mx-auto space-y-8 font-sans select-none animate-in fade-in slide-in-from-bottom-4 duration-300 pb-16">
      {/* 🌟 1. Celebration Header & Active Terminal Seal */}
      <div className="relative rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-8 sm:p-10 text-center">
        <div className="relative z-10 space-y-4 max-w-2xl mx-auto">
          <div className="relative mx-auto w-20 h-20 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-center text-emerald-500">
            <CheckCircle2 className="w-10 h-10" />
          </div>

          <div className="inline-flex items-center gap-2 text-emerald-500 text-xs font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span>Payment captured · {data.planName} active</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--qp-text)] tracking-tight">
            Welcome to Institutional Execution
          </h1>

          <p className="text-xs sm:text-sm text-[var(--qp-text-muted)] leading-relaxed">
            Your payment of <strong className="text-[var(--qp-text)]">{formatINR(data.totalAmount)}</strong> was verified and settled.
            Your quant node has been provisioned with {data.planKey === 'institutional' ? '80' : '30'} AI prompts/day and {data.planKey === 'institutional' ? '5 concurrent' : '1'} live execution bot{data.planKey === 'institutional' ? 's' : ''}.
          </p>

          {/* Quick telemetry pill */}
          <div className="pt-2 flex flex-wrap items-center justify-center gap-4 text-xs font-sans text-[var(--qp-text-muted)]">
            <span>Ref: <strong className="text-[var(--qp-text)]">{data.paymentId}</strong></span>
            <span>•</span>
            <span>Method: <strong className="text-[var(--qp-text)]">{data.paymentMethod}</strong></span>
            <span>•</span>
            <span>Cluster: <strong className="text-[var(--qp-text)]">IN-MUM-01 (Active)</strong></span>
          </div>
        </div>
      </div>

      {/* 🔑 2. License Key & Tax Invoice Side-by-Side (Print-friendly) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Quant License Credentials Box (6 cols) */}
        <div className="lg:col-span-6 rounded-3xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-6 sm:p-7 shadow-xl space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-zinc-800/50 border border-zinc-700/60 flex items-center justify-center text-[var(--qp-text)]">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--qp-text)]">Terminal License Token</h3>
                  <span className="text-[10px] text-[var(--qp-text-muted)] font-sans">Deterministic Node Hash</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDownloadLicenseJson}
                className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs text-[var(--qp-text)] transition-colors cursor-pointer"
                title="Download JSON license configuration"
              >
                <Download className="w-3.5 h-3.5 text-[var(--qp-text)]" />
                <span className="hidden sm:inline font-sans text-[11px]">.json</span>
              </button>
            </div>

            {/* License Key Box */}
            <div className="p-3.5 rounded-2xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="block text-[10px] font-sans text-[var(--qp-text-muted)] uppercase">
                  Active License Key
                </span>
                <span className="text-xs font-sans font-bold text-[var(--qp-text)] truncate block mt-0.5">
                  {data.licenseKey}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCopyLicense}
                className="p-2 rounded-xl bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[var(--qp-text)] shrink-0 transition-colors cursor-pointer"
                title="Copy License Key"
              >
                {copiedLicense ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>

            {/* Quota Allocations List */}
            <div className="space-y-2 pt-1">
              <span className="text-xs font-bold text-[var(--qp-text)] block font-sans">
                Active Tier Allocations:
              </span>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)]/50 border border-[var(--qp-border)]">
                  <span className="text-[10px] text-[var(--qp-text-muted)] block font-sans">AI PROMPTS</span>
                  <span className="font-bold text-[var(--qp-text)] font-sans">{data.planKey === 'institutional' ? '80 / Day' : '30 / Day'}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)]/50 border border-[var(--qp-border)]">
                  <span className="text-[10px] text-[var(--qp-text-muted)] block font-sans">LIVE BOTS</span>
                  <span className="font-bold text-[var(--qp-text)] font-sans">{data.planKey === 'institutional' ? '5 Active' : '1 Active'}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)]/50 border border-[var(--qp-border)]">
                  <span className="text-[10px] text-[var(--qp-text-muted)] block font-sans">BACKTEST ENGINE</span>
                  <span className="font-bold text-[var(--qp-text)] font-sans">3-Year Tick</span>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)]/50 border border-[var(--qp-border)]">
                  <span className="text-[10px] text-[var(--qp-text-muted)] block font-sans">SEBI MANDATE</span>
                  <span className="font-bold text-emerald-400 font-sans">15:15 IST Stop</span>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--qp-border)] flex items-center justify-between text-[11px] text-[var(--qp-text-muted)] font-sans">
            <span>Status: <strong className="text-emerald-400">Authenticated</strong></span>
            <span>Billing: <strong className="text-[var(--qp-text)]">{data.billingCycle === 'annual' ? 'Annual' : 'Monthly'}</strong></span>
          </div>
        </div>

        {/* Official GST Tax Invoice / Receipt Box (6 cols) */}
        <div className="lg:col-span-6 rounded-3xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-6 sm:p-7 shadow-xl space-y-4 flex flex-col justify-between">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--qp-text)]">Tax Invoice &amp; Cash Memo</h3>
                  <span className="text-[10px] text-[var(--qp-text-muted)] font-sans">SAC: {LEGAL_ENTITY.sacCode} (IT Software Services)</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[9px] font-sans px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold hidden sm:inline">
                  18% ITC Valid
                </span>
                <button
                  type="button"
                  onClick={handlePrintReceipt}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs text-[var(--qp-text)] transition-colors cursor-pointer"
                  title="Print invoice or save as PDF"
                >
                  <Printer className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="font-sans text-[11px]">Print / PDF</span>
                </button>
              </div>
            </div>

            {/* Supplier Statutory Details */}
            <div className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[10px] text-[var(--qp-text-muted)] font-sans space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-[var(--qp-text)] font-sans">{LEGAL_ENTITY.name}</span>
                <span className="text-[9px] font-sans font-bold text-[var(--qp-text)] bg-zinc-800/50 px-1.5 py-0.5 rounded border border-zinc-700/50">GST REGISTERED</span>
              </div>
              <div className="grid grid-cols-2 gap-x-2 text-[10px] text-zinc-300 pt-0.5">
                <div>GSTIN: <span className="text-white font-bold">{LEGAL_ENTITY.gstin}</span></div>
                <div>PAN: <span className="text-white font-bold">{LEGAL_ENTITY.pan}</span></div>
                <div>CIN: <span className="text-zinc-400">{LEGAL_ENTITY.cin}</span></div>
                <div>TAN: <span className="text-zinc-400">{LEGAL_ENTITY.tan}</span></div>
              </div>
              <div className="text-[9.5px] text-zinc-400 pt-0.5">Regd Office: {LEGAL_ENTITY.registeredOffice.fullAddress}</div>
            </div>

            {/* Invoice Meta & Billed To */}
            <div className="space-y-1.5 text-xs py-1 border-b border-[var(--qp-border)] font-sans">
              <div className="flex items-center justify-between">
                <span className="text-[var(--qp-text-muted)] font-sans">Invoice Number:</span>
                <div className="flex items-center gap-1.5 font-bold text-[var(--qp-text)]">
                  <span>{data.invoiceNumber}</span>
                  <button
                    type="button"
                    onClick={handleCopyInvoice}
                    className="text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]"
                  >
                    {copiedInvoice ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
              </div>

              {data.clientCompany && (
                <div className="flex items-center justify-between">
                  <span className="text-[var(--qp-text-muted)] font-sans">Billed To (Company):</span>
                  <span className="font-bold text-[var(--qp-text)]">{data.clientCompany}</span>
                </div>
              )}

              {data.clientGstin && (
                <div className="flex items-center justify-between">
                  <span className="text-emerald-400 font-sans font-bold">Recipient GSTIN:</span>
                  <span className="font-bold text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                    {data.clientGstin}
                  </span>
                </div>
              )}

              {data.utrNumber && (
                <div className="flex items-center justify-between">
                  <span className="text-[var(--qp-text-muted)] font-sans">Bank Wire UTR:</span>
                  <span className="font-bold text-[var(--qp-text)]">{data.utrNumber}</span>
                </div>
              )}
            </div>

            {/* Itemized Breakdown Table */}
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-[var(--qp-text-muted)]">
                <span>1x {data.planName} ({data.billingCycle === 'annual' ? 'Annual Plan' : 'Monthly'})</span>
                <span className="font-sans text-[var(--qp-text)]">{formatINR(data.baseAmount)}</span>
              </div>

              {data.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-400">
                  <span>Applied Promo Discount</span>
                  <span className="font-sans">-{formatINR(data.discountAmount)}</span>
                </div>
              )}

              <div className="flex justify-between text-[var(--qp-text-muted)]">
                <span>CGST (9% on {formatINR(data.baseAmount - data.discountAmount)})</span>
                <span className="font-sans text-[var(--qp-text)]">{formatINR(data.gstAmount / 2)}</span>
              </div>

              <div className="flex justify-between text-[var(--qp-text-muted)]">
                <span>SGST (9% on {formatINR(data.baseAmount - data.discountAmount)})</span>
                <span className="font-sans text-[var(--qp-text)]">{formatINR(data.gstAmount / 2)}</span>
              </div>

              <div className="pt-2 border-t border-[var(--qp-border)] flex justify-between font-bold text-sm">
                <span className="text-[var(--qp-text)]">Total Paid (Gross INR)</span>
                <span className="font-sans text-[var(--qp-text)]">{formatINR(data.totalAmount)}</span>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[10.5px] text-[var(--qp-text-muted)] leading-relaxed space-y-1">
            <div>
              Payment Mode: <strong className="text-[var(--qp-text)]">{data.paymentMethod}</strong>
            </div>
            <div>
              Issued To: <strong className="text-[var(--qp-text)]">{data.userEmail}</strong> • Place of Supply: <strong className="text-[var(--qp-text)]">Maharashtra (27)</strong>
            </div>
            <div className="text-[9.5px] text-zinc-500 pt-0.5">
              This tax invoice is digitally signed and valid for 18% Input Tax Credit (ITC) under Section 31 of the CGST/SGST Act, 2017.
            </div>
          </div>
        </div>

      </div>

      {/* 🚀 3. Immediate 4-Card Quick-Start Launchpad */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-[var(--qp-text)] font-sans">
              Immediate Quant Launchpad
            </h2>
            <p className="text-xs text-[var(--qp-text-muted)]">
              Everything is activated. Jump straight into building, backtesting, and live automation.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Furnace Studio */}
          <Link
            href="/builder"
            className="group p-5 rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:border-zinc-700/50 hover:bg-zinc-200 text-zinc-900/5 transition-all shadow-md flex flex-col justify-between space-y-4 cursor-pointer"
          >
            <div className="space-y-2.5">
              <div className="w-10 h-10 rounded-xl bg-zinc-800/50 border border-zinc-700/60 flex items-center justify-center text-[var(--qp-text)] group-hover:scale-105 transition-transform">
                <FurnaceIcon className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-[var(--qp-text)] group-hover:text-[var(--qp-text)] transition-colors">
                Furnace Studio
              </h3>
              <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                {data.planKey === 'institutional' ? '80' : '30'} AI prompts ready. Prompt any strategy or option spread to compile python signals.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--qp-text)] pt-2 border-t border-[var(--qp-border)]">
              <span>Launch Studio</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </Link>

          {/* Card 2: Connect Broker */}
          <Link
            href="/brokers"
            className="group p-5 rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:border-sky-500/40 hover:bg-sky-500/5 transition-all shadow-md flex flex-col justify-between space-y-4 cursor-pointer"
          >
            <div className="space-y-2.5">
              <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/25 flex items-center justify-center text-sky-400 group-hover:scale-105 transition-transform">
                <Building2 className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-[var(--qp-text)] group-hover:text-sky-400 transition-colors">
                Connect Broker
              </h3>
              <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                Link Zerodha, Dhan, or Alpaca for automated event-driven execution.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-500 dark:text-sky-400 pt-2 border-t border-[var(--qp-border)]">
              <span>Connect Gateway</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </Link>

          {/* Card 3: 129 Pre-Built Templates */}
          <Link
            href="/templates"
            className="group p-5 rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:border-zinc-700/50 hover:bg-zinc-200 text-zinc-900/5 transition-all shadow-md flex flex-col justify-between space-y-4 cursor-pointer"
          >
            <div className="space-y-2.5">
              <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400 group-hover:scale-105 transition-transform">
                <Layers className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-[var(--qp-text)] group-hover:text-[var(--qp-text)] transition-colors">
                129 Templates
              </h3>
              <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                Instant white-box momentum, mean reversion, VWAP, and multi-asset option spreads.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-sky-400 pt-2 border-t border-[var(--qp-border)]">
              <span>Browse Algos</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </Link>

          {/* Card 4: WhatsApp & Telegram Webhooks */}
          <Link
            href="/settings/notifications"
            className="group p-5 rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:border-zinc-700/50 hover:bg-zinc-200 text-zinc-900/5 transition-all shadow-md flex flex-col justify-between space-y-4 cursor-pointer"
          >
            <div className="space-y-2.5">
              <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400 group-hover:scale-105 transition-transform">
                <Smartphone className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-[var(--qp-text)] group-hover:text-[var(--qp-text)] transition-colors">
                Trade Alerts
              </h3>
              <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                Receive instant Telegram & WhatsApp execution pings whenever orders trigger.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-purple-400 pt-2 border-t border-[var(--qp-border)]">
              <span>Configure Alerts</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </Link>
        </div>
      </div>

      {/* 🛎️ 4. VIP Quant Support Concierge Box */}
      <div className="rounded-3xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] p-6 sm:p-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-zinc-800/50 border border-zinc-700/60 flex items-center justify-center text-[var(--qp-text)] shrink-0">
            <MessageSquare className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[var(--qp-text)]">
              Need 1-on-1 Strategy Setup Assistance?
            </h3>
            <p className="text-xs text-[var(--qp-text-muted)] mt-0.5">
              Your Pro subscription includes direct support from our quantitative engineering desk.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 w-full sm:w-auto">
          <Link
            href="/manual"
            className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs font-bold text-[var(--qp-text)] transition-colors text-center cursor-pointer"
          >
            User Manual
          </Link>

          <Link
            href="/dashboard"
            className="flex-1 sm:flex-initial px-5 py-2 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs transition-colors text-center cursor-pointer"
          >
            Go to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

export default ThankYouView;
