import { credentialVault, BrokerCredentials } from './credential-vault';
import { secureLog } from './secure-logger';
import { getBrokerDeveloperCredentials } from './broker-credentials-store';
import { generateTOTP as rfcGenerateTOTP } from './broker-totp-engine';
import { authenticateKotakNeo } from './kotak-neo-auth';
import {
  SCHWAB_ACCESS_TOKEN_TTL_SECONDS,
  SCHWAB_REFRESH_TOKEN_TTL_SECONDS,
  SCHWAB_TOKEN_REFRESH_WINDOW_MS,
} from './broker-oauth-config';

export type BrokerName = 
  | 'DHAN' 
  | 'FYERS' 
  | 'SHOONYA' 
  | 'ANGELONE' 
  | 'UPSTOX' 
  | 'KOTAK' 
  | 'KOTAK_NEO'
  | 'ZERODHA' 
  | 'GROWW'
  | 'SCHWAB'
  | 'ALICE_BLUE'
  | 'ICICI_DIRECT'
  | 'FIVE_PAISA'
  | 'HDFC_SKY'
  | 'IIFL'
  | 'DELTA_EXCHANGE'
  | 'INDmoney';

export interface TokenRefreshResult {
  success: boolean;
  accessToken?: string;
  refreshToken?: string;
  tokenExpiry?: Date;
  /** Absolute expiry of the rotated refresh token (Schwab rotates daily). */
  refreshTokenExpiry?: Date;
  error?: string;
}

export interface BrokerAuthConfig {
  name: BrokerName;
  requiresDailyRefresh: boolean;
  refreshEndpoint: string;
  tokenExpiryHours: number;
  supportsRefreshToken: boolean;
}

