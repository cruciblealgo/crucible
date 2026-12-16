import { createServiceClient } from '@/lib/supabase/service';
import { sendEmail } from '@/lib/notification-dispatcher';
import {
  getLiveMacroQuotes,
  fetchPublicExchangeQuote,
  type LiveMacroQuote,
} from '@/lib/official-nse-market-data';
import {
  renderMorningMarketNoteEmail,
  renderEveningMarketWrapEmail,
  renderLiveBrokerReconnectEmail,
  renderPaperBotDailyDigestEmail,
  renderPaperBotActivationEmail,
  renderUSMorningMarketNoteEmail,
  renderUSEveningMarketWrapEmail,
  MorningMarketData,
  PostMarketData,
  PaperBotDailyDigestData,
  USMorningMarketData,
  USPostMarketData,
} from '@/lib/email-templates/market-emails';

export interface MarketDispatchOptions {
  cursor?: number;
  limit?: number;
  fetchQuoteFn?: typeof fetchPublicExchangeQuote;
  macroQuoteFn?: typeof getLiveMacroQuotes;
}

export interface MarketDispatchResult {
  sent: number;
  total: number;
  skipped?: number;
  nextCursor?: number | null;
  error?: string;
}

interface EligibleUser {
  id: string;
  email: string;
  firstName: string;
  preferredMarket: 'US' | 'INDIA' | 'BOTH';
  botSummary?: {
    activeCount: number;
    topStrategy: string;
    totalLivePnl: number;
    mode: string;
  };
}

const NSE_MOVER_UNIVERSE = [
  { ticker: 'RELIANCE.NS', symbol: 'RELIANCE' },
  { ticker: 'HDFCBANK.NS', symbol: 'HDFCBANK' },
  { ticker: 'ICICIBANK.NS', symbol: 'ICICIBANK' },
  { ticker: 'INFY.NS', symbol: 'INFY' },
  { ticker: 'TCS.NS', symbol: 'TCS' },
  { ticker: 'TATAMOTORS.NS', symbol: 'TATAMOTORS' },
  { ticker: 'BAJFINANCE.NS', symbol: 'BAJFINANCE' },
  { ticker: 'WIPRO.NS', symbol: 'WIPRO' },
  { ticker: 'TECHM.NS', symbol: 'TECHM' },
  { ticker: 'SUNPHARMA.NS', symbol: 'SUNPHARMA' },
];

const NSE_SECTOR_UNIVERSE = [
  { ticker: '^CNXAUTO', sector: 'NIFTY AUTO' },
  { ticker: '^NSEBANK', sector: 'NIFTY BANK' },
  { ticker: '^CNXPHARMA', sector: 'NIFTY PHARMA' },
  { ticker: '^CNXIT', sector: 'NIFTY IT' },
];

const US_MOVER_UNIVERSE = [
  'NVDA',
  'AAPL',
  'TSLA',
  'MSFT',
  'AMZN',
  'META',
  'AMD',
  'INTC',
  'XOM',
];

function formatSigned(val: number | null | undefined, suffix = ''): string {
  if (val == null || !Number.isFinite(val)) return `0.00${suffix}`;
  const sign = val >= 0 ? '+' : '';
  return `${sign}${val.toFixed(2)}${suffix}`;
}

function extractFirstName(user: { email?: string; user_metadata?: Record<string, any> }): string {
  const rawName = String(user.user_metadata?.full_name || user.user_metadata?.name || '').trim();
  if (rawName) {
    return rawName.split(/\s+/)[0];
  }
  const emailPrefix = String(user.email || '').split('@')[0];
  return emailPrefix ? emailPrefix.charAt(0).toUpperCase() + emailPrefix.slice(1) : 'Trader';
}

function injectPersonalizationBanner(html: string, user: EligibleUser, marketLabel: 'INDIA' | 'US'): string {
  const currency = marketLabel === 'INDIA' ? '₹' : '$';
  const botLine = user.botSummary
    ? `Active Fleet: <strong>${user.botSummary.activeCount}</strong> (${user.botSummary.mode}) &bull; Lead Strategy: <strong>${user.botSummary.topStrategy}</strong> &bull; Live P&amp;L: <strong>${user.botSummary.totalLivePnl >= 0 ? '+' : ''}${currency}${Math.abs(user.botSummary.totalLivePnl).toLocaleString('en-US', { maximumFractionDigits: 2 })}</strong>`
    : `Prepared for <strong>${user.firstName}</strong> &bull; Market Preference: <strong>${user.preferredMarket}</strong>`;

  const banner = `<div style="max-width:600px;margin:0 auto 10px auto;padding:10px 16px;background:#0b0d14;border:1px solid rgba(255,255,255,0.08);border-radius:10px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:12px;color:#cbd5e1;">
    Hi <strong>${user.firstName}</strong> — ${botLine}
  </div>`;

  if (html.includes('<div class="wrapper">')) {
    return html.replace('<div class="wrapper">', `${banner}\n<div class="wrapper">`);
  }
  return `${banner}\n${html}`;
}

