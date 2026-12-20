import { api, clearMessage, setMessage } from './common.js';
import { setupAddressPicker } from './address.js';

const form = document.querySelector('#register-form');
const message = document.querySelector('#message');
const idInput = document.querySelector('#id-document');

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
];

// Same basic rules as the server, so people see problems before sending.
function check({ name, email, password, address, idDocument }) {
  const errors = [];

  if (name.length < 2) errors.push('Name must be at least 2 characters.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.push('Enter a valid email address.');
  }
  if (password.length < 8) errors.push('Password must be at least 8 characters.');
  if (address.length < 5) errors.push('Enter your address (at least 5 characters).');

  if (!idDocument) {
    errors.push('Upload a valid ID or proof of residence.');
  } else {
    if (!ALLOWED_TYPES.includes(idDocument.type)) {
      errors.push('ID must be JPG, PNG, WEBP, or PDF.');
    }
    if (idDocument.size > MAX_FILE_SIZE) {
      errors.push('ID file must not exceed 5 MB.');
    }
    if (idDocument.size === 0) {
      errors.push('The selected ID file is empty.');
    }
  }

  return errors;
}

setupAddressPicker({ api, setMessage, clearMessage });

form.addEventListener('change', () => {
  if (message.classList.contains('error')) clearMessage(message);
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const file = idInput.files?.[0];

  const body = {
    name: document.querySelector('#name').value.trim(),
    email: form.email.value.trim(),
    password: form.password.value,
    address: document.querySelector('#address').value.trim(),
    idDocument: file,
  };

  const errors = check(body);

  if (errors.length) {
    setMessage(message, 'error', errors.join(' '));
    return;
  }

  const button = form.querySelector('button');
  button.disabled = true;
  setMessage(message, 'loading', 'Submitting registration and ID...');

  try {
    const formData = new FormData();
    formData.append('name', body.name);
    formData.append('email', body.email);
    formData.append('password', body.password);
    formData.append('address', body.address);
    formData.append('idDocument', body.idDocument);

    await api('POST', '/api/auth/register', formData);

    setMessage(message, 'success', 'Registration submitted. Your account is awaiting barangay verification.');
    form.reset();
  } catch (err) {
    setMessage(message, 'error', err.message);
  } finally {
    button.disabled = false;
  }
});