const BROKER_AUTH_CONFIGS: Record<BrokerName, BrokerAuthConfig> = {
  DHAN: {
    name: 'DHAN',
    requiresDailyRefresh: true,
    refreshEndpoint: 'https://api.dhan.co/v2/RenewToken',
    tokenExpiryHours: 24,
    supportsRefreshToken: true,
  },
  FYERS: {
    name: 'FYERS',
    requiresDailyRefresh: true,
    refreshEndpoint: 'https://api-t1.fyers.in/api/v3/validate-authcode',
    tokenExpiryHours: 24,
    supportsRefreshToken: false,
  },
  SHOONYA: {
    name: 'SHOONYA',
    requiresDailyRefresh: true,
    refreshEndpoint: 'https://api.shoonya.com/NorenWClientTP/QuickAuth',
    tokenExpiryHours: 24,
    supportsRefreshToken: false,
  },
  ANGELONE: {
    name: 'ANGELONE',
    requiresDailyRefresh: true,
    refreshEndpoint: 'https://apiconnect.angelbroking.com/rest/auth/angelbroking/user/v1/loginByPassword',
    tokenExpiryHours: 24,
    supportsRefreshToken: true,
  },
  UPSTOX: {
    name: 'UPSTOX',
    requiresDailyRefresh: true,
    refreshEndpoint: 'https://api.upstox.com/v2/login/authorization/token',
    tokenExpiryHours: 24,
    supportsRefreshToken: false,
  },
  KOTAK: {
    name: 'KOTAK',
    requiresDailyRefresh: true,
    refreshEndpoint: 'https://gw-napi.kotaksecurities.com/Orders/2.0/quick/user/profile',
    tokenExpiryHours: 24,
    supportsRefreshToken: false,
  },
  KOTAK_NEO: {
    name: 'KOTAK_NEO',
    requiresDailyRefresh: true,
    refreshEndpoint: 'https://gw-napi.kotaksecurities.com/Orders/2.0/quick/user/profile',
    tokenExpiryHours: 24,
    supportsRefreshToken: false,
  },
  ZERODHA: {
    name: 'ZERODHA',
    requiresDailyRefresh: true,
    refreshEndpoint: 'https://api.kite.trade/session/token',
    tokenExpiryHours: 24,
    supportsRefreshToken: false,
  },
  GROWW: {
    name: 'GROWW',
    requiresDailyRefresh: true,
    refreshEndpoint: 'https://api.groww.in/v1/user/profile',
    tokenExpiryHours: 24,
    supportsRefreshToken: false,
  },
  SCHWAB: {
    name: 'SCHWAB',
    // Schwab access tokens are valid for 30 minutes and are refreshed with a
    // rotating refresh token that is valid for 7 days.
    requiresDailyRefresh: true,
    refreshEndpoint: 'https://api.schwabapi.com/v1/oauth/token',
    tokenExpiryHours: SCHWAB_ACCESS_TOKEN_TTL_SECONDS / 3600,
    supportsRefreshToken: true,
  },
  ALICE_BLUE: {
    name: 'ALICE_BLUE',
    requiresDailyRefresh: true,
    refreshEndpoint: 'https://ant.aliceblueonline.com/rest/AliceBlueAPIService/api/customer/getProfile',
    tokenExpiryHours: 24,
    supportsRefreshToken: false,
  },
  ICICI_DIRECT: {
    name: 'ICICI_DIRECT',
    requiresDailyRefresh: true,
    refreshEndpoint: 'https://api.icicidirect.com/breezeapi/api/v1/customerdetails',
    tokenExpiryHours: 24,
    supportsRefreshToken: false,
  },
  FIVE_PAISA: {
    name: 'FIVE_PAISA',
    requiresDailyRefresh: true,
    refreshEndpoint: 'https://Openapi.5paisa.com/VendorsAPI/Service1.svc',
    tokenExpiryHours: 24,
    supportsRefreshToken: false,
  },
  HDFC_SKY: {
    name: 'HDFC_SKY',
    requiresDailyRefresh: true,
    refreshEndpoint: 'https://api.hdfcsky.com/v1',
    tokenExpiryHours: 24,
    supportsRefreshToken: false,
  },
  IIFL: {
    name: 'IIFL',
    requiresDailyRefresh: true,
    refreshEndpoint: 'https://ttblaze.iifl.com/interactive',
    tokenExpiryHours: 24,
    supportsRefreshToken: false,
  },
  DELTA_EXCHANGE: {
    name: 'DELTA_EXCHANGE',
    requiresDailyRefresh: false,
    refreshEndpoint: '',
    tokenExpiryHours: 24 * 365,
    supportsRefreshToken: false,
  },
  INDmoney: {
    name: 'INDmoney',
    requiresDailyRefresh: false,
    refreshEndpoint: '',
    tokenExpiryHours: 24 * 30,
    supportsRefreshToken: false,
  },
};

export class BrokerTokenManager {
  private vault = credentialVault;

  getConfig(brokerName: BrokerName): BrokerAuthConfig {
    return BROKER_AUTH_CONFIGS[brokerName] || {
      name: brokerName,
      requiresDailyRefresh: true,
      refreshEndpoint: '',
      tokenExpiryHours: 24,
      supportsRefreshToken: false,
    };
  }

