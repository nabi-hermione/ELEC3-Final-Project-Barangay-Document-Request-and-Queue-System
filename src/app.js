import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { loadSession } from './middleware/auth.js';
import { logger } from './middleware/logger.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { authRoutes } from './routes/auth.js';
import { requestRoutes } from './routes/requests.js';
import { paymentRoutes } from './routes/payments.js';
import { reportRoutes } from './routes/reports.js';
import { staffRoutes } from './routes/staff.js';
import { holidayRoutes } from './routes/holidays.js';
import { psgcRoutes } from './routes/psgc.js';
import { createInvoice as hitpayCreateInvoice } from './services/payments.js';

// deps lets the tests pass a mock payment provider and temp folders
export function createApp(db, deps = {}) {
  const app = express();
  const createInvoice = deps.createInvoice ?? hitpayCreateInvoice;

  // third-party middleware
  // helmet's default CSP has "upgrade-insecure-requests", which makes some browsers
  // load CSS/JS over https on plain http://localhost or a LAN IP, so pages show no styles.
  // Keep it only in production (Render serves HTTPS).
  const production = process.env.NODE_ENV === 'production';
  app.use(helmet({
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: production ? [] : null } },
    hsts: production,
  }));
  app.use(cors({ origin: process.env.APP_URL ?? 'http://localhost:3000', credentials: true }));
  // built-in middleware
  app.use(express.json({ limit: '100kb' }));
  app.use(express.static(path.resolve('public')));
  // custom middleware
  app.use(logger);
  app.use(loadSession);

  // Compare page images: only the slop SCREENSHOTS are served, never the slop pages
  app.use('/compare/slop', express.static(path.resolve('ai-slop', 'screenshots')));
  app.use('/compare/real', express.static(path.resolve('docs', 'screenshots')));
  app.get('/compare', (req, res) => res.sendFile(path.resolve('public', 'compare.html')));
  app.get('/architecture', (req, res) => res.sendFile(path.resolve('public', 'architecture.html')));
  app.get('/favicon.ico', (req, res) => res.status(204).end());
  // HitPay sends the resident back to /requests/:id after the test checkout
  app.get('/requests/:id', (req, res) => res.redirect(`/resident.html?paid=${Number(req.params.id)}`));

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', authRoutes(db));
  app.use('/api/requests', requestRoutes(db, {
    createInvoice, fetchQrPng: deps.fetchQrPng, releaseLogFile: deps.releaseLogFile, sendReadyEmail: deps.sendReadyEmail,
  }));
  app.use('/api/payments', paymentRoutes(db, { sendReadyEmail: deps.sendReadyEmail }));
  app.use('/api/reports', reportRoutes(db, { reportDir: deps.reportDir }));
  app.use('/api/holidays', holidayRoutes({ getHolidays: deps.getHolidays }));
  app.use('/api/psgc', psgcRoutes({ fetchFn: deps.psgcFetch }));
  app.use('/api', staffRoutes(db));

  app.use('/api', notFound);
  // error-handling middleware goes last
  app.use(errorHandler);
  return app;
}
