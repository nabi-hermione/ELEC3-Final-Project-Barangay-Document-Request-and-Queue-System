import { api, badge, DOC_LABELS, requireUser, setMessage } from './common.js';

const message = document.querySelector('#message');
const id = Number(new URLSearchParams(location.search).get('id'));
const $ = (sel) => document.querySelector(sel);

async function load() {
  if (!id) {
    setMessage(message, 'error', 'No request was chosen. Open the claim stub from "My requests".');
    return;
  }
  setMessage(message, 'loading', 'Loading claim stub...');
  try {
    const r = await api('GET', `/api/requests/${id}`);
    if (r.status !== 'ready' && r.status !== 'released') {
      setMessage(message, 'empty', 'The claim stub appears once your document is ready for release.');
      return;
    }
    message.className = 'message';
    message.textContent = '';
    $('#queue').textContent = r.queueNumber;
    $('#doc').textContent = DOC_LABELS[r.docType] ?? r.docType;
    $('#name').textContent = r.fullName;
    $('#status').innerHTML = badge(r.status);
    $('#reference').textContent = r.payment?.reference ?? (r.fee === 0 ? 'Free document' : 'None');
    const img = $('#qr');
    img.addEventListener('error', () => {
      img.hidden = true;
      setMessage($('#qr-message'), 'error', 'The QR code is not available right now. Show your queue number instead.');
    });
    img.src = `/api/requests/${id}/qr`;
    $('#stub').hidden = false;
  } catch (err) {
    setMessage(message, 'error', err.message);
  }
}

$('#print').addEventListener('click', () => window.print());

if (await requireUser('resident')) await load();