/**
 * Paginates through all Supabase Auth users and enriches them with email_preferences,
 * suppression filtering, and active_bots telemetry.
 */
async function fetchEligibleUsersForMarket(
  marketTarget: 'INDIA' | 'US' | 'ALL',
  options?: { cursor?: number; limit?: number }
): Promise<{ users: EligibleUser[]; totalEligible: number; nextCursor: number | null }> {
  const sb = createServiceClient();

  const allAuthUsers: Array<{ id: string; email?: string; user_metadata?: Record<string, any> }> = [];
  let page = 1;
  const perPage = 1000;
  while (true) {
    const { data: authData, error } = await sb.auth.admin.listUsers({ page, perPage });
    if (error) {
      throw new Error(`Failed to list users (page ${page}): ${error.message}`);
    }
    const batch = authData?.users || [];
    allAuthUsers.push(...batch);
    if (batch.length < perPage) break;
    page++;
  }

  const [{ data: legacyPrefs }, { data: emailPrefs }, { data: suppressions }, { data: activeBots }] =
    await Promise.all([
      sb.from('user_notification_prefs').select('user_id, email_enabled'),
      sb.from('email_preferences').select('email, updates_enabled, unsubscribed_all, preferred_market'),
      sb.from('email_suppressions').select('email'),
      sb.from('active_bots').select('user_id, strategy_name, mode, status, live_pnl').eq('status', 'ACTIVE'),
    ]);

  const legacyOptOut = new Set(
    (legacyPrefs || [])
      .filter((p: any) => p.email_enabled === false)
      .map((p: any) => String(p.user_id))
  );

  const suppressedSet = new Set(
    (suppressions || []).map((s: any) => String(s.email || '').toLowerCase())
  );

  const prefByEmail = new Map<
    string,
    { updatesEnabled: boolean; unsubscribedAll: boolean; preferredMarket: 'US' | 'INDIA' | 'BOTH' }
  >();
  for (const p of emailPrefs || []) {
    const em = String((p as any).email || '').toLowerCase();
    if (!em) continue;
    prefByEmail.set(em, {
      updatesEnabled: (p as any).updates_enabled !== false,
      unsubscribedAll: Boolean((p as any).unsubscribed_all),
      preferredMarket:
        (p as any).preferred_market === 'US' || (p as any).preferred_market === 'INDIA'
          ? (p as any).preferred_market
          : 'BOTH',
    });
  }

  const botsByUser = new Map<string, EligibleUser['botSummary']>();
  for (const bot of activeBots || []) {
    const uid = String((bot as any).user_id || '');
    if (!uid) continue;
    const existing = botsByUser.get(uid);
    const pnl = Number((bot as any).live_pnl || 0);
    if (!existing) {
      botsByUser.set(uid, {
        activeCount: 1,
        topStrategy: String((bot as any).strategy_name || 'Quant Strategy'),
        totalLivePnl: pnl,
        mode: String((bot as any).mode || 'PAPER'),
      });
    } else {
      existing.activeCount += 1;
      existing.totalLivePnl += pnl;
    }
  }

  const eligible: EligibleUser[] = [];
  for (const u of allAuthUsers) {
    if (!u.email) continue;
    const email = u.email.trim().toLowerCase();
    if (legacyOptOut.has(u.id) || suppressedSet.has(email)) continue;

    const pref = prefByEmail.get(email);
    if (pref?.unsubscribedAll || pref?.updatesEnabled === false) continue;

    const preferredMarket = pref?.preferredMarket || 'BOTH';
    if (marketTarget !== 'ALL' && preferredMarket !== 'BOTH' && preferredMarket !== marketTarget) {
      continue;
    }

    eligible.push({
      id: u.id,
      email,
      firstName: extractFirstName(u),
      preferredMarket,
      botSummary: botsByUser.get(u.id),
    });
  }

  const cursor = Math.max(0, options?.cursor || 0);
  const limit = options?.limit && options.limit > 0 ? options.limit : eligible.length;
  const sliced = eligible.slice(cursor, cursor + limit);
  const nextCursor = cursor + sliced.length < eligible.length ? cursor + sliced.length : null;

  return { users: sliced, totalEligible: eligible.length, nextCursor };
}

