/**
 * Crucible Technologies — Institutional Broker Error Code Translator
 * ====================================================================
 * 
 * Pillar VII: The Smallest Details & Micro-Interactions
 * 
 * Automatically intercepts and translates cryptic broker responses (Dhan, Zerodha Kite,
 * Angel One, Upstox, Kotak Neo, Delta Exchange) into clear, diagnostic English
 * paired with direct 1-click remediation actions and deep-links for traders.
 */

export interface TranslatedBrokerError {
  category:
    | 'INSUFFICIENT_MARGIN'
    | 'FREEZE_LIMIT_EXCEEDED'
    | 'TOKEN_EXPIRED'
    | 'INVALID_CREDENTIALS'
    | 'MARKET_CLOSED'
    | 'CIRCUIT_LIMIT'
    | 'INVALID_SECURITY_ID'
    | 'AUTHORIZATION_REQUIRED'
    | 'RATE_LIMIT_EXCEEDED'
    | 'GENERAL_BROKER_REJECTION';
  severity: 'INFO' | 'WARNING' | 'ERROR' | 'CRITICAL';
  title: string;
  userMessage: string;
  suggestedAction: string;
  actionUrl?: string;
  actionButtonLabel?: string;
  shortfallAmountInr?: number;
  retryable: boolean;
  requiresReconnect?: boolean;
  rawError?: string;
}

// Broker Funds & Account deep-links
const BROKER_FUNDS_URLS: Record<string, string> = {
  ZERODHA: 'https://kite.zerodha.com/funds',
  DHAN: 'https://web.dhan.co/funds',
  ANGEL: 'https://trade.angelone.in/funds',
  ANGELONE: 'https://trade.angelone.in/funds',
  UPSTOX: 'https://pro.upstox.com/funds',
  KOTAK: 'https://www.kotaksecurities.com',
  DELTA: 'https://www.delta.exchange/app/wallet',
};

