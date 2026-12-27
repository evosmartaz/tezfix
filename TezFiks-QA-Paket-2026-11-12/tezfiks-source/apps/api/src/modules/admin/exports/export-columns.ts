import type { Category, EndpointOutput, api } from '@tezfiks/shared';
import type { XlsxCellType, XlsxValue } from './xlsx-writer';

/**
 * Column sets of the admin Excel exports: which fields each export carries, in which order and as which cell type.
 *
 * Deliberately left out everywhere: KYC document files, password hashes, tokens and payment checkout links. Exports
 * open to OPERATOR (requests, jobs, cases, projects, categories) carry no phone numbers or e-mail addresses.
 */
export interface ExportColumn<R> {
  /** Header key under `server.adminExport.col`. */
  key: string;
  type: XlsxCellType;
  width?: number;
  value: (row: R) => XlsxValue;
}

export interface Labels {
  /** Translated label of an enum value under an i18n key prefix; the raw value when there is no label. */
  of(prefix: string, value: string | null | undefined): string | null;
  bool(value: boolean | null | undefined): string | null;
}

type Items<T extends { items: unknown[] }> = T['items'][number];
export type RequestRow = Items<EndpointOutput<typeof api.admin.requests>>;
export type AssignmentRow = EndpointOutput<typeof api.admin.request>['assignments'][number];
export type HandymanRow = Items<EndpointOutput<typeof api.admin.handymen>>;
export type CompanyRow = Items<EndpointOutput<typeof api.admin.companies>>;
export type CustomerRow = Items<EndpointOutput<typeof api.admin.customers>>;
type LedgerTx = Items<EndpointOutput<typeof api.admin.ledger>>;
export interface LedgerEntryRow {
  tx: LedgerTx;
  entry: LedgerTx['entries'][number];
}
export type PaymentRow = Items<EndpointOutput<typeof api.admin.payments>>;
export type PayoutRow = Items<EndpointOutput<typeof api.admin.payouts>>;
export type InvoiceRow = Items<EndpointOutput<typeof api.admin.invoices>>;
export type CaseRow = Items<EndpointOutput<typeof api.admin.cases>>;
export type ProjectRow = Items<EndpointOutput<typeof api.admin.projects>>;
export interface CategoryRow {
  category: Category;
  parentName: string | null;
}
export type AuditRow = Items<EndpointOutput<typeof api.admin.audit>>;
export type AdminRow = Items<EndpointOutput<typeof api.admin.admins>>;

type Def<R> = [key: string, type: XlsxCellType, value: (row: R) => XlsxValue, width?: number];

function columns<R>(...defs: Array<Def<R>>): ExportColumn<R>[] {
  return defs.map(([key, type, value, width]) => ({ key, type, value, width }));
}

const X = 'server.adminExport';
const SECRET_KEY = /pass(word)?|secret|token|otp|hash/i;

/** Audit before / after snapshot as compact JSON; values under secret-looking keys are masked. */
export function auditJson(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return JSON.stringify(value, (key, v: unknown) => (key && SECRET_KEY.test(key) ? '***' : v));
}

export function requestColumns(L: Labels): ExportColumn<RequestRow>[] {
  return columns<RequestRow>(
    ['number', 'int', (r) => r.number],
    ['createdAt', 'datetime', (r) => r.createdAt],
    ['customer', 'text', (r) => r.customerName, 28],
    ['provider', 'text', (r) => r.providerName, 28],
    ['service', 'text', (r) => r.categoryName, 26],
    ['timing', 'text', (r) => L.of('common.timing', r.timing), 12],
    ['slots', 'int', (r) => r.slots],
    ['status', 'text', (r) => L.of('common.requestStatus', r.status), 22],
    ['jobStatus', 'text', (r) => L.of('common.assignmentStatus', r.assignmentStatus), 24],
    ['fee', 'money', (r) => r.fee, 20],
    ['demo', 'text', (r) => L.bool(r.isBot), 8],
  );
}

