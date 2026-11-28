// Quiz Event: Manila time. Slots are Manila wall times (UTC+8, no daylight saving), so everything here is plain
// arithmetic on UTC milliseconds and never reads the machine's time zone.

export const MANILA_OFFSET_MS = 8 * 3600_000;

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

/** 'YYYY-MM-DD' of that instant in Manila. */
export function manilaDate(ms: number): string {
  const d = new Date(ms + MANILA_OFFSET_MS);
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** UTC ms of that Manila wall time ('YYYY-MM-DD', 'HH:MM'). */
export function manilaInstant(date: string, time: string): number {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  return Date.UTC(y, mo - 1, d, h, mi) - MANILA_OFFSET_MS;
}

/** A Manila date moved by whole days (negative goes back). */
export function addDays(date: string, days: number): string {
  const [y, mo, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d + days));
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
