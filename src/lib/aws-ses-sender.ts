import {
  SESClient,
  SendEmailCommand,
  SendRawEmailCommand,
  SendEmailCommandInput,
  SendRawEmailCommandInput,
} from '@aws-sdk/client-ses';
import { createServiceClient } from '@/lib/supabase/service';
import { buildUnsubscribeUrl } from '@/lib/email-unsubscribe-token';
import { isSelfHostedEmailsEnabled } from '@/lib/self-hosted';

/**
 * AWS Simple Email Service (SES) Dispatcher
 * Supports 3 isolated sending streams:
 *  - TRANSACTIONAL: alerts@cruciblealgo.com (login, OTP, invoices, kill-switch, broker reconnect)
 *  - UPDATES:       updates@mail.cruciblealgo.com (live market briefs, personalized bot/portfolio updates)
 *  - PROMOTIONAL:   news@mail.cruciblealgo.com (or secondary root domain via AWS_SES_PROMO_FROM)
 */

export type MailType = 'TRANSACTIONAL' | 'UPDATES' | 'PROMOTIONAL';

export interface SESStreamConfig {
  mailType: MailType;
  from: string;
  replyTo: string;
  configurationSetName?: string;
}

export interface SESEmailOptions {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  from?: string;
  replyTo?: string;
  mailType?: MailType;
  campaign?: string;
  skipSuppressionCheck?: boolean;
}

export interface SESDispatchResult {
  success: boolean;
  messageId?: string;
  error?: string;
  suppressed?: boolean;
  provider: 'AWS_SES';
}

export type EligibilityChecker = (
  emails: string[],
  mailType: MailType
) => Promise<{ eligible: string[]; blocked: Array<{ email: string; reason: string }> }>;

let sesClientInstance: SESClient | null = null;
let customEligibilityChecker: EligibilityChecker | null = null;

export function setEligibilityCheckerForTests(checker: EligibilityChecker | null): void {
  customEligibilityChecker = checker;
}

