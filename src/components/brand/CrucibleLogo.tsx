'use client';

import React, { useId } from 'react';
import Link from 'next/link';
import {
  CRUCIBLE_ICON_VIEWBOX,
  CRUCIBLE_ICON_VESSEL_PATH,
  CRUCIBLE_ICON_GOLD_PATH,
  CRUCIBLE_WORDMARK_VIEWBOX,
  CRUCIBLE_WORDMARK_PATH,
} from './crucible-vector-paths';

export interface CrucibleLogoProps {
  variant?: 'full' | 'icon' | 'wordmark';
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  href?: string;
  showBadge?: string;
  badgeColor?: 'orange' | 'amber' | 'emerald' | 'violet' | 'zinc';
  tone?: 'auto' | 'var' | 'light' | 'dark';
}

const TONE_CLASSES: Record<NonNullable<CrucibleLogoProps['tone']>, string> = {
  auto: 'text-slate-900 dark:text-white',
  var: 'text-[var(--qp-text)]',
  light: 'text-[#0B0B0F]',
  dark: 'text-[#F4F4F5]',
};

/**
 * Official Crucible Vessel Icon (Pure Razor-Sharp Vector)
 * Outline vessel with faceted golden diamond alpha core & ascending pixel sparks.
 */
export function CrucibleIcon({
  className = 'w-8 h-8',
  size,
  tone = 'auto',
}: {
  className?: string;
  size?: number | string;
  tone?: 'auto' | 'var' | 'light' | 'dark';
}) {
  const rawId = useId();
  const gradId = `crucibleGoldGrad_${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;

  return (
    <svg
      viewBox={CRUCIBLE_ICON_VIEWBOX}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 select-none ${TONE_CLASSES[tone]} transition-colors duration-300 ${className}`}
      style={size ? { width: size, height: size } : undefined}
    >
      <defs>
        <linearGradient id={gradId} x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#FFD54F" />
          <stop offset="45%" stopColor="#FFA000" />
          <stop offset="100%" stopColor="#FF6D00" />
        </linearGradient>
      </defs>

      {/* 1. Vessel Outline Body */}
      <path
        d={CRUCIBLE_ICON_VESSEL_PATH}
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
      />

      {/* 2. Faceted Diamond Core & Ascending Pixel Sparks */}
      <path
        d={CRUCIBLE_ICON_GOLD_PATH}
        fill={`url(#${gradId})`}
        fillRule="evenodd"
        clipRule="evenodd"
      />
    </svg>
  );
}

/**
 * Official Crucible Wordmark (Pure Razor-Sharp Vector Typography)
 * Exact typographic letterforms from master design.
 */
export function CrucibleWordmark({
  className = 'h-5',
  tone = 'auto',
}: {
  className?: string;
  tone?: 'auto' | 'var' | 'light' | 'dark';
}) {
  return (
    <svg
      viewBox={CRUCIBLE_WORDMARK_VIEWBOX}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 select-none ${TONE_CLASSES[tone]} transition-colors duration-300 ${className}`}
    >
      <path
        d={CRUCIBLE_WORDMARK_PATH}
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
      />
    </svg>
  );
}

/**
 * Official Crucible Brand Logo (Pure Scalable Vector Mark + Vector Wordmark)
 */
export function CrucibleLogo({
  variant = 'full',
  size = 'md',
  className = '',
  href,
  showBadge,
  badgeColor = 'orange',
  tone = 'auto',
}: CrucibleLogoProps) {
  const sizeMap = {
    xs: { icon: 'w-5 h-5', wordmark: 'h-3.5', badge: 'text-[8.5px] px-1.5 py-0.5' },
    sm: { icon: 'w-6 h-6', wordmark: 'h-4', badge: 'text-[9px] px-1.5 py-0.5' },
    md: { icon: 'w-8 h-8', wordmark: 'h-4.5', badge: 'text-[10px] px-2 py-0.5' },
    lg: { icon: 'w-10 h-10', wordmark: 'h-6', badge: 'text-xs px-2.5 py-0.5' },
    xl: { icon: 'w-12 h-12', wordmark: 'h-7', badge: 'text-xs px-3 py-1' },
  };

  const badgeColors = {
    orange: 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/30',
    amber: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30',
    emerald: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
    violet: 'bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/30',
    zinc: 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/30',
  };

  const { icon: iconSize, wordmark: wordmarkSize, badge: badgeSize } = sizeMap[size] || sizeMap.md;

  const content = (
    <div className={`inline-flex items-center gap-2 group cursor-pointer select-none ${className}`}>
      {variant !== 'wordmark' && <CrucibleIcon className={iconSize} tone={tone} />}

      {variant !== 'icon' && <CrucibleWordmark className={wordmarkSize} tone={tone} />}

      {showBadge && (
        <span
          className={`ml-0.5 rounded-full font-sans font-bold tracking-wider uppercase border inline-flex items-center gap-1 leading-none select-none shrink-0 ${
            badgeColors[badgeColor] || badgeColors.zinc
          } ${badgeSize}`}
        >
          {showBadge}
        </span>
      )}
    </div>
  );

  if (href) {
    return (
      <Link href={href} aria-label="Crucible - Institutional Algorithmic Trading Platform">
        {content}
      </Link>
    );
  }

  return content;
}

export default CrucibleLogo;
