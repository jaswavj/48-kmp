/** Display dates as dd-mm-yyyy. Keeps a time part if present. */
export const displayDate = (value?: string | null) => {
  const raw = String(value || '').trim();
  if (!raw || raw === '-') return '—';
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (!m) return raw;
  const dmy = `${m[3]}-${m[2]}-${m[1]}`;
  const after = raw.slice(m.index + 10).replace(/^[T\s]+/, '').trim();
  const time = after.match(/^(\d{1,2}:\d{2}(?::\d{2})?)/);
  return time ? `${dmy} ${time[1].slice(0, 5)}` : dmy;
};
