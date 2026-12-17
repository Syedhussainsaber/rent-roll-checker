// Dates are plain "YYYY-MM-DD" strings. All maths is done in whole UTC days,
// so time zones and daylight saving can never shift a lease end by a day.

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Days since 1970-01-01 for a valid ISO date, or null if the text is not a real date. */
export function toDay(iso: string): number | null {
  const m = ISO.exec(iso.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  const back = new Date(ms);
  // Rejects dates like 2026-02-30 that Date would quietly roll over.
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return Math.round(ms / 86_400_000);
}

export function fromDay(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}

export const addDays = (iso: string, days: number) => fromDay(toDay(iso)! + days);

export const daysBetween = (fromIso: string, toIso: string) => toDay(toIso)! - toDay(fromIso)!;

export const yearOf = (iso: string) => Number(iso.slice(0, 4));

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-03-05" → "Mar 5, 2027". Done by hand so server and browser always agree. */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}
