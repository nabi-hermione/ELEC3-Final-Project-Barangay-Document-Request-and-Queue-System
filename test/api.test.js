import { after, before, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db/index.js';
import { seed, TEST_PASSWORDS } from '../src/db/seed.js';
import { signFields } from '../src/services/payments.js';

process.env.NODE_ENV = 'test';
process.env.HITPAY_SALT = 'test-salt';

let server;
let baseUrl;
let db;
let folder;

const createInvoice = mock.fn(async ({ requestId }) => ({
  invoiceId: `inv-${requestId}`,
  checkoutUrl: 'https://sandbox.example/checkout',
  status: 'pending',
}));

const fetchQrPng = mock.fn(async () => Buffer.from([137, 80, 78, 71]));

// fake PSGC: answers by URL like the real files
const psgcFetch = mock.fn(async (url) => {
  const data = url.endsWith('/provinces.json')
    ? [{ code: '012800000', name: 'Ilocos Norte' }]
    : url.includes('/provinces/012800000/')
      ? [{ code: '012801000', name: 'Adams' }]
      : url.includes('/cities-municipalities/012801000/')
        ? [{ code: '012801001', name: 'Adams (Pob.)' }]
        : null;

  return data ? Response.json(data) : new Response('Not found', { status: 404 });
});

const sendReadyEmail = mock.fn(async () => ({ messageId: 'msg-1' }));

const getHolidays = mock.fn(async (year) => [
  { date: `${year}-12-25`, name: 'Christmas Day', national: true },
]);

// Tiny client that keeps the login cookie and supports JSON and FormData.
function client() {
  let cookie = '';

  return async (method, url, body) => {
    const isFormData = body instanceof FormData;

    const res = await fetch(baseUrl + url, {
      method,
      headers: {
        ...(body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
        Cookie: cookie,
      },
      body: body === undefined
        ? undefined
        : (isFormData ? body : JSON.stringify(body)),
    });

    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];

    const type = res.headers.get('content-type') ?? '';
    const data = type.includes('json') ? await res.json() : await res.text();

    return { status: res.status, data };
  };
}

// Creates a multipart registration form with a valid test PDF.
function registrationForm(fields) {
  const form = new FormData();

  for (const [key, value] of Object.entries(fields)) {
    form.append(key, value);
  }

  const pdf = new Blob(
    ['%PDF-1.4\nTest residence document for registration\n'],
    { type: 'application/pdf' },
  );

  form.append('idDocument', pdf, 'test-id.pdf');

  return form;
}

async function cookieFor(role) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: `${role}1@example.com`,
      password: TEST_PASSWORDS[role],
    }),
  });

  return res.headers.get('set-cookie').split(';')[0];
}

async function loginAs(role) {
  const call = client();

  const res = await call('POST', '/api/auth/login', {
    email: `${role}1@example.com`,
    password: TEST_PASSWORDS[role],
  });

  assert.equal(res.status, 200);
  return call;
}

const goodRequest = {
  fullName: 'Juan Dela Cruz',
  address: '12 Rizal St.',
  docType: 'clearance',
  purpose: 'Employment requirement',
};

before(async () => {
  folder = mkdtempSync(path.join(tmpdir(), 'brgy-'));
  db = await openDb(':memory:');

  process.env.HITPAY_API_KEY = 'test-key';

  const app = createApp(db, {
    createInvoice,
    fetchQrPng,
    getHolidays,
    psgcFetch,
    sendReadyEmail,
    releaseLogFile: path.join(folder, 'release.jsonl'),
    reportDir: path.join(folder, 'reports'),
  });

  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });

  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  rmSync(folder, { recursive: true, force: true });
});

beforeEach(async () => {
  await seed(db);
  createInvoice.mock.resetCalls();
});

