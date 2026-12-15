# Barangay Document Request and Queue System

A web system where residents request barangay documents online, pay fees in test mode, get a daily queue number, and track their request until the document is released.

- **Live URL:** https://barangay-document-request-and-queueing.onrender.com
- **Architecture page:** `/architecture` on the live site, or open [docs/architecture.html](docs/architecture.html)
- **AI slop comparison page:** `/compare` on the live site

Residents submit requests for a **Barangay Clearance**, **Certificate of Residency** or **Certificate of Indigency**, receive a daily queue number, pay the fee online (test mode), and follow the status of their request until it is released. The project is built with **Node.js and Express**, stores records in **PostgreSQL** (Neon) when deployed and in **SQLite** when run locally, and is deployed on **Render**.

---

### Problem Statement

**Residents** usually have to go to the barangay hall to request a document, line up without knowing their place in the queue, and come back several times to check whether the document is ready.

**Barangay staff** often track requests on paper or in spreadsheets. Requests can get lost, collected fees are hard to reconcile, and monthly reports take a long time to prepare.

This project gives residents an online request process and gives staff one place to manage requests, payments, releases and reports.

### Objectives

- Let residents submit document requests online with validated forms.
- Track every request through a clear workflow: **submitted → for payment → ready → released**.
- Give each request a daily queue number that resets every day.
- Accept document fees online through a test-mode payment provider, and skip payment for free documents.
- Record every release in a release log (who released it, when, which document, and who received it).
- Generate a monthly report of requests per type and status, with total fees collected, exportable to CSV and to a PDF in the same look as the pages.

### Intended Users

| User | What they do |
|---|---|
| **Resident** | Registers, submits and edits requests, sees the status and queue number, pays (test mode), shows the claim stub QR |
| **Barangay Secretary** | Manages today's queue, moves requests through the workflow, releases documents, keeps the release log |
| **Barangay Captain** | Reviews the monthly report, downloads it as CSV or PDF, sees the staff overview |

---

## Features

| # | Feature | Where |
|---|---|---|
| 1 | **Online request form** with validation in the page and on the server; edit or cancel while still submitted (with confirmation); **address picker** (province, city or municipality, barangay) from PSGC | Resident page |
| 2 | **My requests with status**: submitted, for payment, ready, released; invalid status jumps are blocked | Resident page |
| 3 | **Daily queue number** like `2026-12-11-007`, resetting every day; secretary sees today's queue | Resident and Secretary pages |
| 4 | **Release log** (who released, when, document, receiver) and **monthly report** with CSV and PDF download | Secretary and Captain pages |
| 5 | **Online payment (test mode)** through HitPay sandbox; free documents skip payment | Resident page |
| 6 | **"Ready for release" email** to the resident (Brevo), sent when the secretary marks the request ready or the test payment is confirmed | Resident's inbox |
| 7 | **Claim stub with QR code** (goQR) and the earliest claim date, skipping weekends and holidays (Nager.Date) | Claim stub page |
| 8 | **Login and register** with clear error messages; residents pick their address (PSGC) when they register, and it fills in every request; each role only sees its own pages | All pages |
| 9 | **Staff overview** for the captain | Captain page |

Every page shows a loading message, an error message and an empty message ("No requests yet."). Pages work on a phone, in light and dark mode, and with the keyboard.

### Document Fees (sample values)

| Document | Fee |
|---|---|
| Barangay Clearance | ₱100 |
| Certificate of Residency | ₱50 |
| Certificate of Indigency | Free |

> **Note:** These are sample values only. Each barangay sets its own fees through its revenue ordinance.

### Screenshots

| Resident page (desktop) | Resident page (phone) |
|---|---|
| ![Resident page on desktop](docs/screenshots/real-dashboard-desktop.png) | ![Resident page on a phone](docs/screenshots/real-dashboard-phone.png) |

| Request submitted (desktop) | Request submitted (phone) |
|---|---|
| ![Request form after submitting on desktop](docs/screenshots/real-document-request-desktop.png) | ![Request form after submitting on a phone](docs/screenshots/real-document-request-phone.png) |

| Secretary page | Captain page |
|---|---|
| ![Secretary page](docs/screenshots/real-secretary-desktop.png) | ![Captain page](docs/screenshots/real-captain-desktop.png) |

