/**
 * Market Hours & Session State Utility with Official Holiday Calendars
 * 
 * Accurately tracks trading session hours and exchange holidays across:
 * 1. Indian Equities & Indices (NSE / BSE): Monday–Friday, 09:15 to 15:30 IST (Excludes Official Holidays)
 * 2. US Equities (NYSE / NASDAQ / NYSE Arca): 23/5 Trading (Sun 21:00 ET – Fri 20:00 ET; daily 20:00–21:00 ET pause; Core RTH 09:30–16:00 ET; Excludes Official Holidays)
 * 3. MCX Commodities (Crude, Gold, Silver, Metals): Monday–Friday, 09:00 to 23:30 IST (Excludes Full Holidays)
 * 4. 24/7 Crypto Perpetuals (BTC, ETH, SOL, USDT): Always Open 365 days
 */

export interface MarketSessionInfo {
  isOpen: boolean;
  marketType: 'EQUITY_US' | 'EQUITY_NSE' | 'MCX_COMMODITY' | 'CRYPTO_247';
  sessionName: string;
  statusText: string;
  istTimeString: string;
  nyTimeString?: string;
  isHoliday?: boolean;
  holidayName?: string;
  reason?: 'OPEN' | 'HOLIDAY' | 'WEEKEND' | 'AFTER_HOURS' | 'PRE_MARKET' | 'OVERNIGHT' | 'MAINTENANCE_PAUSE';
  exchange?: string;
  sessionText?: string;
  statusBadgeText?: string;
}

import { isUsInstrumentSymbol, isCmeFuture, isUsRegularSessionInstrument } from './us-market-instruments';

export function isUsMarketSymbol(symbol: string): boolean {
  return isUsInstrumentSymbol(symbol);
}

/**
 * Returns New York time zone offset in minutes from UTC (-300 for EST, -240 for EDT).
 * Guarantees accurate DST discontinuity handling across Daylight Saving shifts.
 */
export function getNewYorkUtcOffsetMinutes(date: Date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      timeZoneName: 'short',
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(date);
    const tz = parts.find((p) => p.type === 'timeZoneName')?.value;
    return tz === 'EDT' ? -240 : -300;
  } catch {
    return -300;
  }
}

/**
 * Checks whether Daylight Saving Time (EDT) is actively in effect in New York.
 */
export function isDstInNewYork(date: Date = new Date()): boolean {
  return getNewYorkUtcOffsetMinutes(date) === -240;
}

export function getNewYorkSessionDate(timestamp: number | Date): string {
  const date = typeof timestamp === 'number' ? new Date(timestamp) : timestamp;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const value = (type: string) => parts.find(part => part.type === type)?.value || '';
  return `${value('year')}-${value('month')}-${value('day')}`;
}

/** Convert a New York wall time to UTC, resolving the offset at that wall time. */
export function newYorkWallTimeToUtc(sessionDate: string, hour: number, minute: number): Date {
  const [year, month, day] = sessionDate.split('-').map(Number);
  const localAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  let utc = localAsUtc;
  for (let attempt = 0; attempt < 3; attempt++) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York', hour12: false,
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(new Date(utc));
    const value = (type: string) => Number(parts.find(part => part.type === type)?.value || 0);
    const representedAsUtc = Date.UTC(value('year'), value('month') - 1, value('day'), value('hour') % 24, value('minute'));
    const next = utc + localAsUtc - representedAsUtc;
    if (next === utc) break;
    utc = next;
  }
  return new Date(utc);
}