describe('auth', () => {
  test('register a new resident (positive)', async () => {
    const call = client();

    const res = await call(
      'POST',
      '/api/auth/register',
      registrationForm({
        name: 'Ana Reyes',
        email: 'ana@example.com',
        password: 'longpassword',
        address: '12 Rizal St., Barangay Adams (Pob.), Adams, Ilocos Norte',
      }),
    );

    assert.equal(res.status, 201);
    assert.equal(res.data.role, 'resident');
    assert.equal(res.data.verification_status, 'pending');

    const me = await call('GET', '/api/auth/me');

    assert.equal(
      me.data.address,
      '12 Rizal St., Barangay Adams (Pob.), Adams, Ilocos Norte',
    );
    assert.equal(me.data.verification_status, 'pending');
  });

  test('register without an address, or with a very long one, is rejected (negative, boundary)', async () => {
    const none = await client()(
      'POST',
      '/api/auth/register',
      registrationForm({
        name: 'No Address',
        email: 'noaddr@example.com',
        password: 'longpassword',
      }),
    );

    assert.equal(none.status, 400);
    assert.match(none.data.error, /Enter your address/);

    const blank = await client()(
      'POST',
      '/api/auth/register',
      registrationForm({
        name: 'Blank',
        email: 'blank@example.com',
        password: 'longpassword',
        address: '    ',
      }),
    );

    assert.equal(blank.status, 400);

    const long = await client()(
      'POST',
      '/api/auth/register',
      registrationForm({
        name: 'Long',
        email: 'long@example.com',
        password: 'longpassword',
        address: 'x'.repeat(201),
      }),
    );

    assert.equal(long.status, 400);
    assert.match(long.data.error, /at most 200/);

    const max = await client()(
      'POST',
      '/api/auth/register',
      registrationForm({
        name: 'Max',
        email: 'max@example.com',
        password: 'longpassword',
        address: 'x'.repeat(200),
      }),
    );

    assert.equal(max.status, 201);
  });

  test('register with a short password and bad email shows clear errors (negative)', async () => {
    const res = await client()(
      'POST',
      '/api/auth/register',
      registrationForm({
        name: 'Ana',
        email: 'not-an-email',
        password: 'short',
        address: '1 Luna St.',
      }),
    );

    assert.equal(res.status, 400);
    assert.match(res.data.error, /valid email/);
    assert.match(res.data.error, /at least 8 characters/);
  });

  test('register with an email that already exists (boundary)', async () => {
    const res = await client()(
      'POST',
      '/api/auth/register',
      registrationForm({
        name: 'Copy',
        email: 'RESIDENT1@example.com',
        password: 'longpassword',
        address: '1 Luna St.',
      }),
    );

    assert.equal(res.status, 409);
  });

  test('wrong password gives 401 and /me needs a login', async () => {
    const call = client();

    const bad = await call('POST', '/api/auth/login', {
      email: 'resident1@example.com',
      password: 'nope',
    });

    assert.equal(bad.status, 401);
    assert.equal(bad.data.error, 'Wrong email or password.');
    assert.equal((await call('GET', '/api/auth/me')).status, 401);
  });
});

