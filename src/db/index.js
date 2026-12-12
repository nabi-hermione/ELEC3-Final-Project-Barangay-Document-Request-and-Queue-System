import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Built-in SQLite (Node 22.13+), so there is nothing native to install on Windows or Render.
export const DEFAULT_DB_PATH = process.env.DB_PATH ?? path.join('data', 'barangay.db');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('resident', 'secretary', 'captain')),
  address TEXT,   -- residents give it when they register; staff have none
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  full_name TEXT NOT NULL,
  address TEXT NOT NULL,
  doc_type TEXT NOT NULL,
  purpose TEXT NOT NULL,
  fee REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted',
  queue_number TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  invoice_id TEXT,
  checkout_url TEXT,
  amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  reference TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS release_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES requests(id),
  released_by INTEGER NOT NULL REFERENCES users(id),
  receiver TEXT NOT NULL,
  released_at TEXT NOT NULL
);
`;

// file = ':memory:' gives a throwaway database (used by the tests)
export function openDb(file = DEFAULT_DB_PATH) {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  addMissingColumns(db);
  return db;
}

// Older barangay.db files were made before users had an address. Add the column
// instead of deleting the file, so accounts made for the demo are kept.
function addMissingColumns(db) {
  const columns = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!columns.includes('address')) db.exec('ALTER TABLE users ADD COLUMN address TEXT');
}

export function isEmpty(db) {
  return db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0;
}
