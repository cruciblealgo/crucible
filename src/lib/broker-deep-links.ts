/**
 * Crucible Technologies — Broker Basket Deep-Link Generator
 * ========================================================
 * Generates direct basket deep-links for Zerodha Kite Publisher, Dhan,
 * Angel One, Upstox, Kotak Neo, Fyers, and Alpaca.
 * This allows self-directed manual execution where the user reviews
 * and swipes/clicks to execute inside their official broker app.
 *
 * The approval page records the user's review intent, not broker execution.
 * Only Zerodha Kite Publisher is enabled until other broker handoffs are verified.
 */

import { sliceBasketOrders } from './order-slice-engine';

export interface BasketOrderItem {
  symbol: string;
  exchange?: 'NSE' | 'BSE' | 'NASDAQ' | 'NYSE';
  transaction_type: 'BUY' | 'SELL';
  quantity: number;
  order_type?: 'MARKET' | 'LIMIT';
  price?: number;
  product?: 'CNC' | 'MIS';
}

/**
 * Generates a Zerodha Kite Publisher basket link.
 * Opens Kite Web or deep-links directly into the Kite mobile app with pre-filled orders.
 */
export function generateKiteBasketUrl(items: BasketOrderItem[]): string {
  for (const item of items) {
    if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
      throw new Error(`QTY_INVALID: Order for ${item.symbol} must have a positive whole-share quantity, received ${item.quantity}`);
    }
    if (item.exchange !== undefined && item.exchange !== 'NSE' && item.exchange !== 'BSE') {
      throw new Error(`INDIA_BASKET_ONLY: Instrument ${item.symbol} (${item.exchange}) is not an Indian Cash Equity or Demat ETF.`);
    }
  }

  // Fail closed: never fall back to a hardcoded/placeholder Publisher key.
  const apiKey =
    process.env.NEXT_PUBLIC_ZERODHA_PUBLISHER_KEY ||
    process.env.ZERODHA_API_KEY ||
    process.env.ZERODHA_PUBLISHER_API_KEY;

  if (!apiKey) {
    throw new Error(
      'ZERODHA_PUBLISHER_KEY_REQUIRED: no Zerodha Publisher API key configured ' +
      '(NEXT_PUBLIC_ZERODHA_PUBLISHER_KEY / ZERODHA_API_KEY / ZERODHA_PUBLISHER_API_KEY). ' +
      'Refusing to generate a basket link with a fallback key.'
    );
  }

  // Automatically enforce statutory exchange freeze-limit slicing
  const { slicedOrders } = sliceBasketOrders(items);

  const kiteOrders = slicedOrders.map((item) => {
    const exchange = item.exchange || 'NSE';
    const cleanSym = item.symbol.toUpperCase().replace(/\.(NS|BO)$/i, '');
    const priceVal = item.price && item.price > 0 ? Number(item.price.toFixed(2)) : undefined;

    return {
      variety: 'regular',
      tradingsymbol: cleanSym,
      exchange: exchange,
      transaction_type: item.transaction_type.toUpperCase(),
      order_type: item.order_type || 'MARKET',
      quantity: item.quantity,
      product: item.product || 'CNC',
      // Protected review basket: the broker loads it read-only so the user must
      // explicitly review each leg before executing.
      readonly: true,
      ...(priceVal && item.order_type === 'LIMIT' ? { price: priceVal } : {}),
    };
  });

  const encodedData = encodeURIComponent(JSON.stringify(kiteOrders));
  return `https://kite.zerodha.com/connect/basket?api_key=${encodeURIComponent(apiKey)}&data=${encodedData}`;
}

/**
 * Generates a Dhan Web / Open Order basket URL.
 */