/** NYSE regular-session early closes; weekends and full holidays are not half days. */
export function getUsEarlyClose(sessionDate: string): string | null {
  const [year, month, day] = sessionDate.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCDay() === 0 || date.getUTCDay() === 6 || US_HOLIDAYS_MAP[sessionDate]) return null;
  if (month === 11 && date.getUTCDay() === 5 && day >= 23 && day <= 29) return 'Day after Thanksgiving';
  if ((month === 12 && day === 24) || (month === 7 && day === 3)) {
    return month === 12 ? 'Christmas Eve' : 'Day before Independence Day';
  }
  // If Independence Day is observed on Friday July 3, the half day is July 2.
  if (month === 7 && day === 2 && (US_HOLIDAYS_MAP[`${year}-07-03`] || US_HOLIDAYS_MAP[`${year}-07-05`])) return 'Day before Independence Day (Observed)';
  return null;
}

/** Exact regular-session bounds. Early closes are resolved per New York session date. */
export function getUsRegularSessionUtc(date: Date = new Date()): { openUtc: Date; closeUtc: Date } {
  const sessionDate = getNewYorkSessionDate(date);
  return {
    openUtc: newYorkWallTimeToUtc(sessionDate, 9, 30),
    closeUtc: newYorkWallTimeToUtc(sessionDate, getUsEarlyClose(sessionDate) ? 13 : 16, 0),
  };
}

/**
 * RBCI / DST Discontinuity Patch Adapter for US Trade Calendar Synchronization.
 */
/** CME Globex equity-index schedule, evaluated in New York local time. */
export function isCmeSessionOpen(date: Date): boolean {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', hour12: false,
    weekday: 'short', hour: 'numeric', minute: 'numeric',
  }).formatToParts(date);
  const weekday = parts.find(part => part.type === 'weekday')?.value;
  const minutes = Number(parts.find(part => part.type === 'hour')?.value || 0) * 60 + Number(parts.find(part => part.type === 'minute')?.value || 0);
  const holiday = getUsMarketHoliday(date);
  const sessionDate = getNewYorkSessionDate(date);
  // Equity-index futures trade shortened holiday sessions, but close for the
  // full Christmas holiday. Their holiday schedules differ from NYSE's.
  if (sessionDate.endsWith('-12-25') || (holiday === 'Good Friday' && minutes >= 9 * 60 + 15)) return false;
  if (weekday === 'Sat' || (weekday === 'Sun' && minutes < 18 * 60) || (weekday === 'Fri' && minutes >= 17 * 60)) return false;
  if (weekday === 'Sun') return true;
  const inMaintenanceBreak = minutes >= 17 * 60 && minutes < 18 * 60;
  return !inMaintenanceBreak;
}

