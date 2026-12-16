import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { credentialVault } from '@/lib/credential-vault';
import { authenticateShoonyaSSO } from '@/lib/broker-oauth-config';
import { enforce2FAForBrokerAccess } from '@/lib/auth-2fa-guard';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Crucible authentication required before connecting Shoonya' }, { status: 401 });
    }
    const userId = user.id;

    const { allowed, error: twoFaError } = await enforce2FAForBrokerAccess(userId);
    if (!allowed) {
      return NextResponse.json({ error: twoFaError, requires2FA: true }, { status: 403 });
    }

    const body = await req.json();
    const { user_id, password, totp } = body;

    if (!user_id || !password) {
      return NextResponse.json({
        error: 'Please enter your Shoonya Client ID and Password / PIN.',
      }, { status: 400 });
    }

    // Call server-side Vendor SSO authentication
    const tokenData = await authenticateShoonyaSSO(
      user_id.trim(),
      password.trim(),
      (totp || '').trim()
    );

    // Store encrypted susertoken into credential vault
    await credentialVault.storeCredentials({
      user_id: userId,
      broker_name: 'SHOONYA',
      account_id: tokenData.accountId,
      access_token: tokenData.accessToken,
      token_expiry: tokenData.tokenExpiry,
      broker_metadata: {
        ...(tokenData.metadata || {}),
        auth_type: 'VENDOR_ASSISTED_SSO',
        connected_at: new Date().toISOString(),
      },
    });

    // Automatically unpause any live strategies waiting on Shoonya reconnect
    try {
      await supabase
        .from('active_bots')
        .update({
          status: 'ACTIVE',
          pause_reason: null,
          error_message: null,
        })
        .eq('user_id', userId)
        .eq('broker', 'SHOONYA')
        .eq('pause_reason', 'BROKER_RECONNECT_NEEDED');

      await supabase
        .from('deployments')
        .update({
          status: 'ACTIVE',
          pause_reason: null,
          error_message: null,
        })
        .eq('user_id', userId)
        .eq('broker', 'SHOONYA')
        .eq('pause_reason', 'BROKER_RECONNECT_NEEDED');
    } catch (unpauseErr) {
      console.warn('[Auto-Unpause Notice]:', unpauseErr);
    }

    return NextResponse.json({
      success: true,
      status: 'CONNECTED',
      message: 'Connected to Finvasia Shoonya via Vendor SSO.',
      broker: {
        broker_name: 'SHOONYA',
        account_id: tokenData.accountId,
        token_expiry: tokenData.tokenExpiry.toISOString(),
      },
    });
  } catch (err: any) {
    console.error('[Shoonya Login Error]:', err);
    return NextResponse.json({
      error: err.message || 'Failed to authenticate with Shoonya',
    }, { status: 400 });
  }
}
