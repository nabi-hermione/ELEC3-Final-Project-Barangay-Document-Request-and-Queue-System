import { Router } from 'express';
import {
  checkYear, getHolidays as nagerGetHolidays, HolidayServiceError, nextWorkingDay,
} from '../services/holidays.js';
import { HttpError } from '../middleware/errors.js';

// Philippine time (UTC+8) for "today", since the barangay is in the Philippines
export function todayInManila(now = new Date()) {
  return new Date(now.getTime() + 8 * 3600_000).toISOString().slice(0, 10);
}

export function holidayRoutes({ getHolidays = nagerGetHolidays } = {}) {
  const router = Router();

  async function load(year) {
    try {
      return await getHolidays(year);
    } catch (err) {
      if (err instanceof HolidayServiceError) throw new HttpError(503, err.message);
      throw err;
    }
  }

  // GET /api/holidays?year=2026
  router.get('/', async (req, res) => {
    let year;
    try {
      year = checkYear(req.query.year ?? new Date().getFullYear());
    } catch (err) {
      throw new HttpError(400, err.message);
    }
    res.json(await load(year));
  });

  // GET /api/holidays/next-working-day?date=2026-12-24
  router.get('/next-working-day', async (req, res) => {
    const from = req.query.date ?? todayInManila();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) throw new HttpError(400, 'date must look like 2026-12-11');
    const year = Number(from.slice(0, 4));
    // also load next year, for dates at the end of December
    const [thisYear, nextYear] = await Promise.all([load(year), load(year + 1).catch(() => [])]);
    const dates = [...thisYear, ...nextYear].map((h) => h.date);
    const date = nextWorkingDay(from, dates);
    const holiday = thisYear.find((h) => h.date === from);
    res.json({ from, date, skippedHoliday: holiday?.name ?? null });
  });

  return router;
}