---

## Tech Stack

| Technology | Purpose |
|---|---|
| Node.js 22.13+ | JavaScript runtime (ES Modules, `"type": "module"`) |
| Express 5 | Web server and REST API |
| PostgreSQL on Neon (`pg`) | Database for the live site (`DATABASE_URL`): data is kept across Render restarts and redeploys |
| SQLite (`node:sqlite`, built into Node) | Database for local runs and tests; nothing to install |
| HTML, CSS, JavaScript (no framework) | Frontend pages in `public/` |
| helmet, cors | Security headers and CORS (third-party middleware) |
| pdfkit | Makes the monthly report PDF (`src/services/reportPdf.js`) |
| node:test, node:assert/strict | Built-in test runner |
| HitPay (sandbox) | Test-mode payments |
| goQR, Nager.Date, PSGC | External APIs (claim stub QR, Philippine holidays, address picker) |
| Render (free tier) | Hosting |

---

## Architecture

The full Architecture page, with a status legend (Live, Inactive, Simulated, Planned), every layer, three numbered flows and the deploy steps, is at **`/architecture`** and saved as [docs/architecture.html](docs/architecture.html).

```mermaid
flowchart TB
  U["Users<br/>Resident · Secretary · Captain"] -->|"HTTPS · HTML, CSS, JS"| H["Hosting<br/>Render (live) · localhost:3000"]
  H --> F["Frontend (public/)<br/>login, register, resident, claim,<br/>secretary, captain, architecture, compare"]
  F -->|"fetch · JSON · session cookie"| B["Backend (src/)<br/>Express app → middleware → routes → services"]
  B -->|"SQL queries (pg / node:sqlite)"| D[("PostgreSQL (Neon) online<br/>SQLite locally<br/>users · requests · payments · release_log")]
  B -->|"HTTPS · JSON / PNG"| X["External APIs<br/>goQR · Nager.Date v4"]
  B -->|"HTTPS · create invoice"| P["HitPay sandbox"]
  P -->|"webhook · HMAC checked"| B
```

| Layer | What is in it |
|---|---|
| Presentation | HTML pages and `public/js/` (one script per page, shared `common.js`) |
| API | Express routes in `src/routes/` that return JSON |
| Middleware | helmet, cors, `express.json`, `express.static`, logger, sessions and role checks, error handler |
| Services | Business rules in `src/services/`: validation, fees, status workflow, queue numbers, payments, release log, reports, QR, holidays, PSGC addresses, ready email, passwords |
| Data | PostgreSQL (Neon) or SQLite (local), same tables, opened in `src/db/index.js`, plus the release log file and CSV reports in `data/`; PDF reports are made in memory and sent as a download |

---

## Course Topics Used in the Code

| # | Topic | File | Function or where |
|---|---|---|---|
| 1 | JS fundamentals (variables, constants, operators, conditionals, loops, arrays, objects) | `src/services/requests.js`, `src/services/report.js` | `FEES`, `NEXT`, loop in `validateRequest()`, totals in `buildMonthlyReport()` |
| 2 | Functions and built-in methods | `src/services/queue.js`, `src/services/report.js`, `public/js/common.js` | arrow functions, `filter`, `map`, `reduce`, `padStart`, `Object.entries`; `esc()`, `peso()` |
| 3 | Callback functions | `src/services/release.js`, `src/routes/requests.js` | `fs.appendFile(path, data, cb)` in `writeReleaseLog()`; `releaseEvents` EventEmitter; `promisify(writeReleaseLog)` |
| 4 | Sync vs async, blocking vs non-blocking | `src/services/queue.js`, `src/services/payments.js`, `src/services/auth.js` | `formatQueueNumber()` (sync); `createInvoice()` (async API call); `scryptSync()` (blocking, used once per login) |
| 5 | Promises (.then/.catch/.finally, async/await) | `src/services/report.js`, `src/routes/holidays.js`, `public/js/*.js` | `generateReportFile()` chain; `Promise.all` for two years of holidays; `await api(...)` in the pages |
| 6 | Error handling (throw, try/catch/finally, async errors) | `src/services/requests.js`, `src/services/qr.js`, `src/services/holidays.js`, `src/middleware/errors.js` | `validateRequest()` throws; `fetchQrPng()` / `getHolidays()` try/catch with friendly errors; `HttpError` and `errorHandler()`; transaction with `ROLLBACK` in the release route |
| 7 | Modules (ES Modules, CommonJS awareness) | `package.json`, all `src/` and `public/js/` files | `"type": "module"`, `import` / `export`, `<script type="module">` |
| 8 | npm and package.json | `package.json` | express, helmet, cors, pdfkit; scripts start, dev, test, test:slop, seed, db:users |
| 9 | Built-in modules (fs, path, events, crypto, util) | `release.js`, `report.js`, `payments.js`, `auth.js`, `routes/requests.js` | `fs`, `path.join`, `EventEmitter`, `crypto.randomUUID()`, `crypto.createHmac()`, `crypto.scryptSync()`, `util.promisify` |
| 10 | Web server, HTTP methods, REST, JSON | `src/app.js`, `src/server.js`, `src/routes/` | `createApp()`; GET/POST/PUT/DELETE in `routes/requests.js`; JSON responses with status codes 200/201/204/400/401/403/404/409/503 |
| 11 | Middleware (built-in, custom, third-party, error-handling) | `src/app.js`, `src/middleware/` | built-in `express.json`, `express.static`; custom `logger`, `loadSession`, `requireRole`; third-party `helmet`, `cors`; error-handling `errorHandler(err, req, res, next)` |
| 12 | Git and GitHub | this repository | branches per member, pull requests, reviews |

