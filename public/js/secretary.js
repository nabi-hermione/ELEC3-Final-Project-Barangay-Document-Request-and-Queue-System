import {
  api, badge, confirmDialog, DOC_LABELS, esc, loadTable, peso, requireUser, setMessage, shortDate, clearMessage,
} from './common.js';

const $ = (sel) => document.querySelector(sel);
const pageMessage = $('#page-message');

const PAGE_SIZE = 10;

const paginationState = {
  list: { items: [], page: 1 },
  log: { items: [], page: 1 },
};

const calendarState = {
  month: getManilaToday().slice(0, 7) + '-01',
  selectedDate: getManilaToday(),
  releases: [],
  holidays: [],
  holidayYear: null,
};

const holidayCache = new Map();

function getManilaToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function dateKeyInManila(value) {
  if (!value) return null;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function formatCalendarDate(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number);

  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(Date.UTC(year, month - 1, day, 12)));
}

function formatCalendarMonth(dateKey) {
  const [year, month] = dateKey.split('-').map(Number);

  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(year, month - 1, 1, 12)));
}

function monthDate(year, month, day = 1) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

// The next status the secretary can choose, same rules as the server
function nextStep(r) {
  if (r.status === 'submitted' && r.fee > 0) {
    return { status: 'for_payment', label: 'Mark for payment' };
  }

  if (r.status === 'submitted') {
    return { status: 'ready', label: 'Mark ready (free)' };
  }

  if (r.status === 'ready') {
    return { status: 'released', label: 'Release...' };
  }

  return null;
}

