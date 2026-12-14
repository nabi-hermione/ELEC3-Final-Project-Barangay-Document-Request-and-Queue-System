import path from 'node:path';
import { Router } from 'express';
import { buildMonthlyReport, generateReportFile } from '../services/report.js';
import { buildReportPdf } from '../services/reportPdf.js';
import { requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';

const REPORT_DIR = path.join('data', 'reports');

function requestsForReport(db) {
  return db.all('SELECT doc_type AS "docType", status, fee, created_at AS "createdAt" FROM requests');
}

export function reportRoutes(db, { reportDir = REPORT_DIR } = {}) {
  const router = Router();

  router.get('/:month', requireRole('captain'), async (req, res) => {
    const rows = await requestsForReport(db);
    try {
      res.json(buildMonthlyReport(req.params.month, rows));
    } catch (err) {
      throw new HttpError(400, err.message);
    }
  });

  // CSV download, made with the Promise chain in report.js
  router.get('/:month/csv', requireRole('captain'), async (req, res) => {
    if (!/^\d{4}-\d{2}$/.test(req.params.month)) throw new HttpError(400, 'Month must be YYYY-MM');
    const quiet = { log() {}, error() {} };
    const file = await generateReportFile(req.params.month, await requestsForReport(db), reportDir, quiet);
    res.download(path.resolve(file));
  });

  // PDF download, same peach theme as the pages (services/reportPdf.js)
  router.get('/:month/pdf', requireRole('captain'), async (req, res) => {
    if (!/^\d{4}-\d{2}$/.test(req.params.month)) throw new HttpError(400, 'Month must be YYYY-MM');
    const report = buildMonthlyReport(req.params.month, await requestsForReport(db));
    const pdf = await buildReportPdf(report);
    res.set('Content-Type', 'application/pdf');
    res.set('Content-Disposition', `attachment; filename="report-${req.params.month}.pdf"`);
    res.send(pdf);
  });

  return router;
}
