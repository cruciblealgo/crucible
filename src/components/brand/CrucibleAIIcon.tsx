'use client';

import React from 'react';

export interface CrucibleAIIconProps extends React.SVGProps<SVGSVGElement> {
  className?: string;
  size?: number | string;
}

/**
 * Official "Ask Crucible AI" / Copilot Brand Mark
 * A proprietary institutional quant intelligence mark:
 * - Geometric quantum lattice diamond with central multi-dimensional neural core
 * - Dual-energy synthetic algorithmic nodes (Cyan #A1A1AA & Electric Indigo #6366F1)
 * - Distinct from generic robot heads and different from standard platform support
 */
export function CrucibleAIIcon({
  className = 'w-4 h-4',
  size,
  style,
  ...props
}: CrucibleAIIconProps) {
  const sizeStyle = size ? { width: size, height: size } : {};

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 select-none ${className}`}
      style={{ ...sizeStyle, ...style }}
      aria-label="Crucible AI Copilot"
      {...props}
    >
      <defs>
        {/* Core AI Intelligence Radial Aura */}
        <radialGradient id="crucibleAiCoreGrad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#A1A1AA" stopOpacity="0.9" />
          <stop offset="60%" stopColor="#71717A" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#0F172A" stopOpacity="0" />
        </radialGradient>

        {/* Dynamic Faceted Neural Spark Gradient */}
        <linearGradient id="crucibleAiLatticeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#D4D4D8" />
          <stop offset="50%" stopColor="#A1A1AA" />
          <stop offset="100%" stopColor="#6366F1" />
        </linearGradient>

        {/* Precision Edge Highlight */}
        <linearGradient id="crucibleAiEdgeGrad" x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#67E8F9" />
          <stop offset="100%" stopColor="#71717A" />
        </linearGradient>
      </defs>

      {/* 1. Underlying Soft Quantum Aura Glow */}
      <circle cx="12" cy="12" r="9" fill="url(#crucibleAiCoreGrad)" />

      {/* 2. Outer Geometric Quant Crucible Shield */}
      <path
        d="M12 2.5L20 7.2V16.8L12 21.5L4 16.8V7.2L12 2.5Z"
        stroke="url(#crucibleAiLatticeGrad)"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="opacity-90"
      />

      {/* 3. Internal Inverted Facets & Neural Synapse Struts */}
      <path
        d="M12 2.5V8.5M12 21.5V15.5M4 7.2L9.2 10.2M20 7.2L14.8 10.2M4 16.8L9.2 13.8M20 16.8L14.8 13.8"
        stroke="url(#crucibleAiEdgeGrad)"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="opacity-60"
      />

      {/* 4. Central Radiant Algorithmic Diamond Spark */}
      <path
        d="M12 7L13.8 10.2L17 12L13.8 13.8L12 17L10.2 13.8L7 12L10.2 10.2L12 7Z"
        fill="url(#crucibleAiLatticeGrad)"
      />

      {/* 5. Center High-Precision Core Pixel */}
      <circle cx="12" cy="12" r="1.5" fill="#FFFFFF" />
    </svg>
  );
}

export default CrucibleAIIcon;