---

## RESTful API Endpoints

All endpoints return JSON. Errors look like `{ "error": "Friendly message" }`.

| Method | Endpoint | Description | Who can use it |
|---|---|---|---|
| POST | `/api/auth/register` | Create a resident account (name, email, password, address) | Anyone |
| POST | `/api/auth/login` · `/api/auth/logout` | Log in / log out (HttpOnly session cookie) | Anyone |
| GET | `/api/auth/me` | Current user | Logged in |
| GET | `/api/requests?status=&date=` | List requests (residents get only their own) | Logged in |
| GET | `/api/requests/:id` | One request, with payment and release info | Owner, Secretary, Captain |
| POST | `/api/requests` | Submit a request (fee and queue number set by the server) | Resident |
| PUT | `/api/requests/:id` | Edit a request (submitted only) | Owner |
| DELETE | `/api/requests/:id` | Cancel a request (submitted only) | Owner |
| PUT | `/api/requests/:id/status` | Move to the next status; `released` needs `receiver` | Secretary |
| GET | `/api/requests/queue/today` | Today's queue in order | Secretary, Captain |
| POST | `/api/requests/:id/pay` | Create a HitPay test payment | Owner |
| GET | `/api/requests/:id/qr` | Claim stub QR (PNG) | Owner, Secretary, Captain |
| POST | `/api/payments/webhook` | HitPay webhook (signature checked) | HitPay |
| GET | `/api/release-log` | Release log | Secretary, Captain |
| GET | `/api/reports/:month` · `/api/reports/:month/csv` · `/api/reports/:month/pdf` | Monthly report / CSV download / PDF download | Captain |
| GET | `/api/residents/recent` | Newest 10 resident accounts (id, name, email, address, registered, requests; no password hash) | Captain |
| GET | `/api/staff` | Staff overview | Captain |
| GET | `/api/holidays?year=` · `/api/holidays/next-working-day?date=` | PH holidays / earliest claim date | Anyone |
| GET | `/api/psgc/provinces` · `/api/psgc/provinces/:code/cities` · `/api/psgc/cities/:code/barangays` | Address picker lists (PSGC) | Anyone |
| GET | `/api/health` | Health check | Anyone |

---

## External APIs and Payments

### External APIs

| API | Link | Purpose | Key needed | Status | Code |
|---|---|---|---|---|---|
| goQR | https://goqr.me/api/ | QR code on the claim stub | No | Live | `src/services/qr.js` → `GET /api/requests/:id/qr` |
| Nager.Date (v4) | https://nagerholidays.com/api | Skip Philippine holidays when showing the claim date; upcoming holidays on the secretary page | No | Live | `src/services/holidays.js` → `GET /api/holidays` |
| Brevo | https://developers.brevo.com/ | "Ready for release" email to the resident (free plan: 300 emails a day) | Yes (`BREVO_API_KEY`) | Live | `src/services/email.js` → sent when a request becomes ready (secretary button or paid HitPay webhook) |
| PSGC | https://psgc.gitlab.io/api/ | Province, city or municipality, and barangay picker on the request form | No | Live | `src/services/psgc.js` → `GET /api/psgc/provinces`, `/api/psgc/provinces/:code/cities`, `/api/psgc/cities/:code/barangays` |

