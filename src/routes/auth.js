import { Router } from 'express';
import { hashPassword, validateRegistration, verifyPassword } from '../services/auth.js';
import { createSession, destroySession, requireLogin } from '../middleware/auth.js';

export function authRoutes(db) {
  const router = Router();

  // Anyone can register, always as a resident. Staff accounts come from the seed.
  router.post('/register', async (req, res) => {
    const errors = validateRegistration(req.body);
    if (errors.length) return res.status(400).json({ error: errors.join(' '), errors });

    const email = req.body.email.trim().toLowerCase();
    const address = req.body.address.trim();
    // ON CONFLICT: a taken email adds nothing, even if two people register at once
    const result = await db.get(
      `INSERT INTO users (name, email, password_hash, role, address) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (email) DO NOTHING RETURNING id`,
      req.body.name.trim(), email, hashPassword(req.body.password), 'resident', address);
    if (!result) {
      return res.status(409).json({ error: 'That email is already registered. Try logging in.' });
    }
    const user = { id: result.id, name: req.body.name.trim(), email, role: 'resident', address };
    createSession(res, user);
    res.status(201).json(user);
  });

  router.post('/login', async (req, res) => {
    const { email, password } = req.body ?? {};
    if (!email || !password) return res.status(400).json({ error: 'Enter your email and password.' });
    const user = await db.get('SELECT * FROM users WHERE email = ?', String(email).trim().toLowerCase());
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Wrong email or password.' });
    }
    createSession(res, user);
    res.json({ id: user.id, name: user.name, email: user.email, role: user.role, address: user.address });
  });

  router.post('/logout', (req, res) => {
    destroySession(req, res);
    res.json({ ok: true });
  });

  router.get('/me', requireLogin, async (req, res) => {
    const user = await db.get('SELECT id, name, email, role, address FROM users WHERE id = ?', req.user.id);
    if (!user) return res.status(401).json({ error: 'Please log in first.' });
    res.json(user);
  });

  return router;
}
