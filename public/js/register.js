import { api, clearMessage, setMessage } from './common.js';
import { setupAddressPicker } from './address.js';

const form = document.querySelector('#register-form');
const message = document.querySelector('#message');

// Same rules as the server, so people see the problem before sending
function check({ name, email, password, address }) {
  const errors = [];
  if (name.length < 2) errors.push('Name must be at least 2 characters.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Enter a valid email address.');
  if (password.length < 8) errors.push('Password must be at least 8 characters.');
  if (address.length < 5) errors.push('Enter your address (at least 5 characters).');
  return errors;
}

setupAddressPicker({ api, setMessage, clearMessage });

// hide an old error once the person starts fixing the form
form.addEventListener('change', () => { if (message.classList.contains('error')) clearMessage(message); });

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const body = { name: document.querySelector('#name').value.trim(), email: form.email.value.trim(), password: form.password.value,
    address: document.querySelector('#address').value.trim() };
  const errors = check(body);
  if (errors.length) {
    setMessage(message, 'error', errors.join(' '));
    return;
  }
  const button = form.querySelector('button');
  button.disabled = true;
  setMessage(message, 'loading', 'Creating your account...');
  try {
    await api('POST', '/api/auth/register', body);
    location.href = '/resident.html';
  } catch (err) {
    setMessage(message, 'error', err.message);
    button.disabled = false;
  }
});