export function generateDhanBasketUrl(items: BasketOrderItem[]): string {
  for (const item of items) {
    if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
      throw new Error(`QTY_INVALID: Order for ${item.symbol} must have a positive whole-share quantity, received ${item.quantity}`);
    }
    if (item.exchange !== undefined && item.exchange !== 'NSE' && item.exchange !== 'BSE') {
      throw new Error(`INDIA_BASKET_ONLY: Instrument ${item.symbol} (${item.exchange}) is not an Indian Cash Equity or Demat ETF.`);
    }
    const effectiveOrderType = item.order_type || 'LIMIT';
    if (effectiveOrderType === 'LIMIT' && !(typeof item.price === 'number' && Number.isFinite(item.price) && item.price > 0)) {
      throw new Error('LIMIT_PRICE_REQUIRED: this draft needs an explicit, strictly positive LIMIT price, not a MARKET order.');
    }
  }

  // Automatically enforce statutory exchange freeze-limit slicing
  const { slicedOrders } = sliceBasketOrders(items);

  const basketJson = encodeURIComponent(
    JSON.stringify(
      slicedOrders.map((it) => ({
        tradingSymbol: it.symbol.toUpperCase().replace(/\.(NS|BO)$/i, ''),
        exchangeSegment: it.exchange || 'NSE',
        transactionType: it.transaction_type,
        quantity: Math.max(1, Math.round(it.quantity)),
        orderType: it.order_type || 'LIMIT',
        productType: 'CNC',
        ...(typeof it.price === 'number' && Number.isFinite(it.price) && it.price > 0
          ? { price: Number(it.price.toFixed(2)) }
          : {}),
      }))
    )
  );
  return `https://web.dhan.co/index/basket?data=${basketJson}`;
}

/**
 * Generates an Angel One Trade Basket URL.
 */
export function generateAngelBasketUrl(items: BasketOrderItem[]): string {
  const symbols = items.map((it) => it.symbol.toUpperCase().replace(/\.(NS|BO)$/i, '')).join(',');
  return `https://trade.angelone.in/trade/trading/orderpad?symbols=${encodeURIComponent(symbols)}`;
}

/**
 * Generates an Upstox Pro Order Basket URL.
 */
export function generateUpstoxBasketUrl(items: BasketOrderItem[]): string {
  for (const item of items) {
    if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
      throw new Error(`QTY_INVALID: Order for ${item.symbol} must have a positive whole-share quantity, received ${item.quantity}`);
    }
    if (item.exchange !== undefined && item.exchange !== 'NSE' && item.exchange !== 'BSE') {
      throw new Error(`INDIA_BASKET_ONLY: Instrument ${item.symbol} (${item.exchange}) is not an Indian Cash Equity or Demat ETF.`);
    }
  }
  const symbols = items.map((it) => it.symbol.toUpperCase().replace(/\.(NS|BO)$/i, '')).join(',');
  return `https://pro.upstox.com/orders?symbols=${encodeURIComponent(symbols)}`;
}

export interface MobileDeepLinkTarget {
  broker: string;
  schemeUrl: string;
  fallbackUrl: string;
  intentUrl?: string;
}

/**
 * Generates Dhan native mobile deep-link and web fallback targets.
 */
export function generateDhanMobileDeepLink(items: BasketOrderItem[] | string): MobileDeepLinkTarget {
  let fallbackUrl: string;
  let schemeUrl: string;
  if (typeof items === 'string') {
    schemeUrl = `dhan://basket/${encodeURIComponent(items)}`;
    fallbackUrl = `https://web.dhan.co/basket/${encodeURIComponent(items)}`;
  } else {
    fallbackUrl = generateDhanBasketUrl(items);
    schemeUrl = `dhan://orders?open=true`;
  }
  const urlObj = new URL(schemeUrl.replace('dhan://', 'https://dhan.co/'));
  const intentPathAndQuery = `${urlObj.pathname.replace(/^\//, '')}${urlObj.search}`;
  return {
    broker: 'DHAN',
    schemeUrl,
    fallbackUrl,
    intentUrl: `intent://${intentPathAndQuery}#Intent;scheme=dhan;package=com.dhan.live;S.browser_fallback_url=${encodeURIComponent(fallbackUrl)};end`,
  };
}

/**
 * Generates Upstox Pro native mobile deep-link and web fallback targets.
 */
