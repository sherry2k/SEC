import Link from "next/link";
import type { DateRange } from "@/lib/period-filter";

// Plain GET form (no client JS) — submitting it reloads the list with
// ?from=...&to=... in the URL, same searchParams-driven approach as the
// Period pills next to it. Submitting drops any ?period= on purpose: the
// range takes over from the pills while it's active.
export default function DateRangeFilter({ basePath, range }: { basePath: string; range: DateRange }) {
  return (
    <form method="get" action={basePath} className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-medium uppercase tracking-wide text-[var(--sec-muted)]">Date</span>
      <label className="flex items-center gap-1.5 text-xs text-[var(--sec-muted)]">
        From
        <input
          type="date"
          name="from"
          defaultValue={range.from}
          className="rounded-md border border-[var(--sec-line)] bg-white px-2 py-1 text-xs text-[var(--sec-ink)] outline-none focus:border-[var(--sec-blue)]"
        />
      </label>
      <label className="flex items-center gap-1.5 text-xs text-[var(--sec-muted)]">
        To
        <input
          type="date"
          name="to"
          defaultValue={range.to}
          className="rounded-md border border-[var(--sec-line)] bg-white px-2 py-1 text-xs text-[var(--sec-ink)] outline-none focus:border-[var(--sec-blue)]"
        />
      </label>
      <button
        type="submit"
        className="rounded-md bg-[var(--sec-blue)] px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-[var(--sec-blue-deep)]"
      >
        Apply
      </button>
      {range.active && (
        <Link href={basePath} className="text-xs font-medium text-[var(--sec-blue)] hover:underline">
          Clear
        </Link>
      )}
    </form>
  );
}
