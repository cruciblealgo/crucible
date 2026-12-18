export interface BrokerDeveloperCredentials {
  apiKey: string;
  apiSecret?: string;
  vendorCode?: string;
  imei?: string;
  passphrase?: string;
}

function credential(apiKey: string | undefined, apiSecret?: string): BrokerDeveloperCredentials | null {
  if (!apiKey || apiKey.startsWith('crucible_')) return null;
  return { apiKey, apiSecret };
}

/**
 * Resolve platform developer credentials exclusively from the server environment.
 * Legacy JSON credential files are deliberately never read or written. Operators
 * must provision and rotate these values through their deployment secret manager.
 */
export function getBrokerDeveloperCredentials(brokerCode: string): BrokerDeveloperCredentials | null {
  switch (brokerCode.toUpperCase()) {
    case 'ZERODHA':
      return credential(process.env.ZERODHA_API_KEY, process.env.ZERODHA_API_SECRET);
    case 'UPSTOX':
      return credential(process.env.UPSTOX_CLIENT_ID, process.env.UPSTOX_CLIENT_SECRET);
    case 'FYERS':
      return credential(process.env.FYERS_APP_ID, process.env.FYERS_SECRET_KEY);
    case 'ANGELONE':
      return credential(process.env.ANGELONE_API_KEY, process.env.ANGELONE_API_SECRET);
    case 'DHAN':
      return credential(process.env.DHAN_CLIENT_ID, process.env.DHAN_CLIENT_SECRET);
    case 'KOTAK_NEO':
      return credential(process.env.KOTAK_NEO_CONSUMER_KEY, process.env.KOTAK_NEO_CONSUMER_SECRET);
    case 'GROWW':
      return credential(process.env.GROWW_CLIENT_ID, process.env.GROWW_CLIENT_SECRET);
    case 'SHOONYA': {
      const vendorCode = process.env.SHOONYA_VENDOR_CODE;
      const apiKey = process.env.SHOONYA_API_KEY;
      if (!vendorCode || !apiKey || vendorCode.startsWith('CRUCIBLE_')) return null;
      return { apiKey, vendorCode, imei: process.env.SHOONYA_IMEI };
    }
    case 'DELTA_EXCHANGE':
      return credential(process.env.DELTA_API_KEY, process.env.DELTA_API_SECRET);
    case 'ALPACA':
      return credential(process.env.ALPACA_OAUTH_CLIENT_ID, process.env.ALPACA_OAUTH_CLIENT_SECRET);
    case 'SCHWAB':
      return credential(process.env.SCHWAB_CLIENT_ID, process.env.SCHWAB_CLIENT_SECRET);
    case 'TRADIER':
      return credential(process.env.TRADIER_OAUTH_CLIENT_ID, process.env.TRADIER_OAUTH_CLIENT_SECRET);
    case 'IBKR':
      return credential(process.env.IBKR_OAUTH_CLIENT_ID || process.env.IBKR_CONSUMER_KEY, process.env.IBKR_OAUTH_PRIVATE_KEY);
    case 'BINANCE':
      return credential(process.env.BINANCE_API_KEY, process.env.BINANCE_API_SECRET);
    case 'COINDCX':
      return credential(process.env.COINDCX_API_KEY, process.env.COINDCX_API_SECRET);
    case 'BYBIT':
      return credential(process.env.BYBIT_API_KEY, process.env.BYBIT_API_SECRET);
    case 'OKX':
      return credential(process.env.OKX_API_KEY, process.env.OKX_API_SECRET);
    default:
      return null;
  }
}
