import express, { Router } from 'express';
import { parseWebhook, verifyWebhook } from '../services/payments.js';
import { canTransition } from '../services/requests.js';
import { notifyReady, sendReadyEmail as defaultSend } from '../services/email.js';

// HitPay calls this after a TEST payment. The HMAC signature must match our salt.
export function paymentRoutes(db, { sendReadyEmail = defaultSend } = {}) {
  const router = Router();

  router.post('/webhook', express.urlencoded({ extended: false }), (req, res) => {
    if (!verifyWebhook(req.body)) return res.status(401).json({ error: 'Invalid signature.' });

    const { requestId, paymentStatus, reference, nextStatus } = parseWebhook(req.body);
    const request = db.prepare('SELECT * FROM requests WHERE id = ?').get(Number(requestId));
    if (!request) return res.status(404).json({ error: 'Request not found.' });

    const now = new Date().toISOString();
    db.prepare(`UPDATE payments SET status = ?, reference = ?, updated_at = ?
                WHERE id = (SELECT MAX(id) FROM payments WHERE request_id = ?)`)
      .run(paymentStatus, reference ?? null, now, request.id);
    if (canTransition(request.status, nextStatus)) {
      db.prepare('UPDATE requests SET status = ?, updated_at = ? WHERE id = ?').run(nextStatus, now, request.id);
      if (nextStatus === 'ready') notifyReady(db, request.id, sendReadyEmail);
    }
    res.json({ ok: true });
  });

  return router;
}
