import { createApp } from './app.js';
import { isEmpty, openDb } from './db/index.js';
import { seed } from './db/seed.js';

const PORT = Number(process.env.PORT ?? 3000);
const db = openDb();

// Render's free tier wipes the SQLite file on restart, so re-seed when it is empty.
if (isEmpty(db)) {
  console.log('Database is empty. Adding sample data...');
  seed(db);
}

createApp(db).listen(PORT, () => {
  console.log(`Barangay system running at http://localhost:${PORT}`);
});
