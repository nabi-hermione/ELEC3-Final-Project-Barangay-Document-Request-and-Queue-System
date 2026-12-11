import {
  api, badge, confirmDialog, DOC_LABELS, esc, loadTable, peso, requireUser, setMessage, shortDate, clearMessage,
} from './common.js';

const $ = (sel) => document.querySelector(sel);
const pageMessage = $('#page-message');

// The next status the secretary can choose, same rules as the server
function nextStep(r) {
  if (r.status === 'submitted' && r.fee > 0) return { status: 'for_payment', label: 'Mark for payment' };
  if (r.status === 'submitted') return { status: 'ready', label: 'Mark ready (free)' };
  if (r.status === 'ready') return { status: 'released', label: 'Release...' };
  return null;
}

function stepButton(r) {
  const step = nextStep(r);
  if (!step) return r.status === 'for_payment' ? '<span class="hint">Waiting for payment</span>' : '';
  return `<button type="button" data-id="${r.id}" data-status="${step.status}" data-queue="${esc(r.queueNumber)}">${step.label}</button>`;
}

const queueRow = (r) => `<tr>
  <td><strong>${esc(r.queueNumber.slice(-3))}</strong></td>
  <td>${esc(r.fullName)}</td>
  <td>${esc(DOC_LABELS[r.docType] ?? r.docType)}</td>
  <td>${badge(r.status)}</td>
  <td>${stepButton(r)}</td>
</tr>`;

const listRow = (r) => `<tr>
  <td>${esc(r.queueNumber)}</td>
  <td>${esc(r.fullName)}<br><span class="hint">${esc(r.address)}</span></td>
  <td>${esc(DOC_LABELS[r.docType] ?? r.docType)}<br><span class="hint">${esc(r.purpose)}</span></td>
  <td>${peso(r.fee)}</td>
  <td>${badge(r.status)}</td>
  <td>${stepButton(r)}</td>
</tr>`;

const logRow = (l) => `<tr>
  <td>${esc(shortDate(l.releasedAt))}</td>
  <td>${esc(l.queueNumber)}</td>
  <td>${esc(DOC_LABELS[l.docType] ?? l.docType)}</td>
  <td>${esc(l.receiver)}</td>
  <td>${esc(l.releasedBy)}</td>
</tr>`;

async function loadQueue() {
  await loadTable({ url: '/api/requests/queue/today', body: $('#queue-rows'), message: $('#queue-message'),
    emptyText: 'No one in the queue today.', row: queueRow });
}

async function loadList() {
  const status = $('#status-filter').value;
  await loadTable({ url: `/api/requests${status ? `?status=${status}` : ''}`, body: $('#list-rows'),
    message: $('#list-message'), emptyText: 'No requests yet.', row: listRow });
}

async function loadReleaseChoices() {
  const select = $('#release-request');
  try {
    const ready = await api('GET', '/api/requests?status=ready');
    select.innerHTML = ready.length
      ? ready.map((r) => `<option value="${r.id}">${esc(r.queueNumber)} · ${esc(r.fullName)} · ${esc(DOC_LABELS[r.docType])}</option>`).join('')
      : '<option value="">No documents ready for release</option>';
  } catch (err) {
    select.innerHTML = '<option value="">Could not load requests</option>';
    setMessage($('#release-message'), 'error', err.message);
  }
}

async function loadLog() {
  await loadTable({ url: '/api/release-log', body: $('#log-rows'), message: $('#log-message'),
    emptyText: 'No documents released yet.', row: logRow });
}

async function loadHolidays() {
  const message = $('#holiday-message');
  const list = $('#holiday-list');
  setMessage(message, 'loading', 'Loading holidays...');
  try {
    const today = new Date().toISOString().slice(0, 10);
    const year = Number(today.slice(0, 4));
    const [a, b] = await Promise.all([
      api('GET', `/api/holidays?year=${year}`),
      api('GET', `/api/holidays?year=${year + 1}`).catch(() => []),
    ]);
    const upcoming = [...a, ...b].filter((h) => h.date >= today).slice(0, 5);
    if (!upcoming.length) return setMessage(message, 'empty', 'No upcoming holidays found.');
    clearMessage(message);
    list.innerHTML = upcoming.map((h) => `<li><strong>${esc(h.date)}</strong> · ${esc(h.name)}</li>`).join('');
  } catch (err) {
    setMessage(message, 'error', err.message);
  }
}

const refreshAll = () => Promise.all([loadQueue(), loadList(), loadReleaseChoices(), loadLog()]);

async function changeStatus(id, status, queueNumber) {
  const ok = await confirmDialog(`Move request ${queueNumber} to "${status.replace('_', ' ')}"?`, 'Yes, update');
  if (!ok) return;
  try {
    await api('PUT', `/api/requests/${id}/status`, { status });
    setMessage(pageMessage, 'success', `Request ${queueNumber} updated.`);
    await refreshAll();
  } catch (err) {
    setMessage(pageMessage, 'error', err.message);
  }
}

// Status buttons in both tables
for (const body of [$('#queue-rows'), $('#list-rows')]) {
  body.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-status]');
    if (!button) return;
    clearMessage(pageMessage);
    if (button.dataset.status === 'released') {
      $('#release-request').value = button.dataset.id;
      $('#receiver').focus();
      $('#release-form').scrollIntoView({ behavior: 'smooth' });
      return;
    }
    changeStatus(button.dataset.id, button.dataset.status, button.dataset.queue);
  });
}

$('#status-filter').addEventListener('change', loadList);

$('#release-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = $('#release-message');
  const id = $('#release-request').value;
  const receiver = $('#receiver').value.trim();
  if (!id) return setMessage(message, 'error', 'Choose a request that is ready for release.');
  if (receiver.length < 2) return setMessage(message, 'error', 'Enter the name of the person who received the document.');
  const label = $('#release-request').selectedOptions[0].textContent;
  const ok = await confirmDialog(`Release ${label} to ${receiver}?`, 'Yes, release');
  if (!ok) return;
  setMessage(message, 'loading', 'Releasing...');
  try {
    await api('PUT', `/api/requests/${id}/status`, { status: 'released', receiver });
    setMessage(message, 'success', `Released to ${receiver}.`);
    $('#receiver').value = '';
    await refreshAll();
  } catch (err) {
    setMessage(message, 'error', err.message);
  }
});

if (await requireUser('secretary')) await Promise.all([refreshAll(), loadHolidays()]);
