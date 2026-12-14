// "Ready for release" email through Brevo (free plan: 300 emails a day, no domain needed).
//   POST https://api.brevo.com/v3/smtp/email   header: api-key
// The sender must be an address verified in Brevo (Senders, domains & IPs; a Gmail works).
// Settings in .env (same names as our ELEC4 project):
//   BREVO_API_KEY, MAIL_FROM_EMAIL (the verified sender), MAIL_FROM_NAME (optional), BREVO_API_URL (optional)
// Without BREVO_API_KEY and MAIL_FROM_EMAIL the feature is Inactive: nothing is sent, nothing breaks.
const DEFAULT_URL = 'https://api.brevo.com/v3';
const TIMEOUT_MS = 5000;
const DOC_NAMES = { clearance: 'Barangay Clearance', residency: 'Certificate of Residency', indigency: 'Certificate of Indigency' };

export class EmailServiceError extends Error {}

export function isEmailConfigured() {
  return Boolean(process.env.BREVO_API_KEY && process.env.MAIL_FROM_EMAIL);
}

const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Subject, plain text and HTML for one request. Names are escaped before they go in the HTML.
export function buildReadyEmail({ fullName, docType, queueNumber, claimUrl }) {
  const doc = DOC_NAMES[docType] ?? docType;
  const subject = `Your ${doc} is ready for release (${queueNumber})`;
  const lines = [
    `Hello ${fullName},`,
    `Your ${doc} (queue number ${queueNumber}) is ready. You can claim it at the barangay hall.`,
    'Please bring a valid ID and show your queue number or claim stub.',
  ];
  if (claimUrl) lines.push(`Claim stub: ${claimUrl}`);
  lines.push('Barangay San Isidro e-Documents');
  const html = `<p>Hello ${esc(fullName)},</p>
<p>Your <strong>${esc(doc)}</strong> (queue number <strong>${esc(queueNumber)}</strong>) is ready. You can claim it at the barangay hall.</p>
<p>Please bring a valid ID and show your queue number or claim stub.</p>
${claimUrl ? `<p><a href="${esc(claimUrl)}">Open your claim stub</a></p>` : ''}
<p>Barangay San Isidro e-Documents</p>`;
  return { subject, text: lines.join('\n\n'), html };
}

// to: { email, name }. Throws EmailServiceError with a clear message when it fails.
export async function sendReadyEmail({ to, request, claimUrl }, fetchFn = fetch) {
  if (!isEmailConfigured()) throw new EmailServiceError('Email is not set up (BREVO_API_KEY and MAIL_FROM_EMAIL are missing).');
  if (!to?.email) throw new EmailServiceError('This account has no email address.');

  const { subject, text, html } = buildReadyEmail({ ...request, claimUrl });
  const base = process.env.BREVO_API_URL || DEFAULT_URL;
  let res;
  try {
    res = await fetchFn(`${base}/smtp/email`, {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: process.env.MAIL_FROM_NAME || 'Barangay San Isidro', email: process.env.MAIL_FROM_EMAIL },
        to: [{ email: to.email, name: to.name }],
        subject, textContent: text, htmlContent: html,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new EmailServiceError(`The email service ${err.name === 'TimeoutError' ? 'took too long' : 'could not be reached'}.`);
  }
  if (res.status === 401) throw new EmailServiceError('The email service did not accept the API key.');
  if (res.status === 429) throw new EmailServiceError('The email service is busy (daily limit reached?).');
  if (!res.ok) {
    const detail = await res.json().then((d) => d.message).catch(() => '');
    if (res.status === 400 && /sender/i.test(detail)) {
      throw new EmailServiceError(`The email service does not accept the sender (${detail}). Verify MAIL_FROM_EMAIL in Brevo under Senders.`);
    }
    throw new EmailServiceError(`The email service answered with error ${res.status}${detail ? `: ${detail}` : ''}.`);
  }
  const data = await res.json().catch(() => ({}));
  return { messageId: data.messageId ?? null };
}

// Called after a request becomes "ready". It never throws, because the status change
// must stay saved even when the email fails. Returns { sent, reason }.
export async function notifyReady(db, requestId, send = sendReadyEmail) {
  try {
    if (!isEmailConfigured() && send === sendReadyEmail) return { sent: false, reason: 'not set up' };
    const row = await db.get(`SELECT r.full_name AS "fullName", r.doc_type AS "docType", r.queue_number AS "queueNumber",
        u.email AS email FROM requests r JOIN users u ON u.id = r.user_id WHERE r.id = ?`, Number(requestId));
    if (!row) return { sent: false, reason: 'request not found' };
    const claimUrl = process.env.APP_URL ? `${process.env.APP_URL}/claim.html?id=${Number(requestId)}` : null;
    await send({ to: { email: row.email, name: row.fullName }, request: row, claimUrl });
    return { sent: true };
  } catch (err) {
    console.warn(`Ready email for request ${requestId} not sent: ${err.message}`);
    return { sent: false, reason: err.message };
  }
}