describe('requests', () => {
  test('resident submits a request and gets a queue number and server-side fee', async () => {
    const resident = await loginAs('resident');

    const res = await resident('POST', '/api/requests', {
      ...goodRequest,
      fee: 0,
    });

    assert.equal(res.status, 201);
    assert.equal(res.data.fee, 100);
    assert.equal(res.data.status, 'submitted');
    assert.match(res.data.queueNumber, /^\d{4}-\d{2}-\d{2}-\d{3}$/);
  });

  test('missing purpose is rejected with a clear message', async () => {
    const resident = await loginAs('resident');

    const res = await resident('POST', '/api/requests', {
      ...goodRequest,
      purpose: '',
    });

    assert.equal(res.status, 400);
    assert.equal(res.data.error, 'purpose is required');
  });

  test('pending resident cannot view or create document requests (403)', async () => {
    await db.run(
      "UPDATE users SET verification_status = 'pending' WHERE email = ?",
      'resident1@example.com',
    );

    const resident = await loginAs('resident');

    const list = await resident('GET', '/api/requests');

    assert.equal(list.status, 403);
    assert.match(list.data.error, /not yet verified/i);

    const create = await resident('POST', '/api/requests', goodRequest);

    assert.equal(create.status, 403);
    assert.match(create.data.error, /not yet verified/i);
  });

  test('rejected resident cannot create document requests (403)', async () => {
    await db.run(
      "UPDATE users SET verification_status = 'rejected' WHERE email = ?",
      'resident1@example.com',
    );

    const resident = await loginAs('resident');

    const create = await resident('POST', '/api/requests', goodRequest);

    assert.equal(create.status, 403);
    assert.match(create.data.error, /not yet verified/i);
  });
  test('residents only see their own requests; staff see all', async () => {
    const resident = await loginAs('resident');

    const mine = await resident('GET', '/api/requests');
    const me = await resident('GET', '/api/auth/me');

    assert.ok(mine.data.length > 0);
    assert.ok(mine.data.every((r) => r.userId === me.data.id));

    const secretary = await loginAs('secretary');
    assert.equal((await secretary('GET', '/api/requests')).data.length, 30);
  });

  test("a resident cannot open someone else's request", async () => {
    const secretary = await loginAs('secretary');

    const other = (await secretary('GET', '/api/requests'))
      .data.find((r) => r.userId !== 1);

    const resident = await loginAs('resident');

    assert.equal(
      (await resident('GET', `/api/requests/${other.id}`)).status,
      404,
    );
  });

  test('edit and cancel only while submitted', async () => {
    const resident = await loginAs('resident');

    const created = (await resident('POST', '/api/requests', goodRequest)).data;

    const edited = await resident(
      'PUT',
      `/api/requests/${created.id}`,
      { docType: 'indigency' },
    );

    assert.equal(edited.data.fee, 0);

    assert.equal(
      (await resident('DELETE', `/api/requests/${created.id}`)).status,
      204,
    );

    assert.equal(
      (await resident('GET', `/api/requests/${created.id}`)).status,
      404,
    );
  });

  test('a resident cannot change status (403)', async () => {
    const resident = await loginAs('resident');

    const created = (await resident('POST', '/api/requests', goodRequest)).data;

    const res = await resident(
      'PUT',
      `/api/requests/${created.id}/status`,
      { status: 'ready' },
    );

    assert.equal(res.status, 403);
  });
});

describe('status workflow and release', () => {
  test('secretary moves submitted -> for_payment, cannot skip to released', async () => {
    const resident = await loginAs('resident');

    const created = (await resident('POST', '/api/requests', goodRequest)).data;

    const secretary = await loginAs('secretary');

    const skip = await secretary(
      'PUT',
      `/api/requests/${created.id}/status`,
      { status: 'released' },
    );

    assert.equal(skip.status, 409);

    const ok = await secretary(
      'PUT',
      `/api/requests/${created.id}/status`,
      { status: 'for_payment' },
    );

    assert.equal(ok.data.status, 'for_payment');
  });

  test('a paid document cannot go straight to ready', async () => {
    const resident = await loginAs('resident');

    const created = (await resident('POST', '/api/requests', goodRequest)).data;

    const secretary = await loginAs('secretary');

    const res = await secretary(
      'PUT',
      `/api/requests/${created.id}/status`,
      { status: 'ready' },
    );

    assert.equal(res.status, 409);
  });

  test('release needs a receiver and writes the release log', async () => {
    const secretary = await loginAs('secretary');

    const ready = (await secretary('GET', '/api/requests?status=ready')).data[0];

    const noName = await secretary(
      'PUT',
      `/api/requests/${ready.id}/status`,
      { status: 'released' },
    );

    assert.equal(noName.status, 400);

    const before = (await secretary('GET', '/api/release-log')).data.length;

    const res = await secretary(
      'PUT',
      `/api/requests/${ready.id}/status`,
      { status: 'released', receiver: 'Maria Santos' },
    );

    assert.equal(res.data.status, 'released');

    assert.equal(
      (await secretary('GET', '/api/release-log')).data.length,
      before + 1,
    );
  });

  test("today's queue lists today's requests in order", async () => {
    const secretary = await loginAs('secretary');

    const res = await secretary('GET', '/api/requests/queue/today');

    assert.equal(res.status, 200);

    const numbers = res.data.map((r) => r.queueNumber);
    assert.deepEqual(numbers, [...numbers].sort());
  });
});

