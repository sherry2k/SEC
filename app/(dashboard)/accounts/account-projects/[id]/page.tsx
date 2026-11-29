import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { accountProjects } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { getAccountProjectFinancials } from "@/lib/account-project-finance";
import DeleteAccountProjectButton from "@/components/DeleteAccountProjectButton";
import AccountProjectDetail, {
  DeleteQuotationButton,
  DeleteTaxInvoiceButton,
  DeleteInvoiceButton,
  DeletePerformaInvoiceButton,
  DeleteReceiptVoucherButton,
} from "@/components/AccountProjectDetail";

export default async function AccountProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("accounts.view");
  const { id } = await params;

  const [accountProject] = await db.select().from(accountProjects).where(eq(accountProjects.id, id)).limit(1);
  if (!accountProject) notFound();

  const fin = await getAccountProjectFinancials(id);
  const projectHref = `/accounts/account-projects/${id}`;

  // One delete button per document kind — each component hits its own
  // document type's DELETE route, but all redirect back to this project
  // page afterward instead of their own type's full list.
  function renderDelete(kind: string, docId: string) {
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
      <Link href="/accounts/clients?view=all" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-[var(--sec-blue)] hover:underline">
        <ArrowLeft size={14} />
        Back to Clients &amp; Projects
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sec-ink)]">{accountProject.clientName}</h1>
          {accountProject.clientId && (
            <Link href={`/accounts/clients/${accountProject.clientId}`} className="mt-0.5 inline-block text-xs font-medium text-[var(--sec-blue)] hover:underline">
              View client — all their projects
            </Link>
          )}
          {accountProject.location && <p className="mt-1 text-sm text-[var(--sec-muted)]">{accountProject.location}</p>}
          {accountProject.projectDetails && <p className="mt-1 max-w-xl text-sm text-[var(--sec-ink)]">{accountProject.projectDetails}</p>}
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/accounts/account-projects/${id}/edit`}
            className="flex items-center gap-1.5 rounded-md border border-[var(--sec-line)] px-3.5 py-2 text-sm font-medium text-[var(--sec-muted)] transition-colors hover:border-[var(--sec-blue)] hover:bg-blue-50 hover:text-[var(--sec-blue)]"
          >
            Edit project
          </Link>
          <DeleteAccountProjectButton accountProjectId={id} />
        </div>
      </div>

      <AccountProjectDetail accountProjectId={id} fin={fin} renderDelete={renderDelete} />
    </div>
  );
}
