import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRequest, computeFee, canTransition } from '../src/services/requests.js';

const good = { fullName: 'Juan Dela Cruz', address: 'Purok 1', docType: 'clearance', purpose: 'Employment' };

test('validateRequest: complete input passes', () => {
  assert.equal(validateRequest(good), true);
});
test('validateRequest: missing address throws', () => {
  assert.throws(() => validateRequest({ ...good, address: '' }), /address is required/);
});
test('validateRequest: purpose with exactly 5 chars passes (boundary)', () => {
  assert.equal(validateRequest({ ...good, purpose: 'Loans' }), true);
});

test('computeFee: clearance is 100', () => {
  assert.equal(computeFee('clearance'), 100);
});
test('computeFee: unknown type throws', () => {
  assert.throws(() => computeFee('passport'));
});
test('computeFee: indigency is free (boundary 0)', () => {
  assert.equal(computeFee('indigency'), 0);
});

test('canTransition: submitted to for_payment is allowed', () => {
  assert.equal(canTransition('submitted', 'for_payment'), true);
});
test('canTransition: released to ready is not allowed', () => {
  assert.equal(canTransition('released', 'ready'), false);
});
test('canTransition: unknown status is not allowed (boundary)', () => {
  assert.equal(canTransition('x', 'ready'), false);
});
test('validateRequest: inherited document type is rejected (boundary)', () => {
  assert.throws(
    () => validateRequest({ ...good, docType: 'toString' }),
    /Unknown document type/
  );
});

test('computeFee: inherited document type is rejected (boundary)', () => {
  assert.throws(() => computeFee('toString'), /Unknown document type/);
});

test('validateRequest: purpose shorter than 5 characters is rejected (boundary)', () => {
  assert.throws(
    () => validateRequest({ ...good, purpose: 'Loan' }),
    /at least 5 characters/
  );
});
