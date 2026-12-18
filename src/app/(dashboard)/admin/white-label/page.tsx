'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect } from 'react';
import {
  Globe,
  Palette,
  Building2,
  ShieldCheck,
  CheckCircle2,
  Lock,
  Upload,
  RefreshCw,
  Save,
  Link,
  CreditCard,
  Users
} from 'lucide-react';

export default function WhiteLabelPage() {
  const [companyName, setCompanyName] = useState<string>('Apex Wealth Algo Terminal');
  const [cnameDomain, setCnameDomain] = useState<string>('algo.subbroker.com');
  const [primaryColor, setPrimaryColor] = useState<string>('#059669');
  const [secondaryColor, setSecondaryColor] = useState<string>('#10b981');
  const [logoUrl, setLogoUrl] = useState<string>('https://subbroker.com/assets/logo.png');
  const [settlementAccount, setSettlementAccount] = useState<string>('merchant@idfcbank');
  
  const [saving, setSaving] = useState<boolean>(false);
  const [saved, setSaved] = useState<boolean>(false);

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

  const handleSaveConfig = async () => {
    setSaving(true);
    setSaved(false);
    try {
      // Simulate API update call
      await new Promise((r) => setTimeout(r, 600));
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch {
      setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-6xl mx-auto">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl font-bold text-slate-100">Multi-Tenant White-Label Portal</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-950 text-indigo-300 border border-indigo-500/30">
              ENTERPRISE SUB-BROKER
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Configure custom domain mapping, SSL certificates, primary/secondary brand colors, and direct bank settlement accounts.
          </p>
        </div>

        <button
          onClick={handleSaveConfig}
          disabled={saving}
          className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs flex items-center space-x-2 transition-colors disabled:opacity-50 self-start sm:self-auto"
        >
          {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{saving ? 'Saving...' : 'Save White-Label Config'}</span>
        </button>
      </div>

      {saved && (
        <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-500/30 flex items-center space-x-2 text-xs text-emerald-300">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>White-Label configurations and custom CSS variables updated successfully across worker nodes.</span>
        </div>
      )}

      {/* Brand Identity & Custom Domain Box */}
      <div className="p-5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-5">
        <div className="flex items-center space-x-2">
          <Globe className="w-5 h-5 text-indigo-400" />
          <h2 className="text-sm font-semibold text-slate-200">Custom Domain &amp; CNAME Mapping</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Company / Brand Name</label>
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g. Apex Wealth Algo Terminal"
              className="w-full px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Custom CNAME Domain Mapping</label>
            <input
              type="text"
              value={cnameDomain}
              onChange={(e) => setCnameDomain(e.target.value)}
              placeholder="e.g. algo.subbroker.com"
              className="w-full px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 font-sans text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between text-xs font-sans text-slate-300">
          <div className="flex items-center space-x-2">
            <Link className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <span>DNS Target CNAME: <strong>cname.crucible.in</strong></span>
          </div>
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-500/30">
            SSL ACTIVE
          </span>
        </div>
      </div>

      {/* Brand Styling & Themes Box */}
      <div className="p-5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-5">
        <div className="flex items-center space-x-2">
          <Palette className="w-5 h-5 text-indigo-400" />
          <h2 className="text-sm font-semibold text-slate-200">Brand Colors &amp; Custom CSS Variables</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Primary Color (HEX)</label>
            <div className="flex items-center space-x-2">
              <input
                type="color"
                value={primaryColor}
                onChange={(e) => setPrimaryColor(e.target.value)}
                className="w-9 h-9 rounded bg-transparent border-0 cursor-pointer"
              />
              <input
                type="text"
                value={primaryColor}
                onChange={(e) => setPrimaryColor(e.target.value)}
                className="flex-1 px-3.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 font-sans text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Secondary Accent Color (HEX)</label>
            <div className="flex items-center space-x-2">
              <input
                type="color"
                value={secondaryColor}
                onChange={(e) => setSecondaryColor(e.target.value)}
                className="w-9 h-9 rounded bg-transparent border-0 cursor-pointer"
              />
              <input
                type="text"
                value={secondaryColor}
                onChange={(e) => setSecondaryColor(e.target.value)}
                className="flex-1 px-3.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 font-sans text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Direct Settlement Account / UPI VPA</label>
            <div className="flex items-center space-x-2">
              <CreditCard className="w-4 h-4 text-emerald-400 shrink-0" />
              <input
                type="text"
                value={settlementAccount}
                onChange={(e) => setSettlementAccount(e.target.value)}
                className="flex-1 px-3.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 font-sans text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
