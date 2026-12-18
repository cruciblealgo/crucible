import { NextRequest, NextResponse } from 'next/server';
import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';
import { createClient } from '@/lib/supabase/server';

const accessKeyId =
  process.env.AWS_ACCESS_KEY_ID ||
  process.env.AWS_SES_ACCESS_KEY_ID ||
  process.env.ACCESS_KEY_ID;
const secretAccessKey =
  process.env.AWS_SECRET_ACCESS_KEY ||
  process.env.AWS_SES_SECRET_ACCESS_KEY ||
  process.env.SECRET_ACCESS_KEY;

const sesClient = (accessKeyId && secretAccessKey)
  ? new SESClient({
      region: process.env.AWS_SES_REGION || process.env.AWS_REGION || 'us-east-1',
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    })
  : null;

const SENDER = process.env.GUARDIAN_SENDER_EMAIL || 'Crucible Guardian <alerts@crucible.localhost>';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.email) {
      return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 });
    }

    const { data: adminRecord } = await supabase
      .from('admin_users')
      .select('id')
      .eq('user_id', user.id)
      .eq('role', 'superadmin')
      .eq('is_active', true)
      .maybeSingle();

    if (!adminRecord) {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const briefingType: 'morning' | 'evening' = body.type === 'evening' ? 'evening' : 'morning';
    const recipient = user.email;

    const isMorning = briefingType === 'morning';
    const subject = isMorning
      ? '[Crucible Guardian] Morning portfolio health briefing'
      : '[Crucible Guardian] Evening portfolio health briefing';

    // This endpoint is a delivery-preview smoke test. Do not embed static or
    // invented market prices, portfolio returns, factor exposures, or forecasts;
    // any future live briefing must come from an audited, point-in-time source.
    const htmlBody = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="background-color:#0B0F19; color:#F8FAFC; margin:0; padding:24px; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,sans-serif;">
  <div style="max-width:600px; margin:0 auto; background:#111827; border:1px solid#1F2937; border-radius:16px; overflow:hidden;">
    <div style="padding:24px; background:#1E1B4B; border-bottom:1px solid #1F2937;">
      <h1 style="font-size:20px; font-weight:800; color:#FFFFFF; margin:0 0 8px 0;">
        ${isMorning ? 'Morning' : 'Evening'} Portfolio Health Briefing
      </h1>
      <p style="font-size:12px; color:#C084FC; margin:0;">
        Authenticated superadmin delivery-preview message
      </p>
    </div>
    <div style="padding:24px;">
      <p style="font-size:14px; line-height:1.6; margin:0 0 16px 0;">
        Portfolio briefing email delivery is configured and this test message was dispatched to your authenticated account.
      </p>
      <p style="font-size:12px; line-height:1.6; color:#94A3B8; margin:0;">
        No live market prices, portfolio returns, factor exposures, or forecasts are included in this delivery-preview message.
      </p>
    </div>
    <div style="padding:16px 24px; background:#090D16; border-top:1px solid #1F2937; font-size:10px; color:#64748B; line-height:1.6;">
      <strong>STATUTORY NON-ADVISORY NOTICE:</strong> Crucible is a technology and quantitative algorithmic infrastructure provider. This operational test message is not investment advice, a portfolio rating, or a buy/sell recommendation.
    </div>
  </div>
</body>
</html>`;

    if (!sesClient) {
      console.error('[GuardianBriefing] AWS SES dispatch failed: credentials are not configured');
      return NextResponse.json({ error: 'SES_DISPATCH_FAILED' }, { status: 502 });
    }

    let sesMessageId: string;
    try {
      const command = new SendEmailCommand({
        Source: SENDER,
        Destination: {
          ToAddresses: [recipient],
        },
        Message: {
          Subject: {
            Charset: 'UTF-8',
            Data: subject,
          },
          Body: {
            Html: {
              Charset: 'UTF-8',
              Data: htmlBody,
            },
          },
        },
      });

      const response = await sesClient.send(command);
      if (!response.MessageId) throw new Error('AWS SES returned no message ID');
      sesMessageId = response.MessageId;
    } catch (sesError: unknown) {
      const message = sesError instanceof Error ? sesError.message : String(sesError);
      console.warn('[GuardianBriefing] AWS SES dispatch warning:', message);
      return NextResponse.json({ error: 'SES_DISPATCH_FAILED' }, { status: 502 });
    }

    return NextResponse.json({
      success: true,
      briefingType,
      recipient,
      sesMessageId,
      dispatchedAt: new Date().toISOString(),
    });
  } catch (error: unknown) {
    console.error('[GuardianBriefing] Internal error:', error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 },
    );
  }
}
