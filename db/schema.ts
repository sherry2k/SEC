import {
  pgTable,
  pgEnum,
  serial,
  text,
  varchar,
  integer,
  numeric,
  boolean,
  timestamp,
  date,
  uuid,
  primaryKey,
  unique,
  jsonb,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { ROLES, USER_STATUSES } from "@/lib/roles";
import { PROJECT_CATEGORIES, ITEM_STATUSES, PROJECT_STATUSES } from "@/lib/checklist";
import { LEAVE_TYPES, LEAVE_REQUEST_STATUSES } from "@/lib/leave";

export const userRoleEnum = pgEnum("user_role", ROLES);
export const userStatusEnum = pgEnum("user_status", USER_STATUSES);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  username: varchar("username", { length: 30 }).notNull().unique(),
  password: text("password").notNull(),
  role: userRoleEnum("role").notNull().default("staff"),
  // Job title shown under the person's name — free text ("Architectural
  // Engineer", "Structural Engineer") since titles vary and aren't
  // meaningfully tied to the account role.
  designation: text("designation"),
  // One-off exception to daily_report.submit's role gate (normally just
  // "staff") — lets a specific non-staff user (e.g. one Admin/Finance
  // person) submit daily reports too, without opening it to every user
  // who shares their role. See lib/permissions.ts.
  canSubmitDailyReport: boolean("can_submit_daily_report").notNull().default(false),
  status: userStatusEnum("status").notNull().default("pending"),
  approvedBy: integer("approved_by").references((): AnyPgColumn => users.id),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});


export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

// ---------------------------------------------------------------------------
// Projects — category/checklist tree (framework doc Section 3)
// ---------------------------------------------------------------------------

export const projectCategoryEnum = pgEnum("project_category", PROJECT_CATEGORIES);
export const itemStatusEnum = pgEnum("item_status", ITEM_STATUSES);
export const projectStatusEnum = pgEnum("project_status", PROJECT_STATUSES);

// One counter per document prefix per year — used for project codes now,
// and quotation/invoice numbers once the Finance phase starts.
export const documentSequences = pgTable(
  "document_sequences",
  {
    prefix: text("prefix").notNull(),
    year: integer("year").notNull(),
    nextNumber: integer("next_number").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.prefix, t.year] })]
);

export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectCode: text("project_code").notNull().unique(),
  name: text("name").notNull(),
  clientName: text("client_name"),
  buildingName: text("building_name"),
  unitNo: text("unit_no"),
  plotNo: text("plot_no"),
  // The real-world reference issued by the municipality — entered by
  // staff, unrelated to our own auto-generated projectCode above.
  municipalityNo: text("municipality_no"),
  location: text("location"),
  status: projectStatusEnum("status").notNull().default("active"),
  notes: text("notes"),
  // Who owns this project day to day — separate from createdBy/updatedBy,
  // which track who touched the record, not who's accountable for the work.
  responsibleId: integer("responsible_id").references(() => users.id),
  // Frozen at the moment a project is marked Completed — stays correct as
  // the record of who actually finished it even if Responsible is later
  // reassigned to someone else for follow-up work.
  completedBy: integer("completed_by").references(() => users.id),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  // Remembered per project since the Statement of Account is generated
  // fresh each time rather than saved as its own row — there's nowhere
  // else for this toggle's state to live.
  statementShowStamp: boolean("statement_show_stamp").notNull().default(false),
  // The Statement of Account's "Client Details" block — same idea as Tax
  // Invoice's own clientName/clientAddress/clientTrn (db/schema.ts's
  // taxInvoices table): editable specifically for this document, falling
  // back to clientName/location above when not set, so correcting how a
  // client's name/address/TRN reads on the SOA never touches the
  // project's own record or any other document issued against it.
  statementClientName: text("statement_client_name"),
  statementClientAddress: text("statement_client_address"),
  statementClientTrn: text("statement_client_trn"),
  // The Statement of Account's own document number (SEC/SOA/<year>/<nnnn>),
  // assigned once via nextDocumentCode("SOA") the first time the statement
  // is viewed/printed for this project, then reused every time after —
  // same "nowhere else to live" reasoning as statementShowStamp above,
  // since there's no separate saved row for a Statement of Account. Not to
  // be confused with municipalityNo, which is a real-world approval
  // reference entered by staff, unrelated to this document numbering.
  soaNo: text("soa_no"),
  // The project's quoted value, entered directly on the project (separate
  // from any linked Quotation document) — what the Dashboard's "Quoted
  // value" figure sums across every project.
  totalAmount: numeric("total_amount", { precision: 12, scale: 2 }),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// A general-purpose audit trail — scoped to Projects today, but the shape