How each service is written: built-in `fetch`, `AbortSignal.timeout(5000)`, a `response.ok` check and a separate message for rate limits (429), all inside `try...catch`. Results are cached (QR per claim stub, holidays per year, PSGC lists per place). The browser only calls our own `/api` routes. When a service is down, the page shows a friendly message and the system keeps working.

> Nager.Date's old v3 endpoints (`date.nager.at/api/v3`) end on 31 January 2027, so we use v4. The base URL is in `HOLIDAYS_API_URL`.

> PSGC: Metro Manila has no province, so the picker lists it as "Metro Manila (NCR)" and loads its cities from `/regions/130000000/cities-municipalities.json`. The picker only fills in the address box; the request still saves the address as one line of text. If PSGC is down, the page says so and the resident types the address by hand.

### Payments (Test Mode)

- **Provider:** HitPay **sandbox**. No real money is charged. The pay button and checkout are labeled **TEST/DEMO**.
- **Why HitPay:** Xendit Philippines only accepts registered businesses, while HitPay sandbox is free for testing.
- **Flow:** The resident clicks Pay → our API creates a HitPay payment request (the amount comes from the database, never from the browser) → the resident pays on HitPay's checkout page → HitPay calls our webhook → we check the HMAC-SHA256 signature using the salt → the request moves to **ready** and the reference number is saved.
- **Free documents:** The Certificate of Indigency skips payment; the secretary marks it ready.
- **Code:** `src/services/payments.js`, `src/routes/requests.js` (`/pay`), `src/routes/payments.js` (webhook)

Proof screenshots of the HitPay test payment:

| Pay button | HitPay test checkout |
|---|---|
| ![Pay button on the resident page](docs/screenshots/payment-pay-button.png) | ![HitPay test checkout page](docs/screenshots/HitPay-test-checkout-page.png) |

| Paid record with reference number | Our API response |
|---|---|
| ![Paid record in HitPay](docs/screenshots/HitPay-paid-record.png) | ![API response with payment status paid](docs/screenshots/payment-api-response.png) |

---

## Installation and Running

Requires **Node.js 22.13 or newer** (`node -v`).

```bash
git clone https://github.com/nabi-hermione/ELEC3-Final-Project-Barangay-Document-Request-and-Queue-System.git
cd ELEC3-Final-Project-Barangay-Document-Request-and-Queue-System
copy .env.example .env
npm run seed
npm start
```

Then open http://localhost:3000 (always through the server, not by double-clicking an HTML file).

| Command | What it does |
|---|---|
| `npm start` | Installs packages and starts the server |
| `npm run dev` | Starts with auto-restart and reads `.env` |
| `npm run seed` | Wipes the database and adds fresh sample data |
| `npm run db:users` | Shows the newest accounts in the `users` table of the database in use, PostgreSQL if `DATABASE_URL` is set, otherwise SQLite (no password hashes); add a number for more, e.g. `npm run db:users -- 25` |
| `npm test` | Runs all tests |
| `npm run test:slop` | Runs our rules against the AI slop version (failures expected) |

> On Mac or Linux, use `cp .env.example .env` instead of `copy`. The "SQLite is an experimental feature" warning is normal.

---

## Environment Variables

