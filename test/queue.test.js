import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  nextQueueNumber,
  formatQueueNumber,
  toDateStr,
} from '../src/services/queue.js';

// NEXT QUEUE NUMBER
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

test('nextQueueNumber: empty queue starts at 001 (boundary)', () => {
  assert.equal(nextQueueNumber('2026-12-12', []), '2026-12-12-001');
});

// FORMAT QUEUE NUMBER
test('formatQueueNumber: formats queue number with padding (positive)', () => {
  assert.equal(formatQueueNumber('2026-12-10', 7), '2026-12-10-007');
});

test('formatQueueNumber: supports numbers above 999 (boundary)', () => {
  assert.equal(formatQueueNumber('2026-12-10', 1000), '2026-12-10-1000');
});

test('formatQueueNumber: formats zero with padding (boundary)', () => {
  assert.equal(formatQueueNumber('2026-12-10', 0), '2026-12-10-000');
});

// DATE CONVERSION
test('toDateStr: converts valid date to YYYY-MM-DD (positive)', () => {
  assert.equal(toDateStr('2026-12-11T10:00:00.000Z'), '2026-12-11');
});

test('toDateStr: rejects invalid date (negative)', () => {
  assert.throws(() => toDateStr('not-a-date'), /Invalid date/);
});

test('toDateStr: converts Date object correctly (boundary)', () => {
  assert.equal(toDateStr(new Date('2026-01-05T00:00:00.000Z')), '2026-01-05');
});