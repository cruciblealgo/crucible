/**
 * Strategy Type Helper Utilities
 * Distinguishes between Options strategies vs Cash Equity / Futures strategies
 */

export function isStrategyOptionsType(strat: any): boolean {
  if (!strat) return false;
  const assetClass = String(strat.market?.asset_class || '').toUpperCase();
  if (assetClass.includes('OPTION')) return true;

  const archetype = String(strat.meta?.archetype || strat.archetype || '').toUpperCase();
  if (
    archetype.includes('OPTION') ||
    archetype.includes('STRADDLE') ||
    archetype.includes('STRANGLE') ||
    archetype.includes('CONDOR') ||
    archetype.includes('SPREAD') ||
    archetype.includes('BUTTERFLY')
  ) {
    return true;
  }

  const name = String(strat.meta?.name || strat.strategyName || strat.name || '').toLowerCase();
  if (/straddle|strangle|iron condor|iron fly|butterfly|credit spread|debit spread|bull call|bear call|bull put|bear put|calendar spread/i.test(name)) {
    return true;
  }

  const legs = Array.isArray(strat.execution_legs) ? strat.execution_legs : (Array.isArray(strat.legs) ? strat.legs : []);
  if (legs.some((l: any) => /ce|pe|call|put/i.test(String(l.instrument_type || l.type || '')))) {
    return true;
  }

  return false;
}

