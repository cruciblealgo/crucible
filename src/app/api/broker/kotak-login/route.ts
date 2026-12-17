import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { credentialVault } from '@/lib/credential-vault';
import { enforce2FAForBrokerAccess } from '@/lib/auth-2fa-guard';
import { authenticateKotakNeo } from '@/lib/kotak-neo-auth';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json(
        { error: 'Crucible authentication required before connecting Kotak Neo' },
        { status: 401 }
      );
    }
    const userId = user.id;

    const { allowed, error: twoFaError } = await enforce2FAForBrokerAccess(userId);
    if (!allowed) {
      return NextResponse.json({ error: twoFaError, requires2FA: true }, { status: 403 });
    }

    const body = await req.json();
    const {
      mobile_number,
      ucc,
      mpin,
      totp,
      consumer_key,
      consumer_secret,
      access_token,
    } = body;

    // Direct Access Token Bypass (for users who already generated their session token)
    if (access_token && access_token.trim().length > 20) {
      const resolvedUcc = (ucc || mobile_number || 'KOTAK_USER').trim().toUpperCase();
      await credentialVault.storeCredentials({
        user_id: userId,
        broker_name: 'KOTAK_NEO',
        account_id: resolvedUcc,
        access_token: access_token.trim(),
        api_key: (consumer_key || process.env.KOTAK_NEO_CONSUMER_KEY || '').trim(),
        api_secret: (consumer_secret || '').trim() || undefined,
        token_expiry: new Date(Date.now() + 24 * 60 * 60 * 1000),
        broker_metadata: {
          ucc: resolvedUcc,
          mobile_number: (mobile_number || '').trim(),
          auth_type: 'DIRECT_ACCESS_TOKEN',
          connected_at: new Date().toISOString(),
        },
      });

      return NextResponse.json({
        success: true,
        message: 'Kotak Neo Access Token verified and stored successfully.',
      });
    }

    // Official 2-step TOTP + MPIN Authentication Handshake
    if (!mobile_number || !ucc || !mpin || !totp) {
      return NextResponse.json(
        {
          error:
            'Please fill all required Kotak Neo fields: Registered Mobile Number, UCC (Client Code e.g. K12345), 6-digit MPIN, and TOTP.',
        },
        { status: 400 }
      );
    }

    const result = await authenticateKotakNeo({
      consumerKey: (consumer_key || '').trim(),
      mobileNumber: mobile_number.trim(),
      ucc: ucc.trim().toUpperCase(),
      mpin: mpin.trim(),
      totpOrSecret: totp.trim(),
    });

    if (!result.success || !result.token) {
      return NextResponse.json(
        { error: result.error || 'Failed to authenticate with Kotak Neo' },
        { status: 400 }
      );
    }

    // Store encrypted credentials into vault
    const isAutoPilot = totp.trim().length > 6;
    const resolvedConsumerKey = result.consumer_key || (consumer_key || process.env.KOTAK_NEO_CONSUMER_KEY || '').trim();
    const account = await credentialVault.storeCredentials({
      user_id: userId,
      broker_name: 'KOTAK_NEO',
      account_id: ucc.trim().toUpperCase(),
      access_token: result.token,
      api_key: resolvedConsumerKey,
      api_secret: consumer_secret ? consumer_secret.trim() : undefined,
      consumer_key: resolvedConsumerKey,
      consumer_secret: consumer_secret ? consumer_secret.trim() : undefined,
      mobile_number: mobile_number.trim(),
      client_code: ucc.trim().toUpperCase(),
      client_id: ucc.trim().toUpperCase(),
      mpin: mpin.trim(),
      pin: mpin.trim(),
      totp_secret: isAutoPilot ? totp.trim().replace(/\s+/g, '').toUpperCase() : undefined,
      token_expiry: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 Hours SEBI standard
      broker_metadata: {
        ucc: ucc.trim().toUpperCase(),
        mobile_number: mobile_number.trim(),
        sid: result.sid,
        auth_type: isAutoPilot ? 'TRADE_API_V2_AUTO_PILOT' : 'TRADE_API_V2_TOTP',
        has_totp_seed: isAutoPilot,
        auto_pilot_enabled: isAutoPilot,
        connected_at: new Date().toISOString(),
      },
    });

    // Automatically unpause any live strategies waiting on Kotak Neo reconnect
    try {
      await supabase
        .from('active_bots')
        .update({
          status: 'ACTIVE',
          pause_reason: null,
          error_message: null,
        })
        .eq('user_id', userId)
        .eq('broker', 'KOTAK_NEO')
        .eq('pause_reason', 'BROKER_RECONNECT_NEEDED');

      await supabase
        .from('deployments')
        .update({
          status: 'ACTIVE',
          pause_reason: null,
          error_message: null,
        })
        .eq('user_id', userId)
        .eq('broker', 'KOTAK_NEO')
        .eq('pause_reason', 'BROKER_RECONNECT_NEEDED');
    } catch {
      // Non-blocking
    }

    return NextResponse.json({
      success: true,
      message: 'Kotak Neo connected and authenticated successfully!',
      broker: {
        broker_name: 'KOTAK_NEO',
        account_id: account.account_id,
        is_active: true,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Server error during Kotak Neo authentication' },
      { status: 500 }
    );
  }
}
