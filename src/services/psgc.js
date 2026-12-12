// Philippine places (province, city/municipality, barangay) from the PSGC API
// (free, no API key). The data comes from the Philippine Statistics Authority (PSA).
//   GET https://psgc.gitlab.io/api/provinces.json
//   GET https://psgc.gitlab.io/api/provinces/{code}/cities-municipalities.json
//   GET https://psgc.gitlab.io/api/regions/130000000/cities-municipalities.json   (Metro Manila has no province)
//   GET https://psgc.gitlab.io/api/cities-municipalities/{code}/barangays.json
// Change PSGC_API_URL in .env if the address moves.
const DEFAULT_URL = 'https://psgc.gitlab.io/api';
const TIMEOUT_MS = 5000;
// Metro Manila is a region with no province, so we list it like a province
export const NCR = { code: '130000000', name: 'Metro Manila (NCR)' };
const cache = new Map();   // URL path -> list; place names rarely change, so keep them

export class PsgcServiceError extends Error {}

// PSGC codes are 9 digits, e.g. 012800000
export function checkCode(code) {
  const text = String(code ?? '');
  if (!/^\d{9}$/.test(text)) throw new Error('code must be 9 digits, e.g. 012800000');
  return text;
}

// keep only what the dropdowns need, sorted A-Z
export function toPlaces(rows) {
  return rows
    .filter((row) => row && typeof row.code === 'string' && typeof row.name === 'string')
    .map((row) => ({ code: row.code, name: row.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function getList(urlPath, fetchFn) {
  if (cache.has(urlPath)) return cache.get(urlPath);

  const base = process.env.PSGC_API_URL || DEFAULT_URL;
  let res;
  try {
    res = await fetchFn(`${base}${urlPath}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    const reason = err.name === 'TimeoutError' ? 'took too long' : 'could not be reached';
    throw new PsgcServiceError(`The address list service ${reason}.`);
  }
  if (res.status === 404) throw new PsgcServiceError('That place was not found in the address list.');
  if (res.status === 429) throw new PsgcServiceError('The address list service is busy. Please try again in a minute.');
  if (!res.ok) throw new PsgcServiceError(`The address list service answered with error ${res.status}.`);

  let rows;
  try {
    rows = await res.json();
  } catch {
    throw new PsgcServiceError('The address list service sent data we could not read.');
  }
  if (!Array.isArray(rows)) throw new PsgcServiceError('The address list service sent data we could not read.');

  const places = toPlaces(rows);
  cache.set(urlPath, places);
  return places;
}

// provinces A-Z, with Metro Manila first
export async function getProvinces(fetchFn = fetch) {
  const provinces = await getList('/provinces.json', fetchFn);
  return [NCR, ...provinces];
}

export async function getCities(provinceCode, fetchFn = fetch) {
  const code = checkCode(provinceCode);
  const urlPath = code === NCR.code
    ? `/regions/${code}/cities-municipalities.json`
    : `/provinces/${code}/cities-municipalities.json`;
  return getList(urlPath, fetchFn);
}

export async function getBarangays(cityCode, fetchFn = fetch) {
  const code = checkCode(cityCode);
  return getList(`/cities-municipalities/${code}/barangays.json`, fetchFn);
}

export function clearPsgcCache() {
  cache.clear();
}
