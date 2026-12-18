const FNO_SYMBOLS = new Set([
  'BANKNIFTY',
  'FINNIFTY',
  'MIDCPNIFTY',
  'NIFTYNXT50',
  'CRUDEOIL',
  'GOLD',
  'SILVER',
  'NATURALGAS',
  'COPPER',
  'ZINC',
]);

const FNO_ASSET_CLASSES = new Set([
  'OPTIONS',
  'INDEX_OPTIONS',
  'EQUITY_OPTIONS',
  'FUTURES',
  'DERIVATIVES',
  'FNO',
  'MCX',
  'COMMODITIES',
  'FOREX',
  'CURRENCY',
]);

const FNO_TEXT_RE =
  /\b(straddle|strangle|iron\s*condor|iron\s*fly|iron\s*butterfly|bull\s*call|bear\s*put|short\s*put|short\s*call|ratio\s*spread|calendar\s*spread|banknifty|finnifty|midcpnifty|call\s*option|put\s*option|09:20\s*atm|atm\s*short|options?\s*selling|futures?)\b/i;

export interface LegacySessionCandidate {
  id?: string | null;
  title?: string | null;
  symbol?: string | null;
  summary?: string | null;
  strategyConfig?: Record<string, any> | null;
  strategy_payload?: Record<string, any> | null;
  strategy_name?: string | null;
  messages?: any[] | null;
  selectedSymbol?: string | null;
}

/**
 * Returns true for legacy F&O / derivatives / seed chats that are no longer
 * supported on the Cash Equities & ETFs platform.
 */
export function isLegacyFnoOrBrokenSession(item: LegacySessionCandidate | null | undefined): boolean {
  if (!item || typeof item !== 'object') return true;
  if (typeof item.id === 'string' && item.id.startsWith('seed-')) return true;

  const strategy = item.strategyConfig || item.strategy_payload || {};
  const title = String(
    item.title || item.strategy_name || strategy.strategyName || strategy.strategy_name || strategy.meta?.name || ''
  );
  const summary = String(item.summary || strategy.description || '');
  const symbol = String(
    item.symbol || item.selectedSymbol || strategy.symbol || strategy.asset || strategy.market?.symbol || ''
  )
    .trim()
    .toUpperCase()
    .replace(/^NSE:|^BSE:|^NFO:|^MCX:/, '');

  if (FNO_SYMBOLS.has(symbol)) return true;

  const assetClass = String(
    strategy.asset_class ||
      strategy.canonical_ir?.asset_class ||
      strategy.canonicalIR?.asset_class ||
      strategy.market?.asset_class ||
      ''
  )
    .trim()
    .toUpperCase();
  if (FNO_ASSET_CLASSES.has(assetClass)) return true;

  const archetype = String(strategy.meta?.archetype || strategy.archetype || '').toUpperCase();
  if (
    archetype.includes('STRADDLE') ||
    archetype.includes('STRANGLE') ||
    archetype.includes('CONDOR') ||
    archetype.includes('BUTTERFLY') ||
    archetype.includes('OPTION') ||
    archetype.includes('FUTURES')
  ) {
    return true;
  }

  const legs = Array.isArray(strategy.execution_legs)
    ? strategy.execution_legs
    : Array.isArray(strategy.legs)
      ? strategy.legs
      : [];
  if (
    legs.some((leg: any) => {
      const t = String(leg?.instrument_type || leg?.option_type || leg?.optionType || leg?.type || '').toUpperCase();
      return t === 'CE' || t === 'PE' || t === 'FUT' || t === 'OPTION' || t === 'FUTURE';
    })
  ) {
    return true;
  }

  if (FNO_TEXT_RE.test(title) || FNO_TEXT_RE.test(summary)) return true;

  if (Array.isArray(item.messages) && item.messages.length > 0) {
    const firstUser = item.messages.find((m: any) => m?.role === 'user')?.content;
    if (typeof firstUser === 'string' && FNO_TEXT_RE.test(firstUser)) return true;
  }

  return false;
}
