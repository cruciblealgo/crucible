export type ActiveMarketRegime = 'US' | 'INDIA';

export interface MarketSessionBadgeInfo {
  label: string;
  shortLabel: string;
  isOpen: boolean;
  tone: 'emerald' | 'neutral';
  detail: string;
}

export interface MarketUniverseMeta {
  countryCode: 'IN' | 'US';
  currencyCode: 'INR' | 'USD';
  currencySymbol: '₹' | '$';
  exchangeLabel: string;
  universeLabel: string;
  regionLabel: string;
  defaultSymbol: string;
  apiMarketRegime: 'IN_EQUITIES' | 'US_MARKETS';
}

export function getDefaultPaperBalance(marketRegime: ActiveMarketRegime): number {
  return marketRegime === 'INDIA' ? 1000000 : 100000;
}

export function getPaperBalancePresets(marketRegime: ActiveMarketRegime): readonly number[] {
  return marketRegime === 'INDIA'
    ? [100000, 500000, 1000000, 2500000]
    : [10000, 50000, 100000, 250000];
}

export function formatPaperPresetShort(amount: number, marketRegime: ActiveMarketRegime): string {
  if (marketRegime === 'INDIA') {
    if (amount >= 10000000) return `₹${(amount / 10000000).toFixed(amount % 10000000 === 0 ? 0 : 1)}Cr`;
    if (amount >= 100000) return `₹${(amount / 100000).toFixed(amount % 100000 === 0 ? 0 : 1)}L`;
    return `₹${Math.round(amount / 1000)}K`;
  }
  if (amount >= 1000000) return `$${(amount / 1000000).toFixed(amount % 1000000 === 0 ? 0 : 1)}M`;
  return `$${Math.round(amount / 1000)}k`;
}

