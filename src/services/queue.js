// sync helper: 2026-12-10 + 7 -> "2026-12-10-007"
export function formatQueueNumber(dateStr, n) {
  return `${dateStr}-${String(n).padStart(3, '0')}`;
}

export function toDateStr(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) throw new Error('Invalid date');
  return d.toISOString().slice(0, 10);
}

// existing = list of queue numbers already given out
export function nextQueueNumber(date, existing = []) {
  const day = toDateStr(date);
  const today = existing.filter((q) => q.startsWith(day));
  const last = today
    .map((q) => Number(q.split('-').pop()))
    .reduce((max, n) => Math.max(max, n), 0);
  return formatQueueNumber(day, last + 1);
}