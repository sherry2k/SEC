import Link from "next/link";
import { desc } from "drizzle-orm";
import { Plus, FolderOpen, ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { taxInvoices, taxInvoiceItems, projects } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { calcTaxInvoiceTotals } from "@/lib/tax-invoice-calc";
import { PERIOD_OPTIONS, resolvePeriodKey, isInPeriod, resolveDateRange, isInDateRange, issueDateToIso, dateToUaeIso } from "@/lib/period-filter";
import DateRangeFilter from "@/components/DateRangeFilter";

export default async function TaxInvoicesListPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  await requirePermission("accounts.view");

  const { period, from, to } = await searchParams;
  const periodKey = resolvePeriodKey(period);
  const range = resolveDateRange(from, to);

  const allRows = await db.select().from(taxInvoices).orderBy(desc(taxInvoices.createdAt));
  const rows = allRows.filter((inv) => (range.active ? isInDateRange(issueDateToIso(inv.issueDate), range) : isInPeriod(inv.createdAt, periodKey)));
  const allItems = await db.select().from(taxInvoiceItems);

  // Fetched once for the whole list rather than per row — a simple id→name
  // lookup, same pattern as categoriesByProject elsewhere in this app.
  const allProjects = await db.select({ id: projects.id, name: projects.name }).from(projects);
  const projectNameById = new Map(allProjects.map((p) => [p.id, p.name]));

  const itemsByInvoice = new Map<string, typeof allItems>();
  for (const item of allItems) {
    const list = itemsByInvoice.get(item.invoiceId) ?? [];
    list.push(item);
    itemsByInvoice.set(item.invoiceId, list);
  }

  return (
    <div>
      <Link href="/accounts" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-[var(--sec-blue)] hover:underline">
        <ArrowLeft size={14} />
        Back to Accounts
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sec-ink)]">Tax Invoices</h1>
          <p className="mt-1 text-sm text-[var(--sec-muted)]">
            {rows.length} {rows.length === 1 ? "invoice" : "invoices"}
          </p>
        </div>
        <Link
          href="/accounts/tax-invoices/new"
          className="flex items-center gap-2 rounded-md bg-[var(--sec-blue)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--sec-blue-deep)]"
        >
          <Plus size={16} />
          New invoice
        </Link>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-[var(--sec-muted)]">Period</span>
        {PERIOD_OPTIONS.map((o) => (
          <Link
            key={o.key}
            href={o.key === "all" ? "/accounts/tax-invoices" : `/accounts/tax-invoices?period=${o.key}`}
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
        <DateRangeFilter basePath="/accounts/tax-invoices" range={range} />
      </div>

      {rows.length === 0 ? (
        <div className="mt-8 rounded-lg border border-dashed border-[var(--sec-line)] bg-white py-16 text-center">
          <p className="text-sm text-[var(--sec-muted)]">{periodKey === "all" && !range.active ? "No tax invoices yet." : `No tax invoices for this ${range.active ? "date range" : "period"}.`}</p>
          <Link href="/accounts/tax-invoices/new" className="mt-3 inline-block text-sm font-medium text-[var(--sec-blue)] hover:underline">
            Create the first one
          </Link>
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-lg border border-[var(--sec-line)] bg-white">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--sec-line)] text-xs uppercase tracking-wide text-[var(--sec-muted)]">
                <th className="px-4 py-3 font-medium">No.</th>
                <th className="px-4 py-3 font-medium">Client</th>
                <th className="px-4 py-3 font-medium">Client TRN</th>
                <th className="px-4 py-3 font-medium">Invoice Amount</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Project</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((inv) => {
                const items = itemsByInvoice.get(inv.id) ?? [];
                const totals = calcTaxInvoiceTotals(
                  items.map((i) => ({ description: i.description, amount: Number(i.amount) })),
                  Number(inv.vatRatePercent)
                );
                const projectName = inv.projectId ? projectNameById.get(inv.projectId) : null;
                return (
                  <tr key={inv.id} className="border-b border-[var(--sec-line)] last:border-0 hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <Link href={`/accounts/tax-invoices/${inv.id}`} className="font-mono text-xs text-[var(--sec-blue)] hover:underline">
                        {inv.invoiceNo}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-medium text-[var(--sec-ink)]">{inv.clientName}</td>
                    <td className="px-4 py-3 text-[var(--sec-muted)]">{inv.clientTrn || "—"}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-[var(--sec-ink)]">
                      AED {totals.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3 text-[var(--sec-muted)] capitalize">{inv.status}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-[var(--sec-muted)]">{inv.issueDate}</td>
                    <td className="px-4 py-3">
                      {inv.projectId ? (
                        <Link
                          href={`/projects/${inv.projectId}`}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--sec-line)] px-2.5 py-1 text-xs font-medium text-[var(--sec-ink)] hover:border-[var(--sec-blue)]"
                        >
                          <FolderOpen size={12} />
                          {projectName || "View"}
                        </Link>
                      ) : (
                        <span className="text-xs text-[var(--sec-muted)]">—</span>
                      )}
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
