import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { credentialVault } from '@/lib/credential-vault';
import { enforce2FAForBrokerAccess } from '@/lib/auth-2fa-guard';
import { getPublicAppOrigin } from '@/lib/canonical-url';
import {
  exchangeBrokerOAuthCode,
  SupportedBrokerCode,
  BROKER_OAUTH_REGISTRY,
} from '@/lib/broker-oauth-config';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return handleCallback(req);
}

export async function POST(req: NextRequest) {
  return handleCallback(req);
}

async function handleCallback(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    let brokerParam = (searchParams.get('broker') || '').toUpperCase() as SupportedBrokerCode;
    const authCodeParam = searchParams.get('auth_code');
    const codeParam = searchParams.get('code');
    // Fyers returns ?s=ok&code=200&auth_code=... where code=200 is an HTTP status, not the authorization code
    const requestToken =
      authCodeParam ||
      searchParams.get('request_token') ||
      (codeParam && codeParam !== '200' && codeParam !== '308' ? codeParam : null) ||
      searchParams.get('auth_token') ||
      searchParams.get('token') ||
      codeParam ||
      '';

    const stateParam = searchParams.get('state');
    const statusParam = searchParams.get('status');

    let userId: string | null = null;
    if (stateParam) {
      try {
        if (!stateParam.includes('.')) {
          return errorResponse('Invalid OAuth state format: missing cryptographic signature.');
        }

        const [encodedPayload, sig] = stateParam.split('.');
        const hmacSecret = process.env.ENCRYPTION_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!hmacSecret) {
          return errorResponse('Server security misconfiguration: ENCRYPTION_KEY missing.');
        }

        const expectedSig = crypto.createHmac('sha256', hmacSecret).update(encodedPayload).digest('base64url');
        const sigBuf = Buffer.from(sig);
        const expectedBuf = Buffer.from(expectedSig);

        if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
          return errorResponse('Invalid OAuth state signature. Potential CSRF attempt detected.');
        }

        const decoded = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
        if (decoded.timestamp && Date.now() - decoded.timestamp > 15 * 60 * 1000) {
          return errorResponse('OAuth session expired. Please re-initiate broker connection.');
        }
        if (decoded.userId && decoded.userId !== 'anonymous') {
          userId = decoded.userId;
        }
        if (!brokerParam && decoded.broker) {
          brokerParam = decoded.broker.toUpperCase() as SupportedBrokerCode;
        }
      } catch (e) {
        console.warn('[OAuth State Parse Warning]:', e);
        return errorResponse('Malformed or corrupted OAuth state parameter.');
      }
    }

    if (!userId) {
      const supabase = await createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (user?.id) userId = user.id;
    }

    if (!userId || userId === 'anonymous') {
      return errorResponse('Authentication required: You must be logged into Crucible to connect a broker.');
    }

    const twoFactorCheck = await enforce2FAForBrokerAccess(userId);
    if (!twoFactorCheck.allowed) {
      return errorResponse(twoFactorCheck.error || 'Two-factor authentication is required before connecting a broker.');
    }

    if (!brokerParam || !BROKER_OAUTH_REGISTRY[brokerParam]) {
      return errorResponse('Invalid or unsupported broker callback parameter.');
    }

    if (!requestToken) {
      return errorResponse(`No authorization code or token received from ${brokerParam}.`);
    }

    const origin = getPublicAppOrigin(req);
    const host = new URL(origin).host;

    // Strict canonical base redirect URI matching developer registration
    let redirectUri = `${origin}/api/broker/oauth/callback`;
    if (host.includes('cruciblealgo.com') || (!host.startsWith('localhost') && !host.includes('127.0.0.1'))) {
      redirectUri = 'https://cruciblealgo.com/api/broker/oauth/callback';
    }

    // If caller explicitly passed a custom redirect_uri (e.g. Fyers user override), validate domain
    const customRedirect = searchParams.get('redirect_uri');
    if (customRedirect) {
      try {
        const parsed = new URL(customRedirect);
        const allowedHosts = ['cruciblealgo.com', 'www.cruciblealgo.com', 'app.cruciblealgo.com', 'localhost:3000', '127.0.0.1:3000', host];
        if (!allowedHosts.includes(parsed.host)) {
          return NextResponse.json({ error: 'Untrusted redirect_uri domain.' }, { status: 400 });
        }
        redirectUri = customRedirect;
      } catch {
        return NextResponse.json({ error: 'Invalid redirect_uri.' }, { status: 400 });
      }
    }

    // Collect all query params as extraParams (e.g. dhanClientId, user_id, etc.)
    const extraParams: Record<string, string> = {};
    searchParams.forEach((value, key) => {
      extraParams[key] = value;
    });

    // Server-side exchange using Crucible's registered developer credentials
    const tokenData = await exchangeBrokerOAuthCode(
      brokerParam,
      requestToken,
      redirectUri,
      extraParams
    );

    // Vault the user's encrypted access token with explicit expiry timestamp
    await credentialVault.storeCredentials({
      user_id: userId,
      broker_name: brokerParam,
      account_id: tokenData.accountId,
      access_token: tokenData.accessToken,
      refresh_token: tokenData.refreshToken,
      token_expiry: tokenData.tokenExpiry,
      broker_metadata: {
        ...(tokenData.metadata || {}),
        auth_type: 'OAUTH_REDIRECT',
        connected_at: new Date().toISOString(),
      },
    });

    // OAuth proves a credential grant, not a live execution state. Only clear
    // the reconnect marker; scheduler reconciliation decides whether a bot can resume.
    try {
      const serviceClient = createServiceClient();
      await serviceClient
        .from('active_bots')
        .update({
          pause_reason: null,
          error_message: null,
        })
        .eq('user_id', userId)
        .eq('broker', brokerParam)
        .eq('pause_reason', 'BROKER_RECONNECT_NEEDED');

      await serviceClient
        .from('deployments')
        .update({
          pause_reason: null,
          error_message: null,
        })
        .eq('user_id', userId)
        .eq('broker', brokerParam)
        .eq('pause_reason', 'BROKER_RECONNECT_NEEDED');
    } catch (unpauseErr) {
      console.warn('[Auto-Unpause Notice]:', unpauseErr);
    }

    // Return friendly HTML that signals parent window or redirects to /brokers
    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Crucible — Broker Connected</title>
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <style>
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
              background: #090a0f;
              color: #f1f5f9;
              display: flex;
              align-items: center;
              justify-content: center;
              min-height: 100vh;
              margin: 0;
              padding: 20px;
              box-sizing: border-box;
            }
            .card {
              background: #11141d;
              border: 1px solid rgba(16, 185, 129, 0.3);
              border-radius: 24px;
              padding: 32px;
              max-width: 420px;
              width: 100%;
              text-align: center;
              box-shadow: 0 20px 40px rgba(0,0,0,0.6);
            }
            .icon {
              width: 56px;
              height: 56px;
              border-radius: 50%;
              background: rgba(16, 185, 129, 0.15);
              color: #10b981;
              display: inline-flex;
              align-items: center;
              justify-content: center;
              font-size: 28px;
              margin-bottom: 16px;
            }
            h1 { font-size: 20px; margin: 0 0 8px 0; color: #fff; font-weight: 700; }
            p { font-size: 13px; color: #94a3b8; line-height: 1.5; margin: 0 0 20px 0; }
            .badge {
              display: inline-block;
              font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
              font-size: 11px;
              font-weight: 700;
              padding: 4px 12px;
              border-radius: 999px;
              background: rgba(255, 255, 255, 0.08);
              color: #D4D4D8;
              border: 1px solid rgba(255, 255, 255, 0.15);
              margin-bottom: 24px;
            }
            .btn {
              display: inline-block;
              background: #10b981;
              color: #000;
              font-weight: 700;
              font-size: 13px;
              text-decoration: none;
              padding: 12px 24px;
              border-radius: 12px;
              transition: background 0.2s;
            }
            .btn:hover { background: #34d399; }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="icon">✓</div>
            <h1>${BROKER_OAUTH_REGISTRY[brokerParam].displayName} Connected</h1>
            <div class="badge">SESSION ACTIVE • AES-256 VAULTED</div>
            <p>Your broker session has been authenticated and vaulted. Reconnect markers were cleared; execution resumes only after scheduler reconciliation.</p>
            <a href="/brokers?connected=${brokerParam}&status=success" class="btn" id="done-btn">Return to Crucible</a>
          </div>
          <script>
            // If opened in popup, post message to parent and close
            if (window.opener) {
              window.opener.postMessage({
                type: 'BROKER_OAUTH_SUCCESS',
                broker: ${JSON.stringify(brokerParam)},
                accountId: ${JSON.stringify(tokenData.accountId || '')},
                expiry: ${JSON.stringify(tokenData.tokenExpiry.toISOString())}
              }, window.location.origin);
              setTimeout(function() { window.close(); }, 1200);
            } else {
              setTimeout(function() {
                window.location.href = '/brokers?connected=' + encodeURIComponent(${JSON.stringify(brokerParam)}) + '&status=success';
              }, 1800);
            }
          </script>
        </body>
      </html>
    `;

    return new NextResponse(html, {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  } catch (err: any) {
    return errorResponse(err.message || 'Error completing OAuth token exchange');
  }
}


function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function errorResponse(msg: string) {
  const isUpstoxDormant = msg.toLowerCase().includes('no segments') || msg.toLowerCase().includes('reactivation is recommended');

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Crucible — Authentication Failed</title>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
          body { font-family: sans-serif; background: #090a0f; color: #f1f5f9; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; }
          .card { background: #11141d; border: 1px solid ${isUpstoxDormant ? 'rgba(245, 158, 11, 0.3)' : 'rgba(244, 63, 94, 0.3)'}; border-radius: 24px; padding: 32px; max-width: 440px; text-align: center; }
          .icon { width: 56px; height: 56px; border-radius: 50%; background: ${isUpstoxDormant ? 'rgba(245, 158, 11, 0.15)' : 'rgba(244, 63, 94, 0.15)'}; color: ${isUpstoxDormant ? '#f59e0b' : '#f43f5e'}; display: inline-flex; align-items: center; justify-content: center; font-size: 26px; margin-bottom: 16px; }
          h1 { font-size: 18px; margin-bottom: 8px; font-weight: 700; }
          p { font-size: 13px; color: #94a3b8; line-height: 1.5; margin-bottom: 16px; }
          .action-box { background: rgba(255, 255, 255, 0.03); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 14px; padding: 14px 18px; margin: 16px 0; text-align: left; font-size: 12px; color: #cbd5e1; line-height: 1.6; }
          .btn-primary { background: #0284c7; hover: #0369a1; color: #ffffff; padding: 10px 20px; border-radius: 12px; display: inline-block; font-weight: 600; text-decoration: none; font-size: 13px; margin-bottom: 12px; }
          .link-secondary { color: #94a3b8; font-size: 12px; text-decoration: none; display: inline-block; }
          .link-secondary:hover { color: #f1f5f9; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="icon">${isUpstoxDormant ? '⚠️' : '✕'}</div>
          <h1>${isUpstoxDormant ? 'Upstox Account Inactive / Dormant' : 'Broker Connection Failed'}</h1>
          <p>${escapeHtml(msg)}</p>
          ${isUpstoxDormant ? `
            <div class="action-box">
              <strong style="color: #f59e0b;">How to reactivate your Upstox account:</strong>
              <ol style="margin: 8px 0 0 18px; padding: 0;">
                <li>Log in to the <strong>Upstox App</strong> or <a href="https://login.upstox.com" target="_blank" style="color: #38bdf8;">login.upstox.com</a></li>
                <li>Navigate to <strong>Profile &gt; Account &gt; Trading Segments</strong></li>
                <li>Click <strong>Reactivate Segments</strong> (Equity &amp; F&amp;O)</li>
                <li>Once activated, return here for instant 1-click login</li>
              </ol>
            </div>
            <a href="https://login.upstox.com" target="_blank" class="btn-primary">Open Upstox to Reactivate</a><br/>
          ` : ''}
          <a href="/brokers" class="link-secondary">Return to Broker Hub</a>
        </div>
      </body>
    </html>
  `;
  return new NextResponse(html, {
    status: 400,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
