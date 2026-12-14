import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';

export function staffRoutes(db) {
  const router = Router();

  // Captain: staff list with how many documents each secretary released
  router.get('/staff', requireRole('captain'), async (req, res) => {
    const rows = await db.all(`
      SELECT u.id, u.name, u.email, u.role, COUNT(r.id) AS released
      FROM users u LEFT JOIN release_log r ON r.released_by = u.id
      WHERE u.role IN ('secretary', 'captain')
      GROUP BY u.id ORDER BY u.role DESC, u.name`);
    res.json(rows);
  });

  // Captain: newest resident accounts (for showing that Register saves to the users table).
  // Never sends password_hash.
  router.get('/residents/recent', requireRole('captain'), async (req, res) => {
    const rows = await db.all(`
      SELECT u.id, u.name, u.email, u.address, u.created_at AS "createdAt", COUNT(q.id) AS requests
      FROM users u LEFT JOIN requests q ON q.user_id = u.id
      WHERE u.role = 'resident'
      GROUP BY u.id ORDER BY u.id DESC LIMIT 10`);
    res.json(rows);
  });

  // Secretary and captain: release log, newest first
  router.get('/release-log', requireRole('secretary', 'captain'), async (req, res) => {
    const rows = await db.all(`
      SELECT l.id, l.request_id AS "requestId", q.queue_number AS "queueNumber", q.full_name AS "fullName",
             q.doc_type AS "docType", l.receiver, u.name AS "releasedBy", l.released_at AS "releasedAt"
      FROM release_log l
      JOIN requests q ON q.id = l.request_id
      JOIN users u ON u.id = l.released_by
      ORDER BY l.released_at DESC`);
    res.json(rows);
  });

  return router;
}
