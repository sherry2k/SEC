"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { calcReceiptVoucherTotals } from "@/lib/receipt-voucher-calc";
import { calcItemTotals } from "@/lib/quotation-calc";
import {
  emptyReceiptItem,
  type ReceiptVoucherFormValues,
  type ReceiptVoucherItemDraft,
} from "@/lib/receipt-voucher-defaults";
import type { InvoiceLinkOption } from "@/lib/invoice-link-options";
import StampToggle from "@/components/StampToggle";
import DocumentNoField from "@/components/DocumentNoField";

export default function ReceiptVoucherForm({
  mode,
  voucherId,
  initial,
  invoiceOptions = [],
}: {
  mode: "create" | "edit";
  voucherId?: string;
  initial: ReceiptVoucherFormValues;
  // Tax Invoices/Invoices on the same project this voucher can be linked
  // to — empty when the voucher isn't attached to any project (there's
  // nothing to offer) or none exist yet.
  invoiceOptions?: InvoiceLinkOption[];
}) {
  const router = useRouter();
  const [values, setValues] = useState<ReceiptVoucherFormValues>(initial);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const set = <K extends keyof ReceiptVoucherFormValues>(key: K, value: ReceiptVoucherFormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const updateItem = (key: string, patch: Partial<ReceiptVoucherItemDraft>) =>
    set("items", values.items.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const removeItem = (key: string) => set("items", values.items.filter((i) => i.key !== key));
  const addItem = () => set("items", [...values.items, emptyReceiptItem()]);

  const validItems = values.items.filter((i) => i.description.trim() && Number(i.amount) > 0);
  const totals = calcReceiptVoucherTotals(
    validItems.map((i) => ({ description: i.description, amount: Number(i.amount) })),
    values.vatRatePercent
  );

  const inputClass =
    "w-full rounded-md border border-[var(--sec-line)] bg-white px-3.5 py-2.5 text-sm text-[var(--sec-ink)] outline-none transition-colors focus:border-[var(--sec-blue)] focus:ring-2 focus:ring-[var(--sec-blue)]/20";
  const labelClass = "mb-1.5 block text-sm font-medium text-[var(--sec-ink)]";
  const smallInput =
    "w-full rounded-md border border-[var(--sec-line)] bg-white px-2.5 py-1.5 text-sm text-[var(--sec-ink)] outline-none focus:border-[var(--sec-blue)] focus:ring-1 focus:ring-[var(--sec-blue)]/20";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!values.toName.trim()) {
      setError("Recipient (To) is required.");
      return;
    }
    if (validItems.length === 0) {
      setError("Add at least one line item with a description and an amount.");
      return;
    }

    setLoading(true);
    try {
      const url = mode === "create" ? "/api/receipt-vouchers" : `/api/receipt-vouchers/${voucherId}`;
      const method = mode === "create" ? "POST" : "PATCH";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, items: validItems.map((i) => ({ ...i, amount: Number(i.amount) })) }),
      });
      const data: { error?: string; voucher?: { id: string } } = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error || "Couldn't save this receipt voucher. Try again.");
        setLoading(false);
        return;
      }

      const destination = mode === "create" ? data.voucher?.id : voucherId;
      router.push(`/accounts/receipt-vouchers/${destination}`);
      router.refresh();
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {mode === "edit" && <DocumentNoField value={values.documentNo ?? ""} onChange={(v) => set("documentNo", v)} />}
        <div>
          <label className={labelClass}>Date</label>
          <input value={values.issueDate} onChange={(e) => set("issueDate", e.target.value)} placeholder="DD/MM/YYYY" className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>To *</label>
          <input value={values.toName} onChange={(e) => set("toName", e.target.value)} required className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Project</label>
          <input value={values.project} onChange={(e) => set("project", e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Location</label>
          <input value={values.location} onChange={(e) => set("location", e.target.value)} className={inputClass} />
        </div>
      </div>

      {invoiceOptions.length > 0 && (
        <div>
          <label className={labelClass}>Linked invoice (optional)</label>
          <select
            value={values.linkedDocumentType && values.linkedDocumentId ? `${values.linkedDocumentType}:${values.linkedDocumentId}` : ""}
            onChange={(e) => {
              const v = e.target.value;
              if (!v) {
                set("linkedDocumentType", "");
                set("linkedDocumentId", "");
                return;
              }
              const [type, id] = v.split(":");
              set("linkedDocumentType", type as "tax_invoice" | "invoice");
              set("linkedDocumentId", id);
            }}
            className={inputClass}
          >
            <option value="">Not linked</option>
            {invoiceOptions.map((opt) => (
              <option key={`${opt.type}:${opt.id}`} value={`${opt.type}:${opt.id}`}>
                {opt.label} — Remaining AED {opt.remaining.toLocaleString(undefined, { minimumFractionDigits: 2 })} of {opt.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-[var(--sec-muted)]">
            Link this voucher to the invoice it's paying so the Statement of Account can show an exact Paid/Partially Paid status.
          </p>
        </div>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <label className={labelClass}>Line items</label>
          <div className="flex items-center gap-2 text-sm text-[var(--sec-muted)]">
            VAT rate
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={values.vatRatePercent}
              onChange={(e) => set("vatRatePercent", Number(e.target.value) || 0)}
              className="w-16 rounded-md border border-[var(--sec-line)] px-2 py-1 text-sm outline-none focus:border-[var(--sec-blue)]"
            />
            %
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-[var(--sec-line)] bg-white">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--sec-line)] bg-slate-50 text-xs uppercase tracking-wide text-[var(--sec-muted)]">
                <th className="w-32 px-3 py-2 font-medium">Date</th>
                <th className="min-w-[280px] px-3 py-2 font-medium">Description</th>
                <th className="w-28 px-3 py-2 font-medium">Amount</th>
                <th className="w-24 px-3 py-2 font-medium">VAT</th>
                <th className="w-28 px-3 py-2 font-medium">Total Incl. VAT</th>
                <th className="w-12 px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {values.items.map((item) => {
                const amount = Number(item.amount) || 0;
                const { vatAmount, totalInclVat } = calcItemTotals(amount, values.vatRatePercent);
                return (
                  <tr key={item.key} className="border-b border-[var(--sec-line)] last:border-0">
                    <td className="px-3 py-2">
                      <input
                        value={item.itemDate}
                        onChange={(e) => updateItem(item.key, { itemDate: e.target.value })}
                        placeholder="DD/MM/YYYY"
                        className={smallInput}
                      />
                    </td>
                    <td className="px-3 py-2">
                      <textarea
                        value={item.description}
                        onChange={(e) => updateItem(item.key, { description: e.target.value })}
                        placeholder="e.g. Second Payment for Consultant Fees"
                        rows={2}
                        className={`${smallInput} resize-y leading-snug`}
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.amount}
                        onChange={(e) => updateItem(item.key, { amount: e.target.value })}
                        placeholder="0.00"
                        className={smallInput}
                      />
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-[var(--sec-muted)]">
                      {vatAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap font-medium text-[var(--sec-ink)]">
                      {totalInclVat.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => removeItem(item.key)}
                        className="rounded-md p-1.5 text-[var(--sec-muted)] hover:bg-red-50 hover:text-red-600"
                        aria-label="Remove item"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <button
          type="button"
          onClick={addItem}
          className="mt-3 flex items-center gap-1.5 rounded-md border border-[var(--sec-line)] px-3 py-1.5 text-sm font-medium text-[var(--sec-ink)] transition-colors hover:border-[var(--sec-blue)]"
        >
          <Plus size={14} />
          Add line item
        </button>
      </div>

      {validItems.length > 0 && (
        <div className="rounded-lg border border-[var(--sec-line)] bg-white p-4 text-sm">
          <div className="flex justify-between text-[var(--sec-muted)]">
            <span>Subtotal</span>
            <span>AED {totals.subtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
          </div>
          <div className="flex justify-between text-[var(--sec-muted)]">
            <span>VAT {values.vatRatePercent}%</span>
            <span>AED {totals.vatAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
          </div>
          <div className="mt-1 flex justify-between border-t border-[var(--sec-line)] pt-1 font-bold text-[var(--sec-ink)]">
            <span>Total Amount</span>
            <span>AED {totals.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
          </div>
        </div>
      )}

      <div>
        <label className={labelClass}>Notes (optional)</label>
        <textarea
          value={values.notes}
          onChange={(e) => set("notes", e.target.value)}
          rows={3}
          placeholder="One per line — leave blank if there's nothing to add"
          className={inputClass}
        />
      </div>

      <div>
        <label className={labelClass}>Signatory name</label>
        <input
          value={values.signatoryName}
          onChange={(e) => set("signatoryName", e.target.value)}
          placeholder="e.g. Eng. Mohammad Abu Eisa"
          className={inputClass}
        />
      </div>

      <StampToggle checked={values.showStamp} onChange={(v) => set("showStamp", v)} />

      <button
        type="submit"
        disabled={loading}
        className="flex items-center justify-center gap-2 rounded-md bg-[var(--sec-blue)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--sec-blue-deep)] disabled:opacity-50"
      >
        {loading ? <Loader2 size={18} className="animate-spin" /> : mode === "create" ? "Save voucher" : "Save changes"}
      </button>
    </form>
  );
}
