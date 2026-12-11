import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createInvoice, verifyWebhook, parseWebhook, signFields } from '../src/services/payments.js';

const okFetch = () => mock.fn(async () => ({
  ok: true,
  json: async () => ({ id: 'pr_123', url: 'https://checkout.test/pr_123', status: 'pending' }),
}));

test('createInvoice: resolves with checkout url (mocked)', async () => {
  const f = okFetch();
  const r = await createInvoice({ requestId: 'r1', amount: 100, docType: 'clearance' }, f);
  assert.equal(r.checkoutUrl, 'https://checkout.test/pr_123');
  assert.equal(f.mock.callCount(), 1);
});
test('createInvoice: rejects when provider fails', async () => {
  const f = mock.fn(async () => ({ ok: false, status: 500 }));
  await assert.rejects(createInvoice({ requestId: 'r1', amount: 100 }, f), /HitPay error 500/);
});
test('createInvoice: amount 0 is rejected (boundary)', async () => {
  const f = okFetch();
  await assert.rejects(createInvoice({ requestId: 'r1', amount: 0 }, f), /Free documents/);
  assert.equal(f.mock.callCount(), 0);
});

const fields = { payment_id: 'pay_1', reference_number: 'r1', amount: '100.00', status: 'completed' };

test('verifyWebhook: correct signature passes', () => {
  const signed = { ...fields, hmac: signFields(fields, 'salt123') };
  assert.equal(verifyWebhook(signed, 'salt123'), true);
});
test('verifyWebhook: tampered amount fails', () => {
  const signed = { ...fields, hmac: signFields(fields, 'salt123') };
  assert.equal(verifyWebhook({ ...signed, amount: '1.00' }, 'salt123'), false);
});
test('verifyWebhook: missing hmac fails (boundary)', () => {
  assert.equal(verifyWebhook(fields, 'salt123'), false);
});

test('parseWebhook: completed moves request to ready', () => {
  const r = parseWebhook(fields);
  assert.equal(r.nextStatus, 'ready');
  assert.equal(r.reference, 'pay_1');
});
test('parseWebhook: failed stays for_payment', () => {
  assert.equal(parseWebhook({ ...fields, status: 'failed' }).nextStatus, 'for_payment');
});

test('parseWebhook: unknown status stays for_payment (boundary)', () => {
  const result = parseWebhook({ ...fields, status: 'unknown' });

  assert.equal(result.nextStatus, 'for_payment');
  assert.equal(result.paymentStatus, 'unknown');
});
test('createInvoice: missing requestId is rejected (boundary)', async () => {
  const f = okFetch();

  await assert.rejects(
    createInvoice({ amount: 100, docType: 'clearance' }, f),
    /requestId is required/
  );

  assert.equal(f.mock.callCount(), 0);
});

test('createInvoice: negative amount is rejected (boundary)', async () => {
  const f = okFetch();

  await assert.rejects(
    createInvoice({ requestId: 'r1', amount: -100 }, f),
    /Free documents/
  );

  assert.equal(f.mock.callCount(), 0);
});

test('signFields: generates a SHA-256 HMAC signature (positive)', () => {
  const signature = signFields(fields, 'salt123');

  assert.match(signature, /^[a-f0-9]{64}$/);
});

test('signFields: ignores object key order (boundary)', () => {
  const first = signFields({ payment_id: 'pay_1', amount: '100.00' }, 'salt123');
  const second = signFields({ amount: '100.00', payment_id: 'pay_1' }, 'salt123');

  assert.equal(first, second);
});

test('signFields: ignores existing hmac field (boundary)', () => {
  const first = signFields(fields, 'salt123');
  const second = signFields({ ...fields, hmac: 'existing-signature' }, 'salt123');

  assert.equal(first, second);
});
