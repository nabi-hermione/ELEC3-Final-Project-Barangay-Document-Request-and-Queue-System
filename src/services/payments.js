import crypto from 'node:crypto';

// amount comes from the database (computeFee), never from the browser
export async function createInvoice({ requestId, amount, docType }, fetchFn = fetch) {
  if (!requestId) throw new Error('requestId is required');
  if (!(amount > 0)) throw new Error('Free documents do not need an invoice');

  const body = new URLSearchParams({
    amount: amount.toFixed(2),
    currency: 'PHP',
    reference_number: requestId,
    purpose: `TEST/DEMO payment: ${docType}`,
    redirect_url: `${process.env.APP_URL}/requests/${requestId}`,
    webhook: `${process.env.APP_URL}/api/payments/webhook`,
  });

  const res = await fetchFn(`${process.env.HITPAY_BASE_URL}/v1/payment-requests`, {
    method: 'POST',
    headers: {
      'X-BUSINESS-API-KEY': process.env.HITPAY_API_KEY,
      'X-Requested-With': 'XMLHttpRequest',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });
  if (!res.ok) throw new Error(`HitPay error ${res.status}`);
  const data = await res.json();
  return { invoiceId: data.id, checkoutUrl: data.url, status: data.status };
}

// HitPay signs the webhook: sort the fields, join key+value, HMAC-SHA256 with the salt
export function signFields(fields, salt) {
  const text = Object.keys(fields)
    .filter((k) => k !== 'hmac')
    .sort()
    .map((k) => `${k}${fields[k]}`)
    .join('');
  return crypto.createHmac('sha256', salt).update(text).digest('hex');
}

export function verifyWebhook(fields, salt = process.env.HITPAY_SALT) {
  if (!fields?.hmac) return false;
  return signFields(fields, salt) === fields.hmac;
}

// webhook fields -> what we save on the request
export function parseWebhook(fields) {
  const paid = fields.status === 'completed';
  return {
    requestId: fields.reference_number,
    paymentStatus: paid ? 'paid' : fields.status,
    reference: fields.payment_id,
    nextStatus: paid ? 'ready' : 'for_payment',
  };
}