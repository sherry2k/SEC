// Shared "All time / This month / Previous month" filter for the Accounts
// document list pages (Quotations, Tax Invoices, Invoices, Performa
// Invoices, Receipt Vouchers). Same searchParams-driven pill-link pattern
// already used by Salary Slips' `month` filter and Account Projects'
// `sort` filter — filters against each table's `createdAt` timestamp,
// which is the one date field reliably present and parseable on every one
// of these tables (the free-text `issueDate` string isn't).
export const PERIOD_OPTIONS = [
  { key: "all", label: "All time" },
  { key: "this-month", label: "This month" },
  { key: "prev-month", label: "Previous month" },
] as const;

export type PeriodKey = (typeof PERIOD_OPTIONS)[number]["key"];

export function resolvePeriodKey(period: string | undefined): PeriodKey {
  return PERIOD_OPTIONS.some((o) => o.key === period) ? (period as PeriodKey) : "all";
}

export function isInPeriod(date: Date, period: PeriodKey): boolean {
  if (period === "all") return true;
  const now = new Date();
  const monthsBack = period === "this-month" ? 0 : 1;
  const target = new Date(now.getFullYear(), now.getMonth() - monthsBack, 1);
  return date.getFullYear() === target.getFullYear() && date.getMonth() === target.getMonth();
}

// --- From / To date range -------------------------------------------------
// A second, independent way to filter the same list pages: an exact date
// range ("YYYY-MM-DD" strings, straight from <input type="date">). It
// filters on the date each page actually DISPLAYS in its Date column —
// the issue date (a "DD/MM/YYYY" text field) for Tax Invoices, Invoices,
// Performa Invoices and Receipt Vouchers, and the creation date for
// Quotations (which shows createdAt) — so what's on screen always matches
// the range picked. When a range is active the Period pills are ignored.
export type DateRange = { from: string; to: string; active: boolean };

function validIsoDate(v: string | undefined): string {
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(v).getTime()) ? v : "";
}

export function resolveDateRange(from: string | undefined, to: string | undefined): DateRange {
  let f = validIsoDate(from);
  let t = validIsoDate(to);
  // Picked in the wrong order — swap rather than silently show nothing.
  if (f && t && f > t) [f, t] = [t, f];
  return { from: f, to: t, active: Boolean(f || t) };
}

// A stored "DD/MM/YYYY" issue date → "YYYY-MM-DD" (null if it isn't in that form).
export function issueDateToIso(s: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
  if (!m) return null;
  return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

// A timestamp → its calendar date in UAE time (the server runs in UTC, so
// local date parts would shift an evening entry onto the wrong day).
export function dateToUaeIso(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(d);
}

// iso is null when the row's date couldn't be read — such a row can't be
// placed inside a range, so it drops out whenever a range is active.
export function isInDateRange(iso: string | null, range: DateRange): boolean {
  if (!range.active) return true;
  if (!iso) return false;
  if (range.from && iso < range.from) return false;
  if (range.to && iso > range.to) return false;
  return true;
}