export function assignmentColumns(L: Labels): ExportColumn<AssignmentRow>[] {
  return columns<AssignmentRow>(
    ['requestNumber', 'int', (r) => r.requestNumber, 12],
    ['acceptedAt', 'datetime', (r) => r.acceptedAt],
    ['status', 'text', (r) => L.of('common.assignmentStatus', r.status), 24],
    ['providerType', 'text', (r) => L.of(`${X}.providerType`, r.providerType), 16],
    ['provider', 'text', (r) => r.providerName, 28],
    ['company', 'text', (r) => r.companyName, 24],
    ['customer', 'text', (r) => r.customerName, 28],
    ['labor', 'money', (r) => r.price?.labor, 16],
    ['materials', 'money', (r) => r.price?.materials, 16],
    ['total', 'money', (r) => r.price?.total],
    ['paymentMethod', 'text', (r) => L.of(`${X}.paymentMethod`, r.paymentMethod), 16],
    ['fee', 'money', (r) => r.fee?.amount, 20],
    ['feeCaptured', 'text', (r) => (r.fee ? L.bool(r.fee.captured) : null), 14],
    ['feeRefunded', 'text', (r) => (r.fee ? L.bool(r.fee.refunded) : null), 14],
    ['completedAt', 'datetime', (r) => r.completedAt],
    ['cancelledAt', 'datetime', (r) => r.cancelledAt],
    ['cancelledBy', 'text', (r) => L.of('server.admin.actor', r.cancelledBy), 14],
  );
}

export function handymanColumns(L: Labels): ExportColumn<HandymanRow>[] {
  return columns<HandymanRow>(
    ['firstName', 'text', (r) => r.firstName, 18],
    ['lastName', 'text', (r) => r.lastName, 18],
    ['phone', 'text', (r) => r.phone, 18],
    ['email', 'text', (r) => r.email, 28],
    ['handymanKind', 'text', (r) => L.of(`${X}.handymanKind`, r.kind), 16],
    ['company', 'text', (r) => r.companyName, 24],
    ['trades', 'text', (r) => r.trades.join(', '), 30],
    ['rating', 'decimal', (r) => r.ratingAvg],
    ['completedJobs', 'int', (r) => r.completedCount, 16],
    ['balance', 'money', (r) => r.walletBalance],
    ['status', 'text', (r) => L.of(`${X}.displayStatus`, r.displayStatus), 18],
    ['verification', 'text', (r) => L.of('common.verificationStatus', r.status), 18],
    ['online', 'text', (r) => L.bool(r.isOnline), 10],
    ['strikes', 'int', (r) => r.strikes, 16],
    ['demo', 'text', (r) => L.bool(r.isBot), 8],
    ['registeredAt', 'datetime', (r) => r.createdAt],
  );
}

export function companyColumns(L: Labels): ExportColumn<CompanyRow>[] {
  return columns<CompanyRow>(
    ['company', 'text', (r) => r.name, 28],
    ['voen', 'text', (r) => r.voen, 14],
    ['legalForm', 'text', (r) => L.of('common.legalForm', r.legalForm), 16],
    ['status', 'text', (r) => L.of('common.verificationStatus', r.status), 18],
    ['owner', 'text', (r) => r.ownerName, 26],
    ['ownerPhone', 'text', (r) => r.ownerPhone, 20],
    ['ownerEmail', 'text', (r) => r.ownerEmail, 28],
    ['members', 'int', (r) => r.membersCount],
    ['balance', 'money', (r) => r.walletBalance],
    ['rating', 'decimal', (r) => r.ratingAvg],
    ['strikes', 'int', (r) => r.strikes, 16],
    ['registeredAt', 'datetime', (r) => r.createdAt],
  );
}

export function customerColumns(L: Labels): ExportColumn<CustomerRow>[] {
  return columns<CustomerRow>(
    ['fullName', 'text', (r) => r.name, 28],
    ['phone', 'text', (r) => r.phone, 18],
    ['email', 'text', (r) => r.email, 28],
    ['customerType', 'text', (r) => L.of('common.customerType', r.type), 16],
    ['company', 'text', (r) => r.companyName, 24],
    ['requestsCount', 'int', (r) => r.requestsCount, 12],
    ['balance', 'money', (r) => r.walletBalance],
    ['rating', 'decimal', (r) => r.ratingAvg],
    ['accountStatus', 'text', (r) => L.of(`${X}.userStatus`, r.userStatus), 16],
    ['registeredAt', 'datetime', (r) => r.createdAt],
  );
}

