import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { createClient } from '@/lib/supabase/server';
import { BROKER_OAUTH_REGISTRY, SupportedBrokerCode } from '@/lib/broker-oauth-config';
import { enforce2FAForBrokerAccess } from '@/lib/auth-2fa-guard';
import { getPublicAppOrigin } from '@/lib/canonical-url';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const { searchParams } = new URL(req.url);
    const brokerParam = (searchParams.get('broker') || '').toUpperCase() as SupportedBrokerCode;
    const mode = searchParams.get('mode') || 'redirect'; // 'redirect' or 'json'

    const parsedReqUrl = new URL(req.url);
    const origin = getPublicAppOrigin(req);
    const requestHost = new URL(origin).host;

    if (!user) {
      if (mode === 'json') {
        return NextResponse.json(
          { error: 'Crucible authentication required. Please sign in first.', requiresAuth: true },
          { status: 401 }
        );
      }
      const nextPath = `${parsedReqUrl.pathname}${parsedReqUrl.search}`;
      return NextResponse.redirect(
        `${origin}/login?next=${encodeURIComponent(nextPath)}&reason=broker_connect&error=${encodeURIComponent('Please sign in to Crucible before connecting your broker.')}`
      );
    }

    const userId = user.id;

    const twoFactorCheck = await enforce2FAForBrokerAccess(userId);
    if (!twoFactorCheck.allowed) {
      return NextResponse.json(
        { error: twoFactorCheck.error || 'Two-factor authentication required.', requires2FA: true },
        { status: 403 }
      );
    }

    if (!brokerParam || !BROKER_OAUTH_REGISTRY[brokerParam]) {
      return NextResponse.json({ error: `Invalid or unsupported broker: ${brokerParam}` }, { status: 400 });
    }

    const config = BROKER_OAUTH_REGISTRY[brokerParam];

    if (!config.supportsOAuthRedirect) {
      return NextResponse.json({
        error: `${config.displayName} uses direct vendor authentication instead of OAuth redirect flow.`,
        supportsOAuthRedirect: false,
      }, { status: 400 });
    }

    // Clean base redirect URI (Upstox, Angel One, and standard OAuth2 disallow query strings in registered redirect URIs)
    let redirectUri = `${origin}/api/broker/oauth/callback`;
    if (requestHost.includes('cruciblealgo.com')) {
      redirectUri = 'https://cruciblealgo.com/api/broker/oauth/callback';
    }

    const customRedirect = searchParams.get('redirect_uri');
    if (customRedirect) {
      try {
        const parsed = new URL(customRedirect);
        const allowedHosts = ['cruciblealgo.com', 'www.cruciblealgo.com', 'app.cruciblealgo.com', 'localhost:3000', '127.0.0.1:3000', requestHost];
        if (allowedHosts.includes(parsed.host)) {
          redirectUri = customRedirect;
        } else {
          return NextResponse.json({ error: 'Untrusted redirect_uri domain.' }, { status: 400 });
        }
      } catch {
        return NextResponse.json({ error: 'Invalid redirect_uri.' }, { status: 400 });
      }
    }

    // Generate secure state with user_id, nonce, and HMAC-SHA256 signature
    const hmacSecret = process.env.ENCRYPTION_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!hmacSecret) {
      return NextResponse.json({ error: 'OAuth state signing key is not configured.' }, { status: 500 });
    }
    const stateObj = {
      userId,
      broker: brokerParam,
      nonce: crypto.randomBytes(16).toString('hex'),
      timestamp: Date.now(),
    };
    const stateJson = Buffer.from(JSON.stringify(stateObj)).toString('base64url');
    const sig = crypto.createHmac('sha256', hmacSecret).update(stateJson).digest('base64url');
    const statePayload = `${stateJson}.${sig}`;

    let authorizeUrl = config.getAuthorizeUrl(redirectUri, statePayload);

    // Convert relative paths to absolute URLs — Next.js redirect requires absolute URLs
    if (authorizeUrl.startsWith('/')) {
      authorizeUrl = `${origin}${authorizeUrl}`;
    }

    if (mode === 'json') {
      return NextResponse.json({
        success: true,
        broker: brokerParam,
        authorizeUrl,
        redirectUri,
      });
    }

    return NextResponse.redirect(authorizeUrl);
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to initiate broker OAuth' }, { status: 500 });
  }
}
