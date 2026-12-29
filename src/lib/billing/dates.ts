/**
 * Bill dates. A bill date is a calendar day with no time, written "YYYY-MM-DD" (e.g. "2026-12-24").
 *
 * - "Today" is always today in India (IST, UTC+5:30), whatever timezone the server runs in.
 *   AWS servers run in UTC, so at 1 a.m. in Bharuch it would otherwise still be "yesterday".
 * - Postgres DATE columns come back from Prisma as a Date at midnight UTC; toDbDate/fromDbDate
 *   convert without any timezone shifting.
 * - Indian financial year: 1 April to 31 March, written "2026-27".
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000; // India has no daylight saving, so this is fixed

/** True for a real calendar day like "2026-02-28"; false for "2026-02-30" or "24/12/2026". */
export function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Today's date in India, e.g. "2026-12-24". */
export function todayInIndia(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** "2026-12-24" → Date for a Prisma @db.Date column. */
export function toDbDate(isoDate: string): Date {
  if (!isValidIsoDate(isoDate)) throw new RangeError(`Not a valid date: "${isoDate}"`);
  return new Date(`${isoDate}T00:00:00.000Z`);
}

/** Date from a Prisma @db.Date column → "2026-12-24". */
export function fromDbDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** "2026-12-24" → "2026-27";  "2027-03-31" → "2026-27";  "2027-04-01" → "2027-28". */
export function financialYearOf(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) throw new RangeError(`Not a valid date: "${isoDate}"`);
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const startYear = month >= 4 ? year : year - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-21" → "21 Dec 2026" (the way dates are printed on the bill). */
export function formatDisplayDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) throw new RangeError(`Not a valid date: "${isoDate}"`);
  const [year, month, day] = isoDate.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}
