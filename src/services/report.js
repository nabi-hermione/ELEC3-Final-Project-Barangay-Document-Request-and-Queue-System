import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

// requests: [{ docType, status, fee, createdAt }]
export function buildMonthlyReport(month, requests = []) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('Month must be YYYY-MM');
  const inMonth = requests.filter((r) => r.createdAt.startsWith(month));

  const byType = inMonth.reduce((acc, r) => {
    acc[r.docType] = (acc[r.docType] ?? 0) + 1;
    return acc;
  }, {});
  const byStatus = inMonth.reduce((acc, r) => {
    acc[r.status] = (acc[r.status] ?? 0) + 1;
    return acc;
  }, {});
  const totalFees = inMonth
    .filter((r) => r.status === 'released' || r.status === 'ready')
    .reduce((sum, r) => sum + r.fee, 0);

  return { month, total: inMonth.length, byType, byStatus, totalFees };
}

// Readable names for the CSV, so the captain sees "Barangay Clearance" instead of "clearance"
const DOC_NAMES = {
  clearance: 'Barangay Clearance',
  residency: 'Certificate of Residency',
  indigency: 'Certificate of Indigency',
};
const STATUS_NAMES = {
  submitted: 'Submitted',
  for_payment: 'For payment',
  ready: 'Ready for release',
  released: 'Released',
};

// Put a value in quotes when it has a comma, quote or line break (CSV rule)
function csvCell(value) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export async function exportReportCsv(report, outDir) {
  await mkdir(outDir, { recursive: true });
  const rows = [['Category', 'Item', 'Count']];
  for (const [k, v] of Object.entries(report.byType)) rows.push(['Document', DOC_NAMES[k] ?? k, v]);
  for (const [k, v] of Object.entries(report.byStatus)) rows.push(['Status', STATUS_NAMES[k] ?? k, v]);
  rows.push(['Total requests', report.month, report.total]);
  rows.push(['Fees collected (test)', 'Total (PHP)', Number(report.totalFees).toFixed(2)]);
  const file = path.join(outDir, `report-${report.month}.csv`);
  // \uFEFF (BOM) tells Excel the file is UTF-8; \r\n line endings open cleanly in Excel on Windows
  await writeFile(file, '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n');
  return file;
}

// Promise chain (.then/.catch/.finally) for the course topic
export function generateReportFile(month, requests, outDir, logger = console) {
  let done = false;
  return Promise.resolve()
    .then(() => buildMonthlyReport(month, requests))
    .then((report) => exportReportCsv(report, outDir))
    .then((file) => {
      done = true;
      return file;
    })
    .catch((err) => {
      logger.error(`Report failed: ${err.message}`);
      throw err;
    })
    .finally(() => {
      logger.log(`Report for ${month} finished (success: ${done})`);
    });
}