async function dispatchConcurrentBatches(
  users: EligibleUser[],
  buildPayload: (user: EligibleUser) => Parameters<typeof sendEmail>[1],
  concurrency = 10
): Promise<number> {
  let sent = 0;
  for (let i = 0; i < users.length; i += concurrency) {
    const chunk = users.slice(i, i + concurrency);
    const results = await Promise.allSettled(
      chunk.map(async (user) => {
        const payload = buildPayload(user);
        const ok = await sendEmail(user.email, payload);
        if (ok) sent++;
      })
    );
    void results;
    if (i + concurrency < users.length) {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  return sent;
}

async function fetchLiveQuotesBatch(
  tickers: string[],
  fetchQuoteFn: typeof fetchPublicExchangeQuote
): Promise<Array<{ ticker: string; price: number; change: number; changePct: number }>> {
  const settled = await Promise.allSettled(
    tickers.map(async (ticker) => {
      const q = await fetchQuoteFn(ticker);
      if (!q || q.price == null || !Number.isFinite(q.price) || q.price <= 0) {
        return null;
      }
      return {
        ticker,
        price: q.price,
        change: q.change ?? 0,
        changePct: q.changePct ?? 0,
      };
    })
  );

  return settled
    .filter((r): r is PromiseFulfilledResult<{ ticker: string; price: number; change: number; changePct: number } | null> => r.status === 'fulfilled')
    .map((r) => r.value)
    .filter((v): v is { ticker: string; price: number; change: number; changePct: number } => v !== null);
}

/**
 * 1. MORNING PRE-MARKET PERSPECTIVE (08:30–08:45 AM IST)
 * Uses 100% live NSE quotes. Aborts if live index/mover data is unavailable.
 */
export async function dispatchMorningMarketNote(
  options?: MarketDispatchOptions
): Promise<MarketDispatchResult> {
  const macroFn = options?.macroQuoteFn || getLiveMacroQuotes;
  const quoteFn = options?.fetchQuoteFn || fetchPublicExchangeQuote;

  const [niftyQuote, bankNiftyQuote, moverQuotes] = await Promise.all([
    macroFn('NIFTY'),
    macroFn('BANKNIFTY'),
    fetchLiveQuotesBatch(NSE_MOVER_UNIVERSE.map((m) => m.ticker), quoteFn),
  ]);

  if (
    !niftyQuote?.spot_price ||
    !bankNiftyQuote?.spot_price ||
    moverQuotes.length < 4
  ) {
    return {
      sent: 0,
      total: 0,
      error: 'LIVE_MARKET_DATA_UNAVAILABLE: Aborting NSE morning brief (missing live NIFTY, BANKNIFTY, or constituent quotes).',
    };
  }

  const niftyPrice = niftyQuote.spot_price;
  const bankPrice = bankNiftyQuote.spot_price;
  const vixVal = niftyQuote.india_vix != null ? niftyQuote.india_vix.toFixed(2) : 'N/A';

  const sorted = [...moverQuotes].sort((a, b) => b.changePct - a.changePct);
  const symbolMap = new Map(NSE_MOVER_UNIVERSE.map((m) => [m.ticker, m.symbol]));

  const gainers = sorted.slice(0, 3).map((q) => ({
    symbol: symbolMap.get(q.ticker) || q.ticker.replace('.NS', ''),
    price: `₹${q.price.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
    change: formatSigned(q.changePct, '%'),
  }));
  const losers = sorted
    .slice(-3)
    .reverse()
    .map((q) => ({
      symbol: symbolMap.get(q.ticker) || q.ticker.replace('.NS', ''),
      price: `₹${q.price.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
      change: formatSigned(q.changePct, '%'),
    }));

  const dateStr = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });

  const support = Math.floor(niftyPrice / 100) * 100 - 100;
  const resistance = Math.ceil(niftyPrice / 100) * 100 + 100;

  const morningData: MorningMarketData = {
    dateStr,
    niftyLevel: niftyPrice.toLocaleString('en-IN', { maximumFractionDigits: 1 }),
    niftyChange: `${formatSigned(niftyQuote.change)} (${formatSigned(niftyQuote.change_pct, '%')})`,
    niftySupport: support.toLocaleString('en-IN'),
    niftyResistance: resistance.toLocaleString('en-IN'),
    bankNiftyLevel: bankPrice.toLocaleString('en-IN', { maximumFractionDigits: 1 }),
    bankNiftyChange: `${formatSigned(bankNiftyQuote.change)} (${formatSigned(bankNiftyQuote.change_pct, '%')})`,
    vixLevel: vixVal,
    vixOutlook:
      vixVal !== 'N/A' && Number(vixVal) < 14
        ? 'Low Volatility (Credit Spreads & Theta Decay favored)'
        : 'Elevated Volatility (Directional & breakout setups favored)',
    gainers,
    losers,
    biasSummary: `Nifty 50 stands at ${niftyPrice.toLocaleString('en-IN', { maximumFractionDigits: 1 })} (${formatSigned(niftyQuote.change_pct, '%')}) with Bank Nifty at ${bankPrice.toLocaleString('en-IN', { maximumFractionDigits: 1 })}. Key intraday range sits between ${support.toLocaleString('en-IN')} and ${resistance.toLocaleString('en-IN')}.`,
    stocksInFocus: [
      { symbol: gainers[0].symbol, note: `Leading early momentum (${gainers[0].change}) at ${gainers[0].price}.` },
      { symbol: gainers[1].symbol, note: `Positive relative strength (${gainers[1].change}) at ${gainers[1].price}.` },
      { symbol: losers[0].symbol, note: `Under pressure (${losers[0].change}) near ${losers[0].price}.` },
    ],
  };

  const { users, totalEligible, nextCursor } = await fetchEligibleUsersForMarket('INDIA', options);
  const baseHtml = renderMorningMarketNoteEmail(morningData);

  const sent = await dispatchConcurrentBatches(users, (u) => ({
    userId: u.id,
    event: 'ORDER_EXECUTED',
    mailType: 'UPDATES',
    campaign: 'nse_morning_brief',
    title: `[Crucible Morning Brief] Nifty ${morningData.niftyLevel} & Live Movers (${dateStr})`,
    body: `Pre-market perspective for Nifty 50 at ${morningData.niftyLevel}.`,
    extra: { htmlOverride: injectPersonalizationBanner(baseHtml, u, 'INDIA') },
  }));

  return { sent, total: totalEligible, nextCursor };
}

/**
 * 2. EVENING POST-MARKET WRAP (03:45–04:00 PM IST)
 * Uses 100% live NSE quotes. Aborts if live index/mover data is unavailable.
 */
export async function dispatchEveningMarketWrap(
  options?: MarketDispatchOptions
): Promise<MarketDispatchResult> {
  const macroFn = options?.macroQuoteFn || getLiveMacroQuotes;
  const quoteFn = options?.fetchQuoteFn || fetchPublicExchangeQuote;

  const [niftyQuote, bankNiftyQuote, moverQuotes, sectorQuotes] = await Promise.all([
    macroFn('NIFTY'),
    macroFn('BANKNIFTY'),
    fetchLiveQuotesBatch(NSE_MOVER_UNIVERSE.map((m) => m.ticker), quoteFn),
    fetchLiveQuotesBatch(NSE_SECTOR_UNIVERSE.map((s) => s.ticker), quoteFn),
  ]);

  if (!niftyQuote?.spot_price || !bankNiftyQuote?.spot_price || moverQuotes.length < 4) {
    return {
      sent: 0,
      total: 0,
      error: 'LIVE_MARKET_DATA_UNAVAILABLE: Aborting NSE evening wrap (missing live NIFTY, BANKNIFTY, or constituent quotes).',
    };
  }

  const niftyPrice = niftyQuote.spot_price;
  const bankPrice = bankNiftyQuote.spot_price;
  const sorted = [...moverQuotes].sort((a, b) => b.changePct - a.changePct);
  const symbolMap = new Map(NSE_MOVER_UNIVERSE.map((m) => [m.ticker, m.symbol]));
  const sectorMap = new Map(NSE_SECTOR_UNIVERSE.map((s) => [s.ticker, s.sector]));

  const gainers = sorted.slice(0, 3).map((q) => ({
    symbol: symbolMap.get(q.ticker) || q.ticker.replace('.NS', ''),
    change: formatSigned(q.changePct, '%'),
  }));
  const losers = sorted
    .slice(-3)
    .reverse()
    .map((q) => ({
      symbol: symbolMap.get(q.ticker) || q.ticker.replace('.NS', ''),
      change: formatSigned(q.changePct, '%'),
    }));

  const topSectors =
    sectorQuotes.length > 0
      ? sectorQuotes
          .sort((a, b) => b.changePct - a.changePct)
          .map((s) => ({
            sector: sectorMap.get(s.ticker) || s.ticker,
            change: formatSigned(s.changePct, '%'),
          }))
      : [
          {
            sector: 'NIFTY BANK',
            change: formatSigned(bankNiftyQuote.change_pct, '%'),
          },
        ];

  const dateStr = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });

  const support = Math.floor(niftyPrice / 100) * 100 - 100;
  const resistance = Math.ceil(niftyPrice / 100) * 100 + 100;

  const wrapData: PostMarketData = {
    dateStr,
    niftyClose: niftyPrice.toLocaleString('en-IN', { maximumFractionDigits: 1 }),
    niftyPoints: formatSigned(niftyQuote.change),
    niftyPct: formatSigned(niftyQuote.change_pct, '%'),
    bankNiftyClose: bankPrice.toLocaleString('en-IN', { maximumFractionDigits: 1 }),
    bankNiftyPoints: formatSigned(bankNiftyQuote.change),
    bankNiftyPct: formatSigned(bankNiftyQuote.change_pct, '%'),
    topSectors,
    gainers,
    losers,
    closingSummary: `Nifty 50 closed at ${niftyPrice.toLocaleString('en-IN', { maximumFractionDigits: 1 })} (${formatSigned(niftyQuote.change_pct, '%')}), with Bank Nifty at ${bankPrice.toLocaleString('en-IN', { maximumFractionDigits: 1 })} (${formatSigned(bankNiftyQuote.change_pct, '%')}). Top mover: ${gainers[0].symbol} (${gainers[0].change}).`,
    tomorrowOutlook: `Immediate resistance is pegged near ${resistance.toLocaleString('en-IN')}, while ${support.toLocaleString('en-IN')} serves as the near-term base for tomorrow's session.`,
  };

  const { users, totalEligible, nextCursor } = await fetchEligibleUsersForMarket('INDIA', options);
  const baseHtml = renderEveningMarketWrapEmail(wrapData);

  const sent = await dispatchConcurrentBatches(users, (u) => ({
    userId: u.id,
    event: 'ORDER_EXECUTED',
    mailType: 'UPDATES',
    campaign: 'nse_evening_wrap',
    title: `[Crucible Market Wrap] Nifty ${wrapData.niftyClose} (${wrapData.niftyPct}) & Movers (${dateStr})`,
    body: wrapData.closingSummary,
    extra: { htmlOverride: injectPersonalizationBanner(baseHtml, u, 'INDIA') },
  }));

  return { sent, total: totalEligible, nextCursor };
}

