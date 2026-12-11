// goQR (https://goqr.me/api/): free, no API key. We call it from the backend
// and serve the PNG from our own route, so the browser only talks to our server.
const GOQR_URL = 'https://api.qrserver.com/v1/create-qr-code/';
const TIMEOUT_MS = 5000;
const cache = new Map();   // the same claim stub always gives the same QR, so keep it

export class QrServiceError extends Error {}

export async function fetchQrPng(text, fetchFn = fetch) {
  if (!text) throw new Error('QR text is required');
  if (cache.has(text)) return cache.get(text);

  const url = `${GOQR_URL}?size=240x240&format=png&margin=8&data=${encodeURIComponent(text)}`;
  let res;
  try {
    res = await fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    const reason = err.name === 'TimeoutError' ? 'took too long' : 'could not be reached';
    throw new QrServiceError(`The QR service ${reason}. Show your queue number instead.`);
  }
  if (res.status === 429) throw new QrServiceError('The QR service is busy. Please try again in a minute.');
  if (!res.ok) throw new QrServiceError(`The QR service answered with error ${res.status}.`);

  const png = Buffer.from(await res.arrayBuffer());
  cache.set(text, png);
  return png;
}

export function clearQrCache() {
  cache.clear();
}

// What the QR code says: enough for the secretary to find the request
export function claimStubText(request) {
  return `BRGY-CLAIM|${request.id}|${request.queue_number}|${request.doc_type}`;
}
