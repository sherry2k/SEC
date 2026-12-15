export type ReceiptVoucherItemDraft = {
  key: string;
  itemDate: string;
  description: string;
  amount: string;
};

export function emptyReceiptItem(): ReceiptVoucherItemDraft {
  return {
    key: `rv-item-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    itemDate: "",
    description: "",
    amount: "",
  };
}

export type ReceiptVoucherFormValues = {
  issueDate: string;
  // Edit mode only: the document's reference number, editable (unique per type).
  documentNo?: string;
  toName: string;
  project: string;
  location: string;
  projectId: string; // "" = not linked to a project
  // Set from context (the Account Project a document is created under),
  // same pattern as QuotationFormValues.accountProjectId — never picked
  // manually in the form, just carried through from the "New receipt
  // voucher" link's ?accountProjectId= query param.
  accountProjectId: string;
  // Which Tax Invoice/Invoice (on the same project) this voucher's amount
  // is being collected against — "" = not linked. Kept as two plain
  // strings rather than a nullable object so they round-trip through the
  // form's JSON body (and back out of it on PATCH) the same way every
  // other field here does.
  linkedDocumentType: "" | "tax_invoice" | "invoice";
  linkedDocumentId: string;
  vatRatePercent: number;
  signatoryName: string;
  showStamp: boolean;
  notes: string;
  items: ReceiptVoucherItemDraft[];
};

function todayFormatted(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
}

export function defaultReceiptVoucherValues(): ReceiptVoucherFormValues {
  return {
    issueDate: todayFormatted(),
    toName: "",
    project: "",
    location: "Abu Dhabi - UAE",
    projectId: "",
    accountProjectId: "",
    linkedDocumentType: "",
    linkedDocumentId: "",
    vatRatePercent: 5,
    signatoryName: "Eng. Mohammad Abu Eisa",
    showStamp: false,
    notes: "",
    items: [emptyReceiptItem()],
  };
}