| Variable | Description | Example |
|---|---|---|
| `PORT` | Server port | `3000` |
| `APP_URL` | Base URL of the app (HitPay sends residents back here) | `http://localhost:3000` |
| `HITPAY_API_KEY` | HitPay sandbox API key; payments stay off until it is set | from the HitPay dashboard |
| `HITPAY_SALT` | HitPay webhook salt | from the HitPay dashboard |
| `HITPAY_BASE_URL` | HitPay API base URL | `https://api.sandbox.hit-pay.com` |
| `DATABASE_URL` | PostgreSQL (Neon) connection URL. When set, the app uses PostgreSQL and data survives restarts. Leave it empty locally to use SQLite | `postgresql://user:password@host/dbname` |
| `DB_PATH` | SQLite file for local runs (optional) | `data/barangay.db` |
| `HOLIDAYS_API_URL` | Nager.Date v4 base URL (optional) | `https://nagerholidays.com/api/v4/Holidays` |
| `PSGC_API_URL` | PSGC base URL (optional) | `https://psgc.gitlab.io/api` |
| `BREVO_API_KEY` | Brevo API key for the "ready for release" email (without it, no email is sent) | from Brevo: SMTP & API → API Keys |
| `MAIL_FROM_EMAIL` | Sender address, verified in Brevo (a Gmail works, no domain needed) | `your.name@gmail.com` |
| `MAIL_FROM_NAME` | Sender name (optional) | `Barangay San Isidro` |
| `NODE_ENV` | Set to `production` on Render (turns on HTTPS-only headers and secure cookies) | `production` |

Real values go in `.env` only. It is listed in `.gitignore`, so it is never committed.

---

## Database and Sample Data

| Table | Columns |
|---|---|
| `users` | id, name, email (unique), password_hash (scrypt), role (resident / secretary / captain), address (residents only), created_at |
| `requests` | id, user_id → users, full_name, address, doc_type, purpose, fee, status, queue_number (unique), created_at, updated_at |
| `payments` | id, request_id → requests, invoice_id, checkout_url, amount, status, reference, created_at, updated_at |
| `release_log` | id, request_id → requests, released_by → users, receiver, released_at |

Run the seed:

```bash
npm run seed
```

- 20 users per role (resident, secretary, captain), with fake names and hashed passwords. Residents also get a sample address.
- An older `data/barangay.db` without `users.address` gets the column added on start, so demo accounts are kept.
- 30 requests over the last 40 days, 5 of them today, in every status, with matching payments and release log rows.
- The server adds the sample data on start only when the database is empty (the first start). With PostgreSQL the data is kept after that, so restarts and redeploys do not reset it.

### Test Login Accounts

| Role | Email | Password |
|---|---|---|
| Resident | `resident1@example.com` (to `resident20`) | `Resident123!` |
| Secretary | `secretary1@example.com` (to `secretary20`) | `Secretary123!` |
| Captain | `captain1@example.com` (to `captain20`) | `Captain123!` |

---

## Testing

```bash
npm test
```

Save the output (PowerShell, keeps the file readable on GitHub):

```powershell
npm test | Out-File -Encoding utf8 docs/test-results.txt
```

What the tests cover (133 tests, all passing):

- `test/requests.test.js`: `validateRequest()`, `computeFee()` and `canTransition()`, each with a positive, negative and boundary case.
- `test/queue.test.js`: `nextQueueNumber()`, including the first number of a new day resetting to 001.
- `test/report.test.js`: `buildMonthlyReport()` (including an empty month), `exportReportCsv()`, `generateReportFile()` and `buildReportPdf()` (one-page PDF, empty month, missing report), with resolved and rejected Promise tests; `writeReleaseLog()` error callback.
- `test/payments.test.js`: `createInvoice()` with HitPay **mocked** using `mock.fn()`, webhook signature checks, and webhook parsing.
- `test/api.test.js`: every API route through a real HTTP server: register and login errors (including a missing or too-long address), role checks, status workflow, release log, payments with HitPay mocked, webhook signature, reports, CSV, PDF, holidays, PSGC address lists, the ready email (mocked, failure never blocks the status), QR, pages.
- `test/db.test.js`: an old database gets the new `address` column without losing accounts; seeded requests use the account address.
- `test/email.test.js`: Brevo email service with `fetch` mocked: success, no key set, timeout, network down, bad key, rate limit, sender not verified, HTML escaping; `notifyReady()` never throws.
- `test/psgc.test.js`: PSGC service with `fetch` mocked: provinces (Metro Manila first), cities, barangays, cache, timeout, 404, 429, bad data, 9-digit code check; `buildAddress()` for the picker.
- `test/external.test.js`: goQR and Nager.Date services with `fetch` mocked: success, non-200, timeout, rate limit, cache; `nextWorkingDay()` across weekends, Christmas and New Year.

Only the built-in `node:test` and `node:assert/strict` are used. No extra test packages.

