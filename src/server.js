import { createApp } from './app.js';
import { isEmpty, openDb } from './db/index.js';
import { seed } from './db/seed.js';

const PORT = Number(process.env.PORT ?? 3000);
const db = await openDb();
console.log(`Database: ${db.kind}`);

// Add sample data only when there are no users (SQLite on Render is wiped on restart).
if (await isEmpty(db)) {
  console.log('Database is empty. Adding sample data...');
  await seed(db);
}

createApp(db).listen(PORT, () => {
  console.log(`Barangay system running at http://localhost:${PORT}`);
});
