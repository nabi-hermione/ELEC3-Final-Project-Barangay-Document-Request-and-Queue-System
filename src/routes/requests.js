import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { Router } from 'express';
import { canTransition, computeFee, STATUSES, validateRequest } from '../services/requests.js';
import { nextQueueNumber, toDateStr } from '../services/queue.js';
import { writeReleaseLog } from '../services/release.js';
import { claimStubText, fetchQrPng as goQrFetch, QrServiceError } from '../services/qr.js';
import { buildCertificationPdf } from '../services/certificationPdf.js';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { notifyReady, sendReadyEmail as defaultSend } from '../services/email.js';

const STAFF = ['secretary', 'captain'];
const RELEASE_LOG_FILE = path.join('data', 'release-log.jsonl');

// Database row (snake_case) -> JSON for the pages (camelCase)
export function toRequest(row) {
  return {
    id: row.id,
    userId: row.user_id,
    fullName: row.full_name,
    address: row.address,
    docType: row.doc_type,
    purpose: row.purpose,
    fee: row.fee,
    status: row.status,
    queueNumber: row.queue_number,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function requestRoutes(db, {
  createInvoice,
  fetchQrPng = goQrFetch,
  releaseLogFile = RELEASE_LOG_FILE,
  sendReadyEmail = defaultSend,
}) {
  const router = Router();
  const saveReleaseLog = promisify(writeReleaseLog);

  // Residents must be verified before accessing resident request features.
  async function requireVerifiedResident(req, res, next) {
    if (req.user.role !== 'resident') return next();

    const user = await db.get(
      'SELECT verification_status FROM users WHERE id = ?',
      req.user.id,
    );

    if (!user || user.verification_status !== 'verified') {
      throw new HttpError(
        403,
        'Your residency is not yet verified. Please wait for the barangay secretary to review your application.',
      );
    }

    return next();
  }

  async function findRequest(id) {
    const row = await db.get('SELECT * FROM requests WHERE id = ?', Number(id));
    if (!row) throw new HttpError(404, 'Request not found.');
    return row;
  }

  // Residents only see their own requests; staff see everything.
  async function findVisibleRequest(req) {
    const row = await findRequest(req.params.id);

    if (req.user.role === 'resident' && row.user_id !== req.user.id) {
      throw new HttpError(404, 'Request not found.');
    }

    return row;
  }

  // GET /api/requests?status=ready&date=2026-12-11
  router.get('/', requireLogin, requireVerifiedResident, async (req, res) => {
    const where = [];
    const params = [];

    if (req.user.role === 'resident') {
      where.push('user_id = ?');
      params.push(req.user.id);
    }

    if (req.query.status) {
      if (!STATUSES.includes(req.query.status)) {
        throw new HttpError(400, `Unknown status: ${req.query.status}`);
      }

      where.push('status = ?');
      params.push(req.query.status);
    }

    if (req.query.date) {
      let day;

      try {
        day = toDateStr(req.query.date);
      } catch {
        throw new HttpError(400, 'date must look like 2026-12-11');
      }

      where.push('queue_number LIKE ?');
      params.push(`${day}-%`);
    }

    const sql = `SELECT * FROM requests ${
      where.length ? 'WHERE ' + where.join(' AND ') : ''
    } ORDER BY created_at DESC`;

    res.json((await db.all(sql, ...params)).map(toRequest));
  });

  // Today's queue for the secretary, in queue order
  router.get('/queue/today', requireRole(...STAFF), async (req, res) => {
    const rows = await db.all(
      "SELECT * FROM requests WHERE queue_number LIKE ? AND status != 'released' ORDER BY queue_number",
      `${toDateStr(new Date())}-%`,
    );

    res.json(rows.map(toRequest));
  });

  // Get one request with payment and release details
  router.get('/:id', requireLogin, requireVerifiedResident, async (req, res) => {
    const row = await findVisibleRequest(req);

    const payment = await db.get(
      'SELECT status, reference, amount, updated_at AS "updatedAt" FROM payments WHERE request_id = ? ORDER BY id DESC',
      row.id,
    );

    const release = await db.get(
      'SELECT receiver, released_at AS "releasedAt" FROM release_log WHERE request_id = ?',
      row.id,
    );

    res.json({
      ...toRequest(row),
      payment: payment ?? null,
      release: release ?? null,
    });
  });

  // View/download the resident's released certification soft copy
  router.get('/:id/certificate', requireLogin, requireVerifiedResident, async (req, res) => {
    const row = await findVisibleRequest(req);

    if (row.status !== 'released') {
      throw new HttpError(
        409,
        'The soft copy is available only after the document has been released.',
      );
    }

    const release = await db.get(
      'SELECT receiver, released_at FROM release_log WHERE request_id = ?',
      row.id,
    );

    if (!release) {
      throw new HttpError(404, 'Release record not found.');
    }

    const pdf = await buildCertificationPdf(row, release);

    res.type('application/pdf')
      .set('Content-Disposition', `inline; filename="barangay-certificate-${row.id}.pdf"`)
      .set('Cache-Control', 'private, no-store')
      .send(pdf);
  });

  // Claim stub QR (PNG from goQR), only once the document is ready
  router.get('/:id/qr', requireLogin, requireVerifiedResident, async (req, res) => {
    const row = await findVisibleRequest(req);

    if (row.status !== 'ready' && row.status !== 'released') {
      throw new HttpError(
        409,
        'The claim stub is available once the document is ready.',
      );
    }

    try {
      const png = await fetchQrPng(claimStubText(row));

      res.type('png')
        .set('Cache-Control', 'private, max-age=86400')
        .send(png);
    } catch (err) {
      if (err instanceof QrServiceError) {
        throw new HttpError(503, err.message);
      }

      throw err;
    }
  });

  // Create a document request
  router.post('/', requireRole('resident'), requireVerifiedResident, async (req, res) => {
    try {
      validateRequest(req.body);
    } catch (err) {
      throw new HttpError(400, err.message);
    }

    const now = new Date().toISOString();
    const today = toDateStr(now);
    const fee = computeFee(req.body.docType);

    const result = await db.tx(async (t) => {
      await t.lock();

      const existing = (await t.all(
        'SELECT queue_number FROM requests WHERE queue_number LIKE ?',
        `${today}-%`,
      )).map((r) => r.queue_number);

      return t.get(
        `INSERT INTO requests (user_id, full_name, address, doc_type, purpose, fee, status, queue_number, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?) RETURNING id`,
        req.user.id,
        req.body.fullName.trim(),
        req.body.address.trim(),
        req.body.docType,
        req.body.purpose.trim(),
        fee,
        nextQueueNumber(now, existing),
        now,
        now,
      );
    });

    res.status(201).json(toRequest(await findRequest(result.id)));
  });

  // Edit: only the owner, only while still submitted
  router.put('/:id', requireRole('resident'), requireVerifiedResident, async (req, res) => {
    const row = await findVisibleRequest(req);

    if (row.status !== 'submitted') {
      throw new HttpError(409, 'Only submitted requests can be edited.');
    }

    const merged = {
      fullName: req.body.fullName ?? row.full_name,
      address: req.body.address ?? row.address,
      docType: req.body.docType ?? row.doc_type,
      purpose: req.body.purpose ?? row.purpose,
    };

    try {
      validateRequest(merged);
    } catch (err) {
      throw new HttpError(400, err.message);
    }

    await db.run(
      `UPDATE requests SET full_name = ?, address = ?, doc_type = ?, purpose = ?, fee = ?, updated_at = ?
       WHERE id = ?`,
      merged.fullName.trim(),
      merged.address.trim(),
      merged.docType,
      merged.purpose.trim(),
      computeFee(merged.docType),
      new Date().toISOString(),
      row.id,
    );

    res.json(toRequest(await findRequest(row.id)));
  });

  // Cancel: only the owner, only while still submitted
  router.delete('/:id', requireRole('resident'), requireVerifiedResident, async (req, res) => {
    const row = await findVisibleRequest(req);

    if (row.status !== 'submitted') {
      throw new HttpError(409, 'Only submitted requests can be cancelled.');
    }

    await db.run('DELETE FROM requests WHERE id = ?', row.id);
    res.status(204).end();
  });

  // Secretary moves a request to the next status. Releasing needs the receiver's name.
  router.put('/:id/status', requireRole('secretary'), async (req, res) => {
    const row = await findRequest(req.params.id);
    const next = req.body?.status;

    if (!STATUSES.includes(next)) {
      throw new HttpError(400, `Unknown status: ${next}`);
    }

    if (!canTransition(row.status, next)) {
      throw new HttpError(409, `Cannot move a request from ${row.status} to ${next}.`);
    }

    if (next === 'for_payment' && row.fee === 0) {
      throw new HttpError(409, 'Free documents skip payment. Mark it ready instead.');
    }

    if (next === 'ready' && row.status === 'submitted' && row.fee > 0) {
      throw new HttpError(409, 'This document has a fee. Mark it for payment first.');
    }

    const now = new Date().toISOString();

    if (next === 'released') {
      const receiver = String(req.body.receiver ?? '').trim();

      if (receiver.length < 2) {
        throw new HttpError(
          400,
          'Enter the name of the person who received the document.',
        );
      }

      await mkdir(path.dirname(releaseLogFile), { recursive: true });

      await saveReleaseLog(releaseLogFile, {
        requestId: row.id,
        releasedBy: req.user.id,
        receiver,
      });

      await db.tx(async (t) => {
        const { changes } = await t.run(
          'UPDATE requests SET status = ?, updated_at = ? WHERE id = ? AND status = ?',
          next,
          now,
          row.id,
          row.status,
        );

        if (!changes) {
          throw new HttpError(
            409,
            'This request was just updated. Refresh and try again.',
          );
        }

        await t.run(
          'INSERT INTO release_log (request_id, released_by, receiver, released_at) VALUES (?, ?, ?, ?)',
          row.id,
          req.user.id,
          receiver,
          now,
        );
      });
    } else {
      await db.run(
        'UPDATE requests SET status = ?, updated_at = ? WHERE id = ?',
        next,
        now,
        row.id,
      );
    }

    // Email the resident in the background
    if (next === 'ready') {
      notifyReady(db, row.id, sendReadyEmail);
    }

    res.json(toRequest(await findRequest(row.id)));
  });

  // Resident starts a HitPay TEST payment
  router.post('/:id/pay', requireRole('resident'), requireVerifiedResident, async (req, res) => {
    const row = await findVisibleRequest(req);

    if (row.status !== 'for_payment') {
      throw new HttpError(409, 'This request is not waiting for payment.');
    }

    if (!process.env.HITPAY_API_KEY) {
      throw new HttpError(
        503,
        'Payments are not set up yet. Add the HitPay sandbox key to .env.',
      );
    }

    let invoice;

    try {
      invoice = await createInvoice({
        requestId: String(row.id),
        amount: row.fee,
        docType: row.doc_type,
      });
    } catch (err) {
      throw new HttpError(
        502,
        `The payment service did not answer. Please try again. (${err.message})`,
      );
    }

    const now = new Date().toISOString();

    await db.run(
      `INSERT INTO payments (request_id, invoice_id, checkout_url, amount, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
      row.id,
      invoice.invoiceId,
      invoice.checkoutUrl,
      row.fee,
      now,
      now,
    );

    res.status(201).json({
      checkoutUrl: invoice.checkoutUrl,
      testMode: true,
    });
  });

  return router;
}
