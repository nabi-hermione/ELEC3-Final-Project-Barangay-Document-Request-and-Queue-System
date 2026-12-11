// Runs the SAME business rules our unit tests check, but against the AI slop version.
// Run:  npm run test:slop     (failures are expected: that is the point of the comparison)
// This file is not named *.test.* on purpose, so `npm test` does not pick it up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { FEES } from '../src/services/requests.js';
import { nextQueueNumber } from '../src/services/queue.js';

const form = readFileSync(new URL('./document-request.html', import.meta.url), 'utf8');
const dashboard = readFileSync(new URL('./dashboard.html', import.meta.url), 'utf8');

// Fees as the slop form shows them: value="Barangay Clearance" data-price="50"
const slopPrices = Object.fromEntries(
  [...form.matchAll(/value="([^"]+)" data-price="(\d+)"/g)].map(([, name, price]) => [name, Number(price)]));

// Pull generateReference() out of the slop page and run it with a fake localStorage
function slopGenerateReference(storage, now) {
  const source = form.match(/function generateReference\(\) \{[\s\S]*?\n {4}\}/)[0];
  const localStorage = {
    getItem: (k) => storage[k] ?? null,
    setItem: (k, v) => { storage[k] = String(v); },
  };
  const FixedDate = class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } };
  return vm.runInNewContext(`${source}; generateReference()`, { localStorage, Date: FixedDate, Number, String });
}

test('fees match the barangay fee table (clearance 100, residency 50, indigency 0)', () => {
  assert.equal(slopPrices['Barangay Clearance'], FEES.clearance);
  assert.equal(slopPrices['Certificate of Residency'], FEES.residency);
  assert.equal(slopPrices['Certificate of Indigency'], FEES.indigency);
});

test('only the three supported documents can be requested', () => {
  assert.deepEqual(Object.keys(slopPrices).length, Object.keys(FEES).length);
});

test('fee is computed on the server, not read from the browser', () => {
  assert.doesNotMatch(form, /data-price=/, 'price comes from an HTML attribute the user can edit');
});

test('queue number resets to 001 on a new day (boundary)', () => {
  const storage = {};
  slopGenerateReference(storage, '2026-12-10T09:00:00');
  const nextDay = slopGenerateReference(storage, '2026-12-11T09:00:00');
  assert.equal(nextQueueNumber('2026-12-11', ['2026-12-10-001']), '2026-12-11-001');   // ours
  assert.match(nextDay, /001$/, `slop gave ${nextDay}`);
});

test('two residents never get the same number', () => {
  const a = slopGenerateReference({}, '2026-12-11T09:00:00');   // phone of resident A
  const b = slopGenerateReference({}, '2026-12-11T09:05:00');   // phone of resident B
  assert.notEqual(a, b, 'the counter lives in each browser, so both get the same number');
});

test('the request is saved somewhere (API call), not faked with setTimeout', () => {
  assert.match(form, /fetch\(/);
});

test('status cannot skip steps (submitted -> released is refused)', () => {
  assert.match(form + dashboard, /canTransition|status/i);
  assert.match(form + dashboard, /fetch\(/, 'there is no status workflow, only hard-coded sample rows');
});

test('queue number on the dashboard comes from real data', () => {
  assert.doesNotMatch(dashboard, /Queue Number: A-025/, 'the queue number is hard-coded');
});

test('errors are shown on the page, not with alert()', () => {
  assert.doesNotMatch(form + dashboard, /alert\(/);
});

test('user text is never put into innerHTML', () => {
  assert.doesNotMatch(form, /innerHTML\s*=\s*[^'"`]*getField/);
});
