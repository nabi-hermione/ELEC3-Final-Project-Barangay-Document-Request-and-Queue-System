import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReadyEmail, EmailServiceError, isEmailConfigured, notifyReady, sendReadyEmail } from '../src/services/email.js';
import { openDb } from '../src/db/index.js';
import { seed } from '../src/db/seed.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const job = {
  to: { email: 'ana@example.com', name: 'Ana Reyes' },
  request: { fullName: 'Ana Reyes', docType: 'clearance', queueNumber: '2026-12-12-006' },
  claimUrl: 'https://app.example/claim.html?id=6',
};

function setEnv() {
  process.env.RESEND_API_KEY = 'test-key';
}
function clearEnv() {
  for (const k of ['RESEND_API_KEY', 'EMAIL_FROM', 'RESEND_API_URL']) delete process.env[k];
}

describe('Resend email service (fetch mocked)', () => {
  beforeEach(setEnv);
  afterEach(clearEnv);

  test('success: posts to Resend with the bearer key, sender, recipient and message', async () => {
    const fetchFn = mock.fn(async () => json({ id: 'email-123' }));
    const result = await sendReadyEmail(job, fetchFn);
    assert.deepEqual(result, { messageId: 'email-123' });
    const [url, options] = fetchFn.mock.calls[0].arguments;
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(options.headers.Authorization, 'Bearer test-key');
    assert.ok(options.signal, 'a timeout signal is passed');
    const body = JSON.parse(options.body);
    assert.match(body.from, /onboarding@resend\.dev/);
    assert.deepEqual(body.to, ['ana@example.com']);
    assert.match(body.subject, /Barangay Clearance is ready for release \(2026-12-12-006\)/);
    assert.match(body.text, /claim\.html\?id=6/);
  });

  test('EMAIL_FROM and RESEND_API_URL can be changed', async () => {
    process.env.RESEND_API_URL = 'https://resend.example';
    process.env.EMAIL_FROM = 'Barangay <noreply@barangay.example>';
    const fetchFn = mock.fn(async () => json({ id: 'x' }));
    await sendReadyEmail(job, fetchFn);
    assert.equal(fetchFn.mock.calls[0].arguments[0], 'https://resend.example/emails');
    assert.equal(JSON.parse(fetchFn.mock.calls[0].arguments[1].body).from, 'Barangay <noreply@barangay.example>');
  });

  test('not set up: nothing is sent', async () => {
    clearEnv();
    assert.equal(isEmailConfigured(), false);
    const fetchFn = mock.fn();
    await assert.rejects(sendReadyEmail(job, fetchFn), /not set up/);
    assert.equal(fetchFn.mock.callCount(), 0);
  });

  test('error: timeout, network down, bad key, rate limit, other recipient than the account owner', async () => {
    await assert.rejects(sendReadyEmail(job, async () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }); }), /took too long/);
    await assert.rejects(sendReadyEmail(job, async () => { throw new TypeError('fetch failed'); }), /could not be reached/);
    await assert.rejects(sendReadyEmail(job, async () => json({}, 401)), /did not accept the API key/);
    await assert.rejects(sendReadyEmail(job, async () => json({}, 429)), /busy/);
    await assert.rejects(
      sendReadyEmail(job, async () => json({ message: 'You can only send testing emails to your own email address' }, 403)),
      (err) => err instanceof EmailServiceError && /only sends to the email of the account owner/.test(err.message));
    await assert.rejects(sendReadyEmail(job, async () => json({ message: 'Invalid `to` field' }, 422)), /error 422: Invalid/);
  });

  test('boundary: an account without an email address is refused before any fetch', async () => {
    const fetchFn = mock.fn();
    await assert.rejects(sendReadyEmail({ ...job, to: { email: '' } }, fetchFn), /no email address/);
    assert.equal(fetchFn.mock.callCount(), 0);
  });
});

describe('buildReadyEmail', () => {
  test('names are escaped in the HTML, plain in the text', () => {
    const mail = buildReadyEmail({ ...job.request, fullName: '<b>Ana</b> & Co', claimUrl: null });
    assert.match(mail.html, /&lt;b&gt;Ana&lt;\/b&gt; &amp; Co/);
    assert.doesNotMatch(mail.html, /<b>Ana/);
    assert.match(mail.text, /Hello <b>Ana<\/b> & Co/);
    assert.doesNotMatch(mail.html, /claim stub<\/a>/);
  });
});

describe('notifyReady', () => {
  test('looks up the resident, sends, and reports sent', async () => {
    const db = openDb(':memory:');
    seed(db);
    const send = mock.fn(async () => ({}));
    const request = db.prepare("SELECT r.id, r.queue_number FROM requests r JOIN users u ON u.id = r.user_id WHERE u.email = 'resident1@example.com' LIMIT 1").get();
    assert.deepEqual(await notifyReady(db, request.id, send), { sent: true });
    assert.equal(send.mock.calls[0].arguments[0].to.email, 'resident1@example.com');
    assert.equal(send.mock.calls[0].arguments[0].request.queueNumber, request.queue_number);
    db.close();
  });

  test('never throws: a failing send or a missing request just reports not sent', async () => {
    const db = openDb(':memory:');
    seed(db);
    const warn = mock.method(console, 'warn', () => {});
    try {
      const failed = await notifyReady(db, 1, async () => { throw new EmailServiceError('The email service took too long.'); });
      assert.equal(failed.sent, false);
      assert.match(failed.reason, /took too long/);
      assert.deepEqual(await notifyReady(db, 99999, async () => ({})), { sent: false, reason: 'request not found' });
    } finally {
      warn.mock.restore();
    }
    db.close();
  });

  test('with the real sender and no Resend key it quietly does nothing', async () => {
    clearEnv();
    const db = openDb(':memory:');
    seed(db);
    assert.deepEqual(await notifyReady(db, 1), { sent: false, reason: 'not set up' });
    db.close();
  });
});
