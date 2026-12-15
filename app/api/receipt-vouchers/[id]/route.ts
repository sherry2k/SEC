import { MAX_DOCUMENT_NO_LENGTH } from "@/lib/document-ref";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { receiptVouchers, receiptVoucherItems } from "@/db/schema";
import { authorizePermissionApi } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { isValidLinkTarget, type LinkableDocumentType } from "@/lib/invoice-link-options";

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

// Same resolver as the create route (app/api/receipt-vouchers/route.ts) —
// kept duplicated rather than shared, since this file already duplicates
// most of create's body-parsing and the two intentionally stay in lockstep.
async function resolveLink(
  body: unknown,
  projectId: string | null,
  accountProjectId: string | null
): Promise<{ linkedDocumentType: string | null; linkedDocumentId: string | null }> {
  const record = body as Record<string, unknown>;
  const type = str(record?.linkedDocumentType);
  const id = str(record?.linkedDocumentId);
  if (!type || !id) return { linkedDocumentType: null, linkedDocumentId: null };
  if (type !== "tax_invoice" && type !== "invoice") return { linkedDocumentType: null, linkedDocumentId: null };

  const valid = await isValidLinkTarget({ type: type as LinkableDocumentType, id, projectId, accountProjectId });
  if (!valid) return { linkedDocumentType: null, linkedDocumentId: null };
  return { linkedDocumentType: type, linkedDocumentId: id };
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizePermissionApi("accounts.edit");
  if (!auth.ok) return auth.response;

  const { id } = await params;
  const [existing] = await db
    .select({ id: receiptVouchers.id, voucherNo: receiptVouchers.voucherNo, issueDate: receiptVouchers.issueDate })
    .from(receiptVouchers)
    .where(eq(receiptVouchers.id, id))
    .limit(1);
  if (!existing) {
    return NextResponse.json({ error: "Receipt voucher not found." }, { status: 404 });
  }

  const body = await request.json().catch(() => null);

  // Reference number edit: must stay unique within this document type.
  const newNo = str(body?.documentNo);
  if (newNo.length > MAX_DOCUMENT_NO_LENGTH) {
    return NextResponse.json({ error: "Reference no. is too long." }, { status: 400 });
  }
  if (newNo && newNo !== existing.voucherNo) {
    const [clash] = await db.select({ id: receiptVouchers.id }).from(receiptVouchers).where(eq(receiptVouchers.voucherNo, newNo)).limit(1);
    if (clash) {
      return NextResponse.json({ error: `Reference no. ${newNo} is already used by another receipt voucher.` }, { status: 400 });
    }
  }
  const toName = str(body?.toName);
  const items: unknown[] = Array.isArray(body?.items) ? body.items : [];

  if (!toName) {
    return NextResponse.json({ error: "Recipient (To) is required." }, { status: 400 });
  }

  const rows = items
    .map((item, index) => {
      const record = item as Record<string, unknown>;
      const description = str(record?.description);
      const amount = Number(record?.amount);
      if (!description || !Number.isFinite(amount)) return null;
      return { voucherId: id, sortOrder: index, itemDate: str(record?.itemDate) || null, description, amount: String(amount) };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  if (rows.length === 0) {
    return NextResponse.json({ error: "Add at least one valid line item." }, { status: 400 });
  }

  const vatRatePercent = typeof body?.vatRatePercent === "number" ? body.vatRatePercent : 5;

  const projectId = str(body?.projectId) || null;
  const accountProjectId = str(body?.accountProjectId) || null;
  const link = await resolveLink(body, projectId, accountProjectId);

  await db
    .update(receiptVouchers)
    .set({
      voucherNo: newNo || undefined,
      issueDate: str(body?.issueDate) || existing.issueDate,
      toName,
      projectId,
      // Same fix as the create route — was never persisted here either.
      accountProjectId,
      // Always set (even to null to unlink) rather than merged — this
      // PATCH overwrites the whole row from the body every time, same as
      // every other field here, so the form must always send its current
      // value or an unrelated edit would silently drop the link.
      linkedDocumentType: link.linkedDocumentType,
      linkedDocumentId: link.linkedDocumentId,
      project: str(body?.project) || null,
      location: str(body?.location) || null,
      vatRatePercent: String(vatRatePercent),
      signatoryName: str(body?.signatoryName) || null,
      showStamp: Boolean(body?.showStamp),
      notes: str(body?.notes) || null,
      status: str(body?.status) || undefined,
      updatedBy: auth.user.id,
      updatedAt: new Date(),
    })
    .where(eq(receiptVouchers.id, id));

  await db.delete(receiptVoucherItems).where(eq(receiptVoucherItems.voucherId, id));
  await db.insert(receiptVoucherItems).values(rows);

  await logActivity({
    userId: auth.user.id,
    action: "receipt_voucher_updated",
    targetName: `${existing.voucherNo} — ${toName}`,
  });

  return NextResponse.json({ success: true });
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizePermissionApi("accounts.edit");
  if (!auth.ok) return auth.response;

  const { id } = await params;
  const [voucher] = await db
    .select({ voucherNo: receiptVouchers.voucherNo, toName: receiptVouchers.toName })
    .from(receiptVouchers)
    .where(eq(receiptVouchers.id, id))
    .limit(1);

  if (!voucher) {
    return NextResponse.json({ error: "Receipt voucher not found." }, { status: 404 });
  }

  await logActivity({
    userId: auth.user.id,
    action: "receipt_voucher_deleted",
    targetName: `${voucher.voucherNo} — ${voucher.toName ?? ""}`,
  });

  await db.delete(receiptVouchers).where(eq(receiptVouchers.id, id));

  return NextResponse.json({ success: true });
}
