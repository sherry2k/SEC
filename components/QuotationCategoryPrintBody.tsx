import { BANK_DETAILS } from "@/lib/company";
import type { PrintableQuotation } from "@/components/QuotationPrintBody";
import {
  DEFAULT_DOWN_PAYMENT_LABEL,
  QUOTATION_CATEGORY_BALANCE_LABELS,
  type QuotationCategory,
} from "@/lib/quotation-category-constants";

function Blank({ width = "w-48" }: { width?: string }) {
  return <span className={`inline-block border-b border-[var(--sec-ink)] ${width}`}>&nbsp;</span>;
}

function money(n: number) {
  return n.toLocaleString(undefined, { minimumFractionDigits: 2 });
}

const linesOf = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);

// Scope of Services supports an optional two-level structure: a line like
// "1.1  Site Survey and As-Built Architectural Drawings" (digit.digit) is a
// bold sub-heading, and the numbered lines under it ("1.  Conduct a
// comprehensive...") restart their own numbered list, stripped of their
// typed-in number since the <ol> adds it automatically. A template with no
// sub-headings (Permit, BOC, CBC, Work Permit) has no lines matching either
// pattern, so every line falls into one single top-level list — identical
// to the old flat behavior, nothing to change for those.
type ScopeBlock = { type: "heading"; text: string } | { type: "items"; items: string[] };
function parseScopeBlocks(text: string): ScopeBlock[] {
  const blocks: ScopeBlock[] = [];
  for (const line of linesOf(text)) {
    if (/^\d+\.\d+\s+.+/.test(line)) {
      blocks.push({ type: "heading", text: line });
      continue;
    }
    const itemMatch = line.match(/^\d+\.\s+(.+)$/);
    const itemText = itemMatch ? itemMatch[1] : line;
    const last = blocks[blocks.length - 1];
    if (last && last.type === "items") {
      last.items.push(itemText);
    } else {
      blocks.push({ type: "items", items: [itemText] });
    }
  }
  return blocks;
}

// Every section heading below carries "break-after-avoid" alongside
// "break-inside-avoid". break-inside-avoid alone only stops the heading's
// OWN content from splitting across a page break — a single-line heading
// has nothing to split, so it did nothing on its own. break-after-avoid is
// what actually stops Chromium's print engine from placing a page break
// right after the heading, which is what stranded "3 Exclusions and
// Limitations" and "6 Commercial Summary and Payment Schedule" alone at
// the bottom of a page with their content pushed onto the next one.

