import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { buildMonthlyReport, exportReportCsv, generateReportFile } from '../src/services/report.js';
import { writeReleaseLog } from '../src/services/release.js';

const data = [
  { docType: 'clearance', status: 'released', fee: 100, createdAt: '2026-12-01' },
  { docType: 'residency', status: 'ready', fee: 50, createdAt: '2026-12-05' },
  { docType: 'indigency', status: 'submitted', fee: 0, createdAt: '2026-12-09' },
  { docType: 'clearance', status: 'released', fee: 100, createdAt: '2026-11-30' },
];

test('buildMonthlyReport: counts and totals December', () => {
  const r = buildMonthlyReport('2026-12', data);
  assert.equal(r.total, 3);
  assert.equal(r.totalFees, 150);
  assert.equal(r.byType.clearance, 1);
});
test('buildMonthlyReport: bad month format throws', () => {
  assert.throws(() => buildMonthlyReport('Dec 2026', data), /YYYY-MM/);
});
test('buildMonthlyReport: empty month gives zeros (boundary)', () => {
  const r = buildMonthlyReport('2027-01', data);
  assert.equal(r.total, 0);
  assert.equal(r.totalFees, 0);
});

test('exportReportCsv: resolves with the file path', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rep-'));
  const file = await exportReportCsv(buildMonthlyReport('2026-12', data), dir);
  assert.ok(fs.existsSync(file));
});
test('exportReportCsv: rejects on bad report', async () => {
  await assert.rejects(exportReportCsv(null, os.tmpdir()));
});

test('writeReleaseLog: missing receiver gives an error', (t, done) => {
  writeReleaseLog('unused.log', { requestId: 'r1', releasedBy: 'sec1' }, (err) => {
    assert.match(err.message, /receiver/);
    done();
  });
});

const quiet = { log() {}, error() {} };

test('generateReportFile: resolves with CSV path', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-'));
  const file = await generateReportFile('2026-12', data, dir, quiet);
  assert.ok(file.endsWith('report-2026-12.csv'));
});
test('generateReportFile: rejects on bad month', async () => {
  await assert.rejects(generateReportFile('bad', data, os.tmpdir(), quiet), /YYYY-MM/);
});