describe('payments (HitPay mocked)', () => {
  async function requestForPayment() {
    const resident = await loginAs('resident');

    const created = (await resident('POST', '/api/requests', goodRequest)).data;

    const secretary = await loginAs('secretary');

    await secretary(
      'PUT',
      `/api/requests/${created.id}/status`,
      { status: 'for_payment' },
    );

    return { resident, created };
  }

  test('pay creates a test invoice with the amount from the database', async () => {
    const { resident, created } = await requestForPayment();

    const res = await resident('POST', `/api/requests/${created.id}/pay`);

    assert.equal(res.status, 201);
    assert.equal(res.data.testMode, true);
    assert.equal(createInvoice.mock.callCount(), 1);
    assert.equal(createInvoice.mock.calls[0].arguments[0].amount, 100);
  });

  test('pay fails with a friendly message when HitPay is down', async () => {
    const { resident, created } = await requestForPayment();

    createInvoice.mock.mockImplementationOnce(async () => {
      throw new Error('HitPay error 500');
    });

    const res = await resident('POST', `/api/requests/${created.id}/pay`);

    assert.equal(res.status, 502);
    assert.match(res.data.error, /try again/);
  });

  test('rejected resident cannot start a payment (403)', async () => {
    const { resident, created } = await requestForPayment();

    await db.run(
      "UPDATE users SET verification_status = 'rejected' WHERE email = ?",
      'resident1@example.com',
    );

    createInvoice.mock.resetCalls();

    const res = await resident('POST', `/api/requests/${created.id}/pay`);

    assert.equal(res.status, 403);
    assert.match(res.data.error, /not yet verified/i);
    assert.equal(createInvoice.mock.callCount(), 0);
  });
  test('webhook with a good signature marks the request ready; bad signature is refused', async () => {
    const { resident, created } = await requestForPayment();

    await resident('POST', `/api/requests/${created.id}/pay`);

    const fields = {
      reference_number: String(created.id),
      status: 'completed',
      payment_id: 'PAY-123',
    };

    const send = (body) => fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body),
    });

    assert.equal((await send({ ...fields, hmac: 'wrong' })).status, 401);

    assert.equal(
      (await send({
        ...fields,
        hmac: signFields(fields, 'test-salt'),
      })).status,
      200,
    );

    const after = (await resident(
      'GET',
      `/api/requests/${created.id}`,
    )).data;

    assert.equal(after.status, 'ready');
    assert.equal(after.payment.reference, 'PAY-123');

    assert.equal(
      sendReadyEmail.mock.calls.at(-1).arguments[0].request.queueNumber,
      created.queueNumber,
    );
  });
});

describe('ready for release email (Brevo mocked)', () => {
  const free = { ...goodRequest, docType: 'indigency' };

  test('marking a free document ready emails the resident', async () => {
    sendReadyEmail.mock.resetCalls();
    process.env.APP_URL = 'https://app.example';

    after(() => {
      delete process.env.APP_URL;
    });

    const resident = await loginAs('resident');
    const created = (await resident('POST', '/api/requests', free)).data;

    const secretary = await loginAs('secretary');

    const res = await secretary(
      'PUT',
      `/api/requests/${created.id}/status`,
      { status: 'ready' },
    );

    assert.equal(res.data.status, 'ready');
    assert.equal(sendReadyEmail.mock.callCount(), 1);

    const arg = sendReadyEmail.mock.calls[0].arguments[0];

    assert.equal(arg.to.email, 'resident1@example.com');
    assert.equal(arg.request.queueNumber, created.queueNumber);
    assert.equal(
      arg.claimUrl,
      `https://app.example/claim.html?id=${created.id}`,
    );
  });

  test('other status changes do not send an email', async () => {
    sendReadyEmail.mock.resetCalls();

    const resident = await loginAs('resident');
    const created = (await resident('POST', '/api/requests', goodRequest)).data;

    const secretary = await loginAs('secretary');

    await secretary(
      'PUT',
      `/api/requests/${created.id}/status`,
      { status: 'for_payment' },
    );

    assert.equal(sendReadyEmail.mock.callCount(), 0);
  });

  test('a failing email service never blocks or undoes the status change', async () => {
    const { EmailServiceError } = await import('../src/services/email.js');

    sendReadyEmail.mock.mockImplementationOnce(async () => {
      throw new EmailServiceError('The email service took too long.');
    });

    const resident = await loginAs('resident');
    const created = (await resident('POST', '/api/requests', free)).data;

    const secretary = await loginAs('secretary');

    const res = await secretary(
      'PUT',
      `/api/requests/${created.id}/status`,
      { status: 'ready' },
    );

    assert.equal(res.status, 200);

    assert.equal(
      (await resident('GET', `/api/requests/${created.id}`)).data.status,
      'ready',
    );
  });
});