  async refreshToken(userId: string, brokerName: BrokerName): Promise<TokenRefreshResult> {
    const config = this.getConfig(brokerName);
    
    if (!config.requiresDailyRefresh) {
      return { success: true, error: 'Broker does not require daily refresh' };
    }

    const account = await this.vault.getAccount(userId, brokerName);
    if (!account) {
      return { success: false, error: 'Broker account not found' };
    }

    try {
      let result: TokenRefreshResult;

      switch (brokerName) {
        case 'DHAN':
          result = await this.refreshDhan(account);
          break;
        case 'ANGELONE':
          result = await this.refreshAngelOne(account);
          break;
        case 'FYERS':
          result = await this.refreshFyers(account);
          break;
        case 'SHOONYA':
          result = await this.refreshShoonya(account);
          break;
        case 'UPSTOX':
          result = await this.refreshUpstox(account);
          break;
        case 'KOTAK':
        case 'KOTAK_NEO':
          result = await this.refreshKotak(account);
          break;
        case 'ZERODHA':
          result = await this.refreshZerodha(account);
          break;
        case 'SCHWAB':
          result = await this.refreshSchwab(account);
          break;
        default:
          return { success: false, error: `No refresh implementation for ${brokerName}` };
      }

      if (result.success && result.accessToken && result.tokenExpiry) {
        await this.vault.updateAccessToken(
          userId,
          brokerName,
          result.accessToken,
          result.tokenExpiry,
          result.refreshToken,
          result.refreshTokenExpiry
            ? { refreshTokenExpiry: result.refreshTokenExpiry }
            : undefined,
        );
        await this.vault.recordRefreshSuccess(userId, brokerName);
        secureLog.info('Token refreshed successfully', { broker: brokerName, userId });
      } else {
        await this.vault.recordRefreshFailure(userId, brokerName);
        secureLog.warn('Token refresh failed', { broker: brokerName, userId, error: result.error });
      }

      return result;
    } catch (error) {
      await this.vault.recordRefreshFailure(userId, brokerName);
      const err = error as Error;
      secureLog.error('Token refresh exception', { broker: brokerName, userId, error: err.message });
      return { success: false, error: err.message };
    }
  }

