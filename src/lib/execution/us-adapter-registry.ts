import { usLeanControlledCandidate } from '@/lib/market-data/us-instruments';

export interface UsAdapterRegistration {
  symbol: string;
  implementation: 'CONTROLLED_EMA_SINGLE_ASSET';
  adapterVersion: 'us-equity-ema-1.0.0';
  contractVersion: '1.2.0';
  semantics: 'DAILY_LONG_WHOLE_SHARE_EMA_9_21';
}

export const US_GENERAL_EMA_ADAPTER_VERSION = 'us-equity-ema-1.0.0' as const;
// This registry describes a shared implementation, not per-symbol certification.
// Each symbol must pass provider registry, immutable snapshot, and worker bundle checks.
export function usAdapterRegistration(symbol: unknown): UsAdapterRegistration | null {
  const normalized = String(symbol || '').trim().toUpperCase();
  if (!usLeanControlledCandidate(normalized)) return null;
  return {
    symbol: normalized, implementation: 'CONTROLLED_EMA_SINGLE_ASSET',
    adapterVersion: US_GENERAL_EMA_ADAPTER_VERSION, contractVersion: '1.2.0',
    semantics: 'DAILY_LONG_WHOLE_SHARE_EMA_9_21',
  };
}

export function assertUsAdapterRegistration(symbol: unknown): UsAdapterRegistration {
  const adapter = usAdapterRegistration(symbol);
  if (!adapter) throw new Error('US_ADAPTER_NOT_REGISTERED: no reviewed worker adapter is registered for this research candidate.');
  return adapter;
}