// The category-based (BOC/CBC/Permit/Work Permit) layout — fixed
// sections copied from that category's template at creation time, plus
// editable prices, rendered into a Commercial Summary & Payment Schedule
// table computed automatically rather than typed by hand.
export default function QuotationCategoryPrintBody({ quotation }: { quotation: PrintableQuotation }) {
  const vat = quotation.vatRatePercent / 100;
  const scopeFee = quotation.scopeFeeExclVat;
  const downPayment = Math.round((scopeFee / 2) * 100) / 100;
  const balance = scopeFee - downPayment;
  const createdDateLabel = quotation.createdAt.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });

  // Row wording is editable per document (downPaymentLabel/balanceLabel on
  // the quotation itself) — falls back to the category's standing default
  // for any quotation saved before these fields existed, or left blank.
  const downPaymentLabel = quotation.downPaymentLabel || DEFAULT_DOWN_PAYMENT_LABEL;
  const balanceLabel =
    quotation.balanceLabel ||
    QUOTATION_CATEGORY_BALANCE_LABELS[quotation.category as QuotationCategory] ||
    QUOTATION_CATEGORY_BALANCE_LABELS.permit;

  type SummaryRow = { label: string; feeExclVat: number };
  // Split into two blocks instead of one interleaved table: 6.1 is what
  // SEC itself earns (the down payment + balance on the consultancy fee),
  // 6.2 is what passes straight through to government authorities. Same
  // figures as before, just grouped so the two are easy to tell apart.
  const consultantFeeRows: SummaryRow[] = [
    { label: downPaymentLabel, feeExclVat: downPayment },
    { label: balanceLabel, feeExclVat: balance },
  ];
  const consultantFeeTotal = consultantFeeRows.reduce((sum, r) => sum + r.feeExclVat, 0);
  const governmentFeeRows: SummaryRow[] = quotation.mandatoryFees.map((f) => ({ label: f.name, feeExclVat: f.price }));
  const governmentFeeTotal = governmentFeeRows.reduce((sum, r) => sum + r.feeExclVat, 0);
  const requiredTotal = consultantFeeTotal + governmentFeeTotal;
  const optionalRows: SummaryRow[] = quotation.optionalServices.map((f) => ({ label: f.name, feeExclVat: f.price }));
  const optionalTotal = optionalRows.reduce((sum, r) => sum + r.feeExclVat, 0);

  return (
    <>
      <div className="mt-6 text-center">
        <h1 className="text-xl font-bold text-[var(--sec-ink)]">{quotation.title}</h1>
        {quotation.subtitle && <p className="mt-1 text-sm font-medium text-[var(--sec-blue)]">{quotation.subtitle}</p>}
      </div>

      <table className="mt-6 w-full border-collapse text-sm">
        <tbody>
          {[
            ["Attention", quotation.attention],
            ["Client", quotation.clientName],
            ["Project", quotation.projectDescription],
            ["Location", quotation.location],
          ]
            .filter(([, v]) => v)
            .map(([label, value]) => (
              <tr key={label} className="border border-[var(--sec-line)]">
                <td className="w-48 border border-[var(--sec-line)] bg-[#DCE6F0] px-3 py-2 font-semibold">{label}</td>
                <td className="border border-[var(--sec-line)] px-3 py-2">{value}</td>
              </tr>
            ))}
        </tbody>
      </table>

      {quotation.attention && <p className="mt-5 text-sm">Dear {quotation.attention},</p>}
      {linesOf(quotation.intro).map((line, i) => (
        <p key={i} className={`text-sm text-[var(--sec-ink)] ${i === 0 ? "mt-2" : "mt-3"}`}>
          {line}
        </p>
      ))}

      <h2 className="mt-8 break-inside-avoid break-after-avoid text-base font-bold text-[var(--sec-blue)]">1 Scope of Services</h2>
      {parseScopeBlocks(quotation.scopeItemsText).map((block, bi) =>
        block.type === "heading" ? (
          <p key={bi} className="mt-4 break-inside-avoid break-after-avoid text-sm font-bold text-[var(--sec-ink)]">
            {block.text}
          </p>
        ) : (
          <ol key={bi} className="mt-2 list-decimal space-y-1 pl-5 text-sm">
            {block.items.map((item, ii) => (
              <li key={ii}>{item}</li>
            ))}
          </ol>
        )
      )}
      <p className="mt-3 text-sm font-bold">
        Professional Consultancy Fee: AED {money(scopeFee)} + {quotation.vatRatePercent}% VAT = AED {money(scopeFee * (1 + vat))} including VAT.
      </p>

      <h2 className="mt-8 break-inside-avoid break-after-avoid text-base font-bold text-[var(--sec-blue)]">2 Mandatory Authority Fees</h2>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
        {quotation.mandatoryFees.map((f, i) => (
          <li key={i}>
            {f.name}: AED {money(f.price)} + VAT{f.note ? `, ${f.note}` : ""}.
          </li>
        ))}
      </ol>

      <h2 className="mt-8 break-inside-avoid break-after-avoid text-base font-bold text-[var(--sec-blue)]">3 Exclusions and Limitations</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
        {linesOf(quotation.exclusionsText).map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>

      {quotation.notes && (
        <>
          <h2 className="mt-8 break-inside-avoid break-after-avoid text-base font-bold text-[var(--sec-blue)]">Notes</h2>
          {linesOf(quotation.notes).map((line, i) => (
            <p key={i} className={`text-sm text-[var(--sec-ink)] ${i === 0 ? "mt-2" : "mt-1"}`}>
              {line}
            </p>
          ))}
        </>
      )}

      {quotation.optionalServices.length > 0 && (
        <>
          <h2 className="mt-8 break-inside-avoid break-after-avoid text-base font-bold text-[var(--sec-blue)]">4 Optional Additional Services If Required</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
            {quotation.optionalServices.map((f, i) => (
              <li key={i}>
                {f.name}: AED {money(f.price)} + VAT{f.note ? `, ${f.note}` : ""}.
              </li>
            ))}
          </ol>
        </>
      )}

      <h2 className="mt-8 break-inside-avoid break-after-avoid text-base font-bold text-[var(--sec-blue)]">5 Commercial Terms</h2>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
        {linesOf(quotation.commercialConditions).map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ol>

      {/* The form's "Commercial Summary preview" toggle sets
          showCommercialSummary and saves it, but this section never
          actually checked that field before — it always printed
          regardless of the toggle. Gating the whole block on it is the
          fix. */}
      {quotation.showCommercialSummary && (
        <>
      <h2 className="mt-8 break-inside-avoid break-after-avoid text-base font-bold text-[var(--sec-blue)]">6 Commercial Summary and Payment Schedule</h2>

      <h3 className="mt-4 break-inside-avoid break-after-avoid text-sm font-bold text-[var(--sec-ink)]">6.1 Consultant Fee Schedule</h3>
      <table className="mt-2 w-full border-collapse text-sm">
        <thead>
          <tr className="bg-[var(--sec-blue-deep)] text-white">
            <th className="border border-[var(--sec-blue-deep)] px-2 py-2 text-left">No.</th>
            <th className="border border-[var(--sec-blue-deep)] px-2 py-2 text-left">Payment Trigger</th>
            <th className="border border-[var(--sec-blue-deep)] px-2 py-2 text-right">Fee Excl. VAT</th>
            <th className="border border-[var(--sec-blue-deep)] px-2 py-2 text-right">Total Incl. VAT</th>
          </tr>
        </thead>
        <tbody>
          {consultantFeeRows.map((row, i) => (
            <tr key={i}>
              <td className="border border-[var(--sec-line)] px-2 py-1.5">{i + 1}</td>
              <td className="border border-[var(--sec-line)] px-2 py-1.5">{row.label}</td>
              <td className="border border-[var(--sec-line)] px-2 py-1.5 text-right">AED {money(row.feeExclVat)}</td>
              <td className="border border-[var(--sec-line)] px-2 py-1.5 text-right">AED {money(row.feeExclVat * (1 + vat))}</td>
            </tr>
          ))}
          <tr className="bg-[var(--sec-bg)] font-bold">
            <td className="border border-[var(--sec-line)] px-2 py-1.5" colSpan={2}>
              Total Consultant Fee
            </td>
            <td className="border border-[var(--sec-line)] px-2 py-1.5 text-right">AED {money(consultantFeeTotal)}</td>
            <td className="border border-[var(--sec-line)] px-2 py-1.5 text-right">AED {money(consultantFeeTotal * (1 + vat))}</td>
          </tr>
        </tbody>
      </table>

      {governmentFeeRows.length > 0 && (
        <>
          <h3 className="mt-6 break-inside-avoid break-after-avoid text-sm font-bold text-[var(--sec-ink)]">6.2 Government / Authority Fee Schedule</h3>
          <table className="mt-2 w-full border-collapse text-sm">
            <thead>
              <tr className="bg-[var(--sec-blue-deep)] text-white">
                <th className="border border-[var(--sec-blue-deep)] px-2 py-2 text-left">No.</th>
                <th className="border border-[var(--sec-blue-deep)] px-2 py-2 text-left">Authority Fee</th>
                <th className="border border-[var(--sec-blue-deep)] px-2 py-2 text-right">Fee Excl. VAT</th>
                <th className="border border-[var(--sec-blue-deep)] px-2 py-2 text-right">Total Incl. VAT</th>
              </tr>
            </thead>
            <tbody>
              {governmentFeeRows.map((row, i) => (
                <tr key={i}>
                  <td className="border border-[var(--sec-line)] px-2 py-1.5">{i + 1}</td>
                  <td className="border border-[var(--sec-line)] px-2 py-1.5">{row.label}</td>
                  <td className="border border-[var(--sec-line)] px-2 py-1.5 text-right">AED {money(row.feeExclVat)}</td>
                  <td className="border border-[var(--sec-line)] px-2 py-1.5 text-right">AED {money(row.feeExclVat * (1 + vat))}</td>
                </tr>
              ))}
              <tr className="bg-[var(--sec-bg)] font-bold">
                <td className="border border-[var(--sec-line)] px-2 py-1.5" colSpan={2}>
                  Total Government Fees
                </td>
                <td className="border border-[var(--sec-line)] px-2 py-1.5 text-right">AED {money(governmentFeeTotal)}</td>
                <td className="border border-[var(--sec-line)] px-2 py-1.5 text-right">AED {money(governmentFeeTotal * (1 + vat))}</td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      <table className="mt-3 w-full border-collapse text-sm">
        <tbody>
          <tr className="bg-[#DCE6F0] font-bold">
            <td className="border border-[var(--sec-blue-deep)] px-2 py-2" colSpan={2}>
              Grand Total Required Payments
            </td>
            <td className="border border-[var(--sec-blue-deep)] px-2 py-2 text-right">AED {money(requiredTotal)}</td>
            <td className="border border-[var(--sec-blue-deep)] px-2 py-2 text-right">AED {money(requiredTotal * (1 + vat))}</td>
          </tr>
        </tbody>
      </table>

      {optionalRows.length > 0 && (
        <>
          <h3 className="mt-6 break-inside-avoid break-after-avoid text-sm font-bold text-[var(--sec-ink)]">6.3 Optional Additional Services</h3>
          <table className="mt-2 w-full border-collapse text-sm">
            <thead>
              <tr className="bg-[var(--sec-blue-deep)] text-white">
                <th className="border border-[var(--sec-blue-deep)] px-2 py-2 text-left">No.</th>
                <th className="border border-[var(--sec-blue-deep)] px-2 py-2 text-left">Service</th>
                <th className="border border-[var(--sec-blue-deep)] px-2 py-2 text-right">Fee Excl. VAT</th>
                <th className="border border-[var(--sec-blue-deep)] px-2 py-2 text-right">Total Incl. VAT</th>
              </tr>
            </thead>
            <tbody>
              {optionalRows.map((row, i) => (
                <tr key={i}>
                  <td className="border border-[var(--sec-line)] px-2 py-1.5">{i + 1}</td>
                  <td className="border border-[var(--sec-line)] px-2 py-1.5">{row.label}</td>
                  <td className="border border-[var(--sec-line)] px-2 py-1.5 text-right">AED {money(row.feeExclVat)}</td>
                  <td className="border border-[var(--sec-line)] px-2 py-1.5 text-right">AED {money(row.feeExclVat * (1 + vat))}</td>
                </tr>
              ))}
              <tr className="bg-[var(--sec-bg)] font-bold">
                <td className="border border-[var(--sec-line)] px-2 py-1.5" colSpan={2}>
                  Total Optional Services
                </td>
                <td className="border border-[var(--sec-line)] px-2 py-1.5 text-right">AED {money(optionalTotal)}</td>
                <td className="border border-[var(--sec-line)] px-2 py-1.5 text-right">AED {money(optionalTotal * (1 + vat))}</td>
              </tr>
              <tr className="font-bold">
                <td className="border border-[var(--sec-line)] px-2 py-1.5" colSpan={2}>
                  Potential Total Including All Optional Services
                </td>
                <td className="border border-[var(--sec-line)] px-2 py-1.5 text-right">AED {money(requiredTotal + optionalTotal)}</td>
                <td className="border border-[var(--sec-line)] px-2 py-1.5 text-right">AED {money((requiredTotal + optionalTotal) * (1 + vat))}</td>
              </tr>
            </tbody>
          </table>
        </>
      )}
      <p className="mt-2 text-xs italic text-[var(--sec-muted)]">
        Optional services apply only upon the Client&apos;s written instruction. No site supervision or site visit is included in this quotation.
      </p>
        </>
      )}

      <h2 className="mt-8 break-inside-avoid break-after-avoid text-base font-bold text-[var(--sec-blue)]">Bank Account and Client Acceptance</h2>
      {quotation.acceptanceNote && <p className="mt-1 text-sm">{quotation.acceptanceNote}</p>}

      <p className="mt-4 text-sm font-bold underline">Bank Account Details</p>
      <div className="text-sm">
        <p>Account Name: {BANK_DETAILS.accountName}</p>
        <p>Bank Name: {BANK_DETAILS.bankName}</p>
        <p>Account Number: {BANK_DETAILS.accountNumber}</p>
        <p>IBAN: {BANK_DETAILS.iban}</p>
        <p>Currency: {BANK_DETAILS.currency}</p>
      </div>

      {/* Client Confirmation text and the two signature blocks are wrapped
          as one break-inside-avoid unit so the printed document never
          splits the heading from its signature boxes again — if the whole
          block doesn't fit on the current page, it moves to the next page
          together instead of the heading being stranded alone. */}
      <div className="mt-6 break-inside-avoid text-sm">
        <p className="text-base font-bold">Client Confirmation</p>
        <p className="mt-1">
          We hereby confirm our acceptance of this quotation, including its scope, exclusions, commercial terms, authority fees,
          optional services, and payment schedule.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-8 sm:grid-cols-2">
          <div>
            <p className="bg-slate-100 px-2 py-1.5 font-semibold">For SOLID Engineering Consultancy</p>
            <div className="mt-4 space-y-4">
              <p>Authorized Signatory: {quotation.signatoryName || "Eng. Mohammad Abu Eisa"}</p>
              <p>
                Signature and Stamp: <Blank />
                {quotation.showStamp && <img src="/images/stamp.png" alt="Company stamp" className="mt-2 h-[120px] object-contain" />}
              </p>
              <p>Date: {createdDateLabel}</p>
            </div>
          </div>
          <div>
            <p className="bg-slate-100 px-2 py-1.5 font-semibold">For {quotation.clientName || "Client"}</p>
            <div className="mt-4 space-y-4">
              <p>
                Authorized Name: <Blank />
              </p>
              <p>
                Designation: <Blank />
              </p>
              <p>
                Signature and Stamp: <Blank />
              </p>
              <p>
                Date: <Blank width="w-32" />
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