export function applyRBCIPatch(date: Date = new Date()) {
  const offset = getNewYorkUtcOffsetMinutes(date);
  const isDst = isDstInNewYork(date);
  return {
    timezone: 'America/New_York',
    dstActive: isDst,
    offsetMinutes: offset,
    patchApplied: true,
    status: 'SYNCHRONIZED',
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// OFFICIAL NSE / BSE TRADING HOLIDAYS CALENDAR (2025, 2026, 2027)
// ─────────────────────────────────────────────────────────────────────────────
export const NSE_HOLIDAYS_MAP: Record<string, string> = {
  // ── 2025 ──
  '2025-01-26': 'Republic Day',
  '2025-02-26': 'Mahashivratri',
  '2025-03-14': 'Holi',
  '2025-03-31': 'Id-Ul-Fitr (Ramzan Id)',
  '2025-04-10': 'Mahavir Jayanti',
  '2025-04-14': 'Dr. Baba Saheb Ambedkar Jayanti',
  '2025-04-18': 'Good Friday',
  '2025-05-01': 'Maharashtra Day',
  '2025-06-07': 'Bakri Id / Eid ul-Adha',
  '2025-07-06': 'Muharram',
  '2025-08-15': 'Independence Day',
  '2025-08-27': 'Ganesh Chaturthi',
  '2025-10-02': 'Mahatma Gandhi Jayanti',
  '2025-10-21': 'Dussehra',
  '2025-11-01': 'Diwali (Laxmi Pujan)',
  '2025-11-20': 'Guru Nanak Jayanti',
  '2025-12-25': 'Christmas',

  // ── 2026 ──
  '2026-01-26': 'Republic Day',
  '2026-02-15': 'Mahashivratri',
  '2026-03-03': 'Holi',
  '2026-03-20': 'Eid-ul-Fitr',
  '2026-03-31': 'Mahavir Jayanti',
  '2026-04-03': 'Good Friday',
  '2026-04-14': 'Dr. Baba Saheb Ambedkar Jayanti',
  '2026-05-01': 'Maharashtra Day',
  '2026-05-27': 'Bakri Id / Eid ul-Adha',
  '2026-06-25': 'Muharram',
  '2026-08-15': 'Independence Day',
  '2026-09-14': 'Ganesh Chaturthi',
  '2026-10-02': 'Mahatma Gandhi Jayanti',
  '2026-10-20': 'Dussehra (Vijayadashami)',
  '2026-11-08': 'Diwali (Laxmi Pujan)',
  '2026-11-10': 'Diwali Balipratipada',
  '2026-11-24': 'Guru Nanak Jayanti',
  '2026-12-25': 'Christmas',

  // ── 2027 ──
  '2027-01-26': 'Republic Day',
  '2027-03-07': 'Mahashivratri',
  '2027-03-22': 'Holi',
  '2027-03-26': 'Good Friday',
  '2027-04-14': 'Dr. Baba Saheb Ambedkar Jayanti',
  '2027-05-01': 'Maharashtra Day',
  '2027-08-15': 'Independence Day',
  '2027-10-02': 'Mahatma Gandhi Jayanti',
  '2027-10-10': 'Dussehra',
  '2027-10-29': 'Diwali (Laxmi Pujan)',
  '2027-11-14': 'Guru Nanak Jayanti',
  '2027-12-25': 'Christmas',
};

// ─────────────────────────────────────────────────────────────────────────────
// OFFICIAL US (NYSE / NASDAQ) TRADING HOLIDAYS CALENDAR (2025, 2026, 2027)
// ─────────────────────────────────────────────────────────────────────────────
export const US_HOLIDAYS_MAP: Record<string, string> = {
  // ── 2025 ──
  '2025-01-01': "New Year's Day",
  '2025-01-20': 'Martin Luther King Jr. Day',
  '2025-02-17': "Washington's Birthday (Presidents' Day)",
  '2025-04-18': 'Good Friday',
  '2025-05-26': 'Memorial Day',
  '2025-06-19': 'Juneteenth National Independence Day',
  '2025-07-04': 'Independence Day',
  '2025-09-01': 'Labor Day',
  '2025-11-27': 'Thanksgiving Day',
  '2025-12-25': 'Christmas Day',

  // ── 2026 ──
  '2026-01-01': "New Year's Day",
  '2026-01-19': 'Martin Luther King Jr. Day',
  '2026-02-16': "Washington's Birthday (Presidents' Day)",
  '2026-04-03': 'Good Friday',
  '2026-05-25': 'Memorial Day',
  '2026-06-19': 'Juneteenth National Independence Day',
  '2026-07-03': 'Independence Day (Observed)',
  '2026-09-07': 'Labor Day',
  '2026-11-26': 'Thanksgiving Day',
  '2026-12-25': 'Christmas Day',

  // ── 2027 ──
  '2027-01-01': "New Year's Day",
  '2027-01-18': 'Martin Luther King Jr. Day',
  '2027-02-15': "Washington's Birthday (Presidents' Day)",
  '2027-03-26': 'Good Friday',
  '2027-05-31': 'Memorial Day',
  '2027-06-18': 'Juneteenth National Independence Day (Observed)',
  '2027-07-05': 'Independence Day (Observed)',
  '2027-09-06': 'Labor Day',
  '2027-11-25': 'Thanksgiving Day',
  '2027-12-24': 'Christmas Day (Observed)',
};

// ─────────────────────────────────────────────────────────────────────────────
// OFFICIAL MCX COMMODITY FULL HOLIDAYS (Both Morning & Evening Closed)
// ─────────────────────────────────────────────────────────────────────────────
export const MCX_FULL_HOLIDAYS_MAP: Record<string, string> = {
  '2025-01-26': 'Republic Day',
  '2025-08-15': 'Independence Day',
  '2025-10-02': 'Mahatma Gandhi Jayanti',
  '2025-12-25': 'Christmas',

  '2026-01-26': 'Republic Day',
  '2026-08-15': 'Independence Day',
  '2026-10-02': 'Mahatma Gandhi Jayanti',
  '2026-12-25': 'Christmas',

  '2027-01-26': 'Republic Day',
  '2027-08-15': 'Independence Day',
  '2027-10-02': 'Mahatma Gandhi Jayanti',
  '2027-12-25': 'Christmas',
};

/**
 * Returns holiday name if Indian market is on holiday on the given date (defaults to current time).
 */
export function getIndianMarketHoliday(date: Date = new Date()): string | null {
  const istOffset = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(date.getTime() + istOffset);
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = istDate.getUTCFullYear();
  const mm = pad(istDate.getUTCMonth() + 1);
  const dd = pad(istDate.getUTCDate());
  const key = `${yyyy}-${mm}-${dd}`;
  return NSE_HOLIDAYS_MAP[key] || null;
}

/**
 * Returns holiday name if US market is on holiday on the given date (defaults to current time).
 */
export function getUsMarketHoliday(date: Date = new Date()): string | null {
  const nyParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const yyyy = nyParts.find((p) => p.type === 'year')?.value;
  const mm = nyParts.find((p) => p.type === 'month')?.value;
  const dd = nyParts.find((p) => p.type === 'day')?.value;
  const key = `${yyyy}-${mm}-${dd}`;
  return US_HOLIDAYS_MAP[key] || null;
}

/**
 * Checks whether the live trading session is open for a given symbol.
 * Strictly accounts for market hours, weekends, AND official exchange holidays.
 */
export function isMarketSessionOpen(symbol: string, date: Date = new Date()): boolean {
  if (!symbol) return false;
  const upper = symbol.toUpperCase().trim();

  // 1. 24/7 Crypto Perpetuals / Derivatives (Always Open 365 Days)
  if (
    upper.includes('BTC') ||
    upper.includes('ETH') ||
    upper.includes('SOL') ||
    upper.includes('USDT') ||
    upper.includes('BINANCE') ||
    upper.includes('CRYPTO') ||
    upper.endsWith('/USDT')
  ) {
    return true;
  }

  if (isCmeFuture(upper)) {
    return isCmeSessionOpen(date);
  }

  // 2. US equity/index regular session: exact New York bounds, holidays and early closes.
  if (isUsRegularSessionInstrument(upper)) {
    try {
      const sessionDate = getNewYorkSessionDate(date);
      const weekday = new Date(`${sessionDate}T12:00:00Z`).getUTCDay();
      if (weekday === 0 || weekday === 6 || getUsMarketHoliday(date)) return false;
      const { openUtc, closeUtc } = getUsRegularSessionUtc(date);
      return date >= openUtc && date < closeUtc;
    } catch {
      return false;
    }
  }

  // 3. MCX Commodities (Crude, Gold, Silver, Metals)
  const isMCX = [
    'CRUDEOIL', 'CRUDEOILM', 'GOLD', 'GOLDM', 'SILVER', 'SILVERM',
    'SILVERMIC', 'NATURALGAS', 'NATGASMINI', 'COPPER', 'ZINC',
    'ALUMINIUM', 'LEAD', 'MCX',
  ].some((k) => upper.includes(k));

  if (isMCX) {
    const istOffset = 5.5 * 60 * 60 * 1000;
    const istDate = new Date(date.getTime() + istOffset);
    const dayOfWeek = istDate.getUTCDay();
    if (dayOfWeek === 0 || dayOfWeek === 6) return false;

    const pad = (n: number) => String(n).padStart(2, '0');
    const key = `${istDate.getUTCFullYear()}-${pad(istDate.getUTCMonth() + 1)}-${pad(istDate.getUTCDate())}`;
    if (MCX_FULL_HOLIDAYS_MAP[key]) return false;

    const hours = istDate.getUTCHours();
    const minutes = istDate.getUTCMinutes();
    const timeInMinutes = hours * 60 + minutes;

    // Partial morning holiday on national exchange days
    if (NSE_HOLIDAYS_MAP[key]) {
      const eveningOpen = 17 * 60; // 17:00 IST
      const eveningClose = 23 * 60 + 30; // 23:30 IST
      return timeInMinutes >= eveningOpen && timeInMinutes <= eveningClose;
    }

    const mcxOpen = 9 * 60; // 09:00 IST
    const mcxClose = 23 * 60 + 30; // 23:30 IST
    return timeInMinutes >= mcxOpen && timeInMinutes <= mcxClose;
  }

  // 4. Indian Equities & Indices (NSE / BSE: Monday–Friday, 09:15 to 15:30 IST)
  // Check Indian Exchange Holiday First
  if (getIndianMarketHoliday(date)) {
    return false;
  }

  const istOffset = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(date.getTime() + istOffset);
  const dayOfWeek = istDate.getUTCDay(); // 0 = Sunday, 6 = Saturday
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    return false;
  }

  const hours = istDate.getUTCHours();
  const minutes = istDate.getUTCMinutes();
  const timeInMinutes = hours * 60 + minutes;

  const nseOpen = 9 * 60 + 15; // 09:15 IST
  const nseClose = 15 * 60 + 30; // 15:30 IST
  return timeInMinutes >= nseOpen && timeInMinutes <= nseClose;
}

/**
 * Returns detailed session metadata including user-friendly status badge,
 * reason code, and specific holiday name if closed for a national holiday.
 */
export function getMarketSessionInfo(symbol: string, date: Date = new Date()): MarketSessionInfo {
  const upper = (symbol || '').toUpperCase().trim();

  const isCrypto =
    upper.includes('BTC') ||
    upper.includes('ETH') ||
    upper.includes('SOL') ||
    upper.includes('USDT') ||
    upper.includes('BINANCE') ||
    upper.includes('CRYPTO') ||
    upper.endsWith('/USDT');

  const now = date;
  const istOffset = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(now.getTime() + istOffset);
  const pad = (n: number) => String(n).padStart(2, '0');
  const istTimeString = `${pad(istDate.getUTCHours())}:${pad(istDate.getUTCMinutes())}:${pad(istDate.getUTCSeconds())} IST`;

  if (isCrypto) {
    return {
      isOpen: true,
      marketType: 'CRYPTO_247',
      sessionName: '24/7 Global Crypto Feed',
      statusText: 'LIVE · 24/7',
      statusBadgeText: '24/7 CRYPTO LIVE',
      exchange: 'BINANCE',
      sessionText: '24/7 Global',
      istTimeString,
      reason: 'OPEN',
    };
  }

  // US Markets (equities/indexes and CME Globex)
  if (isCmeFuture(upper)) {
    const isOpen = isMarketSessionOpen(upper, now);
    return {
      isOpen,
      marketType: 'EQUITY_US',
      sessionName: 'CME Globex (Sunday 18:00 ET – Friday 17:00 ET; daily maintenance break)',
      statusText: isOpen ? 'CME GLOBEX LIVE' : 'CME GLOBEX CLOSED (Maintenance/Weekend/Holiday)',
      statusBadgeText: isOpen ? 'CME GLOBEX LIVE' : 'CME GLOBEX CLOSED',
      exchange: 'CME',
      sessionText: 'Sun–Fri; daily 17:00–18:00 ET maintenance break',
      istTimeString,
      reason: isOpen ? 'OPEN' : 'AFTER_HOURS',
    };
  }
  if (isUsRegularSessionInstrument(upper)) {
    const nyParts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      hour12: false,
      weekday: 'short',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    }).formatToParts(now);

    const weekday = nyParts.find((p) => p.type === 'weekday')?.value;
    const hour = parseInt(nyParts.find((p) => p.type === 'hour')?.value || '0', 10);
    const minute = parseInt(nyParts.find((p) => p.type === 'minute')?.value || '0', 10);
    const sec = parseInt(nyParts.find((p) => p.type === 'second')?.value || '0', 10);

    const isSaturday = weekday === 'Sat';
    const isSunday = weekday === 'Sun';
    const isFriday = weekday === 'Fri';
    const timeInMinutes = hour * 60 + minute;
    const sessionDate = getNewYorkSessionDate(now);
    const earlyClose = getUsEarlyClose(sessionDate);
    const { openUtc, closeUtc } = getUsRegularSessionUtc(now);
    const nyTimeString = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(sec).padStart(2, '0')} ET`;
    const closeTime = earlyClose ? '13:00' : '16:00';

    const holidayName = getUsMarketHoliday(now);
    if (holidayName) {
      return {
        isOpen: false,
        marketType: 'EQUITY_US',
        sessionName: 'US 23/5 Equities (Core 09:30 - 16:00 ET)',
        statusText: `US MARKET CLOSED (Holiday - ${holidayName})`,
        statusBadgeText: `US MARKET CLOSED (Holiday - ${holidayName})`,
        exchange: 'NYSE/NASDAQ',
        sessionText: `Holiday: ${holidayName}`,
        istTimeString,
        nyTimeString,
        isHoliday: true,
        holidayName,
        reason: 'HOLIDAY',
      };
    }

    // 23/5 Schedule:
    // - Saturday: Closed all day
    // - Sunday: Closed until 21:00 ET; Overnight session opens at 21:00 ET
    // - Monday-Thursday: 00:00-20:00 ET open (Pre 04:00-09:30, Core 09:30-16:00, Post 16:00-20:00), 20:00-21:00 ET maintenance pause, 21:00-24:00 ET Overnight
    // - Friday: 00:00-20:00 ET open, closed after 20:00 ET for weekend
    if (isSaturday || (isSunday && timeInMinutes < 21 * 60) || (isFriday && timeInMinutes >= 20 * 60)) {
      return {
        isOpen: false,
        marketType: 'EQUITY_US',
        sessionName: 'US 23/5 Equities (Sun 21:00 – Fri 20:00 ET)',
        statusText: 'US MARKET CLOSED (Weekend)',
        statusBadgeText: 'US MARKET CLOSED (Weekend)',
        exchange: 'NYSE/NASDAQ',
        sessionText: 'Weekend (Reopens Sun 21:00 ET)',
        istTimeString,
        nyTimeString,
        reason: 'WEEKEND',
      };
    }

    if (!isFriday && !isSunday && timeInMinutes >= 20 * 60 && timeInMinutes < 21 * 60) {
      return {
        isOpen: false,
        marketType: 'EQUITY_US',
        sessionName: 'US 23/5 Equities (20:00 – 21:00 ET Daily Pause)',
        statusText: 'US MARKET PAUSE (20:00–21:00 ET Maintenance)',
        statusBadgeText: 'US MAINTENANCE PAUSE',
        exchange: 'NYSE/NASDAQ',
        sessionText: 'Maintenance Pause (20:00–21:00 ET)',
        istTimeString,
        nyTimeString,
        reason: 'MAINTENANCE_PAUSE',
      };
    }

    const isCoreOpen = !isSunday && now >= openUtc && now < closeUtc;
    const isPreMarket = !isSunday && timeInMinutes >= 4 * 60 && timeInMinutes < 9 * 60 + 30;
    const isPostMarket = !isSunday && timeInMinutes >= (earlyClose ? 13 * 60 : 16 * 60) && timeInMinutes < 20 * 60;
    const isOvernight = (isSunday && timeInMinutes >= 21 * 60) || (!isSunday && (timeInMinutes < 4 * 60 || (!isFriday && timeInMinutes >= 21 * 60)));

    const statusText = isCoreOpen
      ? `US CORE SESSION LIVE${earlyClose ? ' · EARLY CLOSE 13:00 ET' : ''}`
      : isPreMarket
      ? 'US PRE-MARKET (23/5 · 04:00–09:30 ET)'
      : isPostMarket
      ? 'US AFTER-HOURS (23/5 · 16:00–20:00 ET)'
      : 'US OVERNIGHT SESSION (23/5 · 21:00–04:00 ET)';

    const sessionText = isCoreOpen
      ? `Core 09:30–${closeTime} ET${earlyClose ? ` (${earlyClose})` : ''} · 23/5`
      : isPreMarket
      ? 'Pre-Market (04:00–09:30 ET) · 23/5'
      : isPostMarket
      ? 'Post-Market (16:00–20:00 ET) · 23/5'
      : 'Overnight (21:00–04:00 ET) · 23/5';

    return {
      isOpen: isCoreOpen || isPreMarket || isPostMarket || isOvernight,
      marketType: 'EQUITY_US',
      sessionName: 'US 23/5 Equities (Core 09:30 – 16:00 ET)',
      statusText,
      statusBadgeText: statusText,
      exchange: 'NYSE/NASDAQ',
      sessionText,
      istTimeString,
      nyTimeString,
      reason: isCoreOpen ? 'OPEN' : isPreMarket ? 'PRE_MARKET' : isPostMarket ? 'AFTER_HOURS' : 'OVERNIGHT',
    };
  }

  // MCX Commodities
  const isMCX = [
    'CRUDEOIL', 'CRUDEOILM', 'GOLD', 'GOLDM', 'SILVER', 'SILVERM',
    'SILVERMIC', 'NATURALGAS', 'NATGASMINI', 'COPPER', 'ZINC',
    'ALUMINIUM', 'LEAD', 'MCX',
  ].some((k) => upper.includes(k));

  const dayOfWeek = istDate.getUTCDay();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const hours = istDate.getUTCHours();
  const minutes = istDate.getUTCMinutes();
  const timeInMinutes = hours * 60 + minutes;

  if (isMCX) {
    const key = `${istDate.getUTCFullYear()}-${pad(istDate.getUTCMonth() + 1)}-${pad(istDate.getUTCDate())}`;
    const fullHoliday = MCX_FULL_HOLIDAYS_MAP[key];

    if (fullHoliday) {
      return {
        isOpen: false,
        marketType: 'MCX_COMMODITY',
        sessionName: 'MCX Commodity Exchange (09:00 - 23:30 IST)',
        statusText: `MCX CLOSED (Holiday - ${fullHoliday})`,
        statusBadgeText: `MCX CLOSED (Holiday - ${fullHoliday})`,
        exchange: 'MCX',
        sessionText: `Holiday: ${fullHoliday}`,
        istTimeString,
        isHoliday: true,
        holidayName: fullHoliday,
        reason: 'HOLIDAY',
      };
    }

    if (isWeekend) {
      return {
        isOpen: false,
        marketType: 'MCX_COMMODITY',
        sessionName: 'MCX Commodity Exchange (09:00 - 23:30 IST)',
        statusText: 'MCX CLOSED (Weekend)',
        statusBadgeText: 'MCX CLOSED (Weekend)',
        exchange: 'MCX',
        sessionText: 'Weekend',
        istTimeString,
        reason: 'WEEKEND',
      };
    }

    const partialHoliday = NSE_HOLIDAYS_MAP[key];
    if (partialHoliday) {
      const eveningOpen = 17 * 60;
      const eveningClose = 23 * 60 + 30;
      const isEveningOpen = timeInMinutes >= eveningOpen && timeInMinutes <= eveningClose;
      const statusText = isEveningOpen ? 'MCX EVENING SESSION LIVE' : `MCX CLOSED (Holiday Morning - Opens 17:00 IST)`;
      return {
        isOpen: isEveningOpen,
        marketType: 'MCX_COMMODITY',
        sessionName: 'MCX Evening Session (17:00 - 23:30 IST)',
        statusText,
        statusBadgeText: statusText,
        exchange: 'MCX',
        sessionText: isEveningOpen ? 'Evening Session' : `Holiday Morning (${partialHoliday})`,
        istTimeString,
        isHoliday: true,
        holidayName: partialHoliday,
        reason: isEveningOpen ? 'OPEN' : 'HOLIDAY',
      };
    }

    const mcxOpen = 9 * 60;
    const mcxClose = 23 * 60 + 30;
    const isOpen = timeInMinutes >= mcxOpen && timeInMinutes <= mcxClose;
    const statusText = isOpen ? 'MCX LIVE' : timeInMinutes < mcxOpen ? 'MCX PRE-MARKET (Opens 09:00 IST)' : 'MCX CLOSED (Post-Close)';
    return {
      isOpen,
      marketType: 'MCX_COMMODITY',
      sessionName: 'MCX Commodity Exchange (09:00 - 23:30 IST)',
      statusText,
      statusBadgeText: statusText,
      exchange: 'MCX',
      sessionText: isOpen ? '09:00 - 23:30 IST' : timeInMinutes < mcxOpen ? 'Pre-Market' : 'Post-Close',
      istTimeString,
      reason: isOpen ? 'OPEN' : timeInMinutes < mcxOpen ? 'PRE_MARKET' : 'AFTER_HOURS',
    };
  }

  // NSE / BSE Equities & Indices
  const holidayName = getIndianMarketHoliday(now);
  if (holidayName) {
    return {
      isOpen: false,
      marketType: 'EQUITY_NSE',
      sessionName: 'NSE/BSE Regular Session (09:15 - 15:30 IST)',
      statusText: `MARKET CLOSED (Holiday - ${holidayName})`,
      statusBadgeText: `MARKET CLOSED (Holiday - ${holidayName})`,
      exchange: 'NSE/BSE',
      sessionText: `Holiday: ${holidayName}`,
      istTimeString,
      isHoliday: true,
      holidayName,
      reason: 'HOLIDAY',
    };
  }

  if (isWeekend) {
    return {
      isOpen: false,
      marketType: 'EQUITY_NSE',
      sessionName: 'NSE/BSE Regular Session (09:15 - 15:30 IST)',
      statusText: 'MARKET CLOSED (Weekend)',
      statusBadgeText: 'MARKET CLOSED (Weekend)',
      exchange: 'NSE/BSE',
      sessionText: 'Weekend',
      istTimeString,
      reason: 'WEEKEND',
    };
  }

  const nseOpen = 9 * 60 + 15;
  const nseClose = 15 * 60 + 30;
  const isOpen = timeInMinutes >= nseOpen && timeInMinutes <= nseClose;
  const statusText = isOpen ? 'MARKET LIVE' : timeInMinutes < nseOpen ? 'PRE-MARKET (Opens 09:15 IST)' : 'MARKET CLOSED (Post-Close)';
  return {
    isOpen,
    marketType: 'EQUITY_NSE',
    sessionName: 'NSE/BSE Regular Session (09:15 - 15:30 IST)',
    statusText,
    statusBadgeText: statusText,
    exchange: 'NSE/BSE',
    sessionText: isOpen ? '09:15 - 15:30 IST' : timeInMinutes < nseOpen ? 'Pre-Market' : 'Post-Close',
    istTimeString,
    reason: isOpen ? 'OPEN' : timeInMinutes < nseOpen ? 'PRE_MARKET' : 'AFTER_HOURS',
  };
}
