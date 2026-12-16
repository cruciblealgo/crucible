import { normalizeAlpacaBar, type UsBar } from './snapshot';
import { alpacaDataCredentials } from './us-registry';

export interface AlpacaCorporateActionSnapshot {
  dividends: Array<Record<string, unknown>>;
  actions: Record<string, Array<Record<string, unknown>>>;
  rawResponses: unknown[];
  eventCount: number;
}

/** All lifecycle types are retained; anything except cash dividends fails closed downstream. */
export async function fetchAlpacaCorporateActionPage(options: {
  symbol: string;
  start: string;
  end: string;
  pageToken?: string;
  signal?: AbortSignal;
  fetchImpl?: typeof globalThis.fetch;
  credentials?: { key: string; secret: string };
}) {
  const { key, secret } = options.credentials || alpacaDataCredentials();
  const url = new URL('https://data.alpaca.markets/v1/corporate-actions');
  url.searchParams.set('symbols', options.symbol);
  url.searchParams.set('start', options.start);
  url.searchParams.set('end', options.end);
  url.searchParams.set('data_quality', 'all');
  url.searchParams.set('sort', 'asc');
  url.searchParams.set('limit', '1000');
  if (options.pageToken) url.searchParams.set('page_token', options.pageToken);
  const response = await (options.fetchImpl || globalThis.fetch)(url, {
    headers: { 'APCA-API-KEY-ID': key, 'APCA-API-SECRET-KEY': secret },
    cache: 'no-store', signal: options.signal || AbortSignal.timeout(20000),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || typeof body.corporate_actions !== 'object' || body.corporate_actions === null || Array.isArray(body.corporate_actions)) {
    throw new Error(`ALPACA_CORPORATE_ACTIONS_REQUIRED: ${body?.message || `HTTP ${response.status}`}. Snapshot cannot omit corporate-action evidence.`);
  }
  return { actions: body.corporate_actions as Record<string, unknown>, nextPageToken: body.next_page_token || null, raw: body };
}

export async function fetchAlpacaCorporateActions(options: {
  symbol: string;
  start: string;
  end: string;
  signal?: AbortSignal;
  fetchImpl?: typeof globalThis.fetch;
  maxPages?: number;
  credentials?: { key: string; secret: string };
}): Promise<Omit<AlpacaCorporateActionSnapshot, 'fetch'>> {
  const groups = new Map<string, Map<string, Record<string, unknown>>>();
  const rawResponses: unknown[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < (options.maxPages || 100); page += 1) {
    const result = await fetchAlpacaCorporateActionPage({ ...options, pageToken });
    rawResponses.push(result.raw);
    for (const [actionType, events] of Object.entries(result.actions)) {
      if (!Array.isArray(events)) throw new Error(`ALPACA_CORPORATE_ACTIONS_INVALID: ${actionType} is not an event array.`);
      const byId = groups.get(actionType) || new Map<string, Record<string, unknown>>();
      for (const event of events) {
        if (!event || typeof event !== 'object' || Array.isArray(event) || typeof event.id !== 'string' || !event.id) {
          throw new Error('ALPACA_CORPORATE_ACTIONS_INVALID: every event requires a provider identity.');
        }
        const eventSymbol = [event.symbol, event.old_symbol, event.source_symbol, event.acquiree_symbol].find(value => value !== undefined);
        if (byId.has(event.id) || eventSymbol !== options.symbol) {
          throw new Error(`ALPACA_CORPORATE_ACTIONS_INVALID: duplicate, unidentified, or mismatched event ${event.id}.`);
        }
        byId.set(event.id, event);
      }
      groups.set(actionType, byId);
    }
    if (!result.nextPageToken) {
      const actions = Object.fromEntries([...groups].map(([type, events]) => [type, [...events.values()]]));
      const dividends = actions.cash_dividends || [];
      return { dividends, actions, rawResponses, eventCount: Object.values(actions).reduce((sum, events) => sum + events.length, 0) };
    }
    if (result.nextPageToken === pageToken) throw new Error('ALPACA_CORPORATE_ACTIONS_PAGINATION_INVALID: repeated page token.');
    pageToken = result.nextPageToken;
  }
  throw new Error('ALPACA_CORPORATE_ACTIONS_PAGINATION_LIMIT: incomplete lifecycle evidence rejected.');
}

export interface AlpacaHistoricalPage {
  bars: UsBar[];
  nextPageToken: string | null;
  raw: unknown;
}

/** Authenticated historical bars. Never substitute a feed or provider on failure. */
export async function fetchAlpacaHistoricalDailyPage(options: {
  symbol: string;
  start: string;
  end: string;
  feed?: 'iex' | 'sip';
  now?: Date;
  adjustment: 'raw' | 'split' | 'dividend' | 'spin-off' | 'all';
  pageToken?: string;
  signal?: AbortSignal;
  credentials?: { key: string; secret: string };
}): Promise<AlpacaHistoricalPage> {
  const key = options.credentials?.key || process.env.ALPACA_MARKET_DATA_KEY_ID || process.env.APCA_API_KEY_ID;
  const secret = options.credentials?.secret || process.env.ALPACA_MARKET_DATA_SECRET || process.env.APCA_API_SECRET_KEY;
  if (!key || !secret) throw new Error('ALPACA_DATA_CREDENTIALS_REQUIRED: configure server-side research credentials or supply verified BYOK credentials; user broker credentials are not reused.');
  const url = new URL('https://data.alpaca.markets/v2/stocks/bars');
  url.searchParams.set('symbols', options.symbol);
  url.searchParams.set('timeframe', '1Day');
  const feed = options.feed || 'sip';
  const end = new Date(options.end);
  const now = options.now || new Date();
  if (!Number.isFinite(end.getTime())) throw new Error('ALPACA_DATA_PARAMETERS_INVALID: end must be a valid RFC-3339/date value.');
  if (feed === 'sip' && end.getTime() > now.getTime() - 15 * 60 * 1000) throw new Error('ALPACA_SIP_RECENCY_RESTRICTED: Basic historical SIP excludes the latest 15 minutes. Use IEX for explicitly single-venue recent data or a separately entitled SIP plan.');
  url.searchParams.set('feed', feed);
  url.searchParams.set('adjustment', options.adjustment);
  url.searchParams.set('currency', 'USD');
  url.searchParams.set('sort', 'asc');
  url.searchParams.set('limit', '10000');
  url.searchParams.set('start', options.start);
  url.searchParams.set('end', end.toISOString());
  if (options.pageToken) url.searchParams.set('page_token', options.pageToken);
  const response = await fetch(url, {
    headers: { 'APCA-API-KEY-ID': key, 'APCA-API-SECRET-KEY': secret },
    cache: 'no-store',
    signal: options.signal || AbortSignal.timeout(20000),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || typeof body !== 'object') throw new Error(`ALPACA_DATA_REQUEST_FAILED: ${body?.message || `HTTP ${response.status}`}. No feed substitution is allowed.`);
  const rawBars = body.bars?.[options.symbol];
  if (!Array.isArray(rawBars)) throw new Error('ALPACA_DATA_RESPONSE_INVALID: expected bars for exactly the requested symbol.');
  return { bars: rawBars.map(normalizeAlpacaBar), nextPageToken: body.next_page_token || null, raw: body };
}

export async function fetchAlpacaHistoricalDailySnapshot(options: Omit<Parameters<typeof fetchAlpacaHistoricalDailyPage>[0], 'pageToken'> & { maxPages?: number }) {
  const bars: UsBar[] = [];
  const rawResponses: unknown[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < (options.maxPages || 100); page += 1) {
    const result = await fetchAlpacaHistoricalDailyPage({ ...options, pageToken });
    bars.push(...result.bars);
    rawResponses.push(result.raw);
    if (!result.nextPageToken) return { bars, rawResponses };
    if (result.nextPageToken === pageToken) throw new Error('ALPACA_DATA_PAGINATION_INVALID: repeated page token.');
    pageToken = result.nextPageToken;
  }
  throw new Error('ALPACA_DATA_PAGINATION_LIMIT: incomplete snapshot rejected.');
}
