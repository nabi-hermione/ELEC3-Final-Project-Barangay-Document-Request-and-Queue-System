import { api, homeFor } from './common.js';

// Already logged in? Go straight to your page.
api('GET', '/api/auth/me').then((user) => { location.href = homeFor(user.role); }).catch(() => {});