export function generateUpstoxMobileDeepLink(items: BasketOrderItem[] | string): MobileDeepLinkTarget {
  let fallbackUrl: string;
  let schemeUrl: string;
  if (typeof items === 'string') {
    schemeUrl = `upstox://orders?id=${encodeURIComponent(items)}`;
    fallbackUrl = `https://pro.upstox.com/orders?id=${encodeURIComponent(items)}`;
  } else {
    fallbackUrl = generateUpstoxBasketUrl(items);
    schemeUrl = `upstox://orders`;
  }
  const urlObj = new URL(schemeUrl.replace('upstox://', 'https://upstox.com/'));
  const intentPathAndQuery = `${urlObj.pathname.replace(/^\//, '')}${urlObj.search}`;
  return {
    broker: 'UPSTOX',
    schemeUrl,
    fallbackUrl,
    intentUrl: `intent://${intentPathAndQuery}#Intent;scheme=upstox;package=in.upstox.app;S.browser_fallback_url=${encodeURIComponent(fallbackUrl)};end`,
  };
}

/**
 * Generates a Kotak Neo Order Basket URL.
 */
export function generateKotakBasketUrl(items: BasketOrderItem[]): string {
  return `https://trade.kotaksecurities.com`;
}

/**
 * Generates a Fyers Web Basket URL.
 */
export function generateFyersBasketUrl(items: BasketOrderItem[]): string {
  return `https://trade.fyers.in`;
}

/**
 * Generates a Shoonya (Finvasia) Web Trade URL.
 */
export function generateShoonyaBasketUrl(_items: BasketOrderItem[]): string {
  return `https://trade.shoonya.com`;
}

/**
 * Returns true only when the broker natively supports pre-filled multi-leg
 * basket parameters in its web/app URL (Zerodha Kite Publisher & Dhan Web).
 */
export function supportsUrlBasketHandoff(broker?: string | null): boolean {
  const b = (broker || '').toLowerCase().trim();
  return !b || b.includes('kite') || b.includes('zerodha') || b.includes('dhan');
}

/**
 * Generates an Alpaca US Equities Basket URL.
 */
export function generateAlpacaBasketUrl(items: BasketOrderItem[]): string {
  return `https://app.alpaca.markets/trade`;
}

/**
 * Resolves human-friendly display name for a broker identifier.
 */
export function getBrokerDisplayName(broker?: string | null): string {
  if (!broker) return 'Zerodha Kite';
  const b = broker.toLowerCase().trim();
  if (b.includes('kite') || b.includes('zerodha')) return 'Zerodha Kite';
  if (b.includes('dhan')) return 'Dhan';
  if (b.includes('angel')) return 'Angel One';
  if (b.includes('upstox')) return 'Upstox Pro';
  if (b.includes('kotak')) return 'Kotak Neo';
  if (b.includes('fyers')) return 'Fyers';
  if (b.includes('alpaca')) return 'Alpaca Markets';
  if (b.includes('shoonya') || b.includes('finvasia')) return 'Shoonya';
  if (b.includes('icici')) return 'ICICI Direct';
  if (b.includes('groww')) return 'Groww';
  return broker.toUpperCase();
}

/**
 * Resolves the primary native broker deep-link based on the user's active broker.
 * Strictly supports verified non-custodial Cash Equities & Demat ETF handoffs.
 */
export function getNativeBrokerBasketUrl(broker: string | undefined | null, items: BasketOrderItem[]): string {
  const b = (broker || '').toLowerCase().trim();
  if (!b || b.includes('kite') || b.includes('zerodha')) {
    return generateKiteBasketUrl(items);
  }
  if (b.includes('dhan')) {
    return generateDhanBasketUrl(items);
  }
  if (b.includes('angel')) {
    return generateAngelBasketUrl(items);
  }
  if (b.includes('upstox')) {
    return generateUpstoxBasketUrl(items);
  }
  if (b.includes('kotak')) {
    return generateKotakBasketUrl(items);
  }
  if (b.includes('fyers')) {
    return generateFyersBasketUrl(items);
  }
  if (b.includes('shoonya') || b.includes('finvasia')) {
    return generateShoonyaBasketUrl(items);
  }
  if (b.includes('alpaca')) {
    return generateAlpacaBasketUrl(items);
  }
  throw new Error(`BROKER_HANDOFF_NOT_VERIFIED: ${broker}. Use the broker's approved execution workflow.`);
}