/**
 * 3. LIVE BROKER RECONNECT ALERT (08:15–08:30 AM IST)
 * ONLY sent to users with active LIVE broker deployments (TRANSACTIONAL).
 */
export async function dispatchLiveBrokerMorningAlerts(): Promise<{ sent: number }> {
  const sb = createServiceClient();

  const { data: liveBots } = await sb
    .from('active_bots')
    .select('id, user_id, strategy_name, symbol, mode, status')
    .eq('status', 'ACTIVE')
    .neq('mode', 'PAPER');

  if (!liveBots || liveBots.length === 0) {
    return { sent: 0 };
  }

  const userLiveMap = new Map<string, any>();
  liveBots.forEach((b: any) => {
    if (!userLiveMap.has(b.user_id)) {
      userLiveMap.set(b.user_id, b);
    }
  });

  const emailMap = new Map<string, string>();
  let page = 1;
  while (true) {
    const { data: authData } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    const batch = authData?.users || [];
    for (const u of batch) {
      if (u.email) emailMap.set(u.id, u.email);
    }
    if (batch.length < 1000) break;
    page++;
  }

  let sent = 0;
  for (const [userId, bot] of userLiveMap.entries()) {
    const userEmail = emailMap.get(userId);
    if (!userEmail) continue;

    const brokerName = 'ZERODHA / ANGEL ONE / UPSTOX';
    const html = renderLiveBrokerReconnectEmail({
      broker: brokerName,
      strategyName: bot.strategy_name || 'Live Quantitative Strategy',
      symbol: bot.symbol || 'NIFTY 50',
      reconnectUrl: 'https://www.cruciblealgo.com/brokers',
    });

    try {
      const ok = await sendEmail(userEmail, {
        userId,
        event: 'RECONNECT_ALERT',
        mailType: 'TRANSACTIONAL',
        campaign: 'live_broker_reconnect',
        title: `[Action Required] Reconnect Your Broker Session Before 09:15 AM`,
        body: `Your live bot "${bot.strategy_name}" is active on ${bot.symbol}. Reconnect your broker session so live orders execute without delay.`,
        extra: { htmlOverride: html },
      });
      if (ok) sent++;
      await new Promise((r) => setTimeout(r, 200));
    } catch (e: any) {
      console.warn(`[Live Broker Alert to ${userEmail} failed]:`, e?.message);
    }
  }

  return { sent };
}

