import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { buildMonthlyReport, exportReportCsv, generateReportFile } from '../src/services/report.js';
import { buildReportPdf, monthLabel } from '../src/services/reportPdf.js';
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
test('buildMonthlyReport: omitted requests defaults to zero (boundary)', () => {
  const result = buildMonthlyReport('2026-12');

  assert.equal(result.total, 0);
  assert.equal(result.totalFees, 0);
  assert.deepEqual(result.byType, {});
  assert.deepEqual(result.byStatus, {});
});

test('writeReleaseLog: saves entry successfully', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-'));
  const file = path.join(dir, 'release.log');

  const row = await new Promise((resolve, reject) => {
    writeReleaseLog(
      file,
      { requestId: 'r1', releasedBy: 'sec1', receiver: 'Juan Dela Cruz' },
      (err, result) => err ? reject(err) : resolve(result)
    );
  });

  assert.equal(row.requestId, 'r1');
  assert.equal(row.receiver, 'Juan Dela Cruz');
  assert.ok(fs.existsSync(file));
});

test('writeReleaseLog: returns error when log directory is missing', async () => {
  const dir = path.join(os.tmpdir(), 'missing-release-folder', 'nested');
  const file = path.join(dir, 'release.log');

  const error = await new Promise((resolve) => {
    writeReleaseLog(
      file,
      { requestId: 'r1', releasedBy: 'sec1', receiver: 'Juan Dela Cruz' },
      (err) => resolve(err)
    );
  });

  assert.ok(error instanceof Error);
});

test('exportReportCsv: empty report creates CSV with headers and zero fees (boundary)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'empty-rep-'));
  const report = buildMonthlyReport('2027-01', []);

  const file = await exportReportCsv(report, dir);
  const content = fs.readFileSync(file, 'utf8');

  assert.match(content, /Category,Item,Count/);
  assert.match(content, /Fees collected \(test\),Total \(PHP\),0\.00/);
});

test('exportReportCsv: uses readable names and opens as UTF-8 in Excel', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'names-rep-'));
  const report = buildMonthlyReport('2026-12', [
    { docType: 'clearance', status: 'for_payment', fee: 100, createdAt: '2026-12-01T08:00:00Z' },
  ]);

  const content = fs.readFileSync(await exportReportCsv(report, dir), 'utf8');

  assert.ok(content.startsWith('\uFEFF'), 'starts with a BOM so Excel reads it as UTF-8');
  assert.match(content, /Document,Barangay Clearance,1/);
  assert.match(content, /Status,For payment,1/);
  assert.match(content, /Total requests,2026-12,1/);
});

test('generateReportFile: empty requests still generate a report (boundary)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'empty-gen-'));

  const file = await generateReportFile('2027-01', [], dir, quiet);

  assert.ok(fs.existsSync(file));
  assert.ok(file.endsWith('report-2027-01.csv'));
});

test('writeReleaseLog: empty requestId is rejected (boundary)', (t, done) => {
  writeReleaseLog(
    'unused.log',
    { requestId: '', releasedBy: 'sec1', receiver: 'Juan Dela Cruz' },
    (err) => {
      assert.ok(err instanceof Error);
      assert.match(err.message, /requestId/);
      done();
    }
  );
});

test('buildReportPdf: makes a one-page PDF for a month with requests', async () => {
  const report = buildMonthlyReport('2026-12', [
    { docType: 'clearance', status: 'released', fee: 100, createdAt: '2026-12-01T08:00:00Z' },
    { docType: 'indigency', status: 'submitted', fee: 0, createdAt: '2026-12-02T08:00:00Z' },
  ]);

  const pdf = await buildReportPdf(report, { generatedAt: new Date('2026-12-12T00:00:00Z') });

  assert.ok(Buffer.isBuffer(pdf));
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.match(pdf.toString('latin1'), /\/Count 1\b/, 'exactly one page');
});

test('buildReportPdf: empty month still gives a PDF (boundary)', async () => {
  const pdf = await buildReportPdf(buildMonthlyReport('2027-01', []));
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
});

test('buildReportPdf: rejects when there is no report', async () => {
  await assert.rejects(buildReportPdf(null), /monthly report is needed/);
});

test('monthLabel: turns YYYY-MM into a readable month', () => {
  assert.equal(monthLabel('2026-12'), 'December 2026');
});