export function formatMarketMoney(
  value: number | null | undefined,
  marketRegime: ActiveMarketRegime,
  options?: { decimals?: number; signed?: boolean; compact?: boolean }
): string {
  const decimals = options?.decimals ?? 2;
  const signed = options?.signed ?? false;
  const compact = options?.compact ?? false;
  const safeVal = value === null || value === undefined || !Number.isFinite(value) ? 0 : value;
  const sym = marketRegime === 'INDIA' ? '₹' : '$';
  const locale = marketRegime === 'INDIA' ? 'en-IN' : 'en-US';
  const abs = Math.abs(safeVal);

  let formatted: string;
  if (compact) {
    if (marketRegime === 'INDIA') {
      if (abs >= 10000000) formatted = `${(abs / 10000000).toFixed(2)}Cr`;
      else if (abs >= 100000) formatted = `${(abs / 100000).toFixed(1)}L`;
      else if (abs >= 1000) formatted = `${(abs / 1000).toFixed(0)}K`;
      else formatted = abs.toFixed(0);
    } else {
      if (abs >= 1000000) formatted = `${(abs / 1000000).toFixed(2)}M`;
      else if (abs >= 1000) formatted = `${(abs / 1000).toFixed(0)}K`;
      else formatted = abs.toFixed(0);
    }
  } else {
    formatted = abs.toLocaleString(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }

  if (!signed) {
    return safeVal < 0 ? `-${sym}${formatted}` : `${sym}${formatted}`;
  }
  return `${safeVal >= 0 ? '+' : '-'}${sym}${formatted}`;
}

export function getMarketUniverseMeta(marketRegime: ActiveMarketRegime): MarketUniverseMeta {
  if (marketRegime === 'INDIA') {
    return {
      countryCode: 'IN',
      currencyCode: 'INR',
      currencySymbol: '₹',
      exchangeLabel: 'NSE · BSE',
      universeLabel: 'INR Cash Equities & ETFs',
      regionLabel: 'India (NSE / BSE)',
      defaultSymbol: 'NIFTYBEES',
      apiMarketRegime: 'IN_EQUITIES',
    };
  }
  return {
    countryCode: 'US',
    currencyCode: 'USD',
    currencySymbol: '$',
    exchangeLabel: 'NYSE · NASDAQ',
    universeLabel: 'USD Cash Equities & ETFs',
    regionLabel: 'United States (NYSE / NASDAQ)',
    defaultSymbol: 'SPY',
    apiMarketRegime: 'US_MARKETS',
  };
}

export function getMarketSessionStatus(marketRegime: ActiveMarketRegime): MarketSessionBadgeInfo {
  try {
    if (marketRegime === 'INDIA') {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(new Date());

      const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
      const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
      const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
      const mins = hour * 60 + minute;
      const isWeekday = weekday !== 'Sat' && weekday !== 'Sun';

      if (isWeekday && mins >= 555 && mins < 930) {
        return {
          label: 'NSE Open',
          shortLabel: 'NSE · OPEN',
          isOpen: true,
          tone: 'emerald',
          detail: 'NSE / BSE regular equity session (IST)',
        };
      }
      if (isWeekday && mins >= 540 && mins < 555) {
        return {
          label: 'NSE Pre-Open · Sim Ready',
          shortLabel: 'NSE · PRE',
          isOpen: false,
          tone: 'neutral',
          detail: 'NSE pre-open session (IST) · Paper simulation ready',
        };
      }
      return {
        label: isWeekday ? 'NSE Closed · Sim Ready' : 'Weekend · Sim Ready',
        shortLabel: 'NSE · SIM',
        isOpen: false,
        tone: 'neutral',
        detail: 'Indian equities closed · Paper simulation sandbox active',
      };
    }

    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());

    const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const mins = (hour % 24) * 60 + minute;
    const isWeekday = weekday !== 'Sat' && weekday !== 'Sun';
    const isSunday = weekday === 'Sun';
    const isFriday = weekday === 'Fri';

    if (isWeekday && mins >= 570 && mins < 960) {
      return {
        label: 'US Core Session Open (23/5)',
        shortLabel: 'US · CORE',
        isOpen: true,
        tone: 'emerald',
        detail: 'NYSE / NASDAQ Core RTH (09:30–16:00 ET) · 23/5 schedule',
      };
    }
    if (isWeekday && mins >= 240 && mins < 570) {
      return {
        label: 'US Pre-Market (23/5)',
        shortLabel: 'US · PRE',
        isOpen: true,
        tone: 'neutral',
        detail: 'US Pre-Market (04:00–09:30 ET) · Limit orders only',
      };
    }
    if (isWeekday && mins >= 960 && mins < 1200) {
      return {
        label: 'US Post-Market (23/5)',
        shortLabel: 'US · POST',
        isOpen: true,
        tone: 'neutral',
        detail: 'US After-Hours (16:00–20:00 ET) · Limit orders only',
      };
    }
    if (isWeekday && !isFriday && mins >= 1200 && mins < 1260) {
      return {
        label: 'US Daily Pause (20:00–21:00 ET)',
        shortLabel: 'US · PAUSE',
        isOpen: false,
        tone: 'neutral',
        detail: 'Daily 1-hour clearing & maintenance pause (20:00–21:00 ET)',
      };
    }
    if ((isSunday && mins >= 1260) || (isWeekday && (mins < 240 || (!isFriday && mins >= 1260)))) {
      return {
        label: 'US Overnight Session (23/5)',
        shortLabel: 'US · 23/5',
        isOpen: true,
        tone: 'neutral',
        detail: 'US Overnight 23/5 (21:00–04:00 ET) · Limit orders with collars',
      };
    }
    return {
      label: 'US Weekend · Paper Ready',
      shortLabel: 'US · WKND',
      isOpen: false,
      tone: 'neutral',
      detail: 'Closed Fri 20:00 ET – Sun 21:00 ET · Live-quote paper engine ready',
    };
  } catch {
    return {
      label: marketRegime === 'INDIA' ? 'NSE · Paper Ready' : 'US · 23/5 Paper Ready',
      shortLabel: marketRegime === 'INDIA' ? 'NSE · PPR' : 'US · 23/5',
      isOpen: false,
      tone: 'neutral',
      detail: 'Live-quote paper engine ready',
    };
  }
}
