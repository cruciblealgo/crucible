import { NextRequest, NextResponse } from 'next/server';
import {
  extractSesSuppressionEvents,
  isValidAwsSnsUrl,
  recordEmailSuppressions,
  verifySnsSignature,
  type SNSMessageEnvelope,
} from '@/lib/email-suppression-service';

export const dynamic = 'force-dynamic';

/**
 * POST /api/webhooks/ses-events
 * Receives AWS SNS notifications for SES Bounces and Complaints.
 * Verifies SNS cryptographic signature and TopicArn (when configured).
 */
export async function POST(req: NextRequest) {
  let envelope: SNSMessageEnvelope;
  try {
    const rawBody = await req.text();
    envelope = JSON.parse(rawBody) as SNSMessageEnvelope;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  if (!envelope?.Type || !envelope?.TopicArn) {
    return NextResponse.json({ error: 'Missing SNS envelope fields' }, { status: 400 });
  }

  const expectedTopicArn = (process.env.AWS_SNS_SES_TOPIC_ARN || process.env.SNS_SES_TOPIC_ARN)?.trim();
  if (expectedTopicArn && envelope.TopicArn !== expectedTopicArn) {
    return NextResponse.json({ error: 'TopicArn mismatch' }, { status: 403 });
  }

  const signatureValid = await verifySnsSignature(envelope);
  if (!signatureValid) {
    return NextResponse.json({ error: 'Invalid SNS signature' }, { status: 401 });
  }

  if (envelope.Type === 'SubscriptionConfirmation') {
    if (!isValidAwsSnsUrl(envelope.SubscribeURL)) {
      return NextResponse.json({ error: 'Invalid SubscribeURL' }, { status: 400 });
    }
    const confirmRes = await fetch(envelope.SubscribeURL!, {
      signal: AbortSignal.timeout(5000),
    });
    if (!confirmRes.ok) {
      return NextResponse.json({ error: 'Failed to confirm SNS subscription' }, { status: 502 });
    }
    return NextResponse.json({ success: true, action: 'SUBSCRIPTION_CONFIRMED' });
  }

  if (envelope.Type === 'Notification') {
    let sesPayload: Record<string, any>;
    try {
      sesPayload = JSON.parse(envelope.Message);
    } catch {
      return NextResponse.json({ error: 'Invalid SES Notification JSON' }, { status: 400 });
    }

    const suppressions = extractSesSuppressionEvents(sesPayload, envelope.MessageId);
    const recorded = await recordEmailSuppressions(suppressions);

    return NextResponse.json({
      success: true,
      eventType: sesPayload?.notificationType || sesPayload?.eventType || 'UNKNOWN',
      suppressedCount: recorded,
    });
  }

  return NextResponse.json({ success: true, ignoredType: envelope.Type });
}