/**
 * 4. INSTANT PAPER BOT ACTIVATION EMAIL
 */
export async function dispatchPaperBotActivation(params: {
  userId: string;
  userEmail: string;
  userName?: string;
  strategyName: string;
  symbol: string;
  capital: number;
  entryPrice?: string;
}): Promise<boolean> {
  if (!params.userEmail) return false;

  const html = renderPaperBotActivationEmail({
    userName: params.userName,
    strategyName: params.strategyName,
    symbol: params.symbol,
    capital: params.capital,
    entryPrice: params.entryPrice,
    status: 'ACTIVE',
    dashboardUrl: 'https://www.cruciblealgo.com/builder',
  });

  try {
    return await sendEmail(params.userEmail, {
      userId: params.userId,
      event: 'ORDER_EXECUTED',
      mailType: 'TRANSACTIONAL',
      campaign: 'paper_bot_activation',
      title: `[Paper Bot Active] ${params.strategyName} on ${params.symbol} is now running`,
      body: `Your paper trading bot "${params.strategyName}" is active in our cloud sandbox with ₹${params.capital.toLocaleString('en-IN')}.`,
      extra: { htmlOverride: html },
    });
  } catch (e: any) {
    console.warn('[Paper Activation Email Error]:', e?.message);
    return false;
  }
}

