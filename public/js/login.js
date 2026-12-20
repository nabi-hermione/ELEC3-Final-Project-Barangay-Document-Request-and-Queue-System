
import { api, homeFor, setMessage } from './common.js';

const form = document.querySelector('#login-form');
const message = document.querySelector('#message');

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const email = form.email.value.trim();
  const password = form.password.value;

  if (!email || !password) {
    setMessage(message, 'error', 'Enter your email and password.');
    return;
  }

  const button = form.querySelector('button');
  button.disabled = true;
  setMessage(message, 'loading', 'Logging in...');

  try {
    const user = await api('POST', '/api/auth/login', { email, password });

    if (user.role === 'resident' && user.verification_status !== 'verified') {
      location.href = '/verification.html';
      return;
    }

    location.href = homeFor(user.role);
  } catch (err) {
    setMessage(message, 'error', err.message);
    button.disabled = false;
  }
});
