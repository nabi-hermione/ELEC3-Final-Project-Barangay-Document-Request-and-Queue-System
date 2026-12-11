import crypto from 'node:crypto';

// Simple in-memory sessions: token -> { userId, role, expires }.
// They reset when the server restarts, which is fine for this project.
const SESSION_HOURS = 8;
const sessions = new Map();
export const COOKIE = 'sid';

export function createSession(res, user) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { userId: user.id, role: user.role, expires: Date.now() + SESSION_HOURS * 3600_000 });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_HOURS * 3600_000,
  });
}

export function destroySession(req, res) {
  const token = readCookie(req, COOKIE);
  if (token) sessions.delete(token);
  res.clearCookie(COOKIE);
}

function readCookie(req, name) {
  const header = req.headers.cookie ?? '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

// Puts req.user = { id, role } on every request that has a valid session
export function loadSession(req, res, next) {
  const token = readCookie(req, COOKIE);
  const session = token && sessions.get(token);
  if (session && session.expires > Date.now()) {
    req.user = { id: session.userId, role: session.role };
  } else if (token) {
    sessions.delete(token);
  }
  next();
}

export function requireLogin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in first.' });
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Please log in first.' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have access to this page.' });
    }
    next();
  };
}
