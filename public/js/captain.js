import {
  api, DOC_LABELS, esc, labelCells, loadTable, peso, requireUser, setMessage, shortDate, STATUS_LABELS, clearMessage,
} from './common.js';

const $ = (sel) => document.querySelector(sel);
const month = $('#month');
month.value = new Date().toISOString().slice(0, 7);

const pairs = (obj, labels) => Object.entries(obj)
  .map(([key, count]) => `<tr><td>${esc(labels[key] ?? key)}</td><td>${count}</td></tr>`).join('');

async function loadReport() {
  const message = $('#report-message');
  const value = month.value;
  if (!/^\d{4}-\d{2}$/.test(value)) {
    setMessage(message, 'error', 'Choose a month.');
    return;
  }
  $('#csv').href = `/api/reports/${value}/csv`;
  $('#pdf').href = `/api/reports/${value}/pdf`;
  $('#report').hidden = true;
  setMessage(message, 'loading', 'Loading report...');
  try {
    const report = await api('GET', `/api/reports/${value}`);
    if (report.total === 0) {
      setMessage(message, 'empty', `No requests in ${value}.`);
      return;
    }
    clearMessage(message);
    $('#total').textContent = report.total;
    $('#fees').textContent = peso(report.totalFees);
    $('#by-type').innerHTML = pairs(report.byType, DOC_LABELS);
    $('#by-status').innerHTML = pairs(report.byStatus, STATUS_LABELS);
    labelCells($('#by-type'));
    labelCells($('#by-status'));
    $('#report').hidden = false;
  } catch (err) {
    setMessage(message, 'error', err.message);
  }
}

$('#month-form').addEventListener('submit', (event) => {
  event.preventDefault();
  loadReport();
});

// created_at is saved by SQLite in UTC ("YYYY-MM-DD HH:MM:SS"), so add the Z before showing local time
const residentRow = (u) => `<tr><td>${u.id}</td><td>${esc(u.name)}</td><td>${esc(u.email)}</td>
  <td>${esc(u.address ?? '')}</td><td>${esc(shortDate(`${u.createdAt.replace(' ', 'T')}Z`))}</td><td>${u.requests}</td></tr>`;
const loadResidents = () => loadTable({
  url: '/api/residents/recent', body: $('#resident-rows'), message: $('#residents-message'),
  emptyText: 'No resident accounts yet.', row: residentRow,
});
$('#refresh-residents').addEventListener('click', loadResidents);

const staffRow = (s) => `<tr><td>${esc(s.name)}</td><td>${esc(s.email)}</td><td>${esc(s.role)}</td><td>${s.released}</td></tr>`;

if (await requireUser('captain')) {
  await Promise.all([
    loadReport(),
    loadResidents(),
    loadTable({ url: '/api/staff', body: $('#staff-rows'), message: $('#staff-message'), emptyText: 'No staff accounts yet.', row: staffRow }),
  ]);
}
