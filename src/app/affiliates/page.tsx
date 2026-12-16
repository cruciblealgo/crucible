import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Sparkles,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  TrendingUp,
  Percent,
  Layers,
  Users,
  Copy,
  DollarSign,
  ChevronRight,
  Share2,
  HelpCircle,
  ExternalLink,
  Award,
  Zap,
  BarChart3,
  Flame,
  Check,
} from 'lucide-react';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';
import { AffiliatePortalClient } from '@/components/marketing/AffiliatePortalClient';

export const metadata: Metadata = {
  title: '30% Lifetime Recurring Partner Program | Crucible Algo',
  description:
    'Earn 30% recurring lifetime commissions promoting deterministic white-box quantitative trading infrastructure. Built for FinTwit creators, YouTube quant educators, and TradingView authors.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/affiliates',
  },
  openGraph: {
    title: 'Crucible Algo Partner Program • 30% Lifetime Recurring Commission',
    description:
      'Partner with Crucible Algo. Refer quant traders, algorithmic funds, and retail investors to earn 30% recurring revenue share on every active subscription.',
    url: 'https://www.cruciblealgo.com/affiliates',
    siteName: 'Crucible Algo',
    type: 'website',
    images: [
      {
        url: '/opengraph-image.png',
        width: 1200,
        height: 630,
        alt: 'Crucible Algo 30% Lifetime Recurring Partner Program',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Crucible Algo Partner Program • 30% Lifetime Recurring Commission',
    description:
      'Partner with Crucible Algo. Refer quant traders to earn 30% recurring monthly revenue share with 90-day cookie attribution.',
    creator: '@cruciblealgo',
  },
};

export default function AffiliatesPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Crucible',
            item: 'https://www.cruciblealgo.com',
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Affiliates',
            item: 'https://www.cruciblealgo.com/affiliates',
          },
        ],
      },
      {
        '@type': 'Organization',
        name: 'Crucible Technologies Private Limited',
        url: 'https://www.cruciblealgo.com',
        description: 'Deterministic White-Box AST Quantitative Trading Platform',
      },
    ],
  };

  return (
    <div className="min-h-screen bg-[#07090e] text-[#f1f5f9] flex flex-col font-sans selection:bg-emerald-500/20 selection:text-emerald-400">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Background ambient lighting */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[550px] bg-gradient-to-b from-white/[0.03] via-transparent to-transparent blur-[140px] opacity-75" />
      </div>

      {/* Top Navigation */}
      <header className="border-b border-white/[0.08] bg-[#07090e] sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <CrucibleLogo href="/" size="sm" showBadge="Partners" />
            <nav className="hidden md:flex items-center gap-5 text-xs text-slate-400">
              <Link href="/builder" className="hover:text-white transition-colors flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                Studio
              </Link>
              <Link href="/strategies" className="hover:text-white transition-colors flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-zinc-400" />
                Strategy Vault
              </Link>
              <Link href="/brokers" className="hover:text-white transition-colors">
                Brokers
              </Link>
              <span className="text-emerald-400 font-semibold flex items-center gap-1">
                <span>30% Affiliates</span>
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/builder"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-xs transition-all shadow-sm"
            >
              <span>Launch Studio</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="relative z-10 flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-12 lg:py-16 space-y-16 lg:space-y-24">
        {/* Interactive Client Component for Link Generator, Calculator, Toolkit & FAQ */}
        <AffiliatePortalClient />
      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t border-white/[0.08] py-8 text-center text-xs text-slate-500 bg-[#07090e]">
        <div className="max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>© {new Date().getFullYear()} Crucible Technologies Private Limited. All rights reserved.</p>
          <div className="flex items-center gap-5">
            <Link href="/compliance" className="hover:text-slate-300 transition-colors">
              SEBI Statutory Disclosures
            </Link>
            <Link href="/privacy" className="hover:text-slate-300 transition-colors">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-slate-300 transition-colors">
              Partner Terms
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
