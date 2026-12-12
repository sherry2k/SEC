import Link from "next/link";
import { desc } from "drizzle-orm";
import { Plus, ArrowLeft, Pencil } from "lucide-react";
import { db } from "@/db";
import { quotations, quotationItems } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { calcGrandTotals } from "@/lib/quotation-calc";
import DeleteQuotationButton from "@/components/DeleteQuotationButton";
import { PERIOD_OPTIONS, resolvePeriodKey, isInPeriod, resolveDateRange, isInDateRange, issueDateToIso, dateToUaeIso } from "@/lib/period-filter";
import DateRangeFilter from "@/components/DateRangeFilter";

export default async function QuotationsListPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  await requirePermission("accounts.view");

  const { period, from, to } = await searchParams;
  const periodKey = resolvePeriodKey(period);
  const range = resolveDateRange(from, to);

  const allRows = await db.select().from(quotations).orderBy(desc(quotations.createdAt));
  const rows = allRows.filter((q) => (range.active ? isInDateRange(dateToUaeIso(q.createdAt), range) : isInPeriod(q.createdAt, periodKey)));
  const allItems = await db.select().from(quotationItems);

  const itemsByQuotation = new Map<string, typeof allItems>();
  for (const item of allItems) {
    const list = itemsByQuotation.get(item.quotationId) ?? [];
    list.push(item);
    itemsByQuotation.set(item.quotationId, list);
  }

  return (
    <div>
      <Link href="/accounts" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-[var(--sec-blue)] hover:underline">
        <ArrowLeft size={14} />
        Back to Accounts
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sec-ink)]">Quotations</h1>
          <p className="mt-1 text-sm text-[var(--sec-muted)]">
            {rows.length} {rows.length === 1 ? "quotation" : "quotations"}
          </p>
        </div>
        <Link
          href="/accounts/quotations/new"
          className="flex items-center gap-2 rounded-md bg-[var(--sec-blue)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--sec-blue-deep)]"
        >
          <Plus size={16} />
          New quotation
        </Link>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-[var(--sec-muted)]">Period</span>
        {PERIOD_OPTIONS.map((o) => (
          <Link
            key={o.key}
            href={o.key === "all" ? "/accounts/quotations" : `/accounts/quotations?period=${o.key}`}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              !range.active && periodKey === o.key
                ? "border-[var(--sec-blue)] bg-blue-50 text-[var(--sec-blue)]"
                : "border-[var(--sec-line)] text-[var(--sec-muted)] hover:border-[var(--sec-blue)] hover:text-[var(--sec-blue)]"
            }`}
          >
            {o.label}
          </Link>
        ))}
      </div>

      <div className="mt-3">
        <DateRangeFilter basePath="/accounts/quotations" range={range} />
      </div>

      {rows.length === 0 ? (
        <div className="mt-8 rounded-lg border border-dashed border-[var(--sec-line)] bg-white py-16 text-center">
          <p className="text-sm text-[var(--sec-muted)]">{periodKey === "all" && !range.active ? "No quotations yet." : `No quotations for this ${range.active ? "date range" : "period"}.`}</p>
          <Link href="/accounts/quotations/new" className="mt-3 inline-block text-sm font-medium text-[var(--sec-blue)] hover:underline">
            Create the first one
          </Link>
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-lg border border-[var(--sec-line)] bg-white">
          <table className="w-full min-w-[840px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--sec-line)] text-xs uppercase tracking-wide text-[var(--sec-muted)]">
                <th className="px-4 py-3 font-medium">Quotation No.</th>
                <th className="px-4 py-3 font-medium">Client</th>
                <th className="px-4 py-3 font-medium">Project</th>
                <th className="px-4 py-3 font-medium">Grand Total</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((q) => {
                const items = (itemsByQuotation.get(q.id) ?? []).filter((i) => !i.section);
                const vat = Number(q.vatRatePercent) / 100;
                let grandTotal: number;
                if (q.category) {
                  const scopeFee = q.scopeFeeExclVat ? Number(q.scopeFeeExclVat) : 0;
                  const mandatoryTotal = (itemsByQuotation.get(q.id) ?? [])
                    .filter((i) => i.section === "mandatory")
                    .reduce((sum, i) => sum + Number(i.feeExclVat), 0);
                  grandTotal = (scopeFee + mandatoryTotal) * (1 + vat);
                } else {
                  const totals = calcGrandTotals(
                    items.map((i) => ({
                      description: i.description,
                      classification: i.classification ?? "",
                      feeExclVat: Number(i.feeExclVat),
                    })),
                    Number(q.vatRatePercent)
                  );
                  grandTotal = totals.grandTotal;
                }
                return (
                  <tr key={q.id} className="border-b border-[var(--sec-line)] last:border-0 hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <Link href={`/accounts/quotations/${q.id}`} className="font-mono text-xs text-[var(--sec-blue)] hover:underline">
                        {q.quotationNo}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-medium text-[var(--sec-ink)]">{q.clientName}</td>
                    <td className="px-4 py-3 text-[var(--sec-muted)]">{q.projectDescription || "—"}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-[var(--sec-ink)]">
                      AED {grandTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3 text-[var(--sec-muted)] capitalize">{q.status}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-[var(--sec-muted)]">
                      {q.createdAt.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/accounts/quotations/${q.id}/edit`}
                          className="flex items-center gap-1.5 rounded-md border border-[var(--sec-line)] px-3 py-1.5 text-xs font-medium text-[var(--sec-muted)] transition-colors hover:border-[var(--sec-blue)] hover:bg-blue-50 hover:text-[var(--sec-blue)]"
                        >
                          <Pencil size={13} />
                          Edit
                        </Link>
                        <DeleteQuotationButton quotationId={q.id} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}