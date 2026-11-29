import Link from "next/link";
import { notFound } from "next/navigation";
import { eq, desc } from "drizzle-orm";
import { ArrowLeft, Plus, Pencil } from "lucide-react";
import { db } from "@/db";
import { clients, accountProjects } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { getAccountProjectFinancials } from "@/lib/account-project-finance";
import DeleteClientButton from "@/components/DeleteClientButton";
import DeleteAccountProjectButton from "@/components/DeleteAccountProjectButton";
import AccountProjectDetail, {
  DeleteQuotationButton,
  DeleteTaxInvoiceButton,
  DeleteInvoiceButton,
  DeletePerformaInvoiceButton,
  DeleteReceiptVoucherButton,
} from "@/components/AccountProjectDetail";

export default async function ClientDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ project?: string }>;
}) {
  await requirePermission("accounts.view");
  const { id } = await params;
  const { project: projectParam } = await searchParams;

  const [client] = await db.select().from(clients).where(eq(clients.id, id)).limit(1);
  if (!client) notFound();

  const projects = await db.select().from(accountProjects).where(eq(accountProjects.clientId, id)).orderBy(desc(accountProjects.createdAt));

  // Which project's details are shown below the tabs — the one named in
  // the URL if it's actually one of this client's projects, else the most
  // recently created one. Switching tabs is just a link to a new
  // `?project=` value, so the browser's own navigation (and Next's
  // client-side routing) drives the "selection" — no client component or
  // extra API route needed.
  const selectedProject = (projectParam && projects.find((p) => p.id === projectParam)) || projects[0];

  const fin = selectedProject ? await getAccountProjectFinancials(selectedProject.id) : null;
  const projectHref = selectedProject ? `/accounts/clients/${id}?project=${selectedProject.id}` : undefined;

  // One delete button per document kind, same as the standalone Account
  // Project page — but redirecting back to this client page (on the same
  // selected tab) instead of to `/accounts/account-projects/:id`.
  function renderDelete(kind: string, docId: string) {
    if (!projectHref) return null;
    switch (kind) {
      case "quotation":
        return <DeleteQuotationButton quotationId={docId} redirectTo={projectHref} />;
      case "tax_invoice":
        return <DeleteTaxInvoiceButton invoiceId={docId} redirectTo={projectHref} />;
      case "invoice":
        return <DeleteInvoiceButton invoiceId={docId} redirectTo={projectHref} />;
      case "performa_invoice":
        return <DeletePerformaInvoiceButton invoiceId={docId} redirectTo={projectHref} />;
      case "receipt_voucher":
        return <DeleteReceiptVoucherButton voucherId={docId} redirectTo={projectHref} />;
      default:
        return null;
    }
  }

  return (
    <div>
      <Link href="/accounts/clients" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-[var(--sec-blue)] hover:underline">
        <ArrowLeft size={14} />
        Back to Clients
      </Link>

      {/* Client identity card — entered once, shared by every project below */}
      <div className="rounded-lg border border-[var(--sec-line)] bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-[var(--sec-ink)]">{client.name}</h1>
            <div className="mt-2 grid grid-cols-1 gap-x-7 gap-y-1 text-sm text-[var(--sec-muted)] sm:grid-cols-3">
              <div>
                <span className="text-xs text-slate-400">Address</span>
                <br />
                {client.address || "—"}
              </div>
              <div>
                <span className="text-xs text-slate-400">TRN</span>
                <br />
                {client.trn || "—"}
              </div>
              <div>
                <span className="text-xs text-slate-400">Contact</span>
                <br />
                {client.contactInfo || "—"}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href={`/accounts/clients/${id}/edit`}
              className="flex items-center gap-1.5 rounded-md border border-[var(--sec-line)] px-3 py-1.5 text-xs font-medium text-[var(--sec-muted)] transition-colors hover:border-[var(--sec-blue)] hover:bg-blue-50 hover:text-[var(--sec-blue)]"
            >
              <Pencil size={13} />
              Edit client
            </Link>
            <DeleteClientButton clientId={id} />
          </div>
        </div>
      </div>

      {/* Project selector — pick a project to see its own quotations,
          invoices, and statement of account below. Nothing financial is
          shared across tabs; this is only a quick way to switch which
          project's detail is showing. */}
      <div className="mt-6 flex flex-col gap-3">
        <div>
          <h2 className="text-base font-bold text-[var(--sec-ink)]">Projects</h2>
          <p className="mt-0.5 text-sm text-[var(--sec-muted)]">Select a project to view its details below.</p>
        </div>

        {projects.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--sec-line)] bg-white py-12 text-center">
            <p className="text-sm text-[var(--sec-muted)]">No projects for this client yet.</p>
            <Link
              href={`/accounts/account-projects/new?clientId=${id}`}
              className="mt-3 inline-flex items-center gap-2 rounded-md bg-[var(--sec-blue)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--sec-blue-deep)]"
            >
              <Plus size={16} />
              New project for this client
            </Link>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {projects.map((p, i) => {
              const isSelected = p.id === selectedProject?.id;
              return (
                <Link
                  key={p.id}
                  href={`/accounts/clients/${id}?project=${p.id}`}
                  className={`flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors ${
                    isSelected
                      ? "border-[var(--sec-blue-deep)] bg-[var(--sec-blue-deep)] text-white"
                      : "border-[var(--sec-line)] bg-white text-[var(--sec-ink)] hover:border-[var(--sec-blue)]"
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-full text-xs font-bold ${
                      isSelected ? "bg-white/20" : "bg-slate-100 text-[var(--sec-muted)]"
                    }`}
                  >
                    {i + 1}
                  </span>
                  {p.projectDetails || p.clientName}
                </Link>
              );
            })}
            <Link
              href={`/accounts/account-projects/new?clientId=${id}`}
              className="flex items-center gap-2 rounded-lg border border-dashed border-[var(--sec-line)] px-4 py-2.5 text-sm font-semibold text-[var(--sec-muted)] transition-colors hover:border-[var(--sec-blue)] hover:text-[var(--sec-blue)]"
            >
              <Plus size={15} />
              New project
            </Link>
          </div>
        )}
      </div>

      {/* Selected project's own detail — swaps completely when a different
          tab above is selected. */}
      {selectedProject && fin && (
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--sec-muted)]">Viewing</p>
              <h3 className="text-lg font-bold text-[var(--sec-ink)]">{selectedProject.projectDetails || selectedProject.clientName}</h3>
              {selectedProject.location && <p className="mt-0.5 text-sm text-[var(--sec-muted)]">{selectedProject.location}</p>}
            </div>
            <div className="flex items-center gap-2">
              <Link
                href={`/accounts/account-projects/${selectedProject.id}/edit`}
                className="flex items-center gap-1.5 rounded-md border border-[var(--sec-line)] px-3.5 py-2 text-sm font-medium text-[var(--sec-muted)] transition-colors hover:border-[var(--sec-blue)] hover:bg-blue-50 hover:text-[var(--sec-blue)]"
              >
                Edit project
              </Link>
              <DeleteAccountProjectButton accountProjectId={selectedProject.id} redirectTo={`/accounts/clients/${id}`} />
            </div>
          </div>

          <AccountProjectDetail accountProjectId={selectedProject.id} fin={fin} renderDelete={renderDelete} />
        </div>
      )}

      <p className="mt-5 max-w-xl text-xs text-[var(--sec-muted)]">
        Nothing financial is merged across projects — each keeps its own quotations, invoices, and statement of account, completely
        separate.
      </p>
    </div>
  );
}