Saved results: [docs/test-results.txt](docs/test-results.txt)

![npm test result](docs/screenshots/npm-test.png)

---

## Deployment

- **Platform:** Render (free tier), Web Service from the `main` branch
- **Build command:** `npm install` · **Start command:** `npm start`
- **Environment:** every variable from `.env.example`, plus `NODE_ENV=production` and `APP_URL` set to the Render URL.

### Free-Tier Limits We Hit

- Render's free plan has no permanent disk, so we use a **Neon PostgreSQL** database (`DATABASE_URL`). Accounts and requests are kept when the service restarts or redeploys.
- The service sleeps after inactivity, so the first page load can take a while.
- Sessions are kept in memory, so everyone is logged out after a restart.

---

## AI Slop vs. Engineered Comparison

We asked an AI tool, with one short prompt each, for a resident dashboard and a document request form, and kept the output exactly as it came in `ai-slop/` (with desktop and phone screenshots). It is never deployed. The side-by-side screenshots are on the **Compare page** at `/compare`.

| Aspect | AI slop | Engineered |
|---|---|---|
| Code structure | One 1,200–1,600 line HTML file per screen; markup, CSS and JS mixed; no backend | Pages, shared `common.js`, Express routes, middleware and services in separate files |
| Readability | Long inline `onclick` handlers, repeated markup, hard-coded sample rows | Small named functions, one job each |
| Validation | Browser only (`required`, `checkValidity`), easy to skip | In the page and again on the server, with clear messages |
| Error handling | `alert()` pop-ups; nothing is sent, so no network errors | Loading / error / empty messages, one JSON error handler, timeouts on outside APIs |
| Security | Fee read from an editable `data-price` attribute; no login; data in `localStorage` | Fee from the server, hashed passwords, HttpOnly cookie, role checks, helmet, signed webhook |
| Accessibility | `alert()` pop-ups block the page; no skip link; no ARIA labels | Labels on every field, skip link, focus outline, text status badges, keyboard-friendly dialog |
| Responsiveness | Bootstrap grid; wide tables only scroll sideways on phones | Tables become stacked cards under 640px; checked on a 390px screen |
| Performance | Bootstrap CSS and icons from a CDN | One small CSS file; outside API results cached |
| Tests | None | 133 automated tests |
| Documentation | None | This README, Architecture page, comments |

**Same rules on both versions** (`npm run test:slop`, saved in [docs/ai-slop-test-results.txt](docs/ai-slop-test-results.txt)): the slop version **fails 9 of 10** checks: wrong clearance fee (₱50), six document types instead of three, fee taken from the browser, queue number not resetting per day, duplicate numbers across browsers, submit faked with `setTimeout`, no status workflow, hard-coded dashboard queue number, and `alert()` for errors. It passes one: user text is not put into `innerHTML`.

> **Note:** AI-generated code is only a starting point. It must be reviewed, tested and improved before use.

---

## AI Usage Disclosure

We used AI tools as assistants during development. The team made the design decisions, applied every change through our own branches and pull requests, ran and tested the system, and deployed it.

| Tool | What we used it for | What we did ourselves |
|---|---|---|
| ChatGPT (OpenAI) | Generating the "AI slop" dashboard and request form in `ai-slop/`, one prompt each, kept unedited on purpose | Used it only for the AI slop vs. engineered comparison |
| Claude (Anthropic) | Coding assistant: suggested and drafted code for the Express server, database and seed, pages and UI theme, external API services (goQR, Nager.Date, PSGC), PDF and CSV reports, tests, and parts of this README; explained errors and Git steps | Chose the features, palette and flows; reviewed and applied the changes in our branches; ran `npm test` and tested every page on desktop and phone; set up HitPay sandbox, `.env` and Render; fixed issues we found while testing |

---

## Contributors

| Name | GitHub username | Role |
|---|---|---|
| Nathalie Kate L. Torio | [@k8trio](https://github.com/k8trio) | Backend: Express server, database, REST API, deployment |
| Kate Diane G. Inoue | [@nabi-hermione](https://github.com/nabi-hermione) | Request workflow logic, payments, tests |
| Raphael Russel T. Rico | [@russelraphael3-design](https://github.com/russelraphael3-design) | Frontend: pages, external APIs, architecture, AI slop |
