import { Router } from 'express';
import {
  checkCode, getBarangays, getCities, getProvinces, PsgcServiceError,
} from '../services/psgc.js';
import { HttpError } from '../middleware/errors.js';

// Address dropdowns for the request form. The browser calls our server,
// and our server calls PSGC (so we can cache, time out, and test with a mock).
// fetchFn lets the tests pass a fake fetch.
export function psgcRoutes({ fetchFn = fetch } = {}) {
  const router = Router();

  async function load(getter, code) {
    if (code !== undefined) {
      try {
        checkCode(code);
      } catch (err) {
        throw new HttpError(400, err.message);
      }
    }
    try {
      return code === undefined ? await getter(fetchFn) : await getter(code, fetchFn);
    } catch (err) {
      if (err instanceof PsgcServiceError) {
        throw new HttpError(/not found/.test(err.message) ? 404 : 503, err.message);
      }
      throw err;
    }
  }

  // GET /api/psgc/provinces
  router.get('/provinces', async (req, res) => {
    res.json(await load(getProvinces));
  });

  // GET /api/psgc/provinces/012800000/cities
  router.get('/provinces/:code/cities', async (req, res) => {
    res.json(await load(getCities, req.params.code));
  });

  // GET /api/psgc/cities/012801000/barangays
  router.get('/cities/:code/barangays', async (req, res) => {
    res.json(await load(getBarangays, req.params.code));
  });

  return router;
}
