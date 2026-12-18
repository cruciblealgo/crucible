import { NextRequest, NextResponse } from 'next/server';
import { applyUnsubscribeByToken } from '@/lib/email-suppression-service';

export const dynamic = 'force-dynamic';

function renderConfirmationHtml(success: boolean, email?: string, scope?: string, error?: string): string {
  const title = success ? 'You are unsubscribed' : 'Unsubscribe link invalid or expired';
  const body = success
    ? `<strong>${email}</strong> has been unsubscribed from Crucible ${scope === 'all' ? 'non-transactional emails' : `${scope} emails`}. Transactional security and order-execution alerts remain active if you hold an account.`
    : `We could not process this unsubscribe request (${error || 'invalid token'}). Please manage your preferences in Crucible Settings.`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} — Crucible</title>
</head>
<body style="margin:0;padding:32px 16px;background:#070709;color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:520px;margin:40px auto;background:#0e1017;border:1px solid rgba(255,255,255,0.1);border-radius:16px;padding:28px;">
    <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#f59e0b;margin-bottom:12px;">
      CRUCIBLE EMAIL PREFERENCES
    </div>
    <h1 style="font-size:20px;margin:0 0 12px 0;color:#ffffff;">${title}</h1>
    <p style="font-size:14px;line-height:1.6;color:#cbd5e1;margin:0 0 20px 0;">${body}</p>
    <a href="https://www.cruciblealgo.com/settings" style="display:inline-block;background:#f59e0b;color:#000000;font-weight:700;font-size:13px;padding:10px 20px;border-radius:8px;text-decoration:none;">
      Manage Preferences
    </a>
  </div>
</body>
</html>`;
}

/**
 * GET /api/email/unsubscribe?token=...
 * Browser-friendly confirmation without requiring login.
 */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token') || '';
  const result = await applyUnsubscribeByToken(token);
  const html = renderConfirmationHtml(result.ok, result.email, result.scope, result.error);
  return new NextResponse(html, {
    status: result.ok ? 200 : 400,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

/**
 * POST /api/email/unsubscribe?token=...
 * RFC 8058 One-Click Unsubscribe handler for Gmail/Yahoo mail clients.
 */
export async function POST(req: NextRequest) {
  let token = req.nextUrl.searchParams.get('token') || '';
  if (!token) {
    const contentType = req.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const body = await req.json().catch(() => ({}));
      token = String(body?.token || '');
    } else {
      const text = await req.text().catch(() => '');
      const params = new URLSearchParams(text);
      token = params.get('token') || '';
    }
  }

  const result = await applyUnsubscribeByToken(token);
  if (!result.ok) {
    return NextResponse.json({ success: false, error: result.error }, { status: 400 });
  }
  return NextResponse.json({ success: true, email: result.email, scope: result.scope });
}
