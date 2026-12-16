import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  resolveSESStreamConfig,
  buildRawMimeEmail,
  executeWithRetry,
  sendViaSES,
  setEligibilityCheckerForTests,
} from '../src/lib/aws-ses-sender';
import { formatEmailSubject } from '../src/lib/notification-dispatcher';
import {
  createUnsubscribeToken,
  verifyUnsubscribeToken,
  buildUnsubscribeUrl,
} from '../src/lib/email-unsubscribe-token';
import {
  extractSesSuppressionEvents,
  isValidAwsSnsUrl,
} from '../src/lib/email-suppression-service';
import {
  dispatchMorningMarketNote,
  dispatchEveningMarketWrap,
  dispatchUSMorningMarketNote,
  dispatchUSEveningMarketWrap,
} from '../src/lib/market-email-dispatcher';

async function main() {
  // 1. mailType sender & config-set routing (default + env overrides)
  const prevEnv = {
    txFrom: process.env.AWS_SES_TRANSACTIONAL_FROM,
    upFrom: process.env.AWS_SES_UPDATES_FROM,
    prFrom: process.env.AWS_SES_PROMO_FROM,
    txCfg: process.env.AWS_SES_CONFIG_SET_TRANSACTIONAL,
    upCfg: process.env.AWS_SES_CONFIG_SET_UPDATES,
    prCfg: process.env.AWS_SES_CONFIG_SET_PROMO,
    prReply: process.env.AWS_SES_PROMO_REPLY_TO,
  };

  try {
    delete process.env.AWS_SES_TRANSACTIONAL_FROM;
    delete process.env.AWS_SES_UPDATES_FROM;
    delete process.env.AWS_SES_PROMO_FROM;
    delete process.env.AWS_SES_CONFIG_SET_TRANSACTIONAL;
    delete process.env.AWS_SES_CONFIG_SET_UPDATES;
    delete process.env.AWS_SES_CONFIG_SET_PROMO;
    delete process.env.AWS_SES_PROMO_REPLY_TO;

    const txDefault = resolveSESStreamConfig('TRANSACTIONAL');
    assert.ok(txDefault.from.includes('alerts@cruciblealgo.com'));
    assert.equal(txDefault.replyTo, 'priyankit@cruciblealgo.com');

    const upDefault = resolveSESStreamConfig('UPDATES');
    assert.ok(upDefault.from.includes('updates@mail.cruciblealgo.com'));

    const prDefault = resolveSESStreamConfig('PROMOTIONAL');
    assert.ok(prDefault.from.includes('news@mail.cruciblealgo.com'));

    process.env.AWS_SES_TRANSACTIONAL_FROM = 'Crucible Auth <auth@cruciblealgo.com>';
    process.env.AWS_SES_UPDATES_FROM = 'Crucible Updates <brief@mail.cruciblealgo.com>';
    process.env.AWS_SES_PROMO_FROM = 'Crucible <hello@getcrucible.com>';
    process.env.AWS_SES_PROMO_REPLY_TO = 'marketing@getcrucible.com';
    process.env.AWS_SES_CONFIG_SET_TRANSACTIONAL = 'cs-tx';
    process.env.AWS_SES_CONFIG_SET_UPDATES = 'cs-updates';
    process.env.AWS_SES_CONFIG_SET_PROMO = 'cs-promo';

    assert.equal(resolveSESStreamConfig('TRANSACTIONAL').from, 'Crucible Auth <auth@cruciblealgo.com>');
    assert.equal(resolveSESStreamConfig('TRANSACTIONAL').configurationSetName, 'cs-tx');
    assert.equal(resolveSESStreamConfig('UPDATES').from, 'Crucible Updates <brief@mail.cruciblealgo.com>');
    assert.equal(resolveSESStreamConfig('UPDATES').configurationSetName, 'cs-updates');
    assert.equal(resolveSESStreamConfig('PROMOTIONAL').from, 'Crucible <hello@getcrucible.com>');
    assert.equal(resolveSESStreamConfig('PROMOTIONAL').replyTo, 'marketing@getcrucible.com');
    assert.equal(resolveSESStreamConfig('PROMOTIONAL').configurationSetName, 'cs-promo');
  } finally {
    Object.entries({
      AWS_SES_TRANSACTIONAL_FROM: prevEnv.txFrom,
      AWS_SES_UPDATES_FROM: prevEnv.upFrom,
      AWS_SES_PROMO_FROM: prevEnv.prFrom,
      AWS_SES_CONFIG_SET_TRANSACTIONAL: prevEnv.txCfg,
      AWS_SES_CONFIG_SET_UPDATES: prevEnv.upCfg,
      AWS_SES_CONFIG_SET_PROMO: prevEnv.prCfg,
      AWS_SES_PROMO_REPLY_TO: prevEnv.prReply,
    }).forEach(([k, v]) => {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    });
  }

  // 2. Zero personal Gmail references across src/ and scripts/
  const forbiddenPersonalEmail = ['grooming', 'forguys', '@gmail.com'].join('');
  function scanDir(dir: string): string[] {
    const hits: string[] = [];
    if (!fs.existsSync(dir)) return hits;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        hits.push(...scanDir(full));
      } else if (entry.isFile()) {
        const content = fs.readFileSync(full, 'utf8');
        if (content.toLowerCase().includes(forbiddenPersonalEmail)) {
          hits.push(full);
        }
      }
    }
    return hits;
  }
  const root = path.resolve(__dirname, '..');
  assert.deepEqual(scanDir(path.join(root, 'src')), []);
  assert.deepEqual(scanDir(path.join(root, 'scripts')), []);

  // Subject prefix dedup
  assert.equal(
    formatEmailSubject('[Crucible Morning Brief] Nifty Outlook', 'UPDATES'),
    '[Crucible Morning Brief] Nifty Outlook'
  );
  assert.equal(
    formatEmailSubject('Kill Switch Triggered', 'TRANSACTIONAL'),
    '[Crucible] Kill Switch Triggered'
  );
  assert.equal(
    formatEmailSubject('Weekly Quantitative Intelligence Report', 'PROMOTIONAL'),
    'Weekly Quantitative Intelligence Report'
  );

  // 3. RFC 8058 List-Unsubscribe raw MIME formatting & signed token round-trip
  const token = createUnsubscribeToken('Trader@Example.com', 'promotional');
  const verified = verifyUnsubscribeToken(token);
  assert.ok(verified);
  assert.equal(verified!.email, 'trader@example.com');
  assert.equal(verified!.scope, 'promotional');
  assert.equal(verifyUnsubscribeToken(`${token}tampered`), null);

  const unsubUrl = buildUnsubscribeUrl('trader@example.com', 'PROMOTIONAL');
  assert.ok(unsubUrl.includes('/api/email/unsubscribe?token='));

  const rawMime = buildRawMimeEmail({
    from: 'Crucible <news@mail.cruciblealgo.com>',
    to: ['trader@example.com'],
    replyTo: 'priyankit@cruciblealgo.com',
    subject: 'Q4 Quant Release',
    html: '<p>Hello <b>Trader</b></p>',
    mailType: 'PROMOTIONAL',
    unsubscribeUrl: unsubUrl,
  });
  assert.ok(rawMime.includes(`List-Unsubscribe: <${unsubUrl}>`));
  assert.ok(rawMime.includes('List-Unsubscribe-Post: List-Unsubscribe=One-Click'));
  assert.ok(rawMime.includes('Precedence: bulk'));
  assert.ok(rawMime.includes('X-Crucible-Mail-Type: PROMOTIONAL'));

  // 4. Bounce/complaint suppression extraction, SNS URL validation, and suppression blocking
  assert.equal(isValidAwsSnsUrl('https://sns.us-east-1.amazonaws.com/SimpleNotificationService-123.pem'), true);
  assert.equal(isValidAwsSnsUrl('https://evil.example.com/cert.pem'), false);

  const hardBounceEvents = extractSesSuppressionEvents(
    {
      notificationType: 'Bounce',
      bounce: {
        bounceType: 'Permanent',
        bounceSubType: 'General',
        bouncedRecipients: [{ emailAddress: 'BouncedUser@Example.com', diagnosticCode: '550 5.1.1 User unknown' }],
      },
    },
    'sns-msg-1'
  );
  assert.equal(hardBounceEvents.length, 1);
  assert.equal(hardBounceEvents[0].email, 'bounceduser@example.com');
  assert.equal(hardBounceEvents[0].reason, 'HARD_BOUNCE');

  const transientBounceEvents = extractSesSuppressionEvents({
    notificationType: 'Bounce',
    bounce: {
      bounceType: 'Transient',
      bouncedRecipients: [{ emailAddress: 'temp@example.com' }],
    },
  });
  assert.equal(transientBounceEvents.length, 0);

  const complaintEvents = extractSesSuppressionEvents({
    eventType: 'Complaint',
    complaint: {
      complaintFeedbackType: 'abuse',
      complainedRecipients: [{ emailAddress: 'Complainer@Example.com' }],
    },
  });
  assert.equal(complaintEvents.length, 1);
  assert.equal(complaintEvents[0].reason, 'COMPLAINT');

  try {
    setEligibilityCheckerForTests(async (emails) => ({
      eligible: [],
      blocked: emails.map((email) => ({ email, reason: 'SUPPRESSED:HARD_BOUNCE' })),
    }));
    const blockedRes = await sendViaSES({
      to: 'bounceduser@example.com',
      subject: 'Test',
      html: '<p>Hi</p>',
      mailType: 'TRANSACTIONAL',
    });
    assert.equal(blockedRes.success, false);
    assert.equal(blockedRes.suppressed, true);
  } finally {
    setEligibilityCheckerForTests(null);
  }

  // 5. executeWithRetry fails fast on permanent errors & market briefs abort on missing live data
  let attempts = 0;
  await assert.rejects(async () => {
    await executeWithRetry(async () => {
      attempts++;
      const err: any = new Error('Email address is not verified');
      err.name = 'MessageRejected';
      throw err;
    }, 3, 10);
  }, /Email address is not verified/);
  assert.equal(attempts, 1, 'Permanent SES errors must fail fast without retrying');

  const emptyMacro = async () => ({
    spot_price: null,
    change: null,
    change_pct: null,
    high: null,
    low: null,
    prev_close: null,
    market_time: null,
    india_vix: null,
    vix_state: null,
    data_source: 'NONE',
  });
  const emptyQuote = async () => null;

  const nsePreAbort = await dispatchMorningMarketNote({
    macroQuoteFn: emptyMacro,
    fetchQuoteFn: emptyQuote,
  });
  assert.equal(nsePreAbort.sent, 0);
  assert.ok(nsePreAbort.error?.includes('LIVE_MARKET_DATA_UNAVAILABLE'));

  const nsePostAbort = await dispatchEveningMarketWrap({
    macroQuoteFn: emptyMacro,
    fetchQuoteFn: emptyQuote,
  });
  assert.equal(nsePostAbort.sent, 0);
  assert.ok(nsePostAbort.error?.includes('LIVE_MARKET_DATA_UNAVAILABLE'));

  const usPreAbort = await dispatchUSMorningMarketNote({ fetchQuoteFn: emptyQuote });
  assert.equal(usPreAbort.sent, 0);
  assert.ok(usPreAbort.error?.includes('LIVE_MARKET_DATA_UNAVAILABLE'));

  const usPostAbort = await dispatchUSEveningMarketWrap({ fetchQuoteFn: emptyQuote });
  assert.equal(usPostAbort.sent, 0);
  assert.ok(usPostAbort.error?.includes('LIVE_MARKET_DATA_UNAVAILABLE'));

  console.log('ALL_EMAIL_SYSTEM_TESTS_PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
