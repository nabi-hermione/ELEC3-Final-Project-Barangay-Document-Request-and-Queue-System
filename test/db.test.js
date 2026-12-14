import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb } from '../src/db/index.js';
import { seed } from '../src/db/seed.js';

describe('database', () => {
  test('an old barangay.db without users.address gets the column, and old accounts stay', async () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'brgy-db-'));
    const file = path.join(folder, 'old.db');
    try {
      const old = new DatabaseSync(file);
      old.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')))`);
      old.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
        .run('Old Demo', 'old@example.com', 'salt:hash', 'resident');
      old.close();

      const db = await openDb(file);
      const columns = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
      assert.ok(columns.includes('address'));
      const user = db.prepare('SELECT name, address FROM users WHERE email = ?').get('old@example.com');
      assert.deepEqual({ ...user }, { name: 'Old Demo', address: null });
      db.close();
      // opening again does not fail (the column is only added once)
      (await openDb(file)).close();
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  test('seed: residents have an address, staff do not, and requests use the account address', async () => {
    const db = await openDb(':memory:');
    await seed(db);
    const resident = db.prepare("SELECT id, address FROM users WHERE email = 'resident1@example.com'").get();
    assert.match(resident.address, /Barangay San Isidro$/);
    assert.equal(db.prepare("SELECT address FROM users WHERE email = 'secretary1@example.com'").get().address, null);
    const mismatched = db.prepare(`SELECT COUNT(*) AS n FROM requests q JOIN users u ON u.id = q.user_id
      WHERE q.address <> u.address`).get().n;
    assert.equal(mismatched, 0);
    db.close();
  });
});
