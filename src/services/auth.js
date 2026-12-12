import crypto from 'node:crypto';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// scrypt with a random salt per user; stored as "salt:hash"
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = crypto.scryptSync(String(password), salt, 64);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

// Returns a list of friendly error messages (empty list = valid)
export const ADDRESS_MAX = 200;

export function validateRegistration({ name, email, password, address } = {}) {
  const errors = [];
  if (!name || String(name).trim().length < 2) errors.push('Name must be at least 2 characters.');
  if (!email || !EMAIL.test(String(email).trim())) errors.push('Enter a valid email address.');
  if (!password || String(password).length < 8) errors.push('Password must be at least 8 characters.');
  const place = String(address ?? '').trim();
  if (place.length < 5) errors.push('Enter your address (at least 5 characters).');
  else if (place.length > ADDRESS_MAX) errors.push(`Address must be at most ${ADDRESS_MAX} characters.`);
  return errors;
}