export function ledgerColumns(L: Labels): ExportColumn<LedgerEntryRow>[] {
  return columns<LedgerEntryRow>(
    ['date', 'datetime', (r) => r.tx.createdAt],
    ['txKind', 'text', (r) => L.of('common.ledgerTxKind', r.tx.kind), 30],
    ['requestNumber', 'int', (r) => r.tx.requestNumber, 12],
    ['ownerType', 'text', (r) => L.of(`${X}.ownerType`, r.entry.ownerType), 14],
    ['ownerName', 'text', (r) => r.entry.ownerName, 28],
    ['account', 'text', (r) => L.of(`${X}.accountKind`, r.entry.accountKind), 16],
    ['amount', 'money', (r) => r.entry.amount],
    ['balanceAfter', 'money', (r) => r.entry.balanceAfter],
    ['memo', 'text', (r) => r.tx.memo, 36],
    ['actor', 'text', (r) => r.tx.actor, 22],
    ['txId', 'text', (r) => r.tx.id, 38],
  );
}

export function paymentColumns(L: Labels): ExportColumn<PaymentRow>[] {
  return columns<PaymentRow>(
    ['date', 'datetime', (r) => r.createdAt],
    ['payer', 'text', (r) => r.payerName, 28],
    ['purpose', 'text', (r) => L.of('server.admin.purpose', r.purpose), 22],
    ['amount', 'money', (r) => r.amount],
    ['currency', 'text', (r) => r.currency, 10],
    ['status', 'text', (r) => L.of('common.paymentStatus', r.status), 14],
    ['paymentProvider', 'text', (r) => r.provider, 14],
    ['completedAt', 'datetime', (r) => r.completedAt],
    ['failureReason', 'text', (r) => r.failureReason, 30],
    ['paymentId', 'text', (r) => r.id, 38],
  );
}

export function payoutColumns(L: Labels): ExportColumn<PayoutRow>[] {
  return columns<PayoutRow>(
    ['createdAt', 'datetime', (r) => r.createdAt],
    ['recipientType', 'text', (r) => L.of(`${X}.ownerType`, r.ownerType), 14],
    ['recipient', 'text', (r) => r.ownerName, 28],
    ['periodStart', 'datetime', (r) => r.periodStart],
    ['periodEnd', 'datetime', (r) => r.periodEnd],
    ['amount', 'money', (r) => r.amount],
    ['status', 'text', (r) => L.of('common.payoutStatus', r.status), 14],
    ['payoutMethod', 'text', (r) => L.of(`${X}.payoutMethod`, r.method?.type), 16],
    ['payoutAccount', 'text', (r) => r.method?.maskedNumber, 28],
    ['holderName', 'text', (r) => r.method?.holderName, 26],
    ['paidAt', 'datetime', (r) => r.paidAt],
    ['failureReason', 'text', (r) => r.failureReason, 30],
    ['payoutId', 'text', (r) => r.id, 38],
  );
}

export function invoiceColumns(L: Labels): ExportColumn<InvoiceRow>[] {
  return columns<InvoiceRow>(
    ['invoiceNumber', 'text', (r) => r.number, 18],
    ['projectNumber', 'int', (r) => r.projectNumber, 12],
    ['providerType', 'text', (r) => L.of(`${X}.providerType`, r.issuer.type), 16],
    ['issuer', 'text', (r) => r.issuer.name, 28],
    ['issuerVoen', 'text', (r) => r.issuer.voen, 18],
    ['vatPayer', 'text', (r) => L.bool(r.issuer.isVatPayer), 14],
    ['customer', 'text', (r) => r.customer.name, 28],
    ['customerVoen', 'text', (r) => r.customer.voen, 18],
    ['subtotal', 'money', (r) => r.subtotal, 22],
    ['vatRate', 'decimal', (r) => r.vatRatePercent],
    ['vatAmount', 'money', (r) => r.vatAmount],
    ['total', 'money', (r) => r.total],
    ['currency', 'text', (r) => r.currency, 10],
    ['status', 'text', (r) => L.of('common.invoiceStatus', r.status), 14],
    ['issuedAt', 'datetime', (r) => r.issuedAt],
    ['paidAt', 'datetime', (r) => r.paidAt],
  );
}

