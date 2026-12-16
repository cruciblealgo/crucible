import crypto from 'crypto';
import { createServiceClient } from '@/lib/supabase/service';
import { verifyUnsubscribeToken, type UnsubscribeScope } from '@/lib/email-unsubscribe-token';

export interface SuppressionRecordInput {
  email: string;
  reason: 'HARD_BOUNCE' | 'COMPLAINT' | 'UNSUBSCRIBE_ALL' | 'MANUAL';
  source: string;
  bounceType?: string;
  diagnosticCode?: string;
  snsMessageId?: string;
}

export interface SNSMessageEnvelope {
  Type: 'SubscriptionConfirmation' | 'Notification' | 'UnsubscribeConfirmation' | string;
  MessageId: string;
  TopicArn: string;
  Subject?: string;
  Message: string;
  Timestamp: string;
  SignatureVersion?: string;
  Signature?: string;
  SigningCertURL?: string;
  SubscribeURL?: string;
  Token?: string;
}

/**
 * Validates that an AWS SNS SigningCertURL or SubscribeURL belongs to official AWS SNS endpoints.
 */
export function isValidAwsSnsUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      /^sns\.[a-z0-9-]+\.amazonaws\.com$/i.test(parsed.hostname)
    );
  } catch {
    return false;
  }
}

/**
 * Builds the canonical string-to-sign for AWS SNS SignatureVersion 1 & 2.
 */
export function buildSnsStringToSign(msg: SNSMessageEnvelope): string {
  const fields =
    msg.Type === 'Notification'
      ? ['Message', 'MessageId', ...(msg.Subject ? ['Subject'] : []), 'Timestamp', 'TopicArn', 'Type']
      : ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'];

  let out = '';
  for (const key of fields) {
    const val = (msg as unknown as Record<string, string | undefined>)[key];
    if (val !== undefined) {
      out += `${key}\n${val}\n`;
    }
  }
  return out;
}

/**
 * Verifies AWS SNS cryptographic signature using the AWS-hosted X.509 certificate.
 */
export async function verifySnsSignature(
  msg: SNSMessageEnvelope,
  fetchImpl: typeof globalThis.fetch = globalThis.fetch
): Promise<boolean> {
  if (!msg.Signature || !isValidAwsSnsUrl(msg.SigningCertURL)) {
    return false;
  }
  try {
    const certRes = await fetchImpl(msg.SigningCertURL!, {
      signal: AbortSignal.timeout(5000),
    });
    if (!certRes.ok) return false;
    const pem = await certRes.text();
    const algorithm = msg.SignatureVersion === '2' ? 'RSA-SHA256' : 'RSA-SHA1';
    const verifier = crypto.createVerify(algorithm);
    verifier.update(buildSnsStringToSign(msg), 'utf8');
    return verifier.verify(pem, msg.Signature, 'base64');
  } catch {
    return false;
  }
}

/**
 * Extracts permanent hard bounces and spam complaints from an SES Notification payload.
 */
export function extractSesSuppressionEvents(
  sesPayload: Record<string, any>,
  snsMessageId?: string
): SuppressionRecordInput[] {
  const eventType = String(sesPayload?.notificationType || sesPayload?.eventType || '');
  const records: SuppressionRecordInput[] = [];

  if (eventType === 'Bounce') {
    const bounce = sesPayload.bounce || {};
    const bounceType = String(bounce.bounceType || '');
    // Only permanently suppress hard bounces ('Permanent'); transient bounces are temporary
    if (bounceType === 'Permanent') {
      const recipients = Array.isArray(bounce.bouncedRecipients) ? bounce.bouncedRecipients : [];
      for (const r of recipients) {
        const email = String(r?.emailAddress || '').trim().toLowerCase();
        if (!email) continue;
        records.push({
          email,
          reason: 'HARD_BOUNCE',
          source: 'SES_SNS',
          bounceType: `${bounceType}${bounce.bounceSubType ? `:${bounce.bounceSubType}` : ''}`,
          diagnosticCode: r?.diagnosticCode ? String(r.diagnosticCode).slice(0, 500) : undefined,
          snsMessageId,
        });
      }
    }
  } else if (eventType === 'Complaint') {
    const complaint = sesPayload.complaint || {};
    const recipients = Array.isArray(complaint.complainedRecipients) ? complaint.complainedRecipients : [];
    for (const r of recipients) {
      const email = String(r?.emailAddress || '').trim().toLowerCase();
      if (!email) continue;
      records.push({
        email,
        reason: 'COMPLAINT',
        source: 'SES_SNS',
        bounceType: complaint.complaintFeedbackType ? String(complaint.complaintFeedbackType) : 'complaint',
        snsMessageId,
      });
    }
  }

  return records;
}

export async function recordEmailSuppressions(records: SuppressionRecordInput[]): Promise<number> {
  if (records.length === 0) return 0;
  const sb = createServiceClient();
  const now = new Date().toISOString();

  const rows = records.map((r) => ({
    email: r.email.trim().toLowerCase(),
    reason: r.reason,
    source: r.source,
    bounce_type: r.bounceType || null,
    diagnostic_code: r.diagnosticCode || null,
    sns_message_id: r.snsMessageId || null,
    updated_at: now,
  }));

  const { error } = await sb
    .from('email_suppressions')
    .upsert(rows, { onConflict: 'email' });

  if (error) {
    throw new Error(`Failed to record email suppressions: ${error.message}`);
  }

  const suppressedEmails = rows.map((r) => r.email);
  await sb
    .from('marketing_subscribers')
    .update({ status: 'SUPPRESSED', updated_at: now })
    .in('email', suppressedEmails);

  return rows.length;
}

export async function applyUnsubscribeByToken(token: string): Promise<{
  ok: boolean;
  email?: string;
  scope?: UnsubscribeScope;
  error?: string;
}> {
  const verified = verifyUnsubscribeToken(token);
  if (!verified) {
    return { ok: false, error: 'INVALID_OR_EXPIRED_TOKEN' };
  }

  const sb = createServiceClient();
  const now = new Date().toISOString();
  const email = verified.email;

  const prefUpdate: Record<string, unknown> = {
    email,
    updated_at: now,
  };
  if (verified.scope === 'all') {
    prefUpdate.unsubscribed_all = true;
    prefUpdate.updates_enabled = false;
    prefUpdate.promotional_enabled = false;
  } else if (verified.scope === 'updates') {
    prefUpdate.updates_enabled = false;
  } else if (verified.scope === 'promotional') {
    prefUpdate.promotional_enabled = false;
  }

  await sb.from('email_preferences').upsert(prefUpdate, { onConflict: 'email' });

  if (verified.scope === 'promotional' || verified.scope === 'all') {
    await sb
      .from('marketing_subscribers')
      .update({ status: 'UNSUBSCRIBED', consent_granted: false, updated_at: now })
      .eq('email', email);
  }

  if (verified.scope === 'all') {
    await sb.from('email_suppressions').upsert(
      {
        email,
        reason: 'UNSUBSCRIBE_ALL',
        source: 'ONE_CLICK_UNSUBSCRIBE',
        updated_at: now,
      },
      { onConflict: 'email' }
    );
  }

  return { ok: true, email, scope: verified.scope };
}
