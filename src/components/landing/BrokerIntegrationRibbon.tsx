'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { isBrokerVisible } from '@/lib/broker-visibility';
import { ShieldCheck } from 'lucide-react';

export function DhanLogo({ className = "w-7 h-7" }: { className?: string }) {
  return (
    <div className={`${className} rounded-full bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-center text-[var(--qp-text)] font-extrabold shadow-sm shrink-0 select-none`}>
      <svg viewBox="0 0 32 32" className="w-5 h-5" xmlns="http://www.w3.org/2000/svg">
        <text
          x="16"
          y="23"
          textAnchor="middle"
          fontSize="22"
          fontWeight="900"
          fontFamily="'Noto Sans Devanagari', 'Mukta', 'Segoe UI', sans-serif"
          fill="currentColor"
        >
          ध
        </text>
      </svg>
    </div>
  );
}

export function KotakNeoLogo({ className = "w-7 h-7" }: { className?: string }) {
  return (
    <div className={`${className} rounded-full bg-[#ED1C24] border border-[#ED1C24]/30 flex items-center justify-center shadow-sm shrink-0 select-none overflow-hidden p-0.5`}>
      <svg viewBox="0 0 100 100" className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
        {/* Navy Blue Disc */}
        <circle cx="50" cy="50" r="46" fill="#002D62" />
        {/* Red Vertical Center Bar */}
        <rect x="45.5" y="16" width="9" height="68" rx="4.5" fill="#ED1C24" />
        {/* White Kotak Infinity Loop */}
        <path
          d="M 50 50 C 37 31 23 29 14 38 C 5 47 5 57 14 66 C 23 75 37 67 50 50 C 63 31 77 29 86 38 C 95 47 95 57 86 66 C 77 75 63 67 50 50 Z"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="9.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export function ZerodhaLogo({ className = "w-7 h-7" }: { className?: string }) {
  return (
    <div className={`${className} flex items-center justify-center shrink-0 select-none`}>
      <svg viewBox="0 0 100 100" className="w-6 h-6" xmlns="http://www.w3.org/2000/svg">
        {/* Top/Main Orange Kite Polygon */}
        <polygon points="8,50 36,22 92,22 36,78" fill="#FF5722" />
        {/* Bottom Shaded Red Fold Wing */}
        <polygon points="36,78 92,78 64,50" fill="#D83A14" />
      </svg>
    </div>
  );
}


export function FyersLogo({ className = "w-7 h-7" }: { className?: string }) {
  return (
    <div className={`${className} flex items-center justify-center shrink-0 select-none text-[var(--qp-text)]`}>
      <svg viewBox="0 0 40 32" className="w-7 h-5" xmlns="http://www.w3.org/2000/svg">
        <path d="M4 4 L36 4 L33 9 L8 9 L6 13 L28 13 L25 18 L4 18 Z" fill="currentColor" />
        <path d="M11 20 L30 20 L27 25 L9 25 L6 30 L0 30 Z" fill="currentColor" />
        <circle cx="36" cy="6.5" r="2.5" fill="#a1a1aa" className="dark:fill-zinc-400" />
      </svg>
    </div>
  );
}

export function ShoonyaLogo({ className = "w-7 h-7" }: { className?: string }) {
  return (
    <div className={`${className} rounded-full bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-center shadow-sm shrink-0 select-none`}>
      <svg viewBox="0 0 32 32" className="w-5 h-5" xmlns="http://www.w3.org/2000/svg">
        <circle cx="16" cy="16" r="14" fill="currentColor" className="text-zinc-800 dark:text-zinc-900" />
        <path d="M9 9 H23 V13 H14 V15 H21 V19 H14 V24 H9 Z" fill="#ffffff" />
        <path d="M14 13 H21 V15 H14 Z" fill="#71717a" className="dark:fill-zinc-400" />
      </svg>
    </div>
  );
}

export function AngelOneLogo({ className = "w-7 h-7" }: { className?: string }) {
  return (
    <div className={`${className} flex items-center justify-center shrink-0 select-none text-[var(--qp-text)]`}>
      <svg viewBox="0 0 32 32" className="w-6 h-6" xmlns="http://www.w3.org/2000/svg">
        <g fill="currentColor">
          <rect x="14" y="4" width="4" height="4" rx="1" fill="#FF5E00" />
          <rect x="10" y="10" width="4" height="4" rx="1" />
          <rect x="18" y="10" width="4" height="4" rx="1" fill="#FF5E00" />
          <rect x="6" y="16" width="4" height="4" rx="1" />
          <rect x="14" y="16" width="4" height="4" rx="1" />
          <rect x="22" y="16" width="4" height="4" rx="1" fill="#FF5E00" />
          <rect x="2" y="22" width="4" height="4" rx="1" />
          <rect x="10" y="22" width="4" height="4" rx="1" />
          <rect x="18" y="22" width="4" height="4" rx="1" />
          <rect x="26" y="22" width="4" height="4" rx="1" fill="#FF5E00" />
        </g>
      </svg>
    </div>
  );
}

export function UpstoxLogo({ className = "w-7 h-7" }: { className?: string }) {
  return (
    <div className={`${className} flex items-center justify-center shrink-0 select-none text-[var(--qp-text)]`}>
      <svg viewBox="0 0 32 32" className="w-6 h-6" xmlns="http://www.w3.org/2000/svg">
        <path
          d="M8 8 C8 5 11 5 11 8 V18 C11 22 14 25 18 25 C22 25 25 22 25 18 V8 C25 5 28 5 28 8 V18 C28 24 23 29 18 29 C13 29 8 24 8 18 Z"
          fill="currentColor"
        />
        <circle cx="11" cy="7" r="2.5" fill="#7c3aed" />
        <circle cx="28" cy="7" r="2.5" fill="#7c3aed" />
      </svg>
    </div>
  );
}

export function AlpacaLogo({ className = "w-7 h-7" }: { className?: string }) {
  return (
    <div className={`${className} rounded-full bg-[#121212] border border-[#FFC700]/30 flex items-center justify-center shadow-sm shrink-0 select-none p-1`}>
      <svg viewBox="0 0 100 100" className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
        <path
          d="M32 78 C32 82 28 85 24 85 C20 85 16 82 16 78 L16 46 C16 34 25 24 37 24 L52 24 C56 24 59 27 59 31 C59 35 56 38 52 38 L42 38 C37 38 32 43 32 48 L32 78 Z M68 78 C68 82 64 85 60 85 C56 85 52 82 52 78 L52 56 C52 52 55 49 59 49 C63 49 68 52 68 56 L68 78 Z M45 15 C45 19 41 22 37 22 C33 22 30 19 30 15 C30 11 33 8 37 8 C41 8 45 11 45 15 Z"
          fill="#FFC700"
        />
      </svg>
    </div>
  );
}

export function IBKRLogo({ className = "w-7 h-7" }: { className?: string }) {
  return (
    <div className={`${className} rounded-full bg-[#D11218] border border-[#D11218]/40 flex items-center justify-center shadow-sm shrink-0 select-none p-0.5 text-white font-black`}>
      <svg viewBox="0 0 100 100" className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
        <circle cx="50" cy="50" r="46" fill="#D11218" />
        <rect x="25" y="24" width="14" height="52" rx="3" fill="#FFFFFF" />
        <path d="M47 38 H68 C76 38 82 43 82 50 C82 57 76 62 68 62 H47 Z" fill="#FFFFFF" opacity="0.95" />
        <circle cx="32" cy="14" r="5" fill="#FFFFFF" />
      </svg>
    </div>
  );
}

export function TradierLogo({ className = "w-7 h-7" }: { className?: string }) {
  return (
    <div className={`${className} rounded-full bg-[#0b172a] border border-zinc-700/60 flex items-center justify-center shadow-sm shrink-0 select-none p-1`}>
      <svg viewBox="0 0 100 100" className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
        <polygon points="50,16 84,50 50,84 16,50" fill="none" stroke="#a1a1aa" strokeWidth="11" strokeLinejoin="round" />
        <polygon points="50,32 68,50 50,68 32,50" fill="#a1a1aa" />
      </svg>
    </div>
  );
}

export function SchwabLogo({ className = "w-7 h-7" }: { className?: string }) {
  return (
    <div className={`${className} rounded-full bg-[#00A0DF] border border-[#00A0DF]/40 flex items-center justify-center shadow-sm shrink-0 select-none p-1 text-white font-black`}>
      <svg viewBox="0 0 100 100" className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
        <circle cx="50" cy="50" r="44" fill="#00A0DF" />
        <path d="M64 34c-4-4-10-6-16-6-10 0-17 5-17 12 0 7 6 11 16 13 9 2 14 4 14 10 0 6-6 10-14 10-7 0-13-3-17-7l-6 7c5 5 13 8 23 8 14 0 23-7 23-18 0-9-6-14-18-17-9-2-13-4-13-8 0-4 4-7 10-7 5 0 9 2 12 5l3-6z" fill="#FFFFFF" />
      </svg>
    </div>
  );
}

export function DeltaExchangeLogo({ className = "w-7 h-7" }: { className?: string }) {
  return (
    <div className={`${className} rounded-full bg-[#0d1424] border border-zinc-700/60 flex items-center justify-center shadow-sm shrink-0 select-none p-1`}>
      <svg viewBox="0 0 100 100" className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
        <polygon points="50,15 88,85 12,85" fill="none" stroke="#d4d4d8" strokeWidth="10" strokeLinejoin="round" />
        <polygon points="50,38 72,80 28,80" fill="#a1a1aa" opacity="0.8" />
      </svg>
    </div>
  );
}

export function BinanceLogo({ className = "w-7 h-7" }: { className?: string }) {
  return (
    <div className={`${className} rounded-full bg-[#181a20] border border-[#F0B90B]/30 flex items-center justify-center shadow-sm shrink-0 select-none p-1`}>
      <svg viewBox="0 0 120 120" className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
        <path fill="#F0B90B" d="M60 18l14.8 14.8L47.5 60l27.3 27.2L60 102 18 60z" />
        <path fill="#F0B90B" d="M89.7 47.7l14.8 14.8-14.8 14.8-14.8-14.8z" />
        <path fill="#F0B90B" d="M60 47.7l12.3 12.3L60 72.3 47.7 60z" />
      </svg>
    </div>
  );
}

export function CoinDcxLogo({ className = "w-7 h-7" }: { className?: string }) {
  return (
    <div className={`${className} rounded-full bg-[#0a1128] border border-zinc-700/60 flex items-center justify-center shadow-sm shrink-0 select-none p-1 text-white font-black`}>
      <svg viewBox="0 0 100 100" className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
        <circle cx="50" cy="50" r="45" fill="#3f3f46" />
        <path d="M30 25 h22 c18 0 28 10 28 25 s-10 25 -28 25 h-22 z" fill="none" stroke="#FFFFFF" strokeWidth="11" strokeLinejoin="round" />
        <circle cx="50" cy="50" r="10" fill="#a1a1aa" />
      </svg>
    </div>
  );
}

export function BybitLogo({ className = "w-7 h-7" }: { className?: string }) {
  return (
    <div className={`${className} rounded-full bg-[#121214] border border-[#f7a600]/30 flex items-center justify-center shadow-sm shrink-0 select-none p-1`}>
      <svg viewBox="0 0 100 100" className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
        <rect x="20" y="20" width="18" height="60" rx="3" fill="#f7a600" />
        <path d="M42 20 h22 c10 0 16 5 16 13 s-6 13 -16 13 h-22 z" fill="#f7a600" />
        <path d="M42 46 h26 c11 0 18 6 18 17 s-7 17 -18 17 h-26 z" fill="#f7a600" />
      </svg>
    </div>
  );
}

interface BrokerItem {
  id: string;
  name: string;
  subtitle: string;
  badge?: string;
  logo: React.ReactNode;
}

const RAW_BROKERS: BrokerItem[] = [
  {
    id: 'alpaca',
    name: 'Alpaca Markets',
    subtitle: 'US Cash Equities & ETFs',
    badge: 'US API',
    logo: <AlpacaLogo />,
  },
  {
    id: 'tradier',
    name: 'Tradier Brokerage',
    subtitle: 'US Equities & Sandbox',
    badge: 'US API',
    logo: <TradierLogo />,
  },
  {
    id: 'public',
    name: 'Public.com',
    subtitle: 'Self-Serve US BYOK',
    badge: 'US API',
    logo: (
      <div className="w-7 h-7 rounded-full bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-xs font-bold text-indigo-400">
        P
      </div>
    ),
  },
  {
    id: 'dhan',
    name: 'DhanHQ (v2)',
    subtitle: 'DhanHQ Trading API',
    badge: 'DhanHQ v2',
    logo: <DhanLogo />,
  },
  {
    id: 'zerodha',
    name: 'Zerodha Kite',
    subtitle: 'KiteConnect v3',
    badge: 'KiteConnect',
    logo: <ZerodhaLogo />,
  },
  {
    id: 'upstox',
    name: 'Upstox Pro',
    subtitle: 'OAuth Pro Gateway',
    badge: 'OAuth Pro',
    logo: <UpstoxLogo />,
  },
  {
    id: 'angelone',
    name: 'Angel One',
    subtitle: 'SmartAPI Enterprise',
    badge: 'SmartAPI',
    logo: <AngelOneLogo />,
  },
  {
    id: 'kotak_neo',
    name: 'Kotak Neo',
    subtitle: 'Zero Brokerage',
    badge: 'Zero Brokerage',
    logo: <KotakNeoLogo />,
  },
  {
    id: 'fyers',
    name: 'Fyers API (v3)',
    subtitle: 'Direct API Gateway',
    badge: 'Direct Bridge',
    logo: <FyersLogo />,
  },
  {
    id: 'shoonya',
    name: 'Finvasia Shoonya',
    subtitle: 'Zero Brokerage Noren',
    badge: 'Zero Brokerage',
    logo: <ShoonyaLogo />,
  },
];

const BROKERS: BrokerItem[] = RAW_BROKERS.filter((b) => isBrokerVisible(b.id));
const ROW_1_BROKERS = BROKERS.length > 4 ? BROKERS.slice(0, Math.ceil(BROKERS.length / 2)) : BROKERS;
const ROW_2_BROKERS = BROKERS.length > 4 ? BROKERS.slice(Math.ceil(BROKERS.length / 2)) : [];

export function BrokerIntegrationRibbon() {
  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 my-8 sm:my-12 relative z-20">
      <div className="text-center max-w-2xl mx-auto mb-8">
        <h2 className="text-2xl sm:text-4xl font-bold text-[var(--qp-text)] tracking-tight">
          Direct multi-broker execution bridges
        </h2>
        <p className="mt-2.5 text-xs sm:text-sm text-[var(--qp-text-muted)] leading-relaxed">
          Authorize orders directly on your existing Demat or brokerage account through official REST &amp; WebSocket APIs. Non-custodial user token architecture.
        </p>
      </div>

      {/* ── Mobile View: Dual-Row Marquee ── */}
      <div className="block md:hidden relative rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] p-3 overflow-hidden">
        <div className="flex items-center gap-2.5 animate-marquee-mobile whitespace-nowrap mb-2.5">
          {ROW_1_BROKERS.concat(ROW_1_BROKERS).concat(ROW_1_BROKERS).map((broker, idx) => (
            <div
              key={`mob-r1-${broker.id}-${idx}`}
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] shrink-0"
            >
              <div className="shrink-0">{broker.logo}</div>
              <div className="flex flex-col text-left font-sans">
                <span className="text-xs font-semibold text-[var(--qp-text)] tracking-tight">
                  {broker.name}
                </span>
                <span className="text-[10px] text-[var(--qp-text-muted)]">
                  {broker.badge || broker.subtitle}
                </span>
              </div>
            </div>
          ))}
        </div>

        {ROW_2_BROKERS.length > 0 && (
          <div className="flex items-center gap-2.5 animate-marquee-mobile-reverse whitespace-nowrap mt-2.5">
            {ROW_2_BROKERS.concat(ROW_2_BROKERS).concat(ROW_2_BROKERS).map((broker, idx) => (
              <div
                key={`mob-r2-${broker.id}-${idx}`}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] shrink-0"
              >
                <div className="shrink-0">{broker.logo}</div>
                <div className="flex flex-col text-left font-sans">
                  <span className="text-xs font-semibold text-[var(--qp-text)] tracking-tight">
                    {broker.name}
                  </span>
                  <span className="text-[10px] text-[var(--qp-text-muted)]">
                    {broker.badge || broker.subtitle}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Desktop View: Centered Responsive Grid ── */}
      <div className="hidden md:block rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] p-4 md:px-6">
        <div className={`grid gap-3 items-center justify-between ${BROKERS.length <= 3 ? 'grid-cols-3 max-w-3xl mx-auto' : 'grid-cols-3 md:grid-cols-4 lg:grid-cols-5'}`}>
          {BROKERS.map((broker, idx) => (
            <motion.div
              key={broker.id}
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: idx * 0.035, duration: 0.28 }}
              className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl hover:bg-[var(--qp-surface-hover)] border border-transparent hover:border-[var(--qp-border)] transition-all group cursor-default"
            >
              <div className="transform group-hover:scale-105 transition-transform duration-200 shrink-0">
                {broker.logo}
              </div>

              <div className="flex flex-col text-left font-sans min-w-0">
                <span className="text-xs font-bold text-[var(--qp-text)] tracking-tight transition-colors truncate">
                  {broker.name}
                </span>
                <span className="text-[11px] text-[var(--qp-text-muted)] font-medium truncate">
                  {broker.subtitle}
                </span>
              </div>
            </motion.div>
          ))}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[11px] text-[var(--qp-text-dim)]">
        <span>User-authorized API connections</span>
        <span>·</span>
        <span>Non-custodial account scope</span>
        <span>·</span>
        <span>Direct exchange execution workflows</span>
      </div>
    </div>
  );
}
