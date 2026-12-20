// Shared helpers for every page: API calls, messages, login guard, confirm dialog.

export const DOC_LABELS = {
  clearance: 'Barangay Clearance',
  residency: 'Certificate of Residency',
  indigency: 'Certificate of Indigency',
};

export const STATUS_LABELS = {
  submitted: 'Submitted',
  for_payment: 'For payment',
  ready: 'Ready for release',
  released: 'Released',
};

// Fetch wrapper: supports JSON requests and FormData file uploads.
export async function api(method, url, body) {
  let res;
  const isFormData = body instanceof FormData;

  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: body && !isFormData
        ? { 'Content-Type': 'application/json' }
        : {},
      body: body
        ? (isFormData ? body : JSON.stringify(body))
        : undefined,
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new Error('Cannot reach the server. Check your connection and try again.');
  }

  if (res.status === 204) return null;

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const err = new Error(data.error ?? `Request failed (${res.status}).`);
    err.status = res.status;
    throw err;
  }

  return data;
}

// Escape text before putting it in HTML, so names like <script> stay plain text.
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

export function peso(amount) {
  return amount === 0 ? 'Free' : `₱${Number(amount).toFixed(2)}`;
}

export function shortDate(iso) {
  return new Date(iso).toLocaleString('en-PH', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function badge(status) {
  return `<span class="badge ${esc(status)}">${esc(STATUS_LABELS[status] ?? status)}</span>`;
}

// One message box per section: setMessage(box, 'loading' | 'error' | 'empty' | 'success', text).
export function setMessage(box, kind, text) {
  box.className = `message ${kind}`;
  box.textContent = text ?? '';
  box.setAttribute('role', kind === 'error' ? 'alert' : 'status');
}

export function clearMessage(box) {
  box.className = 'message';
  box.textContent = '';
}

// Load a list into a table body with loading / error / empty states.
export async function loadTable({ url, body, message, emptyText, row }) {
  setMessage(message, 'loading', 'Loading...');
  body.innerHTML = '';

  try {
    const items = await api('GET', url);

    if (!items.length) {
      setMessage(message, 'empty', emptyText);
      return items;
    }

    clearMessage(message);
    body.innerHTML = items.map(row).join('');
    labelCells(body);

    return items;
  } catch (err) {
    setMessage(message, 'error', err.message);
    return [];
  }
}

// Copy each column name onto its cells, so the phone layout can show it.
export function labelCells(body) {
  const headers = [...body.closest('table').querySelectorAll('thead th')]
    .map((th) => th.textContent);

  for (const tr of body.rows) {
    [...tr.cells].forEach((td, i) => {
      td.setAttribute('data-label', headers[i] ?? '');
    });
  }
}

// Page guard: send people to the login page or to their own role's page.
const HOME = {
  resident: '/resident.html',
  secretary: '/secretary.html',
  captain: '/captain.html',
};

export function homeFor(role) {
  return HOME[role] ?? '/';
}

export async function requireUser(role) {
  try {
    const user = await api('GET', '/api/auth/me');

    if (role && user.role !== role) {
      location.href = homeFor(user.role);
      return null;
    }

    // Residents must be verified before accessing the resident dashboard.
    if (
      role === 'resident' &&
      user.role === 'resident' &&
      user.verification_status !== 'verified'
    ) {
      location.href = '/verification.html';
      return null;
    }

    const who = document.querySelector('#who');
    if (who) who.textContent = `${user.name} (${user.role})`;

    const logout = document.querySelector('#logout');

    logout?.addEventListener('click', async () => {
      await api('POST', '/api/auth/logout').catch(() => {});
      location.href = '/login.html';
    });

    return user;
  } catch {
    location.href = '/login.html';
    return null;
  }
}

// Accessible confirm dialog (Esc or Cancel = no). Resolves true / false.
export function confirmDialog(text, okLabel = 'Yes, continue') {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');

    dialog.setAttribute('aria-labelledby', 'confirm-text');

    dialog.innerHTML = `
      <p id="confirm-text">${esc(text)}</p>
      <div class="actions">
        <button type="button" class="secondary" value="no">Cancel</button>
        <button type="button" class="danger" value="yes">${esc(okLabel)}</button>
      </div>`;

    document.body.append(dialog);

    dialog.addEventListener('click', (event) => {
      if (event.target.value) dialog.close(event.target.value);
    });

    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'yes');
      dialog.remove();
    });

    dialog.showModal();
    dialog.querySelector('button.secondary').focus();
  });
}
