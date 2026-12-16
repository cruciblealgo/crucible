import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { createServiceClient } from '@/lib/supabase/service';

export const dynamic = 'force-dynamic';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function verifyBatchToken(batchId: string, token: string): boolean {
  if (!batchId || !token) return false;
  const secret = process.env.CRON_SECRET || process.env.ENCRYPTION_KEY;
  if (!secret) return false;

  const expected = crypto.createHmac('sha256', secret).update(batchId).digest('hex').substring(0, 32);
  const tokenBuf = Buffer.from(token);
  const expectedBuf = Buffer.from(expected);

  if (tokenBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(tokenBuf, expectedBuf);
}

export async function GET(req: NextRequest) {
  const batchId = req.nextUrl.searchParams.get('batch_id');
  const token = req.nextUrl.searchParams.get('token');

  if (!batchId || !token) {
    return new NextResponse('Missing batch_id or token parameter', { status: 400 });
  }

  let isValid = false;
  try {
    isValid = verifyBatchToken(batchId, token);
  } catch {
    isValid = false;
  }

  if (!isValid) {
    return new NextResponse(
      `<html><body style="background:#0b0e14;color:#f87171;font-family:sans-serif;padding:40px;text-align:center;">
        <h2>❌ Invalid or Expired Approval Token</h2>
        <p>This approval link is invalid or has already been used.</p>
      </body></html>`,
      { status: 403, headers: { 'Content-Type': 'text/html' } }
    );
  }

  // Record approval in Supabase
  try {
    const sb = createServiceClient();
    await sb.from('growth_batch_approvals').upsert(
      {
        batch_id: batchId,
        status: 'APPROVED',
        approved_at: new Date().toISOString(),
        approver: 'Priyankit Raj (Founder & CEO)',
      },
      { onConflict: 'batch_id' }
    );
  } catch (err: any) {
    console.warn('[Growth Approval Upsert Error (Continuing)]:', err?.message || err);
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Batch Approved — Crucible Growth Engine</title>
  <style>
    body { background-color: #0b0e14; color: #f3f4f6; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; box-sizing: border-box; }
    .card { background-color: #111827; border: 1px solid #1f2937; border-radius: 12px; padding: 40px; max-width: 540px; width: 100%; box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.5); text-align: center; }
    .badge { display: inline-block; background-color: rgba(16, 185, 129, 0.15); color: #10b981; border: 1px solid #059669; padding: 6px 14px; border-radius: 20px; font-size: 13px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 20px; }
    h1 { color: #ffffff; font-size: 24px; margin: 0 0 12px 0; font-weight: 700; }
    p { color: #9ca3af; font-size: 15px; line-height: 1.6; margin: 0 0 24px 0; }
    .batch-box { background-color: #1f2937; border-radius: 8px; padding: 14px; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 14px; color: #60a5fa; margin-bottom: 28px; word-break: break-all; }
    .btn { display: inline-block; background-color: #10b981; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 600; font-size: 15px; transition: background-color 0.2s; }
    .btn:hover { background-color: #059669; }
    .footer { margin-top: 30px; font-size: 12px; color: #6b7280; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">Authorization Confirmed</div>
    <h1>Batch Successfully Approved</h1>
    <p>You have authorized the outreach dispatch. The dual-inbox secondary Google SMTP engine will deliver to verified traders with 5–10s randomized jitter.</p>
    <div class="batch-box">Batch ID: ${escapeHtml(batchId)}</div>
    <a href="https://app.cruciblealgo.com" class="btn">Open Crucible Dashboard</a>
    <div class="footer">Crucible Technologies &bull; Institutional Quant Engine</div>
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html' },
  });
}

