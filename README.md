# Barangay Document Request and Queue System

A web system where residents request barangay documents online, pay fees in test mode, get a daily queue number, and track their request until the document is released.

**Live URL:** (ilagay dito ang Render link kapag na-deploy na)

> ELEC3 Final Project · Case Study CS-01. All names and records are fake. Payments run in HitPay sandbox mode, so no real money is charged.

---

## 1. Project Overview

The **Barangay Document Request and Queue System** aims to make requesting barangay documents faster and more organized. Residents submit requests for a **Barangay Clearance**, **Certificate of Residency** or **Certificate of Indigency**, receive a daily queue number, pay the fee online, and follow the status of their request until it is released.

The project is built with **Node.js and Express**, stores records in **SQLite**, and is deployed on **Render**.

---

## 2. Problem Statement, Objectives and Intended Users

### Problem Statement

**Residents** usually have to go to the barangay hall to request a document, line up without knowing their place in the queue, and come back several times to check whether the document is ready.

**Barangay staff** often track requests on paper or in spreadsheets. Requests can get lost, collected fees are hard to reconcile, and monthly reports take a long time to prepare.

This project addresses these concerns by giving residents an online request process and giving staff one place to manage requests, payments, releases and reports.

### Objectives

The project aims to:

- Let residents submit document requests online with validated forms.
- Track every request through a clear workflow: **submitted → for payment → ready → released**.
- Give each request a daily queue number that resets every day.
- Accept document fees online through a test-mode payment provider, and skip payment for free documents.
- Record every release in a release log (who released it, when, which document, and who received it).
- Generate a monthly report of requests per type and status, with total fees collected, exportable to CSV.

### Intended Users

#### Residents
- Create an account and submit document requests.
- Pay document fees online (test mode).
- Check their request status and queue number.

#### Barangay Secretary
- Review submitted requests.
- Move requests through the workflow.
- Release documents and record them in the release log.

#### Barangay Captain
- View all requests and their status.
- Review the monthly report.

---

## 3. Features

### Main Features

- **Online Request Form** – Residents request a clearance, residency or indigency certificate. Required fields are validated.
- **Status Workflow** – Each request moves from submitted to for payment, ready, and released. Invalid status jumps are blocked.
- **Daily Queue Numbers** – Each request gets a number like `2026-12-10-007`. Numbering resets every day.
- **Online Payment (Test Mode)** – Fees are paid through HitPay sandbox. Free documents skip payment.
- **Release Log** – Every release records who released it, when, the document, and the receiver.
- **Monthly Report** – Counts requests per type and status, totals the fees, and exports to CSV.

### Document Fees (sample values)

| Document | Fee |
|---|---|
| Barangay Clearance | ₱100 |
| Certificate of Residency | ₱50 |
| Certificate of Indigency | Free |

> **Note:** These are sample values only. Each barangay sets its own fees through its revenue ordinance.

### Screenshots

(ilagay dito ang screenshots ng main pages)

---

## 4. Tech Stack

| Technology | Purpose |
|---|---|
| Node.js 22+ | JavaScript runtime (ES Modules, `"type": "module"`) |
| Express | Web server and REST API |
| SQLite | Database |
| HTML, Tailwind CSS, JavaScript | Frontend pages |
| helmet, cors | Security and third-party middleware |
| node:test, node:assert | Built-in test runner |
| HitPay (sandbox) | Test-mode payments |
| Render (free tier) | Hosting |

---

## 5. System Architecture

The system follows a **layered architecture** that separates the pages, the API, the business logic, and the data.

```mermaid
flowchart LR
  A["Resident / Secretary / Captain<br/>(browser pages)"] --> B["Express REST API<br/>/api"]
  B --> C["Middleware<br/>helmet, cors, logger, auth, error handler"]
  C --> D["Services<br/>requests, queue, payments, release, report"]
  D --> E[("SQLite<br/>users, requests, payments, release_log")]
  D --> F["HitPay sandbox<br/>payment requests"]
  F -->|"webhook (HMAC checked)"| B
  D --> G["External APIs<br/>PSGC, goQR, Nager.Date"]
  D --> H["CSV report"]
```

### Architecture Layers

1. **Presentation Layer** – HTML pages for residents, the secretary and the captain.
2. **API Layer** – Express routes and controllers that receive requests and return JSON.
3. **Middleware Layer** – Security headers, CORS, logging, role checks and one error handler.
4. **Service Layer** – Business rules: validation, fees, status workflow, queue numbers, payments, release log and reports.
5. **Data Layer** – SQLite tables for users, requests, payments and the release log.

