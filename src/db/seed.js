// Sample data: npm run seed  (wipes the tables and adds fresh fake data)
import { pathToFileURL } from 'node:url';
import { isEmpty, openDb } from './index.js';
import { hashPassword } from '../services/auth.js';
import { computeFee } from '../services/requests.js';
import { formatQueueNumber, toDateStr } from '../services/queue.js';

const FIRST = ['Juan', 'Maria', 'Jose', 'Ana', 'Pedro', 'Rosa', 'Mark', 'Grace', 'Paolo', 'Liza',
  'Ramon', 'Joy', 'Carlo', 'Bea', 'Miguel', 'Ella', 'Rafael', 'Nina', 'Tomas', 'Clara'];
const LAST = ['Dela Cruz', 'Santos', 'Reyes', 'Garcia', 'Mendoza', 'Torres', 'Flores', 'Ramos',
  'Villanueva', 'Castillo', 'Aquino', 'Bautista', 'Navarro', 'Salazar', 'Domingo', 'Cruz',
  'Lopez', 'Rivera', 'Gonzales', 'Mercado'];
const STREETS = ['Rizal St.', 'Mabini St.', 'Bonifacio Ave.', 'Luna St.', 'Del Pilar St.'];
const PURPOSES = ['Employment requirement', 'School enrollment', 'Bank account opening',
  'Scholarship application', 'Medical assistance', 'Business permit'];
const DOC_TYPES = ['clearance', 'residency', 'indigency'];
const PER_ROLE = 20;
const REQUEST_COUNT = 30;

// Test logins (also in the README): resident1@example.com / Resident123!, etc.
// resident n (from 0) always gets the same sample address
const residentAddress = (n) => `${10 + n} ${STREETS[n % STREETS.length]}, Barangay San Isidro`;

export const TEST_PASSWORDS = { resident: 'Resident123!', secretary: 'Secretary123!', captain: 'Captain123!' };

export async function seed(db, { today = new Date() } = {}) {
  return db.tx((t) => fill(t, today));   // all or nothing
}

async function fill(db, today) {
  if (db.kind === 'postgres') {
    await db.run('TRUNCATE release_log, payments, requests, users RESTART IDENTITY');
  } else {
    for (const table of ['release_log', 'payments', 'requests', 'users']) await db.run(`DELETE FROM ${table}`);
    await db.run("DELETE FROM sqlite_sequence WHERE name IN ('users', 'requests', 'payments', 'release_log')");
  }

  const addUser = 'INSERT INTO users (name, email, password_hash, role, address) VALUES (?, ?, ?, ?, ?) RETURNING id';
  const ids = { resident: [], secretary: [], captain: [] };
  for (const role of Object.keys(ids)) {
    // one scrypt hash per role keeps seeding fast; every password is still hashed
    const hash = hashPassword(TEST_PASSWORDS[role]);
    for (let i = 1; i <= PER_ROLE; i++) {
      const name = `${FIRST[(i - 1) % FIRST.length]} ${LAST[(i * 7 + role.length) % LAST.length]}`;
      // residents get a sample address; staff have none
      const address = role === 'resident' ? residentAddress(i - 1) : null;
      const result = await db.get(addUser, name, `${role}${i}@example.com`, hash, role, address);
      ids[role].push(result.id);
    }
  }

  const addRequest = `INSERT INTO requests
    (user_id, full_name, address, doc_type, purpose, fee, status, queue_number, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`;
  const addPayment = `INSERT INTO payments
    (request_id, invoice_id, checkout_url, amount, status, reference, created_at, updated_at)
    VALUES (?, ?, NULL, ?, 'paid', ?, ?, ?)`;
  const addRelease =
    'INSERT INTO release_log (request_id, released_by, receiver, released_at) VALUES (?, ?, ?, ?)';

  const perDay = {};
  for (let i = 0; i < REQUEST_COUNT; i++) {
    // spread over the last 40 days; the last 5 requests are from today
    const daysAgo = i >= REQUEST_COUNT - 5 ? 0 : Math.floor((REQUEST_COUNT - i) * 1.3);
    const created = new Date(today.getTime() - daysAgo * 86_400_000);
    const day = toDateStr(created);
    perDay[day] = (perDay[day] ?? 0) + 1;

    const userId = ids.resident[i % PER_ROLE];
    const user = await db.get('SELECT name, address FROM users WHERE id = ?', userId);
    const docType = DOC_TYPES[i % DOC_TYPES.length];
    const fee = computeFee(docType);
    const status = daysAgo === 0 ? 'submitted'
      : i % 4 === 0 ? 'released'
        : i % 4 === 1 ? 'ready'
          : fee > 0 ? 'for_payment' : 'ready';
    const createdAt = created.toISOString();
    const result = await db.get(addRequest, userId, user.name, user.address,
      docType, PURPOSES[i % PURPOSES.length], fee, status, formatQueueNumber(day, perDay[day]), createdAt, createdAt);
    const requestId = result.id;

    if (fee > 0 && (status === 'ready' || status === 'released')) {
      await db.run(addPayment, requestId, `test-inv-${requestId}`, fee, `TEST-REF-${1000 + requestId}`, createdAt, createdAt);
    }
    if (status === 'released') {
      await db.run(addRelease, requestId, ids.secretary[i % PER_ROLE], user.name, createdAt);
    }
  }
  return { users: PER_ROLE * 3, requests: REQUEST_COUNT };
}

// Run directly: node src/db/seed.js
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = await openDb();
  // never wipe a real database by accident
  if (db.kind === 'postgres' && !(await isEmpty(db)) && !process.argv.includes('--force')) {
    console.log('This database already has users. Run "npm run seed -- --force" to DELETE everything and reseed.');
  } else {
    const counts = await seed(db);
    console.log(`Seeded ${counts.users} users and ${counts.requests} requests.`);
    console.log('Logins: resident1@example.com / Resident123!, secretary1@example.com / Secretary123!, captain1@example.com / Captain123!');
  }
  await db.close();
}