function stepButton(r) {
  const step = nextStep(r);

  if (!step) {
    return r.status === 'for_payment'
      ? '<span class="hint">Waiting for payment</span>'
      : '';
  }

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

// Add labels to table cells for responsive mobile layouts
function addMobileLabels(body) {
  const headers = [...body.closest('table').querySelectorAll('thead th')]
    .map((th) => th.textContent.trim());

  [...body.rows].forEach((row) => {
    [...row.cells].forEach((cell, index) => {
      cell.setAttribute('data-label', headers[index] ?? '');
    });
  });
}

// Render pagination controls and the current page of records
function renderPaginatedTable(key, bodySelector, paginationSelector, rowRenderer, emptyText) {
  const state = paginationState[key];
  const body = $(bodySelector);
  const pagination = $(paginationSelector);

  const total = state.items.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  state.page = Math.min(Math.max(1, state.page), totalPages);

  const startIndex = (state.page - 1) * PAGE_SIZE;
  const visibleItems = state.items.slice(startIndex, startIndex + PAGE_SIZE);

  body.innerHTML = visibleItems.length
    ? visibleItems.map(rowRenderer).join('')
    : `<tr><td colspan="${body.closest('table').querySelectorAll('thead th').length}">${esc(emptyText)}</td></tr>`;

  addMobileLabels(body);

  if (!total) {
    pagination.innerHTML = '';
    return;
  }

  const firstRecord = startIndex + 1;
  const lastRecord = Math.min(startIndex + PAGE_SIZE, total);

  pagination.innerHTML = `
    <div class="pagination-info">
      Showing ${firstRecord}–${lastRecord} of ${total} records
    </div>
    <div class="pagination-controls">
      <button type="button" data-page="${state.page - 1}" ${state.page === 1 ? 'disabled' : ''}>
        Previous
      </button>
      <span class="pagination-current">Page ${state.page} of ${totalPages}</span>
      <button type="button" data-page="${state.page + 1}" ${state.page === totalPages ? 'disabled' : ''}>
        Next
      </button>
    </div>
  `;
}

// Resident verification
async function loadPendingApplications() {
  const body = $('#verification-rows');
  const message = $('#verification-message');

  setMessage(message, 'loading', 'Loading pending applications...');

  try {
    const applicants = await api('GET', '/api/verification/pending');

    body.innerHTML = applicants.length
      ? applicants.map((applicant) => `
        <tr>
          <td>
            <strong>${esc(applicant.name)}</strong><br>
            <span class="hint">Resident ID: ${applicant.id}</span>
          </td>
          <td>${esc(applicant.email)}</td>
          <td>${esc(applicant.address || 'No address provided')}</td>
          <td>${esc(shortDate(applicant.createdAt))}</td>
          <td>
            <a
              href="/api/verification/${encodeURIComponent(applicant.id)}/id-document"
              target="_blank"
              rel="noopener noreferrer">
              View uploaded ID
            </a><br>
            <span class="hint">${esc(applicant.idDocumentName || 'Uploaded document')}</span>
          </td>
          <td>
            <div class="actions">
              <button
                type="button"
                data-verification-id="${applicant.id}"
                data-verification-status="verified">
                Approve
              </button>
              <button
                type="button"
                class="secondary"
                data-verification-id="${applicant.id}"
                data-verification-status="rejected">
                Reject
              </button>
            </div>
          </td>
        </tr>
      `).join('')
      : '<tr><td colspan="6">No pending resident applications.</td></tr>';

    addMobileLabels(body);
    clearMessage(message);
  } catch (err) {
    body.innerHTML = '';
    setMessage(message, 'error', err.message);
  }
}

async function reviewApplication(id, status) {
  const action = status === 'verified' ? 'approve' : 'reject';

  const note = window.prompt(
    status === 'verified'
      ? 'Optional verification note:'
      : 'Reason for rejection (optional):',
    '',
  );

  if (note === null) return;

  if (note.length > 500) {
    setMessage(
      $('#verification-message'),
      'error',
      'The verification note must be 500 characters or fewer.',
    );
    return;
  }

  const ok = await confirmDialog(
    `Are you sure you want to ${action} this resident application?`,
    `Yes, ${action}`,
  );

  if (!ok) return;

  const message = $('#verification-message');

  setMessage(message, 'loading', 'Saving verification decision...');

  try {
    const result = await api('PUT', `/api/verification/${id}`, {
      status,
      note,
    });

    setMessage(message, 'success', result.message || `Resident application ${action}d successfully.`);

    await loadPendingApplications();
  } catch (err) {
    setMessage(message, 'error', err.message);
  }
}

async function loadQueue() {
  await loadTable({
    url: '/api/requests/queue/today',
    body: $('#queue-rows'),
    message: $('#queue-message'),
    emptyText: 'No one in the queue today.',
    row: queueRow,
  });
}

async function loadList() {
  const status = $('#status-filter').value;
  const message = $('#list-message');
  const state = paginationState.list;

  setMessage(message, 'loading', 'Loading requests...');

  try {
    const items = await api(
      'GET',
      `/api/requests${status ? `?status=${encodeURIComponent(status)}` : ''}`,
    );

    state.items = items;
    state.page = 1;

    clearMessage(message);

    renderPaginatedTable(
      'list',
      '#list-rows',
      '#list-pagination',
      listRow,
      'No requests yet.',
    );
  } catch (err) {
    state.items = [];
    $('#list-rows').innerHTML = '';
    $('#list-pagination').innerHTML = '';
    setMessage(message, 'error', err.message);
  }
}

async function loadReleaseChoices() {
  const select = $('#release-request');

  try {
    const ready = await api('GET', '/api/requests?status=ready');

    select.innerHTML = ready.length
      ? ready.map((r) => `
        <option value="${r.id}">
          ${esc(r.queueNumber)} · ${esc(r.fullName)} · ${esc(DOC_LABELS[r.docType] ?? r.docType)}
        </option>
      `).join('')
      : '<option value="">No documents ready for release</option>';
  } catch (err) {
    select.innerHTML = '<option value="">Could not load requests</option>';
    setMessage($('#release-message'), 'error', err.message);
  }
}

// Load release log and use the same records in the calendar
async function loadLog() {
  const message = $('#log-message');
  const state = paginationState.log;

  setMessage(message, 'loading', 'Loading release log...');

  try {
    const items = await api('GET', '/api/release-log');

    state.items = items;
    state.page = 1;
    calendarState.releases = items;

    clearMessage(message);

    renderPaginatedTable(
      'log',
      '#log-rows',
      '#log-pagination',
      logRow,
      'No documents released yet.',
    );

    await renderCalendar();
  } catch (err) {
    state.items = [];
    calendarState.releases = [];
    $('#log-rows').innerHTML = '';
    $('#log-pagination').innerHTML = '';

    setMessage(message, 'error', err.message);

    await renderCalendar();
  }
}

// Fetch holidays for the currently displayed calendar year
async function loadCalendarHolidays(year) {
  if (holidayCache.has(year)) {
    calendarState.holidays = holidayCache.get(year);
    calendarState.holidayYear = year;
    return;
  }

  const holidays = await api('GET', `/api/holidays?year=${year}`);

  holidayCache.set(year, holidays);
  calendarState.holidays = holidays;
  calendarState.holidayYear = year;
}

function getCalendarEvents(dateKey) {
  const releases = calendarState.releases.filter(
    (item) => dateKeyInManila(item.releasedAt) === dateKey,
  );

  const holidays = calendarState.holidays.filter(
    (item) => item.date === dateKey,
  );

  return { releases, holidays };
}

function renderCalendarDetails() {
  const date = calendarState.selectedDate;
  const heading = $('#calendar-selected-date');
  const container = $('#calendar-events');

  heading.textContent = formatCalendarDate(date);

  const { releases, holidays } = getCalendarEvents(date);

  const holidayHTML = holidays.map((holiday) => `
    <div class="calendar-event holiday-event">
      <strong>Public Holiday</strong>
      <span>${esc(holiday.name)}</span>
    </div>
  `).join('');

  const releaseHTML = releases.map((release) => `
    <div class="calendar-event release-event">
      <strong>${esc(release.queueNumber)} · ${esc(DOC_LABELS[release.docType] ?? release.docType)}</strong>
      <span>Resident: ${esc(release.fullName ?? 'Not available')}</span>
      <span>Received by: ${esc(release.receiver)}</span>
      <span>Released by: ${esc(release.releasedBy)}</span>
    </div>
  `).join('');

  if (!holidayHTML && !releaseHTML) {
    container.innerHTML = '<p class="hint">No releases or holidays on this date.</p>';
    return;
  }

  container.innerHTML = holidayHTML + releaseHTML;
}

async function renderCalendar() {
  const grid = $('#calendar-grid');
  const monthLabel = $('#calendar-month');
  const message = $('#calendar-message');

  if (!grid || !monthLabel) return;

  const [year, month] = calendarState.month.split('-').map(Number);

  monthLabel.textContent = formatCalendarMonth(calendarState.month);

  try {
    await loadCalendarHolidays(year);
    clearMessage(message);
  } catch (err) {
    setMessage(message, 'error', `Could not load holidays: ${err.message}`);
    calendarState.holidays = [];
  }

  const firstDay = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const previousMonthDays = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();

  const today = getManilaToday();

  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const weekdayHTML = weekdays.map((day) => `
    <div class="calendar-weekday">${day}</div>
  `).join('');

  let daysHTML = '';

  for (let index = 0; index < 42; index++) {
    let dateKey;
    let dayNumber;
    let outsideMonth = false;

    if (index < firstDay) {
      dayNumber = previousMonthDays - firstDay + index + 1;
      dateKey = monthDate(year, month - 2, dayNumber);
      outsideMonth = true;
    } else if (index >= firstDay + daysInMonth) {
      dayNumber = index - firstDay - daysInMonth + 1;
      dateKey = monthDate(year, month, dayNumber);
      outsideMonth = true;
    } else {
      dayNumber = index - firstDay + 1;
      dateKey = monthDate(year, month - 1, dayNumber);
    }

    const { releases, holidays } = getCalendarEvents(dateKey);

    const classes = [
      'calendar-day',
      outsideMonth ? 'other-month' : '',
      dateKey === today ? 'is-today' : '',
      dateKey === calendarState.selectedDate ? 'is-selected' : '',
      releases.length ? 'has-releases' : '',
      holidays.length ? 'has-holidays' : '',
    ].filter(Boolean).join(' ');

    const indicators = `
      ${releases.length ? `<span class="calendar-indicator release-indicator" title="${releases.length} released document(s)"></span>` : ''}
      ${holidays.length ? `<span class="calendar-indicator holiday-indicator" title="${holidays.length} holiday(s)"></span>` : ''}
    `;

    daysHTML += `
      <button
        type="button"
        class="${classes}"
        data-date="${dateKey}"
        aria-label="${esc(formatCalendarDate(dateKey))}"
        aria-pressed="${dateKey === calendarState.selectedDate}">
        <span class="calendar-day-number">${dayNumber}</span>
        <span class="calendar-indicators">${indicators}</span>
      </button>
    `;
  }

  grid.innerHTML = weekdayHTML + daysHTML;
  renderCalendarDetails();
}

// Calendar month navigation
$('#calendar-prev').addEventListener('click', () => {
  const [year, month] = calendarState.month.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 2, 1));

  calendarState.month = monthDate(date.getUTCFullYear(), date.getUTCMonth());
  calendarState.selectedDate = calendarState.month;

  renderCalendar();
});

