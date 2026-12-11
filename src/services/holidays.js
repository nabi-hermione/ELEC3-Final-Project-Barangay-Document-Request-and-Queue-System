// Philippine public holidays from Nager.Date (free, no API key).
// Nager.Date's old v3 endpoints (date.nager.at/api/v3) end on 31 January 2027,
// so we use v4: GET https://nagerholidays.com/api/v4/Holidays/PH/{year}
// Change HOLIDAYS_API_URL in .env if the address moves again.
const DEFAULT_URL = 'https://nagerholidays.com/api/v4/Holidays';
const COUNTRY = 'PH';
const TIMEOUT_MS = 5000;
const cache = new Map();   // year -> holidays; holidays rarely change, so keep them

export class HolidayServiceError extends Error {}

export function checkYear(year) {
  const y = Number(year);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) throw new Error('year must be between 2000 and 2100');
  return y;
}

// v4 rows -> what our pages need. Also accepts the old v3 field names.
export function toHoliday(row) {
  return {
    date: row.date,
    name: row.name ?? row.localName,
    national: row.nationalHoliday ?? row.global ?? true,
  };
}

export async function getHolidays(year, fetchFn = fetch) {
  const y = checkYear(year);
  if (cache.has(y)) return cache.get(y);

  const base = process.env.HOLIDAYS_API_URL || DEFAULT_URL;
  let res;
  try {
    res = await fetchFn(`${base}/${COUNTRY}/${y}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    const reason = err.name === 'TimeoutError' ? 'took too long' : 'could not be reached';
    throw new HolidayServiceError(`The holiday service ${reason}. Holidays are not shown for now.`);
  }
  if (res.status === 429) throw new HolidayServiceError('The holiday service is busy. Please try again in a minute.');
  if (!res.ok) throw new HolidayServiceError(`The holiday service answered with error ${res.status}.`);

  let rows;
  try {
    rows = await res.json();
  } catch {
    throw new HolidayServiceError('The holiday service sent data we could not read.');
  }
  if (!Array.isArray(rows)) throw new HolidayServiceError('The holiday service sent data we could not read.');

  const holidays = rows.map(toHoliday).filter((h) => h.national).sort((a, b) => a.date.localeCompare(b.date));
  cache.set(y, holidays);
  return holidays;
}

export function clearHolidayCache() {
  cache.clear();
}

// First day on or after `from` that is not a weekend or a holiday (the barangay hall is closed then).
// holidayDates: list of 'YYYY-MM-DD' strings
export function nextWorkingDay(from, holidayDates = []) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || Number.isNaN(Date.parse(from))) {
    throw new Error('date must look like 2026-12-11');
  }
  const closed = new Set(holidayDates);
  const day = new Date(`${from}T00:00:00Z`);
  for (let i = 0; i < 31; i++) {
    const text = day.toISOString().slice(0, 10);
    const weekday = day.getUTCDay();   // 0 = Sunday, 6 = Saturday
    if (weekday !== 0 && weekday !== 6 && !closed.has(text)) return text;
    day.setUTCDate(day.getUTCDate() + 1);
  }
  throw new Error('No working day found in the next 31 days');
}
