// Prints the newest accounts in the users table, to show during a demo that Register saves to SQLite.
// Run: npm run db:users        (default: last 10)
//      npm run db:users -- 25  (last 25)
// The password hash is never printed.
import { DEFAULT_DB_PATH, openDb } from './index.js';

const limit = Math.min(Math.max(Number(process.argv[2]) || 10, 1), 100);
const db = openDb();

const total = db.prepare('SELECT role, COUNT(*) AS count FROM users GROUP BY role ORDER BY role').all();
const rows = db.prepare(`
  SELECT id, name, email, role, address, created_at AS "created (UTC)"
  FROM users ORDER BY id DESC LIMIT ?`).all(limit);

console.log(`Database: ${DEFAULT_DB_PATH}`);
console.log('Accounts per role:', Object.fromEntries(total.map((r) => [r.role, r.count])));
console.log(`Newest ${rows.length} accounts:`);
console.table(rows);
db.close();