describe('claim stub QR', () => {
  test('ready request gives a PNG; submitted request is refused', async () => {
    const resident = await loginAs('resident');

    const mine = (await resident('GET', '/api/requests')).data;

    const ready = mine.find(
      (r) => r.status === 'ready' || r.status === 'released',
    );

    const res = await fetch(
      `${baseUrl}/api/requests/${ready.id}/qr`,
      { headers: { Cookie: await cookieFor('resident') } },
    );

    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/png');

    const created = (await resident('POST', '/api/requests', goodRequest)).data;

    assert.equal(
      (await resident('GET', `/api/requests/${created.id}/qr`)).status,
      409,
    );
  });

  test('QR service down gives 503 with a message', async () => {
    const { QrServiceError } = await import('../src/services/qr.js');

    fetchQrPng.mock.mockImplementationOnce(async () => {
      throw new QrServiceError('The QR service took too long.');
    });

    const secretary = await loginAs('secretary');
    const ready = (await secretary('GET', '/api/requests?status=ready')).data[0];

    const res = await secretary('GET', `/api/requests/${ready.id}/qr`);

    assert.equal(res.status, 503);
    assert.match(res.data.error, /took too long/);
  });
});

describe('holidays API', () => {
  test('lists holidays and skips Christmas for the claim date', async () => {
    const call = client();

    const list = await call('GET', '/api/holidays?year=2026');

    assert.equal(list.data[0].name, 'Christmas Day');

    const next = await call(
      'GET',
      '/api/holidays/next-working-day?date=2026-12-25',
    );

    assert.deepEqual(next.data, {
      from: '2026-12-25',
      date: '2026-12-28',
      skippedHoliday: 'Christmas Day',
    });
  });

  test('bad year gives 400; service down gives 503', async () => {
    const call = client();

    assert.equal((await call('GET', '/api/holidays?year=abc')).status, 400);

    const { HolidayServiceError } = await import('../src/services/holidays.js');

    getHolidays.mock.mockImplementationOnce(async () => {
      throw new HolidayServiceError('The holiday service took too long.');
    });

    const down = await call('GET', '/api/holidays?year=2026');

    assert.equal(down.status, 503);
    assert.match(down.data.error, /took too long/);
  });
});

describe('PSGC address API', () => {
  test('provinces, cities and barangays for the request form', async () => {
    const call = client();

    const provinces = await call('GET', '/api/psgc/provinces');

    assert.equal(provinces.status, 200);

    assert.deepEqual(
      provinces.data.map((p) => p.name),
      ['Metro Manila (NCR)', 'Ilocos Norte'],
    );

    const cities = await call('GET', '/api/psgc/provinces/012800000/cities');

    assert.deepEqual(cities.data, [
      { code: '012801000', name: 'Adams' },
    ]);

    const barangays = await call(
      'GET',
      '/api/psgc/cities/012801000/barangays',
    );

    assert.deepEqual(barangays.data, [
      { code: '012801001', name: 'Adams (Pob.)' },
    ]);
  });

  test('bad code gives 400, unknown place 404, service down 503', async () => {
    const call = client();

    const bad = await call('GET', '/api/psgc/provinces/abc/cities');

    assert.equal(bad.status, 400);
    assert.match(bad.data.error, /9 digits/);

    assert.equal(
      (await call('GET', '/api/psgc/cities/999999999/barangays')).status,
      404,
    );

    psgcFetch.mock.mockImplementationOnce(async () => {
      throw new TypeError('fetch failed');
    });

    const down = await call('GET', '/api/psgc/provinces/012900000/cities');

    assert.equal(down.status, 503);
    assert.match(down.data.error, /could not be reached/);
  });
});