The full Architecture page is at `docs/architecture.html` and inside the live system.

---

## 6. Course Topics Used in the Code

| # | Topic | File | Function or where |
|---|---|---|---|
| 1 | JS fundamentals (variables, constants, operators, conditionals, loops, arrays, objects) | `src/services/requests.js`, `src/services/report.js` | `FEES`, `NEXT`, loop in `validateRequest()`, totals in `buildMonthlyReport()` |
| 2 | Functions and built-in methods | `src/services/queue.js`, `src/services/report.js` | arrow functions, `filter`, `map`, `reduce`, `padStart`, `Object.entries` |
| 3 | Callback functions | `src/services/release.js` | `fs.appendFile(path, data, cb)` in `writeReleaseLog()`; `releaseEvents` EventEmitter |
| 4 | Sync vs async, blocking vs non-blocking | `src/services/queue.js`, `src/services/payments.js` | `formatQueueNumber()` (sync helper); `createInvoice()` (async API call) |
| 5 | Promises (.then/.catch/.finally, async/await) | `src/services/report.js`, `src/services/payments.js` | `generateReportFile()` chain; `exportReportCsv()`, `createInvoice()` |
| 6 | Error handling (throw, try/catch/finally, async errors) | `src/services/requests.js`, `src/services/payments.js` | `validateRequest()` throws; `createInvoice()` rejects |
| 7 | Modules (ES Modules, CommonJS awareness) | `package.json`, all `src/` files | `"type": "module"`, `import` / `export` |
| 8 | npm and package.json | `package.json` | express, helmet, cors; scripts start, dev, test, seed |
| 9 | Built-in modules (fs, path, events, crypto) | `release.js`, `report.js`, `payments.js` | `fs`, `path.join`, `EventEmitter`, `crypto.randomUUID()`, `crypto.createHmac()` |
| 10 | Web server, HTTP methods, REST, JSON | `src/app.js`, `src/routes/` | (Member 1) |
| 11 | Middleware (built-in, custom, third-party, error-handling) | `src/app.js`, `src/middleware/` | (Member 1) |
| 12 | Git and GitHub | this repository | branches per member, pull requests, reviews |

Member 1 and Member 3 should add their own files and functions to rows 6, 10 and 11.

---

## 7. RESTful API Endpoints

| Method | Endpoint | Description | Who can use it |
|---|---|---|---|
| GET | `/api/requests` | List requests | Secretary, Captain |
| GET | `/api/requests/:id` | Get one request | Owner, Secretary, Captain |
| POST | `/api/requests` | Submit a request | Resident |
| PUT | `/api/requests/:id/status` | Move a request to the next status | Secretary |
| DELETE | `/api/requests/:id` | Cancel a request (submitted only) | Resident |
| POST | `/api/requests/:id/pay` | Create a HitPay payment | Resident |
| POST | `/api/payments/webhook` | HitPay webhook (signature checked) | HitPay |
| GET | `/api/reports/:month` | Monthly report | Captain |

> **Note:** Final endpoints will be confirmed once the routes are finished.

---

## 8. External APIs and Payments

### External APIs

| API | Link | Purpose | Key needed |
|---|---|---|---|
| PSGC | https://psgc.gitlab.io/api/ | Province, city and barangay picker for addresses | No |
| goQR | https://goqr.me/api/ | QR code on the claim stub | No |
| Nager.Date | https://date.nager.at | Skip Philippine holidays when setting claim dates | No |

### Payments (Test Mode)

- **Provider:** HitPay **sandbox**. No real money is charged.
- **Why HitPay:** Xendit Philippines only accepts registered businesses, while HitPay sandbox is free for testing.
- **Flow:** The resident clicks Pay → our API creates a HitPay payment request (the amount comes from the database, never from the browser) → the resident pays on HitPay's checkout page → HitPay calls our webhook → we check the HMAC-SHA256 signature using the salt → the request moves to **ready** and the reference number is saved.
- **Free documents:** The Certificate of Indigency skips payment and goes straight to ready.
- **Code:** `src/services/payments.js`

Proof screenshots: pay button, test checkout, paid record with reference number, and our API response (ilagay dito).

---

## 9. Installation and Running

