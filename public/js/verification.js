import { api, homeFor, esc, setMessage } from './common.js';

const loading = document.querySelector('#loading');
const name = document.querySelector('#applicant-name');
const pendingPanel = document.querySelector('#pending-panel');
const rejectedPanel = document.querySelector('#rejected-panel');
const verifiedPanel = document.querySelector('#verified-panel');
const rejectionNote = document.querySelector('#rejection-note');
const pageMessage = document.querySelector('#page-message');
const logout = document.querySelector('#logout');

logout.addEventListener('click', async () => {
  logout.disabled = true;

  try {
    await api('POST', '/api/auth/logout');
  } finally {
    location.href = '/login.html';
  }
});

async function loadVerification() {
  try {
    const user = await api('GET', '/api/auth/me');

    if (user.role !== 'resident') {
      location.href = homeFor(user.role);
      return;
    }

    name.textContent = user.name || 'Resident';
    loading.hidden = true;

    if (user.verification_status === 'verified') {
      verifiedPanel.hidden = false;
      return;
    }

    if (user.verification_status === 'rejected') {
      rejectedPanel.hidden = false;

      if (user.verification_note) {
        rejectionNote.textContent = `Secretary's note: ${user.verification_note}`;
        rejectionNote.hidden = false;
      }

      return;
    }

    if (user.verification_status === 'pending') {
      pendingPanel.hidden = false;
      return;
    }

    setMessage(
      pageMessage,
      'error',
      'Your account has an unknown verification status. Please contact the barangay office.',
    );
  } catch (err) {
    loading.hidden = true;
    setMessage(pageMessage, 'error', err.message);
  }
}

loadVerification();
