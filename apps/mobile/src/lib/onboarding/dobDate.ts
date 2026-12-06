// A birthday is a calendar day, not an instant. These helpers keep it in the
// device's local time so the picker, the label and the saved yyyy-mm-dd agree.
//
// Fixed 2026-12-06: `new Date('1989-03-04')` parses as UTC midnight, which in
// any US time zone is the evening of March 3. The label showed the day before
// the wheel, and `toISOString()` could save the day after.

/** 'yyyy-mm-dd' → local midnight of that day. Null for anything malformed. */
export function parseISODateLocal(iso: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Local calendar day of a Date → 'yyyy-mm-dd'. Never converts to UTC. */
export function toISODateLocal(d: Date): string {
  const y = String(d.getFullYear()).padStart(4, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
}
