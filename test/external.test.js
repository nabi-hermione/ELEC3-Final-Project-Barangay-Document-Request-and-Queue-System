import { beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { claimStubText, clearQrCache, fetchQrPng, QrServiceError } from '../src/services/qr.js';

const pngResponse = () => new Response(new Uint8Array([137, 80, 78, 71]), { status: 200 });

describe('goQR service (fetch mocked)', () => {
  beforeEach(() => clearQrCache());

  test('success: returns the PNG bytes and sends the text in the URL', async () => {
    const fetchFn = mock.fn(async () => pngResponse());
    const png = await fetchQrPng('BRGY-CLAIM|1', fetchFn);
    assert.deepEqual([...png], [137, 80, 78, 71]);
    assert.match(fetchFn.mock.calls[0].arguments[0], /data=BRGY-CLAIM%7C1/);
    assert.ok(fetchFn.mock.calls[0].arguments[1].signal, 'a timeout signal is passed');
  });

  test('failure: a non-200 answer rejects with a friendly error', async () => {
    const fetchFn = mock.fn(async () => new Response('oops', { status: 500 }));
    await assert.rejects(fetchQrPng('x', fetchFn), QrServiceError);
  });

  test('failure: timeout or no network rejects with a friendly error', async () => {
    const fetchFn = mock.fn(async () => { throw new DOMException('timed out', 'TimeoutError'); });
    await assert.rejects(fetchQrPng('x', fetchFn), /took too long/);
  });

  test('rate limit (429) gets its own message', async () => {
    const fetchFn = mock.fn(async () => new Response('', { status: 429 }));
    await assert.rejects(fetchQrPng('x', fetchFn), /busy/);
  });

  test('boundary: the same text is cached, so goQR is called once', async () => {
    const fetchFn = mock.fn(async () => pngResponse());
    await fetchQrPng('same', fetchFn);
    await fetchQrPng('same', fetchFn);
    assert.equal(fetchFn.mock.callCount(), 1);
  });

  test('negative: empty text is refused before calling goQR', async () => {
    const fetchFn = mock.fn();
    await assert.rejects(fetchQrPng('', fetchFn), /required/);
    assert.equal(fetchFn.mock.callCount(), 0);
  });

  test('claimStubText has the id, queue number and document', () => {
    assert.equal(claimStubText({ id: 7, queue_number: '2026-12-11-003', doc_type: 'clearance' }),
      'BRGY-CLAIM|7|2026-12-11-003|clearance');
  });
});