describe('pages', () => {
  test('static pages are served', async () => {
    for (const page of [
      '/',
      '/login.html',
      '/register.html',
      '/verification.html',
      '/resident.html',
      '/secretary.html',
      '/captain.html',
      '/claim.html',
    ]) {
      assert.equal((await fetch(baseUrl + page)).status, 200, page);
    }
  });

  test('architecture page is at /architecture and docs/architecture.html is the same file', async () => {
    const res = await fetch(`${baseUrl}/architecture`);

    assert.equal(res.status, 200);

    const html = await res.text();

    assert.match(html, /Status legend/);

    const { readFileSync } = await import('node:fs');

    assert.equal(
      readFileSync('docs/architecture.html', 'utf8'),
      readFileSync('public/architecture.html', 'utf8'),
      'copy public/architecture.html to docs/architecture.html after editing',
    );
  });

  test('compare page shows screenshots but never serves the slop pages', async () => {
    assert.equal((await fetch(`${baseUrl}/compare`)).status, 200);

    assert.equal(
      (await fetch(`${baseUrl}/compare/slop/dashboard-desktop.png`)).status,
      200,
    );

    assert.equal(
      (await fetch(`${baseUrl}/compare/real/real-dashboard-desktop.png`)).status,
      200,
    );

    assert.notEqual(
      (await fetch(`${baseUrl}/ai-slop/dashboard.html`)).status,
      200,
    );

    assert.notEqual(
      (await fetch(`${baseUrl}/compare/slop/../dashboard.html`)).status,
      200,
    );
  });

  test('HitPay return URL redirects to the resident page', async () => {
    const res = await fetch(`${baseUrl}/requests/5`, {
      redirect: 'manual',
    });

    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/resident.html?paid=5');
  });
});

describe('captain', () => {
  test('monthly report, CSV download and bad month', async () => {
    const captain = await loginAs('captain');

    const month = new Date().toISOString().slice(0, 7);

    const report = await captain('GET', `/api/reports/${month}`);

    assert.equal(report.status, 200);
    assert.ok(report.data.total > 0);

    const csv = await captain('GET', `/api/reports/${month}/csv`);

    assert.equal(csv.status, 200);
    assert.match(csv.data, /^\uFEFF?Category,Item,Count/);
    assert.match(csv.data, /Document,Barangay Clearance,\d+/);

    const pdf = await fetch(
      `${baseUrl}/api/reports/${month}/pdf`,
      { headers: { Cookie: await cookieFor('captain') } },
    );

    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    assert.match(
      pdf.headers.get('content-disposition'),
      /report-\d{4}-\d{2}\.pdf/,
    );

    assert.equal(
      Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(),
      '%PDF-',
    );

    assert.equal(
      (await captain('GET', '/api/reports/2026-13x/pdf')).status,
      400,
    );

    assert.equal(
      (await captain('GET', '/api/reports/2026-13x')).status,
      400,
    );
  });

  test('newest resident accounts: a new registration shows first, without the password hash', async () => {
    const newcomer = client();
    const email = `demo${Date.now()}@example.com`;

    const registration = await newcomer(
      'POST',
      '/api/auth/register',
      registrationForm({
        name: 'Demo Resident',
        email,
        password: 'DemoPass123',
        address: '7 Luna St., Barangay San Isidro',
      }),
    );

    assert.equal(registration.status, 201);

    const captain = await loginAs('captain');

    const res = await captain('GET', '/api/residents/recent');

    assert.equal(res.status, 200);
    assert.ok(res.data.length <= 10);
    assert.equal(res.data[0].email, email);
    assert.equal(res.data[0].requests, 0);
    assert.equal(res.data[0].address, '7 Luna St., Barangay San Isidro');
    assert.equal(res.data[0].password_hash, undefined);
    assert.equal(res.data[0].passwordHash, undefined);

    const resident = await loginAs('resident');

    assert.equal(
      (await resident('GET', '/api/residents/recent')).status,
      403,
    );
  });

  test('empty month gives a zero report (boundary)', async () => {
    const captain = await loginAs('captain');

    const res = await captain('GET', '/api/reports/2000-01');

    assert.equal(res.data.total, 0);
  });

  test('staff overview is captain-only', async () => {
    const captain = await loginAs('captain');

    assert.equal((await captain('GET', '/api/staff')).data.length, 40);

    const secretary = await loginAs('secretary');

    assert.equal((await secretary('GET', '/api/staff')).status, 403);
  });
});

test('unknown API route gives JSON 404', async () => {
  const res = await client()('GET', '/api/nothing');

  assert.equal(res.status, 404);
  assert.equal(res.data.error, 'Not found.');
});

