// Helpers for the "edit reference number / date" feature on the Accounts
// documents (quotations, invoices, tax invoices, performa invoices, receipt
// vouchers). Pure functions — safe to import from server and client code.

export const MAX_DOCUMENT_NO_LENGTH = 60;

// Calendar date in UAE time as "DD/MM/YYYY" — the format the invoice-type
// documents already store in issueDate.
export function dmyFromDate(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dubai",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")}`;
}

// "DD/MM/YYYY" -> a Date at 12:00 UAE time (08:00 UTC), so the calendar day
// stays the same whichever timezone it is later rendered in. null when the
// text isn't a real calendar date.
export function dateFromDmy(s: string): Date | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day, 8, 0, 0));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d;
}
