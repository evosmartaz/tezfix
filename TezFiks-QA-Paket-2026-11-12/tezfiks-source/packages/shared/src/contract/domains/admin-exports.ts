import { z } from 'zod';
import { endpoint } from '../define';
import type { AdminRole } from '../../enums';
import { adminEndpoints } from './admin';

/**
 * Excel (.xlsx) downloads of the TezFiks admin lists.
 *
 * Every export takes the filters of its list endpoint without `cursor` / `limit`: the workbook holds ALL rows that
 * match, not one page. The answer is a binary .xlsx (one sheet, localized headers by Accept-Language, real date and
 * number cells, money in AZN). Exports carry personal data, so each download is written to the audit log and the
 * role rule below decides who may run it.
 */
const NO_PAGING = { cursor: true, limit: true } as const;
const NoFilters = z.object({});

function xlsx<const K extends string, Q extends z.ZodType>(kind: K, query: Q) {
  return endpoint({
    method: 'GET',
    path: `/admin/exports/${kind}`,
    auth: 'admin',
    query,
    response: z.unknown(),
    raw: 'binary',
    summary: 'Excel (.xlsx) download of every row matching the filters; audited',
  });
}

const RequestsFilter = adminEndpoints.requests.query.omit(NO_PAGING);

export const adminExportEndpoints = {
  requests: xlsx('requests', RequestsFilter),
  /** The jobs (assignments, with prices and payment method) of the requests matching the request filters. */
  assignments: xlsx('assignments', RequestsFilter),
  handymen: xlsx('handymen', adminEndpoints.handymen.query.omit(NO_PAGING)),
  companies: xlsx('companies', adminEndpoints.companies.query.omit(NO_PAGING)),
  customers: xlsx('customers', adminEndpoints.customers.query.omit(NO_PAGING)),
  /** One row per ledger entry (a transaction has two or more). */
  ledger: xlsx('ledger', adminEndpoints.ledger.query.omit(NO_PAGING)),
  payments: xlsx('payments', adminEndpoints.payments.query.omit(NO_PAGING)),
  payouts: xlsx('payouts', adminEndpoints.payouts.query.omit(NO_PAGING)),
  invoices: xlsx('invoices', NoFilters),
  cases: xlsx('cases', adminEndpoints.cases.query.omit(NO_PAGING)),
  projects: xlsx('projects', adminEndpoints.projects.query.omit(NO_PAGING)),
  categories: xlsx('categories', NoFilters),
  audit: xlsx('audit', adminEndpoints.audit.query.omit(NO_PAGING)),
  admins: xlsx('admins', NoFilters),
};

export type AdminExportKind = keyof typeof adminExportEndpoints;
export const ADMIN_EXPORT_KINDS = Object.keys(adminExportEndpoints) as AdminExportKind[];

/**
 * Lowest admin role that may download each export. Lists with contact data (phones, e-mails), money movements, the
 * audit trail and the admin accounts are ADMIN only; operational lists without contact data are open to OPERATOR.
 * The API enforces it with the role read from the database; the panel only uses it to hide buttons.
 */
export const ADMIN_EXPORT_MIN_ROLE: Record<AdminExportKind, AdminRole> = {
  requests: 'OPERATOR',
  assignments: 'OPERATOR',
  cases: 'OPERATOR',
  projects: 'OPERATOR',
  categories: 'OPERATOR',
  handymen: 'ADMIN',
  companies: 'ADMIN',
  customers: 'ADMIN',
  ledger: 'ADMIN',
  payments: 'ADMIN',
  payouts: 'ADMIN',
  invoices: 'ADMIN',
  audit: 'ADMIN',
  admins: 'ADMIN',
};

export function isAdminExportKind(value: string): value is AdminExportKind {
  return Object.prototype.hasOwnProperty.call(adminExportEndpoints, value);
}

/** Whether an admin with `role` may download the `kind` export. */
export function canExport(role: AdminRole, kind: AdminExportKind): boolean {
  return role === 'ADMIN' || ADMIN_EXPORT_MIN_ROLE[kind] === 'OPERATOR';
}

/** Content type of every export answer. */
export const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
