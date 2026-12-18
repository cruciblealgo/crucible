import { generateTOTP } from './broker-totp-engine';

export interface KotakAuthParams {
  consumerKey: string;
  mobileNumber: string;
  ucc: string;
  mpin: string;
  totpOrSecret: string;
}

export interface KotakAuthResult {
  success: boolean;
  token?: string;
  sid?: string;
  baseUrl?: string;
  consumer_key?: string;
  error?: string;
}

const KOTAK_LOGIN_BASE = 'https://mis.kotaksecurities.com/login/1.0';

/**
 * Pure TypeScript Kotak Neo API v2 2-step TOTP + MPIN authentication.
 * Safe for AWS Amplify / Node.js serverless runtimes without Python child processes.
 */
export async function authenticateKotakNeo(params: KotakAuthParams): Promise<KotakAuthResult> {
  const consumerKey = (params.consumerKey || process.env.KOTAK_NEO_CONSUMER_KEY || '').trim();
  const mobileNumber = params.mobileNumber.trim();
  const ucc = params.ucc.trim().toUpperCase();
  const mpin = params.mpin.trim();
  const totpInput = params.totpOrSecret.trim();

  if (!consumerKey) {
    return {
      success: false,
      error: 'Kotak Neo Consumer Key is required (provide in form or set KOTAK_NEO_CONSUMER_KEY).',
    };
  }
  if (!mobileNumber || !ucc || !mpin) {
    return {
      success: false,
      error: 'Missing required fields: Registered Mobile Number, UCC, and 6-digit MPIN are mandatory.',
    };
  }

  let currentTotp = totpInput;
  if (totpInput.length > 6) {
    const cleanSecret = totpInput.replace(/[\s-]/g, '').toUpperCase();
    currentTotp = generateTOTP(cleanSecret);
  }
  if (!/^\d{6}$/.test(currentTotp)) {
    return {
      success: false,
      error: 'Invalid TOTP. Provide an active 6-digit TOTP code or your Base32 TOTP secret.',
    };
  }

  // Step 1: TOTP Login
  const loginRes = await fetch(`${KOTAK_LOGIN_BASE}/tradeApiLogin`, {
    method: 'POST',
    headers: {
      Authorization: consumerKey,
      'neo-fin-key': 'neotradeapi',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      mobileNumber,
      ucc,
      totp: currentTotp,
    }),
  });

  const loginJson = await loginRes.json().catch(() => ({} as Record<string, any>));
  if (!loginRes.ok || loginJson.error || loginJson.Error) {
    const errMsg = loginJson.error?.message || loginJson.Error || loginJson.message || `Kotak TOTP login failed (${loginRes.status})`;
    return { success: false, error: String(errMsg) };
  }

  const viewToken = loginJson.data?.token;
  const viewSid = loginJson.data?.sid;
  if (!viewToken || !viewSid) {
    return { success: false, error: 'Kotak Neo TOTP login did not return view token/sid.' };
  }

  // Step 2: MPIN Validate
  const valRes = await fetch(`${KOTAK_LOGIN_BASE}/tradeApiValidate`, {
    method: 'POST',
    headers: {
      Authorization: consumerKey,
      sid: viewSid,
      Auth: viewToken,
      'neo-fin-key': 'neotradeapi',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ mpin }),
  });

  const valJson = await valRes.json().catch(() => ({} as Record<string, any>));
  if (!valRes.ok || valJson.error || valJson.Error) {
    const errMsg = valJson.error?.message || valJson.Error || valJson.message || `Kotak MPIN validation failed (${valRes.status})`;
    return { success: false, error: String(errMsg) };
  }

  const tradingToken = valJson.data?.token;
  if (!tradingToken) {
    return { success: false, error: 'Kotak Neo MPIN validation did not return trading token.' };
  }

  return {
    success: true,
    token: tradingToken,
    sid: valJson.data?.sid || viewSid,
    baseUrl: valJson.data?.baseUrl,
    consumer_key: consumerKey,
  };
}
