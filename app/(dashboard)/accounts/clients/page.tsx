import Link from "next/link";
import { asc, desc, arrayContains, type SQL } from "drizzle-orm";
import { Plus, ArrowLeft, Pencil } from "lucide-react";
import { db } from "@/db";
import { clients, accountProjects } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { ACCOUNT_PROJECT_CATEGORIES, CATEGORY_LABELS, type ProjectCategory } from "@/lib/checklist";
import DeleteClientButton from "@/components/DeleteClientButton";
import DeleteAccountProjectButton from "@/components/DeleteAccountProjectButton";
import AccountProjectCategoriesSelect from "@/components/AccountProjectCategoriesSelect";

// Same date+time format as app/(dashboard)/announcements/page.tsx's formatDate.
function formatDateTime(d: Date): string {
  return (
    d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) +
    ", " +
    d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
  );
}

const SORT_OPTIONS = [
  { key: "newest", label: "Newest" },
  { key: "name_asc", label: "Client name A–Z" },
  { key: "name_desc", label: "Client name Z–A" },
] as const;
type SortKey = (typeof SORT_OPTIONS)[number]["key"];

// Clients & Projects — one list page, two views. "By Client" (the default)
// groups every Account Project under its client, entered once. "All
// Projects" (?view=all) is the same flat, filterable/sortable table the
// old standalone Account Projects list page showed, for browsing or
// filtering across every client at once (e.g. "show me all BOC projects")
// without picking a client first. Nothing financial lives on either view;
// each Account Project still keeps its own fully separate quotations,
// invoices, and statement of account.
export default async function ClientsListPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; sort?: string; category?: string }>;
}) {
  await requirePermission("accounts.view");
  const { view, sort, category } = await searchParams;
  const isAllProjects = view === "all";

  if (!isAllProjects) {
    const rows = await db.select().from(clients).orderBy(desc(clients.createdAt));
    const allProjects = await db.select({ id: accountProjects.id, clientId: accountProjects.clientId }).from(accountProjects);

    const projectCountByClient = new Map<string, number>();
    for (const p of allProjects) {
      if (!p.clientId) continue;
      projectCountByClient.set(p.clientId, (projectCountByClient.get(p.clientId) ?? 0) + 1);
    }

    return (
      <div>
        <Link href="/accounts" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-[var(--sec-blue)] hover:underline">
          <ArrowLeft size={14} />
          Back to Accounts
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[var(--sec-ink)]">Clients &amp; Projects</h1>
            <p className="mt-1 text-sm text-[var(--sec-muted)]">
              {rows.length} {rows.length === 1 ? "client" : "clients"} — each one holding every Account Project you run for them.
            </p>
          </div>
          <Link
            href="/accounts/clients/new"
            className="flex items-center gap-2 rounded-md bg-[var(--sec-blue)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--sec-blue-deep)]"
          >
            <Plus size={16} />
            New client
          </Link>
        </div>

        <ViewToggle isAllProjects={false} />

        {rows.length === 0 ? (
          <div className="mt-8 rounded-lg border border-dashed border-[var(--sec-line)] bg-white py-16 text-center">
            <p className="text-sm text-[var(--sec-muted)]">No clients yet.</p>
            <Link href="/accounts/clients/new" className="mt-3 inline-block text-sm font-medium text-[var(--sec-blue)] hover:underline">
              Add the first one
            </Link>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-lg border border-[var(--sec-line)] bg-white">
            <table className="w-full min-w-[840px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--sec-line)] text-xs uppercase tracking-wide text-[var(--sec-muted)]">
                  <th className="px-4 py-3 font-medium">Client</th>
                  <th className="px-4 py-3 font-medium">TRN</th>
                  <th className="px-4 py-3 font-medium">Contact</th>
                  <th className="px-4 py-3 font-medium">Projects</th>
                  <th className="px-4 py-3 font-medium">Created</th>
                  <th className="px-4 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const count = projectCountByClient.get(c.id) ?? 0;
                  return (
                    <tr key={c.id} className="border-b border-[var(--sec-line)] last:border-0 hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <Link href={`/accounts/clients/${c.id}`} className="font-semibold text-[var(--sec-ink)] hover:underline">
                          {c.name}
                        </Link>
                        {c.address && <div className="mt-0.5 text-xs text-[var(--sec-muted)]">{c.address}</div>}
                      </td>
                      <td className="px-4 py-3 text-[var(--sec-muted)]">{c.trn || "—"}</td>
                      <td className="px-4 py-3 text-[var(--sec-muted)]">{c.contactInfo || "—"}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[var(--sec-blue)]">
                          {count} {count === 1 ? "project" : "projects"}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-[var(--sec-muted)]">{formatDateTime(c.createdAt)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/accounts/clients/${c.id}/edit`}
                            className="flex items-center gap-1.5 rounded-md border border-[var(--sec-line)] px-3 py-1.5 text-xs font-medium text-[var(--sec-muted)] transition-colors hover:border-[var(--sec-blue)] hover:bg-blue-50 hover:text-[var(--sec-blue)]"
                          >
                            <Pencil size={13} />
                            Edit
                          </Link>
                          <DeleteClientButton clientId={c.id} />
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

  // "All Projects" view — same data and filters the old standalone Account
  // Projects list page had.
  const sortKey: SortKey = SORT_OPTIONS.some((o) => o.key === sort) ? (sort as SortKey) : "newest";
  const categoryFilter = (ACCOUNT_PROJECT_CATEGORIES as readonly string[]).includes(category ?? "") ? (category as ProjectCategory) : null;

  const orderBy =
    sortKey === "name_asc" ? asc(accountProjects.clientName) : sortKey === "name_desc" ? desc(accountProjects.clientName) : desc(accountProjects.createdAt);
  const where: SQL | undefined = categoryFilter ? arrayContains(accountProjects.categories, [categoryFilter]) : undefined;
  const rows = await db.select().from(accountProjects).where(where).orderBy(orderBy);

  return (
    <div>
      <Link href="/accounts" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-[var(--sec-blue)] hover:underline">
        <ArrowLeft size={14} />
        Back to Accounts
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sec-ink)]">Clients &amp; Projects</h1>
          <p className="mt-1 text-sm text-[var(--sec-muted)]">
            {rows.length} {rows.length === 1 ? "project" : "projects"}
          </p>
        </div>
        <Link
          href="/accounts/account-projects/new"
          className="flex items-center gap-2 rounded-md bg-[var(--sec-blue)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--sec-blue-deep)]"
        >
          <Plus size={16} />
          New project
        </Link>
      </div>

      <ViewToggle isAllProjects={true} />

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-[var(--sec-muted)]">Sort by</span>
        {SORT_OPTIONS.map((o) => (
          <Link
            key={o.key}
            href={{ pathname: "/accounts/clients", query: { view: "all", ...(o.key !== "newest" && { sort: o.key }), ...(categoryFilter && { category: categoryFilter }) } }}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              sortKey === o.key
                ? "border-[var(--sec-blue)] bg-blue-50 text-[var(--sec-blue)]"
                : "border-[var(--sec-line)] text-[var(--sec-muted)] hover:border-[var(--sec-blue)] hover:text-[var(--sec-blue)]"
            }`}
          >
            {o.label}
          </Link>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-[var(--sec-muted)]">Category</span>
        <Link
          href={{ pathname: "/accounts/clients", query: { view: "all", ...(sortKey !== "newest" && { sort: sortKey }) } }}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
            !categoryFilter
              ? "border-[var(--sec-blue)] bg-blue-50 text-[var(--sec-blue)]"
              : "border-[var(--sec-line)] text-[var(--sec-muted)] hover:border-[var(--sec-blue)] hover:text-[var(--sec-blue)]"
          }`}
        >
          All
        </Link>
        {ACCOUNT_PROJECT_CATEGORIES.map((c) => (
          <Link
            key={c}
            href={{ pathname: "/accounts/clients", query: { view: "all", category: c, ...(sortKey !== "newest" && { sort: sortKey }) } }}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              categoryFilter === c
                ? "border-[var(--sec-blue)] bg-blue-50 text-[var(--sec-blue)]"
                : "border-[var(--sec-line)] text-[var(--sec-muted)] hover:border-[var(--sec-blue)] hover:text-[var(--sec-blue)]"
            }`}
          >
            {CATEGORY_LABELS[c]}
          </Link>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="mt-8 rounded-lg border border-dashed border-[var(--sec-line)] bg-white py-16 text-center">
          <p className="text-sm text-[var(--sec-muted)]">
            {categoryFilter ? `No account projects in ${CATEGORY_LABELS[categoryFilter]}.` : "No account projects yet."}
          </p>
          <Link href="/accounts/account-projects/new" className="mt-3 inline-block text-sm font-medium text-[var(--sec-blue)] hover:underline">
            Create the first one
          </Link>
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-lg border border-[var(--sec-line)] bg-white">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--sec-line)] text-xs uppercase tracking-wide text-[var(--sec-muted)]">
                <th className="px-4 py-3 font-medium">S. No.</th>
                <th className="px-4 py-3 font-medium">Client name</th>
                <th className="px-4 py-3 font-medium">Location</th>
                <th className="px-4 py-3 font-medium">Project details</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Created</th>
                <th className="px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p, index) => (
                <tr key={p.id} className="border-b border-[var(--sec-line)] last:border-0 hover:bg-slate-50">
                  <td className="px-4 py-3 text-[var(--sec-muted)]">{index + 1}</td>
                  <td className="px-4 py-3">
                    <Link href={`/accounts/account-projects/${p.id}`} className="font-semibold text-[var(--sec-ink)] hover:underline">
                      {p.clientName}
                    </Link>
                    {p.clientId && (
                      <Link href={`/accounts/clients/${p.clientId}`} className="mt-0.5 block text-xs font-medium text-[var(--sec-muted)] hover:text-[var(--sec-blue)] hover:underline">
                        View client
                      </Link>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[var(--sec-muted)]">{p.location || "—"}</td>
                  <td className="px-4 py-3 text-[var(--sec-muted)]">{p.projectDetails || "—"}</td>
                  <td className="px-4 py-3">
                    <AccountProjectCategoriesSelect accountProjectId={p.id} initialCategories={p.categories} />
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-[var(--sec-muted)]">{formatDateTime(p.createdAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/accounts/account-projects/${p.id}/edit`}
                        className="flex items-center gap-1.5 rounded-md border border-[var(--sec-line)] px-3 py-1.5 text-xs font-medium text-[var(--sec-muted)] transition-colors hover:border-[var(--sec-blue)] hover:bg-blue-50 hover:text-[var(--sec-blue)]"
                      >
                        <Pencil size={13} />
                        Edit
                      </Link>
                      <DeleteAccountProjectButton accountProjectId={p.id} redirectTo="/accounts/clients?view=all" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// The "By Client" / "All Projects" toggle shared by both views above.
function ViewToggle({ isAllProjects }: { isAllProjects: boolean }) {
  return (
    <div className="mt-4 inline-flex w-fit rounded-full border border-[var(--sec-line)] bg-white p-1">
      <Link
        href="/accounts/clients"
        className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
          !isAllProjects ? "bg-[var(--sec-blue-deep)] text-white" : "text-[var(--sec-muted)] hover:text-[var(--sec-ink)]"
        }`}
      >
        By Client
      </Link>
      <Link
        href="/accounts/clients?view=all"
        className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
          isAllProjects ? "bg-[var(--sec-blue-deep)] text-white" : "text-[var(--sec-muted)] hover:text-[var(--sec-ink)]"
        }`}
      >
        All Projects
      </Link>
    </div>
  );
}