/**
 * 5. DAILY 10-DAY PAPER BOT DIGEST & 10-DAY INACTIVITY AUTO-EXPIRY (04:15 PM IST Daily)
 */
export async function dispatchDailyPaperBotDigests(): Promise<{ updated: number; expired: number }> {
  const sb = createServiceClient();

  const { data: paperBots } = await sb
    .from('active_bots')
    .select('id, user_id, strategy_name, symbol, mode, status, created_at, live_pnl, realized_pnl, allocated_capital, capital, open_positions')
    .eq('mode', 'PAPER')
    .eq('status', 'ACTIVE');

  if (!paperBots || paperBots.length === 0) {
    return { updated: 0, expired: 0 };
  }

  const userMap = new Map<string, { email: string; lastSignIn: Date | null }>();
  let page = 1;
  while (true) {
    const { data: authData } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    const batch = authData?.users || [];
    for (const u of batch) {
      if (u.email) {
        userMap.set(u.id, {
          email: u.email,
          lastSignIn: u.last_sign_in_at ? new Date(u.last_sign_in_at) : null,
        });
      }
    }
    if (batch.length < 1000) break;
    page++;
  }

  const now = new Date();
  let updatedCount = 0;
  let expiredCount = 0;

  for (const bot of paperBots) {
    const user = userMap.get(bot.user_id);
    if (!user || !user.email) continue;

    const createdAt = bot.created_at ? new Date(bot.created_at) : new Date();
    const ageInDays = Math.max(1, Math.floor((now.getTime() - createdAt.getTime()) / (1000 * 60 * 60 * 24)) + 1);

    const lastActive = user.lastSignIn || createdAt;
    const inactiveDays = Math.floor((now.getTime() - lastActive.getTime()) / (1000 * 60 * 60 * 24));

    if (ageInDays > 10 || inactiveDays >= 10) {
      await sb
        .from('active_bots')
        .update({ status: 'EXPIRED_INACTIVITY' })
        .eq('id', bot.id);
      expiredCount++;
      continue;
    }

    const dayNumber = Math.min(10, ageInDays);
    const livePnl = Number(bot.live_pnl || 0);
    const realizedPnl = Number(bot.realized_pnl || 0);
    const capital = Number(bot.allocated_capital || bot.capital || 100000);
    const currentBalance = capital + livePnl;
    const pnlSign = livePnl >= 0 ? '+' : '';
    const pnlPct = capital > 0 ? ((livePnl / capital) * 100).toFixed(1) : '0.0';

    const plainEnglishSummary = `Your ${bot.strategy_name} bot is monitoring ${bot.symbol}. Cumulative paper P&L is ${pnlSign}₹${livePnl.toLocaleString('en-IN')}.`;

    const digestPayload: PaperBotDailyDigestData = {
      dayNumber,
      strategyName: bot.strategy_name || 'Paper Strategy',
      symbol: bot.symbol || 'NIFTY 50',
      todayPnL: `${realizedPnl >= 0 ? '+' : ''}₹${realizedPnl.toLocaleString('en-IN')}`,
      cumulativePnL: `${pnlSign}₹${livePnl.toLocaleString('en-IN')} (${pnlSign}${pnlPct}%)`,
      virtualBalance: `₹${currentBalance.toLocaleString('en-IN')}`,
      winRate: 'N/A',
      tradesToday: bot.open_positions ?? 0,
      plainEnglishSummary,
      dashboardUrl: 'https://www.cruciblealgo.com/builder',
    };

    const html = renderPaperBotDailyDigestEmail(digestPayload);

    try {
      const ok = await sendEmail(user.email, {
        userId: bot.user_id,
        event: 'ORDER_EXECUTED',
        mailType: 'UPDATES',
        campaign: 'paper_bot_daily_digest',
        title: `[Day ${dayNumber}/10] How Your Paper Bot (${bot.strategy_name}) Performed Today`,
        body: plainEnglishSummary,
        extra: { htmlOverride: html },
      });
      if (ok) updatedCount++;
    } catch (e: any) {
      console.warn(`[Paper Digest to ${user.email} failed]:`, e?.message);
    }
  }

  return { updated: updatedCount, expired: expiredCount };
}