  private async refreshAngelOne(account: Awaited<ReturnType<typeof credentialVault.getAccount>>): Promise<TokenRefreshResult> {
    if (!account) return { success: false, error: 'Account not found' };
    const creds = await this.vault.decryptCredentials(account);
    
    const { api_key, client_code, totp_secret, mpin } = creds;
    if (!api_key || !client_code || !totp_secret || !mpin) {
      return { success: false, error: 'Missing required Angel One credentials' };
    }

    const totp = this.generateTOTP(totp_secret);
    const response = await fetch('https://apiconnect.angelbroking.com/rest/auth/angelbroking/user/v1/loginByPassword', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-PrivateKey': api_key,
        'Accept': 'application/json',
        'X-SourceID': 'WEB',
        'X-ClientLocalIP': '127.0.0.1',
        'X-ClientPublicIP': '127.0.0.1',
        'X-MACAddress': '00:00:00:00:00:00',
        'X-UserType': 'USER',
      },
      body: JSON.stringify({
        clientcode: client_code,
        password: mpin,
        totp: totp,
      }),
    });

    const data = await response.json();
    if (!response.ok || data.status !== true) {
      return { success: false, error: data.message || 'Angel One login failed' };
    }

    const tokenExpiry = new Date(Date.now() + 23 * 60 * 60 * 1000);
    return {
      success: true,
      accessToken: data.data.jwtToken,
      refreshToken: data.data.refreshToken,
      tokenExpiry,
    };
  }

  private async refreshFyers(account: Awaited<ReturnType<typeof credentialVault.getAccount>>): Promise<TokenRefreshResult> {
    if (!account) return { success: false, error: 'Account not found' };
    const creds = await this.vault.decryptCredentials(account);
    const devCreds = getBrokerDeveloperCredentials('FYERS');

    const appId = creds.client_id || creds.api_key || devCreds?.apiKey;
    const secretKey = creds.client_secret || creds.api_secret || devCreds?.apiSecret;
    const refreshToken = creds.refresh_token;
    const pin = creds.pin || creds.mpin;

    if (!appId || !secretKey) {
      return { success: false, error: 'Missing Fyers App ID or Secret Key' };
    }

    if (!refreshToken || !pin) {
      return {
        success: false,
        error: 'Fyers requires 1-click OAuth login or valid 15-day refresh token with account PIN for headless renewal',
      };
    }

    try {
      const appIdHash = this.sha256(`${appId}:${secretKey}`);
      const response = await fetch('https://api-t1.fyers.in/api/v3/validate-refresh-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'refresh_token',
          appIdHash: appIdHash,
          refresh_token: refreshToken,
          pin: pin,
        }),
      });

      const data = await response.json();
      if (response.ok && data.s === 'ok' && data.access_token) {
        const tokenExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);
        return {
          success: true,
          accessToken: data.access_token,
          tokenExpiry,
        };
      } else {
        return { success: false, error: data.message || 'Fyers refresh token validation failed' };
      }
    } catch (err: any) {
      return { success: false, error: `Fyers refresh exception: ${err.message}` };
    }
  }

  private async refreshShoonya(account: Awaited<ReturnType<typeof credentialVault.getAccount>>): Promise<TokenRefreshResult> {
    if (!account) return { success: false, error: 'Account not found' };
    const creds = await this.vault.decryptCredentials(account);
    
    const { user_id, password, vendor_code, api_secret, imei, totp_secret } = creds;
    if (!user_id || !password || !vendor_code || !api_secret || !imei) {
      return { success: false, error: 'Missing required Shoonya credentials' };
    }

    const appKey = this.sha256(`${user_id}:${api_secret}`);
    const factor2 = totp_secret ? this.generateTOTP(totp_secret) : '';

    const response = await fetch('https://api.shoonya.com/NorenWClientTP/QuickAuth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uid: user_id,
        pwd: password,
        factor2: factor2,
        vc: vendor_code,
        appkey: appKey,
        imei: imei,
      }),
    });

    const data = await response.json();
    if (data.stat !== 'Ok') {
      return { success: false, error: data.emsg || 'Shoonya auth failed' };
    }

    const tokenExpiry = new Date(Date.now() + 23 * 60 * 60 * 1000);
    return {
      success: true,
      accessToken: data.susertoken,
      tokenExpiry,
    };
  }

  private async refreshUpstox(account: Awaited<ReturnType<typeof credentialVault.getAccount>>): Promise<TokenRefreshResult> {
    if (!account) return { success: false, error: 'Account not found' };
    const creds = await this.vault.decryptCredentials(account);
    
    const { api_key, api_secret, redirect_uri } = creds;
    if (!api_key || !api_secret || !redirect_uri) {
      return { success: false, error: 'Missing required Upstox credentials' };
    }

    return { success: false, error: 'Upstox requires manual OAuth flow - implement PKCE authorization code exchange' };
  }

  private async refreshKotak(account: Awaited<ReturnType<typeof credentialVault.getAccount>>): Promise<TokenRefreshResult> {
    if (!account) return { success: false, error: 'Account not found' };
    const creds = await this.vault.decryptCredentials(account);
    
    const { consumer_key, consumer_secret, mobile_number, mpin, totp_secret, client_code, client_id, api_key } = creds;
    const resolvedMobile = mobile_number || (account.broker_metadata?.mobile_number as string);
    const resolvedUcc = client_code || client_id || (account.broker_metadata?.ucc as string) || account.account_id;
    const devCreds = getBrokerDeveloperCredentials('KOTAK_NEO');
    const resolvedConsumerKey = consumer_key || api_key || devCreds?.apiKey || process.env.KOTAK_NEO_CONSUMER_KEY || '';

    if (!resolvedMobile || !resolvedUcc || !mpin || !totp_secret || !resolvedConsumerKey) {
      return {
        success: false,
        error: 'Missing required Kotak credentials for headless auto-refresh (requires Consumer Key, Mobile Number, UCC, MPIN, and TOTP Secret Key)',
      };
    }

    try {
      const result = await authenticateKotakNeo({
        consumerKey: resolvedConsumerKey,
        mobileNumber: resolvedMobile,
        ucc: resolvedUcc,
        mpin,
        totpOrSecret: totp_secret,
      });

      if (!result.success) {
        return { success: false, error: result.error || 'Kotak Neo auto-refresh rejected by broker' };
      }

      return {
        success: true,
        accessToken: result.token,
        tokenExpiry: new Date(Date.now() + 24 * 60 * 60 * 1000),
      };
    } catch (err: any) {
      return { success: false, error: `Kotak refresh error: ${err.message}` };
    }
  }

  private async refreshZerodha(account: Awaited<ReturnType<typeof credentialVault.getAccount>>): Promise<TokenRefreshResult> {
    if (!account) return { success: false, error: 'Account not found' };
    const creds = await this.vault.decryptCredentials(account);
    
    const { api_key, api_secret, request_token } = creds;
    if (!api_key || !api_secret || !request_token) {
      return { success: false, error: 'Missing required Zerodha credentials' };
    }

    const checksum = this.sha256(`${api_key}${request_token}${api_secret}`);
    const response = await fetch('https://api.kite.trade/session/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-Kite-Version': '3',
      },
      body: new URLSearchParams({
        api_key: api_key,
        request_token: request_token,
        checksum: checksum,
      }),
    });

    const data = await response.json();
    if (data.status !== 'success') {
      return { success: false, error: data.message || 'Zerodha token exchange failed' };
    }

    const tokenExpiry = new Date();
    tokenExpiry.setHours(23, 59, 59, 999);
    return {
      success: true,
      accessToken: data.data.access_token,
      tokenExpiry,
    };
  }

  private async refreshDhan(account: Awaited<ReturnType<typeof credentialVault.getAccount>>): Promise<TokenRefreshResult> {
    if (!account) return { success: false, error: 'Account not found' };
    const creds = await this.vault.decryptCredentials(account);
    const { access_token, client_id } = creds;
    const resolvedClientId = client_id || account.account_id || '';
    const currentToken = access_token;

    if (!currentToken || !resolvedClientId) {
      return { success: false, error: 'Missing user Dhan access token or client ID for renewal' };
    }

    try {
      const response = await fetch('https://api.dhan.co/v2/RenewToken', {
        method: 'GET',
        headers: {
          'access-token': currentToken,
          'dhanClientId': resolvedClientId,
          'Accept': 'application/json',
        },
      });

      const data = await response.json();
      if (response.ok && data.token) {
        const tokenExpiry = data.expiryTime ? new Date(data.expiryTime) : new Date(Date.now() + 24 * 60 * 60 * 1000);
        return {
          success: true,
          accessToken: data.token,
          tokenExpiry,
        };
      } else {
        return { success: false, error: data.remarks || data.message || 'Dhan token renewal failed' };
      }
    } catch (err: any) {
      return { success: false, error: `Dhan renewal exception: ${err.message}` };
    }
  }


  /**
   * Refreshes the Schwab access token with the stored refresh token.
   *
   * Schwab rotates the refresh token on every refresh, so the rotated token is
   * returned to the caller and persisted back into the encrypted credential
   * vault by `refreshToken`.
   */
  private async refreshSchwab(account: Awaited<ReturnType<typeof credentialVault.getAccount>>): Promise<TokenRefreshResult> {
    if (!account) return { success: false, error: 'Account not found' };
    const creds = await this.vault.decryptCredentials(account);
    const devCreds = getBrokerDeveloperCredentials('SCHWAB');
    const clientId = creds.client_id || devCreds?.apiKey || process.env.SCHWAB_CLIENT_ID;
    const clientSecret = creds.client_secret || devCreds?.apiSecret || process.env.SCHWAB_CLIENT_SECRET;
    const refreshToken = creds.refresh_token;

    if (!clientId || !clientSecret) {
      return { success: false, error: 'Missing Schwab client ID or client secret' };
    }
    if (!refreshToken) {
      return { success: false, error: 'Missing Schwab refresh token. Reconnect your Schwab account.' };
    }

    const refreshExpiryRaw = account.broker_metadata?.refresh_token_expires_at;
    if (refreshExpiryRaw) {
      const refreshExpiry = Date.parse(String(refreshExpiryRaw));
      if (Number.isFinite(refreshExpiry) && refreshExpiry <= Date.now()) {
        return { success: false, error: 'Schwab refresh token expired. Reconnect your Schwab account.' };
      }
    }

    try {
      const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
      const response = await fetch('https://api.schwabapi.com/v1/oauth/token', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
        }),
        signal: AbortSignal.timeout(15000),
        cache: 'no-store',
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.access_token) {
        return {
          success: false,
          error: data.error_description || data.message || `Schwab token refresh failed (${response.status})`,
        };
      }

      const accessTokenTtlSeconds = Math.min(
        Number(data.expires_in) || SCHWAB_ACCESS_TOKEN_TTL_SECONDS,
        SCHWAB_ACCESS_TOKEN_TTL_SECONDS,
      );
      const refreshTokenTtlSeconds = Math.min(
        Number(data.refresh_token_expires_in) || SCHWAB_REFRESH_TOKEN_TTL_SECONDS,
        SCHWAB_REFRESH_TOKEN_TTL_SECONDS,
      );
      const now = Date.now();
      const rotatedRefreshToken = typeof data.refresh_token === 'string' && data.refresh_token
        ? data.refresh_token
        : refreshToken;

      return {
        success: true,
        accessToken: String(data.access_token),
        refreshToken: rotatedRefreshToken,
        tokenExpiry: new Date(now + accessTokenTtlSeconds * 1000),
        refreshTokenExpiry: new Date(now + refreshTokenTtlSeconds * 1000),
      };
    } catch (err: any) {
      return { success: false, error: `Schwab refresh exception: ${err.message}` };
    }
  }

  private generateTOTP(secret: string): string {
    return rfcGenerateTOTP(secret);
  }

  private sha256(data: string): string {
    return require('crypto').createHash('sha256').update(data).digest('hex');
  }

  /**
   * Ensures a broker access token is usable for the next request.
   *
   * The token is refreshed when it has expired or when it expires within the
   * supplied window (two minutes for Schwab's 30-minute access token). The
   * rotated token is persisted back into the encrypted credential vault by
   * `refreshToken`.
   */
  async ensureFreshToken(
    userId: string,
    brokerName: BrokerName,
    options: { withinMs?: number } = {},
  ): Promise<TokenRefreshResult> {
    const withinMs = options.withinMs ?? SCHWAB_TOKEN_REFRESH_WINDOW_MS;
    const account = await this.vault.getAccount(userId, brokerName);
    if (!account) {
      return { success: false, error: 'Broker account not found' };
    }

    const expiryMs = account.token_expiry ? new Date(account.token_expiry).getTime() : Number.NaN;
    // A missing expiry is treated as expired: OAuth access tokens are short
    // lived and must never be used past their broker-issued lifetime.
    if (Number.isFinite(expiryMs) && expiryMs - Date.now() > withinMs) {
      return { success: true, error: 'Token is still valid' };
    }

    return this.refreshToken(userId, brokerName);
  }

  async refreshAllExpiringTokens(): Promise<Record<string, TokenRefreshResult>> {
    const accounts = await this.vault.getAccountsNeedingRefresh();
    const results: Record<string, TokenRefreshResult> = {};

    for (const account of accounts) {
      const key = `${account.user_id}:${account.broker_name}`;
      // Schwab access tokens are valid for 30 minutes and are refreshed only
      // inside the two-minute expiry window (or once already expired).
      if (account.broker_name.toUpperCase() === 'SCHWAB') {
        const expiryMs = account.token_expiry ? new Date(account.token_expiry).getTime() : Number.NaN;
        if (Number.isFinite(expiryMs) && expiryMs - Date.now() > SCHWAB_TOKEN_REFRESH_WINDOW_MS) continue;
      }
      results[key] = await this.refreshToken(account.user_id, account.broker_name as BrokerName);
    }

    return results;
  }
}

export const brokerTokenManager = new BrokerTokenManager();