$('#calendar-next').addEventListener('click', () => {
  const [year, month] = calendarState.month.split('-').map(Number);
  const date = new Date(Date.UTC(year, month, 1));

  calendarState.month = monthDate(date.getUTCFullYear(), date.getUTCMonth());
  calendarState.selectedDate = calendarState.month;

  renderCalendar();
});

// Select a date in the calendar
$('#calendar-grid').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-date]');
  if (!button) return;

  calendarState.selectedDate = button.dataset.date;

  renderCalendar();
});

const refreshAll = () => Promise.all([
  loadPendingApplications(),
  loadQueue(),
  loadList(),
  loadReleaseChoices(),
  loadLog(),
]);

async function changeStatus(id, status, queueNumber) {
  const ok = await confirmDialog(
    `Move request ${queueNumber} to "${status.replace('_', ' ')}"?`,
    'Yes, update',
  );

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

    changeStatus(
      button.dataset.id,
      button.dataset.status,
      button.dataset.queue,
    );
  });
}

// Resident verification button events
$('#verification-rows').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-verification-id]');
  if (!button) return;

  reviewApplication(
    button.dataset.verificationId,
    button.dataset.verificationStatus,
  );
});

$('#refresh-verification').addEventListener('click', loadPendingApplications);

// Pagination button events
$('#list-pagination').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-page]');
  if (!button || button.disabled) return;

  paginationState.list.page = Number(button.dataset.page);

  renderPaginatedTable(
    'list',
    '#list-rows',
    '#list-pagination',
    listRow,
    'No requests yet.',
  );
});

