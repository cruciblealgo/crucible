'use client';

import React from 'react';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { Info } from 'lucide-react';

interface InfoTooltipProps {
  term: string;
  explanation: string;
  children?: React.ReactNode;
}

export function InfoTooltip({ term, explanation, children }: InfoTooltipProps) {
  return (
    <Tooltip delayDuration={200}>
      <TooltipTrigger asChild>
        <span className="inline-flex items-center gap-1 cursor-help group">
          {children || (
            <span className="text-qp-text font-medium">{term}</span>
          )}
          <Info className="w-3.5 h-3.5 text-qp-text-dim group-hover:text-[var(--qp-text)] transition-colors" />
        </span>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        className="max-w-xs bg-qp-card border border-qp-border text-qp-text text-xs leading-relaxed px-3 py-2 rounded-lg shadow-lg"
      >
        <p className="font-semibold text-[var(--qp-text)] mb-1 text-[11px] uppercase tracking-wide">{term}</p>
        <p className="text-qp-text-muted">{explanation}</p>
      </TooltipContent>
    </Tooltip>
  );
}
