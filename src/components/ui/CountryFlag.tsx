import React from 'react';

interface FlagProps {
  className?: string;
  rounded?: string;
}

/**
 * High-definition SVG vector flag for the United States.
 * Renders reliably on all platforms (including Windows Chrome/Edge which lack emoji flags).
 */
export function USFlag({ className = 'w-4 h-3', rounded = 'rounded-[2px]' }: FlagProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 640 480"
      className={`inline-block shrink-0 shadow-2xs border border-white/10 ${rounded} ${className}`}
      aria-label="United States Flag"
      role="img"
    >
      <defs>
        <clipPath id="us-clip">
          <rect width="640" height="480" rx="30" />
        </clipPath>
      </defs>
      <g clipPath="url(#us-clip)">
        {/* 13 Stripes */}
        <path fill="#bd3d44" d="M0 0h640v480H0z" />
        <path stroke="#fff" strokeWidth="37" d="M0 55.5h640M0 129.5h640M0 203.5h640M0 277.5h640M0 351.5h640M0 425.5h640" />
        {/* Blue Canton */}
        <path fill="#192f5d" d="M0 0h260v259H0z" />
        {/* Stars (stylized crisp 5x4 grid) */}
        <g fill="#fff">
          {[30, 80, 130, 180, 230].map((x) =>
            [25, 75, 125, 175, 225].map((y) => (
              <circle key={`star-a-${x}-${y}`} cx={x} cy={y} r="5.5" />
            ))
          )}
          {[55, 105, 155, 205].map((x) =>
            [50, 100, 150, 200].map((y) => (
              <circle key={`star-b-${x}-${y}`} cx={x} cy={y} r="4.5" opacity="0.9" />
            ))
          )}
        </g>
      </g>
    </svg>
  );
}

/**
 * High-definition SVG vector flag for India.
 * Features Saffron, White, Green bands with navy blue Ashoka Chakra.
 */
export function IndiaFlag({ className = 'w-4 h-3', rounded = 'rounded-[2px]' }: FlagProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 640 480"
      className={`inline-block shrink-0 shadow-2xs border border-white/10 ${rounded} ${className}`}
      aria-label="India Flag"
      role="img"
    >
      <defs>
        <clipPath id="in-clip">
          <rect width="640" height="480" rx="30" />
        </clipPath>
      </defs>
      <g clipPath="url(#in-clip)">
        {/* Saffron Band */}
        <path fill="#ff9933" d="M0 0h640v160H0z" />
        {/* White Band */}
        <path fill="#ffffff" d="M0 160h640v160H0z" />
        {/* India Green Band */}
        <path fill="#138808" d="M0 320h640v160H0z" />
        {/* Navy Blue Ashoka Chakra */}
        <g transform="translate(320, 240)">
          <circle r="44" fill="none" stroke="#000080" strokeWidth="6" />
          <circle r="8" fill="#000080" />
          {Array.from({ length: 24 }).map((_, i) => (
            <line
              key={i}
              x1="0"
              y1="0"
              x2="0"
              y2="-44"
              stroke="#000080"
              strokeWidth="2.5"
              transform={`rotate(${i * 15})`}
            />
          ))}
        </g>
      </g>
    </svg>
  );
}

/**
 * Sleek SVG Commodity Barrel / Energy icon for MCX Commodities.
 */
export function CommodityFlag({ className = 'w-4 h-3', rounded = 'rounded-[2px]' }: FlagProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 640 480"
      className={`inline-block shrink-0 shadow-2xs border border-white/10 ${rounded} ${className}`}
      aria-label="Commodities"
      role="img"
    >
      <defs>
        <linearGradient id="mcx-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#d97706" />
          <stop offset="100%" stopColor="#78350f" />
        </linearGradient>
      </defs>
      <rect width="640" height="480" rx="30" fill="url(#mcx-grad)" />
      <g fill="#fef3c7" transform="translate(195, 95) scale(0.5)">
        <path d="M256 0C175.4 0 110 35.8 110 80v352c0 44.2 65.4 80 146 80s146-35.8 146-80V80c0-44.2-65.4-80-146-80zm0 48c66.2 0 116 23.4 116 32s-49.8 32-116 32-116-23.4-116-32 49.8-32 116-32zm116 128.5c-24.8 17.6-67.6 29.5-116 29.5s-91.2-11.9-116-29.5v-48.2c27.6 15.6 69.8 25.7 116 25.7s88.4-10.1 116-25.7v48.2zm0 128c-24.8 17.6-67.6 29.5-116 29.5s-91.2-11.9-116-29.5v-48.2c27.6 15.6 69.8 25.7 116 25.7s88.4-10.1 116-25.7v48.2zm0 127.5c-24.8 17.6-67.6 29.5-116 29.5s-91.2-11.9-116-29.5v-48.2c27.6 15.6 69.8 25.7 116 25.7s88.4-10.1 116-25.7v48.2z" />
      </g>
    </svg>
  );
}

/**
 * Sleek SVG Globe icon for Global Macro / Cross-Market.
 */
export function GlobalFlag({ className = 'w-4 h-3', rounded = 'rounded-[2px]' }: FlagProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 640 480"
      className={`inline-block shrink-0 shadow-2xs border border-white/10 ${rounded} ${className}`}
      aria-label="Global Markets"
      role="img"
    >
      <defs>
        <linearGradient id="globe-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0284c7" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
      </defs>
      <rect width="640" height="480" rx="30" fill="url(#globe-grad)" />
      <g fill="none" stroke="#38bdf8" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" transform="translate(140, 60) scale(0.75)">
        <circle cx="240" cy="240" r="180" />
        <line x1="60" y1="240" x2="420" y2="240" />
        <ellipse cx="240" cy="240" rx="90" ry="180" />
      </g>
    </svg>
  );
}

/**
 * Unified CountryFlag dispatcher component
 */
export function CountryFlag({
  country,
  className = 'w-4 h-3',
  rounded = 'rounded-[2px]',
}: {
  country?: 'US' | 'IN' | 'MCX' | 'GLOBAL' | string;
  className?: string;
  rounded?: string;
}) {
  const code = (country || 'US').toUpperCase().trim();
  if (code === 'IN' || code === 'INDIA') {
    return <IndiaFlag className={className} rounded={rounded} />;
  }
  if (code === 'MCX' || code === 'COMMODITY') {
    return <CommodityFlag className={className} rounded={rounded} />;
  }
  if (code === 'GLOBAL' || code === 'MACRO') {
    return <GlobalFlag className={className} rounded={rounded} />;
  }
  return <USFlag className={className} rounded={rounded} />;
}