/**
 * 6. US MORNING PRE-MARKET PERSPECTIVE (08:45 AM EST / 13:45 UTC)
 * Uses 100% live US quotes. Aborts if live SPY, QQQ, or constituent quotes fail.
 */
export async function dispatchUSMorningMarketNote(
  options?: MarketDispatchOptions
): Promise<MarketDispatchResult> {
  const quoteFn = options?.fetchQuoteFn || fetchPublicExchangeQuote;

  const [spy, qqq, vix, tnx, movers] = await Promise.all([
    quoteFn('SPY'),
    quoteFn('QQQ'),
    quoteFn('^VIX'),
    quoteFn('^TNX'),
    fetchLiveQuotesBatch(US_MOVER_UNIVERSE, quoteFn),
  ]);

  if (!spy?.price || !qqq?.price || movers.length < 3) {
    return {
      sent: 0,
      total: 0,
      error: 'LIVE_MARKET_DATA_UNAVAILABLE: Aborting US morning brief (missing live SPY, QQQ, or mover quotes).',
    };
  }

  const sorted = [...movers].sort((a, b) => b.changePct - a.changePct);
  const gainers = sorted.slice(0, 3).map((q) => ({
    symbol: q.ticker,
    price: `$${q.price.toFixed(2)}`,
    change: formatSigned(q.changePct, '%'),
  }));
  const losers = sorted
    .slice(-2)
    .reverse()
    .map((q) => ({
      symbol: q.ticker,
      price: `$${q.price.toFixed(2)}`,
      change: formatSigned(q.changePct, '%'),
    }));

  const dateStr = new Date().toLocaleDateString('en-US', {
    timeZone: 'America/New_York',
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const usMorningData: USMorningMarketData = {
    dateStr,
    spyLevel: `$${spy.price.toFixed(2)}`,
    spyChange: formatSigned(spy.changePct, '%'),
    qqqLevel: `$${qqq.price.toFixed(2)}`,
    qqqChange: formatSigned(qqq.changePct, '%'),
    vixLevel: vix?.price != null ? vix.price.toFixed(2) : 'N/A',
    tnxYield: tnx?.price != null ? `${tnx.price.toFixed(2)}%` : 'N/A',
    gainers,
    losers,
    biasSummary: `SPY trades at $${spy.price.toFixed(2)} (${formatSigned(spy.changePct, '%')}) and QQQ at $${qqq.price.toFixed(2)} (${formatSigned(qqq.changePct, '%')})${vix?.price != null ? ` with CBOE VIX at ${vix.price.toFixed(2)}` : ''}.`,
    stocksInFocus: [
      { symbol: gainers[0].symbol, note: `Leading mover (${gainers[0].change}) at ${gainers[0].price}.` },
      { symbol: gainers[1].symbol, note: `Strong relative strength (${gainers[1].change}) at ${gainers[1].price}.` },
      { symbol: losers[0].symbol, note: `Pullback watch (${losers[0].change}) at ${losers[0].price}.` },
    ],
  };

  const { users, totalEligible, nextCursor } = await fetchEligibleUsersForMarket('US', options);
  const baseHtml = renderUSMorningMarketNoteEmail(usMorningData);

  const sent = await dispatchConcurrentBatches(users, (u) => ({
    userId: u.id,
    event: 'ORDER_EXECUTED',
    mailType: 'UPDATES',
    campaign: 'us_morning_brief',
    title: `[Crucible US Morning Note] SPY ${usMorningData.spyLevel}, QQQ ${usMorningData.qqqLevel} (${dateStr})`,
    body: usMorningData.biasSummary,
    extra: { htmlOverride: injectPersonalizationBanner(baseHtml, u, 'US') },
  }));

  return { sent, total: totalEligible, nextCursor };
}

/**
 * 7. US EVENING POST-MARKET WRAP (04:15 PM EST / 21:15 UTC)
 * Uses 100% live US quotes. Aborts if live SPY, QQQ, or mover quotes fail.
 */
export async function dispatchUSEveningMarketWrap(
  options?: MarketDispatchOptions
): Promise<MarketDispatchResult> {
  const quoteFn = options?.fetchQuoteFn || fetchPublicExchangeQuote;

  const [spy, qqq, vix, dia, movers] = await Promise.all([
    quoteFn('SPY'),
    quoteFn('QQQ'),
    quoteFn('^VIX'),
    quoteFn('DIA'),
    fetchLiveQuotesBatch(US_MOVER_UNIVERSE, quoteFn),
  ]);

  if (!spy?.price || !qqq?.price || movers.length < 3) {
    return {
      sent: 0,
      total: 0,
      error: 'LIVE_MARKET_DATA_UNAVAILABLE: Aborting US evening wrap (missing live SPY, QQQ, or mover quotes).',
    };
  }

  const sorted = [...movers].sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
  const topMovers = sorted.slice(0, 5).map((q) => ({
    symbol: q.ticker,
    change: formatSigned(q.changePct, '%'),
  }));

  const dateStr = new Date().toLocaleDateString('en-US', {
    timeZone: 'America/New_York',
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const usWrapData: USPostMarketData = {
    dateStr,
    spyClose: `$${spy.price.toFixed(2)}`,
    spyChange: formatSigned(spy.changePct, '%'),
    qqqClose: `$${qqq.price.toFixed(2)}`,
    qqqChange: formatSigned(qqq.changePct, '%'),
    vixClose: vix?.price != null ? `${vix.price.toFixed(2)} (${formatSigned(vix.changePct, '%')})` : 'N/A',
    diaClose: dia?.price != null ? `$${dia.price.toFixed(2)} (${formatSigned(dia.changePct, '%')})` : 'N/A',
    topMovers,
    closingSummary: `Wall Street closed with SPY at $${spy.price.toFixed(2)} (${formatSigned(spy.changePct, '%')}) and QQQ at $${qqq.price.toFixed(2)} (${formatSigned(qqq.changePct, '%')}). Top mover: ${topMovers[0].symbol} (${topMovers[0].change}).`,
    tomorrowOutlook: `Watch SPY near $${Math.floor(spy.price - 3)} support and $${Math.ceil(spy.price + 3)} resistance heading into tomorrow's session.`,
  };

  const { users, totalEligible, nextCursor } = await fetchEligibleUsersForMarket('US', options);
  const baseHtml = renderUSEveningMarketWrapEmail(usWrapData);

  const sent = await dispatchConcurrentBatches(users, (u) => ({
    userId: u.id,
    event: 'ORDER_EXECUTED',
    mailType: 'UPDATES',
    campaign: 'us_evening_wrap',
    title: `[Crucible US Market Wrap] SPY ${usWrapData.spyClose} (${usWrapData.spyChange}) & Movers (${dateStr})`,
    body: usWrapData.closingSummary,
    extra: { htmlOverride: injectPersonalizationBanner(baseHtml, u, 'US') },
  }));

  return { sent, total: totalEligible, nextCursor };
}

export async function dispatchMarketSentinel(
  options?: MarketDispatchOptions
): Promise<{ ok: boolean; morning: MarketDispatchResult; usMorning: MarketDispatchResult }> {
  const morning = await dispatchMorningMarketNote(options);
  const usMorning = await dispatchUSMorningMarketNote(options);
  return { ok: !morning.error && !usMorning.error, morning, usMorning };
}