// (actor, optional related project, a short action code, a human-readable
// target name, free-text details) works unchanged for Users or Finance
// events later without a schema change.
export const activityLog = pgTable("activity_log", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  targetName: text("target_name").notNull(),
  details: text("details"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// The seed tree: BOC / CBC / Permit / Work Permit / Contractor, each with
// its checklist items. Some items (Contractor → Inspection) have their own
// children via parentId — a self-reference, so the tree can go one level
// deeper wherever it needs to without a schema change.
export const checklistTemplates = pgTable("checklist_templates", {
  id: serial("id").primaryKey(),
  category: projectCategoryEnum("category").notNull(),
  parentId: integer("parent_id").references((): AnyPgColumn => checklistTemplates.id),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

// A project can be linked to more than one category (framework doc 3.3) —
// and, as of its own "id" primary key below, more than once to the SAME
// category: a project occasionally needs two independent BOC submissions
// (or two of any other category), each with its own fresh checklist, its
// own note, its own status. (projectId, category) used to be the primary
// key, which capped a project at one link per category; "id" replaces
// that so duplicates are just another row, ordered by addedAt so repeated
// links display in the order they were added ("BOC", "BOC (2)", ...).
export const projectCategories = pgTable("project_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  category: projectCategoryEnum("category").notNull(),
  // Free-text note tied to this specific category link — e.g. the
  // assigned contractor's name under Contractor, or the archive
  // submission's own project number under Archives. Generic column;
  // which categories show a field for it is a UI-level decision.
  note: text("note"),
  addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
});

// The working copy: one row per template item, copied onto the project when
// its category is added. This is what staff actually update day to day.
export const projectChecklistItems = pgTable("project_checklist_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  // Nullable now: a template-based item has one; a custom item added by
  // staff for just this project has customName instead. category and
  // sortOrder are stored directly on every item (not just derived via the
  // template join) so custom items — which have no template — still group
  // and sort correctly.
  templateId: integer("template_id").references(() => checklistTemplates.id),
  customName: text("custom_name"),
  category: projectCategoryEnum("category").notNull(),
  // Which specific link this item belongs to — needed now that a project
  // can have more than one link for the same category: "category" alone
  // can no longer tell two BOC instances' items apart. Nullable only so
  // the column can be added before the one-time migration backfills it
  // from the (then still unique) projectId+category pairing; every item
  // from here on sets it. onDelete cascade: removing a category link
  // removes its own checklist items with it, same as before.
  categoryLinkId: uuid("category_link_id").references(() => projectCategories.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").notNull().default(0),
  parentItemId: uuid("parent_item_id").references((): AnyPgColumn => projectChecklistItems.id),
  status: itemStatusEnum("status").notNull().default("not_started"),
  // The one field this needs — "days in current status" comes free from
  // updatedAt below, no separate field required for that.
  dueDate: date("due_date", { mode: "date" }),
  remarks: text("remarks"),
  fileUrl: text("file_url"),
  // Submitting is the real staff action worth crediting — approval itself
  // is the municipality's decision, not something a staff member does, so
  // there's no "approvedBy" here on purpose. submittedBy/At update every
  // time the item re-enters "submitted" (e.g. after a resubmission) and
  // otherwise persist as history even if the item is later approved or
  // rejected. approvedAt is just a date, not a person's credit.
  submittedBy: integer("submitted_by").references(() => users.id),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// A running thread, not a single overwritable box — every time feedback
// comes back from an authority, that's a new dated entry, not a
// replacement of the last one.
export const checklistItemComments = pgTable("checklist_item_comments", {
  id: uuid("id").primaryKey().defaultRandom(),
  itemId: uuid("item_id")
    .notNull()
    .references(() => projectChecklistItems.id, { onDelete: "cascade" }),
  userId: integer("user_id").references(() => users.id),
  comment: text("comment").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// A client can have more than one Account Project (e.g. one nursery with a
// separate project for its commercial tower fit-out, another for an ADCD
// approval, another for BOC + CBC) — this is the shared record for their
// name/address/TRN/contact info so it's entered once instead of retyped
// into every Account Project. Browsing "every project for this client"
// reads from here (accountProjects.clientId); nothing financial lives on
// this table — each Account Project keeps its own fully separate
// quotations/invoices/receipt vouchers/statement of account, unchanged.
export const clients = pgTable("clients", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  address: text("address"),
  trn: text("trn"),
  contactInfo: text("contact_info"),
  notes: text("notes"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const accountProjects = pgTable("account_projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Nullable so this stays optional for any Account Project created before
  // Clients existed (the migration backfills it for every one of those) —
  // every new project sets it going forward. Kept alongside clientName
  // below, never replacing it: clientName is frozen at the moment a
  // project is created (or its client is changed), same as how a
  // quotation/invoice freezes its own client name, so existing documents
  // never silently change if someone later fixes a typo on the Client
  // record.
  clientId: uuid("client_id").references(() => clients.id),
  clientName: text("client_name").notNull(),
  location: text("location"),
  projectDetails: text("project_details"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  // Same lazy-assigned document number as projects.soaNo — Account
  // Projects get their own Statement of Account (lib/account-project-statement.ts),
  // which shares the "SOA" sequence (lib/sequences.ts) with the legacy
  // Projects one, so numbers stay unique app-wide regardless of which
  // table a given statement came from.
  soaNo: text("soa_no"),
  // Same Statement of Account "Client Details" override as projects.
  // statementClientName/Address/Trn — see that comment.
  statementClientName: text("statement_client_name"),
  statementClientAddress: text("statement_client_address"),
  statementClientTrn: text("statement_client_trn"),
  // Same category vocabulary as the main Projects module (lib/checklist.ts's
  // PROJECT_CATEGORIES), minus whichever ones ACCOUNT_PROJECT_CATEGORIES
  // excludes (currently "new_project", "enoc", "itc" — Projects-module-only
  // for now). An Account Project can belong to more than one category
  // (e.g. both BOC and CBC),
  // so this is a Postgres text array rather than a single column. No
  // DB-level enum/FK: each element is validated against
  // ACCOUNT_PROJECT_CATEGORIES in the API routes, same approach as every
  // other free-text-with-an-allowed-list column here.
  categories: text("categories").array(),
});


// ---------------------------------------------------------------------------
// Finance — Quotations (framework doc Section 4, refined against SEC's real
// quotation format)
// ---------------------------------------------------------------------------

export const quotations = pgTable("quotations", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Optional — links this quotation to a project so its value counts
  // toward that project's financial summary and Statement of Account.
  quotationNo: text("quotation_no").notNull().unique(),
  title: text("title").notNull().default("Technical and Commercial Proposal"),
  subtitle: text("subtitle"),
  attention: text("attention"),
  clientName: text("client_name"),
  projectDescription: text("project_description"),
  location: text("location"),
  buildingConfig: text("building_config"),
  projectId: uuid("project_id").references(() => projects.id),
  accountProjectId: uuid("account_project_id").references(() => accountProjects.id),
  vatRatePercent: numeric("vat_rate_percent", { precision: 5, scale: 2 }).notNull().default("5"),
  intro: text("intro"),
  paymentTerms: text("payment_terms"),
  commercialConditions: text("commercial_conditions"),
  // A free-form area for whatever's specific to one quotation — separate
  // from the standing commercial conditions above.
  notes: text("notes"),
  // Category-template fields — set when a quotation is started from a
  // quotationCategoryTemplates row (e.g. "permit") so its standing
  // scope/exclusions/acceptance text is pre-filled and editable per
  // document, same pattern as intro/paymentTerms/commercialConditions
  // above, just for the authority-fee quotation format specifically.
  category: text("category"),
  scopeItemsText: text("scope_items_text"),
  scopeFeeExclVat: numeric("scope_fee_excl_vat", { precision: 12, scale: 2 }),
  exclusionsText: text("exclusions_text"),
  acceptanceNote: text("acceptance_note"),
  // Commercial Summary and Payment Schedule row wording — pre-filled from
  // the category's default trigger text (see
  // QUOTATION_CATEGORY_PAYMENT_LABELS in quotation-category-constants.ts)
  // but freely editable per document, same pattern as scopeItemsText etc.
  // above. Amounts stay auto-calculated (50/50 split + fee prices) — only
  // the row labels are stored here.
  downPaymentLabel: text("down_payment_label"),
  balanceLabel: text("balance_label"),
  // Toggle, on by default — the Commercial Summary and Payment Schedule
  // table (category-format quotations only) can be switched off per
  // document for a client who only wants the itemized sections. Same
  // pattern as showStamp below.
  showCommercialSummary: boolean("show_commercial_summary").notNull().default(true),
  signatoryName: text("signatory_name"),
  // Toggle, off by default — the stamp only appears on the printed page
  // when explicitly turned on for that document.
  showStamp: boolean("show_stamp").notNull().default(false),
  signatoryTitle: text("signatory_title"),
  status: text("status").notNull().default("draft"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// VAT amount and totals are never stored — always derived from feeExclVat and
// the parent quotation's vatRatePercent, so changing the VAT rate later never
// leaves a stale total sitting in the database.
export const quotationItems = pgTable("quotation_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  quotationId: uuid("quotation_id")
    .notNull()
    .references(() => quotations.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").notNull().default(0),
  description: text("description").notNull(),
  classification: text("classification"),
  feeExclVat: numeric("fee_excl_vat", { precision: 12, scale: 2 }).notNull(),
  scopeOfWork: text("scope_of_work"),
  duration: text("duration"),
  note: text("note"),
  // A section heading this line item belongs under (e.g. "Mandatory
  // Authority Fees", "Optional Services") — null for a plain flat line
  // item outside the category-template format.
  section: text("section"),
});

// One row per quotation category (e.g. "permit") holding the standing
// text a new quotation of that category starts from — mirrors the
// Quotation's own intro/paymentTerms/commercialConditions pattern, just
// scoped per category instead of being one fixed default.
export const quotationCategoryTemplates = pgTable("quotation_category_templates", {
  category: text("category").primaryKey(),
  title: text("title").notNull(),
  subtitle: text("subtitle"),
  intro: text("intro"),
  scopeItemsText: text("scope_items_text"),
  defaultScopeFeeExclVat: numeric("default_scope_fee_excl_vat", { precision: 12, scale: 2 }),
  // Each item: { name, defaultPrice, note }
  mandatoryFeeItems: jsonb("mandatory_fee_items").notNull().default([]),
  exclusionsText: text("exclusions_text"),
  optionalServiceItems: jsonb("optional_service_items").notNull().default([]),
  commercialTermsText: text("commercial_terms_text"),
  acceptanceNote: text("acceptance_note"),
  // Standing "Notes" content for this category (e.g. the conditional
  // extra-fee and site-supervision-payment notes on Permit (Addition)) —
  // printed as its own unnumbered section right after "Exclusions and
  // Limitations", carried into the quotation's own `notes` column at
  // creation time same as scopeItemsText/exclusionsText above.
  notesText: text("notes_text"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Finance — Performa Invoices (a distinct document from Quotations: a
// pre-payment bill sent to a client, matching SEC's real "PERFORMA INVOICE"
// format — customer + project + a simple item list + one VAT line + total)
// ---------------------------------------------------------------------------

export const performaInvoices = pgTable("performa_invoices", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").references(() => projects.id),
  accountProjectId: uuid("account_project_id").references(() => accountProjects.id),
  invoiceNo: text("invoice_no").notNull().unique(),
  issueDate: text("issue_date").notNull(),
  customerName: text("customer_name"),
  project: text("project"),
  customerAddress: text("customer_address"),
  notes: text("notes"),
  vatRatePercent: numeric("vat_rate_percent", { precision: 5, scale: 2 }).notNull().default("5"),
  signatoryName: text("signatory_name"),
  // Toggle, off by default — the stamp only appears on the printed page
  // when explicitly turned on for that document.
  showStamp: boolean("show_stamp").notNull().default(false),
  status: text("status").notNull().default("draft"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const performaInvoiceItems = pgTable("performa_invoice_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => performaInvoices.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").notNull().default(0),
  itemDate: text("item_date"),
  description: text("description").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
});

// ---------------------------------------------------------------------------
// Finance — Tax Invoices. Same document family as Performa Invoice, but a
// tax invoice needs each client's TRN (Tax Registration Number) recorded —
// SEC's own TRN is fixed (lib/company.ts), the client's varies and is
// editable per invoice, since it isn't stored anywhere else yet.
// ---------------------------------------------------------------------------

export const taxInvoices = pgTable("tax_invoices", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").references(() => projects.id),
  accountProjectId: uuid("account_project_id").references(() => accountProjects.id),
  invoiceNo: text("invoice_no").notNull().unique(),
  issueDate: text("issue_date").notNull(),
  clientName: text("client_name"),
  // Same free-text "Project" field as Invoice/Performa Invoice/Receipt
  // Voucher (their own `project` column) — a one-line note of which job
  // this tax invoice is for, independent of the linked Account Project's
  // own name/details.
  project: text("project"),
  clientAddress: text("client_address"),
  clientTrn: text("client_trn"),
  vatRatePercent: numeric("vat_rate_percent", { precision: 5, scale: 2 }).notNull().default("5"),
  signatoryName: text("signatory_name"),
  notes: text("notes"),
  // Toggle, off by default — the stamp only appears on the printed page
  // when explicitly turned on for that document.
  showStamp: boolean("show_stamp").notNull().default(false),
  status: text("status").notNull().default("draft"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Unlike Performa Invoice, the tax invoice's real-world format shows a date
// per line item, so itemDate is displayed here rather than just stored.
export const taxInvoiceItems = pgTable("tax_invoice_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => taxInvoices.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").notNull().default(0),
  itemDate: text("item_date"),
  description: text("description").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
});

// ---------------------------------------------------------------------------
// Attendance — self check-in/out for Staff, visible only to Admin/Master
// admin. One row per person per calendar day (UAE local date).
// ---------------------------------------------------------------------------

export const attendanceRecords = pgTable(
  "attendance_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    date: date("date", { mode: "date" }).notNull(),
    checkInAt: timestamp("check_in_at", { withTimezone: true }),
    checkOutAt: timestamp("check_out_at", { withTimezone: true }),
    // Flexible 1-hour lunch break — no fixed slot, staff tap "Start Lunch"
    // whenever they actually leave and "End Lunch" when back. Both null
    // until used; a day with neither set keeps its full checkin->checkout
    // span (lib/attendance.ts's netWorkedMs), same as before this existed.
    lunchOutAt: timestamp("lunch_out_at", { withTimezone: true }),
    lunchInAt: timestamp("lunch_in_at", { withTimezone: true }),
    // Who created/last touched this row — a self check-in, or an Admin's
    // manual correction for a day someone forgot to check in.
    createdBy: integer("created_by").references(() => users.id),
    updatedBy: integer("updated_by").references(() => users.id),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.userId, t.date)]
);

// ---------------------------------------------------------------------------
// Finance — Receipt Vouchers. Same INV numbering sequence as Tax Invoice —
// both were planned from the start to share one counter (along with a
// future Tax Invoice IN), since they're all variants of the same "money
// changed hands" document family.
// ---------------------------------------------------------------------------

export const receiptVouchers = pgTable("receipt_vouchers", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").references(() => projects.id),
  accountProjectId: uuid("account_project_id").references(() => accountProjects.id),
  voucherNo: text("voucher_no").notNull().unique(),
  issueDate: text("issue_date").notNull(),
  toName: text("to_name"),
  project: text("project"),
  location: text("location"),
  // Optional link to the specific Tax Invoice or Invoice this voucher's
  // amount is being collected against — "tax_invoice" | "invoice", or
  // null when not linked. No DB-level FK since it can point into either
  // table depending on linkedDocumentType; validated in the API routes
  // instead. One invoice per voucher (a voucher never fans out to more
  // than one), but one invoice can have several vouchers against it
  // (partial payments), same as real-world collection.
  linkedDocumentType: text("linked_document_type"),
  linkedDocumentId: uuid("linked_document_id"),
  vatRatePercent: numeric("vat_rate_percent", { precision: 5, scale: 2 }).notNull().default("5"),
  signatoryName: text("signatory_name"),
  // Toggle, off by default — the stamp only appears on the printed page
  // when explicitly turned on for that document.
  showStamp: boolean("show_stamp").notNull().default(false),
  notes: text("notes"),
  status: text("status").notNull().default("draft"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const receiptVoucherItems = pgTable("receipt_voucher_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  voucherId: uuid("voucher_id")
    .notNull()
    .references(() => receiptVouchers.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").notNull().default(0),
  itemDate: text("item_date"),
  description: text("description").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
});

// ---------------------------------------------------------------------------
// Finance — Invoice. Structurally the same shape as Performa Invoice, but
// it's a different real document: titled "Invoice" and on the shared INV
// numbering sequence with Tax Invoice and Receipt Voucher, not Performa
// Invoice's own separate PINV counter.
// ---------------------------------------------------------------------------

export const invoices = pgTable("invoices", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").references(() => projects.id),
  accountProjectId: uuid("account_project_id").references(() => accountProjects.id),
  invoiceNo: text("invoice_no").notNull().unique(),
  issueDate: text("issue_date").notNull(),
  customerName: text("customer_name"),
  project: text("project"),
  customerAddress: text("customer_address"),
  vatRatePercent: numeric("vat_rate_percent", { precision: 5, scale: 2 }).notNull().default("5"),
  signatoryName: text("signatory_name"),
  notes: text("notes"),
  // Toggle, off by default — the stamp only appears on the printed page
  // when explicitly turned on for that document.
  showStamp: boolean("show_stamp").notNull().default(false),
  status: text("status").notNull().default("draft"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const invoiceItems = pgTable("invoice_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoices.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").notNull().default(0),
  itemDate: text("item_date"),
  description: text("description").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
});

// ---------------------------------------------------------------------------
// Project attachments — drawings and other files (DWG, PDF, JPG) uploaded
// against a project, stored in Vercel Blob. Only the URL and metadata live
// here; the actual file bytes are on Blob's own storage.
// ---------------------------------------------------------------------------

export const projectAttachments = pgTable("project_attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  fileName: text("file_name").notNull(),
  fileUrl: text("file_url").notNull(),
  fileSizeBytes: integer("file_size_bytes").notNull(),
  contentType: text("content_type"),
  uploadedBy: integer("uploaded_by").references(() => users.id),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Daily work reports — one per staff member per calendar day. Hours are
// allocated across projects (or "general" work, projectId null) and must
// sum to that day's attendance total (rounded to the nearest 15 minutes)
// before it can be submitted. Only editable while it's still that day —
// see lib/daily-report.ts for the cutoff logic.
// ---------------------------------------------------------------------------

export const dailyWorkReports = pgTable(
  "daily_work_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    date: date("date", { mode: "date" }).notNull(),
    notes: text("notes"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.userId, t.date)]
);

export const dailyWorkReportEntries = pgTable("daily_work_report_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  reportId: uuid("report_id")
    .notNull()
    .references(() => dailyWorkReports.id, { onDelete: "cascade" }),
  // Null = "General / office work" — time not tied to one project.
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  hours: numeric("hours", { precision: 5, scale: 2 }).notNull(),
});

// ---------------------------------------------------------------------------
// Leave requests — staff self-service (Annual / Sick / Emergency / Unpaid),
// reviewed by Admin/Master admin. One shared reference sequence ("LV") with
// the other document families. totalDays is computed and frozen at submit
// time (working days Mon–Sat within the range), not recalculated later, so
// an approved letter's day count can't drift if the working-day rule ever
// changes down the line.
// ---------------------------------------------------------------------------

export const leaveTypeEnum = pgEnum("leave_type", LEAVE_TYPES);
export const leaveRequestStatusEnum = pgEnum("leave_request_status", LEAVE_REQUEST_STATUSES);

export const leaveRequests = pgTable("leave_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  leaveNo: text("leave_no").notNull().unique(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id),
  type: leaveTypeEnum("type").notNull(),
  startDate: date("start_date", { mode: "date" }).notNull(),
  endDate: date("end_date", { mode: "date" }).notNull(),
  totalDays: integer("total_days").notNull(),
  reason: text("reason"),
// Only set for Temporary Leave — "HH:MM" UAE local time. startDate and
  // endDate both hold the same single day for this type, and totalDays
  // stays 0 since a few hours off isn't a full working day absent.
  startTime: text("start_time"),
  endTime: text("end_time"),
  // Optional supporting document (e.g. a medical certificate for sick
  // leave) — same private-Blob pattern as project attachments.
  attachmentUrl: text("attachment_url"),
  attachmentFileName: text("attachment_file_name"),
  status: leaveRequestStatusEnum("status").notNull().default("pending"),
  reviewedBy: integer("reviewed_by").references(() => users.id),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewNote: text("review_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Office ledger — Income & Expenses (accounts/office-ledger). One row per
// entry, type "income" or "expense"; category is free text with suggested
// values offered in the UI, not an enum, so a new category needs no schema
// change.
// ---------------------------------------------------------------------------

export const officeLedgerEntries = pgTable("office_ledger_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  type: text("type").notNull(), // "income" | "expense"
  date: date("date", { mode: "date" }).notNull(),
  category: text("category").notNull(),
  description: text("description"),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Petty Cash — a separate, self-contained cash-box ledger for small daily
// office spend, deliberately NOT mixed into officeLedgerEntries above (per
// Sheraz: "fully independent — no overlap"). Two entry types: "deposit"
// (cash going INTO the box, e.g. a top-up from the bank — not an expense,
// just moving cash) and "expense" (cash actually spent — the real cost).
// The running balance (all-time deposits minus all-time expenses) is
// computed live in lib/petty-cash.ts, same live-computed pattern used
// elsewhere in this schema rather than a stored running total that could
// drift out of sync with the entries themselves.
// ---------------------------------------------------------------------------

export const pettyCashEntries = pgTable("petty_cash_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  type: text("type").notNull(), // "deposit" | "expense"
  date: date("date", { mode: "date" }).notNull(),
  // Required for "expense" (reuses office-ledger's EXPENSE_CATEGORY_SUGGESTIONS);
  // optional for "deposit" (e.g. "Bank Transfer", "Replenishment").
  category: text("category"),
  description: text("description"),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Vendors — third-party/subcontractor accounts (soil labs, survey
// companies, freelance work) and the payments made to them. This is
// "Option B" from the Third-Party Expenses design: each vendor keeps its
// own running payment history, and a payment can optionally be tagged to
// the Account Project it was paid for, rather than the expense being
// logged on the project directly.
// ---------------------------------------------------------------------------

export const vendors = pgTable("vendors", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  // Free-text, not an enum — e.g. "Soil Lab", "Survey", "Freelancer".
  category: text("category"),
  contactInfo: text("contact_info"),
  notes: text("notes"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const vendorPayments = pgTable("vendor_payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  vendorId: uuid("vendor_id")
    .notNull()
    .references(() => vendors.id, { onDelete: "cascade" }),
  // Optional — which job this payment is for. Deliberately accountProjectId,
  // not the legacy projectId — SEC has fully shifted to Account Projects.
  accountProjectId: uuid("account_project_id").references(() => accountProjects.id),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  paymentDate: text("payment_date").notNull(),
  description: text("description"),
  // "pending" | "paid" — same two-stage pattern as Salary Slips: only a
  // "paid" payment counts as an Office Ledger expense for its month,
  // matched against paymentDate the same way Salary Slips match payMonth
  // against issueDate (see lib/office-ledger.ts).
  status: text("status").notNull().default("pending"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Portal Credentials — usernames/passwords/links for official government,
// utility, telecom and banking portals. Admin + Master Admin only
// (permissions.ts "credentials.manage"), tighter than every other table in
// this file that Finance can also touch. passwordEnc is AES-256-GCM
// encrypted at rest (lib/credentials-crypto.ts) — the one field in this
// whole schema that's a live login secret rather than business data, so it
// deliberately isn't a plain text column like everything else here.
// ---------------------------------------------------------------------------

export const portalCredentials = pgTable("portal_credentials", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  category: text("category").notNull(), // "Government" | "Utility" | "Telecom" | "Banking" | "Other"
  url: text("url"),
  username: text("username"),
  passwordEnc: text("password_enc").notNull(),
  notes: text("notes"),
  createdBy: integer("created_by").references(() => users.id),
  updatedBy: integer("updated_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Announcements — Admin/Master Admin post, everyone reads (lib/permissions.ts
// "announcements.manage" gates posting only; reading has no permission gate,
// same as the Activity feed). announcementReads is a per-user join table
// (composite PK, one row per user per announcement they've opened) used for
// exact unread tracking — unlike the Activity feed's "since last login"
// approximation, since a banner that's still showing needs to know
// precisely which announcement a given user has or hasn't seen yet.
// ---------------------------------------------------------------------------

export const announcements = pgTable("announcements", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const announcementReads = pgTable(
  "announcement_reads",
  {
    announcementId: uuid("announcement_id")
      .notNull()
      .references(() => announcements.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    readAt: timestamp("read_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.announcementId, table.userId] }),
  })
);

// Explicit "I've read this" acknowledgment — deliberately separate from
// announcementReads above. announcementReads is fired automatically the
// moment the page mounts (so the "New" badge/banner clears), which isn't
// proof anyone actually read it. announcementConfirmations is only ever
// written by a user clicking "Confirm" (see AnnouncementRow /
// /api/announcements/[id]/confirm), so Admin/Master Admin can see exactly
// who has and hasn't acknowledged a given announcement.
export const announcementConfirmations = pgTable(
  "announcement_confirmations",
  {
    announcementId: uuid("announcement_id")
      .notNull()
      .references(() => announcements.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.announcementId, table.userId] }),
  })
);

// ---------------------------------------------------------------------------
// Salary Slips — payroll documents, one per employee per month. Own SAL
// numbering sequence (not shared with the client-document family above)
// since payroll isn't a client-facing document. employeeId links to a
// system user when one exists; employeeName is always set (copied from
// the user at creation time, or typed directly) so a slip for someone
// with no login still has a name to print, and the name survives even if
// the linked user is later renamed. Earnings and deductions are both
// just line items (salarySlipItems.type), the same "typed fresh each
// month" shape as Receipt Voucher items rather than a fixed salary
// structure stored on the user.
// ---------------------------------------------------------------------------

export const salarySlips = pgTable("salary_slips", {
  id: uuid("id").primaryKey().defaultRandom(),
  slipNo: text("slip_no").notNull().unique(),
  employeeId: integer("employee_id").references(() => users.id),
  employeeName: text("employee_name").notNull(),
  designation: text("designation"),
  payMonth: text("pay_month").notNull(), // "YYYY-MM"
  issueDate: text("issue_date").notNull(), // "DD/MM/YYYY"
  signatoryName: text("signatory_name"),
  showStamp: boolean("show_stamp").notNull().default(false),
  notes: text("notes"),
  // "draft" | "paid" — marking a slip "paid" is what makes it count as a
  // Salaries expense in Income & Expenses (computed live, same pattern as
  // Receipt Vouchers counting as income once "received" — see
  // lib/office-ledger.ts).
  status: text("status").notNull().default("draft"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const salarySlipItems = pgTable("salary_slip_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  slipId: uuid("slip_id")
    .notNull()
    .references(() => salarySlips.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").notNull().default(0),
  type: text("type").notNull(), // "earning" | "deduction"
  description: text("description").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
});

// ---------------------------------------------------------------------------
// Salary Requests — a quick, pre-approval ask: "here's what we want to pay
// everyone this month", sent to the GM before any formal Salary Slip
// exists. Deliberately lighter than a Salary Slip (one net amount per
// employee, no earnings/deductions breakdown) since the point is speed —
// get a number to the GM, not produce a payroll document yet. Once
// approved, "Generate Slips" (see app/api/salary-requests/[id]/generate-slips)
// turns each item into a real Draft Salary Slip (a single "Net Salary"
// earning line equal to the requested amount) — generatedSlipId records
// that link so it only ever happens once per item, and nothing here
// feeds Income & Expenses directly; only the resulting Salary Slip does,
// once it's marked Paid.
// ---------------------------------------------------------------------------

export const salaryRequests = pgTable("salary_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  requestNo: text("request_no").notNull().unique(),
  payMonth: text("pay_month").notNull(), // "YYYY-MM"
  notes: text("notes"),
  // "pending" (awaiting GM review) | "approved" (GM signed off, ready to
  // generate) | "rejected" (GM sent it back — editable again, resubmitting
  // returns it to "pending") | "generated" (Generate Slips has been run).
  status: text("status").notNull().default("pending"),
  reviewedBy: integer("reviewed_by").references(() => users.id),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewNote: text("review_note"), // set on reject; cleared on resubmit
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const salaryRequestItems = pgTable("salary_request_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  requestId: uuid("request_id")
    .notNull()
    .references(() => salaryRequests.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").notNull().default(0),
  employeeId: integer("employee_id").references(() => users.id),
  employeeName: text("employee_name").notNull(),
  designation: text("designation"),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  generatedSlipId: uuid("generated_slip_id").references((): AnyPgColumn => salarySlips.id),
});

// ---------------------------------------------------------------------------
// Document renewals — tracked expiries (trade license, ID cards, etc.),
// separate from project checklist items since these aren't tied to one
// project and recur on their own cycle.
// ---------------------------------------------------------------------------

export const documentRenewals = pgTable("document_renewals", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: integer("user_id").references(() => users.id),
  // Set instead of userId for staff who don't have a system account (e.g.
  // people working outside who never log into the dashboard). Mutually
  // exclusive with userId — a row is either tied to a real account or a
  // typed name, never both.
  extraStaffName: text("extra_staff_name"),
  documentType: text("document_type").notNull(),
  documentNumber: text("document_number"),
  issueDate: date("issue_date", { mode: "date" }),
  expiryDate: date("expiry_date", { mode: "date" }).notNull(),
  notes: text("notes"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Messages — direct messages between any two approved users. One row in
// conversations per unordered pair, canonicalized as userAId < userBId (see
// orderedPair()/getOrCreateConversation() in lib/messages.ts) so there's
// exactly one thread between any two people regardless of who messages
// first. No role gating — every approved user can message any other.
// ---------------------------------------------------------------------------

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userAId: integer("user_a_id")
      .notNull()
      .references(() => users.id),
    userBId: integer("user_b_id")
      .notNull()
      .references(() => users.id),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.userAId, t.userBId)]
);

export const messages = pgTable("messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversationId: uuid("conversation_id")
    .notNull()
    .references(() => conversations.id, { onDelete: "cascade" }),
  senderId: integer("sender_id")
    .notNull()
    .references(() => users.id),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // Null until the recipient's client has fetched this message — see
  // markSeen() in lib/messages.ts. Meaningless on the sender's own messages.
  seenAt: timestamp("seen_at", { withTimezone: true }),
});
