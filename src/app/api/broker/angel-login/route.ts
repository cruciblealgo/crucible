import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { credentialVault } from '@/lib/credential-vault';
import { getBrokerDeveloperCredentials } from '@/lib/broker-credentials-store';
import { enforce2FAForBrokerAccess } from '@/lib/auth-2fa-guard';
import crypto from 'crypto';

export const dynamic = 'force-dynamic';

function generateTOTP(secret: string): string {
  const cleanSecret = secret.replace(/\s+/g, '').replace(/-/g, '').toUpperCase();
  const timeStep = Math.floor(Date.now() / 1000 / 30);
  const timeBuffer = Buffer.alloc(8);
  timeBuffer.writeUInt32BE(timeStep, 4);

  // Decode Base32
  const base32Chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < cleanSecret.length; i++) {
    const val = base32Chars.indexOf(cleanSecret.charAt(i));
    if (val === -1) continue;
    value = (value << 5) | val;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  const hmac = crypto.createHmac('sha1', Buffer.from(bytes));
  hmac.update(timeBuffer);
  const hash = hmac.digest();
  const offset = hash[hash.length - 1] & 0xf;
  const code =
    ((hash[offset] & 0x7f) << 24) |
    ((hash[offset + 1] & 0xff) << 16) |
    ((hash[offset + 2] & 0xff) << 8) |
    (hash[offset + 3] & 0xff);
  return (code % 1000000).toString().padStart(6, '0');
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json(
        { error: 'Crucible authentication required before connecting Angel One' },
        { status: 401 }
      );
    }
    const userId = user.id;

    const { allowed, error: twoFaError } = await enforce2FAForBrokerAccess(userId);
    if (!allowed) {
      return NextResponse.json({ error: twoFaError, requires2FA: true }, { status: 403 });
    }

    const body = await req.json();
    const { client_code, mpin, totp, api_key } = body;

    if (!client_code || !mpin || !totp) {
      return NextResponse.json(
        { error: 'Client Code, 4-digit PIN/MPIN, and TOTP (or TOTP Secret Key) are required.' },
        { status: 400 }
      );
    }

    const devCreds = getBrokerDeveloperCredentials('ANGELONE');
    const resolvedApiKey = (api_key || devCreds?.apiKey || process.env.ANGELONE_API_KEY || '').trim();

    if (!resolvedApiKey) {
      return NextResponse.json(
        { error: 'Angel One SmartAPI Key not configured. Please enter your SmartAPI Key in the form.' },
        { status: 400 }
      );
    }

    const isAutoPilot = totp.trim().length > 6;
    let currentTotp = totp.trim();

    if (isAutoPilot) {
      try {
        currentTotp = generateTOTP(totp.trim());
      } catch (totpErr: any) {
        return NextResponse.json(
          { error: `Failed to compute TOTP from Secret Key: ${totpErr.message}` },
          { status: 400 }
        );
      }
    }

    if (!currentTotp || currentTotp.length !== 6) {
      return NextResponse.json(
        { error: 'Invalid 6-digit TOTP code. Please check your authenticator or secret key.' },
        { status: 400 }
      );
    }

    // Call Angel One official SmartAPI loginByPassword
    const response = await fetch('https://apiconnect.angelbroking.com/rest/auth/angelbroking/user/v1/loginByPassword', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-PrivateKey': resolvedApiKey,
        'Accept': 'application/json',
        'X-SourceID': 'WEB',
        'X-ClientLocalIP': '127.0.0.1',
        'X-ClientPublicIP': '127.0.0.1',
        'X-MACAddress': '00:00:00:00:00:00',
        'X-UserType': 'USER',
      },
      body: JSON.stringify({
        clientcode: client_code.trim().toUpperCase(),
        password: mpin.trim(),
        totp: currentTotp,
      }),
    });

    const data = await response.json();
    if (!response.ok || data.status !== true || !data.data?.jwtToken) {
      return NextResponse.json(
        { error: data.message || 'Angel One authentication failed. Please verify your Client Code, PIN, and TOTP.' },
        { status: 400 }
      );
    }

    const tokenExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);

    // Save encrypted credentials to vault
    await credentialVault.storeCredentials({
      user_id: userId,
      broker_name: 'ANGELONE',
      account_id: client_code.trim().toUpperCase(),
      access_token: data.data.jwtToken,
      refresh_token: data.data.refreshToken,
      api_key: resolvedApiKey,
      client_code: client_code.trim().toUpperCase(),
      client_id: client_code.trim().toUpperCase(),
      mpin: mpin.trim(),
      pin: mpin.trim(),
      totp_secret: isAutoPilot ? totp.trim().replace(/\s+/g, '').toUpperCase() : undefined,
      token_expiry: tokenExpiry,
      broker_metadata: {
        client_code: client_code.trim().toUpperCase(),
        feed_token: data.data.feedToken,
        has_totp_seed: isAutoPilot,
        auto_pilot_enabled: isAutoPilot,
        auth_type: isAutoPilot ? 'SMARTAPI_AUTO_PILOT' : 'SMARTAPI_TOTP',
        connected_at: new Date().toISOString(),
      },
    });

    // Unpause waiting strategies
    try {
      await supabase
        .from('active_bots')
        .update({ status: 'ACTIVE', pause_reason: null, error_message: null })
        .eq('user_id', userId)
        .eq('broker', 'ANGELONE');

      await supabase
        .from('deployments')
        .update({ status: 'ACTIVE', pause_reason: null, error_message: null })
        .eq('user_id', userId)
        .eq('broker', 'ANGELONE');
    } catch {}

    return NextResponse.json({
      success: true,
      message: isAutoPilot
        ? 'Angel One connected in Auto-Pilot mode! Crucible will automatically renew your session every morning.'
        : 'Angel One authenticated successfully for today.',
      account_id: client_code.trim().toUpperCase(),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Server error during Angel One authentication' },
      { status: 500 }
    );
  }
}
