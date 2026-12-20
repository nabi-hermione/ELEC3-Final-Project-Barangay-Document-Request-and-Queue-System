import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import {
  hashPassword,
  validateRegistration,
  verifyPassword,
} from '../services/auth.js';
import {
  createSession,
  destroySession,
  requireLogin,
} from '../middleware/auth.js';

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const ALLOWED_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
  },
  fileFilter(req, file, callback) {
    if (!ALLOWED_TYPES.includes(file.mimetype)) {
      return callback(new Error('ID must be JPG, PNG, WEBP, or PDF.'));
    }
    callback(null, true);
  },
});

function handleIdUpload(req, res, next) {
  upload.single('idDocument')(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          error: 'ID file must not exceed 5 MB.',
        });
      }

      return res.status(400).json({ error: err.message });
    }

    return res.status(400).json({
      error: err.message || 'Unable to upload ID.',
    });
  });
}

// Check the actual file signature, not only its extension or MIME type.
function detectFileType(buffer) {
  if (!buffer || buffer.length < 12) return null;

  // JPEG
  if (
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'image/jpeg';
  }

  // PNG
  if (buffer.subarray(0, 8).equals(
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  )) {
    return 'image/png';
  }

  // WEBP
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }

  // PDF
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }

  return null;
}

export function authRoutes(db) {
  const router = Router();

  // Anyone can register, always as a resident.
  // New accounts must be reviewed by the secretary.
  router.post('/register', handleIdUpload, async (req, res) => {
    if (!req.file) {
      return res.status(400).json({
        error: 'Upload a valid ID or proof of residence.',
      });
    }

    const errors = validateRegistration(req.body);

    if (errors.length) {
      return res.status(400).json({
        error: errors.join(' '),
        errors,
      });
    }

    const detectedType = detectFileType(req.file.buffer);

    if (!detectedType || detectedType !== req.file.mimetype) {
      return res.status(400).json({
        error: 'The uploaded file is invalid or its file type does not match.',
      });
    }

    const name = req.body.name.trim();
    const email = req.body.email.trim().toLowerCase();
    const address = req.body.address.trim();

    const originalName = path.basename(req.file.originalname)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120);

    // Existing accounts are not overwritten.
    const result = await db.get(
      `INSERT INTO users (
        name,
        email,
        password_hash,
        role,
        address,
        verification_status,
        id_document_data,
        id_document_mime,
        id_document_name
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (email) DO NOTHING
      RETURNING id`,
      name,
      email,
      hashPassword(req.body.password),
      'resident',
      address,
      'pending',
      req.file.buffer,
      detectedType,
      originalName
    );

    if (!result) {
      return res.status(409).json({
        error: 'That email is already registered. Try logging in.',
      });
    }

    const user = {
      id: result.id,
      name,
      email,
      role: 'resident',
      address,
      verification_status: 'pending',
    };

    createSession(res, user);

    res.status(201).json(user);
  });

  router.post('/login', async (req, res) => {
    const { email, password } = req.body ?? {};

    if (!email || !password) {
      return res.status(400).json({
        error: 'Enter your email and password.',
      });
    }

    const user = await db.get(
      'SELECT * FROM users WHERE email = ?',
      String(email).trim().toLowerCase()
    );

    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({
        error: 'Wrong email or password.',
      });
    }

    createSession(res, user);

    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      address: user.address,
      verification_status: user.verification_status ?? 'verified',
      verification_note: user.verification_note ?? null,
    });
  });

  router.post('/logout', (req, res) => {
    destroySession(req, res);
    res.json({ ok: true });
  });

  router.get('/me', requireLogin, async (req, res) => {
    const user = await db.get(
      `SELECT
        id,
        name,
        email,
        role,
        address,
        verification_status,
        verification_note,
        verified_at
      FROM users
      WHERE id = ?`,
      req.user.id
    );

    if (!user) {
      return res.status(401).json({
        error: 'Please log in first.',
      });
    }

    res.json({
      ...user,
      verification_status: user.verification_status ?? 'verified',
    });
  });

  return router;
}