function getSESClient(): SESClient | null {
  const accessKeyId =
    process.env.AWS_ACCESS_KEY_ID ||
    process.env.AWS_SES_ACCESS_KEY_ID ||
    process.env.ACCESS_KEY_ID;
  const secretAccessKey =
    process.env.AWS_SECRET_ACCESS_KEY ||
    process.env.AWS_SES_SECRET_ACCESS_KEY ||
    process.env.SECRET_ACCESS_KEY;
  // Production SES verified domain and 50k/day quota live in us-east-1.
  const region = process.env.AWS_SES_REGION || process.env.SES_REGION || process.env.AWS_REGION || 'us-east-1';

  if (!accessKeyId || !secretAccessKey) {
    return null;
  }

  if (!sesClientInstance) {
    sesClientInstance = new SESClient({
      region,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
  }

  return sesClientInstance;
}

/**
 * Resolves sender address, Reply-To, and SES Configuration Set per mailType.
 * Env-var driven so a dedicated subdomain or secondary root domain can be plugged in without code changes.
 */
export function resolveSESStreamConfig(mailType: MailType = 'TRANSACTIONAL'): SESStreamConfig {
  const supportReplyTo =
    process.env.AWS_SES_SUPPORT_REPLY_TO ||
    process.env.SES_SUPPORT_REPLY_TO ||
    process.env.REPLY_TO_EMAIL ||
    'support@crucible.localhost';

  if (mailType === 'PROMOTIONAL') {
    return {
      mailType,
      from: process.env.AWS_SES_PROMO_FROM || process.env.SES_PROMO_FROM || 'Crucible <news@mail.cruciblealgo.com>',
      replyTo: process.env.AWS_SES_PROMO_REPLY_TO || process.env.SES_PROMO_REPLY_TO || supportReplyTo,
      configurationSetName: process.env.AWS_SES_CONFIG_SET_PROMO || process.env.SES_CONFIG_SET_PROMO || undefined,
    };
  }

  if (mailType === 'UPDATES') {
    return {
      mailType,
      from: process.env.AWS_SES_UPDATES_FROM || process.env.SES_UPDATES_FROM || 'Crucible Briefings <updates@mail.cruciblealgo.com>',
      replyTo: supportReplyTo,
      configurationSetName: process.env.AWS_SES_CONFIG_SET_UPDATES || process.env.SES_CONFIG_SET_UPDATES || undefined,
    };
  }

  return {
    mailType: 'TRANSACTIONAL',
    from:
      process.env.AWS_SES_TRANSACTIONAL_FROM ||
      process.env.SES_TRANSACTIONAL_FROM ||
      process.env.AWS_SES_FROM_EMAIL ||
      process.env.NOTIFICATION_FROM_EMAIL ||
      'Crucible Sentinel <alerts@cruciblealgo.com>',
    replyTo: supportReplyTo,
    configurationSetName: process.env.AWS_SES_CONFIG_SET_TRANSACTIONAL || process.env.SES_CONFIG_SET_TRANSACTIONAL || undefined,
  };
}

/**
 * Checks email_suppressions (all mail types) and email_preferences (UPDATES & PROMOTIONAL).
 */
export async function checkRecipientEligibility(
  emails: string[],
  mailType: MailType
): Promise<{ eligible: string[]; blocked: Array<{ email: string; reason: string }> }> {
  const normalized = emails.map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (normalized.length === 0) {
    return { eligible: [], blocked: [] };
  }

  if (customEligibilityChecker) {
    return customEligibilityChecker(normalized, mailType);
  }

  try {
    const sb = createServiceClient();
    const blockedMap = new Map<string, string>();

    const { data: suppressed, error: supErr } = await sb
      .from('email_suppressions')
      .select('email, reason')
      .in('email', normalized);

    if (!supErr && Array.isArray(suppressed)) {
      for (const row of suppressed) {
        if (row?.email) {
          blockedMap.set(String(row.email).toLowerCase(), `SUPPRESSED:${row.reason || 'BOUNCE_OR_COMPLAINT'}`);
        }
      }
    }

    if (mailType !== 'TRANSACTIONAL') {
      const { data: prefs, error: prefErr } = await sb
        .from('email_preferences')
        .select('email, updates_enabled, promotional_enabled, unsubscribed_all')
        .in('email', normalized);

      if (!prefErr && Array.isArray(prefs)) {
        for (const pref of prefs) {
          const em = String(pref?.email || '').toLowerCase();
          if (!em || blockedMap.has(em)) continue;
          if (pref.unsubscribed_all) {
            blockedMap.set(em, 'UNSUBSCRIBED_ALL');
          } else if (mailType === 'UPDATES' && pref.updates_enabled === false) {
            blockedMap.set(em, 'UPDATES_OPT_OUT');
          } else if (mailType === 'PROMOTIONAL' && pref.promotional_enabled === false) {
            blockedMap.set(em, 'PROMOTIONAL_OPT_OUT');
          }
        }
      }
    }

    const eligible: string[] = [];
    const blocked: Array<{ email: string; reason: string }> = [];
    for (const em of normalized) {
      const reason = blockedMap.get(em);
      if (reason) {
        blocked.push({ email: em, reason });
      } else {
        eligible.push(em);
      }
    }

    return { eligible, blocked };
  } catch {
    // Do not block transactional/system sends if Supabase env is absent in local/test runs
    return { eligible: normalized, blocked: [] };
  }
}

/**
 * Exponential backoff retry utility ONLY for transient throttling/network errors.
 * Permanent errors (e.g. MessageRejected, InvalidParameterValue) fail fast on attempt 0.
 */
export async function executeWithRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  baseDelayMs = 250
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastError = err;
      const errName = String(err?.name || '');
      const errMsg = String(err?.message || '');
      const errCode = String(err?.code || '');
      const statusCode = Number(err?.$metadata?.httpStatusCode || 0);

      const isThrottling =
        errName === 'ThrottlingException' ||
        errName === 'Throttling' ||
        errMsg.includes('Rate exceeded') ||
        errMsg.includes('Maximum sending rate exceeded');
      const isNetwork =
        errCode === 'ECONNRESET' ||
        errCode === 'ETIMEDOUT' ||
        errName === 'TimeoutError' ||
        errName === 'NetworkingError';
      const isServerError = statusCode >= 500 && statusCode < 600;

      if (!isThrottling && !isNetwork && !isServerError) {
        throw err;
      }
      if (attempt === maxRetries - 1) {
        throw err;
      }
      const delay = Math.pow(2, attempt) * baseDelayMs + Math.random() * 50;
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastError;
}

function encodeMimeHeaderWord(value: string): string {
  // Encode non-ASCII subjects safely per RFC 2047
  if (/^[\x20-\x7E]*$/.test(value)) {
    return value;
  }
  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

function stripHtmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Builds an RFC 5322 / MIME multipart/alternative raw email with RFC 8058 one-click
 * List-Unsubscribe headers for UPDATES and PROMOTIONAL streams.
 */
export function buildRawMimeEmail(params: {
  from: string;
  to: string[];
  replyTo?: string;
  subject: string;
  html: string;
  text?: string;
  mailType: MailType;
  unsubscribeUrl?: string;
}): string {
  const boundary = `----=_Part_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const plainText = params.text || stripHtmlToText(params.html);

  const headers: string[] = [
    `From: ${params.from}`,
    `To: ${params.to.join(', ')}`,
  ];

  if (params.replyTo) {
    headers.push(`Reply-To: ${params.replyTo}`);
  }

  headers.push(
    `Subject: ${encodeMimeHeaderWord(params.subject)}`,
    'MIME-Version: 1.0',
    `X-Crucible-Mail-Type: ${params.mailType}`
  );

  if (params.mailType !== 'TRANSACTIONAL') {
    headers.push('Precedence: bulk');
  }

  if (params.unsubscribeUrl) {
    headers.push(`List-Unsubscribe: <${params.unsubscribeUrl}>`);
    headers.push('List-Unsubscribe-Post: List-Unsubscribe=One-Click');
  }

  headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);

  const parts = [
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(plainText, 'utf8').toString('base64'),
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(params.html, 'utf8').toString('base64'),
    `--${boundary}--`,
  ];

  return `${headers.join('\r\n')}\r\n\r\n${parts.join('\r\n')}`;
}

/**
 * Sends a single email via AWS SES with suppression checking, 3-stream routing,
 * RFC 8058 one-click unsubscribe headers (for UPDATES/PROMOTIONAL), and transient retries.
 */
export async function sendViaSES(options: SESEmailOptions): Promise<SESDispatchResult> {
  if (!isSelfHostedEmailsEnabled()) {
    return {
      success: false,
      suppressed: true,
      error: 'Outbound emails disabled in SELF_HOSTED mode (set ENABLE_SELF_HOSTED_EMAILS=true to enable).',
      provider: 'AWS_SES',
    };
  }
  const mailType: MailType = options.mailType || 'TRANSACTIONAL';
  const rawAddresses = Array.isArray(options.to) ? options.to : [options.to];

  let toAddresses = rawAddresses.map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!options.skipSuppressionCheck) {
    const eligibility = await checkRecipientEligibility(toAddresses, mailType);
    toAddresses = eligibility.eligible;
    if (toAddresses.length === 0) {
      const reasons = eligibility.blocked.map((b) => b.reason).join(', ') || 'RECIPIENT_BLOCKED';
      return {
        success: false,
        suppressed: true,
        error: `Suppressed or unsubscribed (${reasons})`,
        provider: 'AWS_SES',
      };
    }
  }

  const client = getSESClient();
  if (!client) {
    return {
      success: false,
      error: 'AWS credentials not configured in environment',
      provider: 'AWS_SES',
    };
  }

  const streamConfig = resolveSESStreamConfig(mailType);
  const fromEmail = options.from || streamConfig.from;
  const replyTo = options.replyTo || streamConfig.replyTo;

  const sesTags: Array<{ Name: string; Value: string }> = [
    { Name: 'Category', Value: mailType },
  ];
  if (options.campaign) {
    sesTags.push({ Name: 'Campaign', Value: options.campaign.replace(/[^a-zA-Z0-9_-]/g, '_') });
  }

  try {
    // Use SendRawEmailCommand for UPDATES and PROMOTIONAL so RFC 8058 List-Unsubscribe headers are attached
    if (mailType === 'UPDATES' || mailType === 'PROMOTIONAL') {
      const primaryRecipient = toAddresses[0];
      const unsubscribeUrl = buildUnsubscribeUrl(primaryRecipient, mailType);
      const rawMime = buildRawMimeEmail({
        from: fromEmail,
        to: toAddresses,
        replyTo,
        subject: options.subject,
        html: options.html,
        text: options.text,
        mailType,
        unsubscribeUrl,
      });

      const rawParams: SendRawEmailCommandInput = {
        Source: fromEmail,
        Destinations: toAddresses,
        RawMessage: {
          Data: Buffer.from(rawMime, 'utf8'),
        },
        Tags: sesTags,
        ConfigurationSetName: streamConfig.configurationSetName,
      };

      const command = new SendRawEmailCommand(rawParams);
      const response = await executeWithRetry(() => client.send(command), 3, 200);
      return {
        success: true,
        messageId: response.MessageId,
        provider: 'AWS_SES',
      };
    }

    const params: SendEmailCommandInput = {
      Source: fromEmail,
      Destination: {
        ToAddresses: toAddresses,
      },
      Tags: sesTags,
      ConfigurationSetName: streamConfig.configurationSetName,
      Message: {
        Subject: {
          Data: options.subject,
          Charset: 'UTF-8',
        },
        Body: {
          Html: {
            Data: options.html,
            Charset: 'UTF-8',
          },
          Text: options.text
            ? {
                Data: options.text,
                Charset: 'UTF-8',
              }
            : undefined,
        },
      },
      ReplyToAddresses: replyTo ? [replyTo] : undefined,
    };

    const command = new SendEmailCommand(params);
    const response = await executeWithRetry(() => client.send(command), 3, 200);
    return {
      success: true,
      messageId: response.MessageId,
      provider: 'AWS_SES',
    };
  } catch (err: any) {
    const errorMsg = err?.message || String(err);
    console.warn(`[AWS SES Dispatch Notice]: ${errorMsg}`);
    return {
      success: false,
      error: errorMsg,
      provider: 'AWS_SES',
    };
  }
}

/**
 * Batch sender for AWS SES with concurrency throttling to respect AWS SES TPS limits.
 */
export async function sendBatchViaSES(
  emails: SESEmailOptions[],
  concurrency = 10,
  interBatchDelayMs = 100
): Promise<{ sent: number; failed: number; suppressed: number; errors: string[] }> {
  let sent = 0;
  let failed = 0;
  let suppressed = 0;
  const errors: string[] = [];

  for (let i = 0; i < emails.length; i += concurrency) {
    const chunk = emails.slice(i, i + concurrency);
    const results = await Promise.allSettled(chunk.map((item) => sendViaSES(item)));

    for (const res of results) {
      if (res.status === 'fulfilled' && res.value.success) {
        sent++;
      } else if (res.status === 'fulfilled' && res.value.suppressed) {
        suppressed++;
      } else {
        failed++;
        const errMsg = res.status === 'fulfilled' ? res.value.error || 'Unknown' : String(res.reason);
        errors.push(errMsg);
      }
    }

    if (i + concurrency < emails.length && interBatchDelayMs > 0) {
      await new Promise((r) => setTimeout(r, interBatchDelayMs));
    }
  }

  return { sent, failed, suppressed, errors };
}
