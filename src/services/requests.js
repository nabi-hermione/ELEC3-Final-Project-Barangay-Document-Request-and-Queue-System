export const FEES = {
  clearance: 100,
  residency: 50,
  indigency: 0,
};

export const STATUSES = ['submitted', 'for_payment', 'ready', 'released'];

const NEXT = {
  submitted: ['for_payment', 'ready'],
  for_payment: ['ready'],
  ready: ['released'],
  released: [],
};

const REQUIRED = ['fullName', 'address', 'docType', 'purpose'];

export function validateRequest(input = {}) {
  for (const field of REQUIRED) {
    if (!input[field] || String(input[field]).trim() === '') {
      throw new Error(`${field} is required`);
    }
  }
  if (!(Object.hasOwn(FEES, input.docType))) {
    throw new Error(`Unknown document type: ${input.docType}`);
  }
  if (input.purpose.trim().length < 5) {
    throw new Error('purpose must be at least 5 characters');
  }
  return true;
}

export function computeFee(docType) {
  if (!(Object.hasOwn(FEES, docType))) {
    throw new Error(`Unknown document type: ${docType}`);
  }
  return FEES[docType];
}

export function canTransition(from, to) {
  return (NEXT[from] ?? []).includes(to);
}