$('#log-pagination').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-page]');
  if (!button || button.disabled) return;

  paginationState.log.page = Number(button.dataset.page);

  renderPaginatedTable(
    'log',
    '#log-rows',
    '#log-pagination',
    logRow,
    'No documents released yet.',
  );
});

$('#status-filter').addEventListener('change', loadList);

$('#release-form').addEventListener('submit', async (event) => {
  event.preventDefault();

  const message = $('#release-message');
  const id = $('#release-request').value;
  const receiver = $('#receiver').value.trim();

  if (!id) {
    return setMessage(message, 'error', 'Choose a request that is ready for release.');
  }

  if (receiver.length < 2) {
    return setMessage(message, 'error', 'Enter the name of the person who received the document.');
  }

  const label = $('#release-request').selectedOptions[0].textContent;

  const ok = await confirmDialog(
    `Release ${label} to ${receiver}?`,
    'Yes, release',
  );

  if (!ok) return;

  setMessage(message, 'loading', 'Releasing...');

  try {
    await api('PUT', `/api/requests/${id}/status`, {
      status: 'released',
      receiver,
    });

    setMessage(message, 'success', `Released to ${receiver}.`);

    $('#receiver').value = '';

    await refreshAll();
  } catch (err) {
    setMessage(message, 'error', err.message);
  }
});

if (await requireUser('secretary')) {
  await refreshAll();
}
