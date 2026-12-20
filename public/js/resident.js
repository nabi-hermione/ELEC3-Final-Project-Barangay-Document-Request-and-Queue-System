import {
  api, badge, clearMessage, confirmDialog, DOC_LABELS, esc, loadTable, peso, requireUser, setMessage,
} from './common.js';
import { setupAddressPicker } from './address.js';

const form = document.querySelector('#request-form');
const formMessage = document.querySelector('#form-message');
const listMessage = document.querySelector('#list-message');
const pageMessage = document.querySelector('#page-message');
const rows = document.querySelector('#request-rows');
const field = (id) => document.querySelector(`#${id}`);
let requests = [];
let userName = '';
let userAddress = '';
let picker = { reset() {} };

function actionsFor(r) {
  const buttons = [];

  if (r.status === 'submitted') {
    buttons.push(`<button type="button" class="secondary" data-action="edit" data-id="${r.id}">Edit</button>`);
    buttons.push(`<button type="button" class="danger" data-action="cancel" data-id="${r.id}">Cancel</button>`);
  }

  if (r.status === 'for_payment') {
    buttons.push(`<button type="button" data-action="pay" data-id="${r.id}">Pay ${peso(r.fee)} (test)</button>`);
  }

  if (r.status === 'ready' || r.status === 'released') {
    buttons.push(`<a class="button secondary" href="/claim.html?id=${r.id}">Claim stub</a>`);
  }

  if (r.status === 'released') {
    buttons.push(`<a class="button secondary" href="/api/requests/${r.id}/certificate" target="_blank" rel="noopener">View Soft Copy</a>`);
  }

  return buttons.join(' ') || '<span class="hint">Waiting for the secretary</span>';
}

function row(r) {
  return `<tr>
    <td>${esc(r.queueNumber)}</td>
    <td>${esc(DOC_LABELS[r.docType] ?? r.docType)}<br><span class="hint">${esc(r.purpose)}</span></td>
    <td>${peso(r.fee)}</td>
    <td>${badge(r.status)}</td>
    <td><div class="actions">${actionsFor(r)}</div></td>
  </tr>`;
}

function showQueue() {
  const today = new Date().toISOString().slice(0, 10);
  const mine = requests.filter((r) => r.queueNumber.startsWith(today) && r.status !== 'released');
  const box = field('queue-message');

  if (!mine.length) {
    setMessage(box, 'empty', 'No queue number today. Submit a request to get one.');
    field('queue-number').textContent = '';
    field('queue-detail').textContent = '';
    return;
  }

  clearMessage(box);
  const latest = mine[0];
  field('queue-number').textContent = latest.queueNumber.slice(-3);
  field('queue-detail').textContent = `${DOC_LABELS[latest.docType]} · ${latest.queueNumber}`;
}

async function refresh() {
  requests = await loadTable({
    url: '/api/requests',
    body: rows,
    message: listMessage,
    emptyText: 'No requests yet.',
    row,
  });

  showQueue();
}

function resetForm() {
  form.reset();
  picker.reset();
  document.querySelector('.change-address').open = false;
  field('fullName').value = userName;
  field('address').value = userAddress;
  field('edit-id').value = '';
  field('submit-button').textContent = 'Submit request';
  field('cancel-edit').hidden = true;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const body = {
    docType: field('docType').value,
    fullName: field('fullName').value.trim(),
    address: field('address').value.trim(),
    purpose: field('purpose').value.trim(),
  };

  const missing = ['fullName', 'address', 'purpose'].filter((k) => !body[k]);

  if (missing.length) {
    setMessage(formMessage, 'error', `Please fill in: ${missing.join(', ')}.`);
    return;
  }

  if (body.purpose.length < 5) {
    setMessage(formMessage, 'error', 'Purpose must be at least 5 characters.');
    return;
  }

  const editId = field('edit-id').value;
  setMessage(formMessage, 'loading', 'Saving...');

  try {
    const saved = editId
      ? await api('PUT', `/api/requests/${editId}`, body)
      : await api('POST', '/api/requests', body);

    setMessage(formMessage, 'success', editId
      ? 'Request updated.'
      : `Request submitted. Your queue number is ${saved.queueNumber}.`);

    resetForm();
    await refresh();
  } catch (err) {
    setMessage(formMessage, 'error', err.message);
  }
});

field('cancel-edit').addEventListener('click', () => {
  resetForm();
  clearMessage(formMessage);
});

rows.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;

  const r = requests.find((item) => item.id === Number(button.dataset.id));
  if (!r) return;

  clearMessage(pageMessage);

  if (button.dataset.action === 'edit') {
    picker.reset();
    field('edit-id').value = r.id;
    field('docType').value = r.docType;
    field('fullName').value = r.fullName;
    field('address').value = r.address;
    field('purpose').value = r.purpose;
    field('submit-button').textContent = 'Save changes';
    field('cancel-edit').hidden = false;
    field('docType').focus();
  }

  if (button.dataset.action === 'cancel') {
    const ok = await confirmDialog(
      `Cancel request ${r.queueNumber}? This cannot be undone.`,
      'Yes, cancel it',
    );

    if (!ok) return;

    try {
      await api('DELETE', `/api/requests/${r.id}`);
      setMessage(pageMessage, 'success', `Request ${r.queueNumber} was cancelled.`);
      await refresh();
    } catch (err) {
      setMessage(pageMessage, 'error', err.message);
    }
  }

  if (button.dataset.action === 'pay') {
    const ok = await confirmDialog(
      `Go to the HitPay TEST checkout for ${peso(r.fee)}? This is a demo payment. No real money is charged.`,
      'Go to test checkout',
    );

    if (!ok) return;

    button.disabled = true;
    setMessage(pageMessage, 'loading', 'Opening the test checkout...');

    try {
      const { checkoutUrl } = await api('POST', `/api/requests/${r.id}/pay`);
      location.href = checkoutUrl;
    } catch (err) {
      setMessage(pageMessage, 'error', err.message);
      button.disabled = false;
    }
  }
});

const user = await requireUser('resident');

if (user) {
  picker = setupAddressPicker({ api, setMessage, clearMessage });
  userName = user.name;
  userAddress = user.address ?? '';

  field('fullName').value = userName;
  field('address').value = userAddress;

  // Coming back from HitPay: /resident.html?paid=12
  const paid = new URLSearchParams(location.search).get('paid');

  if (paid) {
    setMessage(
      pageMessage,
      'success',
      'Back from the test checkout. Your status updates as soon as HitPay confirms the payment.',
    );
  }

  await refresh();
}