export function caseColumns(L: Labels): ExportColumn<CaseRow>[] {
  return columns<CaseRow>(
    ['date', 'datetime', (r) => r.createdAt],
    ['caseType', 'text', (r) => L.of('common.caseType', r.type), 22],
    ['status', 'text', (r) => L.of('common.caseStatus', r.status), 20],
    ['requestNumber', 'int', (r) => r.requestNumber, 12],
    ['projectNumber', 'int', (r) => r.projectNumber, 12],
    ['customer', 'text', (r) => r.customerName, 28],
    ['provider', 'text', (r) => r.providerName, 28],
    ['updatedAt', 'datetime', (r) => r.updatedAt],
  );
}

export function projectColumns(L: Labels): ExportColumn<ProjectRow>[] {
  return columns<ProjectRow>(
    ['number', 'int', (r) => r.number],
    ['createdAt', 'datetime', (r) => r.createdAt],
    ['status', 'text', (r) => L.of('common.projectStatus', r.status), 24],
    ['customer', 'text', (r) => r.customerName, 28],
    ['category', 'text', (r) => r.categoryName, 26],
    ['slots', 'int', (r) => r.workersNeeded],
    ['dateFrom', 'date', (r) => r.dateFrom, 16],
    ['dateTo', 'date', (r) => r.dateTo, 16],
    ['quotes', 'int', (r) => r.quotesCount, 12],
  );
}

export function categoryColumns(L: Labels): ExportColumn<CategoryRow>[] {
  return columns<CategoryRow>(
    ['name', 'text', (r) => r.category.name, 28],
    ['nameAz', 'text', (r) => r.category.names.az, 26],
    ['nameRu', 'text', (r) => r.category.names.ru, 26],
    ['nameEn', 'text', (r) => r.category.names.en, 26],
    ['slug', 'text', (r) => r.category.slug, 24],
    ['parent', 'text', (r) => r.parentName, 26],
    ['vertical', 'text', (r) => L.of('common.vertical', r.category.vertical), 16],
    ['categoryKind', 'text', (r) => L.of(`${X}.categoryKind`, r.category.kind), 12],
    ['flow', 'text', (r) => L.of(`${X}.categoryFlow`, r.category.flow), 22],
    ['featured', 'text', (r) => L.bool(r.category.featured), 12],
    ['emergencyAllowed', 'text', (r) => L.bool(r.category.emergencyAllowed), 16],
    ['sortOrder', 'int', (r) => r.category.sortOrder],
    ['active', 'text', (r) => L.bool(r.category.active), 10],
    ['keywords', 'text', (r) => r.category.keywords.join(', '), 40],
  );
}

export function auditColumns(L: Labels): ExportColumn<AuditRow>[] {
  return columns<AuditRow>(
    ['at', 'datetime', (r) => r.at],
    ['actorType', 'text', (r) => L.of(`${X}.auditActor`, r.actorType), 16],
    ['actor', 'text', (r) => r.actorName, 24],
    ['action', 'text', (r) => r.action, 22],
    ['entityType', 'text', (r) => r.entityType, 18],
    ['entityId', 'text', (r) => r.entityId, 38],
    ['before', 'text', (r) => auditJson(r.before), 40],
    ['after', 'text', (r) => auditJson(r.after), 40],
    ['ip', 'text', (r) => r.ip, 16],
  );
}

export function adminColumns(L: Labels): ExportColumn<AdminRow>[] {
  return columns<AdminRow>(
    ['name', 'text', (r) => r.name, 24],
    ['email', 'text', (r) => r.email, 28],
    ['role', 'text', (r) => L.of(`${X}.adminRole`, r.role), 12],
    ['active', 'text', (r) => L.bool(r.active), 10],
    ['createdAt', 'datetime', (r) => r.createdAt],
    ['lastLoginAt', 'datetime', (r) => r.lastLoginAt],
  );
}
