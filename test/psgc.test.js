import { beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkCode, clearPsgcCache, getBarangays, getCities, getProvinces, NCR, PsgcServiceError, toPlaces,
} from '../src/services/psgc.js';
import { buildAddress } from '../public/js/address.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json' },
});

// rows shaped like the real PSGC files (extra fields are dropped)
const PROVINCES = [
  { code: '012900000', name: 'Ilocos Sur', regionCode: '010000000', islandGroupCode: 'luzon' },
  { code: '012800000', name: 'Ilocos Norte', regionCode: '010000000', islandGroupCode: 'luzon' },
];
const CITIES = [
  { code: '012802000', name: 'Bacarra', isCity: false, isMunicipality: true, provinceCode: '012800000' },
  { code: '012801000', name: 'Adams', isCity: false, isMunicipality: true, provinceCode: '012800000' },
];
const BARANGAYS = [{ code: '012801001', name: 'Adams (Pob.)', municipalityCode: '012801000' }];

describe('PSGC address service (fetch mocked)', () => {
  beforeEach(() => clearPsgcCache());

  test('success: provinces A-Z with Metro Manila first, only code and name', async () => {
    const fetchFn = mock.fn(async () => json(PROVINCES));
    const list = await getProvinces(fetchFn);
    assert.deepEqual(list, [NCR, { code: '012800000', name: 'Ilocos Norte' }, { code: '012900000', name: 'Ilocos Sur' }]);
    assert.match(fetchFn.mock.calls[0].arguments[0], /\/provinces\.json$/);
    assert.ok(fetchFn.mock.calls[0].arguments[1].signal, 'a timeout signal is passed');
  });

  test('cities of a province, and Metro Manila uses the region URL', async () => {
    const fetchFn = mock.fn(async () => json(CITIES));
    const cities = await getCities('012800000', fetchFn);
    assert.deepEqual(cities.map((c) => c.name), ['Adams', 'Bacarra']);
    assert.match(fetchFn.mock.calls[0].arguments[0], /\/provinces\/012800000\/cities-municipalities\.json$/);
    await getCities(NCR.code, fetchFn);
    assert.match(fetchFn.mock.calls[1].arguments[0], /\/regions\/130000000\/cities-municipalities\.json$/);
  });

  test('barangays of a city', async () => {
    const fetchFn = mock.fn(async () => json(BARANGAYS));
    assert.deepEqual(await getBarangays('012801000', fetchFn), [{ code: '012801001', name: 'Adams (Pob.)' }]);
    assert.match(fetchFn.mock.calls[0].arguments[0], /\/cities-municipalities\/012801000\/barangays\.json$/);
  });

  test('cache: the second call does not fetch again', async () => {
    const fetchFn = mock.fn(async () => json(PROVINCES));
    await getProvinces(fetchFn);
    await getProvinces(fetchFn);
    assert.equal(fetchFn.mock.callCount(), 1);
  });

  test('PSGC_API_URL changes the base address', async () => {
    process.env.PSGC_API_URL = 'https://psgc.example/api';
    try {
      const fetchFn = mock.fn(async () => json(PROVINCES));
      await getProvinces(fetchFn);
      assert.equal(fetchFn.mock.calls[0].arguments[0], 'https://psgc.example/api/provinces.json');
    } finally {
      delete process.env.PSGC_API_URL;
    }
  });

  test('error: timeout gives a clear message', async () => {
    const fetchFn = async () => { throw Object.assign(new Error('timeout'), { name: 'TimeoutError' }); };
    await assert.rejects(getProvinces(fetchFn), (err) => err instanceof PsgcServiceError && /took too long/.test(err.message));
  });

  test('error: network down, 404, 429, 500 and bad data', async () => {
    await assert.rejects(getProvinces(async () => { throw new TypeError('fetch failed'); }), /could not be reached/);
    await assert.rejects(getCities('012800000', async () => json({}, 404)), /not found/);
    await assert.rejects(getProvinces(async () => json({}, 429)), /busy/);
    await assert.rejects(getProvinces(async () => json({}, 500)), /error 500/);
    await assert.rejects(getProvinces(async () => new Response('<html>', { status: 200 })), /could not read/);
    await assert.rejects(getProvinces(async () => json({ data: [] })), /could not read/);
  });

  test('failed answers are not cached', async () => {
    await assert.rejects(getProvinces(async () => json({}, 500)));
    const list = await getProvinces(async () => json(PROVINCES));
    assert.equal(list.length, 3);
  });

  test('boundary: codes must be exactly 9 digits (checked before any fetch)', async () => {
    assert.equal(checkCode('012800000'), '012800000');
    for (const bad of ['', '12345678', '0128000001', '01280000a', '../../etc', undefined]) {
      assert.throws(() => checkCode(bad), /9 digits/, String(bad));
    }
    const fetchFn = mock.fn();
    await assert.rejects(getBarangays('abc', fetchFn), /9 digits/);
    assert.equal(fetchFn.mock.callCount(), 0);
  });

  test('toPlaces skips broken rows and an empty list stays empty', () => {
    assert.deepEqual(toPlaces([{ code: 1, name: 'x' }, null, { code: '012801000', name: 'Adams' }]), [{ code: '012801000', name: 'Adams' }]);
    assert.deepEqual(toPlaces([]), []);
  });
});

describe('buildAddress (address picker)', () => {
  test('joins the parts in order', () => {
    assert.equal(
      buildAddress({ street: ' 12 Rizal St. ', barangay: 'Adams (Pob.)', city: 'Adams', province: 'Ilocos Norte' }),
      '12 Rizal St., Barangay Adams (Pob.), Adams, Ilocos Norte');
  });

  test('skips blank parts and shortens Metro Manila', () => {
    assert.equal(buildAddress({ city: 'City of Manila', province: 'Metro Manila (NCR)' }), 'City of Manila, Metro Manila');
    assert.equal(buildAddress({}), '');
  });

  test('does not say "Barangay" twice', () => {
    assert.equal(buildAddress({ barangay: 'Barangay 1', city: 'Pasay' }), 'Barangay 1, Pasay');
  });
});
