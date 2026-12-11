import { beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { claimStubText, clearQrCache, fetchQrPng, QrServiceError } from '../src/services/qr.js';
import {
  checkYear, clearHolidayCache, getHolidays, HolidayServiceError, nextWorkingDay, toHoliday,
} from '../src/services/holidays.js';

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

const v4Rows = [
  { date: '2026-12-30', name: 'Rizal Day', countryCode: 'PH', nationalHoliday: true, holidayTypes: ['Public'] },
  { date: '2026-12-25', name: 'Christmas Day', countryCode: 'PH', nationalHoliday: true, holidayTypes: ['Public'] },
  { date: '2026-08-21', name: 'Local Day', countryCode: 'PH', nationalHoliday: false, holidayTypes: ['Observance'] },
];

describe('Nager.Date holiday service (fetch mocked)', () => {
  beforeEach(() => clearHolidayCache());

  test('success: national holidays only, sorted by date, from the v4 URL', async () => {
    const fetchFn = mock.fn(async () => Response.json(v4Rows));
    const holidays = await getHolidays(2026, fetchFn);
    assert.deepEqual(holidays.map((h) => h.name), ['Christmas Day', 'Rizal Day']);
    assert.match(fetchFn.mock.calls[0].arguments[0], /\/v4\/Holidays\/PH\/2026$/);
  });

  test('failure: non-200 answer rejects with a friendly error', async () => {
    const fetchFn = mock.fn(async () => new Response('', { status: 503 }));
    await assert.rejects(getHolidays(2026, fetchFn), HolidayServiceError);
  });

  test('failure: data that is not a list is refused', async () => {
    const fetchFn = mock.fn(async () => Response.json({ message: 'moved' }));
    await assert.rejects(getHolidays(2026, fetchFn), /could not read/);
  });

  test('cache: the same year calls Nager.Date once', async () => {
    const fetchFn = mock.fn(async () => Response.json(v4Rows));
    await getHolidays(2026, fetchFn);
    await getHolidays(2026, fetchFn);
    assert.equal(fetchFn.mock.callCount(), 1);
  });

  test('checkYear: good, bad and boundary years', () => {
    assert.equal(checkYear('2026'), 2026);
    assert.throws(() => checkYear('abc'), /year must be/);
    assert.equal(checkYear(2100), 2100);
    assert.throws(() => checkYear(2101), /year must be/);
  });

  test('toHoliday also reads old v3 field names', () => {
    assert.deepEqual(toHoliday({ date: '2026-01-01', localName: 'Bagong Taon', global: true }),
      { date: '2026-01-01', name: 'Bagong Taon', national: true });
  });
});

describe('nextWorkingDay', () => {
  test('positive: a normal weekday stays the same', () => {
    assert.equal(nextWorkingDay('2026-12-10', []), '2026-12-10');   // Thursday
  });

  test('skips weekends', () => {
    assert.equal(nextWorkingDay('2026-12-12', []), '2026-12-14');   // Saturday -> Monday
  });

  test('boundary: Christmas Day falls on Friday, so the next day is Monday', () => {
    assert.equal(nextWorkingDay('2026-12-25', ['2026-12-25']), '2026-12-28');
  });

  test('boundary: holidays across the new year', () => {
    assert.equal(nextWorkingDay('2026-12-31', ['2026-12-31', '2027-01-01']), '2027-01-04');
  });

  test('negative: a bad date is refused', () => {
    assert.throws(() => nextWorkingDay('12/25/2026'), /date must look like/);
  });
});
