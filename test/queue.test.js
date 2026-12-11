import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextQueueNumber } from '../src/services/queue.js';

test('nextQueueNumber: continues after the last number of the day', () => {
  const existing = ['2026-12-10-001', '2026-12-10-002'];
  assert.equal(nextQueueNumber('2026-12-10', existing), '2026-12-10-003');
});
test('nextQueueNumber: invalid date throws', () => {
  assert.throws(() => nextQueueNumber('not-a-date'), /Invalid date/);
});
test('nextQueueNumber: first of a new day resets to 001 (boundary)', () => {
  const existing = ['2026-12-10-015'];
  assert.equal(nextQueueNumber('2026-12-11', existing), '2026-12-11-001');
});