export function translateBrokerError(broker: string, rawResponse: any): TranslatedBrokerError {
  const brokerName = (broker || 'BROKER').toUpperCase();
  let rawStr = '';
  let remarks = '';

  if (typeof rawResponse === 'string') {
    rawStr = rawResponse;
  } else if (rawResponse && typeof rawResponse === 'object') {
    remarks =
      rawResponse.remarks ||
      rawResponse.message ||
      rawResponse.error ||
      rawResponse.description ||
      rawResponse.error_message ||
      '';
    rawStr = `${JSON.stringify(rawResponse)} ${remarks}`;
  }

  const rawLower = rawStr.toLowerCase();

  // 1. SEBI Quantity Freeze Limit Exceeded
  if (['freeze', 'freeze limit', 'exceeds max allowed quantity', 'rms:rule: quantity exceeds', 'max order qty'].some(w => rawLower.includes(w))) {
    return {
      category: 'FREEZE_LIMIT_EXCEEDED',
      severity: 'WARNING',
      title: 'Exchange Order Quantity Freeze Limit Exceeded',
      userMessage: `This order exceeds the statutory NSE freeze limit (e.g., 1,800 for NIFTY, 900 for BANKNIFTY) and was blocked by ${brokerName} RMS.`,
      suggestedAction: "Crucible's Order Slicing Engine will automatically split this order into compliant sub-lots with randomized jitter.",
      actionButtonLabel: 'Enable Auto-Slicing',
      actionUrl: '/settings?tab=risk',
      retryable: true,
      rawError: rawStr.slice(0, 300),
    };
  }

  // 2. Margin & Fund Shortfall
  if (['margin', 'insufficient fund', 'rms:rule', 'balance', 'shortfall', 'short margin', 'buy power exceeded'].some(w => rawLower.includes(w))) {
    const marginMatch = rawStr.match(/(?:rs\.?|inr|shortfall by|shortfall of|margin required)\s*[:=]?\s*([0-9,]+(?:\.[0-9]+)?)/i);
    let shortfallVal: number | undefined = undefined;
    if (marginMatch && marginMatch[1]) {
      shortfallVal = parseFloat(marginMatch[1].replace(/,/g, ''));
    }
    const shortfallText = shortfallVal ? ` (Shortfall: ₹${shortfallVal.toLocaleString('en-IN')})` : '';

    const brokerKey = Object.keys(BROKER_FUNDS_URLS).find(k => brokerName.includes(k));
    const fundsUrl = brokerKey ? BROKER_FUNDS_URLS[brokerKey] : undefined;

    return {
      category: 'INSUFFICIENT_MARGIN',
      severity: 'WARNING',
      title: 'Insufficient Trading Margin / Account Balance',
      userMessage: `Your ${brokerName} account does not have sufficient funds to execute this order${shortfallText}.`,
      suggestedAction: `Deposit funds into your ${brokerName} trading account or reduce your order quantity / leverage in Risk Limits.`,
      actionButtonLabel: fundsUrl ? `Deposit Funds in ${brokerName} ↗` : 'Add Funds',
      actionUrl: fundsUrl,
      shortfallAmountInr: shortfallVal,
      retryable: false,
      rawError: rawStr.slice(0, 300),
    };
  }

  // 3. Token Expired or Unauthorized Session
  if (['token', 'unauthorized', 'expired', 'session', 'invalid token', '401', 'dh-901', 'ag8001'].some(w => rawLower.includes(w))) {
    return {
      category: 'TOKEN_EXPIRED',
      severity: 'CRITICAL',
      title: `${brokerName} Authentication Session Expired`,
      userMessage: `Your daily API access token for ${brokerName} has expired or was revoked. Daily authentication is mandated by SEBI for all algorithmic platforms.`,
      suggestedAction: `Head to Settings -> Brokers in Crucible and renew your ${brokerName} session in 1 click.`,
      actionButtonLabel: `Re-authenticate ${brokerName}`,
      actionUrl: '/settings?tab=brokers',
      retryable: false,
      requiresReconnect: true,
      rawError: rawStr.slice(0, 300),
    };
  }

  // 4. Market Closed / Trading Hours
  if (['market closed', 'outside trading hours', 'amo', 'timing', 'market is closed', 'session closed'].some(w => rawLower.includes(w))) {
    const isCrypto = ['DELTA', 'BINANCE', 'BYBIT', 'COINDCX'].some(b => brokerName.includes(b));
    const isMcx = ['mcx', 'crude', 'gold', 'silver', 'naturalgas', 'commodity'].some(w => rawLower.includes(w));

    let title = 'NSE / BSE Stock Market is Currently Closed';
    let msg = 'NSE / BSE regular trading hours are 9:15 AM to 3:30 PM IST on open exchange days.';
    let action = 'Your orders will resume automatically at 9:15 AM on the next trading session. Switch to Paper Mode to test without market hours restrictions.';

    if (isCrypto) {
      title = 'Crypto Exchange Under Maintenance';
      msg = 'Crypto derivatives trade 24/7/365. The exchange is currently running brief scheduled engine maintenance.';
      action = 'Execution will resume once the exchange completes maintenance.';
    } else if (isMcx) {
      title = 'MCX Commodity Market Closed';
      msg = 'MCX Commodity trading hours are 9:00 AM to 11:30 PM IST. The market is currently closed.';
      action = 'Execution will resume when MCX opens at 9:00 AM IST.';
    }

    return {
      category: 'MARKET_CLOSED',
      severity: 'INFO',
      title,
      userMessage: msg,
      suggestedAction: action,
      actionButtonLabel: 'Switch to Paper Mode',
      actionUrl: '/dashboard/bots?mode=paper',
      retryable: false,
      rawError: rawStr.slice(0, 300),
    };
  }

  // 5. Circuit Limit / Price Band Rejection
  if (['circuit', 'price band', 'limit reached', 'execution band', 'ab1004', 'outside range'].some(w => rawLower.includes(w))) {
    return {
      category: 'CIRCUIT_LIMIT',
      severity: 'WARNING',
      title: 'Order Price Outside Broker Operating Band',
      userMessage: `The requested order price is hitting an exchange circuit breaker or is outside ${brokerName}'s allowable price operating band.`,
      suggestedAction: 'Wait for the exchange volatility band to widen or switch from Limit to Market order type.',
      actionButtonLabel: 'Review Order Parameters',
      retryable: true,
      rawError: rawStr.slice(0, 300),
    };
  }

  // 6. CDSL T-PIN / DDPI Authorization Required
  if (['tpin', 't-pin', 'ddpi', 'poa', 'edis', 'demat auth'].some(w => rawLower.includes(w))) {
    return {
      category: 'AUTHORIZATION_REQUIRED',
      severity: 'WARNING',
      title: 'CDSL Demat Delivery Authorization Required',
      userMessage: `Your ${brokerName} account requires CDSL eDIS T-PIN verification or active DDPI to execute sell orders.`,
      suggestedAction: `Log in to your ${brokerName} app to authorize holdings with your CDSL T-PIN or enable DDPI for seamless automated execution.`,
      actionButtonLabel: 'Authorize Holdings (CDSL) ↗',
      actionUrl: 'https://edis.cdslindia.com',
      retryable: false,
      rawError: rawStr.slice(0, 300),
    };
  }

  // 7. Rate Limit Exceeded
  if (['rate limit', 'too many requests', '429', 'throttle'].some(w => rawLower.includes(w))) {
    return {
      category: 'RATE_LIMIT_EXCEEDED',
      severity: 'WARNING',
      title: `${brokerName} API Rate Limit Throttled`,
      userMessage: `${brokerName} is temporarily throttling requests due to exchange API rate limits.`,
      suggestedAction: "Crucible's exponential backoff engine is automatically queueing and retrying your request.",
      retryable: true,
      rawError: rawStr.slice(0, 300),
    };
  }

  // 8. Invalid Security ID / Symbol Lookup
  if (['security_id', 'security id', 'invalid symbol', 'instrument not found', 'invalid scrip'].some(w => rawLower.includes(w))) {
    return {
      category: 'INVALID_SECURITY_ID',
      severity: 'ERROR',
      title: 'Unrecognized Exchange Instrument ID',
      userMessage: `The instrument token or security ID was not recognized by ${brokerName}'s OMS.`,
      suggestedAction: 'Crucible has queued this asset for automatic master contract re-indexing.',
      retryable: false,
      rawError: rawStr.slice(0, 300),
    };
  }

  // 9. Generic Broker Rejection
  return {
    category: 'GENERAL_BROKER_REJECTION',
    severity: 'ERROR',
    title: `${brokerName} Order Execution Rejection`,
    userMessage: `${brokerName} rejected the order: ${remarks || rawStr.slice(0, 120)}`,
    suggestedAction: `Review your order parameters or check your ${brokerName} trading terminal order book.`,
    actionButtonLabel: 'Open Risk Settings',
    actionUrl: '/settings?tab=risk',
    retryable: false,
    rawError: rawStr.slice(0, 300),
  };
}
