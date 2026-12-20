import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';

export function staffRoutes(db) {
  const router = Router();

  // Secretary: list resident applications waiting for verification.
  // ID document bytes are deliberately excluded from this response.
  router.get('/verification/pending', requireRole('secretary'), async (req, res) => {
    const rows = await db.all(`
      SELECT
        id,
        name,
        email,
        address,
        created_at AS "createdAt",
        verification_status AS "verificationStatus",
        id_document_name AS "idDocumentName",
        verification_note AS "verificationNote"
      FROM users
      WHERE role = 'resident'
        AND verification_status = 'pending'
      ORDER BY created_at ASC
    `);

    res.json(rows);
  });

  // Secretary: view an applicant's uploaded proof of residence.
  router.get('/verification/:id/id-document', requireRole('secretary'), async (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ error: 'Invalid resident ID.' });
    }

    const applicant = await db.get(`
      SELECT id_document_data, id_document_mime, id_document_name
      FROM users
      WHERE id = ? AND role = 'resident'
    `, id);

    if (!applicant || !applicant.id_document_data) {
      return res.status(404).json({ error: 'Uploaded ID document not found.' });
    }

    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/pdf',
    ];

    if (!allowedTypes.includes(applicant.id_document_mime)) {
      return res.status(415).json({ error: 'Unsupported document type.' });
    }

    const safeName = String(applicant.id_document_name || 'residence-proof')
      .replace(/[^a-zA-Z0-9._-]/g, '_');

    res.set({
      'Content-Type': applicant.id_document_mime,
      'Content-Disposition': `inline; filename="${safeName}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });

    return res.send(applicant.id_document_data);
  });

  // Secretary: approve or reject a resident application.
  router.put('/verification/:id', requireRole('secretary'), async (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ error: 'Invalid resident ID.' });
    }

    const { status, note = '' } = req.body ?? {};

    if (!['verified', 'rejected'].includes(status)) {
      return res.status(400).json({
        error: 'Status must be verified or rejected.',
      });
    }

    if (typeof note !== 'string' || note.length > 500) {
      return res.status(400).json({
        error: 'Verification note must be 500 characters or fewer.',
      });
    }

    const applicant = await db.get(`
      SELECT id, verification_status
      FROM users
      WHERE id = ? AND role = 'resident'
    `, id);

    if (!applicant) {
      return res.status(404).json({ error: 'Resident application not found.' });
    }

    if (applicant.verification_status !== 'pending') {
      return res.status(409).json({
        error: 'This resident application has already been reviewed.',
      });
    }

    const reviewedAt = new Date().toISOString();

    await db.run(`
      UPDATE users
      SET verification_status = ?,
          verification_note = ?,
          verified_by = ?,
          verified_at = ?
      WHERE id = ?
        AND role = 'resident'
        AND verification_status = 'pending'
    `, status, note.trim() || null, req.user.id, reviewedAt, id);

    return res.json({
      message: status === 'verified'
        ? 'Resident successfully verified.'
        : 'Resident application rejected.',
      id,
      verification_status: status,
      verification_note: note.trim() || null,
      verified_by: req.user.id,
      verified_at: reviewedAt,
    });
  });

  // Captain: staff list with how many documents each secretary released.
  router.get('/staff', requireRole('captain'), async (req, res) => {
    const rows = await db.all(`
      SELECT u.id, u.name, u.email, u.role, COUNT(r.id) AS released
      FROM users u LEFT JOIN release_log r ON r.released_by = u.id
      WHERE u.role IN ('secretary', 'captain')
      GROUP BY u.id ORDER BY u.role DESC, u.name
    `);

    res.json(rows);
  });

  // Captain: newest resident accounts.
  // Never sends password_hash or uploaded ID document data.
  router.get('/residents/recent', requireRole('captain'), async (req, res) => {
    const rows = await db.all(`
      SELECT
        u.id,
        u.name,
        u.email,
        u.address,
        u.created_at AS "createdAt",
        u.verification_status AS "verificationStatus",
        COUNT(q.id) AS requests
      FROM users u
      LEFT JOIN requests q ON q.user_id = u.id
      WHERE u.role = 'resident'
      GROUP BY u.id
      ORDER BY u.id DESC
      LIMIT 10
    `);

    res.json(rows);
  });

  // Secretary and captain: release log, newest first.
  router.get('/release-log', requireRole('secretary', 'captain'), async (req, res) => {
    const rows = await db.all(`
      SELECT
        l.id,
        l.request_id AS "requestId",
        q.queue_number AS "queueNumber",
        q.full_name AS "fullName",
        q.doc_type AS "docType",
        l.receiver,
        u.name AS "releasedBy",
        l.released_at AS "releasedAt"
      FROM release_log l
      JOIN requests q ON q.id = l.request_id
      JOIN users u ON u.id = l.released_by
      ORDER BY l.released_at DESC
    `);

    res.json(rows);
  });

  return router;
}
