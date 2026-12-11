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

export async function exportReportCsv(report, outDir) {
  await mkdir(outDir, { recursive: true });
  const lines = ['category,key,count'];
  for (const [k, v] of Object.entries(report.byType)) lines.push(`type,${k},${v}`);
  for (const [k, v] of Object.entries(report.byStatus)) lines.push(`status,${k},${v}`);
  lines.push(`fees,total,${report.totalFees}`);
  const file = path.join(outDir, `report-${report.month}.csv`);
  await writeFile(file, lines.join('\n'));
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