```bash
git clone https://github.com/USERNAME/ELEC3-Final-Project-Barangay-Document-Request-and-Queue-System.git
cd ELEC3-Final-Project-Barangay-Document-Request-and-Queue-System
copy .env.example .env
npm run seed
npm start
```

For development with auto-restart:

```bash
npm run dev
```

Then open http://localhost:3000

> On Mac or Linux, use `cp .env.example .env` instead of `copy`.

---

## 10. Environment Variables

| Variable | Description | Example |
|---|---|---|
| `PORT` | Server port | `3000` |
| `APP_URL` | Base URL of the app | `http://localhost:3000` |
| `HITPAY_API_KEY` | HitPay sandbox API key | from the HitPay dashboard |
| `HITPAY_SALT` | HitPay webhook salt | from the HitPay dashboard |
| `HITPAY_BASE_URL` | HitPay API base URL | `https://api.sandbox.hit-pay.com` |

Real values go in `.env` only. It is listed in `.gitignore`, so it is never committed.

---

## 11. Database and Sample Data

(ilagay dito ang schema o ERD)

Run the seed:

```bash
npm run seed
```

- 20+ users per role (resident, secretary, captain), with fake names and hashed passwords.
- 20+ records per main table.
- The server re-seeds itself when the database is empty, because Render's free tier resets SQLite on restart.

### Test Login Accounts

| Role | Email | Password |
|---|---|---|
| Resident | (ilagay dito) | (ilagay dito) |
| Secretary | (ilagay dito) | (ilagay dito) |
| Captain | (ilagay dito) | (ilagay dito) |

---

## 12. Testing

Run all tests:

```bash
npm test
```

Save the output:

```bash
npm test > docs/test-results.txt
```

What the tests cover:

- `test/requests.test.js`: `validateRequest()`, `computeFee()` and `canTransition()`, each with a positive, negative and boundary case (for example, a ₱0 fee and a status that does not exist).
- `test/queue.test.js`: `nextQueueNumber()`, including the first number of a new day resetting to 001.
- `test/report.test.js`: `buildMonthlyReport()` (including an empty month), `exportReportCsv()` and `generateReportFile()`, with resolved and rejected Promise tests; `writeReleaseLog()` error callback.
- `test/payments.test.js`: `createInvoice()` with HitPay **mocked** using `mock.fn()`, webhook signature checks, and webhook parsing.

Only the built-in `node:test` and `node:assert/strict` are used. No extra test packages.

Saved results: [docs/test-results.txt](docs/test-results.txt)

![npm test result](docs/screenshots/npm-test.png)

---

## 13. Deployment

- **Platform:** Render (free tier)
- **Start command:** `npm start`
- **Environment:** every variable from `.env.example` is added in Render's Environment settings.

### Free-Tier Limits We Hit

- Render's free plan has no permanent disk, so SQLite resets on every restart or redeploy. The app re-seeds itself when the database is empty.
- The service sleeps after inactivity, so the first page load can take a while.

---

## 14. AI Slop vs. Engineered Comparison

The project includes an **AI Slop Comparison** to show the difference between quickly generated code and reviewed, structured code.

- **AI-generated version:** stored in the `ai-slop/` folder, with desktop and phone screenshots.
- **Engineered version:** the real pages in this repository.

| Aspect | AI slop | Engineered |
|---|---|---|
| Code organization | (ilagay dito) | (ilagay dito) |
| Validation and errors | (ilagay dito) | (ilagay dito) |
| Mobile layout | (ilagay dito) | (ilagay dito) |
| Maintainability | (ilagay dito) | (ilagay dito) |

> **Note:** AI-generated code is only a starting point. It must be reviewed, tested and improved before use.

---

## 15. AI Usage Disclosure

(ilagay dito kung anong AI tools ang ginamit, para saan, at ano ang sinuri o binago ninyo mismo)

---

## 16. Contributors

| Name | GitHub username | Role |
|---|---|---|
| Nathalie Kate L. Torio | [@k8trio](https://github.com/k8trio) | Backend: Express server, database, REST API, deployment |
| Kate Diane G. Inoue | [@nabi-hermione](https://github.com/nabi-hermione) | Request workflow logic, payments, tests |
| Raphael Russel T. Rico | [@russelraphael3-design](https://github.com/russelraphael3-design) | Frontend: pages, external APIs, architecture, AI slop |