'use client';

import React from 'react';
import NumberFlow, { type Format } from '@number-flow/react';
import { cn } from '@/lib/utils';

export interface AnimatedNumberProps {
  value: number;
  format?: Format;
  prefix?: string;
  suffix?: string;
  locales?: string;
  className?: string;
}

/**
 * Crucible numeric readout backed by NumberFlow.
 * Respects prefers-reduced-motion automatically and enforces tabular lining numerals.
 */
export function AnimatedNumber({
  value,
  format,
  prefix,
  suffix,
  locales = 'en-IN',
  className,
}: AnimatedNumberProps) {
  return (
    <NumberFlow
      value={value}
      format={format}
      prefix={prefix}
      suffix={suffix}
      locales={locales}
      respectMotionPreference
      className={cn('tabular-nums inline-flex items-baseline', className)}
    />
  );
}
